-- Existing canvases without metadata remain active at the root. Neither scene
-- bodies nor revisions need to be copied or rewritten during this migration.
CREATE TABLE IF NOT EXISTS canvas_folders (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 80)
);

CREATE TABLE IF NOT EXISTS canvas_organization (
  canvas_id TEXT PRIMARY KEY NOT NULL REFERENCES canvases(id),
  folder_id TEXT REFERENCES canvas_folders(id) ON DELETE SET NULL,
  deleted_at TEXT
);

CREATE INDEX IF NOT EXISTS canvas_organization_folder
  ON canvas_organization(folder_id, deleted_at);
