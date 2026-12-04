ALTER TABLE messages ADD COLUMN revision INTEGER NOT NULL DEFAULT 1 CHECK(revision > 0);
ALTER TABLE members ADD COLUMN generation TEXT NOT NULL DEFAULT '';
UPDATE members SET generation=lower(hex(randomblob(16)));
CREATE TRIGGER member_generation AFTER INSERT ON members WHEN NEW.generation='' BEGIN
  UPDATE members SET generation=lower(hex(randomblob(16))) WHERE room_id=NEW.room_id AND guest_id=NEW.guest_id;
END;

CREATE TABLE guest_communication (
  guest_id TEXT PRIMARY KEY REFERENCES guests(id) ON DELETE CASCADE,
  choices TEXT NOT NULL CHECK(json_valid(choices)),
  revision INTEGER NOT NULL, asr_epoch INTEGER NOT NULL, tts_epoch INTEGER NOT NULL
) STRICT;

CREATE TABLE operation_receipts (
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
  generation TEXT NOT NULL, op_id TEXT NOT NULL, signature TEXT,
  message_id TEXT NOT NULL, revision INTEGER NOT NULL, draft_id TEXT UNIQUE,
  PRIMARY KEY(room_id,author_id,generation,op_id)
) STRICT;
INSERT INTO operation_receipts(room_id,author_id,generation,op_id,message_id,revision)
SELECT messages.room_id,author_id,members.generation,client_id,messages.id,revision FROM messages
JOIN members ON members.room_id=messages.room_id AND members.guest_id=messages.author_id;

CREATE TABLE private_drafts (
  id TEXT PRIMARY KEY, room_id TEXT NOT NULL, author_id TEXT NOT NULL, generation TEXT NOT NULL,
  turn_id TEXT NOT NULL, revision INTEGER NOT NULL, signature TEXT NOT NULL,
  consent_epoch INTEGER NOT NULL, confidence REAL, expires_at INTEGER NOT NULL,
  UNIQUE(room_id,author_id,generation,turn_id),
  FOREIGN KEY(room_id,author_id) REFERENCES members(room_id,guest_id) ON DELETE CASCADE
) STRICT;
CREATE INDEX private_drafts_expiry ON private_drafts(expires_at);
CREATE INDEX receipts_author ON operation_receipts(author_id);
-- A rollback to a pre-review writer cannot reintroduce automatic captions on this volume.
ALTER TABLE messages ADD COLUMN approved_draft TEXT;
CREATE TRIGGER caption_requires_review BEFORE INSERT ON messages WHEN NEW.kind='caption' BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM private_drafts d JOIN members m ON m.room_id=d.room_id AND m.guest_id=d.author_id
    WHERE d.id=NEW.approved_draft AND d.room_id=NEW.room_id AND d.author_id=NEW.author_id
      AND d.generation=m.generation AND m.removed=0 AND d.expires_at>=NEW.created_at
  ) THEN RAISE(ABORT,'caption_review_required') END;
END;
