import type { FastifyInstance, FastifyRequest } from 'fastify';
import { randomBytes } from 'node:crypto';
import {
  localGrant,
  messageVoice,
  operationId,
  playbackInput,
  type LocalGrant,
  type Transcript,
} from '@muloqot/contracts';
import { Fault, Store, digest } from './store.ts';
import type { Settings } from './config.ts';
import { createDraft, scope, type Scope } from './messages.ts';

export async function speechStatus(url: string) {
  if (url) {
    try {
      const res = await fetch(url + '/health', { signal: AbortSignal.timeout(1800) });
      if (res.ok) {
        const b = await res.json();
        return { transcription: b.transcription === true, synthesis: b.synthesis === true };
      }
    } catch {
      /* Optional service. */
    }
  }
  return { transcription: false, synthesis: false };
}
type Operation = 'transcribe' | 'synthesize';
const budget = {
  config: { rateLimit: { max: 40, timeWindow: '1 minute', groupId: 'private-voice' } },
};
function audioBody(input: unknown) {
  if (!Buffer.isBuffer(input) || input.length < 45 || input.length > 330000)
    throw new Fault(400, 'invalid_audio');
  return new Uint8Array(input);
}
function authorize(s: Scope, purpose: 'asr' | 'tts', rawEpoch: unknown) {
  const c = s.guest.communication;
  if (!c[purpose]) throw new Fault(403, 'speech_consent_required');
  if (Number(rawEpoch) !== (purpose === 'asr' ? c.asrEpoch : c.ttsEpoch))
    throw new Fault(409, 'consent_changed');
}
export function registerSpeech(
  app: FastifyInstance,
  store: Store,
  cookie: string,
  settings: Settings,
) {
  const { speechUrl: url, asrEnabled, ttsEnabled } = settings;
  const local = {
    asr: settings.localSpeech && settings.localAsr && asrEnabled,
    tts: settings.localSpeech && settings.localTts && ttsEnabled,
  };
  app.addContentTypeParser(
    'audio/wav',
    { parseAs: 'buffer', bodyLimit: 330000 },
    (_req, body, done) => done(null, body),
  );
  let active = 0;
  async function run(op: Operation, body: Uint8Array<ArrayBuffer> | string) {
    if (!url || (op === 'transcribe' ? !asrEnabled : !ttsEnabled))
      throw new Fault(503, 'speech_unavailable');
    const start = performance.now();
    const record = (outcome: string) =>
      app.log.info(
        { operation: op, outcome, ms: Math.round(performance.now() - start) },
        'speech_operation',
      );
    if (active >= 2) {
      record('busy');
      throw new Fault(429, 'speech_busy');
    }
    active++;
    let outcome = 'unavailable';
    try {
      const res = await fetch(url + '/' + op, {
        method: 'POST',
        headers: { 'content-type': op === 'transcribe' ? 'audio/wav' : 'application/json' },
        body,
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) {
        await res.body?.cancel();
        if (res.status === 429) throw new Fault(429, 'speech_busy');
        throw new Fault(
          [400, 422].includes(res.status) ? 400 : 503,
          [400, 422].includes(res.status) ? 'invalid_audio' : 'speech_unavailable',
        );
      }
      if (op === 'synthesize') {
        const bytes = Buffer.from(await res.arrayBuffer());
        if (!bytes.length) throw new Fault(502, 'speech_unavailable');
        outcome = 'ok';
        return bytes;
      }
      const b: Transcript = await res.json();
      if (
        !b ||
        typeof b.text !== 'string' ||
        !(
          b.confidence === null ||
          (Number.isFinite(b.confidence) && b.confidence >= 0 && b.confidence <= 1)
        )
      )
        throw new Fault(502, 'speech_unavailable');
      const text = b.text.trim().slice(0, 1000);
      outcome = text ? 'ok' : 'empty';
      return { text, confidence: b.confidence };
    } catch (e) {
      if (e instanceof Fault && e.message === 'speech_busy') outcome = 'busy';
      if (e instanceof Fault && e.message === 'invalid_audio') outcome = 'invalid';
      if (e instanceof Error && e.name === 'TimeoutError') outcome = 'timeout';
      if (e instanceof Fault) throw e;
      throw new Fault(503, 'speech_unavailable');
    } finally {
      active--;
      record(outcome);
    }
  }
  type Room = { Params: { id: string } };
  app.post<Room>('/rooms/:id/speech/transcribe', (req) => {
    scope(store, req, cookie, false);
    throw new Fault(409, 'client_update_required');
  });
  app.post<Room>('/rooms/:id/drafts/transcribe', budget, async (req, reply) => {
    const check = () => {
      const s = scope(store, req, cookie);
      authorize(s, 'asr', req.headers['x-consent-epoch']);
      return s;
    };
    check();
    const turn = operationId.parse(req.headers['x-turn-id']);
    const result = (await run('transcribe', audioBody(req.body))) as Transcript;
    const s = check();
    if (!result.text) return result;
    return reply.code(201).send(createDraft(store, s, turn, result));
  });
  for (const preview of [true, false]) {
    const path = preview ? '/rooms/:id/speech/synthesize' : '/rooms/:id/messages/:message/voice';
    app.post<{ Params: { id: string; message: string } }>(path, budget, async (req, reply) => {
      const read = () => {
        const s = scope(store, req, cookie);
        authorize(s, 'tts', req.headers['x-consent-epoch']);
        if (preview) return playbackInput.parse(req.body);
        const { messageRevision, rate } = messageVoice.parse(req.body);
        const m = store.one<{ body: string; revision: number }>(
          'SELECT m.body,m.revision FROM messages m JOIN guests g ON g.id=m.author_id WHERE m.room_id=? AND m.id=? AND g.expires_at>?',
          s.room,
          req.params.message,
          Date.now(),
        );
        if (!m) throw new Fault(404, 'message_missing');
        if (m.revision !== messageRevision) throw new Fault(409, 'stale_revision');
        return { text: m.body, rate };
      };
      const audio = await run('synthesize', JSON.stringify(read()));
      read();
      return reply.type('audio/wav').send(audio);
    });
  }

  interface GrantSession {
    created: number;
    touched: number;
    epoch: number;
    grant?: LocalGrant;
    used: boolean;
  }
  const sessions = new Map<string, GrantSession>();
  const expired = (s: GrantSession) =>
    Date.now() - s.touched >= 600000 || Date.now() - s.created >= 1800000;
  const collect = () => {
    for (const [key, s] of sessions) if (expired(s)) sessions.delete(key);
  };
  const timer = setInterval(collect, 60000).unref();
  app.addHook('onClose', async () => {
    clearInterval(timer);
    sessions.clear();
  });
  const token = (req: FastifyRequest) =>
    digest(req.headers.authorization?.replace(/^Bearer /, '') || '');
  const session = (req: FastifyRequest) => {
    const s = sessions.get(token(req));
    if (!s || expired(s)) throw new Fault(403, 'local_session_expired');
    return s;
  };
  const root = '/in-person';
  app.post(root + '/session', budget, async (_req, reply) => {
    if ((!local.asr && !local.tts) || !url) throw new Fault(503, 'speech_unavailable');
    collect();
    if (sessions.size >= 256) throw new Fault(429, 'speech_busy');
    const key = randomBytes(32).toString('base64url');
    sessions.set(digest(key), { created: Date.now(), touched: Date.now(), epoch: 0, used: false });
    return reply.code(201).send({ token: key, consentEpoch: 0 });
  });
  app.patch(root + '/session', budget, (req) => {
    const s = session(req),
      grant = localGrant.parse(req.body);
    if (!local[grant.purpose]) throw new Fault(503, 'speech_unavailable');
    if (s.epoch !== grant.expectedConsentEpoch) throw new Fault(409, 'consent_changed');
    s.epoch++;
    s.touched = Date.now();
    s.grant = grant;
    s.used = false;
    return { consentEpoch: s.epoch };
  });
  app.delete(root + '/session', (req, reply) => {
    sessions.delete(token(req));
    return reply.code(204).send();
  });
  for (const op of ['transcribe', 'synthesize'] as const)
    app.post(root + '/' + op, budget, async (req, reply) => {
      const check = () => {
        const s = session(req),
          grant = s.grant;
        if (
          !grant ||
          grant.role !== req.headers['x-turn-role'] ||
          grant.turnId !== req.headers['x-turn-id'] ||
          grant.purpose !== (op === 'transcribe' ? 'asr' : 'tts') ||
          s.epoch !== Number(req.headers['x-consent-epoch'])
        )
          throw new Fault(403, 'speech_consent_required');
        return s;
      };
      const s = check();
      if (s.used) throw new Fault(409, 'turn_already_used');
      s.used = true;
      s.touched = Date.now();
      const result = await run(
        op,
        op === 'transcribe' ? audioBody(req.body) : JSON.stringify(playbackInput.parse(req.body)),
      );
      check();
      return op === 'transcribe' ? result : reply.type('audio/wav').send(result);
    });
}
