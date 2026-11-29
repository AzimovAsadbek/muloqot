import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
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

async function setup(t: TestContext) {
  const cfg = { ...configuration({}), database: ':memory:' };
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
  ) => app.inject({ method, url: '/api/v1' + path, headers: { origin, cookie }, payload: data });
  const guest = async (name = 'Mehmon') => {
    const res = await call('POST', '/guests', '', { name, consent: true });
    assert.equal(res.statusCode, 201);
    return { cookie: 'muloqot=' + res.cookies[0].value, id: res.json().guest.id };
  };
  const host = await guest('Xona egasi');
  const created = await call('POST', '/rooms', host.cookie, { title: 'Sinov xonasi' });
  assert.equal(created.statusCode, 201);
  const { room, invite } = created.json();
  const roomPath = '/rooms/' + room.id;
  return { app, store, call, guest, host, invite, roomPath, id: room.id as string, cfg };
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
  const { call, guest, host, roomPath, invite, store } = await setup(t);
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
  assert.equal((await call('PATCH', path, other.cookie, { body: 'Rahmat' })).statusCode, 204);
  assert.equal((await call('GET', roomPath, host.cookie)).json().messages[0].body, 'Rahmat');
  for (let n = 0; n < 201; n++)
    await call('POST', roomPath + '/messages', host.cookie, { ...payload, clientId: randomUUID() });
  assert.equal(store.one<{ n: number }>('SELECT count(*) AS n FROM messages')!.n, 200);
  assert.equal((await call('DELETE', '/me', host.cookie)).statusCode, 204);
  assert.equal((await call('GET', roomPath, other.cookie)).statusCode, 404);
  assert.equal(store.one<{ n: number }>('SELECT count(*) AS n FROM messages')!.n, 0);
});
test('speech requires membership and current consent, handles unavailable provider', async (t) => {
  const { call, guest, host, roomPath } = await setup(t);
  const path = roomPath + '/speech/synthesize',
    text = { text: 'Salom', rate: 1 };
  assert.equal((await call('POST', path, (await guest()).cookie, text)).statusCode, 404);
  assert.equal((await call('POST', path, host.cookie, text)).statusCode, 403);
  await call('PATCH', '/me', host.cookie, {
    name: 'Host',
    preferences: { ...defaults, speechConsent: true },
  });
  assert.equal((await call('POST', path, host.cookie, text)).statusCode, 503);
  assert.equal((await call('GET', '/capabilities')).json().transcription, false);
  await call('PATCH', '/me', host.cookie, { name: 'Host', preferences: defaults });
  assert.equal((await call('POST', path, host.cookie, text)).statusCode, 403);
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
    assert.equal(b.one<{ n: number }>('SELECT count(*) AS n FROM schema_migrations')!.n, 1);
    b.prune();
    assert.equal(b.one<{ n: number }>('SELECT count(*) AS n FROM rooms')!.n, 0);
    b.db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
