"""
NLLB on a Modal.com cloud GPU - the same CTranslate2 model files and decoding settings as the
local "nllb" engine in translate_subs.py, only on a GPU (~20-50x faster than this PC's CPU).

translate_subs.py uses it through the "modal" engine (--engine modal,nllb): sentences go to the
cloud, and if Modal is unavailable (not logged in, free credit used up, network down) the local
"nllb" engine takes over automatically.

Commands (run from the repo folder):
  python scripts/modal_nllb.py upload-model D:\\nllb\\nllb-1.3B-int8   upload / update a model
  python scripts/modal_nllb.py fetch-model <hf-repo> <revision> <name>  download a public model
        straight into Modal (fast; no upload from this PC). The model used on this PC:
        fetch-model OpenNMT/nllb-200-distilled-1.3B-ct2-int8 70f572adafa4794890ce7826156a4209717855af nllb-1.3B-int8
  python scripts/modal_nllb.py list-models                           models stored on Modal
  python scripts/modal_nllb.py test [model-name]                     translate a few sentences

Updating:
  - Improved model: convert it to CTranslate2 in a folder (model.bin, config.json,
    shared_vocabulary.*, *.model) and run upload-model with that folder. A folder with the same
    name replaces the stored model; another name sits next to it (pick it with --nllb-model).
  - Changed code in this file: nothing to deploy - every conversion starts this file fresh on
    Modal (an "ephemeral app"), so the next run uses the new code.

Cost safety (free plan, no card = no bill; these limits hold even with a card):
  CPU only unless NLLB_MODAL_GPU is set, one machine at most, no always-on containers, the GPU shuts down 60 s after the last batch,
  and every call is stopped after 10 minutes.
"""
import os
import sys
from pathlib import Path

import modal

APP_NAME = "sinhala-nllb"
VOLUME_NAME = "nllb-models"
MODELS = "/models"
# CPU by default: Modal allows CPU machines without a payment card. GPUs need a card on the
# account; after adding one (with a spending limit), set NLLB_MODAL_GPU=T4 to use a GPU.
GPU = os.environ.get("NLLB_MODAL_GPU", "").strip() or None
CPU_CORES = int(os.environ.get("NLLB_MODAL_CPU", "16"))
# Model files needed by CTranslate2 + SentencePiece (the Hugging Face cache etc. is skipped).
MODEL_FILES = ("model.bin", "config.json", "shared_vocabulary.json", "shared_vocabulary.txt",
               "sentencepiece.bpe.model", "generation_config.json", "special_tokens_map.json",
               "tokenizer_config.json")

app = modal.App(APP_NAME)
volume = modal.Volume.from_name(VOLUME_NAME, create_if_missing=True)


def _same_as_local(pkg: str, fallback: str) -> str:
    """Pin the cloud to the package versions installed on this PC, so both run the same code."""
    try:
        from importlib.metadata import version
        return f"{pkg}=={version(pkg)}"
    except Exception:
        return f"{pkg}=={fallback}"


_packages = (_same_as_local("ctranslate2", "4.9.1"), _same_as_local("sentencepiece", "0.2.1"))
if GPU:  # CUDA 12 runtime with cuBLAS/cuDNN, which the ctranslate2 Linux wheels expect
    image = modal.Image.from_registry("nvidia/cuda:12.4.1-cudnn-runtime-ubuntu22.04", add_python="3.13").pip_install(*_packages)
else:
    image = modal.Image.debian_slim(python_version="3.13").pip_install(*_packages)


@app.cls(gpu=GPU, cpu=None if GPU else CPU_CORES, image=image, volumes={MODELS: volume}, timeout=600, scaledown_window=60,
         min_containers=0, max_containers=1)
class NLLB:
    model: str = modal.parameter(default="nllb-600M-subs-int8")

    @modal.enter()
    def load(self) -> None:
        import ctranslate2
        import sentencepiece as spm

        folder = Path(MODELS) / self.model
        if not (folder / "model.bin").is_file():
            raise FileNotFoundError(f"model '{self.model}' is not on the Modal volume - run upload-model")
        sp_file = next(iter(sorted(folder.glob("*.model"))))
        self.sp = spm.SentencePieceProcessor(model_file=str(sp_file))
        if ctranslate2.get_cuda_device_count() > 0:
            self.device, self.batch = "cuda", 64
            self.tr = ctranslate2.Translator(str(folder), device="cuda", compute_type="int8_float16")
        else:  # exactly the settings this PC uses
            self.device, self.batch = "cpu", 16
            self.tr = ctranslate2.Translator(str(folder), device="cpu", compute_type="int8",
                                             intra_threads=os.cpu_count() or 4)

    @modal.method()
    def translate(self, sentences: list[str], beam: int = 2) -> list[str]:
        """Same request as NLLBTranslator._translate_segments in translate_subs.py."""
        out: dict[int, str] = {}
        batch = self.batch
        order = sorted(range(len(sentences)), key=lambda i: len(sentences[i]))
        for k in range(0, len(order), batch):
            idx = order[k:k + batch]
            source = [["eng_Latn"] + self.sp.encode(sentences[i], out_type=str) + ["</s>"] for i in idx]
            results = self.tr.translate_batch(
                source, target_prefix=[["sin_Sinh"]] * len(idx), beam_size=beam,
                max_decoding_length=256, repetition_penalty=1.1,
            )
            for i, r in zip(idx, results):
                tokens = r.hypotheses[0]
                if tokens and tokens[0] == "sin_Sinh":
                    tokens = tokens[1:]
                out[i] = self.sp.decode(tokens).strip()
        return [out[i] for i in range(len(sentences))]


fetch_image = modal.Image.debian_slim(python_version="3.13").pip_install("huggingface_hub")
# Separate app: downloading a model needs no GPU.
fetch_app = modal.App(APP_NAME + "-fetch")


@fetch_app.function(image=fetch_image, volumes={MODELS: volume}, timeout=1800, max_containers=1)
def fetch_hf(repo: str, revision: str, name: str) -> dict:
    """Downloads a public Hugging Face model straight into the volume (fast cloud network)."""
    import hashlib

    from huggingface_hub import snapshot_download

    dest = Path(MODELS) / name
    snapshot_download(repo, revision=revision, local_dir=str(dest), allow_patterns=list(MODEL_FILES))
    h = hashlib.sha256()
    with open(dest / "model.bin", "rb") as f:
        for block in iter(lambda: f.read(1 << 24), b""):
            h.update(block)
    volume.commit()
    return {"files": sorted(p.name for p in dest.iterdir() if p.is_file()), "model_sha256": h.hexdigest()}


def fetch_model(repo: str, revision: str, name: str) -> None:
    print(f"Modal downloads {repo}@{revision[:8]} into the volume as '{name}'...")
    with fetch_app.run():
        print(fetch_hf.remote(repo, revision, name))


def upload_model(folder: str) -> None:
    src = Path(folder)
    files = [f for f in MODEL_FILES if (src / f).is_file()]
    if "model.bin" not in files or not list(src.glob("*.model")):
        sys.exit(f"{src} is not a CTranslate2 NLLB model folder (needs model.bin and a .model file)")
    print(f"Uploading {src.name} to Modal volume '{VOLUME_NAME}' ({len(files)} files, this takes a while)...")
    with volume.batch_upload(force=True) as batch:
        for f in files:
            batch.put_file(str(src / f), f"/{src.name}/{f}")
    print(f"Done: {MODELS}/{src.name}")


def list_models() -> None:
    for entry in volume.listdir("/"):
        print(entry.path)


def test(model: str) -> None:
    import time

    sys.stdout.reconfigure(encoding="utf-8")  # Sinhala on a Windows console
    sample = ["I'll catch you later.", "He's not breathing. Go get that doctor.", "Where were you last night?"]
    started = time.time()
    with app.run():
        print(NLLB(model=model).translate.remote(sample))
    print(f"({time.time() - started:.0f} s including GPU start-up)")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "upload-model" and len(sys.argv) > 2:
        upload_model(sys.argv[2])
    elif cmd == "fetch-model" and len(sys.argv) > 4:
        fetch_model(sys.argv[2], sys.argv[3], sys.argv[4])
    elif cmd == "list-models":
        list_models()
    elif cmd == "test":
        test(sys.argv[2] if len(sys.argv) > 2 else "nllb-600M-subs-int8")
    else:
        print(__doc__)
