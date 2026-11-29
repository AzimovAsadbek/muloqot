# Architecture decisions

| Decision | Reason | Revisit when |
| --- | --- | --- |
| Guest identities and independent preferences | A shared family device or invitation should allow a first conversation without email or a password. | A pilot demonstrates demand for cross-device accounts. |
| React, Vite and a versioned Fastify API | The product spends most of its time in interactive rooms. A static client and one origin keep the deployment and authentication small. | Public content needs server rendering. |
| SQLite WAL on a local volume | One server owns temporary rooms. Synchronous, short transactions can enforce capacity and authorization together. | Multiple application replicas or sustained write contention require PostgreSQL and shared fan-out. |
| WebSocket room events and WebRTC mesh | Two to five participants use at most four peer connections each. A TURN relay supports restrictive networks and conceals peer addresses in production. | Test results show unacceptable uplink, battery or group latency. LiveKit is the first SFU candidate. [LiveKit deployment](https://docs.livekit.io/transport/self-hosting/deployment/) |
| Self-hosted Uzbek speech | Vosk can recognize short utterances on CPU. eSpeak NG supplies an explicit Uzbek fallback even on devices without an installed Uzbek voice. Raw audio stays in transient buffers. | Native speakers evaluate accuracy, pronunciation and alternative neural voices. |
| Sign language research | A signer can communicate by camera immediately. Reliable automatic recognition needs signer-independent validation, nonmanual features and recording rights. | A community partner approves a limited vocabulary and a data protocol. |
