"""
Обучение собственного мультиязычного BPE-токенизатора с нуля
для модели Sota AI 7.0 (поддержка русского, английского и других языков).
"""

from pathlib import Path
from tokenizers import Tokenizer, decoders, models, pre_tokenizers, trainers


def train_bpe_tokenizer(
    corpus_files: list[str],
    output_path: str = "checkpoints/tokenizer.json",
    vocab_size: int = 32000,
) -> None:
    tokenizer = Tokenizer(models.BPE(unk_token="<|unk|>"))
    tokenizer.pre_tokenizer = pre_tokenizers.ByteLevel(add_prefix_space=False)
    tokenizer.decoder = decoders.ByteLevel()

    special_tokens = [
        "<|pad|>",
        "<|unk|>",
        "<|bos|>",
        "<|eos|>",
        "<|system|>",
        "<|user|>",
        "<|assistant|>",
    ]

    trainer = trainers.BpeTrainer(
        vocab_size=vocab_size,
        min_frequency=2,
        special_tokens=special_tokens,
        initial_alphabet=pre_tokenizers.ByteLevel.alphabet(),
    )

    tokenizer.train(files=corpus_files, trainer=trainer)
    Path(output_path).parent.mkdir(parents=True, exist_ok=True)
    tokenizer.save(output_path)
    print(f"Токенизатор сохранён: {output_path} (vocab={vocab_size})")


if __name__ == "__main__":
    # Пример: поместите текстовые корпуса в папку data/
    sample_files = [str(p) for p in Path("data").glob("*.txt")]
    if not sample_files:
        raise SystemExit("Поместите файлы *.txt с текстами для обучения в папку model_bridge/data/")
    train_bpe_tokenizer(sample_files)
