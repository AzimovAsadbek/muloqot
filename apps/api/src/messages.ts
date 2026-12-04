import { createHmac, randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  approveDraft,
  editInput,
  HISTORY_LIMIT,
  messageInput,
  operationId,
  positiveRevision,
  reviseDraft,
  type Guest,
  type Transcript,
} from '@muloqot/contracts';
import { Fault, Store } from './store.ts';
import type { RoomEvents } from './realtime.ts';

type RoomRequest = FastifyRequest<{ Params: { id: string } }>;
export interface Scope {
  room: string;
  guest: Guest;
  generation: string;
  key: string;
  end: number;
}
export function scope(store: Store, req: RoomRequest, cookie: string, required = true): Scope {
  const key = req.cookies[cookie];
  const guest = store.guest(key);
  const room = store.room(req.params.id, guest.id);
  const generation = store.generation(room.id, guest.id);
  const expected = req.headers['x-member-generation'];
  if (expected === undefined && required) throw new Fault(409, 'client_update_required');
  if (expected !== undefined && expected !== generation) throw new Fault(409, 'membership_changed');
  return {
    room: room.id,
    guest,
    generation,
    key: key!,
    end: Math.min(room.expiresAt, guest.expiresAt),
  };
}
function signature(s: Scope, ...parts: unknown[]) {
  return createHmac('sha256', s.key)
    .update(JSON.stringify(['imkon/v2', s.room, s.guest.id, s.generation, ...parts]))
    .digest('hex');
}
interface Receipt {
  id: string;
  messageRevision: number;
  signature: string | null;
}
function receipt(store: Store, s: Scope, op: string) {
  return store.one<Receipt>(
    'SELECT message_id AS id,revision AS messageRevision,signature FROM operation_receipts WHERE room_id=? AND author_id=? AND generation=? AND op_id=?',
    s.room,
    s.guest.id,
    s.generation,
    op,
  );
}
function outcome(store: Store, s: Scope, r: Receipt) {
  const current = store.one('SELECT id FROM messages WHERE room_id=? AND id=?', s.room, r.id);
  return {
    id: r.id,
    messageId: r.id,
    messageRevision: r.messageRevision,
    state: current ? 'accepted' : 'accepted_unavailable',
  };
}
function record(
  store: Store,
  s: Scope,
  op: string,
  mark: string,
  id: string,
  revision: number,
  draft: string | null = null,
) {
  const count = store.one<{ n: number }>(
    'SELECT count(*) AS n FROM operation_receipts WHERE room_id=? AND author_id=?',
    s.room,
    s.guest.id,
  )!.n;
  if (count >= 4096) throw new Fault(429, 'operation_limit');
  store.run(
    'INSERT INTO operation_receipts(room_id,author_id,generation,op_id,signature,message_id,revision,draft_id) VALUES(?,?,?,?,?,?,?,?)',
    s.room,
    s.guest.id,
    s.generation,
    op,
    mark,
    id,
    revision,
    draft,
  );
  return { id, messageRevision: revision, signature: mark };
}
function replay(store: Store, s: Scope, op: string, mark: string, legacySend = false) {
  const old = receipt(store, s, op);
  if (!old) return;
  if (old.signature === null ? !legacySend : old.signature !== mark)
    throw new Fault(409, 'operation_conflict');
  return outcome(store, s, old);
}
function insert(
  store: Store,
  s: Scope,
  op: string,
  body: string,
  kind: string,
  confidence: number | null,
  approvedDraft: string | null = null,
) {
  const id = randomUUID();
  if (
    store.one(
      'SELECT id FROM messages WHERE room_id=? AND author_id=? AND client_id=?',
      s.room,
      s.guest.id,
      op,
    )
  )
    throw new Fault(409, 'operation_conflict');
  store.run(
    'INSERT INTO messages(id,room_id,author_id,client_id,body,kind,confidence,created_at,approved_draft) VALUES(?,?,?,?,?,?,?,?,?)',
    id,
    s.room,
    s.guest.id,
    op,
    body,
    kind,
    confidence,
    Date.now(),
    approvedDraft,
  );
  store.run(
    'DELETE FROM messages WHERE room_id=? AND seq <= (SELECT seq FROM messages WHERE room_id=? ORDER BY seq DESC LIMIT 1 OFFSET ?)',
    s.room,
    s.room,
    HISTORY_LIMIT,
  );
  return id;
}

interface DraftRow {
  id: string;
  revision: number;
  signature: string;
  confidence: number | null;
  expires_at: number;
  consent_epoch: number;
}
function ownedDraft(store: Store, s: Scope, id: string) {
  const d = store.one<DraftRow>(
    'SELECT * FROM private_drafts WHERE id=? AND room_id=? AND author_id=? AND generation=? AND expires_at>?',
    id,
    s.room,
    s.guest.id,
    s.generation,
    Date.now(),
  );
  if (!d) throw new Fault(404, 'draft_unavailable');
  if (!s.guest.communication.asr || d.consent_epoch !== s.guest.communication.asrEpoch)
    throw new Fault(403, 'speech_consent_required');
  return d;
}
const deadline = (s: Scope) => Math.min(s.end, Date.now() + 600000);
export function createDraft(store: Store, s: Scope, turn: string, transcript: Transcript) {
  const draftId = randomUUID(),
    expiresAt = deadline(s);
  return store.transaction(() => {
    store.run('DELETE FROM private_drafts WHERE expires_at<=?', Date.now());
    if (
      store.one(
        'SELECT id FROM private_drafts WHERE room_id=? AND author_id=? AND generation=? AND turn_id=?',
        s.room,
        s.guest.id,
        s.generation,
        turn,
      )
    )
      throw new Fault(409, 'turn_already_used');
    if (
      store.one<{ n: number }>(
        'SELECT count(*) AS n FROM private_drafts WHERE author_id=?',
        s.guest.id,
      )!.n >= 12
    )
      throw new Fault(429, 'draft_limit');
    store.run(
      'INSERT INTO private_drafts VALUES(?,?,?,?,?,?,?,?,?,?)',
      draftId,
      s.room,
      s.guest.id,
      s.generation,
      turn,
      1,
      signature(s, 'draft', draftId, 1, transcript.text),
      s.guest.communication.asrEpoch,
      transcript.confidence,
      expiresAt,
    );
    return { ...transcript, draftId, draftRevision: 1, expiresAt };
  });
}
export function messageRoutes(
  app: FastifyInstance,
  store: Store,
  events: RoomEvents,
  cookie: string,
) {
  type Room = { Params: { id: string } };
  type MessagePath = { Params: { id: string; message: string } };
  type DraftPath = { Params: { id: string; draft: string } };
  const root = '/rooms/:id';
  app.get<{ Params: { id: string; op: string } }>(root + '/operations/:op', (req) => {
    const s = scope(store, req, cookie),
      r = receipt(store, s, operationId.parse(req.params.op));
    if (!r) throw new Fault(404, 'operation_missing');
    return outcome(store, s, r);
  });
  app.post<Room>(root + '/messages', (req, reply) => {
    const s = scope(store, req, cookie, false),
      m = messageInput.parse(req.body);
    if (m.kind === 'caption') throw new Fault(409, 'client_update_required');
    const result = store.transaction(() => {
      const mark = signature(s, 'send', m.kind, m.body);
      const prior = replay(store, s, m.clientId, mark, true);
      if (prior) return prior;
      const id = insert(store, s, m.clientId, m.body, m.kind, null);
      const entry = record(store, s, m.clientId, mark, id, 1);
      reply.code(201);
      return outcome(store, s, entry);
    });
    if (reply.statusCode === 201) events.changed(s.room);
    return result;
  });
  for (const method of ['PATCH', 'DELETE'] as const)
    app.route<MessagePath>({
      method,
      url: root + '/messages/:message',
      handler: (req, reply) => {
        const s = scope(store, req, cookie, false),
          id = req.params.message;
        const guarded =
          req.headers['x-operation-id'] !== undefined &&
          req.headers['x-base-revision'] !== undefined &&
          req.headers['x-member-generation'] !== undefined;
        const body = method === 'PATCH' ? editInput.parse(req.body).body : null;
        let changed = false;
        const result = store.transaction(() => {
          const own = store.one<{ revision: number }>(
            'SELECT revision FROM messages WHERE room_id=? AND author_id=? AND id=?',
            s.room,
            s.guest.id,
            id,
          );
          if (!guarded)
            throw new Fault(own ? 409 : 404, own ? 'client_update_required' : 'message_missing');
          const op = operationId.parse(req.headers['x-operation-id']);
          const base = positiveRevision.parse(Number(req.headers['x-base-revision']));
          const mark = signature(s, method, id, base, body);
          const prior = replay(store, s, op, mark);
          if (prior) return prior;
          if (!own) throw new Fault(404, 'message_missing');
          if (own.revision !== base) throw new Fault(409, 'stale_revision');
          if (body !== null)
            store.run(
              'UPDATE messages SET body=?,revision=revision+1,edited_at=? WHERE id=?',
              body,
              Date.now(),
              id,
            );
          else store.run('DELETE FROM messages WHERE id=?', id);
          changed = true;
          return outcome(store, s, record(store, s, op, mark, id, base + 1));
        });
        if (changed) events.changed(s.room);
        return reply.send(result);
      },
    });
  app.patch<DraftPath>(root + '/drafts/:draft', (req) => {
    const s = scope(store, req, cookie),
      input = reviseDraft.parse(req.body);
    return store.transaction(() => {
      const d = ownedDraft(store, s, req.params.draft);
      const changed = 'body' in input;
      const revision = input.baseRevision + Number(changed);
      const mark = changed ? signature(s, 'draft', d.id, revision, input.body) : d.signature;
      if (
        d.revision !== input.baseRevision &&
        !(changed && d.revision === revision && d.signature === mark)
      )
        throw new Fault(409, 'stale_revision');
      const expiresAt = deadline(s);
      store.run(
        'UPDATE private_drafts SET revision=?,signature=?,expires_at=? WHERE id=?',
        revision,
        mark,
        expiresAt,
        d.id,
      );
      return { draftRevision: revision, expiresAt };
    });
  });
  app.delete<DraftPath>(root + '/drafts/:draft', (req, reply) => {
    const s = scope(store, req, cookie),
      d = ownedDraft(store, s, req.params.draft);
    if (d.revision !== positiveRevision.parse(Number(req.headers['x-base-revision'])))
      throw new Fault(409, 'stale_revision');
    store.run('DELETE FROM private_drafts WHERE id=?', d.id);
    return reply.code(204).send();
  });
  app.post<DraftPath>(root + '/drafts/:draft/approve', (req, reply) => {
    const s = scope(store, req, cookie),
      input = approveDraft.parse(req.body),
      draft = req.params.draft;
    const result = store.transaction(() => {
      const mark = signature(s, 'approve', draft, input.baseRevision, input.body);
      const prior = replay(store, s, input.opId, mark);
      if (prior) return prior;
      const approved = store.one<Receipt>(
        'SELECT message_id AS id,revision AS messageRevision,signature FROM operation_receipts WHERE draft_id=? AND room_id=? AND author_id=? AND generation=?',
        draft,
        s.room,
        s.guest.id,
        s.generation,
      );
      if (approved) {
        if (approved.signature !== mark) throw new Fault(409, 'stale_revision');
        return outcome(
          store,
          s,
          record(store, s, input.opId, mark, approved.id, approved.messageRevision),
        );
      }
      const d = ownedDraft(store, s, draft);
      if (
        d.revision !== input.baseRevision ||
        signature(s, 'draft', d.id, d.revision, input.body) !== d.signature
      )
        throw new Fault(409, 'stale_revision');
      const id = insert(store, s, input.opId, input.body, 'caption', d.confidence, d.id);
      const r = record(store, s, input.opId, mark, id, 1, draft);
      store.run('DELETE FROM private_drafts WHERE id=?', draft);
      reply.code(201);
      return outcome(store, s, r);
    });
    if (reply.statusCode === 201) events.changed(s.room);
    return result;
  });
}
