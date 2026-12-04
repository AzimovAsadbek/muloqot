import { useEffect, useRef, useState } from 'react';
import type { ClientEvent, Guest, RoomState, ServerEvent } from '@muloqot/contracts';
import { api, ApiError, explain } from './api';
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
      flight: Promise<void> | undefined,
      dirty = false;
    function revoke() {
      revoked = true;
      epoch++;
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
                const snapshot = await api<RoomState>('/rooms/' + id);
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
                sock.current?.close();
              }
            }
          } finally {
            flight = undefined;
          }
        })();
      return flight;
    }
    reload.current = refresh;
    function open() {
      if (!active || revoked) return;
      const generation = ++epoch;
      const ws = new WebSocket(
        location.origin.replace(/^http/, 'ws') + '/api/v1/rooms/' + id + '/events',
      );
      sock.current = ws;
      synced = false;
      ready = false;
      ws.onmessage = (e) => {
        if (!active || revoked || generation !== epoch) return;
        const event: ServerEvent = JSON.parse(e.data);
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
        if (!active || revoked) return;
        epoch++;
        ready = false;
        synced = false;
        media.current('disconnect');
        if (e.code === 4003) {
          revoke();
          return;
        }
        setConnection('Qayta ulanmoqda');
        // A denied WebSocket handshake has no readable HTTP status. Check current membership over HTTP.
        void refresh();
        timer = setTimeout(open, retry);
        retry = Math.min(8000, retry * 2);
      };
      ws.onerror = () => ws.close();
    }
    open();
    return () => {
      active = false;
      clearTimeout(timer);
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
