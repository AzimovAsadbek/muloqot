import { useEffect, useState } from 'react';
import { useLocale } from './locale';

const scope = '/yonma-yon';
const prefix = 'imkon-encounter-';
function supported() {
  return (
    import.meta.env.PROD &&
    'serviceWorker' in navigator &&
    'caches' in window &&
    window.isSecureContext
  );
}
async function registration() {
  const entry = await navigator.serviceWorker.getRegistration(scope);
  return entry?.scope === new URL(scope, location.origin).href ? entry : undefined;
}
async function installed() {
  const worker = (await registration())?.active;
  if (!worker) return false;
  return new Promise<boolean>((resolve) => {
    const channel = new MessageChannel();
    const finish = (ready: boolean) => {
      clearTimeout(timer);
      channel.port1.close();
      resolve(ready);
    };
    const timer = setTimeout(() => finish(false), 3000);
    channel.port1.onmessage = (event) => finish(event.data === true);
    worker.postMessage('encounter-package-status', [channel.port2]);
  });
}
async function remove() {
  await (await registration())?.unregister();
  for (const key of await caches.keys()) if (key.startsWith(prefix)) await caches.delete(key);
}
async function prepare() {
  if (await installed()) return;
  if ((await registration())?.active) await remove();
  const reg = await navigator.serviceWorker.register('/encounter-worker.js', {
    scope,
    updateViaCache: 'none',
  });
  if (!reg.installing && (await installed())) return;
  const worker = reg.installing ?? reg.waiting ?? reg.active;
  if (!worker) throw new Error('offline_install');
  await new Promise<void>((resolve, reject) => {
    const changed = () => {
      if (worker.state === 'activated' || worker.state === 'redundant') {
        worker.removeEventListener('statechange', changed);
        if (worker.state === 'activated') resolve();
        else reject(new Error('offline_install'));
      }
    };
    worker.addEventListener('statechange', changed);
    changed();
  });
}

export function OfflineEncounter({ online }: { online: boolean }) {
  const { t } = useLocale();
  const [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!supported()) return;
    let live = true;
    const refresh = () => {
      void installed()
        .then((v) => {
          if (live) setReady(v);
        })
        .catch(() => {});
    };
    refresh();
    window.addEventListener('focus', refresh);
    return () => {
      live = false;
      window.removeEventListener('focus', refresh);
    };
  }, []);
  if (!supported()) return null;
  async function change() {
    setBusy(true);
    setFailed(false);
    try {
      const work = ready ? remove : prepare;
      if (navigator.locks) await navigator.locks.request('imkon-offline-package', work);
      else await work();
      setReady(await installed());
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="encounter-offline">
      <summary>{t('Internetsiz foydalanish')}</summary>
      <p className="hint">
        {t(
          'Faqat yozish oynasi va iboralar qurilmaga saqlanadi. Internet uzilganda /yonma-yon manzilini oching.',
        )}
      </p>
      <button type="button" disabled={busy || (!online && !ready)} onClick={() => void change()}>
        {t(ready ? 'Oflayn paketni o‘chirish' : 'Oflayn paketni saqlash')}
      </button>
      <p role="status">
        {t(
          failed
            ? 'Paketni o‘zgartirib bo‘lmadi. Qayta urining.'
            : busy
              ? 'Paket tayyorlanmoqda…'
              : ready
                ? 'Oflayn paket tayyor.'
                : '',
        )}
      </p>
    </details>
  );
}
