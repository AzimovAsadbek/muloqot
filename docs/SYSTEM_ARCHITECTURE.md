# System architecture

The communication engine is the path from a participant’s input to a shared, attributed message, then to each recipient’s selected presentation. Typing and AAC produce text directly. Microphone clips can produce captions following speaker review. A recipient reads the log, enlarges the current caption or requests synthesized playback. Participants who sign can use their camera alongside these channels.

```mermaid
flowchart LR
    A[Guest browser] -->|HTTPS / WSS| N[Nginx]
    B[Guest browser] -->|HTTPS / WSS| N
    N --> API[Fastify room API]
    API --> DB[(SQLite WAL)]
    API -->|Private HTTP| S[Vosk and eSpeak NG]
    A <-->|WebRTC via TURN in production| B
```

| Boundary           | Responsibilities                                                                                                                                                 |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| apps/web           | Uzbek guest onboarding, dashboard, invitations, room UI, accessibility preferences, local microphone segmentation and WebRTC tracks. React renders text as text. |
| packages/contracts | Shared strict Zod input schemas, message types, event shapes and pilot limits.                                                                                   |
| apps/api           | Guest cookies, membership, host permissions, rotation, idempotent message creation, transactions, WebSocket fan-out, TURN credentials and speech consent.        |
| apps/ai            | Bounded private CPU inference. One loaded recognition model and a fresh recognizer for each clip.                                                                |
| infrastructure     | Linux images, loopback development gateway, production TLS overlay, relay example and persistent SQLite volume.                                                  |

## Delivery and reconnection

Each room has an authenticated WebSocket. After a committed change, the API sends a small sync event. The browser fetches an authorized snapshot of the current members and latest 200 messages. On reconnect it reads a fresh snapshot. The client discards older overlapping responses. A client-generated message ID makes a retry idempotent within the retained history. Removing a guest invalidates membership, closes their sockets and rotates the invitation in one application turn. Audio and video signaling stays in memory.

A guest enters media explicitly and can enable either device separately. The joining peer offers one audio and one video transceiver to each existing peer. Answers and ICE candidates go only to active peers in that room. Track replacement handles later camera and microphone changes. Browser teardown stops the capture tracks. The production policy requires a configured relay and supplies short-lived HMAC TURN credentials. The relay transports encrypted WebRTC media.

## Operating envelope

Run one API process on local disk. WAL allows concurrent short reads, and immediate transactions serialize capacity checks and membership writes. Horizontal scaling requires a shared database and fan-out plus multi-instance admission and revocation. An SFU such as LiveKit reduces per-sender upload for larger groups. Load-test p95 response time, database write contention, TURN traffic and phone battery before raising the five-seat limit. [LiveKit deployment](https://docs.livekit.io/transport/self-hosting/deployment/)

The first authorized room snapshot after sync restores an opted-in media call receive-only. The API can advertise multiple authenticated TURN transports. The measured mesh envelope and the decisions on media recovery and local speech are in the [technical audit](HARDENING_AUDIT.md) and [decision log](DECISION_LOG.md).

## Sign research boundary

A separately installed Python CPU environment reads rights-cleared private files. It produces versioned manifests, time-aligned RGB/landmarks and local sequence evaluations. The room process does no GPU work. Its optional read-only sentence catalog maps exact current messages to approved videos. Sign frames, face tracks and research checkpoints never pass through room signaling. Moving media/model artifacts to a private object store or adding PostgreSQL, Redis and a dedicated GPU worker requires measured demand. [Bidirectional flow](BIDIRECTIONAL_ENGINE.md) · [Architecture decisions](DECISION_LOG.md)

The local encounter is available at /yonma-yon and has no room or remote membership dependency. The text path runs in tab memory. Optional voice shares the private inference budget through separate one-turn authorizations. Protocol 2 room delivery binds private review to an exact revision, then resolves recipient audio and approved sign media against the current public version. [HTTP contract](API_DOCUMENTATION.md) · [Verification](audit/V23_RELEASE.md)
