# Security and privacy

The operator is trusted with message text and explicitly submitted speech. HTTPS/WSS protect browser traffic. WebRTC encrypts media, with relay-only connections required by production configuration. Guest cookies contain 256 random bits and are HttpOnly, SameSite=Strict and Secure with the __Host- prefix in production. The server hashes guest tokens and 192-bit invitation codes. Guests use pseudonyms and invitations act as bearer secrets until redemption, rotation or room expiry.

The API checks exact origin for state changes and WebSocket upgrades. Each room operation verifies active membership. Host operations and message mutations check their specific owner. Schema validation, parameterized SQL, bounded request bodies, rate limits, frame limits, security headers and static local fonts reduce exposed surfaces. Nginx overwrites forwarded addresses. Set TRUST_PROXY only behind a private trusted proxy. Deploy one application process per SQLite volume.

Microphone and camera start off. No recording service is installed. Room ASR and TTS require separate versioned grants. The server rechecks scope, membership and consent after inference. Shared-phone voice uses per-turn, per-speaker bearer grants held only in memory. The shared-phone writing surface sends no conversation content. The guest can withdraw consent or erase their profile and authored messages. Logical deletion cascades to dependent data. A participant who already received information controls their own device. Review the retention and backup boundary in [the schema](DATABASE_SCHEMA.md).

Structured request logs contain method, route pattern, status and duration. Protect stdout, relay logs and infrastructure diagnostics with short retention and restricted operator access. Gateway access logging is disabled. Avoid request-body tracing, database exports, media recording, external analytics and transcript exports on pilot infrastructure. Keep secrets in a secret manager or a private runtime environment. Do not paste personal data or reproducible credentials into public issues.

## Uzbekistan deployment review

The consolidated personal-data law covers consent, confidentiality, deletion, data-subject rights and cross-border processing. Article 27¹ names categories that must be stored in Uzbekistan, including biometric and genetic data and certain telecommunications-user data. The March 2026 amendment also changed conditions for other foreign processing and database registration. Classification of speech or video in this particular service, operator status, Article 15 transfers, Article 20 registration and applicable conditions require an Uzbek lawyer’s review of the actual deployment. [Consolidated law](https://lex.uz/docs/4831939) · [March 2026 amendment](https://lex.uz/ru/docs/8104580)

Before a public pilot, identify the controller and processors, hosting and relay locations, lawful basis, accessible consent and deletion procedures, age policy, operator contact and incident response. Native signers' research recordings need a separate agreement, restricted storage and deletion process. The reference deployment uses no commercial speech provider or sign recording. For medical or legal conversations, establish an accessible human-interpreter pathway with the relevant organization.

The post-MVP review includes expiry, cross-tab consent, in-flight speech, cookie and relay evidence, along with image findings and residual risk. [Security findings](SECURITY_FINDINGS.md)

## Sign media

Do not treat permission for a call as permission to train a model on its video. There is no room-to-dataset code path. All research data and biometric-like representations stay in a restricted directory. The versioned export rejects missing grants, withdrawals and split collisions. Keep rights evidence and identities separately. The optional catalog is operator-controlled and read-only. The server checks a current room message, active member, author expiry, approved entry and digest before returning private bytes. Withdrawal removes future access. [Rights decisions](DATASET_LICENSE_AUDIT.md)
