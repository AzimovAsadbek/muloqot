import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createHash } from 'node:crypto';
import {
  HISTORY_LIMIT,
  preferences,
  communicationChoices,
  initialChoices,
} from '@muloqot/contracts';
import type {
  Communication,
  Choices,
  Guest,
  Member,
  Message,
  RoomState,
  RoomSummary,
} from '@muloqot/contracts';

export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export class Fault extends Error {
  readonly status: number;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
  }
}

export class Store {
  readonly db: DatabaseSync;
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(path);
    this.db.exec(
      'PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON; PRAGMA busy_timeout=4000',
    );
    const migrations = new URL('../migrations/', import.meta.url);
    this.db.exec(
      'CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL) STRICT',
    );
    for (const name of readdirSync(migrations)
      .filter((p) => p.endsWith('.sql'))
      .sort()) {
      this.transaction(() => {
        if (this.one('SELECT name FROM schema_migrations WHERE name=?', name)) return;
        this.db.exec(readFileSync(new URL(name, migrations), 'utf8'));
        this.run('INSERT INTO schema_migrations VALUES (?,?)', name, Date.now());
      });
    }
  }
  one<T>(query: string, ...params: SQLInputValue[]): T | undefined {
    return this.db.prepare(query).get(...params) as T | undefined;
  }
  all<T>(query: string, ...params: SQLInputValue[]): T[] {
    return this.db.prepare(query).all(...params) as T[];
  }
  run(query: string, ...params: SQLInputValue[]) {
    return this.db.prepare(query).run(...params);
  }
  transaction<T>(work: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  guest(token: string | undefined): Guest {
    const row =
      token &&
      this.one<{ id: string; name: string; preferences: string; expiresAt: number }>(
        'SELECT id,name,preferences,expires_at AS expiresAt FROM guests WHERE token_hash=? AND expires_at>?',
        digest(token),
        Date.now(),
      );
    if (!row) throw new Fault(401, 'guest_required');
    const communication = this.communication(row.id);
    return {
      ...row,
      preferences: {
        ...preferences.parse(JSON.parse(row.preferences)),
        showCaptions: communication.receiveModes.includes('captions'),
      },
      communication,
    };
  }
  communication(id: string): Communication {
    const row = this.one<{
      choices: string | null;
      revision: number | null;
      asrEpoch: number | null;
      ttsEpoch: number | null;
      legacyCaptions: number;
    }>(
      `SELECT c.choices,c.revision,c.asr_epoch AS asrEpoch,c.tts_epoch AS ttsEpoch,
              json_extract(g.preferences,'$.showCaptions') AS legacyCaptions
         FROM guests g LEFT JOIN guest_communication c ON g.id=c.guest_id WHERE g.id=?`,
      id,
    );
    const choices: Choices = row?.choices
      ? communicationChoices.parse(JSON.parse(row.choices))
      : { ...initialChoices, receiveModes: row?.legacyCaptions ? ['text', 'captions'] : ['text'] };
    return {
      ...choices,
      schemaVersion: 2,
      revision: row?.revision ?? 1,
      asrEpoch: row?.asrEpoch ?? 1,
      ttsEpoch: row?.ttsEpoch ?? 1,
    };
  }
  setCommunication(id: string, baseRevision: number, changes: Partial<Choices>) {
    const current = this.communication(id);
    if (current.revision !== baseRevision) throw new Fault(409, 'stale_revision');
    const { responseModes, receiveModes, asr, tts } = current;
    const next = communicationChoices.parse({ responseModes, receiveModes, asr, tts, ...changes });
    this.run(
      'INSERT OR REPLACE INTO guest_communication VALUES (?,?,?,?,?)',
      id,
      JSON.stringify(next),
      baseRevision + 1,
      current.asrEpoch + Number(asr !== next.asr),
      current.ttsEpoch + Number(tts !== next.tts),
    );
    if (asr && !next.asr) this.run('DELETE FROM private_drafts WHERE author_id=?', id);
    if (asr !== next.asr) this.audit(id, next.asr ? 'asr_granted' : 'asr_revoked');
    if (tts !== next.tts) this.audit(id, next.tts ? 'tts_granted' : 'tts_revoked');
  }
  generation(roomId: string, guestId: string) {
    const row = this.one<{ generation: string }>(
      'SELECT generation FROM members WHERE room_id=? AND guest_id=? AND removed=0',
      roomId,
      guestId,
    );
    if (!row) throw new Fault(404, 'room_unavailable');
    return row.generation;
  }
  lists(guestId: string, roomId?: string): RoomSummary[] {
    return this.all<RoomSummary>(
      `SELECT r.id,r.title,r.owner_id AS ownerId,r.expires_at AS expiresAt,
      (SELECT count(*) FROM members m JOIN guests g ON g.id=m.guest_id WHERE m.room_id=r.id AND m.removed=0 AND g.expires_at>?) AS count
      FROM rooms r JOIN members me ON me.room_id=r.id JOIN guests host ON host.id=r.owner_id
      WHERE me.guest_id=? AND me.removed=0 AND r.expires_at>? AND host.expires_at>? AND (? IS NULL OR r.id=?) ORDER BY r.created_at DESC`,
      Date.now(),
      guestId,
      Date.now(),
      Date.now(),
      roomId ?? null,
      roomId ?? null,
    );
  }
  room(id: string, guestId: string): RoomSummary {
    const room = this.lists(guestId, id)[0];
    if (!room) throw new Fault(404, 'room_unavailable');
    return room;
  }
  snapshot(room: RoomSummary, guestId: string): RoomState {
    const members = this.all<Member>(
      'SELECT g.id,g.name FROM members m JOIN guests g ON g.id=m.guest_id WHERE room_id=? AND removed=0 AND g.expires_at>? ORDER BY joined_at,g.id',
      room.id,
      Date.now(),
    );
    const messages = this.all<Message>(
      `SELECT m.id,m.revision,author_id AS authorId,g.name AS authorName,body,kind,confidence,m.created_at AS createdAt,edited_at AS editedAt
      FROM messages m JOIN guests g ON g.id=m.author_id WHERE m.room_id=? AND g.expires_at>? ORDER BY seq DESC LIMIT ?`,
      room.id,
      Date.now(),
      HISTORY_LIMIT,
    ).reverse();
    return { room, members, messages, memberGeneration: this.generation(room.id, guestId) };
  }
  audit(guestId: string, action: string, roomId: string | null = null) {
    this.run(
      'INSERT INTO audit_events (guest_id,room_id,action,created_at) VALUES (?,?,?,?)',
      guestId,
      roomId,
      action,
      Date.now(),
    );
  }
  prune() {
    this.transaction(() => {
      this.run('DELETE FROM private_drafts WHERE expires_at<=?', Date.now());
      this.run('DELETE FROM rooms WHERE expires_at<=?', Date.now());
      this.run('DELETE FROM guests WHERE expires_at<=?', Date.now());
    });
    this.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  }
}
