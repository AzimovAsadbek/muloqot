import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { buildApp } from '../src/app.ts';
import { configuration } from '../src/config.ts';

test('legacy captions are refused independently of confidence and ordinary writing still works', async (t) => {
  const cfg = configuration({ DATABASE_PATH: ':memory:' });
  const { app } = await buildApp(cfg);
  t.after(() => app.close());
  const guest = await app.inject({
    method: 'POST',
    url: '/api/v1/guests',
    headers: { origin: cfg.origin },
    payload: { name: 'Test', consent: true },
  });
  const headers = {
    origin: cfg.origin,
    cookie: guest.cookies[0].name + '=' + guest.cookies[0].value,
  };
  await app.inject({
    method: 'PATCH',
    url: '/api/v1/me',
    headers,
    payload: {
      name: 'Test',
      preferences: { ...guest.json().guest.preferences, speechConsent: true },
    },
  });
  const created = await app.inject({
    method: 'POST',
    url: '/api/v1/rooms',
    headers,
    payload: { title: 'Test' },
  });
  const url = '/api/v1/rooms/' + created.json().room.id + '/messages';
  for (const confidence of [null, 0.1, 1]) {
    const res = await app.inject({
      method: 'POST',
      url,
      headers,
      payload: { kind: 'caption', body: 'Fixture', clientId: randomUUID(), confidence },
    });
    assert.deepEqual([res.statusCode, res.json().error], [409, 'client_update_required']);
  }
  assert.equal(
    (
      await app.inject({
        method: 'POST',
        url,
        headers,
        payload: { kind: 'text', body: 'Fixture', clientId: randomUUID() },
      })
    ).statusCode,
    201,
  );
});

import { beforeEach, afterEach } from 'node:test';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { type HTTPMethods } from 'fastify';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { defaults } from '@muloqot/contracts';
import { digest, Store } from '../src/store.ts';

test('shared-phone speech scopes can be closed independently before a microphone grant', async () => {
  for (const purpose of ['asr', 'tts']) {
    const cfg = configuration({
      SPEECH_URL: 'http://127.0.0.1:9',
      IN_PERSON_SPEECH: '1',
      IN_PERSON_ASR: purpose === 'asr' ? '0' : '1',
      IN_PERSON_TTS: purpose === 'tts' ? '0' : '1',
    });
    const { app } = await buildApp(cfg);
    try {
      const url = '/api/v1/in-person/session',
        headers = { origin: cfg.origin };
      const session = (await app.inject({ method: 'POST', url, headers })).json();
      const grant = (mode: string) =>
        app.inject({
          method: 'PATCH',
          url,
          headers: {
            ...headers,
            authorization: 'Bearer ' + session.token,
          },
          payload: { purpose: mode, role: 'owner', turnId: randomUUID(), expectedConsentEpoch: 0 },
        });
      assert.equal((await grant(purpose)).json().error, 'speech_unavailable');
      assert.equal((await grant(purpose === 'tts' ? 'asr' : 'tts')).statusCode, 200);
      assert.equal((await app.inject('/healthz')).statusCode, 200);
    } finally {
      await app.close();
    }
  }
});

async function fixture() {
  const jobs: ReturnType<typeof Promise.withResolvers<void>>[] = [];
  let gate = false,
    confidence: number | null = 1,
    recognized = 'Soat o‘n.';
  const provider = createServer(async (req, res) => {
    for await (const chunk of req) void chunk;
    if (gate) {
      const job = Promise.withResolvers<void>();
      jobs.push(job);
      await job.promise;
    }
    res.end(
      req.url === '/transcribe'
        ? JSON.stringify({ text: recognized, confidence })
        : Buffer.from('generated fixture'),
    );
  });
  provider.listen(0, '127.0.0.1');
  await once(provider, 'listening');
  const addr = provider.address();
  assert.ok(addr && typeof addr === 'object');
  const cfg = configuration({
    DATABASE_PATH: ':memory:',
    SPEECH_URL: 'http://127.0.0.1:' + addr.port,
  });
  const { app, store } = await buildApp(cfg);
  const call = (
    method: HTTPMethods,
    path: string,
    cookie = '',
    payload?: object,
    headers: Record<string, string> = {},
  ) =>
    app.inject({
      method,
      url: '/api/v1' + path,
      headers: { origin: cfg.origin, cookie, ...headers },
      payload,
    });
  async function guest(name: string) {
    const r = await call('POST', '/guests', '', { name, consent: true });
    return r.cookies[0].name + '=' + r.cookies[0].value;
  }
  const a = await guest('A'),
    b = await guest('B'),
    outsider = await guest('C');
  const room = (await call('POST', '/rooms', a, { title: 'Fixture' })).json(),
    r = '/rooms/' + room.room.id;
  await call('POST', '/rooms/join', b, { invite: room.invite });
  const headers = async (user: string) => ({
    'x-member-generation': (await call('GET', r, user)).json().memberGeneration as string,
  });
  const ha = await headers(a),
    hb = await headers(b);
  const grant = async (user: string, changes: object) => {
    const base = (await call('GET', '/me/communication', user)).json().revision;
    return (await call('PATCH', '/me/communication', user, { baseRevision: base, changes })).json();
  };
  const transcribe = (user: string, h: Record<string, string>, epoch = 2) =>
    call('POST', r + '/drafts/transcribe', user, Buffer.alloc(50), {
      ...h,
      'content-type': 'audio/wav',
      'x-turn-id': randomUUID(),
      'x-consent-epoch': String(epoch),
    });
  const snap = async () => (await call('GET', r, b)).json();
  return {
    call,
    store,
    room,
    r,
    a,
    b,
    outsider,
    ha,
    hb,
    grant,
    transcribe,
    snap,
    configure: (text: string, conf: number | null) => {
      recognized = text;
      confidence = conf;
    },
    block: () => {
      gate = true;
    },
    jobs,
    close: async () => {
      for (const job of jobs) job.resolve();
      await app.close();
      provider.closeAllConnections();
      await new Promise<void>((res) => provider.close(() => res()));
    },
  };
}
test('versioned room and single-device contracts', async (t) => {
  let f: Awaited<ReturnType<typeof fixture>>;
  beforeEach(async () => {
    f = await fixture();
  });
  afterEach(async () => {
    await f.close();
  });
  await t.test(
    'every confidence needs owner review, the checked text is private, one approval survives response loss',
    async () => {
      const { a, b, r, ha, hb, grant, call, transcribe, store, snap } = f;
      await grant(a, { asr: true });
      for (const confidence of [null, 0.2, 1]) {
        f.configure('Soat o‘n.', confidence);
        const d = (await transcribe(a, ha)).json(),
          path = r + '/drafts/' + d.draftId;
        assert.equal(d.draftRevision, 1);
        assert.equal((await snap()).messages.length, 0);
        const patch = { baseRevision: 1, body: 'Soat o‘n bir.' };
        assert.equal((await call('PATCH', path, b, patch, hb)).statusCode, 404);
        assert.equal((await call('PATCH', path, a, patch, ha)).json().draftRevision, 2);
        assert.equal((await call('PATCH', path, a, patch, ha)).json().draftRevision, 2);
        assert.ok(!JSON.stringify(store.all('SELECT * FROM private_drafts')).includes('Soat'));
        const approval = { baseRevision: 2, body: patch.body, opId: randomUUID() };
        assert.equal(
          (await call('POST', path + '/approve', a, { ...approval, body: 'Boshqa' }, ha))
            .statusCode,
          409,
        );
        assert.equal((await call('POST', path + '/approve', b, approval, hb)).statusCode, 404);
        const results = await Promise.all([
          call('POST', path + '/approve', a, approval, ha),
          call('POST', path + '/approve', a, { ...approval, opId: randomUUID() }, ha),
        ]);
        assert.deepEqual(results.map((x) => x.statusCode).sort(), [200, 201]);
        const m = results[0].json();
        assert.deepEqual(
          (await snap()).messages.map((m: { body: string }) => m.body),
          [patch.body],
        );
        const del = { ...ha, 'x-base-revision': '1', 'x-operation-id': randomUUID() };
        assert.equal(
          (await call('DELETE', r + '/messages/' + m.id, a, undefined, del)).statusCode,
          200,
        );
        assert.equal(
          (await call('POST', path + '/approve', a, approval, ha)).json().state,
          'accepted_unavailable',
        );
        assert.equal((await snap()).messages.length, 0);
      }
    },
  );
  await t.test(
    'rejection, expiry and revocation with regrant cannot publish old speech',
    async () => {
      const { a, r, ha, grant, call, transcribe, store, snap } = f;
      await grant(a, { asr: true });
      for (const reason of ['discard', 'expiry']) {
        const d = (await transcribe(a, ha)).json(),
          p = r + '/drafts/' + d.draftId;
        if (reason === 'discard')
          assert.equal(
            (await call('DELETE', p, a, undefined, { ...ha, 'x-base-revision': '1' })).statusCode,
            204,
          );
        else store.run('UPDATE private_drafts SET expires_at=0 WHERE id=?', d.draftId);
        assert.equal(
          (
            await call(
              'POST',
              p + '/approve',
              a,
              { body: d.text, baseRevision: 1, opId: randomUUID() },
              ha,
            )
          ).statusCode,
          404,
        );
      }
      f.block();
      const running = transcribe(a, ha).then((x) => x);
      await waitJobs(f.jobs, 1);
      await grant(a, { asr: false });
      await grant(a, { asr: true });
      f.jobs[0].resolve();
      assert.equal((await running).json().error, 'consent_changed');
      assert.equal((await snap()).messages.length, 0);
    },
  );
  await t.test(
    'receipts outlive edits and history pruning, stale membership and stale edits fail',
    async () => {
      const { a, b, r, ha, hb, room, call, store } = f;
      const data = { clientId: randomUUID(), kind: 'text', body: 'fixture' };
      const first = (await call('POST', r + '/messages', b, data, hb)).json();
      assert.equal(
        (await call('POST', r + '/messages', b, { ...data, body: 'different' }, hb)).statusCode,
        409,
      );
      const p = r + '/messages/' + first.id;
      const edit = { ...hb, 'x-base-revision': '1', 'x-operation-id': randomUUID() };
      assert.equal((await call('PATCH', p, b, { body: 'new' }, edit)).json().messageRevision, 2);
      assert.equal((await call('PATCH', p, b, { body: 'new' }, edit)).json().messageRevision, 2);
      assert.equal(
        (
          await call('PATCH', p, b, { body: 'stale' }, { ...edit, 'x-operation-id': randomUUID() })
        ).json().error,
        'stale_revision',
      );
      assert.equal(
        (await call('PATCH', p, b, { body: 'legacy' }, hb)).json().error,
        'client_update_required',
      );
      // Seed 200 approved room messages in the DB. The next real send performs production history pruning.
      for (let i = 0; i < 200; i++)
        store.run(
          'INSERT INTO messages(id,room_id,author_id,client_id,body,kind,created_at) SELECT ?,room_id,author_id,?,body,kind,created_at FROM messages WHERE id=?',
          randomUUID(),
          randomUUID(),
          first.id,
        );
      await call('POST', r + '/messages', a, { ...data, clientId: randomUUID() }, ha);
      assert.equal(
        (await call('POST', r + '/messages', b, data, hb)).json().state,
        'accepted_unavailable',
      );
      assert.equal(
        (await call('GET', r + '/operations/' + data.clientId, a, undefined, ha)).statusCode,
        404,
      );
      await call('POST', r + '/leave', b);
      await call('POST', '/rooms/join', b, { invite: room.invite });
      assert.equal(
        (await call('POST', r + '/messages', b, data, hb)).json().error,
        'membership_changed',
      );
    },
  );
  await t.test('stale preference saves and legacy true cannot regrant scoped consent', async () => {
    const { a, b, call, grant } = f;
    const first = await grant(a, { asr: true, receiveModes: ['text', 'captions'] });
    assert.equal(first.tts, false);
    assert.equal(
      (await call('PATCH', '/me/communication', a, { baseRevision: 1, changes: { tts: true } }))
        .statusCode,
      409,
    );
    await call('PATCH', '/me', a, { name: 'A', preferences: defaults });
    await call('PATCH', '/me', a, { name: 'A', preferences: { ...defaults, speechConsent: true } });
    const c = (await call('GET', '/me/communication', a)).json();
    assert.equal(c.asr, false);
    assert.deepEqual(c.receiveModes, ['text', 'captions']);
    assert.deepEqual((await call('GET', '/me/communication', b)).json().receiveModes, ['text']);
  });
  await t.test(
    'legacy display preference is carried forward until the recipient chooses formats',
    async () => {
      const { a, call, grant } = f;
      assert.deepEqual((await call('GET', '/me/communication', a)).json().receiveModes, ['text']);
      const legacy = { name: 'A', preferences: { ...defaults, showCaptions: true } };
      await call('PATCH', '/me', a, legacy);
      assert.deepEqual((await call('GET', '/me/communication', a)).json().receiveModes, [
        'text',
        'captions',
      ]);
      await grant(a, { receiveModes: ['text'] });
      await call('PATCH', '/me', a, legacy);
      const guest = (await call('GET', '/session', a)).json().guest;
      assert.deepEqual(guest.communication.receiveModes, ['text']);
      assert.equal(guest.preferences.showCaptions, false);
    },
  );
  await t.test(
    'bounded speech work leaves text open and withholds an outdated message voice',
    async () => {
      const { a, r, ha, call, grant } = f;
      const c = await grant(a, { tts: true });
      const data = { clientId: randomUUID(), kind: 'text', body: 'fixture' };
      const { id } = (await call('POST', r + '/messages', a, data, ha)).json();
      const p = r + '/messages/' + id;
      const h = { ...ha, 'x-consent-epoch': String(c.ttsEpoch) };
      const voice = () =>
        call('POST', p + '/voice', a, { messageRevision: 1, rate: 1 }, h).then((x) => x);
      f.block();
      const jobs = [voice(), voice()];
      await waitJobs(f.jobs, 2);
      assert.equal((await voice()).statusCode, 429);
      assert.equal(
        (await call('POST', r + '/messages', a, { ...data, clientId: randomUUID() }, ha))
          .statusCode,
        201,
      );
      await call(
        'PATCH',
        p,
        a,
        { body: 'new' },
        { ...ha, 'x-base-revision': '1', 'x-operation-id': randomUUID() },
      );
      for (const job of f.jobs) job.resolve();
      for (const result of await Promise.all(jobs))
        assert.equal(result.json().error, 'stale_revision');
    },
  );
  await t.test(
    'one-device voice checks role, purpose, epoch and one-use turn before and after work',
    async () => {
      const { call } = f;
      const base = '/in-person',
        s = (await call('POST', base + '/session')).json(),
        auth = { authorization: 'Bearer ' + s.token };
      const turn = {
        turnId: randomUUID(),
        role: 'partner',
        purpose: 'asr',
        expectedConsentEpoch: 0,
      };
      const grant = (await call('PATCH', base + '/session', '', turn, auth)).json();
      const h = {
        ...auth,
        'x-turn-id': turn.turnId,
        'x-turn-role': 'partner',
        'x-consent-epoch': String(grant.consentEpoch),
        'content-type': 'audio/wav',
      };
      assert.equal(
        (
          await call('POST', base + '/transcribe', '', Buffer.alloc(50), {
            ...h,
            'x-turn-role': 'owner',
          })
        ).statusCode,
        403,
      );
      assert.equal(
        (
          await call(
            'POST',
            base + '/synthesize',
            '',
            { text: 'test', rate: 1 },
            { ...h, 'content-type': 'application/json' },
          )
        ).statusCode,
        403,
      );
      f.block();
      const run = call('POST', base + '/transcribe', '', Buffer.alloc(50), h).then((x) => x);
      await waitJobs(f.jobs, 1);
      assert.equal(
        (await call('POST', base + '/transcribe', '', Buffer.alloc(50), h)).statusCode,
        409,
      );
      await call('DELETE', base + '/session', '', undefined, auth);
      f.jobs[0].resolve();
      assert.equal((await run).json().error, 'local_session_expired');
      assert.equal((await call('GET', '/rooms', '', undefined, auth)).statusCode, 401);
    },
  );
});
async function waitJobs(jobs: unknown[], count: number) {
  const end = Date.now() + 3000;
  while (jobs.length < count && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
  assert.equal(jobs.length, count);
}
test('old database upgrades transactionally and reopens with durable receipts and a private-draft rollback barrier', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'imkon-upgrade-')),
    path = join(dir, 'test.sqlite'),
    until = Date.now() + 100000;
  try {
    const old = new DatabaseSync(path);
    old.exec(readFileSync(new URL('../migrations/001_rooms.sql', import.meta.url), 'utf8'));
    old.exec(
      'CREATE TABLE schema_migrations(name TEXT PRIMARY KEY,applied_at INTEGER NOT NULL) STRICT',
    );
    old.prepare('INSERT INTO schema_migrations VALUES(?,?)').run('001_rooms.sql', 1);
    old
      .prepare('INSERT INTO guests VALUES(?,?,?,?,?,?,?)')
      .run(
        'g',
        'Test',
        digest('fixture-key'),
        JSON.stringify({ ...defaults, speechConsent: true }),
        1,
        until,
        1,
      );
    old.prepare('INSERT INTO rooms VALUES(?,?,?,?,?,?)').run('r', 'R', 'g', 'invite', 1, until);
    old.prepare('INSERT INTO members VALUES(?,?,?,?)').run('r', 'g', 1, 0);
    old
      .prepare(
        "INSERT INTO messages(id,room_id,author_id,client_id,body,kind,created_at) VALUES('m','r','g','client','text','text',1)",
      )
      .run();
    old.close();
    const a = new Store(path);
    const gen = a.generation('r', 'g');
    assert.ok(gen);
    assert.equal(a.guest('fixture-key').communication.asr, false);
    assert.throws(() =>
      a.transaction(() => {
        a.run('UPDATE messages SET revision=2');
        throw Error('fixture');
      }),
    );
    assert.throws(
      () =>
        a.run(
          "INSERT INTO messages(id,room_id,author_id,client_id,body,kind,created_at) VALUES('old','r','g','old','fixture','caption',1)",
        ),
      /caption_review_required/,
    );
    a.db.close();
    const b = new Store(path);
    assert.equal(b.generation('r', 'g'), gen);
    assert.equal(b.snapshot(b.room('r', 'g'), 'g').messages[0].revision, 1);
    assert.equal(b.one<{ n: number }>('SELECT count(*) AS n FROM operation_receipts')?.n, 1);
    b.run('UPDATE rooms SET expires_at=0');
    b.prune();
    assert.equal(b.one<{ n: number }>('SELECT count(*) AS n FROM operation_receipts')?.n, 0);
    b.db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('text-only rollback and clean restore keep the server caption gate active', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'imkon-recovery-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cfg = configuration({
    DATABASE_PATH: join(dir, 'first.sqlite'),
    SOURCE_REVISION: 'a'.repeat(40),
  });
  const first = await buildApp(cfg);
  const guest = await first.app.inject({
    method: 'POST',
    url: '/api/v1/guests',
    headers: { origin: cfg.origin },
    payload: { name: 'Test', consent: true },
  });
  const headers = {
    origin: cfg.origin,
    cookie: guest.cookies[0].name + '=' + guest.cookies[0].value,
  };
  const room = (
    await first.app.inject({
      method: 'POST',
      url: '/api/v1/rooms',
      headers,
      payload: { title: 'Test' },
    })
  ).json().room;
  const path = '/api/v1/rooms/' + room.id + '/messages',
    data = { kind: 'text', body: 'Recovery fixture', clientId: randomUUID() };
  const id = (await first.app.inject({ method: 'POST', url: path, headers, payload: data })).json()
    .id;
  await first.app.close();
  const rollback = await buildApp({
    ...cfg,
    asrEnabled: false,
    ttsEnabled: false,
    localSpeech: false,
  });
  try {
    const caps = (await rollback.app.inject('/api/v1/capabilities')).json();
    assert.deepEqual(
      [caps.transcription, caps.synthesis, caps.sourceRevision, caps.messageProtocol],
      [false, false, 'a'.repeat(40), 2],
    );
    assert.equal(
      (await rollback.app.inject({ method: 'POST', url: path, headers, payload: data })).json().id,
      id,
    );
    assert.equal(
      (
        await rollback.app.inject({
          method: 'POST',
          url: path,
          headers,
          payload: { ...data, kind: 'caption', confidence: 1 },
        })
      ).json().error,
      'client_update_required',
    );
    assert.equal(
      (await rollback.app.inject({ method: 'POST', url: '/api/v1/in-person/session', headers }))
        .statusCode,
      503,
    );
  } finally {
    await rollback.app.close();
  }
  const clean = await buildApp({ ...cfg, database: join(dir, 'restored.sqlite') });
  try {
    assert.equal((await clean.app.inject('/healthz')).statusCode, 200);
    assert.equal((await clean.app.inject({ url: '/api/v1/session', headers })).json().guest, null);
    for (const table of [
      'guests',
      'rooms',
      'members',
      'messages',
      'private_drafts',
      'operation_receipts',
      'guest_communication',
      'audit_events',
    ])
      assert.equal(clean.store.one<{ n: number }>('SELECT count(*) AS n FROM ' + table)?.n, 0);
  } finally {
    await clean.app.close();
  }
});
