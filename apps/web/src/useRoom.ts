import { useEffect, useRef, useState } from 'react';
import type { ClientEvent, Guest, RoomState, ServerEvent } from '@muloqot/contracts';
import { api, ApiError, explain } from './api';

export type MediaEvent = ServerEvent | 'disconnect' | 'connected';
export function useRoom(id: string, profile: (guest: Guest) => void) {
  const [state, setState] = useState<RoomState | null>(null),
    [connection, setConnection] = useState('Ulanmoqda'),
    [error, setError] = useState('');
  const sock = useRef<WebSocket | null>(null),
    media = useRef<(event: MediaEvent) => void>(() => {});
  const reload = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    let active = true,
      retry = 400,
      timer: ReturnType<typeof setTimeout>,
      revoked = false;
    let inFlight: Promise<void> | undefined,
      dirty = false;
    const snapshot = async () => {
      try {
        const result = await api<RoomState>('/rooms/' + id);
        if (active && !revoked) {
          setState(result);
          setError('');
        }
      } catch (e) {
        if (active && !revoked) {
          setError(explain(e));
          if (e instanceof ApiError && [401, 404].includes(e.status)) {
            revoked = true;
            setState(null);
            sock.current?.close();
          }
        }
      }
    };
    const refresh = () => {
      dirty = true;
      if (!inFlight)
        inFlight = (async () => {
          try {
            while (active && !revoked && dirty) {
              dirty = false;
              await snapshot();
            }
          } finally {
            inFlight = undefined;
          }
        })();
      return inFlight;
    };
    reload.current = refresh;
    const open = () => {
      if (!active || revoked) return;
      const ws = new WebSocket(
        location.origin.replace(/^http/, 'ws') + '/api/v1/rooms/' + id + '/events',
      );
      sock.current = ws;
      let ready = false;
      ws.onmessage = (e) => {
        if (!active || revoked) return;
        const event: ServerEvent = JSON.parse(e.data);
        if (event.type === 'profile') {
          profile(event.guest);
          return;
        }
        if (event.type === 'sync') {
          if (!ready) {
            ready = true;
            retry = 400;
            setConnection('Ulangan');
            media.current('connected');
          }
          void refresh();
          return;
        }
        if (event.type === 'revoked') {
          revoked = true;
          setState(null);
          setError(explain(new Error('room_unavailable')));
          return;
        }
        media.current(event);
      };
      ws.onclose = (e) => {
        if (!active) return;
        media.current('disconnect');
        if (e.code === 4003) revoked = true;
        if (revoked) {
          setState(null);
          setError(explain(new Error('room_unavailable')));
          setConnection('Yopilgan');
          return;
        }
        setConnection('Qayta ulanmoqda');
        void refresh();
        timer = setTimeout(open, retry);
        retry = Math.min(8000, retry * 2);
      };
      ws.onerror = () => ws.close();
    };
    void refresh();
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
  return { state, connection, error, send, media, refresh: () => reload.current() };
}
