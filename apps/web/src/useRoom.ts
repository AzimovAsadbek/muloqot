import { useEffect, useRef, useState } from 'react';
import type { ClientEvent, RoomState, ServerEvent } from '@muloqot/contracts';
import { api, ApiError, explain } from './api';

export function useRoom(id: string) {
  const [state, setState] = useState<RoomState | null>(null),
    [connection, setConnection] = useState('Ulanmoqda'),
    [error, setError] = useState('');
  const sock = useRef<WebSocket | null>(null),
    media = useRef<(event: ServerEvent | 'disconnect') => void>(() => {});
  const reload = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    let active = true,
      generation = 0,
      retry = 400,
      timer: ReturnType<typeof setTimeout>,
      revoked = false;
    const refresh = async () => {
      const seq = ++generation;
      try {
        const result = await api<RoomState>('/rooms/' + id);
        if (active && !revoked && seq === generation) {
          setState(result);
          setError('');
        }
      } catch (e) {
        if (active && seq === generation) {
          setError(explain(e));
          if (e instanceof ApiError && [401, 404].includes(e.status)) {
            revoked = true;
            setState(null);
            sock.current?.close();
          }
        }
      }
    };
    reload.current = refresh;
    const open = () => {
      if (!active || revoked) return;
      const ws = new WebSocket(
        location.origin.replace(/^http/, 'ws') + '/api/v1/rooms/' + id + '/events',
      );
      sock.current = ws;
      ws.onopen = () => {
        if (active) {
          retry = 400;
          setConnection('Ulangan');
        }
      };
      ws.onmessage = (e) => {
        if (!active) return;
        const event: ServerEvent = JSON.parse(e.data);
        if (event.type === 'sync') {
          void refresh();
          return;
        }
        if (event.type === 'revoked') {
          revoked = true;
          generation++;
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
  }, [id]);
  function send(event: ClientEvent) {
    if (sock.current?.readyState !== WebSocket.OPEN) throw new Error('offline');
    sock.current.send(JSON.stringify(event));
  }
  return { state, connection, error, send, media, refresh: () => reload.current() };
}
