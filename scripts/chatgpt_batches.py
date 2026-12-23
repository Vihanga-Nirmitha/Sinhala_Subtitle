#!/usr/bin/env python3
"""
Answer the translator batches with ChatGPT in your own logged-in Chrome (your ChatGPT plan, no API).

Drop-in for step 3 of the Claude method (see claude_batches.py): instead of the translator agent,
this pastes each scripts/.cache/claude-work/batch-NNN.txt into a new ChatGPT chat with the same
translation rules (.claude/agents/translator.md, "How to translate") and writes batch-NNN.si.txt.

  python -I scripts/chatgpt_batches.py login
       opens Chrome with a separate profile (scripts/.cache/chatgpt-profile): log in to ChatGPT
       once, then close the window. You stay logged in for later runs.
  python -I scripts/translate_subs.py --scan --engine claude
  python -I scripts/claude_batches.py export --size 100     (smaller batches: ChatGPT replies get cut off)
  python -I scripts/chatgpt_batches.py run [--max 5] [--delay 30]
  python -I scripts/claude_batches.py import
  python -I scripts/translate_subs.py --scan --engine claude

The window stays visible so you can watch it; don't type in it while it runs. It stops on ChatGPT's
usage-limit message or when the page doesn't respond; batches already answered are kept.
Note: automating the ChatGPT website is against OpenAI's terms for consumer plans and can get the
account limited. Keep runs small.
"""
from __future__ import annotations

import argparse
import os
import re
import socket
import subprocess
import sys
import time
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / "scripts" / ".cache" / "claude-work"
PROFILE = ROOT / "scripts" / ".cache" / "chatgpt-profile"
AGENT = ROOT / ".claude" / "agents" / "translator.md"
PORT = 9333
URL = "https://chatgpt.com/"
LINE = re.compile(r"^\s*(\d+)\s*\|\s?(.*)$")
# ChatGPT's page changes often: each element is found by several selectors, old and new.
EDITOR = '#prompt-textarea, div.ProseMirror[contenteditable="true"]'
SEND = '[data-testid="send-button"], button[aria-label*="Send" i]'
STOP = '[data-testid="stop-button"], button[aria-label*="Stop" i]'
REPLY = '[data-message-author-role="assistant"]'
LIMIT_TEXT = re.compile(r"reached (our|your|the) (usage )?limit|You've hit|Too many requests", re.I)

CHROME_PATHS = [
    Path(os.environ.get("LOCALAPPDATA", "")) / "Google/Chrome/Application/chrome.exe",
    Path("C:/Program Files/Google/Chrome/Application/chrome.exe"),
    Path("C:/Program Files (x86)/Google/Chrome/Application/chrome.exe"),
    Path("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"),
]


def rules() -> str:
    """The "How to translate" section of the translator agent, so both methods follow one rule set."""
    text = AGENT.read_text("utf-8")
    m = re.search(r"^## How to translate\s*\n(.*?)(?=^## )", text, re.S | re.M)
    if not m:
        sys.exit(f"Can't find '## How to translate' in {AGENT}")
    return m.group(1).strip()


def prompt(batch_text: str) -> str:
    return (
        "You translate English film and TV subtitles into Sinhala for a Sri Lankan subtitle site.\n\n"
        "INPUT: lines `id| English` in the order people say them; `# File:` lines name the film or "
        "episode. Read the lines around each one for context.\n\n"
        "OUTPUT: ONE code block (```text) containing exactly one `id| Sinhala` line for every id, "
        "same ids, same order, nothing else inside it (no # File: lines, no notes, no blank lines). "
        "Nothing before or after the code block.\n\n"
        "RULES:\n" + rules() + "\n\nBATCH:\n" + batch_text.strip()
    )


def find_chrome() -> Path:
    for p in CHROME_PATHS:
        if p.is_file():
            return p
    sys.exit("Chrome / Edge not found.")


def port_open() -> bool:
    with socket.socket() as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1", PORT)) == 0


def start_chrome(url: str = URL) -> subprocess.Popen | None:
    if port_open():
        return None
    PROFILE.mkdir(parents=True, exist_ok=True)
    proc = subprocess.Popen([str(find_chrome()), f"--remote-debugging-port={PORT}",
                             f"--user-data-dir={PROFILE}", "--no-first-run", url])
    for _ in range(40):
        if port_open():
            return proc
        time.sleep(0.5)
    sys.exit("Chrome did not open its debugging port.")


def login() -> int:
    if port_open():
        print("The ChatGPT Chrome window is already open: log in there, then close it.")
        return 0
    proc = start_chrome()
    print("Log in to ChatGPT in the window that opened, then close the window.")
    proc.wait()
    print("Saved. Now: python -I scripts/chatgpt_batches.py run")
    return 0


def paste(page, text: str) -> None:
    box = page.locator(EDITOR).first
    box.wait_for(state="visible", timeout=60_000)
    box.click()
    page.evaluate(
        """([text, sel]) => {
            const el = document.querySelector(sel);
            el.focus();
            const dt = new DataTransfer();
            dt.setData('text/plain', text);
            el.dispatchEvent(new ClipboardEvent('paste', {clipboardData: dt, bubbles: true, cancelable: true}));
        }""",
        [text, EDITOR],
    )
    page.wait_for_timeout(1000)
    if len(box.inner_text().strip()) < 20:          # paste event ignored: fall back to typing it in
        box.fill(text)
        page.wait_for_timeout(500)


def send_and_read(page, text: str, timeout_s: int) -> str:
    """Send one message in the open chat and return the reply (its code block if there is one)."""
    replies = page.locator(REPLY)
    before = replies.count()
    paste(page, text)
    send = page.locator(SEND).first
    try:
        send.wait_for(state="visible", timeout=15_000)
        send.click()
    except Exception:
        page.locator(EDITOR).first.press("Enter")
    # Wait for a new reply to start, then for generation to end (stop button gone, text steady).
    deadline = time.time() + timeout_s
    while replies.count() <= before:
        if time.time() > deadline:
            raise TimeoutError("no reply")
        if LIMIT_TEXT.search(page.locator("main").inner_text()):
            raise RuntimeError("ChatGPT usage limit")
        page.wait_for_timeout(1000)
    last, steady = "", 0
    while steady < 4:
        if time.time() > deadline:
            raise TimeoutError("reply did not finish")
        page.wait_for_timeout(1500)
        busy = page.locator(STOP).count() > 0
        now = replies.last.inner_text()
        steady = steady + 1 if (now == last and not busy) else 0
        last = now
    reply = replies.last
    if LIMIT_TEXT.search(last) and not LINE.search(last):
        raise RuntimeError("ChatGPT usage limit")
    code = reply.locator("pre code")
    if code.count():
        return "\n".join(code.nth(i).inner_text() for i in range(code.count()))
    return last


def parse(text: str) -> dict[str, str]:
    return {m.group(1): m.group(2).strip() for line in text.splitlines() if (m := LINE.match(line))}


def answer_batch(page, batch: Path, timeout_s: int) -> tuple[int, int]:
    text = batch.read_text("utf-8")
    ids = [m.group(1) for line in text.splitlines() if (m := LINE.match(line))]
    page.goto(URL, wait_until="domcontentloaded")
    got = parse(send_and_read(page, prompt(text), timeout_s))
    for _ in range(3):                                # reply cut off: ask for the rest in the same chat
        missing = [i for i in ids if not got.get(i)]
        if not missing:
            break
        print(f"    {len(missing)} id(s) missing, asking for them")
        more = parse(send_and_read(page, (
            "Some ids are missing from your answer. Give ONLY these ids, same format, in one code block: "
            + ", ".join(missing)), timeout_s))
        if not more:
            break
        got.update({k: v for k, v in more.items() if k in ids})
    out = [f"{i}| {got[i]}" for i in ids if got.get(i)]
    batch.with_name(batch.stem + ".si.txt").write_text("\n".join(out) + "\n", "utf-8")
    return len(out), len(ids)


def run(max_batches: int, delay: int, timeout_s: int) -> int:
    from playwright.sync_api import sync_playwright
    todo = [b for b in sorted(WORK.glob("batch-[0-9][0-9][0-9].txt"))
            if not b.with_name(b.stem + ".si.txt").exists()]
    if not todo:
        print(f"No unanswered batches in {WORK} (run claude_batches.py export first).")
        return 0
    if max_batches:
        todo = todo[:max_batches]
    big = max(sum(1 for l in b.read_text("utf-8").splitlines() if LINE.match(l)) for b in todo)
    if big > 150:
        print(f"Note: batches have up to {big} lines; ChatGPT often cuts long replies off. "
              "'export --size 100' works better.")
    start_chrome()
    done = 0
    with sync_playwright() as p:
        browser = p.chromium.connect_over_cdp(f"http://127.0.0.1:{PORT}")
        ctx = browser.contexts[0]
        page = ctx.new_page()
        page.goto(URL, wait_until="domcontentloaded")
        page.wait_for_timeout(3000)
        if page.locator(EDITOR).count() == 0 or "log in" in page.locator("body").inner_text()[:2000].lower():
            print("Not logged in? Run: python -I scripts/chatgpt_batches.py login")
        for k, batch in enumerate(todo):
            print(f"  {batch.name} ...", flush=True)
            try:
                n, total = answer_batch(page, batch, timeout_s)
            except RuntimeError as e:
                print(f"  stopped: {e}. Answered so far are kept; run again later.")
                break
            except Exception as e:
                print(f"  stopped on {batch.name}: {e}")
                break
            done += 1
            print(f"  {batch.name}: {n}/{total} lines")
            if k < len(todo) - 1:
                time.sleep(delay)
        page.close()
        browser.close()                               # only disconnects; Chrome stays open
    print(f"{done} batch(es) answered. Next: python -I scripts/claude_batches.py import")
    return 0 if done == len(todo) else 1


def main() -> int:
    ap = argparse.ArgumentParser(description="Answer translator batches with ChatGPT in Chrome.")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("login", help="open the ChatGPT Chrome profile to log in once")
    r = sub.add_parser("run", help="answer the unanswered batches")
    r.add_argument("--max", type=int, default=0, help="at most N batches this run (0 = all)")
    r.add_argument("--delay", type=int, default=30, help="seconds between batches (default 30)")
    r.add_argument("--timeout", type=int, default=600, help="seconds to wait for one reply (default 600)")
    sub.add_parser("prompt", help="print the prompt for the first batch (to check it)")
    a = ap.parse_args()
    if a.cmd == "login":
        return login()
    if a.cmd == "run":
        return run(a.max, a.delay, a.timeout)
    first = next(iter(sorted(WORK.glob("batch-[0-9][0-9][0-9].txt"))), None)
    print(prompt(first.read_text("utf-8") if first else "1| Hello."))
    return 0


if __name__ == "__main__":
    sys.exit(main())
