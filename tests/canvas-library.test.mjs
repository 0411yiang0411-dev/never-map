import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../.tmp/worker-build/index.js';

let db, env;
const migrate = version => db.exec(readFileSync(`migrations/000${version}.sql`, 'utf8'));
const original = { elements: [{ id: 'legacy-data', type: 'text', text: '保留' }], files: {} };
const scene = { elements: [{ id: 'drawing' }], files: {} };
const timestamp = '2026-10-01T04:05:00.000Z';

function prepare(sql) {
  const statement = db.prepare(sql);
  let params = [];
  return {
    bind(...args) { params = args; return this; },
    first() { return statement.get(...params) ?? null; },
    all() { return { results: statement.all(...params) }; },
  };
}

function batch(statements) {
  db.exec('BEGIN');
  try {
    const result = statements.map(statement => statement.all());
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

beforeEach(() => {
  db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON');
  [1, 2, 3].forEach(migrate);
  db.prepare('INSERT INTO quota VALUES(1,?,0,0,0,1,?)').run(new Date().toISOString().slice(0, 7), Math.floor(Date.now()/1000) + 3600);
  db.prepare('INSERT INTO scene VALUES(1,7,?,?)').run(JSON.stringify(original), timestamp);
  migrate(4);
  env = {
    CLOUD_ENABLED: 'true', ACCESS_TOKEN: 'test-owner', SHARE_TOKEN: 'test-shared',
    DB: { prepare, batch }, IMAGES: {},
  };
});
afterEach(() => db.close());

async function call(path, method = 'GET', data, token = 'test-owner') {
  return worker.fetch(new Request(`https://test.invalid/api/${path}`, {
    method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: data === undefined ? undefined : JSON.stringify(data),
  }), env);
}

async function ok(path, method, input) {
  const response = await call(path, method, input);
  const value = await response.json();
  assert.ok(response.ok, `${method} ${path}: ${response.status} ${value.error}`);
  return value;
}
const create = (name = '另一个画布') => ok('canvases', 'POST', { name });
const folder = (name = '笔记') => ok('folders', 'POST', { name });
const contents = () => ['scene', 'canvases'].map(table => db.prepare(`SELECT * FROM ${table} ORDER BY id`).all());

test('reapplying the metadata migration preserves original bodies, revisions, memberships and trash', async () => {
  const second = await create();
  assert.equal(second.folderId, null);
  const before = contents();
  const f = await folder();
  const main = await ok('canvases/main', 'PATCH', { folderId: f.id });
  assert.deepEqual(main, { id: 'main', name: '我的画布', folderId: f.id, revision: 7, updatedAt: timestamp });
  const deleted = await ok('canvases/main', 'DELETE');
  assert.deepEqual(deleted, { id: 'main', name: main.name, folderId: f.id, revision: 7, deletedAt: deleted.deletedAt });
  assert.equal(new Date(deleted.deletedAt).toISOString(), deleted.deletedAt);
  migrate(4);
  assert.deepEqual(await ok('canvases'), { canvases: [second], folders: [f], trash: [deleted] });
  assert.deepEqual(await ok('canvases/main/restore', 'POST'), main);
  assert.deepEqual(contents(), before);
  assert.deepEqual(await ok('scene'), { revision: 7, scene: original, updatedAt: timestamp });
});

test('folder rename, root move and old name-only clients keep the directory intact', async () => {
  const f = await folder('  学习  ');
  assert.equal(f.name, '学习');
  assert.deepEqual(await ok(`folders/${f.id}`, 'PATCH', { name: '计划' }), { id: f.id, name: '计划' });
  await ok('canvases/main', 'PATCH', { folderId: f.id });
  assert.equal((await call(`folders/${f.id}`, 'DELETE')).status, 409);
  const main = await ok('canvases/main', 'PATCH', { name: '改名', deletedAt: timestamp });
  assert.equal(main.folderId, f.id);
  assert.equal(main.revision, 7);
  assert.equal((await call('canvases/main', 'PATCH', { name: '误改', folderId: null })).status, 400);
  assert.equal((await call('canvases/main', 'PATCH', { folderId: 'absent' })).status, 404);
  assert.equal((await ok('canvases')).canvases[0].folderId, f.id);
  assert.equal((await ok('canvases/main', 'PATCH', { folderId: null })).folderId, null);
  assert.deepEqual(await ok(`folders/${f.id}`, 'DELETE'), { id: f.id });
  assert.deepEqual((await ok('canvases')).folders, []);
});

test('trashed main rejects old root and explicit GET/PUT, conditional polling, share and rename', async () => {
  await create();
  const f = await folder();
  await ok('canvases/main', 'PATCH', { folderId: f.id });
  const before = contents();
  await ok('canvases/main', 'DELETE');
  for (const path of ['scene', 'canvases/main/scene']) {
    assert.equal((await call(path)).status, 404);
    assert.equal((await call(path + '?after=7')).status, 404);
    for (const revision of [0, 7]) {
      assert.equal((await call(path, 'PUT', { revision, scene }, 'test-shared')).status, 404);
    }
  }
  for (const path of ['share', 'share?canvas=main']) assert.equal((await call(path)).status, 404);
  for (const input of [{ name: '误改' }, { folderId: null }]) assert.equal((await call('canvases/main', 'PATCH', input)).status, 404);
  assert.equal((await call('canvases/main', 'DELETE')).status, 404);
  await ok(`folders/${f.id}`, 'DELETE');
  assert.equal((await ok('canvases')).trash[0].folderId, null);
  assert.equal((await ok('canvases/main/restore', 'POST')).folderId, null);
  assert.deepEqual(contents(), before);
  assert.deepEqual((await ok('scene')).scene, original);
  assert.equal((await call('scene?after=7')).status, 204);
  assert.equal((await call('scene', 'PUT', { revision: 6, scene })).status, 409);
  assert.deepEqual(await ok('scene', 'PUT', { revision: 7, scene }), { revision: 8 });
});

test('an initially empty main cannot be created while it is in trash', async () => {
  db.exec('DELETE FROM scene');
  await create();
  await ok('canvases/main', 'DELETE');
  assert.equal((await call('scene?after=0')).status, 404);
  assert.equal((await call('scene', 'PUT', { revision: 0, scene })).status, 404);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM scene').get().n, 0);
  await ok('canvases/main/restore', 'POST');
  assert.deepEqual(await ok('scene'), { revision: 0, scene: null });
  assert.equal((await call('scene', 'PUT', { revision: 1, scene })).status, 409);
  assert.deepEqual(await ok('scene', 'PUT', { revision: 0, scene }), { revision: 1 });
});

test('regular canvas trash protects contents and restores without touching original files', async () => {
  const c = await create();
  const path = `canvases/${c.id}`;
  await ok(path + '/scene', 'PUT', { revision: 0, scene });
  const previous = contents();
  const deleted = await ok(path, 'DELETE');
  assert.equal(deleted.revision, 1);
  assert.equal((await call(path + '/scene?after=1')).status, 404);
  assert.equal((await call(path + '/scene', 'PUT', { revision: 1, scene: original })).status, 404);
  assert.equal((await call(path, 'PATCH', { name: '不可改' })).status, 404);
  assert.equal((await call(path, 'PATCH', { folderId: null })).status, 404);
  assert.equal((await call(`share?canvas=${c.id}`)).status, 404);
  assert.equal((await call(path + '/restore', 'PUT', { revision: 1, scene: original })).status, 404);
  await ok(path + '/restore', 'POST');
  assert.deepEqual((await ok(path + '/scene')).scene, scene);
  assert.deepEqual(contents(), previous);
});

test('concurrent deletes cannot remove the last active canvas even when main is deleted', async () => {
  assert.equal((await call('canvases/main', 'DELETE')).status, 409);
  const other = await create();
  const results = await Promise.all(['main', other.id].map(id => call(`canvases/${id}`, 'DELETE')));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  const { canvases, trash } = await ok('canvases');
  assert.equal(canvases.length, 1);
  assert.equal(trash.length, 1);
  assert.notEqual(canvases[0].id, trash[0].id);
  assert.equal((await call(`canvases/${canvases[0].id}`, 'DELETE')).status, 409);
});

test('new operations respect existing authentication and quota pauses without changing metadata', async () => {
  const f = await folder();
  const other = await create();
  await ok(`canvases/${other.id}`, 'DELETE');
  const snapshot = await ok('canvases');
  const requests = [
    ['folders', 'POST', { name: '不应写入' }],
    [`folders/${f.id}`, 'PATCH', { name: '不应修改' }],
    [`folders/${f.id}`, 'DELETE'],
    ['canvases/main', 'PATCH', { folderId: f.id }],
    ['canvases/main', 'DELETE'],
    [`canvases/${other.id}/restore`, 'POST'],
  ];
  db.exec('UPDATE quota SET verified=0');
  for (const [path, method, input] of requests) {
    assert.equal((await call(path, method, input, 'not-authorized')).status, 401);
    assert.equal((await call(path, method, input)).status, 429);
  }
  db.exec('UPDATE quota SET verified=1');
  assert.deepEqual(await ok('canvases'), snapshot);
});

test('invalid names, moves, URLs and missing ids do not create metadata', async () => {
  for (const name of ['', '  ', 'a\u0000b', 'a'.repeat(81), null, 1]) {
    assert.equal((await call('folders', 'POST', { name })).status, 400);
  }
  for (const folderId of [1, [], {}, '', 'a/b', 'a'.repeat(65)]) {
    assert.equal((await call('canvases/main', 'PATCH', { folderId })).status, 400);
  }
  assert.equal((await call('canvases/missing', 'DELETE')).status, 404);
  assert.equal((await call('canvases/missing/restore', 'POST')).status, 404);
  assert.equal((await call('canvases/missing', 'PATCH', { folderId: null })).status, 404);
  assert.equal((await call('folders/missing', 'DELETE')).status, 404);
  assert.equal((await call('folders/missing', 'PATCH', { name: '未找到' })).status, 404);
  assert.equal((await call('canvases/main/restore', 'POST')).status, 409);
  assert.deepEqual((await ok('canvases')).folders, []);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM canvas_organization').get().n, 0);
});

test('200-item caps include stored trash while still allowing restoration at capacity', async () => {
  db.exec(`WITH RECURSIVE nums(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM nums WHERE i<198)
    INSERT INTO canvases(id,name,updated_at) SELECT 'c'||i,'画布'||i,datetime('now') FROM nums;
    INSERT INTO canvas_folders(id,name) SELECT id,name FROM canvases;`);
  for (const path of ['canvases', 'folders']) {
    const result = await Promise.all(['a','b'].map(name => call(path, 'POST', { name })));
    assert.deepEqual(result.map(r => r.status).sort(), [201, 429]);
  }
  await ok('canvases/main', 'DELETE');
  assert.equal((await call('canvases', 'POST', { name: '超限' })).status, 429);
  await ok('canvases/main/restore', 'POST');
  const result = await ok('canvases');
  assert.equal(result.canvases.length, 200);
  assert.equal(result.folders.length, 200);
});
