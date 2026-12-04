import { resolve } from 'node:path';
import { isIP } from 'node:net';

export interface Settings {
  origin: string;
  sourceRevision?: string;
  database: string;
  production: boolean;
  speechUrl: string;
  localSpeech: boolean;
  localAsr: boolean;
  localTts: boolean;
  asrEnabled: boolean;
  ttsEnabled: boolean;
  signDirectory: string;
  turnUrls: string[];
  turnSecret: string;
  trustProxy: boolean;
}
function validTurnUrl(url: string) {
  const match = /^turns?:(\[[\da-f:.]+\]|[a-z\d.-]+)(?::(\d+))?(?:\?transport=(?:udp|tcp))?$/i.exec(
    url,
  );
  if (!match) return false;
  const [, host, port] = match;
  if (port && (+port < 1 || +port > 65535)) return false;
  if (host.startsWith('[')) return isIP(host.slice(1, -1)) === 6;
  return (
    host.length <= 253 &&
    host
      .replace(/\.$/, '')
      .split('.')
      .every((label) => /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i.test(label))
  );
}
export function configuration(env = process.env): Settings {
  const production = env.NODE_ENV === 'production';
  const origin = new URL(env.APP_ORIGIN || 'http://localhost:3000').origin;
  if (production && !origin.startsWith('https://'))
    throw new Error('Production APP_ORIGIN requires HTTPS');
  const speechUrl = env.SPEECH_URL?.replace(/\/$/, '') || '';
  if (speechUrl && !/^https?:\/\//.test(speechUrl)) throw new Error('Invalid SPEECH_URL');
  const configured = env.TURN_URLS?.trim() || env.TURN_URL?.trim();
  const turnUrls = configured ? [...new Set(configured.split(',').map((url) => url.trim()))] : [];
  const turnSecret = env.TURN_SECRET || '';
  if (
    Boolean(turnUrls.length) !== Boolean(turnSecret) ||
    (turnUrls.length > 0 && (turnUrls.some((url) => !validTurnUrl(url)) || turnSecret.length < 32))
  )
    throw new Error('Configure valid TURN_URLS and a 32-character or longer TURN_SECRET');
  return {
    origin,
    production,
    sourceRevision: /^[0-9a-f]{40}$/.test(env.SOURCE_REVISION ?? '')
      ? env.SOURCE_REVISION
      : undefined,
    database: env.DATABASE_PATH || resolve('data/muloqot.sqlite'),
    speechUrl,
    asrEnabled: env.SPEECH_ASR !== '0',
    ttsEnabled: env.SPEECH_TTS !== '0',
    localSpeech: env.IN_PERSON_SPEECH === '1' || (!production && env.IN_PERSON_SPEECH !== '0'),
    localAsr: env.IN_PERSON_ASR !== '0',
    localTts: env.IN_PERSON_TTS !== '0',
    signDirectory: env.SIGN_CATALOG_DIR || '',
    turnUrls,
    turnSecret,
    trustProxy: env.TRUST_PROXY === '1',
  };
}
