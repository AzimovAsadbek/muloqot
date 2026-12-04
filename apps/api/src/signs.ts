import type { FastifyInstance } from 'fastify';
import { createHash } from 'node:crypto';
import { open, readFile, realpath } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { z } from 'zod';
import { Fault, type Store } from './store.ts';

const reference = z.string().trim().min(1).max(256);
const entry = z
  .object({
    id: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/),
    utterances: z.array(z.string().trim().min(1).max(1000)).min(1).max(20),
    file: z.string().regex(/^[A-Za-z0-9_-]+\.mp4$/),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    consentRef: reference,
    displayLicenseRef: reference,
    annotator: reference,
    nativeReviewer: reference,
    displayUntil: z.iso.datetime().optional(),
    status: z.enum(['approved', 'withdrawn']),
  })
  .strict();
const schema = z
  .object({
    version: reference,
    language: z.literal('sgn-UZ-x-pilot'),
    entries: z.array(entry).max(500),
  })
  .strict();

function normalize(value: string) {
  return value
    .normalize('NFC')
    .toLocaleLowerCase('uz')
    .replace(/[‘’ʻʼ]/gu, "'")
    .trim()
    .replace(/\s+/gu, ' ');
}

async function catalog(directory: string) {
  if (!directory) return null;
  try {
    const doc = schema.parse(
      JSON.parse(await readFile(resolve(directory, 'catalog.json'), 'utf8')),
    );
    const byText = new Map<string, z.infer<typeof entry>>();
    const ids = new Set<string>();
    for (const clip of doc.entries) {
      if (ids.has(clip.id)) return null;
      ids.add(clip.id);
      if (
        clip.status === 'withdrawn' ||
        (clip.displayUntil && Date.parse(clip.displayUntil) <= Date.now())
      )
        continue;
      if (clip.annotator === clip.nativeReviewer) return null;
      for (const text of clip.utterances) {
        const key = normalize(text);
        if (byText.has(key)) return null;
        byText.set(key, clip);
      }
    }
    return { version: doc.version, language: doc.language, byText };
  } catch {
    return null;
  }
}

export async function hasReviewedSigns(directory: string) {
  return Boolean((await catalog(directory))?.byText.size);
}

export function registerSigns(
  api: FastifyInstance,
  store: Store,
  cookie: string,
  directory: string,
) {
  type Params = { id: string; message: string };
  async function match(
    token: string | undefined,
    params: Params,
    revision?: string,
    version?: string,
  ) {
    const guest = store.guest(token);
    store.room(params.id, guest.id);
    const library = await catalog(directory);
    store.room(params.id, store.guest(token).id);
    const message = store.one<{ body: string; revision: number }>(
      'SELECT m.body,m.revision FROM messages m JOIN guests g ON g.id=m.author_id WHERE m.room_id=? AND m.id=? AND g.expires_at>?',
      params.id,
      params.message,
      Date.now(),
    );
    if (!message) throw new Fault(404, 'message_unavailable');
    if (revision !== undefined && message.revision !== Number(revision))
      throw new Fault(409, 'stale_revision');
    if (version !== undefined && library?.version !== version)
      throw new Fault(404, 'sign_unavailable');
    return {
      library,
      messageRevision: message.revision,
      clip: library?.byText.get(normalize(message.body)),
    };
  }
  const route = '/rooms/:id/messages/:message/sign';
  api.get<{ Params: Params; Querystring: { revision?: string } }>(route, async (req) => {
    const { library, clip, messageRevision } = await match(
      req.cookies[cookie],
      req.params,
      req.query.revision,
    );
    if (!library || !clip) return { status: 'unavailable' };
    return {
      status: 'reviewed',
      clipId: clip.id,
      messageRevision,
      language: library.language,
      version: library.version,
    };
  });
  api.get<{
    Params: Params & { clip: string };
    Querystring: { revision?: string; catalog?: string };
  }>(route + '/:clip', async (req, reply) => {
    // Recheck the message, membership and current approval on every playback, including replay.
    const { clip } = await match(
      req.cookies[cookie],
      req.params,
      req.query.revision,
      req.query.catalog,
    );
    if (!clip || clip.id !== req.params.clip) throw new Fault(404, 'sign_unavailable');
    const root = await realpath(directory);
    const path = await realpath(resolve(root, clip.file)).catch(() => '');
    if (dirname(path) !== root || basename(path) !== clip.file)
      throw new Fault(404, 'sign_unavailable');
    const handle = await open(path, 'r');
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || !stat.size || stat.size > 16 * 1024 ** 2)
        throw new Fault(404, 'sign_unavailable');
      const bytes = await handle.readFile();
      if (createHash('sha256').update(bytes).digest('hex') !== clip.sha256)
        throw new Fault(404, 'sign_unavailable');
      const current = await match(
        req.cookies[cookie],
        req.params,
        req.query.revision,
        req.query.catalog,
      );
      if (current.clip?.id !== clip.id || current.clip.sha256 !== clip.sha256)
        throw new Fault(404, 'sign_unavailable');
      return reply.type('video/mp4').send(bytes);
    } finally {
      await handle.close();
    }
  });
}
