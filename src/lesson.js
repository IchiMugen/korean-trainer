/* Language Trainer — lesson card UI (Khorikov method), the same system as English Trainer.
 * One engine for every language deck: the language comes from window.LT (built by build_lessons.py):
 *   LT.lang ('ro'), LT.to ('по-румынски'), LT.letters ('ăâîșț'), LT.sets (closed choices: [['un','o']]),
 *   LT.words [[ro, ru, gender, lesson]], LT.patterns [[ro, ru, lesson]], LT.reading [[ro, how, lesson]].
 *   LT.noType: never ask to type (a script the learner has no keyboard for: Korean) — reviews build from tiles;
 *   LT.tiles = 'syllables': a word is built from its syllables (no spaces). Traps made by the builder:
 *   reading cards — the Answer field ('a|b|c' wrong readings), word cards — the Traps field (wrong spellings).
 * Flow as in English Trainer: the front is the exercise; after the answer the card flips and the back shows
 * the same picture with the result and the grade buttons (Anki's own grading):
 *   Desktop:   pycmd('ans') / pycmd('easeN');  AnkiDroid: JS API ankiShowAnswer() / ankiAnswerEaseN().
 * Card kinds (lesson order by Khorikov): theory → reading → word RO→RU → pattern → exercise → word RU→RO →
 * translation → text. The exercise depends on the card state: first meetings — choice / build from words,
 * reviews — typing (with the language's special letters).
 */
(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  var root = document.getElementById('et-root');
  if (!root) return;
  var C = ETCore, esc = C.esc, LT = window.LT || {};
  var LANG = LT.lang || 'ro', TO = LT.to || 'на языке урока';
  var SIDE = root.getAttribute('data-side'), MODEL = root.getAttribute('data-model'), DIR = root.getAttribute('data-dir');

  /* ---------- fields ---------- */
  function fhtml(n) { var el = document.querySelector('#lt-data [data-f="' + n + '"]'); return el ? el.innerHTML.trim() : ''; }
  function htmlToText(h) { var d = document.createElement('div'); d.innerHTML = h; return d.textContent || ''; }
  function ftext(n) { return C.clean(htmlToText(fhtml(n))); }
  var SORT = ftext('sort'), LESSON = +ftext('lesson') || 0;
  var PHASE = +(SORT.split('-')[1] || 0);
  var KIND = MODEL === 'word' ? (DIR === 'ru-ro' ? 'word_ru' : 'word_ro')
    : ({ 1: 'theory', 2: 'reading', 4: 'pattern', 5: 'exercise', 7: 'exercise', 8: 'text' })[PHASE] || 'exercise';
  var RO = ftext('ro'), RU = ftext('ru'), GRAM = ftext('gram'), NOTE = fhtml('note');
  var TASK = fhtml('body'), TITLE = ftext('title'), ANSWER = ftext('answer'), BACK = fhtml('back'), LABEL = ftext('kind');
  var SRC = ftext('source');
  var EX = ftext('ex'), EXRU = ftext('exru');
  var TRAPLIST = ftext('traps').split('|').map(C.clean).filter(Boolean);
  var TYPE_OK = !LT.noType, SYL = LT.tiles === 'syllables';

  /* ---------- text helpers ---------- */
  function fold(s) {   // compare answers: case, cedilla/comma letters, punctuation, dashes
    return C.clean(String(s || '').toLowerCase().replace(/ş/g, 'ș').replace(/ţ/g, 'ț')
      .replace(/[.,!?;:()\[\]…"«»“”—–-]/g, ' '));
  }
  function bare(s) {   // without diacritics
    return fold(s).normalize('NFD').replace(/[̀-ͯ]/g, '');
  }
  function tokens(s) { return C.clean(String(s).replace(/[—–]/g, ' ')).split(' ').filter(function (w) { return w && /[^.,!?;:]/.test(w); }); }
  function plainTok(w) { return w.replace(/^[«"“(]+|[.,!?;:»"”)]+$/g, ''); }
  function lessonOk(l) { return l <= LESSON; }

  /* ---------- storage front -> back (Desktop: same window; AnkiDroid: sessionStorage) ---------- */
  var KEY = 'lt:' + SORT + ':' + DIR;
  window.__lt = window.__lt || {};
  function ssGet() {
    var v = null;
    try { v = JSON.parse(window.sessionStorage.getItem(KEY) || 'null'); } catch (e) {}
    v = v || window.__lt[KEY] || null;
    if (v && Date.now() - (v.t || 0) > 30 * 60 * 1000) return null;
    return v;
  }
  function ssSet(v) { v.t = Date.now(); window.__lt[KEY] = v; try { window.sessionStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} }

  /* ---------- host ---------- */
  var AD = null;
  function ankiDroid() {
    if (AD !== null) return AD;
    AD = false;
    try { if (typeof AnkiDroidJS === 'function') AD = new AnkiDroidJS({ version: '0.0.3', developer: 'Language Trainer card template' }); } catch (e) { AD = false; }
    return AD;
  }
  function host() {
    if (typeof window.pycmd === 'function') return 'desktop';
    var html = document.documentElement;
    if ((html && html.classList && html.classList.contains('android')) || /AnkiDroid/i.test(navigator.userAgent || '') || ankiDroid()) return 'ankidroid';
    return null;
  }
  function signal(n) { try { window.location.href = 'signal:' + n; } catch (e) {} }
  function adCall(m, sig) {
    var api = ankiDroid();
    if (!api || typeof api[m] !== 'function') { signal(sig); return; }
    try {
      var p = api[m]();
      if (p && typeof p.then === 'function') p.then(function (r) { if (r && r.success === false) signal(sig); }, function () { signal(sig); });
    } catch (e) { signal(sig); }
  }
  function flip() { var h = host(); if (h === 'desktop') window.pycmd('ans'); else if (h === 'ankidroid') adCall('ankiShowAnswer', 'show_answer'); }
  var graded = false;
  function grade(ease) {
    if (graded) return;
    graded = true;
    var st = ssGet(); if (st) { st.graded = true; ssSet(st); }
    root.classList.add('is-leaving');
    var h = host();
    if (h === 'desktop') window.pycmd('ease' + ease);
    else if (h === 'ankidroid') adCall('ankiAnswerEase' + ease, 'answer_ease' + ease);
  }
  function cardInfo(cb) {
    if (window.ET_CARD) { cb(window.ET_CARD); return; }
    var api = host() === 'ankidroid' ? ankiDroid() : null;
    if (!api || typeof api.ankiGetCardType !== 'function') { cb(null); return; }
    var done = false;
    function once(v) { if (!done) { done = true; cb(v); } }
    function val(r) { return r && typeof r === 'object' && 'value' in r ? r.value : r; }
    setTimeout(function () { once(null); }, 600);
    try {
      var t = api.ankiGetCardType(), i = api.ankiGetCardInterval();
      if (t && typeof t.then === 'function') Promise.all([t, i]).then(function (r) { once({ type: +val(r[0]), ivl: +val(r[1]) }); }, function () { once(null); });
      else once({ type: +val(t), ivl: +val(i) });
    } catch (e) { once(null); }
  }

  /* ---------- small UI pieces ---------- */
  var IC = {
    ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    bad: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    skip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 7v6M12 17h.01"/></svg>'
  };
  function each(sel, fn) { Array.prototype.forEach.call(root.querySelectorAll(sel), fn); }
  function chip(t) { return '<span class="et-chip">' + t + '</span>'; }
  var CHIP = { theory: 'ПРАВИЛО', reading: 'ЧТЕНИЕ', word_ro: (LANG.toUpperCase()) + ' <i>→</i> RU', word_ru: 'RU <i>→</i> ' + LANG.toUpperCase(),
    pattern: 'ОБРАЗЕЦ', exercise: 'УПРАЖНЕНИЕ', text: 'ТЕКСТ' };
  function head(label) {
    return '<section class="et-glass et-prompt et-in"><div class="et-label">' + chip('УРОК ' + LESSON) + ' ' + chip(CHIP[KIND] || '') +
      ' ' + esc(label) + (document.getElementById('lt-ref') ? REFBTN : '') + '</div>';
  }

  /* ---------- reference: the rules of every lesson up to this one (📖 on the card) ---------- */
  var REFBTN = '<button type="button" class="lt-refbtn" title="Справочник: правила уроков">📖</button>';
  function openRef() {
    var src = document.getElementById('lt-ref');
    if (!src || document.querySelector('.lt-ref-ov')) return;
    var ov = document.createElement('div');
    ov.className = 'lt-ref-ov';
    ov.innerHTML = '<div class="lt-ref-bar"><b>Справочник</b><button type="button" class="lt-ref-x" title="Закрыть">✕</button></div>' +
      '<div class="lt-ref-body">' + src.innerHTML + '</div>';
    Array.prototype.forEach.call(ov.querySelectorAll('.lt-ref-lesson'), function (sec) {
      if (+sec.getAttribute('data-lesson') > LESSON) sec.parentNode.removeChild(sec);   // only what has been reached
    });
    document.body.appendChild(ov);
    var cur = ov.querySelector('[data-lesson="' + LESSON + '"]');
    if (cur) ov.querySelector('.lt-ref-body').scrollTop = cur.offsetTop - 44;
  }
  if (!window.__ltRefBound) {
    window.__ltRefBound = true;
    document.addEventListener('click', function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      if (t.closest('.lt-refbtn')) { ev.preventDefault(); ev.stopPropagation(); openRef(); return; }
      if (t.closest('.lt-ref-x')) { ev.preventDefault(); ev.stopPropagation(); var o = document.querySelector('.lt-ref-ov'); if (o) o.parentNode.removeChild(o); return; }
      if (t.closest('.lt-ref-ov')) ev.stopPropagation();   // reading the reference never answers the card
    }, true);
    document.addEventListener('keydown', function (ev) {
      var o = document.querySelector('.lt-ref-ov');
      if (o && ev.key === 'Escape') { ev.stopPropagation(); o.parentNode.removeChild(o); }
    }, true);
  }
  function mountAudio() {
    var src = document.getElementById('et-audio-src'), slot = document.getElementById('lt-audio');
    if (src && slot) while (src.firstChild) slot.appendChild(src.firstChild);
    var xs = document.getElementById('lt-exaudio-src'), xslot = document.getElementById('lt-exaudio');
    if (xs && xslot) { while (xs.firstChild) xslot.appendChild(xs.firstChild); xs.hidden = false; }
  }
  var AUDIO_SLOT = '<div class="et-audio-slot" id="lt-audio"></div>';
  function section(title, body) {
    return '<section class="et-glass et-section et-in">' + (title ? '<h4>' + title + '</h4>' : '') + body + '</section>';
  }
  function resHtml(kind, title, body) {
    return '<div class="et-res et-res-' + kind + ' et-in"><div class="et-res-head"><span class="et-res-ico">' + IC[kind] +
      '</span><span class="et-res-title">' + title + '</span></div>' + (body || '') + '</div>';
  }
  function diffHtml(typed, expected) {
    var d = C.diff(typed, expected);
    function row(tag, cells, cls) {
      var h = '';
      cells.forEach(function (c) { var ch = c[0] === ' ' ? '&nbsp;' : esc(c[0]); h += c[1] ? ch : '<span class="' + cls + '">' + ch + '</span>'; });
      return '<div class="et-diff-row"><span class="et-diff-tag">' + tag + '</span><span class="et-diff-txt">' + h + '</span></div>';
    }
    return '<div class="et-diff">' + row('Ты', d.typed, 'd-bad') + row('Верно', d.expected, 'd-miss') + '</div>';
  }
  function actionsHtml(btns) {
    if (!host()) return '<div class="et-flip-hint">Оцени себя кнопками Anki внизу</div>';
    return '<div class="et-actions">' + btns.map(function (b) {
      return '<button type="button" class="et-btn ' + (b.primary ? 'et-btn-primary' : 'et-btn-ghost') + '" data-ease="' + b.ease + '">' + b.label + '</button>';
    }).join('') + '</div>';
  }
  function optionsHtml(opts, chosen) {
    return '<div class="et-options">' + opts.map(function (o, i) {
      var cls = 'et-opt', key = String(i + 1);
      if (chosen >= 0) {
        if (o.ok) { cls += ' is-correct'; key = IC.ok; } else if (i === chosen) { cls += ' is-wrong'; key = IC.bad; } else cls += ' is-dim';
      }
      return '<button type="button" class="' + cls + '" style="animation-delay:' + (i * 45) + 'ms"' + (chosen >= 0 ? ' disabled' : '') +
        '><span class="et-opt-key">' + key + '</span><span class="et-opt-text">' + esc(o.text) + '</span></button>';
    }).join('') + '</div>';
  }
  function lettersHtml() {
    return (LT.letters ? '<div class="lt-letters">' + LT.letters.split('').map(function (c) {
      return '<button type="button" data-ch="' + c + '" tabindex="-1">' + c + '</button>'; }).join('') + '</div>' : '');
  }
  function typeHtml(value, cls, done, ph) {
    return '<div class="et-glass et-type et-in"><input id="et-input" type="text" class="et-input' + (cls ? ' ' + cls : '') + '" lang="' + LANG + '"' +
      ' autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" enterkeyhint="done" placeholder="' + esc(ph || ('Напиши ' + TO + '…')) + '"' +
      ' value="' + esc(value || '') + '"' + (done ? ' readonly' : '') + '>' + (done ? '' : lettersHtml()) +
      '<div class="et-row"><button type="button" class="et-btn et-btn-primary" id="et-check"' + (done ? ' disabled' : '') + '>Проверить</button>' +
      '<button type="button" class="et-btn et-btn-ghost" id="et-skip"' + (done ? ' disabled' : '') + '>Не знаю</button></div></div>';
  }
  function bindLetters(input) {
    each('.lt-letters button', function (b) {
      b.addEventListener('mousedown', function (e) { e.preventDefault(); });
      b.addEventListener('click', function (e) {
        e.preventDefault();
        var c = b.getAttribute('data-ch'), s = input.selectionStart == null ? input.value.length : input.selectionStart, en = input.selectionEnd == null ? s : input.selectionEnd;
        input.value = input.value.slice(0, s) + c + input.value.slice(en);
        input.focus();
        input.selectionStart = input.selectionEnd = s + c.length;
      });
    });
  }
  // Desktop: keep Enter/Space/digits inside the card (Anki would show the answer / grade Good itself)
  function keyTrap(onKey) {
    if (host() !== 'desktop') return;
    var t = document.createElement('input');
    t.className = 'et-keytrap'; t.setAttribute('aria-hidden', 'true'); t.setAttribute('tabindex', '-1');
    root.appendChild(t);
    t.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (onKey(e.key)) { e.preventDefault(); e.stopPropagation(); }
    });
    function refocus() { try { if (document.body.contains(t) && document.activeElement !== document.getElementById('et-input')) t.focus({ preventScroll: true }); } catch (e) {} }
    t.addEventListener('blur', function () { setTimeout(refocus, 0); });
    setTimeout(refocus, 30);
  }

  /* ---------- pools for options ---------- */
  var WORDS = (LT.words || []).filter(function (w) { return lessonOk(w[3]); });
  var PATS = (LT.patterns || []).filter(function (p) { return lessonOk(p[2]); });
  function pick(list, n) { return C.shuffle(list).slice(0, n); }
  function uniq(list, not) {
    var seen = {}, out = [];
    (not || []).forEach(function (x) { seen[fold(x)] = 1; });
    list.forEach(function (x) { var k = fold(x); if (k && !seen[k]) { seen[k] = 1; out.push(x); } });
    return out;
  }
  function choiceOpts(correct, wrongs) {
    var opts = [{ text: correct, ok: true }];
    uniq(wrongs, [correct]).slice(0, 3).forEach(function (w) { opts.push({ text: w, ok: false }); });
    return C.shuffle(opts);
  }
  var ARTS = (LT.sets && LT.sets[0]) || [];
  function swapArticle(ro) {
    var m = ro.split(' ');
    if (m.length < 2 || ARTS.indexOf(m[0]) < 0) return null;
    var other = ARTS.filter(function (a) { return a !== m[0]; })[0];
    return other ? other + ' ' + m.slice(1).join(' ') : null;
  }
  function wclass(ro) { return /^a(-și)? \S/.test(ro) ? 'v' : isNoun(ro) ? 'n' : 'x'; }
  // the word inside its example: tokens starting like the word (fac/făcut for a face is not found — then no mark)
  function markEx(ex) {
    var w = RO.replace(/^(a(-și)? (se )?|un |o )/, '').split(' ')[0];
    var stem = fold(w); stem = bare(stem).slice(0, Math.max(3, stem.length - 2));
    return esc(ex).replace(/[A-Za-zĂÂÎȘȚăâîșțşţ]+/g, function (t) { return stem && bare(t).indexOf(stem) === 0 ? '<mark>' + t + '</mark>' : t; });
  }
  function exHtml(withRu) {
    if (!EX) return '';
    return '<div class="et-hint" lang="' + LANG + '">' + markEx(EX) + '</div>' + (withRu && EXRU ? '<div class="lt-sub">' + esc(EXRU) + '</div>' : '');
  }
  function isNoun(ro) { return ARTS.indexOf(ro.split(' ')[0]) >= 0 && ro.split(' ').length > 1; }
  // reading: wrong transcriptions made by the typical mistakes of a Russian reader
  var TRAPS = [['ч', 'к'], ['ч', 'ц'], ['дж', 'г'], ['к', 'ч'], ['ц', 'т'], ['ш', 'с'], ['ы', 'а'], ['ы', 'и'], ['э', 'а'],
    ['ь', 'и'], ['я', 'еа'], ['оа', 'о'], ['кь', 'х'], ['йе', 'е'], ['е', 'йе'], ['ий', 'ии'], ['ч', 'с'], ['ы́', 'а́'], ['э', 'ы']];
  function readingOpts(how) {
    var w = [];
    var given = ANSWER.split('|').map(C.clean).filter(Boolean);
    if (given.length) return choiceOpts(how, C.shuffle(given).concat(pick((LT.reading || []).map(function (r) { return r[1]; }), 3)));
    TRAPS.forEach(function (p) { if (how.indexOf(p[0]) >= 0) w.push(how.replace(p[0], p[1])); });
    var others = (LT.reading || []).map(function (r) { return r[1]; });
    return choiceOpts(how, C.shuffle(w).concat(pick(others, 3)));
  }
  function setOf(ans) {
    var a = fold(ans);
    var sets = LT.sets || [];
    for (var i = 0; i < sets.length; i++) if (sets[i].some(function (x) { return fold(x) === a; })) return sets[i];
    return null;
  }
  /* ---------- Hangul: the word constructor (letters snap into syllable blocks while you tap them) ---------- */
  var CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
  var JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
  function jamo(word) {   // 나무 -> [ㄴ, ㅏ, ㅁ, ㅜ]
    var out = [];
    Array.prototype.forEach.call(String(word), function (ch) {
      var c = ch.charCodeAt(0) - 0xAC00;
      if (c < 0 || c > 11171) return;
      out.push(CHO[Math.floor(c / 588)], JUNG[Math.floor((c % 588) / 28)]);
      if (c % 28) out.push(JONG[c % 28]);
    });
    return out;
  }
  function compose(seq) {   // [ㄴ, ㅏ, ㅁ, ㅜ] -> 나무 (as a Korean keyboard does it)
    var out = '', i = 0, isV = function (x) { return x && JUNG.indexOf(x) >= 0; };
    while (i < seq.length) {
      var c = seq[i];
      if (CHO.indexOf(c) >= 0 && isV(seq[i + 1])) {
        var v = seq[i + 1], f = '';
        i += 2;
        if (seq[i] && JONG.indexOf(seq[i]) > 0 && !isV(seq[i + 1])) { f = seq[i]; i++; }
        out += String.fromCharCode(0xAC00 + (CHO.indexOf(c) * 21 + JUNG.indexOf(v)) * 28 + JONG.indexOf(f));
      } else { out += c; i++; }
    }
    return out;
  }
  function jamoBank(answer) {
    var own = jamo(answer), have = {};
    own.forEach(function (x) { have[x] = 1; });
    var alt = [];
    TRAPLIST.forEach(function (t) { jamo(t).forEach(function (x) { if (!have[x] && alt.indexOf(x) < 0) alt.push(x); }); });
    return C.shuffle(own.concat(alt.slice(0, own.length > 4 ? 3 : 2)));
  }
  function sylls(s) { return Array.prototype.filter.call(String(s), function (ch) { return /[가-힣]/.test(ch); }); }
  function bankFor(answer) {
    if (SYL && tokens(answer).length === 1) {   // one word: build it from syllables + look-alike syllables of the traps
      var own = sylls(answer), have = {};
      own.forEach(function (x) { have[x] = 1; });
      var alt = [];
      TRAPLIST.forEach(function (t) { sylls(t).forEach(function (x) { if (!have[x] && alt.indexOf(x) < 0) alt.push(x); }); });
      WORDS.forEach(function (w) { sylls(w[0]).forEach(function (x) { if (!have[x] && alt.indexOf(x) < 0) alt.push(x); }); });
      return C.shuffle(own.concat(alt.slice(0, 2), pick(alt.slice(2), own.length > 2 ? 2 : 1)));
    }
    var toks = tokens(answer).map(plainTok).filter(Boolean);
    var have = {}; toks.forEach(function (t) { have[fold(t)] = 1; });
    var extra = [];
    var set = setOf(toks[toks.length - 1] || '') || ARTS;
    set.forEach(function (a) { if (!have[fold(a)]) extra.push(a); });
    var pool = [];
    WORDS.concat(PATS.map(function (p) { return [p[0]]; })).forEach(function (w) {
      tokens(w[0]).map(plainTok).forEach(function (t) { if (t && !have[fold(t)] && !/^(un|o)$/i.test(t)) pool.push(t); });
    });
    extra = extra.slice(0, 1).concat(pick(uniq(pool), toks.length > 4 ? 3 : 2));
    return C.shuffle(toks.concat(extra));
  }

  /* ---------- the exercise of this card ---------- */
  // answer side data: what is shown as the correct answer, what typing must match
  function setup(info) {
    var t = info ? info.type : 0, ivl = info ? info.ivl || 0 : 0, review = t === 2;
    var K = { kind: KIND, mode: 'choice', label: '', prompt: '', answer: '', accept: [], opts: null, bank: null, ph: '' };
    if (KIND === 'theory') { K.mode = 'seen'; K.label = TITLE; return K; }
    if (KIND === 'text') { K.mode = 'text'; K.label = LABEL + (TITLE ? ': ' + TITLE : ''); return K; }
    if (KIND === 'reading') {
      var how = htmlToText((BACK.match(/class="?ru"?>([^<]*)</) || [])[1] || '');
      K.label = 'Как читается?'; K.prompt = '<div class="lt-big" lang="' + LANG + '">' + esc(ftext('body')) + '</div>';
      K.answer = how; K.opts = readingOpts(how); return K;
    }
    if (KIND === 'word_ro') {
      K.label = 'Что значит?';
      K.prompt = '<div class="lt-big" lang="' + LANG + '">' + esc(RO) + '</div>' + (GRAM ? '<div class="lt-sub">' + esc(GRAM) + '</div>' : '') + AUDIO_SLOT + exHtml(false);
      K.answer = RU; K.lang = 'ru';
      var same = WORDS.filter(function (w) { return w[0] !== RO && wclass(w[0]) === wclass(RO); }).map(function (w) { return w[1]; });
      K.opts = choiceOpts(RU, C.shuffle(same)); return K;
    }
    if (KIND === 'word_ru') {
      K.label = 'Как ' + TO + '?';
      K.prompt = '<div class="lt-big">' + esc(RU) + '</div>' + (isNoun(RO) ? '<div class="lt-sub">существительное — вместе с артиклем</div>'
        : wclass(RO) === 'v' ? '<div class="lt-sub">глагол — с a: a face</div>' : '') + (EXRU ? '<div class="et-hint">' + esc(EXRU) + '</div>' : '');
      K.answer = RO; K.accept = [RO];
      if (wclass(RO) === 'v') K.accept.push(RO.replace(/^a(-și)? /, ''));   // «face» for «a face» is right too
      if (review && (ivl >= 2 || !TYPE_OK)) {
        if (TYPE_OK) { K.mode = 'type'; return K; }
        if (SYL && tokens(RO).length === 1) { K.mode = 'jamo'; K.bank = jamoBank(RO); return K; }
        K.mode = 'bank'; K.bank = bankFor(RO); return K;
      }
      var sw = swapArticle(RO);
      var others = WORDS.filter(function (w) { return w[0] !== RO && wclass(w[0]) === wclass(RO); }).map(function (w) { return w[0]; });
      K.opts = choiceOpts(RO, (sw ? [sw] : []).concat(C.shuffle(TRAPLIST).slice(0, 2), C.shuffle(others))); return K;
    }
    if (KIND === 'pattern') {
      var ru = htmlToText(BACK), ro = ftext('body');
      if (!review) {
        K.label = 'Что значит?'; K.prompt = '<div class="lt-big" lang="' + LANG + '">' + esc(ro) + '</div>';
        K.answer = ru; K.lang = 'ru';
        K.opts = choiceOpts(ru, C.shuffle(PATS.filter(function (p) { return p[0] !== ro; }).map(function (p) { return p[1]; })));
        return K;
      }
      K.label = 'Скажи ' + TO; K.prompt = '<div class="lt-task">' + esc(ru) + '</div>';
      K.answer = ro; K.accept = [ro];
      if (ivl >= 10 && TYPE_OK) K.mode = 'type'; else { K.mode = 'bank'; K.bank = bankFor(ro); }
      return K;
    }
    // exercise / translation: the task of the lesson
    K.label = LABEL; K.prompt = '<div class="lt-task" lang="' + LANG + '">' + TASK + '</div>';
    // «A | B»: both answers are right; the first one is shown and built from tiles
    K.accept = ANSWER.split(' | ').map(C.clean).filter(Boolean);
    K.answer = K.accept[0] || ANSWER;
    var set = setOf(K.answer);
    if (set) {
      var right = set.filter(function (s) { return fold(s) === fold(K.answer); });
      var wrong = C.shuffle(set.filter(function (s) { return fold(s) !== fold(K.answer); })).slice(0, set.length > 5 ? 3 : set.length);
      K.opts = C.shuffle(right.concat(wrong)).map(function (s) { return { text: s, ok: fold(s) === fold(K.answer) }; });
      return K;
    }
    if (review && TYPE_OK) K.mode = 'type'; else { K.mode = 'bank'; K.bank = bankFor(K.answer); }
    return K;
  }

  function judge(given, K) {
    var g = fold(given);
    if (!g) return { status: 'empty' };
    for (var i = 0; i < K.accept.length; i++) {
      var a = K.accept[i];
      if (fold(a) === g) return { status: 'correct', expected: a };
      if (bare(a) === bare(given)) return { status: 'wrong', near: true, why: 'diacritics', expected: a };
      if (isNoun(a) && fold(a.split(' ').slice(1).join(' ')) === g) return { status: 'wrong', near: true, why: 'article', expected: a };
    }
    var e = K.accept[0], d = C.lev(g, fold(e));
    return { status: 'wrong', near: d <= (fold(e).length >= 8 ? 1 : 0) && d > 0, why: 'typo', expected: e };
  }

  /* =================== FRONT =================== */
  var K = null, answered = false;
  function finish(st, delay) {
    answered = true;
    st.mode = K.mode;
    ssSet(st);
    if (host()) setTimeout(flip, delay); else renderBack();
  }

  function renderFront() {
    var tok = window.__ltTok = (window.__ltTok || 0) + 1;
    cardInfo(function (info) {
      if (window.__ltTok !== tok) return;
      K = setup(info);
      ssSet({ status: 'pending', info: info || null });
      if (K.mode === 'seen') return frontTheory();
      if (K.mode === 'text') return frontText();
      root.innerHTML = head(K.label) + K.prompt + '</section><section id="et-ex" class="et-ex"></section>';
      mountAudio();
      var ex = document.getElementById('et-ex');
      if (K.mode === 'choice') frontChoice(ex);
      else if (K.mode === 'bank') frontBank(ex);
      else if (K.mode === 'jamo') frontJamo(ex);
      else frontType(ex);
    });
  }

  function frontTheory() {
    root.innerHTML = head(K.label) + '</section>' + section('', '<div class="lt-body">' + TASK + '</div>') +
      actionsHtml([{ ease: 3, label: 'Понятно', primary: true }]);
    function go() { if (!answered) finish({ status: 'seen' }, 0); }
    each('[data-ease]', function (b) { b.addEventListener('click', go); });
    keyTrap(function (k) { if (k === 'Enter' || k === ' ') { go(); return true; } return false; });
  }

  function textLines() {
    var ro = (TASK.match(/<p>([\s\S]*?)<\/p>/g) || []).map(function (p) { return p.replace(/<\/?p>/g, ''); });
    var ru = (BACK.match(/<p[^>]*>([\s\S]*?)<\/p>/g) || []).map(function (p) { return p.replace(/<\/?p[^>]*>/g, ''); });
    return ro.map(function (l, i) { return '<p lang="' + LANG + '">' + l + '<span class="lt-tr">' + (ru[i] || '') + '</span></p>'; }).join('');
  }
  function frontText() {
    root.innerHTML = head(K.label) + '</section>' +
      section('', '<div class="lt-text">' + textLines() + '</div><div class="et-muted" style="margin-top:8px">Прочитай вслух. Тап по строке — перевод.</div>') +
      actionsHtml([{ ease: 3, label: 'Послушать и проверить', primary: true }]);
    each('.lt-text p', function (p) { p.addEventListener('click', function () { p.classList.toggle('is-open'); }); });
    function go() { if (!answered) finish({ status: 'self' }, 0); }
    each('[data-ease]', function (b) { b.addEventListener('click', go); });
    keyTrap(function (k) { if (k === 'Enter' || k === ' ') { go(); return true; } return false; });
  }

  function frontChoice(ex) {
    ex.innerHTML = optionsHtml(K.opts, -1);
    var btns = Array.prototype.slice.call(ex.querySelectorAll('.et-opt'));
    function choose(i) {
      if (answered || !btns[i]) return;
      var o = K.opts[i];
      ex.innerHTML = optionsHtml(K.opts, i);
      finish({ status: o.ok ? 'correct' : 'wrong', opts: K.opts, chosen: i, given: o.text }, o.ok ? 380 : 520);
    }
    btns.forEach(function (b, i) { b.addEventListener('click', function () { choose(i); }); });
    keyTrap(function (k) { if (/^[1-9]$/.test(k)) { choose(+k - 1); return true; } return k === 'Enter' || k === ' '; });
  }

  function frontBank(ex) {
    var used = [];
    ex.innerHTML = '<div class="et-glass et-type et-in"><div class="lt-line" id="lt-line"></div><div class="lt-tiles">' +
      K.bank.map(function (w, i) { return '<button type="button" class="lt-tile" data-i="' + i + '">' + esc(w) + '</button>'; }).join('') +
      '</div><div class="et-row"><button type="button" class="et-btn et-btn-primary" id="et-check">Проверить</button>' +
      '<button type="button" class="et-btn et-btn-ghost" id="et-skip">Не знаю</button></div></div>';
    var line = document.getElementById('lt-line');
    function draw() {
      line.innerHTML = used.map(function (i, k) { return '<button type="button" class="lt-tile" data-k="' + k + '">' + esc(K.bank[i]) + '</button>'; }).join('');
      each('.lt-tiles .lt-tile', function (b) { b.classList.toggle('is-used', used.indexOf(+b.getAttribute('data-i')) >= 0); });
      each('#lt-line .lt-tile', function (b) { b.addEventListener('click', function () { if (!answered) { used.splice(+b.getAttribute('data-k'), 1); draw(); } }); });
    }
    each('.lt-tiles .lt-tile', function (b) {
      b.addEventListener('click', function () { var i = +b.getAttribute('data-i'); if (!answered && used.indexOf(i) < 0) { used.push(i); draw(); } });
    });
    function check() {
      if (answered) return;
      if (!used.length) { line.classList.remove('is-shake'); void line.offsetWidth; line.classList.add('is-shake'); return; }
      var given = used.map(function (i) { return K.bank[i]; }).join(SYL && tokens(K.answer).length === 1 ? '' : ' ');
      var r = judge(given, K);
      if (r.near && r.why === 'typo') r.near = false;   // tiles cannot make typos
      line.classList.add(r.status === 'correct' ? 'is-correct' : 'is-wrong');
      finish({ status: r.status, given: given, expected: r.expected }, r.status === 'correct' ? 380 : 520);
    }
    document.getElementById('et-check').addEventListener('click', check);
    document.getElementById('et-skip').addEventListener('click', function () { if (!answered) finish({ status: 'skipped', given: '' }, 120); });
    keyTrap(function (k) {
      if (k === 'Enter') { check(); return true; }
      if (k === 'Backspace') { if (!answered && used.length) { used.pop(); draw(); } return true; }
      return k === ' ';
    });
  }

  function frontJamo(ex) {
    var used = [];
    ex.innerHTML = '<div class="et-glass et-type et-in lt-jamo"><div class="lt-built-wrap"><div class="lt-line lt-built" id="lt-line" lang="ko"></div>' +
      '<button type="button" class="lt-bksp" id="lt-back" aria-label="Стереть букву">⌫</button></div>' +
      '<div class="et-muted lt-jamo-hint">Собери слово из букв — они сами сложатся в слоги</div><div class="lt-tiles">' +
      K.bank.map(function (w, i) { return '<button type="button" class="lt-tile" data-i="' + i + '">' + esc(w) + '</button>'; }).join('') +
      '</div><div class="et-row"><button type="button" class="et-btn et-btn-primary" id="et-check">Проверить</button>' +
      '<button type="button" class="et-btn et-btn-ghost" id="et-skip">Не знаю</button></div></div>';
    var line = document.getElementById('lt-line');
    function built() { return compose(used.map(function (i) { return K.bank[i]; })); }
    function draw() {
      line.textContent = built();
      each('.lt-tiles .lt-tile', function (b) { b.classList.toggle('is-used', used.indexOf(+b.getAttribute('data-i')) >= 0); });
    }
    each('.lt-tiles .lt-tile', function (b) {
      b.addEventListener('click', function () { var i = +b.getAttribute('data-i'); if (!answered && used.indexOf(i) < 0) { used.push(i); draw(); } });
    });
    function undo() { if (!answered && used.length) { used.pop(); draw(); } }
    function check() {
      if (answered) return;
      if (!used.length) { line.classList.remove('is-shake'); void line.offsetWidth; line.classList.add('is-shake'); return; }
      var given = built(), ok = given === K.answer.replace(/\s+/g, '');
      line.classList.add(ok ? 'is-correct' : 'is-wrong');
      finish({ status: ok ? 'correct' : 'wrong', given: given, expected: K.answer }, ok ? 380 : 520);
    }
    document.getElementById('et-check').addEventListener('click', check);
    document.getElementById('lt-back').addEventListener('click', undo);
    document.getElementById('et-skip').addEventListener('click', function () { if (!answered) finish({ status: 'skipped', given: '' }, 120); });
    keyTrap(function (k) {
      if (k === 'Enter') { check(); return true; }
      if (k === 'Backspace') { undo(); return true; }
      return k === ' ';
    });
  }

  function frontType(ex) {
    ex.innerHTML = typeHtml('', '', false, K.ph);
    var input = document.getElementById('et-input');
    bindLetters(input);
    function lock() { input.readOnly = true; document.getElementById('et-check').disabled = true; document.getElementById('et-skip').disabled = true; input.blur(); }
    function check() {
      if (answered) return;
      var r = judge(input.value, K);
      if (r.status === 'empty') { input.classList.remove('is-shake'); void input.offsetWidth; input.classList.add('is-shake'); input.focus(); return; }
      lock();
      var cls = r.status === 'correct' ? 'is-correct' : r.near ? 'is-near' : 'is-wrong';
      input.classList.add(cls);
      finish({ status: r.status, near: !!r.near, why: r.why, given: input.value, expected: r.expected, cls: cls }, r.status === 'correct' ? 380 : 520);
    }
    document.getElementById('et-check').addEventListener('click', check);
    document.getElementById('et-skip').addEventListener('click', function () { if (!answered) { lock(); finish({ status: 'skipped', given: '' }, 120); } });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.keyCode === 13) { e.preventDefault(); e.stopPropagation(); check(); } });
    setTimeout(function () { try { input.focus(); } catch (e) {} }, 60);
  }

  /* =================== BACK =================== */
  function detailsHtml() {
    var h = '';
    if (MODEL === 'word') {
      h += section('', '<div class="lt-back"><div class="lt-full" lang="' + LANG + '">' + esc(RO) + '</div><div class="ru">' + esc(RU) + '</div>' +
        (GRAM ? '<div class="et-muted">' + esc(GRAM) + '</div>' : '') + (NOTE ? '<div class="lt-note">' + NOTE + '</div>' : '') + '</div>' +
        (EX ? '<div class="et-example-row" style="margin-top:10px"><div class="et-example" lang="' + LANG + '">' + markEx(EX) +
          (EXRU ? '<div class="et-example-ru">' + esc(EXRU) + '</div>' : '') + '</div><div class="et-audio-slot" id="lt-exaudio"></div></div>' : '') +
        (SRC ? '<div class="et-src">' + esc(SRC) + '</div>' : ''));
    } else if (KIND === 'reading' || KIND === 'pattern' || KIND === 'exercise') {
      h += section('', '<div class="lt-back">' + BACK + '</div>' + (SRC ? '<div class="et-src">' + esc(SRC) + '</div>' : ''));
    }
    return h;
  }

  function renderBack() {
    var st = ssGet() || { status: 'none' };
    if (!K) K = setup(st.info || window.ET_CARD || null);
    if (st.mode) K.mode = st.mode;
    root.className += ' et-static';
    if (K.kind === 'theory') {
      root.innerHTML = head(K.label) + '</section>' + section('', '<div class="lt-body">' + TASK + '</div>');
      // a rule read once is not repeated in a minute (learning step): «Понятно» = Easy, next time in days
      if (st.status === 'seen' && !st.graded && host()) { grade(4); return; }
      root.innerHTML += actionsHtml([{ ease: 1, label: 'Перечитать позже' }, { ease: 4, label: 'Понятно', primary: true }]);
      bindGrades(4);
      return;
    }
    if (K.kind === 'text') {
      root.innerHTML = head(K.label) + AUDIO_SLOT + '</section>' +
        section('', '<div class="lt-text is-open">' + textLines() + '</div>' + (SRC ? '<div class="et-src">' + esc(SRC) + '</div>' : '')) +
        actionsHtml([{ ease: 1, label: 'Трудно' }, { ease: 2, label: 'Почти' }, { ease: 3, label: 'Понял всё', primary: true }]);
      mountAudio();
      bindGrades(3);
      return;
    }
    var body = '', result = '', primary = 1, btns, retry = false;
    var ans = '<b lang="' + (K.lang || LANG) + '">' + esc(K.answer) + '</b>';
    if (st.opts) body = optionsHtml(st.opts, st.chosen);
    else if (K.mode === 'type' && st.status !== 'none') body = typeHtml(st.given, st.cls || '', true);
    else if ((K.mode === 'bank' || K.mode === 'jamo') && st.status !== 'none') body = '<div class="et-glass et-type"><div class="lt-line ' +
      (st.status === 'correct' ? 'is-correct' : 'is-wrong') + '">' + esc(st.given || '—') + '</div></div>';

    if (st.status === 'correct') {
      result = resHtml('ok', 'Верно'); primary = 3; btns = [{ ease: 3, label: 'Дальше', primary: true }];
    } else if (st.status === 'wrong' && st.near) {
      var why = st.why === 'diacritics' ? 'Почти — проверь буквы ' + esc(LT.letters || '') : st.why === 'article' ? 'Почти — не забудь артикль' : 'Похоже на опечатку';
      result = resHtml('warn', why, diffHtml(st.given, st.expected || K.answer)); primary = 2;
      btns = [{ ease: 1, label: 'Это ошибка' }, { ease: 2, label: 'Засчитать', primary: true }];
    } else if (st.status === 'wrong' || st.status === 'skipped') {
      result = resHtml(st.status === 'wrong' ? 'bad' : 'skip', 'Правильно: ' + ans,
        (st.status === 'wrong' && K.mode !== 'choice' ? diffHtml(st.given, st.expected || K.answer) : '') +
        (K.mode === 'jamo' ? '<div class="lt-jamo-parts" lang="ko">' + esc(jamo(K.answer).join(' + ')) + '</div>' : ''));
      primary = 1;
      if (K.mode === 'type' && host()) retry = true; else btns = [{ ease: 1, label: 'Дальше', primary: true }];
    } else {
      result = resHtml('skip', ans); primary = 3;
      btns = [{ ease: 1, label: 'Не вспомнил' }, { ease: 3, label: 'Вспомнил', primary: true }];
    }
    root.innerHTML = head(K.label) + K.prompt + (K.kind === 'word_ro' ? '' : AUDIO_SLOT) + '</section>' +
      '<section class="et-ex">' + body + '</section><section class="et-fb">' + result +
      (retry ? '<div class="et-glass et-type et-retry et-in"><div class="et-retry-label">Напиши правильно, чтобы запомнить</div>' +
        '<input id="et-retry" class="et-input" type="text" lang="' + LANG + '" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false">' +
        lettersHtml() + '<div class="et-row"><button type="button" class="et-btn et-btn-primary" data-act="retry">Проверить</button>' +
        '<button type="button" class="et-btn et-btn-ghost" data-ease="1">Пропустить</button></div></div>' : '') +
      detailsHtml() + (btns ? actionsHtml(btns) : '') + '</section>';
    mountAudio();
    if (retry) {
      var inp = document.getElementById('et-retry');
      bindLetters(inp);
      var go = function () {
        if (judge(inp.value, K).status === 'correct') { inp.readOnly = true; inp.classList.add('is-correct'); setTimeout(function () { grade(1); }, 600); }
        else { inp.classList.remove('is-shake'); void inp.offsetWidth; inp.classList.add('is-shake'); }
      };
      root.querySelector('[data-act="retry"]').addEventListener('click', go);
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); go(); } });
      each('[data-ease]', function (b) { b.addEventListener('click', function () { grade(+b.getAttribute('data-ease')); }); });
      setTimeout(function () { try { inp.focus(); } catch (e) {} }, 60);
      return;
    }
    bindGrades(primary);
  }
  function bindGrades(primary) {
    each('[data-ease]', function (b) { b.addEventListener('click', function () { grade(+b.getAttribute('data-ease')); }); });
    keyTrap(function (k) {
      if (/^[1-4]$/.test(k)) { grade(+k); return true; }
      if (k === 'Enter' || k === ' ') { grade(primary); return true; }
      return false;
    });
  }

  try { if (SIDE === 'back') renderBack(); else renderFront(); }
  catch (err) { root.innerHTML = '<div class="et-error">Ошибка шаблона — ' + esc(err && err.message) + '</div>'; }
})();
