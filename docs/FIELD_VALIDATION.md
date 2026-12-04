# Supervised field validation

No participants were enrolled for this audit. The following questions require people, their own communication preferences, and physical devices. A facilitator can run one 35–45 minute session with a second observer. Offer a signer/interpreter, typed instructions, breaks and an accessible stop control. Participants choose the communication mode, can skip any task, and can withdraw. Confirm consent privately in the participant’s preferred language. Obtain separate permission for any recording or transcript retention. Default to observation without recording.

## Recruitment and setup

Invite Deaf signers, hard-of-hearing people who depend on captions, and non-speaking people who use AAC, including people who use overlapping modes. Include keyboard and switch users, screen-reader users, and native Uzbek listeners from more than one self-described speech community. Let participants describe their accent or decline. Record device class, browser, input method and network category. Use pseudonyms and a private test room. Keep contact information and consent records separate from the score sheet. Agree a deletion date before the session.

## Conversation tasks

| Task                                                                                | Observe and record                                                                                                                                                                                                               |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Open a link or QR invitation, give informed consent, keep devices off               | Can the participant state who sees their words, when the room ends, and where to decline speech processing? Record unassisted completion or the exact help needed.                                                               |
| Type a reply, use a personal phrase, edit it, switch focus during a delayed send    | Check keyboard or switch reachability, reading and composing at the participant’s text size, focus placement, and whether the next draft survives.                                                                               |
| Join a signing conversation, rotate the phone, resize text                          | Ask the signer to use the full signing space. Ask the recipient to repeat the meaning. Record cropped hands/face, unreadable motion or captions covering the signing space. The participant decides whether the frame is usable. |
| Listen to a message using VoiceOver on iOS or TalkBack on Android                   | Ask the person to repeat the author and message. Record skipped or duplicated speech, status announcements, focus after dialogs and whether they can silence playback.                                                           |
| Speak, review and correct a caption, then withdraw consent in another tab           | With an observer’s clock, mark end of speech, first private or shared words, edit, send and peer display. Record misattribution, edits and private discards separately. Verify capture stops when withdrawn.                     |
| Switch Wi-Fi to cellular, briefly disable connectivity, resume, then remove a guest | Verify the text sent during the outage appears, the recipient can see the call again, local devices stay off, and a removed guest loses access. Record detection, recovery, data use, and attempts.                              |

Start at two people on different access networks. Repeat at three, four and five on representative low-end Android and iPhone devices. Rotate who is on cellular. Repeat on distinct carriers, with UDP available and blocked, and with a trusted TURN/TLS endpoint on port 443. Run at least 15 minutes per combination on battery. Record directed audio and decoded video continuity, minimum frame rate, separate ICE RTT and message-delivery timings, temperature and battery change. Remove identifying addresses and session descriptions. A sample of successful calls alone cannot define a support maximum. Record connection failures and dropouts in the denominator.

## Speech scoring

Use real speakers, quiet and noisy environments, everyday conversation, overlapping speech, numbers and names. With separate consent, prepare independently transcribed utterances. Keep speaker-disjoint evaluation data and document any training overlap. Calculate corpus WER as total word insertions, deletions and substitutions divided by reference words. Report word counts and contributor counts for each self-described group. Never infer accent from a name or residence.

For correction rate, divide **displayed, nonempty first drafts the speaker changes** by **all displayed, nonempty first drafts**. Count an utterance once. Track empty results, unchanged approvals, discards, repetitions and edits after publication separately. Report p50/p95 from end of speech to the first visible draft, time in human review, and time from approval to the recipient.

For the listening panel, render the eight shared prompts with both voices using the offline panel generator described in [testing](TESTING.md). The facilitator holds the answer key. Randomize the voice and prompt order per listener, counterbalance first voice, use the same playback equipment/volume and let the listener replay or skip. Without showing the text or brand, ask for a verbatim transcription, then a meaning or number, perceived effort and a preference with reason. Score correct words/reference words, exact critical numbers and negations, skips and replay counts for each voice. Do not select a voice until native listeners have evaluated these outcomes.

## Private observation sheet

One row per attempt: random participant and session codes, optional self-described group, task, network/device class, outcome (unassisted/assisted/abandoned), key timestamps, correction/discard/replay flags, optional free-text feedback and permission to retain it. Store sheets outside Git with access limited to the facilitator. End the room, delete temporary profiles, verify the deletion and honor withdrawal requests. Publish aggregate counts and explicitly identify small groups. A field owner should set acceptance criteria with participating communities before recruitment.

## Bitta telefonda nazoratli qabul

Mas’ul har bir juftlikka suhbatni o‘ziga qulay tilda tushuntiradi. Ikkinchi suhbatdosh Imkon AI bilan oldin ishlamagan bo‘lishi mumkin. Yozish, ko‘rsatish, ishora qilish va oddiy ovozda javob berish ochiq. Kishi ovozga ruxsat bermasdan ham ishtirok eta oladi. Ovozga rozilik har bir so‘zlovchi va navbat uchun alohida olinadi. Kuzatuv uchun ism, suhbat matni yoki audio kerak emas.

| Vazifa               | Kuzatuvchi nimani tekshiradi                                                                                                                                                                   |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kassada chipta       | Egasi bir telefon bilan chipta so‘raydi. Sherigi boshqa vaqtni taklif qiladi. Har biri kelishilgan vaqtni o‘z usulida mustaqil qaytaradi.                                                      |
| Narxni tuzatish      | Sun’iy misolda ekranga noto‘g‘ri son chiqariladi. So‘zlovchi uni tuzatadi yoki rad etadi. Qo‘li band odam tasdiqni ishora bilan beradi. Tasdiqlangan oxirgi son qayd etiladi.                  |
| Shovqin va uzilish   | Ovozdan voz kechish, yirik matn, tayyor ibora va variantga ishora bilan davom etish sinaladi. Tarmoq qaytishi mikrofonga yangi ruxsat bermaydi.                                                |
| Yangi mijoz          | Umumiy qurilmada suhbat yakunlanadi. Keyingi odam bo‘sh ekran oladi. Shaxsiy qurilmada fon, qaytish va qulflash alohida sinaladi.                                                              |
| Ikki tarmoqdagi xona | Ikkita jismoniy telefonda 65 daqiqalik qo‘ng‘iroq. Kamera, original audio va subtitr tanlovlari mustaqil tekshiriladi. Wi-Fi va mobil almashgach qayta uzatish uchun ongli harakat kuzatiladi. |

Qayd ustunlari — juftlik kodi, vazifa, til/usul, qurilma va ekran o‘quvchi versiyasi, xona yoki yonma-yon rejim, ma’noni to‘g‘ri qaytargan tomonlar, yordam, takrorlar, vaqt va to‘xtatish sababi. Son/maxrajni qurilma va usul kesimida bering. Test boshlanmagan bandga chiziq belgisi qo‘yiladi. Roziliksiz audio, tasdiqsiz taqdimot yoki qoldiq matn kuzatilsa, shu rejim sinovi to‘xtatiladi. 6–8 juftlik bilan ikki davra rejalashtirilgan. Hali yollangan juftlik yo‘q. [Y01–Y14 mezonlari](IMKON_AI_TEXNIK_TOPSHIRIQ.md#yonma-yon-sinov)
