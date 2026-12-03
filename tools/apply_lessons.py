"""Apply dist/Korean_Trainer.apkg to the Anki collection (Anki must be closed).

    python tools/apply_lessons.py [path/to/collection.anki2]

* backs up the collection first (backups/, last 5 kept)
* imports the lesson deck (notes and templates always updated from the lessons), all cards into «Korean Trainer»
* the deck gets its own preset «Korean Trainer» (never shared with English Trainer)
* new cards are ordered by lesson and Khorikov phase (theory → reading → words → patterns → exercises →
  words RU→KO → translation → text); studied cards are never touched (checked: progress must not change),
  and the English Trainer cards are checked too
"""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

from anki.collection import Collection, ImportAnkiPackageOptions, ImportAnkiPackageRequest
from anki.import_export_pb2 import ImportAnkiPackageUpdateCondition

ROOT = Path(__file__).resolve().parent.parent
APKG = ROOT / "dist" / "Korean_Trainer.apkg"
DECK = "Korean Trainer"
PRESET = "Korean Trainer"
MODELS = ("Korean Trainer · слово", "Korean Trainer · урок")
UPDATE_ALWAYS = ImportAnkiPackageUpdateCondition.IMPORT_ANKI_PACKAGE_UPDATE_CONDITION_ALWAYS
KEEP_BACKUPS = 5
SETTINGS = {"new_per_day": 25, "learning_steps": [1.0, 10.0], "relearning_steps": [10.0], "retention": 0.90}


def anki_running() -> bool:
    out = subprocess.run(["tasklist", "/FI", "IMAGENAME eq anki.exe"], capture_output=True, text=True).stdout
    return "anki.exe" in out.lower()


def find_collection() -> Path:
    found = list(Path(os.environ["APPDATA"], "Anki2").glob("*/collection.anki2"))
    if not found:
        raise SystemExit("Профиль Anki не найден. Открой Anki один раз (создастся профиль), закрой его и запусти update.bat снова.")
    path = max(found, key=lambda p: p.stat().st_mtime)      # several profiles: the one used last
    print("профиль Anki:", path.parent.name)
    return path


def backup(path: Path) -> Path:
    bdir = ROOT / "backups"
    bdir.mkdir(exist_ok=True)
    dest = bdir / f"collection-{time.strftime('%Y%m%d-%H%M%S')}.anki2"
    shutil.copy2(path, dest)
    for ext in ("-wal", "-shm"):
        side = Path(str(path) + ext)
        if side.exists():
            shutil.copy2(side, Path(str(dest) + ext))
    for o in sorted(bdir.glob("collection-*.anki2"))[:-KEEP_BACKUPS]:
        for f in (o, Path(str(o) + "-wal"), Path(str(o) + "-shm")):
            f.unlink(missing_ok=True)
    return dest


def studied(col) -> dict:
    rows = col.db.all("select id, type, queue, ivl, reps, lapses, due from cards where type != 0")
    return {r[0]: tuple(r[1:]) for r in rows}


def ensure_preset(col, did) -> None:
    conf = col.decks.config_dict_for_deck_id(did)
    if conf["name"] == PRESET:
        return
    existing = next((c for c in col.decks.all_config() if c["name"] == PRESET), None)
    if existing is None:
        c = col.decks.get_config(col.decks.add_config_returning_id(PRESET, clone_from=conf))
        c["new"]["perDay"] = SETTINGS["new_per_day"]
        c["new"]["delays"] = SETTINGS["learning_steps"]
        c["new"]["bury"] = False          # the RU→RO card of a word comes later in the same lesson
        c["rev"]["perDay"] = 9999
        c["rev"]["bury"] = True
        c["lapse"]["delays"] = SETTINGS["relearning_steps"]
        c["lapse"]["leechAction"] = 1
        c["desiredRetention"] = SETTINGS["retention"]
        col.decks.update_config(c)
        existing = c
    deck = col.decks.get(did)
    deck["conf"] = existing["id"]
    col.decks.save(deck)
    print(f"настройки колоды: свой пресет «{PRESET}» ({SETTINGS['new_per_day']} новых карточек в день)")


def order_key(card) -> str:
    return card.note()["Sort"]                             # "LL-P-III": lesson, Khorikov phase, item


def apply_to(col) -> str:
    """Import the lessons into an open collection (from apply() or from the add-on inside Anki); returns a report."""
    msgs = []

    def say(*a):
        msgs.append(" ".join(str(x) for x in a))

    if not APKG.exists():
        raise SystemExit("Сначала собери колоду: python build_lessons.py")
    before = studied(col)
    col.import_anki_package(ImportAnkiPackageRequest(
        package_path=str(APKG),
        options=ImportAnkiPackageOptions(with_scheduling=False, merge_notetypes=True,
                                         update_notes=UPDATE_ALWAYS, update_notetypes=UPDATE_ALWAYS)))
    did = col.decks.id_for_name(DECK)
    q = " or ".join(f'"note:{m}"' for m in MODELS)
    cids = list(col.find_cards(q))
    col.set_deck(cids, did)
    ensure_preset(col, did)
    new = [col.get_card(c) for c in col.find_cards(f"({q}) is:new")]
    new.sort(key=order_key)
    col.sched.reposition_new_cards([c.id for c in new], starting_from=0, step_size=1,
                                   randomize=False, shift_existing=False)
    after = studied(col)
    changed = [c for c in before if before[c] != after.get(c)]
    assert not changed, f"прогресс изменился у {len(changed)} карточек!"
    lessons = sorted({c.note()["Lesson"] for c in new})
    say(f"колода «{DECK}»: {len(cids)} карточек, новых {len(new)}, уроки {', '.join(lessons)}; "
          f"прогресс всех колод не изменился ({len(before)} изученных карточек)")
    return chr(10).join(msgs)


def apply(path: Path) -> None:
    if not APKG.exists():
        raise SystemExit("Сначала собери колоду: python build_lessons.py")
    print("резервная копия:", backup(path))
    col = Collection(str(path))
    try:
        print(apply_to(col))
    finally:
        col.close()


if __name__ == "__main__":
    if anki_running():
        raise SystemExit("Anki запущен — закрой его (и в трее тоже) и запусти update.bat снова.")
    apply(Path(sys.argv[1]) if len(sys.argv) > 1 else find_collection())
