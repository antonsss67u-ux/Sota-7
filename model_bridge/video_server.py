"""
Отдельный локальный сервер генерации ИИ-видео для Sota AI 7.0.
Поддерживает подключение локальных диффузионных видеомоделей (CogVideoX / LTX-Video / Wan2.1)
через библиотеку diffusers без использования платных облачных API.
Включает нанесение фирменной водяной метки Sota AI 7.0 (оригинальная капсула + подпись),
плавно перемещающейся из угла в угол на протяжении всего ролика.
Запуск: uvicorn video_server:app --host 127.0.0.1 --port 8010
"""

import base64
import math
from pathlib import Path
from typing import List, Optional
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
import torch

app = FastAPI(title="Sota AI 7.0 Local Video Model Server")


class VideoGenerateRequest(BaseModel):
    model: str = "sota-video-local"
    prompt: str
    negative_prompt: Optional[str] = ""
    duration_sec: int = 5
    fps: int = 24
    aspect_ratio: str = "16:9"
    quality: str = "hd-720p"
    format: str = "mp4"
    camera_motion: str = "static"
    motion_intensity: int = 5
    seed: int = 42
    reference_frame_data_url: Optional[str] = None
    watermark_enabled: bool = True


def _smooth_corner_position(progress01: float) -> tuple[float, float]:
    """Плавная траектория перемещения метки Sota AI 7.0 из угла в угол."""
    waypoints = [(0.0, 0.0), (1.0, 1.0), (1.0, 0.0), (0.0, 1.0)]
    seg_count = len(waypoints)
    scaled = (progress01 % 1.0) * seg_count
    idx = int(math.floor(scaled)) % seg_count
    next_idx = (idx + 1) % seg_count
    t = scaled - math.floor(scaled)
    ease = 0.5 - 0.5 * math.cos(math.pi * t)
    x0, y0 = waypoints[idx]
    x1, y1 = waypoints[next_idx]
    arc = math.sin(math.pi * t) * 0.045
    dx, dy = x1 - x0, y1 - y0
    rx = max(0.0, min(1.0, x0 + dx * ease - dy * arc))
    ry = max(0.0, min(1.0, y0 + dy * ease + dx * arc))
    return rx, ry


def apply_sota_capsule_watermark(frames: List) -> List:
    """
    Наносит фирменную водяную метку Sota AI 7.0 (фиолетово-синяя капсула + текст)
    на последовательность PIL-кадров, плавно перемещая её из угла в угол.
    """
    try:
        from PIL import Image, ImageDraw, ImageFont
    except ImportError:
        return frames

    if not frames:
        return frames

    out = []
    total = max(1, len(frames))
    for i, frame in enumerate(frames):
        img = frame.convert("RGBA")
        w, h = img.size
        min_side = min(w, h)
        cap_size = max(18, min(42, int(min_side * 0.048)))
        pad_x = int(cap_size * 0.42)
        pad_y = int(cap_size * 0.28)
        gap = int(cap_size * 0.34)
        font = ImageFont.load_default()
        label = "Sota AI 7.0"
        text_w = int(cap_size * 3.4)
        badge_w = pad_x * 2 + cap_size + gap + text_w
        badge_h = pad_y * 2 + cap_size
        margin = max(10, int(min_side * 0.025))

        nx, ny = _smooth_corner_position(i / total)
        bx = margin + int(max(0, w - margin * 2 - badge_w) * nx)
        by = margin + int(max(0, h - margin * 2 - badge_h) * ny)

        overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
        draw = ImageDraw.Draw(overlay)
        draw.rounded_rectangle(
            [bx, by, bx + badge_w, by + badge_h],
            radius=max(6, int(badge_h * 0.3)),
            fill=(13, 11, 32, 195),
            outline=(124, 58, 237, 175),
            width=1,
        )
        cx, cy = bx + pad_x, by + pad_y
        draw.rounded_rectangle(
            [cx, cy, cx + cap_size, cy + cap_size],
            radius=max(4, int(cap_size * 0.3)),
            fill=(37, 99, 235, 240),
            outline=(167, 139, 250, 220),
            width=1,
        )
        draw.pieslice(
            [cx + 1, cy + 1, cx + cap_size - 1, cy + cap_size - 1],
            start=260,
            end=45,
            fill=(124, 58, 237, 235),
        )
        draw.text(
            (cx + cap_size + gap, by + badge_h // 2 - 5),
            label,
            fill=(236, 235, 255, 245),
            font=font,
        )
        out.append(Image.alpha_composite(img, overlay).convert("RGB"))
    return out


# Пример подключения локальной модели (раскомментируйте после скачивания весов):
# from diffusers import CogVideoXPipeline
# from diffusers.utils import export_to_video
# PIPE = CogVideoXPipeline.from_pretrained("THUDM/CogVideoX-2b", torch_dtype=torch.float16).to("cuda")
PIPE = None
OUTPUT_DIR = Path("outputs/videos")
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)


@app.get("/health")
def health():
    return {
        "status": "ready" if PIPE is not None else "video_model_not_loaded",
        "cuda_available": torch.cuda.is_available(),
    }


@app.post("/v1/video/generate")
def generate_video(req: VideoGenerateRequest):
    if PIPE is None:
        raise HTTPException(
            status_code=503,
            detail="Локальная видеомодель в video_server.py не загружена (PIPE is None).",
        )

    # num_frames = req.duration_sec * req.fps
    # generator = torch.Generator(device="cuda").manual_seed(req.seed)
    # frames = PIPE(prompt=req.prompt, negative_prompt=req.negative_prompt, num_frames=num_frames, generator=generator).frames[0]
    # if req.watermark_enabled:
    #     frames = apply_sota_capsule_watermark(frames)
    # out_path = OUTPUT_DIR / f"video_{req.seed}.{req.format}"
    # export_to_video(frames, str(out_path), fps=req.fps)
    # encoded = base64.b64encode(out_path.read_bytes()).decode("ascii")
    # mime = "video/webm" if req.format == "webm" else "video/mp4"
    # return {"video_url": f"data:{mime};base64,{encoded}"}
    raise HTTPException(status_code=501, detail="Подключите локальный пайплайн diffusers.")
