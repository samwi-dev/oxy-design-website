-- Inquiries submitted from the website form (functions/api/inquiry.ts)
CREATE TABLE IF NOT EXISTS inquiries (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  name         TEXT    NOT NULL,
  email        TEXT    NOT NULL,
  company      TEXT,
  inquiry_type TEXT    NOT NULL CHECK (inquiry_type IN ('product', 'brand', 'oem-odm', 'press', 'other')),
  message      TEXT    NOT NULL,
  lang         TEXT    NOT NULL DEFAULT 'zh',
  page         TEXT,
  ip           TEXT,
  user_agent   TEXT,
  notified     INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_inquiries_created_at ON inquiries (created_at);
