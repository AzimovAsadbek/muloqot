CREATE TABLE guests (
  id TEXT PRIMARY KEY, name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 48),
  token_hash TEXT NOT NULL UNIQUE, preferences TEXT NOT NULL CHECK(json_valid(preferences)),
  created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, consent_at INTEGER NOT NULL
) STRICT;
CREATE INDEX guests_expiry ON guests(expires_at);
CREATE TABLE rooms (
  id TEXT PRIMARY KEY, title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 64),
  owner_id TEXT NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
  invite_hash TEXT UNIQUE NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX rooms_owner ON rooms(owner_id);
CREATE INDEX rooms_expiry ON rooms(expires_at);
CREATE TABLE members (
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  guest_id TEXT NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
  joined_at INTEGER NOT NULL, removed INTEGER NOT NULL DEFAULT 0 CHECK(removed IN (0,1)),
  PRIMARY KEY(room_id, guest_id)
) STRICT;
CREATE INDEX members_guest ON members(guest_id);
CREATE TABLE messages (
  seq INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
  client_id TEXT NOT NULL, body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 1000),
  kind TEXT NOT NULL CHECK(kind IN ('text','phrase','caption')),
  confidence REAL CHECK(confidence BETWEEN 0 AND 1), created_at INTEGER NOT NULL, edited_at INTEGER,
  UNIQUE(room_id,author_id,client_id)
) STRICT;
CREATE INDEX messages_room_order ON messages(room_id,seq);
CREATE INDEX messages_author ON messages(author_id);
CREATE TABLE audit_events (
  id INTEGER PRIMARY KEY, room_id TEXT REFERENCES rooms(id) ON DELETE CASCADE,
  guest_id TEXT NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
  action TEXT NOT NULL, created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX audit_room ON audit_events(room_id);
CREATE INDEX audit_guest ON audit_events(guest_id);
