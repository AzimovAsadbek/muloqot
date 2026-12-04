import { useEffect, useRef, useState } from 'react';
import type { ClientEvent, Guest, RoomState, ServerEvent } from '@muloqot/contracts';
import { request, ApiError, explain } from './api';
export type MediaEvent = ServerEvent | 'disconnect' | 'connected';
export function useRoom(id: string, profile: (guest: Guest) => void) {
  const [state, setState] = useState<RoomState | null>(null),
    [connection, setConnection] = useState('Ulanmoqda'),
    [error, setError] = useState('');
  const [baseline, setBaseline] = useState(0);
  const sock = useRef<WebSocket | null>(null),
    media = useRef<(event: MediaEvent) => void>(() => {}),
    reload = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    let active = true,
      revoked = false,
      epoch = 0,
      ready = false,
      synced = false,
      retry = 400;
    let timer: ReturnType<typeof setTimeout>,
      watchdog: ReturnType<typeof setTimeout>,
      requests = new AbortController(),
      flight: Promise<void> | undefined,
      dirty = false;
    function revoke() {
      revoked = true;
      epoch++;
      clearTimeout(watchdog);
      requests.abort();
      setState(null);
      setError(explain(new Error('room_unavailable')));
      setConnection('Yopilgan');
      media.current('disconnect');
      sock.current?.close();
    }
    function refresh() {
      dirty = true;
      if (!flight)
        flight = (async () => {
          try {
            while (active && !revoked && dirty) {
              dirty = false;
              const attempt = epoch,
                authorized = synced;
              try {
                const res = await request(
                  '/rooms/' + id,
                  'GET',
                  undefined,
                  AbortSignal.any([requests.signal, AbortSignal.timeout(8000)]),
                );
                const snapshot: RoomState = await res.json();
                if (!active || revoked || epoch !== attempt) continue;
                if (authorized && !ready) {
                  ready = true;
                  retry = 400;
                  setBaseline((n) => n + 1);
                  setConnection('Ulangan');
                  media.current('connected');
                }
                setState(snapshot);
                setError('');
              } catch (e) {
                if (!active || revoked || epoch !== attempt) continue;
                if (e instanceof ApiError && [401, 404].includes(e.status)) {
                  revoke();
                  return;
                }
                setError(explain(e));
                // Force a new authorized baseline after losing a snapshot, even if the socket still looks open.
                if (sock.current) recover(sock.current);
              }
            }
          } finally {
            flight = undefined;
          }
        })();
      return flight;
    }
    reload.current = refresh;
    function recover(ws: WebSocket) {
      if (!active || revoked || sock.current !== ws) return;
      sock.current = null;
      epoch++;
      requests.abort();
      requests = new AbortController();
      clearTimeout(watchdog);
      ready = false;
      synced = false;
      media.current('disconnect');
      setConnection('Qayta ulanmoqda');
      ws.close();
      // A local origin can remain reachable while the browser reports no internet.
      // A refused handshake has no readable status, so recheck membership over HTTP.
      void refresh();
      timer = setTimeout(open, navigator.onLine ? retry : 4000);
      retry = Math.min(4000, retry * 2);
    }
    function open() {
      if (!active || revoked || sock.current) return;
      const generation = ++epoch;
      requests.abort();
      requests = new AbortController();
      const ws = new WebSocket(
        location.origin.replace(/^http/, 'ws') + '/api/v1/rooms/' + id + '/events',
      );
      sock.current = ws;
      synced = false;
      ready = false;
      let silence = 0;
      watchdog = setTimeout(() => recover(ws), 8000);
      ws.onmessage = (e) => {
        if (!active || revoked || generation !== epoch) return;
        const event: ServerEvent = JSON.parse(e.data);
        if (
          event.type === 'sync' &&
          typeof event.heartbeatMs === 'number' &&
          event.heartbeatMs >= 1000 &&
          event.heartbeatMs <= 60000
        ) {
          silence = event.heartbeatMs * 2 + 2000;
        }
        if (synced || event.type === 'sync') {
          clearTimeout(watchdog);
          if (silence) watchdog = setTimeout(() => recover(ws), silence);
        }
        if (event.type === 'heartbeat') return;
        if (event.type === 'profile') {
          profile(event.guest);
          return;
        }
        if (event.type === 'sync') {
          if (!synced) {
            synced = true;
            setConnection('Tarix yangilanmoqda');
          }
          void refresh();
          return;
        }
        if (event.type === 'revoked') {
          revoke();
          return;
        }
        media.current(event);
      };
      ws.onclose = (e) => {
        if (!active || revoked || sock.current !== ws) return;
        if (e.code === 4003) {
          revoke();
          return;
        }
        recover(ws);
      };
      ws.onerror = () => recover(ws);
    }
    function offline() {
      if (sock.current) recover(sock.current);
    }
    function online() {
      const socket = sock.current;
      if (!socket || socket.readyState >= WebSocket.CLOSING) {
        clearTimeout(timer);
        open();
      }
    }
    window.addEventListener('offline', offline);
    window.addEventListener('online', online);
    open();
    return () => {
      active = false;
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', online);
      clearTimeout(timer);
      clearTimeout(watchdog);
      requests.abort();
      sock.current?.close();
      sock.current = null;
    };
  }, [id, profile]);
  function send(event: ClientEvent) {
    if (sock.current?.readyState !== WebSocket.OPEN) throw new Error('offline');
    sock.current.send(JSON.stringify(event));
  }
  return { state, baseline, connection, error, send, media, refresh: () => reload.current() };
}
