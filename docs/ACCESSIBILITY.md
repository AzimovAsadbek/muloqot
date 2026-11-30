# Designing a conversation

The interface targets WCAG 2.2 AA. Use a light paper background, deep ink text, green actions and a single warm accent. A pair of offset speech bubbles identifies the product. Headings use Bricolage Grotesque and controls use a readable sans serif. Keep the invitation, room controls and message composer reachable at narrow widths. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

The start screen offers create and join. The entry form asks for a display name and explains room retention. The room puts the conversation first and groups invitations, people, optional media and private reading preferences around it. Spoken output and device access each need a deliberate action. A guest can correct the draft of an uncertain caption. Use plain Uzbek labels, explicit connection text, native forms, visible focus, a skip link, a single message announcement region and buttons with accessible names. Show the entire video frame so hands and facial expressions remain visible.

The acceptance pass covers keyboard entry, room creation and joining, message delivery and editing, narrow reflow, increased text size, color contrast and announced status changes. Native-speaker usability, VoiceOver and TalkBack sessions belong to the pilot evaluation.

## Checks on the implemented interface

At a 320 CSS-pixel viewport, Playwright checks the landing page, room entry dialog and conversation room with axe’s WCAG A/AA tags. Keyboard testing found that the room form initially focused the close button. It now focuses the first input and returns focus to its opener on Escape. A narrow-screen check also found that the signed-in header overflowed. The compact profile control now keeps its accessible name while fitting the viewport.

The tests verify that one guest can enlarge text independently. The message log exposes an ordered list for navigation. A polite live region announces each new batch of authors and message bodies after the list updates. The caption band repeats the latest message visually. An Orca desktop run reached room creation, consent, the room heading and the composer by keyboard. It exposed an author-only announcement. After the fix, Orca spoke a second guest’s full name and message while the recipient kept typing focus. Full WCAG conformance, physical VoiceOver and TalkBack use, and participatory tests remain open. [Audit](HARDENING_AUDIT.md) · [Field protocol](FIELD_VALIDATION.md)

## Signed conversation

Suhbatni boshlash creates a room. Qanday ishlaydi? leads to the available communication modes. A native select lets a guest choose their preferred mode during onboarding and later in settings. This choice grants no microphone or camera permission. Signed videos have native controls and remain in their original aspect ratio. An unavailable translation leaves readable text and full-frame calls in place. The keyboard/browser suite covers this path. Native signer comprehension and mobile assistive-technology testing remain outstanding. [Design system](DESIGN_SYSTEM.md)
