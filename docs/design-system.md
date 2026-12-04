# Imkon AI interface design

The supplied mark links two people through a sound signal. Keep its original gradient, proportions and clear space. Use the mark with the Imkon AI name in navigation, and the mark alone alongside a named dialog or loading state. Browser and home-screen icons come from the same artwork. [Logo files](../branding/README.md)

## Colour and type

| Role        | Values                                                             | Application                                                                                         |
| ----------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| Brand       | Cyan `#08B9E8`, blue `#2563EB`, indigo `#5146E5`, violet `#8538E8` | Blue actions, indigo emphasis and one small cyan–violet accent on the call preview.                 |
| Reading     | Ink `#101828`, secondary `#475467`, muted `#667085`                | Titles, body and short metadata on white.                                                           |
| Surface     | `#FFFFFF`, `#F8FAFC`, divider `#E7EAF0`                            | A continuous public page, a cooler workspace, white forms. Input boundaries use a stronger neutral. |
| Success     | `#16634C` on `#E8F7EF`                                             | Connection with a visible text label.                                                               |
| Warning     | `#774714` on `#FFF3DD`                                             | Reconnection or pending attention.                                                                  |
| Error       | `#9F2639` on `#FFF0F1`                                             | Errors and destructive actions.                                                                     |
| Information | `#284D99` on `#EDF3FF`                                             | Privacy and operational information.                                                                |

Manrope variable is the interface face for Latin, extended Latin and Cyrillic. The supplied wordmark retains its own lettering. Display type scales from 38 to 68 px, workspace H1 from 32 to 48 px, H2 from 26 to 40 px, H3 from 18 to 23 px and H4 from 16 to 18 px. Body sizes are 16 and 18 px, secondary copy 14 px and captions 12–14 px. Form labels are at least 14 px. Use sentence case. Give titles room to wrap in each language.

## Layout and components

Use a 4 px spacing rhythm and a centred 1248 px content area. Use 16–24 px mobile gutters and up to 64 px desktop gutters. Related controls share a surface. Fine rules separate content lists. Large media can use a 22 px radius, forms and panels 12–16 px, and buttons 9 px. Shadows are reserved for the photograph and dialogs.

Use a single filled blue primary action per task, a bordered secondary control and quiet text links. Use Lucide outlines at a consistent 1.75 stroke, normally 18 or 20 px. A 44 px interactive target can contain a smaller icon. Native inputs, selects, checkboxes, modal dialogs and video controls keep their platform behaviour. Reduced motion removes nonessential transitions. Focus uses a visible outline with clear space.

The permanent caption band has white text on ink. Message authors, timestamps and edit state stay alongside their messages. Long, unbroken text wraps. Video uses its source aspect ratio. The live region announces actual new messages only. Errors use words and a visible marker. Consent and destructive actions remain explicit.

## Responsive presentation and languages

At 959 px and below, reduce the column gap and shorten the display scale. At 759 px and below, collapse navigation, stack the welcome story and put room tools below the transcript. The participant can jump to the chosen communication method. At 390 px and below, tighten action gaps, dialog heading spacing and caption padding. These three media queries live together at the end of the web stylesheet. The offline player switches to one column at the same 759 px boundary. [Web layout rules](../apps/web/src/style.css) · [Offline player](../research/signs/review.html)

Narrow dialogs scroll internally. Preserve reading order, full signing frames, large captions and the brand link. Test 320–1920 px, landscape, 200% zoom, keyboard operation and reduced motion.

Uzbek is the initial interface language. A device-local language choice changes the chrome and metadata. Display names, room titles, draft messages, transcripts and recorded research annotations retain their original content. [Interaction requirements](DESIGN_SYSTEM.md)
