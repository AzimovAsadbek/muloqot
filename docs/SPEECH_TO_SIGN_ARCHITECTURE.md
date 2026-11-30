# Uzbek speech to signed output

The current room can transcribe Uzbek through its existing consented speech service. A participant can review and correct a caption, or type instead. A recipient explicitly opens a signed rendering of the latest committed message. The server checks room membership, reads its current text and looks for a fluent reviewer's approved complete utterance.

The catalog binds a meaning to one continuous recording in the selected signed variety. Human review supplies syntax, spatial reference, nonmanual markers and equivalent phrasing. NFC, apostrophe variants, case and whitespace are normalized. Question marks, numbers, word order and negation stay significant. Ambiguous aliases make the entire catalog unavailable. A novel turn, a withdrawn asset or missing evidence leaves the text available. Browser-native video controls support pause and replay. There are no public target clips in the repository.

For open vocabulary, obtain reviewed speech/sign pairs including discourse context. Model semantic roles, polarity, question scope, location and time, then generate a sign-language sequence with joint hand/body/face timing. Evaluate the full result with native signers before enabling it. Lemmatization cannot supply these distinctions. [Rendering study](SIGN_GENERATION_RESEARCH.md) · [Catalog interface](API_DOCUMENTATION.md#reviewed-sentence-video)
