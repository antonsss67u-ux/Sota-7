"""
Скрипт предобучения собственной языковой модели SotaTransformer с нуля.
Поддерживает bf16, AdamW, cosine LR warmup, gradient accumulation и сохранение весов
вместе с файлом состояния training_state.json для UI Sota AI 7.0.
"""

import json
import math
from pathlib import Path
import torch
from tokenizers import Tokenizer

from transformer import SotaTransformer, SotaTransformerConfig


def get_lr(step: int, warmup_steps: int, max_steps: int, max_lr: float, min_lr: float) -> float:
    if step < warmup_steps:
        return max_lr * (step + 1) / warmup_steps
    if step > max_steps:
        return min_lr
    decay_ratio = (step - warmup_steps) / max(1, max_steps - warmup_steps)
    coeff = 0.5 * (1.0 + math.cos(math.pi * decay_ratio))
    return min_lr + coeff * (max_lr - min_lr)


def write_training_state(
    state_path: Path, status: str, step: int, max_steps: int, loss: float, lr: float
) -> None:
    state_path.write_text(
        json.dumps(
            {
                "status": status,
                "step": step,
                "max_steps": max_steps,
                "loss": round(loss, 4),
                "lr": lr,
            },
            indent=2,
        ),
        encoding="utf-8",
    )


def train_from_scratch(
    train_text_path: str = "data/corpus.txt",
    tokenizer_path: str = "checkpoints/tokenizer.json",
    checkpoint_out: str = "checkpoints/sota_7_latest.pt",
    max_steps: int = 2000,
    batch_size: int = 8,
    grad_accum: int = 4,
    seq_len: int = 512,
    max_lr: float = 3e-4,
) -> None:
    device = "cuda" if torch.cuda.is_available() else "cpu"
    tokenizer = Tokenizer.from_file(tokenizer_path)

    raw_text = Path(train_text_path).read_text(encoding="utf-8")
    token_ids = torch.tensor(tokenizer.encode(raw_text).ids, dtype=torch.long)

    cfg = SotaTransformerConfig(
        vocab_size=tokenizer.get_vocab_size(),
        context_length=max(seq_len, 2048),
        d_model=768,
        n_layers=12,
        n_heads=12,
        d_ff=2048,
    )
    model = SotaTransformer(cfg).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=max_lr, betas=(0.9, 0.95), weight_decay=0.1)

    use_bf16 = device == "cuda" and torch.cuda.is_bf16_supported()
    out_path = Path(checkpoint_out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    state_path = out_path.parent / "training_state.json"

    for step in range(max_steps):
        lr = get_lr(step, warmup_steps=100, max_steps=max_steps, max_lr=max_lr, min_lr=max_lr * 0.1)
        for group in optimizer.param_groups:
            group["lr"] = lr

        optimizer.zero_grad(set_to_none=True)
        total_loss = 0.0

        for _ in range(grad_accum):
            ix = torch.randint(0, len(token_ids) - seq_len - 1, (batch_size,))
            x = torch.stack([token_ids[i : i + seq_len] for i in ix]).to(device)
            y = torch.stack([token_ids[i + 1 : i + 1 + seq_len] for i in ix]).to(device)

            with torch.autocast(device_type=device, dtype=torch.bfloat16, enabled=use_bf16):
                _, loss = model(x, y)
                loss = loss / grad_accum
            loss.backward()
            total_loss += loss.item()

        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        optimizer.step()

        if step % 50 == 0 or step == max_steps - 1:
            print(f"step {step:04d}/{max_steps} | loss={total_loss:.4f} | lr={lr:.2e}")
            write_training_state(state_path, "in_progress", step + 1, max_steps, total_loss, lr)

    torch.save({"config": cfg.__dict__, "model_state": model.state_dict()}, out_path)
    write_training_state(state_path, "completed", max_steps, max_steps, total_loss, lr)
    print(f"Чекпоинт модели сохранён: {checkpoint_out}")


if __name__ == "__main__":
    train_from_scratch()
