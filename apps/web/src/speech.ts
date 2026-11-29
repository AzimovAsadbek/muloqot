import { useEffect, useRef, useState } from 'react';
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
export async function capture(clip: (blob: Blob) => void, signal: AbortSignal) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true },
    video: false,
  });
  let context: AudioContext | undefined;
  const stop = () => {
    stream.getTracks().forEach((t) => t.stop());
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
  } catch (e) {
    stop();
    throw e;
  }
}
export function usePlayback(id: string, consent: boolean, rate: number) {
  const current = useRef<AbortController | null>(null),
    queue = useRef<string[]>([]),
    [playing, setPlaying] = useState(false),
    [error, setError] = useState('');
  const stop = () => {
    queue.current = [];
    current.current?.abort();
    current.current = null;
    setPlaying(false);
  };
  useEffect(() => {
    return stop;
  }, [id, consent, rate]);
  async function read(text: string, append = false) {
    if (!consent) {
      setError(explain(new Error('speech_consent_required')));
      return;
    }
    if (append && current.current) {
      if (queue.current.length < 12) queue.current.push(text);
      return;
    }
    stop();
    const c = new AbortController();
    current.current = c;
    setPlaying(true);
    setError('');
    let line: string | undefined = text;
    try {
      while (line && !c.signal.aborted) {
        const res = await request(
          '/rooms/' + id + '/speech/synthesize',
          'POST',
          { text: line, rate },
          c.signal,
        );
        const blob = await res.blob();
        if (c.signal.aborted) break;
        const url = URL.createObjectURL(blob),
          audio = new Audio(url);
        try {
          await new Promise<void>((resolve, reject) => {
            const end = () => {
              c.signal.removeEventListener('abort', abort);
              resolve();
            };
            const abort = () => {
              audio.pause();
              end();
            };
            audio.onended = end;
            audio.onerror = () => reject(new Error('speech_unavailable'));
            c.signal.addEventListener('abort', abort, { once: true });
            audio.play().catch(reject);
          });
        } finally {
          audio.pause();
          URL.revokeObjectURL(url);
        }
        line = queue.current.shift();
      }
    } catch (e) {
      if (!c.signal.aborted) setError(explain(e));
    } finally {
      if (current.current === c) {
        current.current = null;
        queue.current = [];
        setPlaying(false);
      }
    }
  }
  return { read, stop, playing, error };
}
