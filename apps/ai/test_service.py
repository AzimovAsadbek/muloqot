import io
import unittest
import wave

from fastapi import HTTPException
from service import pcm_from_wav


def make_wav(rate=16000, count=400):
    data = io.BytesIO()
    with wave.open(data, "wb") as stream:
        stream.setparams((1, 2, rate, 0, "NONE", "not compressed"))
        stream.writeframes(bytes(count * 2))
    return data.getvalue()


class AudioValidation(unittest.TestCase):
    def test_pcm(self):
        self.assertEqual(pcm_from_wav(make_wav()), bytes(800))

    def test_reject_invalid_audio(self):
        for payload in [
            b"not audio",
            make_wav(8000),
            make_wav()[:-2],
            make_wav(count=160001),
        ]:
            with self.subTest(size=len(payload)), self.assertRaises(HTTPException):
                pcm_from_wav(payload)
