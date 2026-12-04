import { randomUUID } from 'node:crypto';
import { WebSocket } from 'ws';
import { clientEvent, type Guest, type Peer, type ServerEvent } from '@muloqot/contracts';
import { Store } from './store.ts';

export const HEARTBEAT_MS = 15000;

interface Connection extends Peer {
  roomId: string;
  socket: WebSocket;
  inCall: boolean;
  expiresAt: number;
  alive: boolean;
  frames: number;
  window: number;
}
export class RoomEvents {
  private clients = new Map<string, Connection>();
  private store: Store;
  constructor(store: Store) {
    this.store = store;
  }
  private send(c: Connection, event: ServerEvent) {
    if (c.socket.readyState !== WebSocket.OPEN) return;
    if (c.socket.bufferedAmount > 256 * 1024) {
      c.socket.terminate();
      return;
    }
    c.socket.send(JSON.stringify(event));
  }
  private roomPeers(c: Connection) {
    return [...this.clients.values()].filter(
      (p) => p.roomId === c.roomId && p.id !== c.id && p.inCall && p.expiresAt > Date.now(),
    );
  }
  private leave(c: Connection) {
    if (!c.inCall) return;
    c.inCall = false;
    for (const p of this.roomPeers(c)) this.send(p, { type: 'peer-left', id: c.id });
  }
  profile(guest: Guest) {
    for (const c of this.clients.values())
      if (c.guestId === guest.id && this.valid(c)) this.send(c, { type: 'profile', guest });
  }
  attach(socket: WebSocket, roomId: string, guest: Guest, expiresAt: number, calls: boolean) {
    const guestId = guest.id;
    if ([...this.clients.values()].filter((c) => c.guestId === guestId).length >= 8) {
      socket.close(1008, 'connection_limit');
      return;
    }
    const c: Connection = {
      id: randomUUID(),
      guestId,
      socket,
      roomId,
      expiresAt,
      inCall: false,
      alive: true,
      frames: 0,
      window: Date.now(),
    };
    this.clients.set(c.id, c);
    socket.on('close', () => {
      this.leave(c);
      this.clients.delete(c.id);
    });
    socket.on('error', () => socket.terminate());
    socket.on('pong', () => {
      c.alive = true;
    });
    socket.on('message', (raw, binary) => {
      if (!this.clients.has(c.id)) return;
      if (binary || c.expiresAt <= Date.now()) {
        socket.close(1008, 'invalid_session');
        return;
      }
      if (Date.now() - c.window > 60000) {
        c.frames = 0;
        c.window = Date.now();
      }
      if (++c.frames > 240) {
        socket.close(1008, 'rate_limited');
        return;
      }
      let input;
      try {
        input = clientEvent.parse(JSON.parse(raw.toString()));
      } catch {
        socket.close(1008, 'invalid_event');
        return;
      }
      if (input.type === 'call-leave') {
        this.leave(c);
        return;
      }
      if (!calls) {
        this.send(c, { type: 'error', code: 'media_unavailable' });
        return;
      }
      const peers = this.roomPeers(c);
      if (input.type === 'call-join') {
        if (c.inCall) return;
        if (
          [...this.clients.values()].some(
            (p) => p.inCall && p.guestId === guestId && p.expiresAt > Date.now(),
          )
        ) {
          this.send(c, { type: 'error', code: 'call_open_elsewhere' });
          return;
        }
        c.inCall = true;
        this.send(c, {
          type: 'call-ready',
          id: c.id,
          peers: peers.map(({ id, guestId }) => ({ id, guestId })),
        });
        for (const p of peers) this.send(p, { type: 'peer-joined', peer: { id: c.id, guestId } });
      } else if (c.inCall) {
        const target = this.clients.get(input.to);
        if (
          target?.inCall &&
          target.roomId === roomId &&
          target.expiresAt > Date.now() &&
          target.id !== c.id
        )
          this.send(target, { type: 'signal', from: c.id, signal: input.signal });
      }
    });
    this.send(c, { type: 'profile', guest });
    this.send(c, { type: 'sync', heartbeatMs: HEARTBEAT_MS });
  }
  private valid(c: Connection) {
    if (c.expiresAt > Date.now() && this.store.lists(c.guestId, c.roomId).length) return true;
    this.leave(c);
    this.clients.delete(c.id);
    this.send(c, { type: 'revoked' });
    c.socket.close(4003, 'room_unavailable');
    return false;
  }
  changed(roomId?: string) {
    for (const c of this.clients.values())
      if ((!roomId || c.roomId === roomId) && this.valid(c)) this.send(c, { type: 'sync' });
  }
  heartbeat() {
    for (const c of this.clients.values()) {
      if (!this.valid(c)) continue;
      if (!c.alive) {
        c.socket.terminate();
        continue;
      }
      c.alive = false;
      this.send(c, { type: 'heartbeat' });
      c.socket.ping();
    }
  }
  close() {
    for (const c of this.clients.values()) c.socket.terminate();
  }
}
