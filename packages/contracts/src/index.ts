import { z } from 'zod';
export { ZodError } from 'zod';

export const ROOM_LIMIT = 5;
export const HISTORY_LIMIT = 200;
export const SESSION_HOURS = 12;
export const ROOM_HOURS = 4;

const name = z.string().trim().min(1).max(48);
const body = z.string().trim().min(1).max(1000);
export const communicationMode = z.enum(['text', 'sign', 'speech', 'audio', 'captions']);
export type CommunicationMode = z.infer<typeof communicationMode>;
export const guestInput = z
  .object({ name, consent: z.literal(true), mode: communicationMode.default('text') })
  .strict();
export const preferences = z
  .object({
    mode: communicationMode.default('text'),
    largeText: z.boolean(),
    showCaptions: z.boolean(),
    autoRead: z.boolean(),
    speechConsent: z.boolean(),
    rate: z.number().min(0.7).max(1.4),
    phrases: z.array(z.string().trim().min(1).max(120)).max(12),
  })
  .strict();
export const defaults: Preferences = {
  mode: 'text',
  largeText: false,
  showCaptions: false,
  autoRead: false,
  speechConsent: false,
  rate: 1,
  phrases: [],
};

export const createRoom = z.object({ title: z.string().trim().min(1).max(64) }).strict();
export const joinRoom = z.object({ invite: z.string().regex(/^[A-Za-z0-9_-]{32}$/) }).strict();
export const messageInput = z
  .object({
    clientId: z.uuid(),
    body,
    kind: z.enum(['text', 'phrase', 'caption']),
    confidence: z.number().min(0).max(1).nullable().optional(),
  })
  .strict();
export const editInput = z.object({ body }).strict();
export const playbackInput = z.object({ text: body, rate: z.number().min(0.7).max(1.4) }).strict();
const peerId = z.uuid();
export const signal = z.discriminatedUnion('type', [
  z.object({ type: z.literal('offer'), sdp: z.string().min(1).max(24000) }),
  z.object({ type: z.literal('answer'), sdp: z.string().min(1).max(24000) }),
  z.object({
    type: z.literal('ice'),
    candidate: z.object({
      candidate: z.string().max(3000),
      sdpMid: z.string().max(60).nullable().optional(),
      sdpMLineIndex: z.number().int().min(0).max(64).nullable().optional(),
      usernameFragment: z.string().max(256).nullable().optional(),
    }),
  }),
]);
export const clientEvent = z.discriminatedUnion('type', [
  z.object({ type: z.literal('call-join') }),
  z.object({ type: z.literal('call-leave') }),
  z.object({ type: z.literal('signal'), to: peerId, signal }),
]);
export type Preferences = z.infer<typeof preferences>;
export type SendMessage = z.infer<typeof messageInput>;
export type Signal = z.infer<typeof signal>;
export type ClientEvent = z.infer<typeof clientEvent>;
export interface Guest {
  id: string;
  name: string;
  preferences: Preferences;
  communication: Communication;
  expiresAt: number;
}
export interface RoomSummary {
  id: string;
  title: string;
  ownerId: string;
  expiresAt: number;
  count: number;
}
export interface Member {
  id: string;
  name: string;
}
export interface Message {
  revision: number;
  id: string;
  authorId: string;
  authorName: string;
  body: string;
  kind: SendMessage['kind'];
  confidence: number | null;
  createdAt: number;
  editedAt: number | null;
}
export interface RoomState {
  memberGeneration: string;
  room: RoomSummary;
  members: Member[];
  messages: Message[];
}
export interface Peer {
  id: string;
  guestId: string;
}
export type ServerEvent =
  | { type: 'profile'; guest: Guest }
  | { type: 'sync'; heartbeatMs?: number }
  | { type: 'heartbeat' }
  | { type: 'revoked' }
  | { type: 'error'; code: string }
  | { type: 'call-ready'; id: string; peers: Peer[] }
  | { type: 'peer-joined'; peer: Peer }
  | { type: 'peer-left'; id: string }
  | { type: 'signal'; from: string; signal: Signal };
export interface Capabilities {
  inPersonTranscription?: boolean;
  inPersonSynthesis?: boolean;
  messageProtocol?: number;
  reviewedSigns?: boolean;
  transcription: boolean;
  synthesis: boolean;
  calls: boolean;
}
export interface Transcript {
  text: string;
  confidence: number | null;
}

export const responseMode = z.enum(['text', 'phrase', 'speech', 'sign']);
export const receiveMode = z.enum(['text', 'captions', 'originalAudio', 'tts', 'verifiedSign']);
const unique = (items: string[]) => new Set(items).size === items.length;
export const communicationChoices = z
  .object({
    responseModes: z.array(responseMode).min(1).max(4).refine(unique),
    receiveModes: z.array(receiveMode).min(1).max(5).refine(unique),
    asr: z.boolean(),
    tts: z.boolean(),
  })
  .strict();
export type Choices = z.infer<typeof communicationChoices>;
export const positiveRevision = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const changeCommunication = z
  .object({ baseRevision: positiveRevision, changes: communicationChoices.partial() })
  .strict();
export interface Communication extends Choices {
  schemaVersion: 2;
  revision: number;
  asrEpoch: number;
  ttsEpoch: number;
}
export const initialChoices: Choices = {
  responseModes: ['text'],
  receiveModes: ['text'],
  asr: false,
  tts: false,
};
export const reviseDraft = z.union([
  z.object({ body, baseRevision: positiveRevision }).strict(),
  z.object({ extend: z.literal(true), baseRevision: positiveRevision }).strict(),
]);
export const approveDraft = z
  .object({ body, baseRevision: positiveRevision, opId: z.uuid() })
  .strict();
export const messageVoice = playbackInput
  .omit({ text: true })
  .extend({ messageRevision: positiveRevision })
  .strict();
export interface Draft extends Transcript {
  draftId: string;
  draftRevision: number;
  expiresAt: number;
}
export const localGrant = z
  .object({
    role: z.enum(['owner', 'partner']),
    purpose: z.enum(['asr', 'tts']),
    turnId: z.uuid(),
    expectedConsentEpoch: z.number().int().nonnegative(),
  })
  .strict();
export type LocalGrant = z.infer<typeof localGrant>;
export const operationId = z.uuid();

export const updateGuest = z
  .object({ name, preferences, communication: changeCommunication.optional() })
  .strict();
