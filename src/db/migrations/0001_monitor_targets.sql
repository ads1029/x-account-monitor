CREATE TABLE monitor_targets (
  id BIGSERIAL PRIMARY KEY,
  handle TEXT NOT NULL,
  handle_normalized TEXT NOT NULL,
  poll_interval_minutes INTEGER NOT NULL CHECK (poll_interval_minutes BETWEEN 3 AND 5),
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  disabled_at TIMESTAMPTZ,
  UNIQUE (handle_normalized)
);
