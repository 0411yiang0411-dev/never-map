import { reply } from './http';

const MAX_SCENE = 1_000_000;
const CANVAS_LIMIT = 200; // Includes trash: deleting a canvas does not release its storage.
const FOLDER_LIMIT = 200;
const validId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(value);
const missing = () => reply({ error: '画布不存在或已移至回收站' }, 404);
const missingFolder = () => reply({ error: '文件夹不存在' }, 404);

type CanvasRow = {
  id: string;
  name: string;
  revision: number;
  updatedAt: string;
  folderId: string | null;
  deletedAt: string | null;
};

// The main canvas still uses the original scene table for content and revision.
// Metadata is sparse: a missing organization row means active at the root.
const summary = `SELECT c.id,c.name,
  CASE WHEN c.id='main' THEN COALESCE(s.revision,0) ELSE c.revision END AS revision,
  COALESCE(s.updated_at,c.updated_at) AS updatedAt,
  o.folder_id AS folderId,o.deleted_at AS deletedAt
  FROM canvases c LEFT JOIN scene s ON c.id='main' AND s.id=1
  LEFT JOIN canvas_organization o ON o.canvas_id=c.id`;

// This predicate belongs in the write statement itself. A preflight check alone
// could let an older client overwrite a canvas just after it was trashed.
const active = `NOT EXISTS (SELECT 1 FROM canvas_organization
  WHERE canvas_id=canvases.id AND deleted_at IS NOT NULL)`;
const isActive = (db: D1Database, id: string) =>
  db.prepare(`SELECT id FROM canvases WHERE id=? AND ${active}`).bind(id).first();

function activeEntry({ deletedAt, ...entry }: CanvasRow) {
  return entry;
}

function trashEntry({ updatedAt, ...entry }: CanvasRow) {
  return entry;
}

async function list(db: D1Database) {
  const [all, folders] = await db.batch([
    db.prepare(`${summary} ORDER BY o.deleted_at DESC,c.id='main' DESC,c.updated_at DESC,c.id`),
    db.prepare('SELECT id,name FROM canvas_folders ORDER BY name COLLATE NOCASE,id'),
  ]);
  const rows = all.results as CanvasRow[];
  return reply({
    canvases: rows.filter(row => row.deletedAt === null).map(activeEntry),
    folders: folders.results,
    trash: rows.filter(row => row.deletedAt !== null).map(trashEntry),
  });
}

async function metadata(request: Request): Promise<Record<string, unknown>> {
  const input = await request.json().catch(() => null);
  return input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {};
}

function readName(value: unknown) {
  const name = typeof value === 'string' ? value.trim() : '';
  return name && name.length <= 80 && !/[\u0000-\u001f]/.test(name) ? name : null;
}

async function folderAction(db: D1Database, request: Request, id?: string) {
  if (id && request.method === 'DELETE') {
    // Trashed entries do not block deletion. ON DELETE SET NULL puts them at
    // the root when restored. A racing move/restore cannot orphan an active item.
    const removed = await db.prepare(`DELETE FROM canvas_folders WHERE id=? AND NOT EXISTS (
      SELECT 1 FROM canvas_organization WHERE folder_id=canvas_folders.id AND deleted_at IS NULL
    ) RETURNING id`).bind(id).first();
    if (removed) return reply(removed);
    const exists = await db.prepare('SELECT id FROM canvas_folders WHERE id=?').bind(id).first();
    return exists ? reply({ error: '请先移出文件夹内的画布' }, 409) : missingFolder();
  }
  const name = readName((await metadata(request)).name);
  if (!name) return reply({ error: '文件夹名称需为 1–80 个字符' }, 400);
  if (id) {
    const row = await db.prepare('UPDATE canvas_folders SET name=? WHERE id=? RETURNING id,name').bind(name, id).first();
    return row ? reply(row) : missingFolder();
  }
  const row = await db.prepare(`INSERT INTO canvas_folders(id,name) SELECT ?,?
    WHERE (SELECT COUNT(*) FROM canvas_folders)<? RETURNING id,name`)
    .bind(crypto.randomUUID(), name, FOLDER_LIMIT).first();
  return row ? reply(row, 201) : reply({ error: `已达到 ${FOLDER_LIMIT} 个文件夹的保护上限` }, 429);
}

async function createCanvas(db: D1Database, request: Request) {
  const name = readName((await metadata(request)).name);
  if (!name) return reply({ error: '画布名称需为 1–80 个字符' }, 400);
  const row = await db.prepare(`INSERT INTO canvases(id,name,updated_at) SELECT ?,?,?
    WHERE (SELECT COUNT(*) FROM canvases)<? RETURNING id,name,revision,updated_at AS updatedAt`)
    .bind(crypto.randomUUID(), name, new Date().toISOString(), CANVAS_LIMIT).first();
  return row ? reply({ ...row, folderId: null }, 201)
    : reply({ error: `已达到 ${CANVAS_LIMIT} 个画布的保护上限（含回收站）` }, 429);
}

// In one D1 transaction return the actual post-change entry, including the
// authoritative revision for main. No metadata operation rewrites a scene.
async function change(db: D1Database, id: string, action: 'move' | 'rename' | 'trash' | 'restore', sql: D1PreparedStatement) {
  const [changed, result] = await db.batch([sql, db.prepare(`${summary} WHERE c.id=?`).bind(id)]);
  const row = result.results[0] as CanvasRow | undefined;
  if (!row) return missing();
  if (changed.results.length) return reply(row.deletedAt === null ? activeEntry(row) : trashEntry(row));
  if (row.deletedAt !== null) return missing();
  if (action === 'trash') return reply({ error: '至少需要保留一张使用中的画布' }, 409);
  if (action === 'move') return missingFolder();
  if (action === 'restore') return reply({ error: '画布已不在回收站中' }, 409);
  return missing();
}

async function updateCanvas(db: D1Database, request: Request, id: string) {
  const input = await metadata(request);
  if (Object.hasOwn(input, 'folderId')) {
    const folderId = input.folderId;
    if (Object.hasOwn(input, 'name') || (folderId !== null && !validId(folderId))) {
      return reply({ error: '请单独指定目标文件夹或根目录' }, 400);
    }
    return change(db, id, 'move', db.prepare(`INSERT INTO canvas_organization(canvas_id,folder_id)
      SELECT id,? FROM canvases WHERE id=? AND (? IS NULL OR EXISTS (SELECT 1 FROM canvas_folders WHERE id=?))
      ON CONFLICT(canvas_id) DO UPDATE SET folder_id=excluded.folder_id
      WHERE canvas_organization.deleted_at IS NULL RETURNING canvas_id`).bind(folderId, id, folderId, folderId));
  }
  const name = readName(input.name);
  if (!name) return reply({ error: '画布名称需为 1–80 个字符' }, 400);
  return change(db, id, 'rename', db.prepare(`UPDATE canvases SET name=? WHERE id=? AND ${active} RETURNING id`).bind(name, id));
}

function trash(db: D1Database, id: string) {
  // Check for another active canvas in the same statement as the soft delete.
  // On conflict only the timestamp changes, so the original folder survives.
  return change(db, id, 'trash', db.prepare(`INSERT INTO canvas_organization(canvas_id,deleted_at)
    SELECT c.id,? FROM canvases c WHERE c.id=? AND EXISTS (
      SELECT 1 FROM canvases other LEFT JOIN canvas_organization o ON o.canvas_id=other.id
      WHERE other.id<>c.id AND o.deleted_at IS NULL
    ) ON CONFLICT(canvas_id) DO UPDATE SET deleted_at=excluded.deleted_at
    WHERE canvas_organization.deleted_at IS NULL RETURNING canvas_id`).bind(new Date().toISOString(), id));
}

function restore(db: D1Database, id: string) {
  return change(db, id, 'restore', db.prepare(`UPDATE canvas_organization SET deleted_at=NULL
    WHERE canvas_id=? AND deleted_at IS NOT NULL RETURNING canvas_id`).bind(id));
}

async function readScene(db: D1Database, id: string, after: string | null) {
  // Conditional polling should neither fetch a megabyte of unchanged JSON nor
  // return 204 for a canvas that another device has moved to the trash.
  const row = await db.prepare(`SELECT
    COALESCE(s.revision,c.revision) AS revision,
    CASE WHEN CAST(COALESCE(s.revision,c.revision) AS TEXT)=? THEN NULL
      WHEN c.id='main' THEN s.body ELSE c.body END AS body,
    CASE WHEN c.id='main' THEN s.updated_at ELSE c.updated_at END AS updatedAt
    FROM canvases c LEFT JOIN scene s ON c.id='main' AND s.id=1
    LEFT JOIN canvas_organization o ON o.canvas_id=c.id
    WHERE c.id=? AND o.deleted_at IS NULL`).bind(after, id)
    .first<{ revision: number; body: string | null; updatedAt: string | null }>();
  if (!row) return missing();
  if (after === String(row.revision)) return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  return reply({ revision: row.revision, scene: row.body ? JSON.parse(row.body) : null, updatedAt: row.updatedAt ?? undefined });
}

async function writeScene(db: D1Database, request: Request, id: string) {
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) return reply({ error: '需要 JSON' }, 415);
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > MAX_SCENE) return reply({ error: '画布结构超过 1MB，请拆分或导出本地文件' }, 413);
  let input;
  try { input = JSON.parse(raw); } catch { return reply({ error: '画布格式无效' }, 400); }
  if (!Number.isSafeInteger(input?.revision) || input.revision < 0 || !Array.isArray(input.scene?.elements)
      || !input.scene.files || typeof input.scene.files !== 'object') return reply({ error: '画布格式无效' }, 400);
  const body = JSON.stringify(input.scene);
  const now = new Date().toISOString();
  const updated = id === 'main'
    ? await db.prepare(`INSERT INTO scene(id,revision,body,updated_at)
        SELECT 1,1,?,? FROM canvases WHERE id='main' AND ${active}
          AND (?=0 OR EXISTS (SELECT 1 FROM scene WHERE id=1))
        ON CONFLICT(id) DO UPDATE SET revision=scene.revision+1,body=excluded.body,updated_at=excluded.updated_at
        WHERE scene.revision=? RETURNING revision`).bind(body, now, input.revision, input.revision).first()
    : await db.prepare(`UPDATE canvases SET revision=revision+1,body=?,updated_at=?
        WHERE id=? AND revision=? AND ${active} RETURNING revision`).bind(body, now, id, input.revision).first();
  if (updated) return reply(updated);
  if (!(await isActive(db, id))) return missing();
  return reply({ error: '另一设备已更新此画布，本机未同步修改已保留，请先导出或读取云端' }, 409);
}

export async function canvasApi(request: Request, url: URL, db: D1Database, shareToken?: string): Promise<Response | null> {
  const { pathname } = url;
  const { method } = request;
  if (pathname === '/api/folders' && method === 'POST') return folderAction(db, request);
  const folder = pathname.match(/^\/api\/folders\/([a-zA-Z0-9_-]{1,64})$/);
  if (folder && (method === 'PATCH' || method === 'DELETE')) return folderAction(db, request, folder[1]);

  if (pathname === '/api/canvases') {
    if (method === 'GET') return list(db);
    if (method === 'POST') return createCanvas(db, request);
  }
  const canvas = pathname.match(/^\/api\/canvases\/([a-zA-Z0-9_-]{1,64})(?:\/(scene|restore))?$/);
  if (canvas && !canvas[2]) {
    if (method === 'PATCH') return updateCanvas(db, request, canvas[1]);
    if (method === 'DELETE') return trash(db, canvas[1]);
  }
  if (canvas?.[2] === 'restore' && method === 'POST') return restore(db, canvas[1]);

  if (pathname === '/api/share' && method === 'GET') {
    if (!shareToken) return reply({ error: '共享链接尚未配置' }, 503);
    const id = url.searchParams.get('canvas') || 'main';
    if (!validId(id) || !(await isActive(db, id))) return missing();
    const target = id === 'main' ? '' : `&canvas=${encodeURIComponent(id)}`;
    return reply({ url: `https://never-map.never-map-0411yiang0411.workers.dev/#share=${encodeURIComponent(shareToken)}${target}` });
  }
  if (pathname === '/api/scene' || canvas?.[2] === 'scene') {
    const id = canvas?.[1] || 'main';
    if (method === 'GET') return readScene(db, id, url.searchParams.get('after'));
    if (method === 'PUT') return writeScene(db, request, id);
  }
  return null;
}
