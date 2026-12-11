-- Files attached to an inquiry (worker/index.ts). Objects live in the private
-- R2 bucket bound as UPLOADS, keyed "inquiries/<inquiry id>/<n>-<name>".
-- r2_key is NULL when the Worker has no R2 binding (email attachment only).
CREATE TABLE IF NOT EXISTS inquiry_files (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  inquiry_id   INTEGER NOT NULL REFERENCES inquiries (id),
  r2_key       TEXT,
  filename     TEXT    NOT NULL,
  content_type TEXT,
  size         INTEGER NOT NULL,
  created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_inquiry_files_inquiry_id ON inquiry_files (inquiry_id);
