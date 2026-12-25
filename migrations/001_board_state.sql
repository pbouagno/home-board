CREATE TABLE IF NOT EXISTS board_state (
  id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL,
  updated_at BIGINT NOT NULL,
  data JSONB NOT NULL
);

INSERT INTO board_state (id, revision, updated_at, data)
VALUES
  ('production', 0, 0, '{}'::jsonb),
  ('preview', 0, 0, '{}'::jsonb)
ON CONFLICT (id) DO NOTHING;
