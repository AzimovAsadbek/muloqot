# Sign, speech and text in one room

The [interface design system](design-system.md) defines the shared colours, typography, controls, language handling and responsive layout used by these flows.

The landing page leads with “Muloqot qilish uchun bir xil tilda gapirish shart emas.” Start creates a room, the how-it-works link jumps to available modes, and an invite can still be used directly. The first guest form and later settings offer a preferred communication mode. It changes the room shortcut and requires no medical information. Media capture remains a separate action.

| Screen / state              | Interaction and accessible output                                                                                                                                                                                |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Join and choose a mode      | Visible labels, native select, keyboard access and a separate storage consent. Returning guests retain their saved preference.                                                                                   |
| Signer in a room            | Shortcut to the camera, hands/face framing at native aspect ratio, explicit media controls. Research status describes automatic sign recognition accurately.                                                     |
| Speech or text participant  | Microphone with separate consent, editable captions, live transcript and optional TTS. Use the existing text field if speech is unavailable.                                                                     |
| Receive a reviewed sentence | Recipient chooses to look up the current message. Named video controls offer pause/replay. Missing match, withdrawn clip and loading failure use visible text. A new or edited message clears the old rendering. |
| Recovery                    | Preserve reading and keyboard order, reconnect receive-only, allow a new attempt and keep the transcript available.                                                                                              |

Keep large controls and readable text. Use visible focus, semantic headings, feedback in words, sufficient contrast and contained video. Avoid automatic motion or audio. Test both orientations, reduced motion, enlarged text, keyboard-only use and screen readers. WCAG 2.2 AA is the design target. [Accessibility](ACCESSIBILITY.md) · [W3C](https://www.w3.org/TR/WCAG22/)
