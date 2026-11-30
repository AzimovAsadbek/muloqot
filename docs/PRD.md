# Product requirements

A shared room lets participants carry out one conversation through different inputs and outputs. The target task is a guest accepting an invitation, understanding the other person and answering in a preferred format. Initial deployment is a small, operator-hosted Uzbek-language pilot.

## Working personas and needs

These are hypotheses for recruitment. No user interviews have been conducted for this release.

| Situation                                          | Need                                                          | Task to observe                                      |
| -------------------------------------------------- | ------------------------------------------------------------- | ---------------------------------------------------- |
| A student following a peer discussion through text | Read attributable captions and request a repetition           | Join from a phone, enlarge text, send a quick phrase |
| A relative who uses AAC                            | Compose and correct a phrase at their own pace                | Combine two phrases, preview speech, send            |
| A Deaf signer and a signing friend                 | See hands, face and upper body, with control over camera      | Join the call, frame the signer, switch back to chat |
| A host facilitating a small group                  | Invite, know who has access, replace a compromised invitation | Share a QR code, remove a guest, end the session     |

## Priorities and boundaries

| Priority | Deliverable                                                                                             | Acceptance                                                                                                                  |
| -------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Must     | Guest identity, consent, rooms, link invitations, text and AAC                                          | Two independent guests exchange, edit and delete messages. Outsiders cannot access a room.                                  |
| Must     | Personal presentation and privacy                                                                       | Font size, caption display and read-aloud are independent. Capture begins on user action.                                   |
| Must     | Uzbek speech input and output with fallbacks                                                            | Self-hosted audio yields real scored words and a playable WAV. Uncertain speech goes to its speaker for review.             |
| Should   | Small group audio/video, QR, host controls, responsive layout                                           | Media publishes with permission. Full frames remain visible. A removed participant loses room access.                       |
| Could    | More natural or multiple Uzbek voices, offline local inference, permanent accounts, Russian and English | Pilot performance and device testing determine investment.                                                                  |
| Future   | Validated continuous signing, interpreter dispatch and organization administration                      | Community agreement, appropriate data rights, signer-independent evaluation and organization access design precede release. |

## Differentiation and research

Per-person output choice, temporary guest rooms, editable Uzbek captions, self-hosted speech and AAC in one exchange are the proposed differentiator. Captions, video and speech synthesis each have established alternatives. The combination’s value is a testable product hypothesis. See [the competitor review](RESEARCH.md).

Ask participants how they communicate today, when an exchange broke down, which channels they choose for receiving versus replying, when a mistaken caption matters, who may retain a transcript and what makes them comfortable with cameras. Offer a sign-language interpreter and a preferred interview format. Observe the same consented task on a participant's usual device.

| Interview date / anonymous code | Consent scope | Context and task | Observed obstacle or verbatim quote with permission | Interpretation | Follow-up |
| ------------------------------- | ------------- | ---------------- | --------------------------------------------------- | -------------- | --------- |
|                                 |               |                  |                                                     |                |           |

## Business hypotheses

A free core for families could be cross-subsidized by organization hosting, support, integrations or branch administration. Test B2C demand for optional convenience, B2B and enterprise procurement for staff workflows, B2G procurement and data residency, and grants or Deaf-led partnerships for research. Interview buyers separately from participants. Model hosting, relay traffic, CPU minutes, interpreter time, support and accessibility research per completed conversation. Willingness to pay, prices and margins are unmeasured.

## Success measures

Proposed pilot targets include at least 90% successful invitation joins, 80% of mixed-mode pairs completing a defined task unaided, and p95 time under two seconds from the end of a spoken utterance to visible text. These are targets. Record denominators, device and network conditions. Also measure setup completion, voluntary early exit, correction rate, WER, TTS time to first sound and a short user-reported ease score. Use separately consented, aggregate pilot observations. The product ships without tracking scripts.

## Continuous signing milestone

The intended two-person task alternates signed input with Uzbek speech, including correction, replay and abstention. The current room supports visual signing over WebRTC and, if an operator loads approved full sentences, recipient-initiated signed playback. The research worker is isolated. Native target validation gates any claim of a complete translator. [Product audit](PRODUCT_AUDIT.md) · [Product flow](DESIGN_SYSTEM.md) · [Release gates](MODEL_EVALUATION.md)
