import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createHash } from 'node:crypto';
import type {
  Guest,
  Member,
  Message,
  Preferences,
  RoomState,
  RoomSummary,
} from '@muloqot/contracts';
import { HISTORY_LIMIT } from '@muloqot/contracts';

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
    return { ...row, preferences: JSON.parse(row.preferences) as Preferences };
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
  snapshot(room: RoomSummary): RoomState {
    const members = this.all<Member>(
      'SELECT g.id,g.name FROM members m JOIN guests g ON g.id=m.guest_id WHERE room_id=? AND removed=0 AND g.expires_at>? ORDER BY joined_at,g.id',
      room.id,
      Date.now(),
    );
    const messages = this.all<Message>(
      `SELECT m.id,author_id AS authorId,g.name AS authorName,body,kind,confidence,m.created_at AS createdAt,edited_at AS editedAt
      FROM messages m JOIN guests g ON g.id=m.author_id WHERE m.room_id=? AND g.expires_at>? ORDER BY seq DESC LIMIT ?`,
      room.id,
      Date.now(),
      HISTORY_LIMIT,
    ).reverse();
    return { room, members, messages };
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
      this.run('DELETE FROM rooms WHERE expires_at<=?', Date.now());
      this.run('DELETE FROM guests WHERE expires_at<=?', Date.now());
    });
    this.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  }
}
