"""Hangul: syllable blocks <-> letters, Russian transcription (as it is pronounced), letter coverage, trap spellings.

The deck teaches reading letter by letter, so every Korean text of a lesson may use only the letters of that lesson
and of the earlier ones (check_letters). The transcription is generated from the spelling with the sound rules
of the starter course (voicing, linking, final consonants, nasalization, tense consonants), never typed by hand.
"""
from __future__ import annotations

import hashlib
import re

CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"
JUNG = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"
JONG = ["", "ㄱ", "ㄲ", "ㄳ", "ㄴ", "ㄵ", "ㄶ", "ㄷ", "ㄹ", "ㄺ", "ㄻ", "ㄼ", "ㄽ", "ㄾ", "ㄿ", "ㅀ", "ㅁ", "ㅂ", "ㅄ", "ㅅ",
        "ㅆ", "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"]


def is_syl(ch: str) -> bool:
    return 0xAC00 <= ord(ch) <= 0xD7A3


def split(ch: str) -> tuple[str, str, str]:
    i = ord(ch) - 0xAC00
    return CHO[i // 588], JUNG[(i % 588) // 28], JONG[i % 28]


def join(c: str, v: str, f: str = "") -> str:
    return chr(0xAC00 + (CHO.index(c) * 21 + JUNG.index(v)) * 28 + JONG.index(f))


def letters(text: str) -> list[tuple[str, str]]:
    """[(letter, role)] role: 'c' initial consonant (ㅇ as a silent holder is skipped), 'v' vowel, 'f' final."""
    out = []
    for ch in text:
        if is_syl(ch):
            c, v, f = split(ch)
            if c != "ㅇ":
                out.append((c, "c"))
            out.append((v, "v"))
            if f:
                out.append((f, "f"))
    return out


# ---------- transcription ----------
VOICED = {"ㄱ": "г", "ㄷ": "д", "ㅂ": "б", "ㅈ": "дж"}
PLAIN = {"ㄱ": "к", "ㄲ": "кк", "ㄴ": "н", "ㄷ": "т", "ㄸ": "тт", "ㄹ": "р", "ㅁ": "м", "ㅂ": "п", "ㅃ": "пп", "ㅅ": "с",
         "ㅆ": "сс", "ㅇ": "", "ㅈ": "ч", "ㅉ": "чч", "ㅊ": "чх", "ㅋ": "кх", "ㅌ": "тх", "ㅍ": "пх", "ㅎ": "х"}
# vowel after a consonant / at the start of a syllable (silent ㅇ)
V_AFTER = {"ㅏ": "а", "ㅐ": "э", "ㅑ": "я", "ㅒ": "йэ", "ㅓ": "ŏ", "ㅔ": "е", "ㅕ": "ьŏ", "ㅖ": "е", "ㅗ": "о", "ㅘ": "ва",
           "ㅙ": "вэ", "ㅚ": "вэ", "ㅛ": "ё", "ㅜ": "у", "ㅝ": "вŏ", "ㅞ": "ве", "ㅟ": "ви", "ㅠ": "ю", "ㅡ": "ы", "ㅢ": "и", "ㅣ": "и"}
V_ALONE = dict(V_AFTER, **{"ㅔ": "э", "ㅕ": "йŏ", "ㅖ": "йе", "ㅢ": "ый"})
FINAL = {"ㄱ": "к", "ㄴ": "н", "ㄷ": "т", "ㄹ": "ль", "ㅁ": "м", "ㅂ": "п", "ㅇ": "нг"}
NEUTRAL = {"ㄲ": "ㄱ", "ㅋ": "ㄱ", "ㅅ": "ㄷ", "ㅆ": "ㄷ", "ㅈ": "ㄷ", "ㅊ": "ㄷ", "ㅌ": "ㄷ", "ㅎ": "ㄷ", "ㅍ": "ㅂ"}
TENSE = {"ㄱ": "ㄲ", "ㄷ": "ㄸ", "ㅂ": "ㅃ", "ㅅ": "ㅆ", "ㅈ": "ㅉ"}
ASPIRATE = {"ㄱ": "ㅋ", "ㄷ": "ㅌ", "ㅂ": "ㅍ"}
NASAL = {"ㄱ": "ㅇ", "ㄷ": "ㄴ", "ㅂ": "ㅁ"}
SONOR = {"", "ㄴ", "ㄹ", "ㅁ", "ㅇ"}


def _sound_word(sy: list[list[str]]) -> list[list[str]]:
    """Pronunciation of one word: [cho, jung, jong] per syllable, rules applied left to right."""
    sy = [list(s) for s in sy]
    for i, s in enumerate(sy):
        nxt = sy[i + 1] if i + 1 < len(sy) else None
        if nxt and s[2] and nxt[0] == "ㅇ":                 # linking: 한국어 [한구거]; final ㅎ is silent: 좋아 [조아]
            if s[2] != "ㅇ":
                nxt[0] = s[2] if s[2] != "ㅎ" else "ㅇ"
                s[2] = ""
            continue
        s[2] = NEUTRAL.get(s[2], s[2])                      # ㅅ ㅈ ㅊ ㅌ ㅎ ㅆ -> ㄷ, ㅋ ㄲ -> ㄱ, ㅍ -> ㅂ
        if not nxt:
            continue
        if s[2] in ASPIRATE and nxt[0] == "ㅎ":             # 축하 [추카]
            nxt[0], s[2] = ASPIRATE[s[2]], ""
        elif s[2] in NASAL and nxt[0] in "ㄴㅁ":            # 합니다 [함니다]
            s[2] = NASAL[s[2]]
        elif s[2] in "ㄱㄷㅂ" and s[2] and nxt[0] in TENSE:  # 학교 [학꾜]
            nxt[0] = TENSE[nxt[0]]
        elif (s[2], nxt[0]) in (("ㄴ", "ㄹ"), ("ㄹ", "ㄴ")):  # 설날 [설랄]
            s[2] = nxt[0] = "ㄹ"
    return sy


def _render_word(sy: list[list[str]]) -> str:
    out = ""
    for i, (c, v, f) in enumerate(sy):
        prev = sy[i - 1] if i else None
        if c == "ㅇ":
            if i and v in ("ㅢ", "ㅖ"):                       # 회의 [хвэи], 뭐예요 [мвŏэё]: inside a word
                out += {"ㅢ": "и", "ㅖ": "э"}[v]
            else:
                out += V_ALONE[v]
        else:
            if c == "ㄹ" and prev and prev[2] == "ㄹ":
                cons = "л"
            elif c in "ㄲㄸㅃㅆㅉ" and prev and prev[2] in ("ㄱ", "ㄷ", "ㅂ"):   # 학교 [хаккё]: the final already doubles it
                cons = PLAIN[c][: len(PLAIN[c]) // 2]
            elif c in VOICED and prev and prev[2] in SONOR:
                cons = VOICED[c]
            else:
                cons = PLAIN[c]
            vow = V_AFTER[v]
            if c == "ㅅ" and v == "ㅣ":                                 # 시 [ши]
                cons = "ш"
            if c in "ㅅㅆㅈㅉㅊ" and v in "ㅑㅕㅛㅠ":                 # 셔 [шŏ], 져 [джŏ]: no й after these
                vow = {"ㅑ": "а", "ㅕ": "ŏ", "ㅛ": "о", "ㅠ": "у"}[v]
                if c == "ㅅ":
                    cons = "ш"
            out += cons + vow
        if f:
            nxt = sy[i + 1] if i + 1 < len(sy) else None
            out += "л" if f == "ㄹ" and nxt and nxt[0] == "ㄹ" else FINAL.get(f, "?")
    return out


def transcribe(text: str) -> str:
    """'한국어' -> 'хангугŏ'. Spaces and punctuation are kept; sound rules work inside a word."""
    res, word = [], []
    for ch in text + " ":
        if is_syl(ch):
            word.append(list(split(ch)))
            continue
        if word:
            res.append(_render_word(_sound_word(word)))
            word = []
        res.append(ch)
    return "".join(res).strip()


# ---------- letter coverage ----------
def check_letters(text: str, known: set[str], finals: set[str]) -> list[str]:
    """Letters of the text the learner has not met yet (finals are allowed only from the final-consonant lessons)."""
    bad = []
    for l, role in letters(text):
        if role == "f":
            if l not in finals:
                bad.append(f"{l} в конце слога")
        elif l not in known:
            bad.append(l)
    return sorted(set(bad))


# ---------- trap spellings: one letter swapped for a look-alike or sound-alike ----------
CONFUSE = [
    "ㅏㅓ", "ㅗㅜ", "ㅓㅗ", "ㅜㅡ", "ㅑㅕ", "ㅛㅠ", "ㅕㅛ", "ㅐㅔ", "ㅘㅝ", "ㅚㅟ", "ㅢㅡ", "ㅙㅞ", "ㅐㅏ", "ㅔㅓ", "ㅣㅢ",
    "ㄱㅋㄲ", "ㄷㅌㄸ", "ㅂㅍㅃ", "ㅈㅊㅉ", "ㅅㅆ", "ㄴㄷ", "ㅁㅂ", "ㅇㅎ", "ㅈㅅ", "ㄱㄴ", "ㄹㄷ",
]


def _alts(l: str, known: set[str]) -> list[str]:
    out = []
    for g in CONFUSE:
        if l in g:
            out += [x for x in g if x != l and x in known and x not in out]
    return out


def trap_spellings(word: str, known: set[str], finals: set[str], n: int = 6) -> list[str]:
    """Spellings that differ from the word by one letter (only letters the learner already knows)."""
    out = []
    syls = list(word)
    for i, ch in enumerate(syls):
        if not is_syl(ch):
            continue
        c, v, f = split(ch)
        cands = [(x, v, f) for x in _alts(c, known) if c != "ㅇ" or x == "ㅎ"]
        cands += [(c, x, f) for x in _alts(v, known)]
        cands += [(c, v, x) for x in _alts(f, finals)] if f else []
        for cc, vv, ff in cands:
            if cc not in CHO or vv not in JUNG or ff not in JONG:
                continue
            w = "".join(syls[:i]) + join(cc, vv, ff) + "".join(syls[i + 1:])
            if w != word and w not in out:
                out.append(w)
    # stable order, varied positions: sort by a hash of the spelling
    out.sort(key=lambda w: hashlib.sha1(w.encode()).hexdigest())
    return out[:n]


def trap_readings(word: str, known: set[str], finals: set[str], n: int = 6) -> list[str]:
    right = transcribe(word)
    out = []
    for w in trap_spellings(word, known, finals, 20):
        t = transcribe(w)
        if t != right and t not in out:
            out.append(t)
    return out[:n]


if __name__ == "__main__":
    import sys
    for w in sys.argv[1:] or ["아이", "어머니", "고기", "아버지", "한국어", "학교", "감사합니다", "안녕하세요", "시계", "의사",
                              "회의", "젓가락", "선생님", "할머니", "음악", "부엌", "꽃", "저는 학생이에요", "씨", "셔츠"]:
        print(w, transcribe(w))
