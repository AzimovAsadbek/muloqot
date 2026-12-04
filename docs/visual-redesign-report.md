# Imkon AI visual redesign

The local pilot now has a new public home, guest dashboard, conversation workspace and offline research player. They share the supplied Imkon AI mark and one interface family across Uzbek, Russian and English. The production build and all 15 browser regressions passed. The comparison baseline is `9adb0d9`. This review took place on 1 December 2026 on the local branch `codex/imkon-ui-redesign`.

## What changed

| Surface                                | Design and interaction                                                                                                                                                                                                                              |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public home, `/`                       | The primary action creates a conversation. A second link explains the three communication modes. The labelled room illustration shows a greeting and a typed message. The footer links back to the home and privacy information.                    |
| Guest dashboard, `/`                   | Active rooms and the create/join actions appear first. Each room identifies membership and participant count. Guests without a room see instructions for starting or joining one.                                                                   |
| Guest entry, `/join` and create dialog | A native dialog groups the invitation, name, communication preference and retention consent. Inputs have labels and a visible focus ring. An unavailable invitation has a specific error message.                                                   |
| Conversation, `/room/:id`              | The caption band, message history, composer and quick phrases occupy the main column. Member list, camera, reviewed sign output and speech controls sit together. A shortcut goes directly to the preferred communication method on narrow screens. |
| Room and profile dialogs               | Invitations, privacy, settings, caption review, editing, moderation, leaving a room and deletion confirmations share the same dialog structure. On phones the form scrolls while preserving keyboard access.                                        |
| Offline research player                | The two sides of the research task sit side by side on desktop and stack on mobile. The language selector updates the controls while preserving the selected recording, its reference, retrieved candidate, gloss output and typed sentence.        |

The route inventory contains three public URL patterns and a separate generated HTML research tool. The changes are confined to their presentation, shared assets, documentation and tests. [Original route audit and page plan](visual-redesign-plan.md)

## Brand, typography and accessibility

The mark in navigation, dialogs, loading states and the offline player uses the existing logo artwork. The browser tab and installable icons use the approved variants. Manrope supplies locally hosted Latin and Cyrillic glyphs, including extended subsets. The wordmark retains its own lettering. The token stylesheet defines colours, type scale, spacing, radii, shadows, focus, motion and layout widths. Lucide supplies the interface icons. [Design system](design-system.md) · [Design tokens](../apps/web/src/tokens.css) · [Brand files](../branding/README.md)

- The mobile menu supports Tab, Enter and Escape. Closing a dialog returns focus to its trigger. In Safari at 200% page zoom the menu collapsed and the create dialog opened with focus on the room name. The content and consent controls remained accessible.
- A native Safari accessibility-tree check caught a lost space where the landing headline changed colour. The heading now exposes its full translated sentence as one accessible name. The Uzbek and Russian names have a regression test.
- The transcript announces new messages without repeating the full history. Captions use white on ink. Media controls combine text, pressed state and distinct on/off icons. Actual video frames retain their source aspect ratio in portrait and landscape.
- Measured contrast on white was 17.75:1 for body ink, 7.69:1 for secondary text, 4.97:1 for muted text and 3.19:1 for input borders. White on the primary button was 6.63:1. The four semantic text/background pairs were 6.49:1 or higher.
- The initial implementation contained Uzbek component strings and an English footer. The new shared catalogue supplies all three interface languages. Room titles, names, messages, drafts and research material retain their original text. Language selection stays on the device. [Catalogue](../apps/web/src/messages.json) · [Language and keyboard regressions](../tests/browser/design.spec.ts)

## Screenshot comparison

The web screenshots use a disposable local database and illustrative names. The before and after views use the same browser, viewport and task. The research comparison uses a small QA fixture to keep licensed footage private. The functional playback checks below used the actual local media.

| View                 | Before                                       | After                                       |
| -------------------- | -------------------------------------------- | ------------------------------------------- |
| Desktop home         | [Original](visual-qa/before/home.jpg)        | [Redesign](visual-qa/after/home.jpg)        |
| Mobile home          | [Original](visual-qa/before/mobile-home.jpg) | [Redesign](visual-qa/after/mobile-home.jpg) |
| Create a room        | [Original](visual-qa/before/create.jpg)      | [Redesign](visual-qa/after/create.jpg)      |
| Join on mobile       | [Original](visual-qa/before/join.jpg)        | [Redesign](visual-qa/after/join.jpg)        |
| Member dashboard     | [Original](visual-qa/before/dashboard.jpg)   | [Redesign](visual-qa/after/dashboard.jpg)   |
| Desktop conversation | [Original](visual-qa/before/room.jpg)        | [Redesign](visual-qa/after/room.jpg)        |
| Mobile conversation  | [Original](visual-qa/before/mobile-room.jpg) | [Redesign](visual-qa/after/mobile-room.jpg) |
| Mobile settings      | [Original](visual-qa/before/settings.jpg)    | [Redesign](visual-qa/after/settings.jpg)    |
| Offline review       | [Original](visual-qa/before/research.jpg)    | [Redesign](visual-qa/after/research.jpg)    |

Additional captures show the Russian and English home pages, a call with a received synthetic camera track, and the privacy, invitation and room-closing dialogs. The invitation image masks the generated code and QR. [Русский](visual-qa/after/home-ru.jpg) · [English](visual-qa/after/home-en.jpg) · [Video call](visual-qa/after/video-call.jpg) · [Privacy](visual-qa/after/privacy.jpg) · [Invitation](visual-qa/after/invite.jpg) · [Close a room](visual-qa/after/close-room.jpg)

Recovery screenshots cover a missing invitation, an unavailable room, an invalid invitation and a guest with no active rooms. For the loading screen the test briefly held the session response and then released the actual request. [Loading](visual-qa/after/loading.jpg) · [Guest entry](visual-qa/after/room-gate.jpg) · [Unavailable room](visual-qa/after/unavailable-room.jpg) · [Invitation error](visual-qa/after/invite-error.jpg) · [Empty dashboard](visual-qa/after/empty-dashboard.jpg)

## Verification

| Check                     | Result                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Automated layout          | Installed Chrome 158.0.8127.89, Firefox 159.0 and Playwright WebKit 27.2 each exercised 11 states in Uzbek, Russian and English at 320, 360, 375, 390, 414, 768, 1024, 1280, 1440 and 1920 CSS px. All 990 combinations passed the checks for document/dialog horizontal overflow, off-screen controls and header overlap.                                                         |
| Zoom and accessibility    | Each engine kept the active room within the viewport at 200% text size. Native macOS Safari 27.2 was also checked at 100% and 200% page zoom. axe reported zero violations in the tested home, forms, room and settings scenarios. Keyboard checks covered entry, disclosure navigation, modal focus and return, and caption correction.                                           |
| TypeScript and build      | `npm run build` completed, including TypeScript checking and the Vite production bundle. `npm run lint` and `npm run format:check` passed.                                                                                                                                                                                                                                         |
| API and relay regressions | `npm test` passed all 13 tests. These cover access, retention, consent, message operations, reviewed clips and TURN allocation budgeting.                                                                                                                                                                                                                                          |
| Browser regressions       | All 15 Playwright tests passed with a local speech worker. They covered two-client WebRTC, full five-member text exchange, reconnect, consent withdrawal, portrait framing, edited captions, reviewed sign playback, interface languages and keyboard navigation. The speech integration used synthetic audio. [Browser tests](../tests/browser)                                   |
| Research player           | All 11 Python tests passed. The generator reproduced all 12 original records. The real private player opened local 640 × 480 video, advanced playback and made zero HTTP requests in each of the three engines. Exact sentence lookup and its unavailable state worked. Ruff lint and format checks passed. [Existing offline playback check](../tests/validation/sign-review.mjs) |

## Remaining validation

The measured layouts had no outstanding overflow findings. Physical iOS and Android devices, VoiceOver speech output and supervised sessions with Deaf, hard-of-hearing or non-speaking participants remain to be evaluated. Native speaker review of the new interface translations is pending. These checks cover interface behaviour and local integration. Speech accuracy, automatic sign translation quality and cross-network call capacity require separate evidence.

The local preview at `http://localhost:3000/` advertises video calls. Its default speech and reviewed-sign providers are disabled. The integration tests used separately configured local services and fixtures. The design phase ran locally and has not been deployed to production.

## Illustration

The static home image was generated with ImageGen for this design. It depicts a greeting, carries a visible example label and has translated alternative text. The two self-hosted WebP files are 560 × 420 and 1120 × 840. [Small image](../apps/web/public/media/conversation-560.webp) · [Large image](../apps/web/public/media/conversation-1120.webp)

<details>
<summary>Image generation prompt</summary>

Photorealistic-natural. A single editorial photograph for a video-conversation product in Uzbekistan. Horizontal 4:3 framing, medium waist-up seated portrait, eye-level webcam viewpoint. An expressive young adult Central Asian woman with dark brown hair pulled back loosely, plum or aubergine overshirt over a simple ivory T-shirt. She looks warmly at the camera, in the middle of an informal conversation with one open palm raised near shoulder level in a natural greeting; her other hand rests lower, both complete hands and her face clearly inside the central 80 percent of the frame with headroom. Anatomically credible, ordinary welcoming gesture, not demonstrating a dictionary sign. Soft directional daylight from the left, warm honey and terracotta highlights, a quiet modern lived-in apartment with an off-white textured wall, wooden bookcase, plant and sunlit window shade in gentle background focus. Thoughtful contemporary editorial art direction, natural skin detail, authentic and unobtrusive, crisp face and hands. No text, logos, graphics, inset videos, microphone, UI, frames or wash of brand colors. Entire image photographic, no split layout.

</details>
