# Imkon AI

**Communication Without Barriers**

Imkon AI is an Uzbek-language communication platform for people who prefer different ways to take part in the same conversation. A guest can sign on camera, type a reply, build a sentence from quick phrases, or use locally hosted Uzbek speech. Each participant chooses their own caption size and spoken output.

[Open the live pilot](https://imkon.terantrade.uz) · [Public deployment test results](docs/HARDENING_AUDIT.md#public-pilot)

## Bitta telefonda suhbat

Bosh sahifada **Yonma-yon suhbat** tugmasini bosing yoki lokal ilovada [/yonma-yon](http://localhost:3000/yonma-yon) manzilini oching. So‘zni yozing yoki iborani tanlang, **Katta qilib ko‘rsatish** tugmasini bosing. Suhbatdosh shu telefonda javob bera oladi. Yozish uchun hisob, internetga ulangan ikkinchi qurilma yoki mikrofon talab qilinmaydi. Yuklangan sahifa aloqa uzilganda ham ishlaydi. **Internetsiz foydalanish** ichida paketni oldindan saqlasangiz, brauzerni yopgandan keyin ham shu manzilni internetsiz qayta ochishingiz mumkin. Server ovozi yoqilgan muhitda so‘zlovchi har navbat uchun alohida rozilik beradi. [Bir telefon va masofaviy xona uchun qabul qo‘llanmasi](docs/audit/FOYDALANUVCHI_QABULI.md)

## Run the complete pilot

Use Docker with Compose v2 and Python 3.9 or newer. Run these commands from the repository root.

```sh
python3 apps/ai/fetch_model.py
docker compose up --build -d --wait
```

Open [the local app](http://localhost:3000), choose **Suhbatni boshlash** and enter a room name and display name. Choose **Taklif qilish** and open the invitation in a different browser profile or a private window to try a second participant. To use a phone on another network, configure the public HTTPS origin and a TURN relay as described in [deployment](docs/DEPLOYMENT.md).

The first command downloads a checksummed 49 MB Uzbek Vosk model. The application can also run without the model. The room then shows speech recognition as unavailable. The reference speech service provides Uzbek text-to-speech with eSpeak NG. Neither operation requires a cloud account or API key.

## Run the web and API locally

Install Node.js 24.12 or newer within the 24.x line.

```sh
npm ci
npm run build
npm start
```

The API serves the built web client on localhost:3000 and creates the database on first start. For hot reload, set APP_ORIGIN=http://localhost:5173 in a local .env, run `npm run dev` and `npm run dev:web` in separate terminals, then open localhost:5173. To test speech with native Node, set SPEECH_URL to a private worker reachable by that process. Configuration defaults and placeholders are in [.env.example](.env.example).

## What works

- Temporary guest profiles, independent reading and speech preferences, a room dashboard, link and offline QR invitations.
- Two to five participants, real-time chat, quick and personal phrases, author editing and deletion, and a reader-controlled caption band.
- Opt-in Uzbek utterance captions, speaker review of every recognized utterance and server-side Uzbek read-aloud with adjustable rate.
- Audio and full-frame video, participant removal, invitation rotation and room closure. Devices start off.
- A four-hour room lifetime, up to 200 messages per room, twelve-hour guest expiry, on-demand profile erasure and private speech processing.

The pilot has no validated automatic Uzbek sign-language translator. Signers can communicate directly by video. Public service operation needs field testing, local legal review and operator deployment. [Known limitations](docs/KNOWN_LIMITATIONS.md)

## Repository map

| Directory          | Purpose                                                                 |
| ------------------ | ----------------------------------------------------------------------- |
| apps/web           | React, Vite and TypeScript guest and conversation interface             |
| apps/api           | Fastify HTTP and WebSocket API, SQLite migrations and integration tests |
| apps/ai            | Python worker, model installer, speech tests and evaluation             |
| packages/contracts | Shared schemas, events and limits                                       |
| infrastructure     | Container build, Nginx and TURN configuration                           |
| tests/browser      | Two-browser, accessibility, WebRTC and speech journeys                  |
| docs               | Product, design, architecture, operations and validation                |

## Post-MVP validation

Five browsers passed the text-room workflow and could exchange relayed media. Five-party media slowed on TCP and constrained uplinks. The production mobile call limit, supervised accessibility outcomes and native listener scores remain open. The technical audit includes measured timings, public-corpus Uzbek accuracy, priority issues and residual risks. [Technical audit](docs/HARDENING_AUDIT.md) · [Security findings](docs/SECURITY_FINDINGS.md) · [Field protocol](docs/FIELD_VALIDATION.md)

## Documentation

The approved Uzbek v2.3 specification defines shared-device and remote communication. The acceptance report records what the release candidate passed and which field trials remain. [Product and engineering specification](docs/IMKON_AI_TEXNIK_TOPSHIRIQ.md) · [Repository audit](docs/audit/REPOSITORY_AUDIT.md) · [Candidate acceptance report](docs/audit/V23_RELEASE.md)

- [Product vision](docs/PRODUCT_VISION.md), [requirements and pilot metrics](docs/PRD.md), [competitor research](docs/RESEARCH.md) and [roadmap](docs/DEVELOPMENT_ROADMAP.md)
- [System architecture](docs/SYSTEM_ARCHITECTURE.md), [database schema](docs/DATABASE_SCHEMA.md), [API contract](docs/API_DOCUMENTATION.md) and [decision log](docs/DECISION_LOG.md)
- [Speech and sign-language research](docs/AI_ARCHITECTURE.md), [accessibility](docs/ACCESSIBILITY.md) and [security and privacy](docs/SECURITY.md)
- [Deployment](docs/DEPLOYMENT.md), [testing](docs/TESTING.md) and [release limitations](docs/KNOWN_LIMITATIONS.md)

## Contributing

Use a feature branch and a focused commit for each verified change. Run `npm run format:check`, `npm run lint`, `npm run build`, `npm test` and the relevant browser and speech checks before proposing a merge. Keep tokens, recordings, model weights and conversation data outside Git. The repository owner has not selected a license for the application source. Dependencies and speech models have their own licenses.

## Continuous sign translation research

The live pilot supports sign-friendly video, Uzbek captions, text and speech. This repository also contains an isolated continuous signing experiment and a room renderer for explicitly approved complete signed sentences. Open-ended translation of the local signed variety is in research. Start with the [product audit](docs/PRODUCT_AUDIT.md), [measured results](docs/MODEL_EVALUATION_REPORT.md) and the [reproducible data pipeline](docs/DATASET_PIPELINE.md).
