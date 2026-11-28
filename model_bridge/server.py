from pathlib import Path
from typing import List, Optional
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
import torch
import torch.nn.functional as F

from transformer import SotaTransformer, SotaTransformerConfig

app = FastAPI(title="Sota AI 7.0 Local Transformer Bridge")


class MessageItem(BaseModel):
    role: str
    content: str


class GenerateRequest(BaseModel):
    model: str = "sota-transformer-7.0"
    system_prompt: Optional[str] = ""
    temperature: float = 0.7
    max_tokens: int = 512
    messages: List[MessageItem]


DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
CHECKPOINT_PATH = Path("checkpoints/sota_7_latest.pt")
TOKENIZER_PATH = Path("checkpoints/tokenizer.json")

MODEL: Optional[SotaTransformer] = None
TOKENIZER = None

if CHECKPOINT_PATH.exists() and TOKENIZER_PATH.exists():
    from tokenizers import Tokenizer

    ckpt = torch.load(CHECKPOINT_PATH, map_location=DEVICE)
    cfg = SotaTransformerConfig(**ckpt["config"])
    MODEL = SotaTransformer(cfg).to(DEVICE).eval()
    MODEL.load_state_dict(ckpt["model_state"])
    TOKENIZER = Tokenizer.from_file(str(TOKENIZER_PATH))


def format_chat_prompt(system_prompt: str, messages: List[MessageItem]) -> str:
    parts: list[str] = []
    if system_prompt.strip():
        parts.append(f"<|system|>\n{system_prompt.strip()}\n")
    for m in messages:
        tag = "<|user|>" if m.role == "user" else "<|assistant|>"
        parts.append(f"{tag}\n{m.content.strip()}\n")
    parts.append("<|assistant|>\n")
    return "".join(parts)


@app.get("/health")
def health():
    return {
        "status": "ready" if MODEL is not None else "weights_not_loaded",
        "device": DEVICE,
        "model": "sota-transformer-7.0",
        "checkpoint_exists": CHECKPOINT_PATH.exists(),
        "tokenizer_exists": TOKENIZER_PATH.exists(),
    }


@app.post("/v1/generate")
@torch.no_grad()
def generate(req: GenerateRequest):
    if MODEL is None or TOKENIZER is None:
        raise HTTPException(
            status_code=503,
            detail="Веса checkpoints/sota_7_latest.pt или tokenizer.json не найдены. Сначала обучите модель через train.py.",
        )

    prompt = format_chat_prompt(req.system_prompt or "", req.messages)
    input_ids = TOKENIZER.encode(prompt).ids
    max_ctx = MODEL.cfg.context_length
    if len(input_ids) >= max_ctx:
        input_ids = input_ids[-(max_ctx - 64) :]

    idx = torch.tensor([input_ids], dtype=torch.long, device=DEVICE)
    generated = 0
    eos_id = TOKENIZER.token_to_id("<|eos|>")

    for _ in range(max(1, min(req.max_tokens, 2048))):
        idx_cond = idx[:, -max_ctx:]
        logits, _ = MODEL(idx_cond)
        logits = logits[:, -1, :] / max(req.temperature, 1e-4)
        probs = F.softmax(logits, dim=-1)
        next_token = torch.multinomial(probs, num_samples=1)
        idx = torch.cat((idx, next_token), dim=1)
        generated += 1
        if eos_id is not None and next_token.item() == eos_id:
            break

    out_ids = idx[0, len(input_ids) :].tolist()
    text = TOKENIZER.decode(out_ids, skip_special_tokens=True).strip()
    return {"text": text, "tokens_generated": generated}
