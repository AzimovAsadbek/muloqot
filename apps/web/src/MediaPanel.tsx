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
  state,
  hidden = false,
}: {
  stream: MediaStream;
  name: string;
  muted?: boolean;
  state?: RTCPeerConnectionState;
  hidden?: boolean;
}) {
  const { t } = useLocale();
  const video = useRef<HTMLVideoElement>(null);
  const [hasFrame, setHasFrame] = useState(false);
  const videoTrack = stream.getVideoTracks()[0];
  useEffect(() => {
    const el = video.current!;
    el.srcObject = stream;
    return () => {
      el.srcObject = null;
    };
  }, [stream]);
  useEffect(() => {
    const el = video.current!;
    setHasFrame(false);
    const update = () =>
      setHasFrame(
        el.readyState >= 2 &&
          el.videoWidth > 0 &&
          Boolean(videoTrack && !videoTrack.muted && videoTrack.readyState === 'live'),
      );
    videoTrack?.addEventListener('mute', update);
    videoTrack?.addEventListener('unmute', update);
    videoTrack?.addEventListener('ended', update);
    el.addEventListener('loadeddata', update);
    el.addEventListener('resize', update);
    update();
    return () => {
      videoTrack?.removeEventListener('mute', update);
      videoTrack?.removeEventListener('unmute', update);
      videoTrack?.removeEventListener('ended', update);
      el.removeEventListener('loadeddata', update);
      el.removeEventListener('resize', update);
    };
  }, [videoTrack]);
  return (
    <figure hidden={hidden}>
      <video ref={video} autoPlay playsInline muted={muted} controls={!muted} aria-label={name} />
      <figcaption>
        {name}
        {state && (
          <span role="status">
            {state === 'failed' || state === 'disconnected'
              ? ' · ' + t('Media uzildi')
              : !hasFrame
                ? ' · ' + t('Video kutilmoqda')
                : ''}
          </span>
        )}
      </figcaption>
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
    [hideSelf, setHideSelf] = useState(false),
    [notice, setNotice] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const renewal = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const joinTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const autoRetried = useRef(false);
  useEffect(() => {
    onActive(inCall);
    return () => onActive(false);
  }, [inCall, onActive]);
  function stop(notify: boolean) {
    attempt.current++;
    clearTimeout(renewal.current);
    clearTimeout(joinTimeout.current);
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
        if (wanted.current) void join('Aloqa tiklanmoqda. Kamera va mikrofon o‘chiq.');
      } else if (e.type === 'error') {
        wanted.current = false;
        setError(explain(new Error(e.code)));
        stop(false);
      } else {
        active.current?.event(e);
        if (e.type === 'call-ready' && active.current) {
          clearTimeout(joinTimeout.current);
          setNotice((value) =>
            value ? 'Qayta kirildi. Kamera va mikrofonni o‘zingiz yoqasiz.' : '',
          );
          setInCall(true);
          setBusy(false);
        }
      }
    };
    return () => {
      mounted.current = false;
      clearTimeout(renewal.current);
      clearTimeout(joinTimeout.current);
      wanted.current = false;
      attempt.current++;
      active.current?.close();
      active.current = null;
      channel.current = () => {};
    };
  }, [channel, id]);
  function rejoin(reason: string) {
    stop(true);
    void join(reason);
  }
  const impaired = peers.some((p) => p.state === 'failed' || p.state === 'disconnected');
  const onlyImpairedPeer = peers.length === 1 && impaired ? peers[0].id : '';
  const transmitting = Boolean(active.current?.local.getTracks().length);
  useEffect(() => {
    if (!inCall || !connected || !onlyImpairedPeer || autoRetried.current || transmitting || busy)
      return;
    const timer = setTimeout(() => {
      if (active.current?.local.getTracks().length) return;
      autoRetried.current = true;
      rejoin('Aloqa tiklanmoqda. Kamera va mikrofon o‘chiq.');
    }, 6000);
    return () => clearTimeout(timer);
  }, [inCall, connected, onlyImpairedPeer, transmitting, busy]);
  async function join(reason = '') {
    if (active.current) return;
    wanted.current = true;
    const current = ++attempt.current;
    setBusy(true);
    setError('');
    setNotice(reason);
    try {
      const ice = await api<RTCConfiguration & { expiresAt?: number }>('/rooms/' + id + '/ice');
      if (!mounted.current || current !== attempt.current) return;
      if (ice.expiresAt && ice.expiresAt - Date.now() > 60000)
        renewal.current = setTimeout(
          () => {
            if (current !== attempt.current || !mounted.current) return;
            rejoin('Media ruxsati yangilanmoqda. Kamera va mikrofonni qayta yoqishingiz mumkin.');
          },
          ice.expiresAt - Date.now() - 30000,
        );
      else if (ice.expiresAt) {
        renewal.current = setTimeout(
          () => {
            if (current !== attempt.current || !mounted.current) return;
            stop(true);
            setNotice('Media ruxsati tugadi.');
          },
          Math.max(0, ice.expiresAt - Date.now()),
        );
      }
      active.current = new Call(ice, sendRef.current, setPeers);
      sendRef.current({ type: 'call-join' });
      joinTimeout.current = setTimeout(() => {
        if (current !== attempt.current) return;
        stop(true);
        setError('Ulanish amalga oshmadi. Qayta urinib ko‘ring.');
      }, 12000);
    } catch (e) {
      if (!mounted.current || current !== attempt.current) return;
      wanted.current =
        Boolean(reason) &&
        !(e instanceof Error && ['room_unavailable', 'guest_required'].includes(e.message));
      stop(false);
      setError(explain(e));
    }
  }
  async function toggle(kind: 'audio' | 'video') {
    const current = attempt.current;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await active.current?.toggle(kind);
    } catch (e) {
      if (!mounted.current || current !== attempt.current) return;
      setError(
        e instanceof DOMException && e.name === 'NotFoundError'
          ? 'Qurilma topilmadi. Xabar yozish mumkin.'
          : e instanceof DOMException && e.name === 'NotReadableError'
            ? 'Qurilma band. Uni bo‘shating yoki xabar yozing.'
            : explain(
                e instanceof Error && e.message === 'microphone_busy'
                  ? e
                  : new Error('not_allowed'),
              ),
      );
    } finally {
      if (mounted.current && current === attempt.current) setBusy(false);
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
          {peers.length === 0 && (
            <p className="hint" role="status">
              {t('Suhbatdoshni kutyapsiz.')}
            </p>
          )}
          {impaired && (
            <div>
              <p role="status">{t('Media uzildi. Xabar yozish mumkin.')}</p>
              {transmitting && (
                <p className="hint">{t('Qayta ulash kamera va mikrofoningizni o‘chiradi.')}</p>
              )}
              <button
                disabled={!connected}
                onClick={() => {
                  autoRetried.current = false;
                  rejoin('Aloqa tiklanmoqda. Kamera va mikrofon o‘chiq.');
                }}
              >
                {t('Mediani qayta ulash')}
              </button>
            </div>
          )}
          {peers.length > 1 && (
            <label>
              {t('Asosiy suhbatdosh')}
              <select
                value={peers.some((p) => p.guestId === pinned) ? pinned : ''}
                onChange={(e) => setPinned(e.target.value)}
              >
                <option value="">{t('Barcha ishtirokchilar')}</option>
                {peers.map((p) => (
                  <option value={p.guestId} key={p.id}>
                    {members.find((m) => m.id === p.guestId)?.name || t('Ishtirokchi')}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="frames">
            {peers.map((p) => (
              <Frame
                key={p.id}
                stream={p.stream}
                state={p.state}
                hidden={peers.some((peer) => peer.guestId === pinned) && p.guestId !== pinned}
                muted={!originalAudio}
                name={members.find((m) => m.id === p.guestId)?.name || t('Ishtirokchi')}
              />
            ))}
            {cameraOn ? (
              <div className="self-preview">
                {!hideSelf && <Frame stream={active.current.local} name={t('Siz')} muted />}
                <button
                  className="plain"
                  aria-expanded={!hideSelf}
                  onClick={() => setHideSelf(!hideSelf)}
                >
                  {t(hideSelf ? 'O‘z kadrimni ko‘rsatish' : 'O‘z kadrimni yashirish')}
                </button>
              </div>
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
              onClick={() => {
                stop(true);
                setNotice('');
                setPinned('');
              }}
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
          <button
            disabled={!calls || !connected || busy}
            onClick={() => {
              autoRetried.current = false;
              void join();
            }}
          >
            {t(busy ? 'Ulanmoqda…' : 'Qo‘ng‘iroqqa kirish')}
          </button>
        </>
      )}
      {notice && (
        <p className="hint" role="status">
          {t(notice)}
        </p>
      )}
      <ErrorText text={error} />
    </section>
  );
}
