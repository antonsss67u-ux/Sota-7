"""
Отдельный локальный сервер быстрой генерации изображений для Sota AI 7.0.
Работает локально и бесплатно на открытых моделях (SD-Turbo / SDXL-Turbo / Flux.1-Schnell)
через библиотеку diffusers без использования платных облачных API.

Запуск:
  uvicorn image_server:app --host 127.0.0.1 --port 8015
"""

import base64
import io
from typing import Optional
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
import torch

app = FastAPI(title="Sota AI 7.0 Local Image Model Server")


class ImageGenerateRequest(BaseModel):
    model: str = "stabilityai/sd-turbo"
    prompt: str
    negative_prompt: Optional[str] = ""
    width: int = 512
    height: int = 512
    steps: int = 4
    cfg_scale: float = 1.5
    seed: int = 42
    quality: str = "fast"
    style_preset: str = "photoreal"
    reference_image_data_url: Optional[str] = None
    watermark_enabled: bool = True


# Пример подключения быстрой локальной диффузионной модели (SD-Turbo генерирует за 1-4 шага):
# from diffusers import AutoPipelineForText2Image
# device = "cuda" if torch.cuda.is_available() else "cpu"
# dtype = torch.float16 if device == "cuda" else torch.float32
# PIPE = AutoPipelineForText2Image.from_pretrained("stabilityai/sd-turbo", torch_dtype=dtype).to(device)
PIPE = None


@app.get("/health")
def health():
    return {
        "status": "ready" if PIPE is not None else "image_model_not_loaded",
        "cuda_available": torch.cuda.is_available(),
        "recommended_fast_model": "stabilityai/sd-turbo",
    }


@app.post("/v1/image/generate")
def generate_image(req: ImageGenerateRequest):
    if PIPE is None:
        raise HTTPException(
            status_code=503,
            detail="Локальная модель изображений в image_server.py не загружена (PIPE is None). Раскомментируйте загрузку SD-Turbo / SDXL-Turbo и установите веса.",
        )

    try:
        device = "cuda" if torch.cuda.is_available() else "cpu"
        generator = torch.Generator(device=device).manual_seed(req.seed)
        steps = max(1, min(50, req.steps))
        width = max(256, min(1536, (req.width // 8) * 8))
        height = max(256, min(1536, (req.height // 8) * 8))

        result = PIPE(
            prompt=req.prompt,
            negative_prompt=req.negative_prompt or None,
            width=width,
            height=height,
            num_inference_steps=steps,
            guidance_scale=req.cfg_scale,
            generator=generator,
        )
        image = result.images[0]

        buf = io.BytesIO()
        image.save(buf, format="PNG")
        encoded = base64.b64encode(buf.getvalue()).decode("ascii")
        return {
            "image_url": f"data:image/png;base64,{encoded}",
            "model": req.model,
            "width": width,
            "height": height,
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Ошибка генерации: {exc}") from exc
