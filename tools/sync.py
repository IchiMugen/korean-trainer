"""Sync the Anki collection with AnkiWeb, media included (Anki must be closed).

    python tools/sync.py

Uses the profile's own AnkiWeb login (prefs21.db); stops if a full sync would be needed (that is a decision
for the owner: which side wins).
"""
import os
import pickle
import sqlite3
import sys
import time

from anki.collection import Collection
from anki.sync_pb2 import SyncAuth

base = os.path.join(os.environ["APPDATA"], "Anki2")
profiles = [p for p in os.listdir(base) if os.path.exists(os.path.join(base, p, "collection.anki2"))]
if len(profiles) != 1:
    raise SystemExit(f"профилей: {profiles}")
prof = profiles[0]
row = sqlite3.connect(os.path.join(base, "prefs21.db")).execute(
    "select cast(data as blob) from profiles where name=?", (prof,)).fetchone()
d = pickle.loads(row[0])
if not d.get("syncKey"):
    print("AnkiWeb в этом профиле не подключён — синхронизация пропущена"); sys.exit(0)
auth = SyncAuth(hkey=d["syncKey"], endpoint=d.get("currentSyncUrl") or None)
col = Collection(os.path.join(base, prof, "collection.anki2"))
try:
    st = col.sync_status(auth)
    if "FULL" in str(st):
        print("нужна полная синхронизация — решает владелец, ничего не делаю"); sys.exit(2)
    out = col.sync_collection(auth, True)
    print("коллекция синхронизирована", out.required)
    col.sync_media(auth)
    for _ in range(600):
        time.sleep(1)
        s = col.media_sync_status()
        if not s.active:
            break
    print("медиа синхронизированы:", s.progress.added, s.progress.removed, s.progress.checked)
finally:
    col.close()
