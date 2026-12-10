CREATE TABLE IF NOT EXISTS remote_sessions (
  id TEXT PRIMARY KEY,
  hostname TEXT NOT NULL,
  requestedBy TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  screenWidth INTEGER DEFAULT 0,
  screenHeight INTEGER DEFAULT 0,
  frameData TEXT,
  frameSeq INTEGER DEFAULT 0,
  pendingInputs TEXT,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_remote_sessions_host ON remote_sessions(hostname);
