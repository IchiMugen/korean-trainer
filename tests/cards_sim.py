"""Every card of the deck in a real browser (headless Chrome/Edge), as Anki Desktop shows it.

    python tests/cards_sim.py            # all cards, right and wrong answers
For each card: render the front, answer (right / wrong) the way a user would, the card flips (pycmd 'ans'),
the back renders and the main button grades. Checks: no JS errors, the flip happens, right -> ease3,
wrong -> ease1 (choice/tiles) or a retry field (typing), theory -> ease4 (read once, never repeated).
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import build_lessons as B  # noqa: E402

PAGE = """<!doctype html><html><head><meta charset="utf-8"><style>%(css)s</style></head>
<body class="card"><div id="qa"></div><pre id="log"></pre><script>
var L = [];
function log(x) { L.push(x); document.getElementById('log').textContent = JSON.stringify(L); }
window.onerror = function (m, s, line) { log('ERROR:' + m + ' @' + line); };
function show(h) {
  var qa = document.getElementById('qa'); qa.innerHTML = h;
  [].slice.call(qa.querySelectorAll('script')).forEach(function (s) {
    var n = document.createElement('script'); n.text = s.text; s.parentNode.replaceChild(n, s); });
}
var Q = %(q)s, A = %(a)s, RIGHT = %(right)s, JAMO = %(jamo)s;
window.ET_CARD = %(info)s;
window.pycmd = function (c) { log(c); if (c === 'ans') { show(A); setTimeout(back, 200); } };
function click(sel) { var b = document.querySelector(sel); if (b) b.click(); return !!b; }
function back() {
  log('back:' + (document.querySelector('.et-res-title') || {}).textContent);
  if (document.getElementById('et-retry')) { log('retry'); return; }
  var p = document.querySelector('.et-actions .et-btn-primary'); if (p) p.click(); else if (L.indexOf('ease3') < 0 && L.indexOf('ease4') < 0) log('no-primary');
}
show(Q);
setTimeout(function () {
  var t = document.getElementById('lt-data'); var ans = %(answer)s;
  if (document.querySelector('.lt-body') || document.querySelector('.lt-text')) { click('.et-actions .et-btn-primary'); return; }
  var opts = [].slice.call(document.querySelectorAll('.et-opt'));
  if (opts.length) {
    var i = opts.findIndex(function (o) { return (o.textContent.slice(1) === ans) === RIGHT; });
    log('opts:' + opts.length); opts[i < 0 ? 0 : i].click(); return;
  }
  var tiles = [].slice.call(document.querySelectorAll('.lt-tiles .lt-tile'));
  if (tiles.length && document.querySelector('.lt-jamo')) {
    log('jamo:' + tiles.length);
    var seq = JAMO.slice(); if (!RIGHT) { seq.reverse(); if (seq.join('') === JAMO.join('')) seq.pop(); }   // 눈 밥 국: reversed = same word
    seq.forEach(function (w) { var b = tiles.find(function (x) { return x.textContent === w && !x.classList.contains('is-used'); }); if (b) b.click(); else log('no-tile:' + w); });
    click('#et-check'); return;
  }
  if (tiles.length) {
    log('tiles:' + tiles.length);
    var plain = ans.replace(/[.,!?]/g, '');
    var words = /^[가-힣]+$/.test(plain) && tiles.some(function (x) { return x.textContent === plain.charAt(0); }) && !tiles.some(function (x) { return x.textContent === plain; })
      ? plain.split('')
      : ans.replace(/[—–]/g, ' ').split(/\\s+/).filter(Boolean).map(function (w) { return w.replace(/^[«"(]+|[.,!?;:»")]+$/g, ''); }).filter(Boolean);
    if (!RIGHT) words.reverse();
    if (!RIGHT && words.length < 2) words = [tiles.map(function (x) { return x.textContent; }).find(function (x) { return x !== words[0]; })];
    words.forEach(function (w) { var b = tiles.find(function (x) { return x.textContent === w && !x.classList.contains('is-used'); }); if (b) b.click(); else log('no-tile:' + w); });
    click('#et-check'); return;
  }
  var inp = document.getElementById('et-input');
  if (inp) { log('type'); inp.value = RIGHT ? ans : 'xyz'; click('#et-check'); return; }
  log('NOTHING');
}, 300);
</script></body></html>"""


def jamo_of(word: str) -> list:
    import hangul
    out = []
    for ch in word:
        if hangul.is_syl(ch):
            c, v, f = hangul.split(ch)
            out += [c, v] + ([f] if f else [])
    return out


def js(x) -> str:
    return json.dumps(x).replace("</", "<" + chr(92) + "/")


def render(tpl: str, f: dict) -> str:
    for _ in range(3):
        tpl = re.sub(r"\{\{#(\w+)\}\}(.*?)\{\{/\1\}\}", lambda m: m.group(2) if f.get(m.group(1)) else "", tpl, flags=re.S)
    tpl = re.sub(r"\{\{(\w+)\}\}", lambda m: f.get(m.group(1), ""), tpl)
    return re.sub(r"\[sound:[^\]]+\]", '<a class="replay-button soundLink" href="#">▶</a>', tpl)


def browser() -> str:
    for p in (r"C:\Program Files\Google\Chrome\Application\chrome.exe",
              r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"):
        if Path(p).exists():
            return p
    return shutil.which("chromium") or shutil.which("google-chrome")


def run(html: str, exe: str, tmp: Path) -> list:
    f = tmp / "c.html"
    f.write_text(html, encoding="utf-8")
    out = ""
    for _ in range(3):   # a headless browser sometimes hangs: retry, it is not a card failure
        try:
            out = subprocess.run([exe, "--headless=new", "--disable-gpu", "--virtual-time-budget=5000", "--dump-dom",
                                  f.as_uri()], capture_output=True, text=True, encoding="utf-8", timeout=60).stdout
            break
        except subprocess.TimeoutExpired:
            continue
    m = re.search(r'<pre id="log">(.*?)</pre>', out, re.S)
    import html as h
    return json.loads(h.unescape(m.group(1))) if m and m.group(1) else ["NO-LOG"]


def expected_answer(model_name: str, f: dict, kind_hint: str) -> str:
    return ""


def main() -> int:
    lessons = B.load_lessons()
    B.WORD_MODEL, B.TASK_MODEL = B.make_models(B.make_pool(lessons))
    notes = B.collect(lessons)
    css = B.WORD_MODEL.css
    exe = browser()
    bad = 0
    states = [("new", {"type": 0, "ivl": 0}), ("review", {"type": 2, "ivl": 30})]
    jobs = []
    import os
    if os.environ.get("SAMPLE"):   # a few cards of each kind
        seen, keep = {}, []
        for n in notes:
            k = (n.model.model_id, (n.fields[8] if n.model.model_id == B.TASK_MODEL_ID else n.fields[10]).split("-")[1],
                 n.fields[12] if n.model.model_id == B.WORD_MODEL_ID else "")
            seen[k] = seen.get(k, 0) + 1
            if seen[k] <= 2:
                keep.append(n)
        notes = keep
    if os.environ.get("ONLY"):   # ONLY="09-6-007 08-6-012": just these sort keys
        only = set(os.environ["ONLY"].split())
        notes = [n for n in notes if (n.fields[8] if n.model.model_id == B.TASK_MODEL_ID else n.fields[10]) in only]
    for n in notes:
        model = n.model
        f = dict(zip([x["name"] for x in model.fields], n.fields))
        for t in model.templates:
            q = render(t["qfmt"], f)
            if "et-root" not in q:
                continue   # this note does not make this card
            a = render(t["afmt"], f)
            phase = int(f["Sort"].split("-")[1])
            for sname, info in states:
                if t["name"] == "KO→RU":
                    ans = f["Russian"]
                elif t["name"] == "RU→KO":
                    ans = f["Korean"]
                elif phase == 2:
                    ans = re.search(r"class=ru>([^<]*)<", f["Back"]).group(1)
                elif phase == 4:
                    ans = re.sub(r"<[^>]+>", "", re.sub(r"<div class=exru>.*?</div>", "", f["Back"])) if sname == "new" else re.sub(r"<[^>]+>", "", f["Body"])
                else:
                    ans = f["Answer"].split(" | ")[int(sname == "review")] if " | " in f["Answer"] else f["Answer"]
                for right in (True, False):
                    if phase in (1, 8) and not right:
                        continue
                    page = PAGE % {"css": css, "q": js(q), "a": js(a), "right": json.dumps(right),
                                   "info": json.dumps(info), "answer": json.dumps(ans),
                                   "jamo": json.dumps(jamo_of(ans), ensure_ascii=False)}
                    jobs.append((f"{f['Sort']} {t['name']} {sname} right={right}", page, phase, right))

    def one(job):
        name, page, phase, right = job
        with tempfile.TemporaryDirectory() as td:
            log = run(page, exe, Path(td))
        ok = ("ans" in log and not any(str(x).startswith(("ERROR", "NO", "no-")) for x in log))
        if ok:
            ok = ("ease4" in log) if phase == 1 else "ease3" in log if (phase == 8 or right) else ("ease1" in log or "retry" in log)
        return None if ok else f"FAIL {name}: {log}"

    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(8) as ex:
        for r in ex.map(one, jobs):
            if r:
                bad += 1
                print(r)
    print(len(jobs), "cards*answers checked")
    print("OK" if not bad else f"{bad} failures")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
