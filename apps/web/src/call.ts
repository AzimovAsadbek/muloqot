import type { ClientEvent, Peer, ServerEvent, Signal } from '@muloqot/contracts';
import { reserveMicrophone } from './microphone';
interface Link {
  connection: RTCPeerConnection;
  queue: Promise<void>;
  candidates: RTCIceCandidateInit[];
  guestId: string;
  stream: MediaStream;
  negotiationFailed: boolean;
}
export interface RemoteVideo {
  id: string;
  guestId: string;
  stream: MediaStream;
  state: RTCPeerConnectionState;
}
type Kind = 'audio' | 'video';

export class Call {
  readonly local = new MediaStream();
  private links = new Map<string, Link>();
  private config: RTCConfiguration;
  private send: (e: ClientEvent) => void;
  private update: (streams: RemoteVideo[]) => void;
  private closed = false;
  private releaseMicrophone?: () => void;
  constructor(
    config: RTCConfiguration,
    send: (e: ClientEvent) => void,
    update: (p: RemoteVideo[]) => void,
  ) {
    this.config = config;
    this.send = send;
    this.update = update;
  }
  private emit() {
    if (this.closed) return;
    this.update(
      [...this.links].map(([id, l]) => ({
        id,
        guestId: l.guestId,
        stream: l.stream,
        state: l.negotiationFailed ? 'failed' : l.connection.connectionState,
      })),
    );
  }
  private link(peer: Peer) {
    const connection = new RTCPeerConnection(this.config);
    const link: Link = {
      connection,
      queue: Promise.resolve(),
      candidates: [],
      guestId: peer.guestId,
      stream: new MediaStream(),
      negotiationFailed: false,
    };
    this.links.set(peer.id, link);
    connection.ontrack = (e) => {
      link.stream.addTrack(e.track);
      this.emit();
    };
    connection.onicecandidate = (e) => {
      if (e.candidate && !this.closed)
        this.send({
          type: 'signal',
          to: peer.id,
          signal: {
            type: 'ice',
            candidate: e.candidate.toJSON() as RTCIceCandidateInit & { candidate: string },
          },
        });
    };
    connection.onconnectionstatechange = () => this.emit();
    this.emit();
    return link;
  }
  private signalError(link: Link) {
    if (!this.closed && [...this.links.values()].includes(link)) {
      link.negotiationFailed = true;
      this.emit();
    }
  }
  private async applyTracks(link: Link) {
    for (const transceiver of link.connection.getTransceivers()) {
      transceiver.direction = 'sendrecv';
      const track = this.local.getTracks().find((t) => t.kind === transceiver.receiver.track.kind);
      await transceiver.sender.replaceTrack(track ?? null);
    }
  }
  private async received(link: Link, from: string, signal: Signal) {
    const pc = link.connection;
    if (signal.type === 'ice') {
      if (pc.remoteDescription) await pc.addIceCandidate(signal.candidate);
      else link.candidates.push(signal.candidate);
      return;
    }
    await pc.setRemoteDescription(signal);
    for (const candidate of link.candidates.splice(0)) await pc.addIceCandidate(candidate);
    if (signal.type === 'offer') {
      await this.applyTracks(link);
      await pc.setLocalDescription(await pc.createAnswer());
      if (!this.closed)
        this.send({
          type: 'signal',
          to: from,
          signal: { type: 'answer', sdp: pc.localDescription!.sdp },
        });
    }
  }
  event(event: ServerEvent) {
    if (this.closed) return;
    if (event.type === 'call-ready') {
      for (const peer of event.peers) {
        const link = this.link(peer),
          pc = link.connection;
        for (const kind of ['audio', 'video'] as const)
          pc.addTransceiver(kind, { direction: 'sendrecv' });
        link.queue = this.applyTracks(link)
          .then(async () => {
            await pc.setLocalDescription(await pc.createOffer());
            if (!this.closed)
              this.send({
                type: 'signal',
                to: peer.id,
                signal: { type: 'offer', sdp: pc.localDescription!.sdp },
              });
          })
          .catch(() => this.signalError(link));
      }
    } else if (event.type === 'peer-joined') this.link(event.peer);
    else if (event.type === 'peer-left') {
      this.links.get(event.id)?.connection.close();
      this.links.delete(event.id);
      this.emit();
    } else if (event.type === 'signal') {
      const link = this.links.get(event.from);
      if (link)
        link.queue = link.queue
          .then(() => this.received(link, event.from, event.signal))
          .catch(() => this.signalError(link));
    }
  }
  async toggle(kind: Kind) {
    const current = this.local.getTracks().find((t) => t.kind === kind);
    if (current) {
      current.stop();
      if (kind === 'audio') this.releaseMicrophone?.();
      this.local.removeTrack(current);
    } else {
      const release = kind === 'audio' ? await reserveMicrophone() : undefined;
      if (this.closed) {
        release?.();
        return;
      }
      if (release) this.releaseMicrophone = release;
      const capture = await navigator.mediaDevices.getUserMedia({ [kind]: true }).catch((e) => {
        release?.();
        throw e;
      });
      if (this.closed) {
        capture.getTracks().forEach((t) => t.stop());
        release?.();
        return;
      }
      const track = capture.getTracks()[0];
      track.addEventListener(
        'ended',
        () => {
          release?.();
          this.local.removeTrack(track);
          this.emit();
        },
        { once: true },
      );
      this.local.addTrack(track);
    }
    await Promise.all([...this.links.values()].map((l) => this.applyTracks(l)));
    this.emit();
  }
  close() {
    this.closed = true;
    this.releaseMicrophone?.();
    for (const l of this.links.values()) l.connection.close();
    this.links.clear();
    this.local.getTracks().forEach((t) => t.stop());
  }
}
