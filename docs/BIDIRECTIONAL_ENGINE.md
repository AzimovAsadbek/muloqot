# Conversation and translation lifecycle

| Participant action                            | Local state                                                                      | What the other participant receives                                                                         |
| --------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Chooses sign, speech, captions, text or audio | Preferred entry control is saved. Keyboard and camera controls remain available. | No recording and no medical profile.                                                                        |
| Enables camera for a call                     | Existing full-frame WebRTC media with explicit browser permission.               | Consenting peers receive live video. Room camera frames are never submitted to the research model.          |
| Speaks or types                               | Existing ASR consent, transcript, editable message, optional recipient TTS.      | A committed attributable message.                                                                           |
| Opens signed output for a committed message   | Looks up the current full message in an operator-approved library.               | Local video controls or a clear unavailable state. Withdrawal and edits are rechecked on the media request. |
| Runs the isolated sign experiment             | Private source-language partial sequence, then whole-utterance candidate.        | No room publication, synthetic speech or automatic translation.                                             |

For a future target inference session, bind sender, room, language, consent epoch, model and sequence before sending frames. Keep partial, uncertain, candidate, confirmed, cancelled and disconnected states distinct. Discard old-session responses after reconnect. For crossed turns, separate each speaker's draft from the shared transcript and preserve message IDs. A missing model, rights failure or connection loss leaves text and live video usable.

Two verified target directions, calibrated abstention and supervised comprehension are prerequisites for enabling turn-by-turn autonomous translation. The existing socket carries membership, chat synchronization and WebRTC signaling. It accepts no raw sign frames or arbitrary inference messages. [Model protocol](CONTINUOUS_SIGN_MODEL.md) · [Product audit](PRODUCT_AUDIT.md)
