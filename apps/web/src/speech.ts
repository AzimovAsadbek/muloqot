import { useEffect, useRef, useState } from 'react';
import type { Message } from '@muloqot/contracts';
import { reserveMicrophone } from './microphone';
import { request, explain } from './api';

function wav(pcm: ArrayBuffer) {
  const header = new ArrayBuffer(44),
    v = new DataView(header);
  const chars = (start: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(start + i, s.charCodeAt(i));
  };
  chars(0, 'RIFF');
  v.setUint32(4, 36 + pcm.byteLength, true);
  chars(8, 'WAVE');
  chars(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true);
  v.setUint32(28, 32000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  chars(36, 'data');
  v.setUint32(40, pcm.byteLength, true);
  return new Blob([header, pcm], { type: 'audio/wav' });
}
export async function capture(
  clip: (blob: Blob) => void,
  signal: AbortSignal,
  ready?: (finish: () => void) => void,
) {
  const release = await reserveMicrophone();
  if (signal.aborted) {
    release();
    return;
  }
  signal.addEventListener('abort', release, { once: true });
  const stream = await navigator.mediaDevices
    .getUserMedia({
      audio: { channelCount: 1, echoCancellation: true },
      video: false,
    })
    .catch((e) => {
      release();
      throw e;
    });
  let context: AudioContext | undefined;
  const stop = () => {
    stream.getTracks().forEach((t) => t.stop());
    release();
    if (context && context.state !== 'closed') void context.close();
  };
  if (signal.aborted) {
    stop();
    return;
  }
  signal.addEventListener('abort', stop, { once: true });
  try {
    context = new AudioContext({ sampleRate: 16000 });
    if (context.sampleRate !== 16000) throw new Error('invalid_audio');
    await context.audioWorklet.addModule('/utterance.js');
    if (signal.aborted) return;
    const source = context.createMediaStreamSource(stream),
      processor = new AudioWorkletNode(context, 'utterance'),
      mute = context.createGain();
    mute.gain.value = 0;
    processor.port.onmessage = (e) => {
      if (!signal.aborted) clip(wav(e.data));
    };
    source.connect(processor).connect(mute).connect(context.destination);
    await context.resume();
    if (!signal.aborted) ready?.(() => processor.port.postMessage('finish'));
  } catch (e) {
    stop();
    throw e;
  }
}
export async function playAudio(blob: Blob, signal: AbortSignal) {
  if (signal.aborted) return;
  const url = URL.createObjectURL(blob),
    audio = new Audio(url);
  const playback = Promise.withResolvers<void>();
  const stop = () => {
    audio.pause();
    playback.resolve();
  };
  try {
    signal.addEventListener('abort', stop, { once: true });
    audio.onended = () => playback.resolve();
    audio.onerror = () => playback.reject(new Error('speech_unavailable'));
    void audio.play().catch(playback.reject);
    await playback.promise;
  } finally {
    signal.removeEventListener('abort', stop);
    audio.onended = null;
    audio.onerror = null;
    audio.pause();
    audio.removeAttribute('src');
    URL.revokeObjectURL(url);
  }
}

type VoiceItem = Pick<Message, 'id' | 'revision'> | { preview: string };
export function usePlayback(
  id: string,
  generation: string | undefined,
  consent: boolean,
  epoch: number,
  rate: number,
  messages: Message[] | undefined,
  connected: boolean,
) {
  const current = useRef<AbortController | null>(null),
    active = useRef<VoiceItem | null>(null),
    queue = useRef<VoiceItem[]>([]);
  const [playing, setPlaying] = useState(false),
    [error, setError] = useState('');
  const latest = useRef(messages);
  latest.current = messages;
  function valid(item: VoiceItem) {
    return (
      'preview' in item ||
      Boolean(latest.current?.some((m) => m.id === item.id && m.revision === item.revision))
    );
  }
  const stop = () => {
    queue.current = [];
    current.current?.abort();
    current.current = null;
    active.current = null;
    setPlaying(false);
  };
  useEffect(() => {
    return stop;
  }, [id, generation, consent, epoch, rate, connected]);
  useEffect(() => {
    queue.current = queue.current.filter(valid);
    if (active.current && !valid(active.current)) stop();
  }, [messages]);
  async function read(item: VoiceItem, append = false) {
    if (!connected || !generation || !consent || !valid(item)) return;
    if (append && current.current) {
      if (queue.current.length < 12) queue.current.push(item);
      return;
    }
    stop();
    const c = new AbortController();
    current.current = c;
    setPlaying(true);
    setError('');
    try {
      let next: VoiceItem | undefined = item;
      while (next && !c.signal.aborted) {
        active.current = next;
        if (valid(next)) {
          const item: VoiceItem = next;
          const path =
            '/rooms/' +
            id +
            ('preview' in item ? '/speech/synthesize' : '/messages/' + item.id + '/voice');
          const data =
            'preview' in item
              ? { text: item.preview, rate }
              : { messageRevision: item.revision, rate };
          const res = await request(path, 'POST', data, c.signal, {
            'X-Member-Generation': generation,
            'X-Consent-Epoch': String(epoch),
          });
          const blob = await res.blob();
          if (valid(next)) await playAudio(blob, c.signal);
        }
        next = queue.current.shift();
      }
    } catch (e) {
      if (!c.signal.aborted) setError(explain(e));
    } finally {
      if (current.current === c) stop();
    }
  }
  return { read, stop, playing, error };
}
