# HTTP and WebSocket contract

The API base is `/api/v1`. Use JSON except for the WAV endpoint. Mutations require an Origin equal to APP_ORIGIN. Room requests use the same-origin HttpOnly cookie. Face-to-face voice uses a separate, short-lived bearer held in tab memory. Protected endpoints check guest expiry, current membership and action-specific ownership. Error responses have an `error` code. The web client translates these codes into Uzbek.

| Method and path                                  | Body or result                                                                                                                                        |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET /session                                     | Returns guest with preferences and expiry, or null for a new browser.                                                                                 |
| POST /guests                                     | Send name (1–48 characters) and consent=true. Returns a guest and sets a 12-hour cookie.                                                              |
| PATCH /me                                        | Name and complete preferences object, including font size, caption display, speech consent, auto-read, rate and up to 12 personal phrases.            |
| DELETE /me                                       | Removes identity, owned rooms and authored messages. Clears cookie.                                                                                   |
| GET /capabilities                                | Returns transcription, synthesis and calls availability.                                                                                              |
| GET /rooms                                       | Lists current memberships.                                                                                                                            |
| POST /rooms                                      | Send title (1–64). Returns room and a secret invitation code.                                                                                         |
| POST /rooms/join                                 | Send invite. Returns room. Repeating an existing membership succeeds.                                                                                 |
| GET /rooms/{id}                                  | Room, current member list and up to 200 ordered messages with author and times.                                                                       |
| POST /rooms/{id}/invite                          | Host rotates the invitation and receives a fresh code.                                                                                                |
| DELETE /rooms/{id}/members/{guestId}             | Host removes a guest, closes their sockets and receives a new invite.                                                                                 |
| POST /rooms/{id}/leave                           | Guest leaves. The owner ends the room instead.                                                                                                        |
| DELETE /rooms/{id}                               | Host ends the room for everyone.                                                                                                                      |
| POST /rooms/{id}/messages                        | Text or phrase with clientId. Returns id and messageRevision. Direct caption writes return 409 client_update_required.                                |
| PATCH or DELETE /rooms/{id}/messages/{messageId} | Author supplies X-Operation-Id, X-Base-Revision and X-Member-Generation. A stale edit returns 409. PATCH accepts body.                                |
| GET /rooms/{id}/operations/{opId}                | Owner and current membership only. Returns accepted or accepted_unavailable and the original result ID and revision.                                  |
| POST /rooms/{id}/drafts/transcribe               | WAV plus X-Turn-Id, X-Consent-Epoch and X-Member-Generation. Nonempty results return a private draft, revision, text, expiry and optional score.      |
| PATCH or DELETE /rooms/{id}/drafts/{draft}       | Author checks in final text with baseRevision and body or extends review with extend=true. DELETE requires X-Base-Revision.                           |
| POST /rooms/{id}/drafts/{draft}/approve          | Exact checked body, baseRevision and opId. First publish returns 201, an identical repeat returns the stored result.                                  |
| POST /rooms/{id}/messages/{messageId}/voice      | Current messageRevision and rate. Requires member generation and the listening guest's current TTS consent epoch.                                     |
| POST /rooms/{id}/speech/synthesize               | Author's explicit private preview. Accepts text and rate with scoped consent and membership headers. Legacy transcribe returns 409 before processing. |
| GET or PATCH /me/communication                   | Private schemaVersion 2 choices. Send baseRevision and changes. An old consent=true preference cannot enable scoped ASR or TTS.                       |
| GET /rooms/{id}/ice                              | Member-scoped ICE configuration and relay policy.                                                                                                     |
| WS /rooms/{id}/events                            | Requires same-origin upgrade and a current room member cookie.                                                                                        |
| GET /healthz (outside API base)                  | HTTP 200 and status=ok after a database read.                                                                                                         |

Room creation and first message creation return 201. Common errors include 400 invalid_input, 401 guest_required, 403 origin_denied or speech_consent_required, 404 room_unavailable or invite_unavailable, 409 room_full, 429 rate_limited and 503 speech_unavailable or media_unavailable. The service rate-limits guest creation and speech separately. A host can own eight live rooms.

An invitation URL is `/join#<32-character-code>`. The client removes the fragment from the address bar, then redeems it in the body of an authenticated POST. The application retains only the SHA-256 digest in the database. On refresh a host can generate a replacement.

Clients send call-join, call-leave and directed signal events carrying an offer, answer or ICE candidate. The server sends a private profile event on attach and after preference changes to that guest’s sockets, plus sync, revoked, call-ready, peer-joined, peer-left, signal and error. IDs used for signaling belong to live sockets. The authenticated guest ID supplies identity. The schema for both directions is in [the shared contracts](../packages/contracts/src/index.ts).

GET /rooms/{id}/ice returns a single URL for a legacy one-endpoint configuration, or an array in iceServers[0].urls when multiple transports are available. Production uses relay-only ICE. A repeat caption POST returns the original id and its current body so the author can finish a pending correction after a lost acknowledgement. A newly created message still returns its id.

## Reviewed sentence video

`GET /api/v1/capabilities` adds boolean `reviewedSigns`. Guest creation accepts optional `mode` with text, sign, speech, audio or captions. An existing guest can change it in preferences. Old clients and stored rows default to text.

| Member-only GET under /api/v1                | Success                                                                                                        | Unavailable / changed                                                                                                         |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| /rooms/{id}/messages/{message}/sign          | JSON with status reviewed, clipId, language and catalog version. Uses the current room message.                | Status unavailable for uncovered text, missing approval or invalid catalog. Expired guest, room, author or message is denied. |
| /rooms/{id}/messages/{message}/sign/{clipId} | Private no-store video/mp4 after checking current membership, message, approval, file confinement and SHA-256. | Missing/withdrawn match or changed bytes are denied. Recheck on replay.                                                       |

Private research tools take a local manifest/path, never a room cookie. Sequence events include session_id, sequence_id, language_id, model_version, source t_ms, state, candidates, confidence and audience. Unknown calibration is null. Cancellation or a sequence gap invalidates neural stream state. The pilot exposes no public input endpoint for sign video. [Detailed model contract](CONTINUOUS_SIGN_MODEL.md)

## One device

GET /yonma-yon returns the application shell. Writing, phrases, handover and display run entirely in the loaded tab. No room, cookie or API call is needed. Optional voice uses POST /in-person/session, PATCH /in-person/session, POST /in-person/transcribe or /synthesize under the same prefix, and DELETE /in-person/session. A grant identifies the turnId, role, purpose and expectedConsentEpoch. Send the returned epoch, turn ID and role in X-Consent-Epoch, X-Turn-Id and X-Turn-Role alongside the bearer. Each grant can start one voice request. The API checks it again before releasing the result. Idle expiry is ten minutes and absolute expiry is thirty minutes. In-flight work shares two worker slots across both modes. A full gateway returns 429 speech_busy. The production default for the one-device voice route is disabled.

GET /capabilities advertises messageProtocol 2. A build can expose its verified 40-hex sourceRevision. The room snapshot returns memberGeneration for the caller. Updated clients bind operations to that generation. The historical sign metadata and media paths also accept the revision, and media accepts the catalog version. A stale revision returns 409. An unavailable clip leaves the room text visible. [Runtime contracts](../packages/contracts/src/index.ts)

## Signaling liveness and receive preferences

`inPersonTranscription` and `inPersonSynthesis` in `/capabilities` are specific to the shared-phone screen. Each combines the private worker’s availability with the global and local switches. The session endpoint enforces the same setting when issuing a voice grant and when starting work.

The first authorized WebSocket sync advertises `heartbeatMs: 15000`. Each later heartbeat contains only its type. A client that receives this advertisement reopens a silent socket after 32 seconds and obtains an authorized snapshot before resuming presentation. Legacy servers can omit the field. The client separately bounds the handshake and snapshot, closes capture after local connectivity loss and preserves the unsent text draft for the same membership.

The communication record controls caption display once the user explicitly saves their choices. Before that, an existing profile retains its legacy caption preference. A new guest starts in text mode. The legacy preference returned to old clients mirrors the effective caption selection.
