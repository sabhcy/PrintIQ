CREATE TABLE IF NOT EXISTS printiq_members (
  email TEXT PRIMARY KEY NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('viewer','editor'))
);
