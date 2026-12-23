"""
Fine-tune NLLB-200 (distilled 600M or 1.3B) on the translator agent's English -> spoken-Sinhala pairs, on a
Modal.com GPU, then convert it to CTranslate2 int8 for the local "nllb" / Modal "modal" engines.

Data comes from scripts/export_pairs.py (D:\\nllb\\train-data\\train.jsonl / dev.jsonl / test.jsonl).

Commands (run from the repo folder):
  modal run scripts/modal_finetune.py --cmd upload                  send the data to Modal (volume "nllb-train")
  modal run --detach scripts/modal_finetune.py --cmd train         train + score + convert (keeps running if this PC disconnects)
  modal run scripts/modal_finetune.py --cmd convert                 (re)convert a finished run to int8 (train does this itself)
  modal run scripts/modal_finetune.py --cmd fetch                   download the int8 model to D:\\nllb\\nllb-600M-subs-int8
                                                                     and the test translations to D:\\nllb\\train-data\\
Options: --model 600M|1.3B (default 600M), --run NAME (default subs-600m-v2 / subs-1.3b-v1),
         --epochs 2, --lr (default 1e-4 for 600M, 5e-5 for 1.3B), --batch 64
The 1.3B trains on an L40S (48 GB) with an 8-bit AdamW (bitsandbytes), as a full fine-tune of it does not fit an A10G.
It is written to nllb-1.3B-subs-int8 (volume and D:\\nllb\\), so the 600M model is left alone.
fetch saves the scores as D:\\nllb\\train-data\\test-preds-<run>.jsonl and result-<run>.json.

The finished model is also written to the "nllb-models" volume, so the Modal engine can use it:
  python -I scripts/translate_subs.py ... --engine modal,nllb --nllb-model D:\\nllb\\nllb-600M-subs-int8

Training saves checkpoints to the volume every 1000 steps; running --cmd train again with the same
--run continues from the last one. Batches of 64 run as 4 x 16 on the GPU (memory). Cost limits: one GPU, at most 5 hours per call.
"""
from pathlib import Path

import modal

# size -> (Hugging Face base, GPU, output model name, default run, default learning rate, optimizer)
MODELS = {
    "600M": ("facebook/nllb-200-distilled-600M", "A10G", "nllb-600M-subs-int8", "subs-600m-v2", 1e-4, "adamw_torch"),
    "1.3B": ("facebook/nllb-200-distilled-1.3B", "L40S", "nllb-1.3B-subs-int8", "subs-1.3b-v1", 5e-5, "adamw_bnb_8bit"),
}
DATA_DIR = Path(r"D:\nllb\train-data")

app = modal.App("sinhala-nllb-finetune")
data_vol = modal.Volume.from_name("nllb-train", create_if_missing=True)
models_vol = modal.Volume.from_name("nllb-models", create_if_missing=True)

image = (
    modal.Image.debian_slim(python_version="3.11")
    .pip_install("torch==2.5.1", "transformers==4.46.3", "accelerate==1.1.1", "sentencepiece==0.2.0",
                 "sacrebleu==2.4.3", "protobuf==5.28.3", "bitsandbytes==0.44.1")
    .env({"HF_HOME": "/train/hf", "TOKENIZERS_PARALLELISM": "false", "PYTORCH_CUDA_ALLOC_CONF": "expandable_segments:True"})
)
# CTranslate2 4.9.1 (as on this PC) passes dtype= to transformers, which 4.46 rejects, so the converter
# gets a newer transformers (older ctranslate2 wheels won't load on Modal: "cannot enable executable stack").
convert_image = (
    modal.Image.debian_slim(python_version="3.11")
    .pip_install("torch==2.5.1", "transformers==4.57.1", "sentencepiece==0.2.0", "ctranslate2==4.9.1",
                 "sacrebleu==2.4.3", "protobuf==5.28.3")
)


def _read(path):
    import json
    with open(path, encoding="utf-8") as f:
        return [json.loads(l) for l in f if l.strip()]


@app.function(gpu="A10G", image=image, volumes={"/train": data_vol, "/models": models_vol},
              timeout=5 * 3600, max_containers=1)
def train(run: str, epochs: float, lr: float, batch: int, base: str, out_model: str, optim: str) -> dict:
    import json
    import os
    import subprocess

    import sacrebleu
    import torch
    from transformers import (AutoModelForSeq2SeqLM, AutoTokenizer, DataCollatorForSeq2Seq,
                              Seq2SeqTrainer, Seq2SeqTrainingArguments, TrainerCallback)

    out_dir = f"/train/runs/{run}"
    os.makedirs(out_dir, exist_ok=True)
    tok = AutoTokenizer.from_pretrained(base, src_lang="eng_Latn", tgt_lang="sin_Sinh")
    sin_id = tok.convert_tokens_to_ids("sin_Sinh")

    class Pairs(torch.utils.data.Dataset):
        def __init__(self, rows):
            enc = tok([r["en"] for r in rows], text_target=[r["si"] for r in rows],
                      truncation=True, max_length=128)
            # Pairs over 64 tokens are rare (multi-line cues); dropping them caps the 256k-word
            # output layer's memory per batch (a batch of only long lines ran the A10G out of memory).
            self.items = [{"input_ids": i, "attention_mask": m, "labels": l}
                          for i, m, l in zip(enc["input_ids"], enc["attention_mask"], enc["labels"])
                          if len(i) <= 64 and len(l) <= 64]
            print(f"pairs {len(rows)}, kept {len(self.items)} of up to 64 tokens", flush=True)

        def __len__(self):
            return len(self.items)

        def __getitem__(self, i):
            return self.items[i]

    train_rows, dev_rows, test_rows = (_read(f"/train/data/{n}.jsonl") for n in ("train", "dev", "test"))
    print(f"train {len(train_rows)}, dev {len(dev_rows)}, test {len(test_rows)}", flush=True)
    train_ds, dev_ds = Pairs(train_rows), Pairs(dev_rows[:2000])

    def translate(model, texts, bs=96):
        model.eval()
        out = []
        for i in range(0, len(texts), bs):
            enc = tok(texts[i:i + bs], return_tensors="pt", padding=True, truncation=True, max_length=128).to("cuda")
            with torch.no_grad(), torch.autocast("cuda", dtype=torch.bfloat16):
                gen = model.generate(**enc, forced_bos_token_id=sin_id, num_beams=2, max_new_tokens=128)
            out += tok.batch_decode(gen, skip_special_tokens=True)
        return out

    def score(hyp, ref):
        return {"chrF++": round(sacrebleu.corpus_chrf(hyp, [ref], word_order=2).score, 2),
                "BLEU": round(sacrebleu.corpus_bleu(hyp, [ref]).score, 2)}

    src = [r["en"] for r in test_rows]
    ref = [r["si"] for r in test_rows]
    base_file = f"{out_dir}/base-preds.json"
    if os.path.exists(base_file):
        base_hyp = json.load(open(base_file, encoding="utf-8"))
    else:  # the untouched 600M model, for comparison
        base_model = AutoModelForSeq2SeqLM.from_pretrained(base).to("cuda")
        base_hyp = translate(base_model, src)
        json.dump(base_hyp, open(base_file, "w", encoding="utf-8"), ensure_ascii=False)
        del base_model
        torch.cuda.empty_cache()
        data_vol.commit()
    base_score = score(base_hyp, ref)
    print("base model on test:", base_score, flush=True)

    class Commit(TrainerCallback):
        def on_save(self, args, state, control, **kw):
            data_vol.commit()

    model = AutoModelForSeq2SeqLM.from_pretrained(base)
    args = Seq2SeqTrainingArguments(
        output_dir=out_dir, per_device_train_batch_size=batch // 4, gradient_accumulation_steps=4, per_device_eval_batch_size=32, prediction_loss_only=True,
        learning_rate=lr, warmup_steps=500, num_train_epochs=epochs, lr_scheduler_type="linear",
        weight_decay=0.01, bf16=True, group_by_length=True,
        logging_steps=200, eval_strategy="steps", eval_steps=1000, save_steps=1000, save_total_limit=2,
        load_best_model_at_end=True, metric_for_best_model="eval_loss", greater_is_better=False,
        dataloader_num_workers=4, report_to=[], optim=optim,
    )
    trainer = Seq2SeqTrainer(model=model, args=args, train_dataset=train_ds, eval_dataset=dev_ds,
                             data_collator=DataCollatorForSeq2Seq(tok, model=model), callbacks=[Commit()])
    has_ckpt = any(d.startswith("checkpoint-") for d in os.listdir(out_dir))
    trainer.train(resume_from_checkpoint=True if has_ckpt else None)

    final = f"{out_dir}/final"
    trainer.save_model(final)
    tok.save_pretrained(final)
    tuned_hyp = translate(trainer.model.to("cuda"), src)
    tuned_score = score(tuned_hyp, ref)
    print("fine-tuned model on test:", tuned_score, flush=True)
    with open(f"{out_dir}/test-preds.jsonl", "w", encoding="utf-8") as f:
        for e, r, b, t in zip(src, ref, base_hyp, tuned_hyp):
            f.write(json.dumps({"en": e, "ref": r, "base": b, "tuned": t}, ensure_ascii=False) + "\n")

    result = {"run": run, "base_model": base, "lr": lr, "train_pairs": len(train_rows), "test_pairs": len(test_rows),
              "base": base_score, "fine_tuned": tuned_score, "best_dev_loss": trainer.state.best_metric,
              "steps": trainer.state.global_step}
    json.dump(result, open(f"{out_dir}/result.json", "w"), indent=1)
    data_vol.commit()
    convert.remote(run, out_model)
    return result


@app.function(image=convert_image, cpu=4, memory=8192, volumes={"/train": data_vol, "/models": models_vol},
              timeout=1800, max_containers=1)
def convert(run: str, out_model: str) -> dict:
    """runs/<run>/final -> CTranslate2 int8 in the nllb-models volume (also writes result.json if missing)."""
    import json
    import os
    import subprocess

    import sacrebleu

    out_dir = f"/train/runs/{run}"
    subprocess.run(["ct2-transformers-converter", "--model", f"{out_dir}/final", "--output_dir", f"/models/{out_model}",
                    "--quantization", "int8", "--force", "--copy_files", "sentencepiece.bpe.model",
                    "tokenizer_config.json", "special_tokens_map.json"], check=True)
    models_vol.commit()
    res_file = f"{out_dir}/result.json"
    if os.path.exists(res_file):
        result = json.load(open(res_file))
    else:  # a run whose conversion failed before result.json was written
        rows = _read(f"{out_dir}/test-preds.jsonl")
        ref = [r["ref"] for r in rows]
        score = lambda h: {"chrF++": round(sacrebleu.corpus_chrf(h, [ref], word_order=2).score, 2),
                           "BLEU": round(sacrebleu.corpus_bleu(h, [ref]).score, 2)}
        result = {"run": run, "test_pairs": len(rows), "base": score([r["base"] for r in rows]),
                  "fine_tuned": score([r["tuned"] for r in rows])}
        json.dump(result, open(res_file, "w"), indent=1)
        data_vol.commit()
    print(result, sorted(os.listdir(f"/models/{out_model}")))
    return result


@app.local_entrypoint()
def main(cmd: str = "train", model: str = "600M", run: str = "", epochs: float = 2.0, lr: float = 0.0, batch: int = 64):
    if model not in MODELS:
        raise SystemExit(f"--model: {' | '.join(MODELS)}")
    base, gpu, out_model, default_run, default_lr, optim = MODELS[model]
    run, lr = run or default_run, lr or default_lr
    if cmd == "upload":
        with data_vol.batch_upload(force=True) as up:
            for n in ("train", "dev", "test"):
                up.put_file(str(DATA_DIR / f"{n}.jsonl"), f"/data/{n}.jsonl")
        print("uploaded", [p.path for p in data_vol.listdir("/data")])
    elif cmd == "train":
        print(train.with_options(gpu=gpu).remote(run, epochs, lr, batch, base, out_model, optim))
    elif cmd == "convert":
        print(convert.remote(run, out_model))
    elif cmd == "fetch":
        local_out = Path(r"D:\nllb") / out_model
        local_out.mkdir(parents=True, exist_ok=True)
        for e in models_vol.listdir(out_model):
            name = Path(e.path).name
            with open(local_out / name, "wb") as f:
                for chunk in models_vol.read_file(e.path):
                    f.write(chunk)
            print("got", name)
        for name in ("test-preds.jsonl", "result.json"):
            stem, ext = name.rsplit(".", 1)
            with open(DATA_DIR / f"{stem}-{run}.{ext}", "wb") as f:
                for chunk in data_vol.read_file(f"/runs/{run}/{name}"):
                    f.write(chunk)
            print("got", name)
    else:
        raise SystemExit("cmd: upload | train | convert | fetch")
