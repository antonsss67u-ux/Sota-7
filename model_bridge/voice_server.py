import io
import os
import tempfile
import wave
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel

app = FastAPI(title="Sota AI 7.0 Local Offline Voice Bridge (STT + TTS)")

# Optional offline STT: faster-whisper (preferred)
WHISPER_MODEL = None
WHISPER_MODEL_NAME = os.getenv("SOTA_WHISPER_MODEL", "small")
WHISPER_DEVICE = os.getenv("SOTA_WHISPER_DEVICE", "cpu")

try:
    from faster_whisper import WhisperModel  # type: ignore

    WHISPER_MODEL = WhisperModel(
        WHISPER_MODEL_NAME,
        device=WHISPER_DEVICE,
        compute_type="int8" if WHISPER_DEVICE == "cpu" else "float16",
    )
except Exception:
    WHISPER_MODEL = None


class TtsRequest(BaseModel):
    text: str
    language: str = "ru"
    voice: str = "ru-default"
    rate: float = 1.0


@app.get("/health")
def health():
    has_pyttsx3 = False
    try:
        import pyttsx3  # type: ignore  # noqa: F401

        has_pyttsx3 = True
    except Exception:
        has_pyttsx3 = False

    return {
        "status": "ready" if (WHISPER_MODEL is not None or has_pyttsx3) else "missing_engines",
        "stt_ready": WHISPER_MODEL is not None,
        "stt_model": WHISPER_MODEL_NAME if WHISPER_MODEL is not None else None,
        "tts_pyttsx3_ready": has_pyttsx3,
    }


@app.post("/v1/audio/transcriptions")
async def transcribe_audio(
    file: UploadFile = File(...),
    language: str = Form("ru"),
):
    if WHISPER_MODEL is None:
        raise HTTPException(
            status_code=503,
            detail=(
                "Офлайн-модель faster-whisper не установлена или не загружена. "
                "Установите: pip install faster-whisper"
            ),
        )

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Получен пустой аудиофайл.")

    suffix = Path(file.filename or "audio.webm").suffix or ".webm"
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        tmp.write(raw_bytes)
        tmp_path = tmp.name

    try:
        lang_code = language.split("-")[0] if language else "ru"
        segments, info = WHISPER_MODEL.transcribe(
            tmp_path,
            language=lang_code,
            vad_filter=True,
        )
        text = " ".join(seg.text.strip() for seg in segments).strip()
        return {
            "text": text,
            "language": getattr(info, "language", lang_code),
        }
    finally:
        try:
            os.remove(tmp_path)
        except OSError:
            pass


@app.post("/v1/audio/speech")
def synthesize_speech(req: TtsRequest):
    clean_text = req.text.strip()
    if not clean_text:
        raise HTTPException(status_code=400, detail="Пустой текст для озвучивания.")

    try:
        import pyttsx3  # type: ignore
    except Exception:
        raise HTTPException(
            status_code=503,
            detail=(
                "Локальный офлайн-синтезатор pyttsx3 не установлен. "
                "Установите pyttsx3 или используйте встроенные системные голоса устройства."
            ),
        )

    engine = pyttsx3.init()
    base_rate = int(engine.getProperty("rate") or 175)
    engine.setProperty("rate", max(90, min(320, int(base_rate * req.rate))))

    voices = engine.getProperty("voices") or []
    for v in voices:
        if req.voice and req.voice != "ru-default" and req.voice.lower() in str(v.name).lower():
            engine.setProperty("voice", v.id)
            break
        if req.language.startswith("ru") and (
            "russian" in str(v.name).lower() or "ru" in str(getattr(v, "languages", "")).lower()
        ):
            engine.setProperty("voice", v.id)

    with tempfile.NamedTemporaryFile(delete=False, suffix=".wav") as tmp:
        out_path = tmp.name

    try:
        engine.save_to_file(clean_text, out_path)
        engine.runAndWait()
        wav_bytes = Path(out_path).read_bytes()
        if len(wav_bytes) <= 44:
            buf = io.BytesIO()
            with wave.open(buf, "wb") as wf:
                wf.setnchannels(1)
                wf.setsampwidth(2)
                wf.setframerate(22050)
                wf.writeframes(b"")
            wav_bytes = buf.getvalue()
        return Response(content=wav_bytes, media_type="audio/wav")
    finally:
        try:
            os.remove(out_path)
        except OSError:
            pass
