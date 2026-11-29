import { resolve } from 'node:path';

export interface Settings {
  origin: string;
  database: string;
  production: boolean;
  speechUrl: string;
  turnUrl: string;
  turnSecret: string;
  trustProxy: boolean;
}
export function configuration(env = process.env): Settings {
  const production = env.NODE_ENV === 'production';
  const origin = new URL(env.APP_ORIGIN || 'http://localhost:3000').origin;
  if (production && !origin.startsWith('https://'))
    throw new Error('Production APP_ORIGIN requires HTTPS');
  const speechUrl = env.SPEECH_URL?.replace(/\/$/, '') || '';
  if (speechUrl && !/^https?:\/\//.test(speechUrl)) throw new Error('Invalid SPEECH_URL');
  const turnUrl = env.TURN_URL || '';
  const turnSecret = env.TURN_SECRET || '';
  if (
    Boolean(turnUrl) !== Boolean(turnSecret) ||
    (turnUrl && (!/^turns?:[^\s]+$/.test(turnUrl) || turnSecret.length < 32))
  )
    throw new Error('Configure TURN_URL with a 32-character or longer TURN_SECRET');
  return {
    origin,
    production,
    database: env.DATABASE_PATH || resolve('data/muloqot.sqlite'),
    speechUrl,
    turnUrl,
    turnSecret,
    trustProxy: env.TRUST_PROXY === '1',
  };
}
