import Fastify, { LogController } from 'fastify';
import cookies from '@fastify/cookie';
import websocket from '@fastify/websocket';
import rateLimit from '@fastify/rate-limit';
import serveStatic from '@fastify/static';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  changeCommunication,
  defaults,
  guestInput,
  SESSION_HOURS,
  updateGuest,
  ZodError,
} from '@muloqot/contracts';
import type { Settings } from './config.ts';
import { Store, Fault, digest } from './store.ts';
import { HEARTBEAT_MS, RoomEvents } from './realtime.ts';
import { routes } from './rooms.ts';
import { hasReviewedSigns, registerSigns } from './signs.ts';
import { registerSpeech, speechStatus } from './speech.ts';

export async function buildApp(config: Settings, logging = false) {
  const app = Fastify({
    logger: logging,
    logController: new LogController({ disableRequestLogging: true }),
    bodyLimit: 336000,
    trustProxy: config.trustProxy ? (_address, hop) => hop === 0 : false,
  });
  const store = new Store(config.database),
    events = new RoomEvents(store);
  const cookie = config.production ? '__Host-muloqot' : 'muloqot';
  const cookieOptions = {
    path: '/',
    httpOnly: true,
    secure: config.production,
    sameSite: 'strict' as const,
  };
  const calls = config.turnUrls.length > 0 || !config.production;
  await app.register(cookies);
  await app.register(rateLimit, {
    max: 240,
    timeWindow: '1 minute',
    allowList: (req) => !req.url.startsWith('/api/v1/'),
    errorResponseBuilder: () => ({ statusCode: 429, error: 'rate_limited' }),
  });
  await app.register(websocket, { options: { maxPayload: 32000, perMessageDeflate: false } });
  app.addHook('onRequest', async (req, reply) => {
    reply
      .header('X-Content-Type-Options', 'nosniff')
      .header('Referrer-Policy', 'no-referrer')
      .header('X-Frame-Options', 'DENY')
      .header('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()')
      .header(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self' " +
          config.origin.replace(/^http/, 'ws') +
          "; worker-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      );
    if (req.url.startsWith('/api/')) reply.header('Cache-Control', 'no-store');
    if (config.production) reply.header('Strict-Transport-Security', 'max-age=31536000');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers.origin !== config.origin)
      throw new Fault(403, 'origin_denied');
  });
  app.addHook('onResponse', async (req, reply) => {
    if (req.url.startsWith('/api/'))
      app.log.info(
        {
          route: req.routeOptions.url,
          method: req.method,
          status: reply.statusCode,
          ms: Math.round(reply.elapsedTime),
        },
        'request',
      );
  });
  app.setErrorHandler((error, req, reply) => {
    const e = error as { statusCode?: number; code?: string };
    const status =
      error instanceof Fault
        ? error.status
        : error instanceof ZodError
          ? 400
          : e.statusCode && e.statusCode >= 400 && e.statusCode < 500
            ? e.statusCode
            : 500;
    const code =
      error instanceof Fault
        ? error.message
        : status === 429
          ? 'rate_limited'
          : status >= 500
            ? 'server_error'
            : 'invalid_input';
    if (status >= 500)
      app.log.warn({ route: req.routeOptions.url, status, code }, 'operation failed');
    reply.code(status).send({ error: code });
  });
  app.get('/healthz', () => {
    store.one('SELECT 1');
    return { status: 'ok' };
  });
  await app.register(
    async (api) => {
      api.get('/capabilities', async () => {
        const voice = await speechStatus(config.speechUrl);
        return {
          transcription: config.asrEnabled && voice.transcription,
          synthesis: config.ttsEnabled && voice.synthesis,
          inPersonTranscription:
            config.localSpeech && config.asrEnabled && config.localAsr && voice.transcription,
          inPersonSynthesis:
            config.localSpeech && config.ttsEnabled && config.localTts && voice.synthesis,
          calls,
          messageProtocol: 2,
          sourceRevision: config.sourceRevision,
          reviewedSigns: await hasReviewedSigns(config.signDirectory),
        };
      });
      api.get('/session', (req) => {
        try {
          return { guest: store.guest(req.cookies[cookie]) };
        } catch (error) {
          if (error instanceof Fault && error.status === 401) return { guest: null };
          throw error;
        }
      });
      api.post(
        '/guests',
        { config: { rateLimit: { max: 25, timeWindow: '1 minute' } } },
        (req, reply) => {
          const { name, mode } = guestInput.parse(req.body);
          try {
            const guest = store.guest(req.cookies[cookie]);
            return { guest };
          } catch (error) {
            if (!(error instanceof Fault) || error.status !== 401) throw error;
          }
          const token = randomBytes(32).toString('base64url'),
            id = randomUUID(),
            now = Date.now(),
            seconds = SESSION_HOURS * 3600;
          store.transaction(() => {
            store.run(
              'INSERT INTO guests VALUES (?,?,?,?,?,?,?)',
              id,
              name,
              digest(token),
              JSON.stringify({ ...defaults, mode }),
              now,
              now + seconds * 1000,
              now,
            );
            store.audit(id, 'guest_consent_v1');
          });
          reply.setCookie(cookie, token, { ...cookieOptions, maxAge: seconds });
          return reply.code(201).send({ guest: store.guest(token) });
        },
      );
      api.patch('/me', (req) => {
        const guest = store.guest(req.cookies[cookie]);
        const data = updateGuest.parse(req.body);
        if (data.preferences.autoRead && !data.preferences.speechConsent)
          throw new Fault(400, 'speech_consent_required');
        store.transaction(() => {
          store.run(
            'UPDATE guests SET name=?,preferences=? WHERE id=?',
            data.name,
            JSON.stringify(data.preferences),
            guest.id,
          );
          // An old client's explicit withdrawal also closes both new scopes. A legacy grant never opens either.
          if (data.communication)
            store.setCommunication(
              guest.id,
              data.communication.baseRevision,
              data.communication.changes,
            );
          else if (
            !data.preferences.speechConsent &&
            (guest.communication.asr || guest.communication.tts)
          )
            store.setCommunication(guest.id, guest.communication.revision, {
              asr: false,
              tts: false,
            });
        });
        if (guest.name !== data.name) events.changed();
        const updated = store.guest(req.cookies[cookie]);
        events.profile(updated);
        return { guest: updated };
      });
      api.get('/me/communication', (req) => store.guest(req.cookies[cookie]).communication);
      api.patch('/me/communication', (req) => {
        const guest = store.guest(req.cookies[cookie]);
        const { baseRevision, changes } = changeCommunication.parse(req.body);
        store.transaction(() => store.setCommunication(guest.id, baseRevision, changes));
        const updated = store.guest(req.cookies[cookie]);
        events.profile(updated);
        return updated.communication;
      });
      api.delete('/me', (req, reply) => {
        const guest = store.guest(req.cookies[cookie]);
        store.run('DELETE FROM guests WHERE id=?', guest.id);
        events.changed();
        return reply.clearCookie(cookie, cookieOptions).code(204).send();
      });
      routes(api, store, events, cookie);
      registerSigns(api, store, cookie, config.signDirectory);
      registerSpeech(api, store, cookie, config);
      api.get<{ Params: { id: string } }>('/rooms/:id/ice', (req) => {
        const guest = store.guest(req.cookies[cookie]);
        const room = store.room(req.params.id, guest.id);
        if (!calls) throw new Fault(503, 'media_unavailable');
        if (!config.turnUrls.length) return { iceServers: [], iceTransportPolicy: 'all' };
        const expiry = Math.floor(
          Math.min(Date.now() + 3600000, room.expiresAt, guest.expiresAt) / 1000,
        );
        const username = expiry + ':' + guest.id,
          credential = createHmac('sha1', config.turnSecret).update(username).digest('base64');
        return {
          iceServers: [
            {
              urls: config.turnUrls.length === 1 ? config.turnUrls[0] : config.turnUrls,
              username,
              credential,
            },
          ],
          iceTransportPolicy: 'relay',
          expiresAt: expiry * 1000,
        };
      });
      api.get<{ Params: { id: string } }>(
        '/rooms/:id/events',
        {
          websocket: true,
          preValidation: async (req) => {
            if (req.headers.origin !== config.origin) throw new Fault(403, 'origin_denied');
            store.room(req.params.id, store.guest(req.cookies[cookie]).id);
          },
        },
        (socket, req) => {
          const guest = store.guest(req.cookies[cookie]);
          const room = store.room(req.params.id, guest.id);
          events.attach(socket, room.id, guest, Math.min(guest.expiresAt, room.expiresAt), calls);
        },
      );
    },
    { prefix: '/api/v1' },
  );
  const assets = fileURLToPath(new URL('../../web/dist/', import.meta.url));
  if (existsSync(assets)) {
    await app.register(serveStatic, { root: assets, index: 'index.html' });
    app.setNotFoundHandler((req, reply) => {
      if (
        req.method === 'GET' &&
        (req.url.startsWith('/room/') || ['/join', '/yonma-yon'].includes(req.url.split('?')[0]))
      )
        return reply.sendFile('index.html');
      return reply.code(404).send({ error: 'not_found' });
    });
  }
  store.prune();
  const timer = setInterval(() => {
    store.prune();
    events.heartbeat();
  }, HEARTBEAT_MS).unref();
  app.addHook('preClose', async () => {
    clearInterval(timer);
    events.close();
  });
  app.addHook('onClose', async () => {
    store.db.close();
  });
  return { app, store };
}
