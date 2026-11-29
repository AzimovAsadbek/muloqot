"""Private CPU inference worker. Discard input and output buffers after each request."""

import asyncio
import io
import json
import os
import shutil
import subprocess
import wave
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from vosk import KaldiRecognizer, Model, SetLogLevel

MAX_AUDIO = 330_000
MODEL_PATH = Path(os.getenv("VOSK_MODEL", "/models/vosk-model-small-uz-0.22"))


@asynccontextmanager
async def lifespan(app: FastAPI):
    SetLogLevel(-1)
    app.state.model = Model(str(MODEL_PATH)) if MODEL_PATH.is_dir() else None
    binary = shutil.which("espeak-ng")
    voices = (
        (
            await asyncio.to_thread(
                subprocess.run,
                [binary, "--voices"],
                capture_output=True,
                timeout=4,
                check=False,
            )
        ).stdout
        if binary
        else b""
    )
    app.state.tts = (
        binary
        if any(row.split()[1:2] == [b"uz"] for row in voices.splitlines())
        else None
    )
    app.state.slots = asyncio.Semaphore(2)
    yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None)


@app.get("/health")
def health():
    return {
        "transcription": app.state.model is not None,
        "synthesis": bool(app.state.tts),
    }


def pcm_from_wav(data: bytes) -> bytes:
    try:
        with wave.open(io.BytesIO(data), "rb") as source:
            n = source.getnframes()
            if (
                source.getnchannels(),
                source.getsampwidth(),
                source.getframerate(),
            ) != (1, 2, 16_000):
                raise ValueError
            if source.getcomptype() != "NONE" or not 1 <= n <= 160_000:
                raise ValueError
            pcm = source.readframes(n)
            if len(pcm) != n * 2:
                raise ValueError
            return pcm
    except (wave.Error, EOFError, ValueError) as exc:
        raise HTTPException(400, "invalid_audio") from exc


def recognize(model, pcm: bytes):
    recognizer = KaldiRecognizer(model, 16_000)
    recognizer.SetWords(True)
    segments = []
    for start in range(0, len(pcm), 8000):
        if recognizer.AcceptWaveform(pcm[start : start + 8000]):
            segments.append(json.loads(recognizer.Result()))
    segments.append(json.loads(recognizer.FinalResult()))
    scores = [
        w["conf"] for seg in segments for w in seg.get("result", []) if "conf" in w
    ]
    # A single uncertain word should prompt speaker review.
    return {
        "text": " ".join(s["text"] for s in segments if s.get("text")),
        "confidence": min(scores) if scores else None,
    }


async def run_inference(worker, *args):
    if app.state.slots.locked():
        raise HTTPException(503, "busy")
    async with app.state.slots:
        return await asyncio.to_thread(worker, *args)


@app.post("/transcribe")
async def transcribe(request: Request):
    if app.state.model is None:
        raise HTTPException(503, "model_unavailable")
    chunks = bytearray()
    async for chunk in request.stream():
        if len(chunks) + len(chunk) > MAX_AUDIO:
            raise HTTPException(413, "audio_too_large")
        chunks.extend(chunk)
    return await run_inference(recognize, app.state.model, pcm_from_wav(bytes(chunks)))


class Playback(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: str = Field(min_length=1, max_length=1000)
    rate: float = Field(ge=0.7, le=1.4)


def synthesize_wav(binary: str, text: str, rate: float) -> bytes:
    process = subprocess.run(
        [binary, "--stdout", "--stdin", "-v", "uz", "-s", str(round(155 * rate))],
        input=text.encode("utf-8"),
        capture_output=True,
        timeout=8,
        check=True,
    )
    # eSpeak streams WAV with an unknown length. Write an exact header for mobile players.
    with wave.open(io.BytesIO(process.stdout), "rb") as src:
        samples = src.readframes(src.getnframes())
        output = io.BytesIO()
        with wave.open(output, "wb") as out:
            out.setparams(src.getparams())
            out.writeframes(samples)
        return output.getvalue()


@app.post("/synthesize")
async def synthesize(data: Playback):
    if not app.state.tts:
        raise HTTPException(503, "voice_unavailable")
    try:
        audio = await run_inference(synthesize_wav, app.state.tts, data.text, data.rate)
    except (subprocess.SubprocessError, wave.Error) as exc:
        raise HTTPException(503, "voice_unavailable") from exc
    return Response(
        audio, media_type="audio/wav", headers={"Cache-Control": "no-store"}
    )
