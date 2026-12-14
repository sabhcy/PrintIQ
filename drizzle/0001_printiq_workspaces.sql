CREATE TABLE IF NOT EXISTS printiq_workspaces (
  user_id TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL,
  datasets TEXT NOT NULL
);
