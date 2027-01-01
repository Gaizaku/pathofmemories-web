CREATE TABLE IF NOT EXISTS discord_gear_guide (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  channel_id TEXT NOT NULL,
  channel_name TEXT NOT NULL,
  guild_id TEXT NOT NULL,
  message_id TEXT,
  body TEXT NOT NULL,
  revision INTEGER NOT NULL,
  updated_by TEXT NOT NULL,
  locked_until INTEGER NOT NULL DEFAULT 0
);
