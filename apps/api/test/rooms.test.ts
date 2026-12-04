import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import WebSocket from 'ws';
import type { HTTPMethods } from 'fastify';
import { defaults } from '@muloqot/contracts';
import { buildApp } from '../src/app.ts';
import { configuration } from '../src/config.ts';
import { Store } from '../src/store.ts';

async function setup(t: TestContext, env: NodeJS.ProcessEnv = {}) {
  const cfg = { ...configuration(env), database: ':memory:' };
  const { app, store } = await buildApp(cfg);
  t.after(async () => {
    await app.close();
  });
  const call = (
    method: HTTPMethods,
    path: string,
    cookie = '',
    data?: object,
    origin = cfg.origin,
    extra: Record<string, string> = {},
  ) =>
    app.inject({
      method,
      url: '/api/v1' + path,
      headers: { origin, cookie, ...extra },
      payload: data,
    });
  const command = async (
    method: HTTPMethods,
    path: string,
    cookie: string,
    revision: number,
    body?: object,
  ) => {
    const room = '/rooms/' + path.split('/')[2];
    const generation = (await call('GET', room, cookie)).json().memberGeneration;
    return call(method, path, cookie, body, cfg.origin, {
      'x-member-generation': generation,
      'x-operation-id': randomUUID(),
      'x-base-revision': String(revision),
    });
  };
  const guest = async (name = 'Mehmon') => {
    const res = await call('POST', '/guests', '', { name, consent: true });
    assert.equal(res.statusCode, 201);
    return { cookie: res.cookies[0].name + '=' + res.cookies[0].value, id: res.json().guest.id };
  };
  const host = await guest('Xona egasi');
  const created = await call('POST', '/rooms', host.cookie, { title: 'Sinov xonasi' });
  assert.equal(created.statusCode, 201);
  const { room, invite } = created.json();
  const roomPath = '/rooms/' + room.id;
  return { app, store, call, command, guest, host, invite, roomPath, id: room.id as string, cfg };
}
test('guest consent, origin, isolated preferences and expiring secure sessions', async (t) => {
  const { call, guest, host, store } = await setup(t);
  assert.equal(
    (await call('POST', '/guests', '', { name: 'Test', consent: false })).statusCode,
    400,
  );
  assert.equal(
    (await call('POST', '/guests', '', { name: 'Test', consent: true }, 'https://other.invalid'))
      .statusCode,
    403,
  );
  assert.equal((await call('GET', '/rooms')).statusCode, 401);
  const other = await guest();
  assert.equal(
    (
      await call('PATCH', '/me', other.cookie, {
        name: 'Yangi',
        preferences: { ...defaults, largeText: true },
      })
    ).statusCode,
    200,
  );
  assert.equal(
    (await call('GET', '/session', host.cookie)).json().guest.preferences.largeText,
    false,
  );
  store.run('UPDATE guests SET expires_at=0 WHERE id=?', other.id);
  assert.equal((await call('GET', '/rooms', other.cookie)).statusCode, 401);
  assert.throws(() => configuration({ NODE_ENV: 'production' }), /HTTPS/);
  assert.throws(() => configuration({ TURN_URL: 'turn:test' }), /TURN/);
});
test('capacity, idempotent joins, member isolation and host moderation', async (t) => {
  const { call, guest, host, roomPath, invite } = await setup(t);
  const users = await Promise.all(Array.from({ length: 5 }, () => guest()));
  assert.equal((await call('GET', roomPath, users[0].cookie)).statusCode, 404);
  const joined = await Promise.all(
    users.map((u) => call('POST', '/rooms/join', u.cookie, { invite })),
  );
  assert.deepEqual(joined.map((r) => r.statusCode).sort(), [200, 200, 200, 200, 409]);
  const admitted = users[joined.findIndex((r) => r.statusCode === 200)];
  assert.equal((await call('POST', '/rooms/join', admitted.cookie, { invite })).statusCode, 200);
  assert.equal((await call('DELETE', roomPath, admitted.cookie)).statusCode, 403);
  const removed = await call('DELETE', roomPath + '/members/' + admitted.id, host.cookie);
  assert.equal(removed.statusCode, 200);
  assert.equal((await call('GET', roomPath, admitted.cookie)).statusCode, 404);
  assert.equal(
    (await call('POST', '/rooms/join', admitted.cookie, { invite: removed.json().invite }))
      .statusCode,
    404,
  );
  assert.equal(
    (await call('POST', '/rooms/join', (await guest()).cookie, { invite })).statusCode,
    404,
  );
});
test('messages are retry-safe, editable by their author, bounded and removed with profile', async (t) => {
  const { call, command, guest, host, roomPath, invite, store } = await setup(t);
  const other = await guest();
  await call('POST', '/rooms/join', other.cookie, { invite });
  const payload = { body: 'Salom', kind: 'text', clientId: randomUUID() };
  const r = await call('POST', roomPath + '/messages', other.cookie, payload);
  assert.equal(r.statusCode, 201);
  assert.equal(
    (await call('POST', roomPath + '/messages', other.cookie, payload)).json().id,
    r.json().id,
  );
  const path = roomPath + '/messages/' + r.json().id;
  assert.equal((await call('PATCH', path, host.cookie, { body: 'Yo‘q' })).statusCode, 404);
  assert.equal((await call('DELETE', path, host.cookie)).statusCode, 404);
  assert.equal((await command('PATCH', path, other.cookie, 1, { body: 'Rahmat' })).statusCode, 200);
  assert.equal((await call('GET', roomPath, host.cookie)).json().messages[0].body, 'Rahmat');
  for (let n = 0; n < 201; n++)
    await call('POST', roomPath + '/messages', host.cookie, { ...payload, clientId: randomUUID() });
  assert.equal(store.one<{ n: number }>('SELECT count(*) AS n FROM messages')!.n, 200);
  assert.equal((await call('DELETE', '/me', host.cookie)).statusCode, 204);
  assert.equal((await call('GET', roomPath, other.cookie)).statusCode, 404);
  assert.equal(store.one<{ n: number }>('SELECT count(*) AS n FROM messages')!.n, 0);
});
test('speech requires membership and current consent, handles unavailable provider', async (t) => {
  const { call, guest, host, roomPath, cfg } = await setup(t);
  const path = roomPath + '/speech/synthesize',
    data = { text: 'Salom', rate: 1 };
  const headers = {
    'x-member-generation': (await call('GET', roomPath, host.cookie)).json().memberGeneration,
    'x-consent-epoch': '2',
  };
  const voice = (cookie: string) => call('POST', path, cookie, data, cfg.origin, headers);
  assert.equal((await voice((await guest()).cookie)).statusCode, 404);
  assert.equal((await voice(host.cookie)).statusCode, 403);
  await call('PATCH', '/me/communication', host.cookie, {
    baseRevision: 1,
    changes: { tts: true },
  });
  assert.equal((await voice(host.cookie)).statusCode, 503);
  assert.equal((await call('GET', '/capabilities')).json().transcription, false);
  await call('PATCH', '/me', host.cookie, { name: 'Host', preferences: defaults });
  assert.equal((await voice(host.cookie)).statusCode, 403);
});
test('websocket refuses unrelated origins and closes membership on removal', async (t) => {
  const { call, guest, host, roomPath, invite, app, cfg } = await setup(t);
  const other = await guest();
  await call('POST', '/rooms/join', other.cookie, { invite });
  await app.ready();
  const base = await app.listen({ host: '127.0.0.1', port: 0 });
  const url = base.replace(/^http/, 'ws') + '/api/v1' + roomPath + '/events';
  const denied = new WebSocket(url, {
    headers: { cookie: other.cookie, origin: 'https://other.invalid' },
  });
  await assert.rejects(once(denied, 'open'), /403/);
  const ws = new WebSocket(url, { headers: { cookie: other.cookie, origin: cfg.origin } });
  await once(ws, 'open');
  const closed = once(ws, 'close');
  await call('DELETE', roomPath + '/members/' + other.id, host.cookie);
  assert.equal((await closed)[0], 4003);
});
test('disk migrations can reopen, and retention clears dependent rows', () => {
  const dir = mkdtempSync(join(tmpdir(), 'muloqot-db-')),
    path = join(dir, 'db.sqlite');
  try {
    const a = new Store(path);
    a.run(
      'INSERT INTO guests VALUES (?,?,?,?,?,?,?)',
      'g',
      'G',
      'hash',
      JSON.stringify(defaults),
      1,
      2,
      1,
    );
    a.run('INSERT INTO rooms VALUES (?,?,?,?,?,?)', 'r', 'R', 'g', 'invite', 1, 2);
    a.db.close();
    const b = new Store(path);
    assert.equal(b.one<{ n: number }>('SELECT count(*) AS n FROM schema_migrations')!.n, 2);
    b.prune();
    assert.equal(b.one<{ n: number }>('SELECT count(*) AS n FROM rooms')!.n, 0);
    b.db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('room reads exclude expired authors before the next retention sweep', async (t) => {
  const { call, guest, host, roomPath, invite, store } = await setup(t);
  const member = await guest();
  await call('POST', '/rooms/join', member.cookie, { invite });
  await call('POST', roomPath + '/messages', member.cookie, {
    body: 'Vaqtinchalik',
    kind: 'text',
    clientId: randomUUID(),
  });
  store.run('UPDATE guests SET expires_at=? WHERE id=?', Date.now() - 1, member.id);
  const state = (await call('GET', roomPath, host.cookie)).json();
  assert.equal(state.members.length, 1);
  assert.deepEqual(state.messages, []);
  store.prune();
  assert.equal(store.one<{ n: number }>('SELECT count(*) AS n FROM messages')?.n, 0);
});

test('withdrawal or removal during speech withholds the delayed result', async (t) => {
  for (const operation of ['synthesize', 'transcribe']) {
    const entered = Promise.withResolvers<void>(),
      release = Promise.withResolvers<void>();
    const provider = createServer(async (_req, res) => {
      entered.resolve();
      await release.promise;
      res.end(
        operation === 'synthesize'
          ? Buffer.alloc(64)
          : JSON.stringify({ text: 'Sinov', confidence: 1 }),
      );
    });
    provider.listen(0, '127.0.0.1');
    await once(provider, 'listening');
    t.after(() => provider.close());
    const address = provider.address();
    assert.ok(address && typeof address === 'object');
    const { call, guest, host, invite, roomPath, app, cfg } = await setup(t, {
      SPEECH_URL: 'http://127.0.0.1:' + address.port,
    });
    const member = await guest();
    await call('POST', '/rooms/join', member.cookie, { invite });
    await call('PATCH', '/me/communication', member.cookie, {
      baseRevision: 1,
      changes: { asr: true, tts: true },
    });
    const generation = (await call('GET', roomPath, member.cookie)).json().memberGeneration;
    const request = app
      .inject({
        method: 'POST',
        url:
          '/api/v1' +
          roomPath +
          (operation === 'transcribe' ? '/drafts/transcribe' : '/speech/synthesize'),
        headers: {
          origin: cfg.origin,
          'x-member-generation': generation,
          'x-consent-epoch': '2',
          'x-turn-id': randomUUID(),
          cookie: member.cookie,
          'content-type': operation === 'transcribe' ? 'audio/wav' : 'application/json',
        },
        payload: operation === 'transcribe' ? Buffer.alloc(64) : { text: 'Sinov', rate: 1 },
      })
      .then((r) => r);
    try {
      await entered.promise;
      if (operation === 'synthesize')
        await call('PATCH', '/me', member.cookie, { name: 'Sinov', preferences: defaults });
      else await call('DELETE', roomPath + '/members/' + member.id, host.cookie);
    } finally {
      release.resolve();
    }
    const r = await request;
    assert.equal(r.statusCode, operation === 'synthesize' ? 403 : 404);
    assert.deepEqual(Object.keys(r.json()), ['error']);
  }
});

test('production cookies and time-limited TURN credentials cover both transports', async (t) => {
  const secret = randomBytes(32).toString('hex');
  const urls = ['turn:relay.example:3478?transport=udp', 'turns:relay.example:443?transport=tcp'];
  const { call, roomPath, host, store, guest } = await setup(t, {
    NODE_ENV: 'production',
    APP_ORIGIN: 'https://room.example',
    TURN_URLS: urls.join(','),
    TURN_SECRET: secret,
  });
  const fresh = await call('POST', '/guests', '', { name: 'Test', consent: true });
  const cookie = fresh.cookies[0];
  assert.equal(cookie.name, '__Host-muloqot');
  assert.equal(cookie.path, '/');
  assert.equal(cookie.domain, undefined);
  assert.equal(cookie.secure && cookie.httpOnly, true);
  assert.equal(cookie.sameSite, 'Strict');
  assert.equal((await call('GET', roomPath + '/ice', (await guest()).cookie)).statusCode, 404);
  const deadline = Date.now() + 45000;
  store.run('UPDATE guests SET expires_at=? WHERE id=?', deadline, host.id);
  const ice = (await call('GET', roomPath + '/ice', host.cookie)).json();
  assert.equal(ice.iceTransportPolicy, 'relay');
  const turn = ice.iceServers[0];
  assert.deepEqual(turn.urls, urls);
  assert.equal(turn.username, Math.floor(deadline / 1000) + ':' + host.id);
  assert.equal(turn.credential, createHmac('sha1', secret).update(turn.username).digest('base64'));
  for (const value of [
    'https://other.example',
    'turn:user@relay.example',
    'turn:a?transport=other',
    'turn:a:70000',
  ])
    assert.throws(() => configuration({ TURN_URLS: value, TURN_SECRET: secret }), /TURN/);
  assert.doesNotThrow(() => configuration({ TURN_URL: 'turn:[::1]:3478', TURN_SECRET: secret }));
});

test('a preference update reaches only sockets of the same guest', async (t) => {
  const { app, call, guest, host, roomPath, invite, cfg } = await setup(t);
  const member = await guest();
  await call('POST', '/rooms/join', member.cookie, { invite });
  const base = await app.listen({ host: '127.0.0.1', port: 0 });
  const url = base.replace(/^http/, 'ws') + '/api/v1' + roomPath + '/events';
  async function watch(cookie: string) {
    const socket = new WebSocket(url, { headers: { origin: cfg.origin, cookie } });
    const profiles: string[] = [];
    const updated = Promise.withResolvers<void>(),
      after = Promise.withResolvers<void>();
    let mark = false;
    socket.on('message', (data) => {
      const msg = JSON.parse(data.toString());
      if (msg.type === 'profile') {
        profiles.push(msg.guest.id);
        if (msg.guest.preferences.speechConsent) updated.resolve();
      }
      if (mark && msg.type === 'sync') after.resolve();
    });
    t.after(() => socket.terminate());
    await once(socket, 'open');
    return {
      profiles,
      updated: updated.promise,
      mark: () => {
        mark = true;
        return after.promise;
      },
    };
  }
  const own = await watch(host.cookie),
    other = await watch(member.cookie);
  await call('PATCH', '/me', host.cookie, {
    name: 'Xona egasi',
    preferences: { ...defaults, speechConsent: true },
  });
  await own.updated;
  const end = other.mark();
  await call('POST', roomPath + '/messages', host.cookie, {
    body: 'Tekshiruv',
    kind: 'text',
    clientId: randomUUID(),
  });
  await end;
  assert.deepEqual([...new Set(own.profiles)], [host.id]);
  assert.deepEqual(other.profiles, [member.id]);
});

test('reviewed sign video matches the entire room message and respects withdrawal and edits', async (t) => {
  const { writeFileSync } = await import('node:fs');
  const { createHash } = await import('node:crypto');
  const dir = mkdtempSync(join(tmpdir(), 'imkon-sign-test-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const bytes = Buffer.from('test-only media fixture');
  const clip = {
    id: 'test-1',
    file: 'test-1.mp4',
    sha256: createHash('sha256').update(bytes).digest('hex'),
    utterances: ['Bu to‘g‘rimi?'],
    annotator: 'fixture-annotator',
    nativeReviewer: 'fixture-reviewer',
    displayLicenseRef: 'test-only',
    consentRef: 'test-only',
    status: 'approved',
  };
  const catalog = (entries: (typeof clip)[]) =>
    writeFileSync(
      join(dir, 'catalog.json'),
      JSON.stringify({ version: 'fixture', language: 'sgn-UZ-x-pilot', entries }),
    );
  writeFileSync(join(dir, clip.file), bytes);
  catalog([clip]);
  const { call, command, host, guest, roomPath } = await setup(t, { SIGN_CATALOG_DIR: dir });
  const outsider = await guest();
  assert.equal((await call('GET', '/capabilities')).json().reviewedSigns, true);
  const sent = await call('POST', roomPath + '/messages', host.cookie, {
    clientId: randomUUID(),
    kind: 'text',
    body: "Bu to'g'rimi?",
  });
  const message = roomPath + '/messages/' + sent.json().id;
  const match = message + '/sign',
    media = match + '/' + clip.id;
  assert.equal((await call('GET', match, host.cookie)).json().status, 'reviewed');
  assert.equal((await call('GET', media, host.cookie)).body, bytes.toString());
  assert.equal((await call('GET', media, outsider.cookie)).statusCode, 404);
  await command('PATCH', message, host.cookie, 1, { body: 'Bu to‘g‘ri.' });
  assert.equal((await call('GET', match, host.cookie)).json().status, 'unavailable');
  assert.equal((await call('GET', media, host.cookie)).statusCode, 404);
  await command('PATCH', message, host.cookie, 2, { body: 'Bu to‘g‘rimi?' });
  writeFileSync(join(dir, clip.file), 'changed');
  assert.equal((await call('GET', media, host.cookie)).statusCode, 404);
  catalog([{ ...clip, status: 'withdrawn' }]);
  assert.equal((await call('GET', media, host.cookie)).statusCode, 404);
  catalog([clip, { ...clip, id: 'another' }]);
  assert.equal((await call('GET', match, host.cookie)).json().status, 'unavailable');
  catalog([{ ...clip, nativeReviewer: clip.annotator }]);
  assert.equal((await call('GET', '/capabilities')).json().reviewedSigns, false);
});

test('a stored pilot guest and a legacy preference update keep a valid default mode', async (t) => {
  const { store, call, host } = await setup(t);
  const { mode, ...legacy } = defaults;
  assert.equal(mode, 'text');
  store.run('UPDATE guests SET preferences=? WHERE id=?', JSON.stringify(legacy), host.id);
  assert.equal((await call('GET', '/session', host.cookie)).json().guest.preferences.mode, 'text');
  assert.equal(
    (await call('PATCH', '/me', host.cookie, { name: 'Mehmon', preferences: legacy })).json().guest
      .preferences.mode,
    'text',
  );
});
