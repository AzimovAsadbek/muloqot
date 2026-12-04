import { lookup } from 'node:dns/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';

declare global {
  interface Window {
    meshLabConnections: RTCPeerConnection[];
    outageTiming: { message: number; frame: number };
  }
}
const origin = 'https://room.test:8443';
const peers: { browser: Browser; ctx: BrowserContext; page: Page; host: string }[] = [];
const sizes = (process.env.LAB_SIZES || '2,3,4,5').split(',').map(Number);
if (!sizes.length || sizes.some((n) => ![2, 3, 4, 5].includes(n)))
  throw Error('LAB_SIZES must contain 2–5');
const transport = process.env.LAB_TRANSPORT || 'udp';
const hosts =
  process.env.LAB_SHAPED_FIRST === '1'
    ? ['p2', 'p5', 'p1', 'p4', 'p3']
    : ['p1', 'p2', 'p3', 'p4', 'p5'];

async function addParticipant(index: number, invite: string) {
  const host = hosts[index];
  const { address } = await lookup(host, { family: 4 });
  const browser = await chromium.connectOverCDP('http://' + address + ':9223');
  const ctx = await browser.newContext({
    permissions: ['microphone', 'camera'],
    ignoreHTTPSErrors: true,
  });
  const page = await ctx.newPage();
  peers.push({ browser, ctx, page, host });
  await page.addInitScript(() => {
    window.meshLabConnections = [];
    window.RTCPeerConnection = class extends RTCPeerConnection {
      constructor(config?: RTCConfiguration) {
        super(config);
        window.meshLabConnections.push(this);
      }
    };
  });
  await page.goto(origin);
  const room = await page.evaluate(
    async ({ index, invite }) => {
      async function post(path: string, body: object) {
        const r = await fetch('/api/v1' + path, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });
        if (!r.ok) throw Error(path + ' returned ' + r.status);
        return r.json();
      }
      await post('/guests', { name: 'Lab ' + (index + 1), consent: true });
      return invite ? post('/rooms/join', { invite }) : post('/rooms', { title: 'Mesh lab' });
    },
    { index, invite },
  );
  await page.goto(origin + '/room/' + room.room.id);
  await page.getByRole('button', { name: 'Qo‘ng‘iroqqa kirish' }).click();
  for (const name of ['Mikrofon', 'Kamera']) {
    const control = page.getByRole('button', { name, exact: true });
    await control.click();
    await page.waitForFunction(
      (name) =>
        Array.from(document.querySelectorAll('button')).some(
          (b) => b.textContent?.trim() === name && b.getAttribute('aria-pressed') === 'true',
        ),
      name,
    );
  }
  return invite || room.invite;
}

function media(page: Page) {
  return page.evaluate(async () =>
    Promise.all(
      window.meshLabConnections
        .filter((pc) => pc.connectionState !== 'closed')
        .map(async (pc) => {
          const stats = await pc.getStats();
          const reports = Array.from(stats.values());
          const pair = stats.get(
            reports.find((x) => x.type === 'transport')?.selectedCandidatePairId,
          );
          const local = stats.get(pair?.localCandidateId),
            remote = stats.get(pair?.remoteCandidateId);
          const inbound = reports.filter((x) => x.type === 'inbound-rtp');
          return {
            frames: inbound
              .filter((x) => x.kind === 'video')
              .reduce((n, x) => n + (x.framesDecoded || 0), 0),
            audio: inbound
              .filter((x) => x.kind === 'audio')
              .reduce((n, x) => n + (x.packetsReceived || 0), 0),
            relay: local?.candidateType === 'relay' && remote?.candidateType === 'relay',
            protocol: local?.relayProtocol || '',
            rttMs:
              typeof pair?.currentRoundTripTime === 'number'
                ? pair.currentRoundTripTime * 1000
                : null,
          };
        }),
    ),
  );
}
async function resources(host: string): Promise<{ cpu_us: number; memory: number }> {
  const r = await fetch('http://' + host + ':9100');
  if (!r.ok) throw Error('Missing test browser resource counters');
  return r.json();
}
function percentile(values: number[], fraction: number) {
  return values.length
    ? Number([...values].sort((a, b) => a - b)[Math.ceil(values.length * fraction) - 1].toFixed(2))
    : null;
}
async function chat(n: number) {
  const text = 'Lab ' + crypto.randomUUID();
  const others = peers.slice(1, n);
  const waits = others.map(({ page }) =>
    page.evaluate(
      (text) =>
        new Promise<void>((resolve, reject) => {
          const log = document.querySelector('[role=log]')!;
          const observer = new MutationObserver(() => {
            if (log.textContent?.includes(text)) {
              observer.disconnect();
              clearTimeout(timer);
              resolve();
            }
          });
          const timer = setTimeout(() => {
            observer.disconnect();
            reject(Error('Chat delivery timeout'));
          }, 10000);
          observer.observe(log, { childList: true, subtree: true, characterData: true });
        }),
      text,
    ),
  );
  const box = peers[0].page.getByLabel('Xabaringiz');
  await box.fill(text);
  const start = performance.now();
  await box.press('Control+Enter');
  await Promise.all(waits);
  return Math.round(performance.now() - start);
}

try {
  let invite = '';
  for (const n of sizes) {
    while (peers.length < n) invite = await addParticipant(peers.length, invite);
    const active = peers.slice(0, n);
    for (const { page } of active)
      await page.waitForFunction(
        (n) =>
          window.meshLabConnections.filter((pc) => pc.connectionState === 'connected').length ===
          n - 1,
        n,
        { timeout: 35000 },
      );
    if (process.env.LAB_OUTAGE === '1') {
      if (n !== 2 || active[1].host !== 'p5')
        throw Error('Outage requires two participants with p5 second');
      const [stable, dropped] = active.map((p) => p.page);
      const video = stable.locator('figure video[aria-label="Lab 2"]');
      await video.waitFor();
      // The control connection crosses the impaired network too. Timestamp recovery on the receiving device.
      await dropped.evaluate(() => {
        const timing = (window.outageTiming = { message: 0, frame: 0 });
        const watching = new WeakSet<HTMLVideoElement>();
        const observe = new MutationObserver(() => {
          if (
            !timing.message &&
            document.querySelector('[role=log]')?.textContent?.includes('Sinov tiklandi')
          )
            timing.message = Date.now();
          if (!timing.message) return;
          const remote = document.querySelector<HTMLVideoElement>(
            'figure video[aria-label="Lab 1"]',
          );
          if (!remote || watching.has(remote)) return;
          watching.add(remote);
          remote.requestVideoFrameCallback(() => {
            if (!remote.isConnected || timing.frame) return;
            timing.frame = Date.now();
            observe.disconnect();
          });
        });
        observe.observe(document.body, {
          childList: true,
          subtree: true,
          characterData: true,
          attributes: true,
          attributeFilter: ['aria-label'],
        });
      });
      console.log(JSON.stringify({ phase: 'interrupt', at: Date.now() }));
      await video.waitFor({ state: 'detached', timeout: 55000 });
      console.log(JSON.stringify({ phase: 'peer_absent', at: Date.now() }));
      const box = stable.getByLabel('Xabaringiz');
      await box.fill('Sinov tiklandi');
      await box.press('Control+Enter');
      await dropped.waitForFunction(() => window.outageTiming.message > 0, undefined, {
        timeout: 95000,
      });
      await dropped.waitForFunction(() => window.outageTiming.frame > 0, undefined, {
        timeout: 35000,
      });
      const timing = await dropped.evaluate(() => window.outageTiming);
      console.log(JSON.stringify({ phase: 'authorized_message_visible', at: timing.message }));
      for (const name of ['Mikrofon', 'Kamera']) {
        if (
          (await stable.getByRole('button', { name, exact: true }).getAttribute('aria-pressed')) !==
          'true'
        )
          throw Error('Remote network loss stopped capture on the stable sender');
        if (
          (await dropped
            .getByRole('button', { name, exact: true })
            .getAttribute('aria-pressed')) !== 'false'
        )
          throw Error('Capture reopened after outage');
      }
      console.log(JSON.stringify({ phase: 'caught_up_receive_only', at: timing.frame }));
      break;
    }
    await delay(2000);
    for (let window = 1; window <= 3; window++) {
      const read = () =>
        Promise.all(
          active.map(async (p) => ({ links: await media(p.page), usage: await resources(p.host) })),
        );
      const start = performance.now(),
        before = await read();
      const chatMs = await chat(n);
      await delay(Math.max(0, 8000 - (performance.now() - start)));
      const after = await read(),
        seconds = (performance.now() - start) / 1000;
      const links = after.flatMap((p, i) =>
        p.links.map((l, j) => ({
          ...l,
          fps: (l.frames - before[i].links[j].frames) / seconds,
          audioDelta: l.audio - before[i].links[j].audio,
        })),
      );
      const cpu = after.map((p, i) => (p.usage.cpu_us - before[i].usage.cpu_us) / (seconds * 1e4));
      const mib = after.map((p) => p.usage.memory / 1048576);
      const ok = links.filter(
        (l) =>
          l.relay &&
          ['udp', 'tcp'].includes(l.protocol) &&
          (transport !== 'tcp' || l.protocol === 'tcp') &&
          l.fps > 0 &&
          l.audioDelta > 0,
      ).length;
      console.log(
        JSON.stringify({
          n,
          window,
          expected: n * (n - 1),
          advancingRelayLinks: ok,
          transports: [...new Set(links.map((l) => l.protocol))],
          minFps: percentile(
            links.map((l) => l.fps),
            0.01,
          ),
          p50Fps: percentile(
            links.map((l) => l.fps),
            0.5,
          ),
          p95IceRttMs: percentile(
            links.flatMap((l) => (l.rttMs === null ? [] : [l.rttMs])),
            0.95,
          ),
          chatMs,
          cpuPercentPerBrowserMedian: percentile(cpu, 0.5),
          cpuPercentPerBrowserMax: percentile(cpu, 1),
          maxBrowserMiB: percentile(mib, 1),
        }),
      );
      if (ok !== n * (n - 1)) process.exitCode = 1;
    }
  }
} finally {
  await Promise.all(
    peers.map(async (p) => {
      await p.ctx.close();
      await p.browser.close();
    }),
  );
}
