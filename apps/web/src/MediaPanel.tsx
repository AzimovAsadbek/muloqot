import { useLocale } from './locale';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { Video, VideoOff, Mic, MicOff, PhoneOff } from 'lucide-react';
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
  originalAudio,
  onActive,
}: {
  id: string;
  calls: boolean;
  originalAudio: boolean;
  onActive: (active: boolean) => void;
  connected: boolean;
  members: Member[];
  send: (e: ClientEvent) => void;
  channel: RefObject<(e: MediaEvent) => void>;
}) {
  const { t } = useLocale();
  const active = useRef<Call | null>(null),
    mounted = useRef(true),
    wanted = useRef(false),
    attempt = useRef(0),
    sendRef = useRef(send);
  sendRef.current = send;
  const [inCall, setInCall] = useState(false),
    [peers, setPeers] = useState<RemoteVideo[]>([]),
    [pinned, setPinned] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const renewal = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    onActive(inCall);
    return () => onActive(false);
  }, [inCall, onActive]);
  function stop(notify: boolean) {
    attempt.current++;
    clearTimeout(renewal.current);
    if (notify) wanted.current = false;
    setBusy(false);
    active.current?.close();
    active.current = null;
    setInCall(false);
    setPeers([]);
    setPinned('');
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
      clearTimeout(renewal.current);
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
      const ice = await api<RTCConfiguration & { expiresAt?: number }>('/rooms/' + id + '/ice');
      if (!mounted.current || current !== attempt.current) return;
      if (ice.expiresAt && ice.expiresAt - Date.now() > 60000)
        renewal.current = setTimeout(
          () => {
            if (current !== attempt.current || !mounted.current) return;
            stop(true);
            setError('Media ruxsati yangilanmoqda. Kamera va mikrofonni qayta yoqishingiz mumkin.');
            void join();
          },
          ice.expiresAt - Date.now() - 30000,
        );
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
    } catch (e) {
      setError(
        explain(
          e instanceof Error && e.message === 'microphone_busy' ? e : new Error('not_allowed'),
        ),
      );
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  const microphoneOn = Boolean(active.current?.local.getAudioTracks().length);
  const cameraOn = Boolean(active.current?.local.getVideoTracks().length);
  return (
    <section id="camera-panel" tabIndex={-1} className="panel media-panel">
      <div className="panel-title">
        <Video />
        <h2>{t(inCall ? 'Qo‘ng‘iroqda' : 'Audio va video')}</h2>
      </div>
      {inCall && active.current ? (
        <>
          {peers.length > 1 && (
            <label>
              {t('Asosiy suhbatdosh')}
              <select
                value={peers.some((p) => p.id === pinned) ? pinned : ''}
                onChange={(e) => setPinned(e.target.value)}
              >
                <option value="">{t('Barcha ishtirokchilar')}</option>
                {peers.map((p) => (
                  <option value={p.id} key={p.id}>
                    {members.find((m) => m.id === p.guestId)?.name || t('Ishtirokchi')}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="frames">
            {peers
              .filter((p) => !peers.some((peer) => peer.id === pinned) || p.id === pinned)
              .map((p) => (
                <Frame
                  key={p.id}
                  stream={p.stream}
                  muted={!originalAudio}
                  name={members.find((m) => m.id === p.guestId)?.name || t('Ishtirokchi')}
                />
              ))}
            {cameraOn ? (
              <Frame stream={active.current.local} name={t('Siz')} muted />
            ) : (
              <p className="hint">{t('Kamerangiz o‘chiq')}</p>
            )}
          </div>
          <div className="actions">
            <button
              disabled={busy}
              aria-pressed={microphoneOn}
              onClick={() => void toggle('audio')}
            >
              {microphoneOn ? <Mic /> : <MicOff />}
              {t('Mikrofon')}
            </button>
            <button disabled={busy} aria-pressed={cameraOn} onClick={() => void toggle('video')}>
              {cameraOn ? <Video /> : <VideoOff />}
              {t('Kamera')}
            </button>
            <button onClick={() => document.getElementById('message')?.focus()}>
              {t('Xabar yozish')}
            </button>
            <button
              className="icon"
              aria-label={t('Qo‘ng‘iroqdan chiqish')}
              onClick={() => stop(true)}
            >
              <PhoneOff />
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="hint">
            {calls
              ? t('Kirishda kamera va mikrofon o‘chiq. Ularni o‘zingiz yoqasiz.')
              : t('Bu serverda audio va video aloqa sozlanmagan.')}
          </p>
          <button disabled={!calls || !connected || busy} onClick={() => void join()}>
            {t('Qo‘ng‘iroqqa kirish')}
          </button>
        </>
      )}
      <ErrorText text={error} />
    </section>
  );
}
