import type { FastifyInstance } from 'fastify';
import { playbackInput, type Transcript } from '@muloqot/contracts';
import { Fault, Store } from './store.ts';

export async function speechStatus(url: string) {
  if (url) {
    try {
      const res = await fetch(url + '/health', { signal: AbortSignal.timeout(1800) });
      if (res.ok) {
        const b = await res.json();
        return { transcription: b.transcription === true, synthesis: b.synthesis === true };
      }
    } catch {
      /* The room can still exchange text while the worker is offline. */
    }
  }
  return { transcription: false, synthesis: false };
}
export function registerSpeech(app: FastifyInstance, store: Store, cookie: string, url: string) {
  app.addContentTypeParser(
    'audio/wav',
    { parseAs: 'buffer', bodyLimit: 330000 },
    (_req, body, done) => done(null, body),
  );
  for (const operation of ['transcribe', 'synthesize'] as const) {
    app.post<{ Params: { id: string } }>(
      '/rooms/:id/speech/' + operation,
      { config: { rateLimit: { max: 40, timeWindow: '1 minute' } } },
      async (req, reply) => {
        const authorize = () => {
          const guest = store.guest(req.cookies[cookie]);
          store.room(req.params.id, guest.id);
          if (!guest.preferences.speechConsent) throw new Fault(403, 'speech_consent_required');
        };
        authorize();
        if (!url) throw new Fault(503, 'speech_unavailable');
        const asr = operation === 'transcribe';
        let body: Uint8Array<ArrayBuffer> | string;
        if (asr) {
          if (!Buffer.isBuffer(req.body) || req.body.length < 45 || req.body.length > 330000)
            throw new Fault(400, 'invalid_audio');
          body = new Uint8Array(req.body);
        } else body = JSON.stringify(playbackInput.parse(req.body));
        let res: Response;
        try {
          res = await fetch(url + '/' + operation, {
            method: 'POST',
            headers: { 'content-type': asr ? 'audio/wav' : 'application/json' },
            body,
            signal: AbortSignal.timeout(12000),
          });
        } catch {
          throw new Fault(503, 'speech_unavailable');
        }
        if (!res.ok) {
          await res.body?.cancel();
          throw new Fault(
            res.status === 400 || res.status === 422 ? 400 : 503,
            res.status === 400 || res.status === 422 ? 'invalid_audio' : 'speech_unavailable',
          );
        }
        if (asr) {
          const b: Transcript = await res.json().catch(() => {
            throw new Fault(502, 'speech_unavailable');
          });
          authorize();
          if (
            !b ||
            typeof b.text !== 'string' ||
            (b.confidence !== null &&
              (typeof b.confidence !== 'number' || b.confidence < 0 || b.confidence > 1))
          )
            throw new Fault(502, 'speech_unavailable');
          return { text: b.text.slice(0, 1000), confidence: b.confidence };
        }
        const audio = await res.arrayBuffer().catch(() => {
          throw new Fault(502, 'speech_unavailable');
        });
        authorize();
        return reply.type('audio/wav').send(Buffer.from(audio));
      },
    );
  }
}
