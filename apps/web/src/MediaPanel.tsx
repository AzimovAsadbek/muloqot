import { useEffect, useRef, useState, type RefObject } from 'react';
import { Video, Mic, PhoneOff } from 'lucide-react';
import type { ClientEvent, Member } from '@muloqot/contracts';
import type { MediaEvent } from './useRoom';
import { api, explain } from './api';
import { Call, type RemoteVideo } from './call';
import { ErrorText } from './Dialog';

function Frame({
  stream,
  name,
  muted = false,
}: {
  stream: MediaStream;
  name: string;
  muted?: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = video.current!;
    el.srcObject = stream;
    return () => {
      el.srcObject = null;
    };
  }, [stream]);
  return (
    <figure>
      <video ref={video} autoPlay playsInline muted={muted} controls={!muted} aria-label={name} />
      <figcaption>{name}</figcaption>
    </figure>
  );
}
export function MediaPanel({
  id,
  calls,
  connected,
  members,
  send,
  channel,
}: {
  id: string;
  calls: boolean;
  connected: boolean;
  members: Member[];
  send: (e: ClientEvent) => void;
  channel: RefObject<(e: MediaEvent) => void>;
}) {
  const active = useRef<Call | null>(null),
    mounted = useRef(true),
    wanted = useRef(false),
    attempt = useRef(0),
    sendRef = useRef(send);
  sendRef.current = send;
  const [inCall, setInCall] = useState(false),
    [peers, setPeers] = useState<RemoteVideo[]>([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  function stop(notify: boolean) {
    attempt.current++;
    if (notify) wanted.current = false;
    setBusy(false);
    active.current?.close();
    active.current = null;
    setInCall(false);
    setPeers([]);
    if (notify)
      try {
        sendRef.current({ type: 'call-leave' });
      } catch {
        /* Socket loss also removes the peer. */
      }
  }
  useEffect(() => {
    mounted.current = true;
    channel.current = (e) => {
      if (e === 'disconnect') stop(false);
      else if (e === 'connected') {
        if (wanted.current) void join();
      } else if (e.type === 'error') {
        wanted.current = false;
        setError(explain(new Error(e.code)));
        stop(false);
      } else {
        active.current?.event(e);
        if (e.type === 'call-ready') setInCall(true);
      }
    };
    return () => {
      mounted.current = false;
      wanted.current = false;
      attempt.current++;
      active.current?.close();
      active.current = null;
      channel.current = () => {};
    };
  }, [channel, id]);
  async function join() {
    if (active.current) return;
    wanted.current = true;
    const current = ++attempt.current;
    setBusy(true);
    setError('');
    try {
      const ice = await api<RTCConfiguration>('/rooms/' + id + '/ice');
      if (!mounted.current || current !== attempt.current) return;
      active.current = new Call(ice, sendRef.current, setPeers, setError);
      sendRef.current({ type: 'call-join' });
    } catch (e) {
      if (!mounted.current || current !== attempt.current) return;
      wanted.current = false;
      stop(false);
      setError(explain(e));
    } finally {
      if (mounted.current && current === attempt.current) setBusy(false);
    }
  }
  async function toggle(kind: 'audio' | 'video') {
    setBusy(true);
    setError('');
    try {
      await active.current?.toggle(kind);
    } catch {
      setError(explain(new Error('not_allowed')));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <section id="camera-panel" tabIndex={-1} className="panel media-panel">
      <div className="panel-title">
        <Video />
        <h2>Audio va video</h2>
      </div>
      {inCall && active.current ? (
        <>
          <div className="frames">
            <Frame stream={active.current.local} name="Siz" muted />
            {peers.map((p) => (
              <Frame
                key={p.id}
                stream={p.stream}
                name={members.find((m) => m.id === p.guestId)?.name || 'Ishtirokchi'}
              />
            ))}
          </div>
          <div className="actions">
            <button
              disabled={busy}
              aria-pressed={!!active.current.local.getAudioTracks().length}
              onClick={() => void toggle('audio')}
            >
              <Mic />
              Mikrofon
            </button>
            <button
              disabled={busy}
              aria-pressed={!!active.current.local.getVideoTracks().length}
              onClick={() => void toggle('video')}
            >
              <Video />
              Kamera
            </button>
            <button className="icon" aria-label="Qo‘ng‘iroqdan chiqish" onClick={() => stop(true)}>
              <PhoneOff />
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="hint">
            {calls
              ? 'Kirishda kamera va mikrofon o‘chiq. Ularni o‘zingiz yoqasiz.'
              : 'Bu serverda audio va video aloqa sozlanmagan.'}
          </p>
          <button disabled={!calls || !connected || busy} onClick={() => void join()}>
            Qo‘ng‘iroqqa kirish
          </button>
        </>
      )}
      <ErrorText text={error} />
    </section>
  );
}
