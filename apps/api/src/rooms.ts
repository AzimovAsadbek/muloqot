import { randomBytes, randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  ROOM_HOURS,
  ROOM_LIMIT,
  HISTORY_LIMIT,
  createRoom,
  joinRoom,
  messageInput,
  editInput,
} from '@muloqot/contracts';
import { Store, Fault, digest } from './store.ts';
import type { RoomEvents } from './realtime.ts';

export function routes(app: FastifyInstance, store: Store, events: RoomEvents, cookie: string) {
  const member = (req: FastifyRequest<{ Params: { id: string } }>) => {
    const guest = store.guest(req.cookies[cookie]);
    return { guest, room: store.room(req.params.id, guest.id) };
  };
  const owner = (req: FastifyRequest<{ Params: { id: string } }>) => {
    const r = member(req);
    if (r.room.ownerId !== r.guest.id) throw new Fault(403, 'owner_required');
    return r;
  };
  const secret = () => randomBytes(24).toString('base64url');
  app.get('/rooms', (req) => ({ rooms: store.lists(store.guest(req.cookies[cookie]).id) }));
  app.post('/rooms', (req, reply) => {
    const guest = store.guest(req.cookies[cookie]);
    const { title } = createRoom.parse(req.body);
    const id = randomUUID(),
      invite = secret(),
      now = Date.now();
    store.transaction(() => {
      if (store.lists(guest.id).filter((r) => r.ownerId === guest.id).length >= 8)
        throw new Fault(429, 'room_limit');
      store.run(
        'INSERT INTO rooms VALUES (?,?,?,?,?,?)',
        id,
        title,
        guest.id,
        digest(invite),
        now,
        Math.min(guest.expiresAt, now + ROOM_HOURS * 3600000),
      );
      store.run(
        'INSERT INTO members (room_id,guest_id,joined_at) VALUES (?,?,?)',
        id,
        guest.id,
        now,
      );
      store.audit(guest.id, 'create', id);
    });
    return reply.code(201).send({ room: store.room(id, guest.id), invite });
  });
  app.post('/rooms/join', (req) => {
    const guest = store.guest(req.cookies[cookie]);
    const { invite } = joinRoom.parse(req.body);
    const id = store.transaction(() => {
      const r = store.one<{ id: string }>(
        'SELECT r.id FROM rooms r JOIN guests g ON g.id=r.owner_id WHERE r.invite_hash=? AND r.expires_at>? AND g.expires_at>?',
        digest(invite),
        Date.now(),
        Date.now(),
      );
      if (!r) throw new Fault(404, 'invite_unavailable');
      const prev = store.one<{ removed: number }>(
        'SELECT removed FROM members WHERE room_id=? AND guest_id=?',
        r.id,
        guest.id,
      );
      if (prev?.removed) throw new Fault(404, 'invite_unavailable');
      if (!prev) {
        const seats = store.one<{ n: number }>(
          'SELECT count(*) AS n FROM members m JOIN guests g ON g.id=m.guest_id WHERE m.room_id=? AND removed=0 AND g.expires_at>?',
          r.id,
          Date.now(),
        )!;
        if (seats.n >= ROOM_LIMIT) throw new Fault(409, 'room_full');
        store.run(
          'INSERT INTO members (room_id,guest_id,joined_at) VALUES (?,?,?)',
          r.id,
          guest.id,
          Date.now(),
        );
        store.audit(guest.id, 'join', r.id);
      }
      return r.id;
    });
    events.changed(id);
    return { room: store.room(id, guest.id) };
  });
  app.get<{ Params: { id: string } }>('/rooms/:id', (req) => store.snapshot(member(req).room));
  app.post<{ Params: { id: string } }>('/rooms/:id/invite', (req) => {
    const { room, guest } = owner(req);
    const invite = secret();
    store.transaction(() => {
      store.run('UPDATE rooms SET invite_hash=? WHERE id=?', digest(invite), room.id);
      store.audit(guest.id, 'rotate_invite', room.id);
    });
    return { invite };
  });
  app.delete<{ Params: { id: string; guestId: string } }>('/rooms/:id/members/:guestId', (req) => {
    const { room, guest } = owner(req);
    const target = req.params.guestId;
    if (target === guest.id) throw new Fault(409, 'owner_must_end');
    const invite = secret();
    store.transaction(() => {
      if (
        !store.run(
          'UPDATE members SET removed=1 WHERE room_id=? AND guest_id=? AND removed=0',
          room.id,
          target,
        ).changes
      )
        throw new Fault(404, 'member_missing');
      store.run('UPDATE rooms SET invite_hash=? WHERE id=?', digest(invite), room.id);
      store.audit(guest.id, 'remove', room.id);
    });
    events.changed(room.id);
    return { invite };
  });
  app.post<{ Params: { id: string } }>('/rooms/:id/leave', (req, reply) => {
    const { guest, room } = member(req);
    if (guest.id === room.ownerId) throw new Fault(409, 'owner_must_end');
    store.transaction(() => {
      store.run('DELETE FROM members WHERE room_id=? AND guest_id=?', room.id, guest.id);
      store.audit(guest.id, 'leave', room.id);
    });
    events.changed(room.id);
    return reply.code(204).send();
  });
  app.delete<{ Params: { id: string } }>('/rooms/:id', (req, reply) => {
    const { room } = owner(req);
    store.run('DELETE FROM rooms WHERE id=?', room.id);
    events.changed(room.id);
    return reply.code(204).send();
  });
  app.post<{ Params: { id: string } }>('/rooms/:id/messages', (req, reply) => {
    const { room, guest } = member(req);
    const m = messageInput.parse(req.body);
    if (m.kind === 'caption' && !guest.preferences.speechConsent)
      throw new Fault(403, 'speech_consent_required');
    const prior = store.one<{ id: string; body: string }>(
      'SELECT id,body FROM messages WHERE room_id=? AND author_id=? AND client_id=?',
      room.id,
      guest.id,
      m.clientId,
    );
    if (prior) return m.kind === 'caption' ? prior : { id: prior.id };
    const id = randomUUID();
    store.transaction(() => {
      store.run(
        'INSERT INTO messages (id,room_id,author_id,client_id,body,kind,confidence,created_at) VALUES (?,?,?,?,?,?,?,?)',
        id,
        room.id,
        guest.id,
        m.clientId,
        m.body,
        m.kind,
        m.kind === 'caption' ? (m.confidence ?? null) : null,
        Date.now(),
      );
      store.run(
        'DELETE FROM messages WHERE room_id=? AND seq <= (SELECT seq FROM messages WHERE room_id=? ORDER BY seq DESC LIMIT 1 OFFSET ?)',
        room.id,
        room.id,
        HISTORY_LIMIT,
      );
    });
    events.changed(room.id);
    return reply.code(201).send({ id });
  });
  type MessagePath = { Params: { id: string; messageId: string } };
  app.patch<MessagePath>('/rooms/:id/messages/:messageId', (req, reply) => {
    const { room, guest } = member(req);
    const { body } = editInput.parse(req.body);
    if (
      !store.run(
        'UPDATE messages SET body=?,edited_at=? WHERE room_id=? AND id=? AND author_id=?',
        body,
        Date.now(),
        room.id,
        req.params.messageId,
        guest.id,
      ).changes
    )
      throw new Fault(404, 'message_missing');
    events.changed(room.id);
    return reply.code(204).send();
  });
  app.delete<MessagePath>('/rooms/:id/messages/:messageId', (req, reply) => {
    const { room, guest } = member(req);
    if (
      !store.run(
        'DELETE FROM messages WHERE room_id=? AND id=? AND author_id=?',
        room.id,
        req.params.messageId,
        guest.id,
      ).changes
    )
      throw new Fault(404, 'message_missing');
    events.changed(room.id);
    return reply.code(204).send();
  });
}
