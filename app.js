/* 마음을 채우는 컬러링북 — 앱 로직
   색칠 데이터는 모두 이 기기 브라우저 안에서만 처리됩니다. */
(function () {
  'use strict';

  var DATA = window.CB_DATA;
  var BOOKS = DATA.books || [{ id: 1, title: DATA.book || '마음을 채우는 컬러링북',
    tab: '1권', sheet: 'art/thumbs.png', chapters: DATA.chapters, designs: DATA.designs }];
  var bookIdx = 0;
  function bk() { return BOOKS[bookIdx]; }
  function designIndex(id) {
    var list = bk().designs;
    for (var i = 0; i < list.length; i++) { if (list[i].id === id) return i + 1; }
    return 0;
  }
  function chapterIndexOf(d) {
    var chs = bk().chapters || [];
    for (var i = 0; i < chs.length; i++) {
      if (chs[i].designs && chs[i].designs.indexOf(d.id) >= 0) return i;
    }
    return 0;
  }

  var COLORS = [
    '#2B2B2B', '#8A8A8A', '#FFFFFF', '#7A3B2E',
    '#E53935', '#F4511E', '#FB8C00', '#FDD835',
    '#CDDC39', '#43A047', '#26A69A', '#4FC3F7',
    '#1E88E5', '#3949AB', '#8E24AA', '#F6A6B8'
  ];
  var COLOR_NAMES = [
    '검정', '회색', '흰색', '밤색',
    '빨강', '주황', '귤색', '노랑',
    '연두', '초록', '청록', '하늘',
    '파랑', '남색', '보라', '분홍'
  ];
  var CH_COLORS = ['#E8452C', '#E07B00', '#2E8B57', '#2E6FD8', '#8E44AD'];
  var BRUSH_NAMES = { plain: '단색 붓', pencil: '색연필', crayon: '크레파스', watercolor: '수채화', oil: '유화' };

  var STICKER_DEFS = [
    { key: 'sushi', name: '초밥' },
    { key: 'macaron', name: '마카롱' },
    { key: 'latte', name: '라떼' },
    { key: 'cake', name: '케이크' },
    { key: 'croissant', name: '크루아상' },
    { key: 'bouquet', name: '꽃다발' },
    { key: 'heart', name: '하트' },
    { key: 'cat', name: '고양이' },
    { key: 'dog', name: '강아지' },
    { key: 'grandma', name: '할머니' },
    { key: 'grandpa', name: '할아버지' },
    { key: 'mom', name: '엄마' },
    { key: 'dad', name: '아빠' },
    { key: 'daughter', name: '딸' },
    { key: 'son', name: '아들' },
    { key: 'couple', name: '부부' },
    { key: 'family', name: '가족' },
    { key: 'friends', name: '친구' }
  ];
  var STICKER_KEYS = {};
  STICKER_DEFS.forEach(function (d) { STICKER_KEYS[d.key] = d.name; });

  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var screenHome = $('#screen-home');
  var screenPaint = $('#screen-paint');
  var chipsEl = $('#chips');
  var gridEl = $('#grid');
  var stageEl = $('#stage');
  var sheetEl = $('#sheet');
  var cv = $('#cv');
  var stkcv = $('#stkcv');
  var sctx2 = stkcv.getContext('2d', { willReadFrequently: true });
  var linesImg = $('#lines');
  var noteEl = $('#stage-note');
  var toastEl = $('#toast');
  var modalEl = $('#modal');
  var modalTitle = $('#modal-title');
  var modalBody = $('#modal-body');
  var booksEl = $('#books');
  var paintNo = $('#paint-no');
  var paintName = $('#paint-name');

  var ctx = null;
  var art = { w: 0, h: 0 };
  var mask = null;
  var currentId = 0;
  var mode = 'fill';
  var color = COLORS[4];
  var brushType = 'plain';
  var eraserSize = 'normal';
  var undoStack = [];
  var MAX_HISTORY = 12;
  var drawing = false;
  var lastPt = null;
  var activeChapter = 0;
  var deferredPrompt = null;
  var fillStack = null;
  var autosaveTimer = 0;
  var hintShown = false;

  /* 스티커 상태 */
  var stickers = [];
  var selStickerId = null;
  var stkImgs = {};
  var stkLoadPromise = null;
  var stkDrag = null;
  var stkSeq = 1;

  /* ---------- 저장 키 ---------- */
  var KEY_WORK = 'cb:work';
  var KEY_DONE = 'cb:done';
  var KEY_HINT = 'cb:hint';
  var KEY_BOOK = 'cb:book';

  function readDone() {
    try { return JSON.parse(localStorage.getItem(KEY_DONE) || '[]'); } catch (e) { return []; }
  }
  function markDone(id) {
    try {
      var list = readDone();
      if (list.indexOf(id) < 0) { list.push(id); localStorage.setItem(KEY_DONE, JSON.stringify(list)); }
    } catch (e) {}
  }

  /* ---------- 토스트/안내 ---------- */
  var toastTimer = 0;
  function toast(msg, ms) {
    toastEl.textContent = msg;
    if (screenPaint.classList.contains('is-active')) {
      var sr = stageEl.getBoundingClientRect();
      var gap = Math.max(12, window.innerHeight - sr.bottom + 8);
      toastEl.style.bottom = gap + 'px';
    } else {
      toastEl.style.bottom = '';
    }
    toastEl.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('is-on'); }, ms || 2400);
  }

  var noteTimer = 0;
  function showNote(msg, ms) {
    noteEl.textContent = msg;
    noteEl.hidden = false;
    clearTimeout(noteTimer);
    if (ms) {
      noteTimer = setTimeout(function () {
        if (noteEl.textContent === msg) noteEl.hidden = true;
      }, ms);
    }
  }
  function hideNote() { hideNoteNow(); }
  function hideNoteNow() { clearTimeout(noteTimer); noteEl.hidden = true; }

  /* ---------- 화면 ---------- */
  function showScreen(name) {
    var paint = (name === 'paint');
    screenPaint.classList.toggle('is-active', paint);
    screenHome.classList.toggle('is-active', !paint);
    document.body.style.overflow = 'hidden';
  }

  /* ---------- 목록 ---------- */
  function buildBooks() {
    var html = '';
    BOOKS.forEach(function (b, i) {
      var lines = b.tab.split(' ');
      html += '<button class="book' + (i === bookIdx ? ' is-on' : '') + '" data-book="' + i + '">' +
        (lines[0] || '') + '<small>' + lines.slice(1).join(' ') + '</small></button>';
    });
    booksEl.innerHTML = html;
    booksEl.addEventListener('click', function (e) {
      var b = e.target.closest('.book');
      if (!b) return;
      var i = parseInt(b.dataset.book, 10);
      if (i === bookIdx) return;
      bookIdx = i;
      try { localStorage.setItem(KEY_BOOK, String(i)); } catch (err) {}
      activeChapter = 0;
      buildBooks();
      buildChips();
      renderGrid();
      updateHead();
      screenHome.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  function updateHead() {
    var b = bk();
    var parts = b.title.split(' ');
    $('#home-title').innerHTML = parts[0] + '<br><em>' + parts.slice(1).join(' ') + '</em>';
    $('#home-sub').textContent = b.sub || '하루 한 장, 손끝으로 쉬어가는 시간';
    $('#home-eyebrow').textContent = '이기복 지음 · 도안 ' + b.designs.length;
    document.title = b.title;
  }

  function buildChips() {
    var b = bk();
    var html = '<button class="chip is-on" data-ch="0">전체 ' + b.designs.length + '</button>';
    b.chapters.forEach(function (c) {
      html += '<button class="chip" data-ch="' + c.id + '">' + c.id + '장 ' + c.title + '</button>';
    });
    chipsEl.innerHTML = html;
    chipsEl.addEventListener('click', function (e) {
      var btn = e.target.closest('.chip');
      if (!btn) return;
      activeChapter = parseInt(btn.dataset.ch, 10);
      Array.prototype.forEach.call(chipsEl.children, function (n) { n.classList.remove('is-on'); });
      btn.classList.add('is-on');
      renderGrid();
      screenHome.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  function renderGrid() {
    var b = bk();
    var done = readDone();
    var list = [];
    b.designs.forEach(function (d, i) {
      if (!activeChapter) { list.push([d, i]); return; }
      var ch = b.chapters[activeChapter - 1];
      if (ch && ch.designs.indexOf(d.id) >= 0) list.push([d, i]);
    });
    var html = '';
    list.forEach(function (pair) {
      var d = pair[0], i = pair[1];
      var no = (i + 1 < 10 ? '0' : '') + (i + 1);
      var c = i % 10, r = Math.floor(i / 10);
      var nc = CH_COLORS[chapterIndexOf(d) % CH_COLORS.length];
      html += '<button class="card' + (done.indexOf(d.id) >= 0 ? ' is-done' : '') + '" data-id="' + d.id + '">' +
        '<div class="thumb" style="--sheet:url(' + b.sheet + ');--c:' + c + ';--r:' + r + ';--nc:' + nc + '" role="img" aria-label="' + d.title + ' 도안">' +
        '<span class="no">' + no + '</span></div>' +
        '<div class="meta"><span class="name">' + d.title + '</span><span class="done">✓</span></div>' +
        '</button>';
    });
    gridEl.innerHTML = html;
  }

  gridEl.addEventListener('click', function (e) {
    var card = e.target.closest('.card');
    if (!card) return;
    openDesign(parseInt(card.dataset.id, 10), true);
  });

  /* ---------- 팔레트 ---------- */
  function buildPalette() {
    var html = '';
    COLORS.forEach(function (c, i) {
      html += '<button class="swatch" data-c="' + c + '" aria-label="' + COLOR_NAMES[i] + ' 색"' +
        ' style="background:' + c + '" title="' + COLOR_NAMES[i] + '"></button>';
    });
    var pal = $('#palette');
    pal.innerHTML = html;
    pal.addEventListener('click', function (e) {
      var b = e.target.closest('.swatch');
      if (!b) return;
      color = b.dataset.c;
      Array.prototype.forEach.call(pal.children, function (n) { n.classList.remove('is-on'); });
      b.classList.add('is-on');
      if (mode === 'erase' || mode === 'sticker') setMode('fill');
    });
  }

  /* ---------- 도구 줄 보이기 ---------- */
  function findSticker(id) {
    for (var i = 0; i < stickers.length; i++) if (stickers[i].id === id) return stickers[i];
    return null;
  }

  function syncToolRows() {
    var brushRow = $('#brushRow');
    var eraseRow = $('#eraseRow');
    var stickerRow = $('#stickerRow');
    var palette = $('#palette');
    var stkTools = $('#stkTools');
    if (brushRow) brushRow.hidden = !(mode === 'fill' || mode === 'brush');
    if (eraseRow) eraseRow.hidden = (mode !== 'erase');
    if (stickerRow) stickerRow.hidden = (mode !== 'sticker');
    if (palette) palette.hidden = (mode === 'sticker');
    if (stkTools) stkTools.hidden = !(mode === 'sticker' && !!findSticker(selStickerId));
  }

  function setMode(m) {
    mode = m;
    Array.prototype.forEach.call(document.querySelectorAll('.mode'), function (b) {
      b.classList.toggle('is-on', b.dataset.mode === m);
    });
    if (m === 'brush') toast(BRUSH_NAMES[brushType] + ' 붓으로 칠해 보세요', 1600);
    if (m === 'erase') toast('틀린 부분만 문지르면 지워져요', 1700);
    if (m === 'sticker') {
      loadStickerAssets();
      showNote('아래에서 스티커를 고르면 그림 위에 붙어요. 붙인 스티커는 손끝으로 끌어 옮겨 보세요', 4200);
    }
    syncToolRows();
  }

  function setBrush(bt) {
    if (!BRUSH_NAMES[bt]) return;
    brushType = bt;
    $$('#brushRow .bchip').forEach(function (b) {
      b.classList.toggle('is-on', b.dataset.brush === bt);
    });
    if (mode !== 'brush') setMode('brush');
    else toast(BRUSH_NAMES[bt] + ' 붓이에요', 1400);
  }

  document.querySelectorAll('.mode').forEach(function (b) {
    b.addEventListener('click', function () {
      if (b.dataset.mode === 'sticker' && mode === 'sticker') {
        // 같은 스티커 버튼을 다시 누르면 선택만 풀어요
        selStickerId = null;
        renderStickers(); syncToolRows();
        return;
      }
      if (b.dataset.mode === 'fill' && mode === 'fill') return;
      setMode(b.dataset.mode);
    });
  });

  $('#brushRow').addEventListener('click', function (e) {
    var b = e.target.closest('[data-brush]');
    if (!b) return;
    setBrush(b.dataset.brush);
  });

  $('#eraseRow').addEventListener('click', function (e) {
    var b = e.target.closest('[data-erase]');
    if (!b) return;
    eraserSize = b.dataset.erase;
    $$('#eraseRow [data-erase]').forEach(function (x) {
      x.classList.toggle('is-on', x.dataset.erase === eraserSize);
    });
    toast(eraserSize === 'small' ? '가는 지우개' : eraserSize === 'large' ? '굵은 지우개' : '보통 지우개', 1200);
  });

  /* ---------- 스티커 목록/에셋 ---------- */
  function buildStickerList() {
    var box = $('#stkList');
    var html = '';
    STICKER_DEFS.forEach(function (def) {
      html += '<button class="stk-item" type="button" data-stk-add="' + def.key + '" aria-label="' + def.name + ' 스티커 붙이기">' +
        '<img src="art/stickers/' + def.key + '.webp" alt="" loading="lazy" draggable="false">' +
        '<span>' + def.name + '</span></button>';
    });
    box.innerHTML = html;
    box.addEventListener('click', function (e) {
      var b = e.target.closest('.stk-item');
      if (!b) return;
      addSticker(b.dataset.stkAdd);
    });
  }

  function makeBacked(img) {
    var pad = Math.max(4, Math.round(img.height * 0.016));
    var out = document.createElement('canvas');
    out.width = img.width + pad * 2;
    out.height = img.height + pad * 2;
    var x = out.getContext('2d');
    var sil = document.createElement('canvas');
    sil.width = img.width; sil.height = img.height;
    var sx = sil.getContext('2d');
    sx.drawImage(img, 0, 0);
    sx.globalCompositeOperation = 'source-in';
    sx.fillStyle = '#FFF9EC';
    sx.fillRect(0, 0, img.width, img.height);
    var steps = 20, rad = pad * 0.86;
    for (var i = 0; i < steps; i++) {
      var a = (i / steps) * Math.PI * 2;
      x.drawImage(sil, pad + Math.cos(a) * rad, pad + Math.sin(a) * rad);
    }
    x.drawImage(img, pad, pad);
    return out;
  }

  function loadStickerAssets() {
    if (stkLoadPromise) return stkLoadPromise;
    stkLoadPromise = Promise.all(STICKER_DEFS.map(function (def) {
      return new Promise(function (resolve) {
        var img = new Image();
        img.onload = function () { try { stkImgs[def.key] = makeBacked(img); } catch (e) {} resolve(); };
        img.onerror = function () { resolve(); };
        img.src = 'art/stickers/' + def.key + '.webp';
      });
    })).then(function () {
      renderStickers();
    });
    return stkLoadPromise;
  }

  function drawStickersTo(o, withSel) {
    if (!o) return;
    stickers.forEach(function (st) {
      var img = stkImgs[st.key];
      if (!img) return;
      var hh = st.w * (img.height / img.width);
      o.save();
      o.translate(st.x, st.y);
      o.rotate(st.rot || 0);
      o.drawImage(img, -st.w / 2, -hh / 2, st.w, hh);
      o.restore();
    });
    if (withSel && selStickerId) {
      var st = findSticker(selStickerId);
      var img2 = st ? stkImgs[st.key] : null;
      if (st && img2) {
        var hh2 = st.w * (img2.height / img2.width);
        o.save();
        o.translate(st.x, st.y);
        o.rotate(st.rot || 0);
        var lw = Math.max(3, Math.min(art.w, art.h) * 0.006);
        o.lineWidth = lw;
        o.setLineDash([lw * 2.6, lw * 1.8]);
        o.strokeStyle = 'rgba(255,255,255,.95)';
        o.strokeRect(-st.w / 2 - 5, -hh2 / 2 - 5, st.w + 10, hh2 + 10);
        o.lineWidth = lw * 0.55;
        o.strokeStyle = 'rgba(232,69,44,.95)';
        o.strokeRect(-st.w / 2 - 5, -hh2 / 2 - 5, st.w + 10, hh2 + 10);
        o.restore();
      }
    }
  }

  function renderStickers() {
    if (!stkcv) return;
    if (art.w && art.h && (stkcv.width !== art.w || stkcv.height !== art.h)) {
      stkcv.width = art.w; stkcv.height = art.h;
    }
    if (!art.w || !art.h) return;
    sctx2.save();
    sctx2.setTransform(1, 0, 0, 1, 0, 0);
    sctx2.clearRect(0, 0, art.w, art.h);
    sctx2.restore();
    drawStickersTo(sctx2, true);
  }

  function hitSticker(pt) {
    for (var i = stickers.length - 1; i >= 0; i--) {
      var st = stickers[i];
      var img = stkImgs[st.key];
      if (!img) continue;
      var hh = st.w * (img.height / img.width);
      var dx = pt.x - st.x, dy = pt.y - st.y;
      var c = Math.cos(-(st.rot || 0)), s = Math.sin(-(st.rot || 0));
      var lx = dx * c - dy * s, ly = dx * s + dy * c;
      if (Math.abs(lx) <= st.w / 2 + 6 && Math.abs(ly) <= hh / 2 + 6) return st;
    }
    return null;
  }

  function addSticker(key) {
    var img = stkImgs[key];
    if (!img) { loadStickerAssets(); return; }
    if (!art.w) return;
    snapshot();
    var r = img.height / img.width;
    var baseH = Math.min(art.w, art.h) * 0.30;
    var w = baseH / r;
    if (w > art.w * 0.62) w = art.w * 0.62;
    var st = {
      id: 's' + (stkSeq++),
      key: key,
      x: Math.round(art.w * (0.5 + (Math.random() - 0.5) * 0.1)),
      y: Math.round(art.h * (0.48 + (Math.random() - 0.5) * 0.1)),
      w: Math.round(w),
      rot: (Math.random() - 0.5) * 0.08
    };
    stickers.push(st);
    selStickerId = st.id;
    renderStickers();
    syncToolRows();
    scheduleWork();
    toast((STICKER_KEYS[key] || '') + ' 스티커를 붙였어요 · 끌어서 옮겨 보세요', 2200);
  }

  function stickerAct(act) {
    var st = findSticker(selStickerId);
    if (!st) { toast('먼저 그림 위의 스티커를 눌러 주세요', 1600); return; }
    if (act === 'smaller') { snapshot(); st.w = Math.max(60, Math.round(st.w * 0.86)); }
    else if (act === 'bigger') { snapshot(); st.w = Math.min(Math.round(art.w * 1.05), Math.round(st.w * 1.16)); }
    else if (act === 'rotL') { snapshot(); st.rot = (st.rot || 0) - 0.22; }
    else if (act === 'rotR') { snapshot(); st.rot = (st.rot || 0) + 0.22; }
    else if (act === 'del') {
      snapshot();
      stickers = stickers.filter(function (x) { return x.id !== st.id; });
      selStickerId = null;
      toast('스티커를 뗐어요', 1400);
    }
    renderStickers();
    syncToolRows();
    scheduleWork();
  }

  $('#stkTools').addEventListener('click', function (e) {
    var b = e.target.closest('[data-stk]');
    if (!b) return;
    stickerAct(b.dataset.stk);
  });

  /* ---------- 도안 열기 ---------- */
  function openDesign(id, push) {
    var d = null;
    var list = bk().designs;
    for (var i = 0; i < list.length; i++) { if (list[i].id === id) { d = list[i]; break; } }
    if (!d) return;
    var idx = designIndex(id);

    currentId = id;
    art = { w: d.w, h: d.h };
    mask = null;
    undoStack = [];
    drawing = false;
    lastPt = null;
    stickers = [];
    selStickerId = null;
    stkDrag = null;

    paintNo.textContent = (idx < 10 ? '0' : '') + idx;
    paintName.textContent = d.title;
    $('.paint-title span').textContent = (idx < 10 ? '0' : '') + idx;

    cv.width = d.w;
    cv.height = d.h;
    ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.clearRect(0, 0, d.w, d.h);

    stkcv.width = d.w;
    stkcv.height = d.h;
    sctx2.clearRect(0, 0, d.w, d.h);

    hideNoteNow();
    showNote('도안을 불러오는 중이에요…');

    showScreen('paint');
    syncToolRows();
    fitStage();

    if (push) { try { window.history.pushState({ paint: id }, '', '#' + id); } catch (e) {} }

    var done = function () {
      buildMask();
      fitStage();
      restoreWork(id);
      hideNoteNow();
      maybeHint();
      scrollTopZero();
    };

    linesImg.onload = done;
    linesImg.onerror = function () {
      showNote('도안을 불러오지 못했어요. 잠시 후 다시 열어 주세요.');
    };
    linesImg.src = d.src;
    if (linesImg.complete && linesImg.naturalWidth) { done(); }
  }

  function scrollTopZero() {
    window.scrollTo(0, 0);
  }

  function maybeHint() {
    if (hintShown) return;
    try { if (localStorage.getItem(KEY_HINT)) return; } catch (e) {}
    hintShown = true;
    try { localStorage.setItem(KEY_HINT, '1'); } catch (e) {}
    showNote('칸 안쪽을 콕 누르면 색이 채워져요', 4200);
  }

  function fitStage() {
    if (!art.w || !art.h) return;
    var cs = getComputedStyle(stageEl);
    var availW = stageEl.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    var availH = stageEl.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    if (availW <= 0 || availH <= 0) return;
    var w = availW, h = w * art.h / art.w;
    if (h > availH) { h = availH; w = h * art.w / art.h; }
    sheetEl.style.width = Math.floor(w) + 'px';
    sheetEl.style.height = Math.floor(h) + 'px';
  }

  window.addEventListener('resize', fitStage);
  window.addEventListener('orientationchange', function () { setTimeout(fitStage, 250); });
  if (window.ResizeObserver) { new ResizeObserver(fitStage).observe(stageEl); }

  /* ---------- 선(마스크) 만들기 ---------- */
  function buildMask() {
    var off = document.createElement('canvas');
    off.width = art.w;
    off.height = art.h;
    var o = off.getContext('2d', { willReadFrequently: true });
    o.clearRect(0, 0, art.w, art.h);
    o.drawImage(linesImg, 0, 0, art.w, art.h);
    var data = o.getImageData(0, 0, art.w, art.h).data;
    var n = art.w * art.h;
    var m = new Uint8Array(n);
    for (var i = 0, p = 3; i < n; i++, p += 4) {
      if (data[p] > 70) m[i] = 1;
    }
    mask = m;
    fillStack = new Int32Array(n);
  }

  /* ---------- 좌표 ---------- */
  function mapPoint(e) {
    var r = cv.getBoundingClientRect();
    return {
      x: Math.round((e.clientX - r.left) / r.width * art.w),
      y: Math.round((e.clientY - r.top) / r.height * art.h)
    };
  }

  /* ---------- 되돌리기 ---------- */
  function snapshotState() {
    try {
      return { cv: cv.toDataURL('image/png'), stickers: JSON.stringify(stickers) };
    } catch (e) { return null; }
  }
  function pushSnapshot(s) {
    if (!s) return;
    undoStack.push(s);
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
  }
  function snapshot() { pushSnapshot(snapshotState()); }

  function undo() {
    if (!undoStack.length) { toast('되돌릴 단계가 없어요'); return; }
    var s = undoStack.pop();
    var img = new Image();
    img.onload = function () {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, art.w, art.h);
      ctx.drawImage(img, 0, 0, art.w, art.h);
      ctx.restore();
      try {
        var arr = JSON.parse(s.stickers || '[]');
        stickers = Array.isArray(arr) ? arr.filter(function (x) { return x && STICKER_KEYS[x.key]; }) : [];
      } catch (e) { stickers = []; }
      selStickerId = null;
      if (stickers.length) loadStickerAssets();
      renderStickers();
      syncToolRows();
      scheduleWork();
    };
    img.src = s.cv;
  }

  function resetAll() {
    if (!art.w) return;
    snapshot();
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, art.w, art.h);
    ctx.restore();
    stickers = [];
    selStickerId = null;
    renderStickers();
    syncToolRows();
    try { localStorage.removeItem(KEY_WORK); } catch (e) {}
    toast('캔버스를 깨끗이 비웠어요 · 되돌리기로 되살릴 수 있어요', 2800);
  }

  /* ---------- 색 채우기(플러드 필) ---------- */
  function hexToRgb(h) {
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  }
  function rgbaStr(hex, a) {
    var c = hexToRgb(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  }
  function shade(hex, amt) {
    var c = hexToRgb(hex);
    var t = amt > 0 ? 255 : 0, k = Math.abs(amt);
    return 'rgb(' + Math.round(c[0] + (t - c[0]) * k) + ',' + Math.round(c[1] + (t - c[1]) * k) + ',' + Math.round(c[2] + (t - c[2]) * k) + ')';
  }

  function floodFill(sx, sy, rgb) {
    var w = art.w, h = art.h, m = mask, d = colorData.data, stack = fillStack;
    if (sx < 0 || sy < 0 || sx >= w || sy >= h) return 0;
    var seed = sy * w + sx;
    if (m[seed]) return -1;

    var sp = seed * 4;
    var tr = d[sp], tg = d[sp + 1], tb = d[sp + 2], ta = d[sp + 3];
    if (ta > 250 && tr === rgb[0] && tg === rgb[1] && tb === rgb[2]) return 0;

    var top = 0;
    stack[top++] = seed;
    var filled = 0;

    while (top > 0) {
      var i = stack[--top];
      if (m[i]) continue;
      var q = i * 4;
      if (!(d[q] === tr && d[q + 1] === tg && d[q + 2] === tb && d[q + 3] === ta)) continue;

      var y = (i / w) | 0;
      var x = i - y * w;
      var left = i;
      var lx = x;
      while (lx > 0 && !m[left - 1]) {
        var lq = (left - 1) * 4;
        if (!(d[lq] === tr && d[lq + 1] === tg && d[lq + 2] === tb && d[lq + 3] === ta)) break;
        left--; lx--;
      }

      var spanUp = false, spanDown = false;
      while (lx < w) {
        if (m[left]) break;
        var p = left * 4;
        if (!(d[p] === tr && d[p + 1] === tg && d[p + 2] === tb && d[p + 3] === ta)) break;

        d[p] = rgb[0]; d[p + 1] = rgb[1]; d[p + 2] = rgb[2]; d[p + 3] = 255;
        filled++;

        if (y > 0) {
          var up = left - w;
          if (!m[up]) {
            var uq = up * 4;
            if (d[uq] === tr && d[uq + 1] === tg && d[uq + 2] === tb && d[uq + 3] === ta) {
              if (!spanUp && top < stack.length) { stack[top++] = up; spanUp = true; }
            } else spanUp = false;
          } else spanUp = false;
        }
        if (y < h - 1) {
          var dn = left + w;
          if (!m[dn]) {
            var dq = dn * 4;
            if (d[dq] === tr && d[dq + 1] === tg && d[dq + 2] === tb && d[dq + 3] === ta) {
              if (!spanDown && top < stack.length) { stack[top++] = dn; spanDown = true; }
            } else spanDown = false;
          } else spanDown = false;
        }
        left++; lx++;
      }
    }
    return filled;
  }

  var colorData = null;

  function doFillAt(pt) {
    if (!mask) return;
    colorData = ctx.getImageData(0, 0, art.w, art.h);
    var rgb = hexToRgb(color);
    var n = floodFill(pt.x, pt.y, rgb);
    if (n > 0) {
      ctx.putImageData(colorData, 0, 0);
      scheduleWork();
    } else if (n === -1) {
      toast('선 위예요. 칸 안쪽을 눌러 주세요', 2000);
    }
    if (!noteEl.hidden && noteEl.textContent.indexOf('콕') >= 0) hideNoteNow();
  }

  /* ---------- 붓 너비 ---------- */
  function brushWidth() {
    return Math.max(8, Math.round(Math.min(art.w, art.h) / 26));
  }
  function eraseFactor() {
    return eraserSize === 'small' ? 0.5 : eraserSize === 'large' ? 1.9 : 1;
  }

  /* ================= 질감 붓 4종 (순수 캔버스 창작 기법) ================= */
  var scratchCv = document.createElement('canvas');
  var scratchCtx = scratchCv.getContext('2d');
  var brushPat = null;

  function seeded(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeGrain(size, kind) {
    var c = document.createElement('canvas');
    c.width = size; c.height = size;
    var x = c.getContext('2d');
    var id = x.createImageData(size, size);
    var d = id.data;
    var rnd = seeded(kind === 'pencil' ? 7319 : 4421);
    if (kind === 'pencil') {
      for (var i = 0; i < size * size; i++) {
        var r = rnd();
        var a = (r < 0.24) ? rnd() * 0.22 : 0.62 + rnd() * 0.38;
        d[i * 4] = 255; d[i * 4 + 1] = 255; d[i * 4 + 2] = 255; d[i * 4 + 3] = Math.round(a * 255);
      }
    } else {
      var bw = Math.max(2, Math.round(size / 12));
      var bs = Math.ceil(size / bw);
      var blocks = new Float32Array(bs * bs);
      for (var b = 0; b < blocks.length; b++) blocks[b] = rnd();
      for (var y = 0; y < size; y++) {
        for (var xx = 0; xx < size; xx++) {
          var bi = Math.floor(y / bw) * bs + Math.floor(xx / bw);
          var bv = blocks[bi];
          var rr = rnd();
          var aa = (bv < 0.26) ? rr * 0.22 : 0.55 + 0.45 * rr;
          var p = (y * size + xx) * 4;
          d[p] = 255; d[p + 1] = 255; d[p + 2] = 255; d[p + 3] = Math.round(aa * 255);
        }
      }
    }
    x.putImageData(id, 0, 0);
    return c;
  }

  function getBrushPat() {
    if (brushPat) return brushPat;
    var pc = makeGrain(96, 'pencil');
    var cc = makeGrain(72, 'crayon');
    brushPat = {
      pencil: { tile: 96, pattern: scratchCtx.createPattern(pc, 'repeat') },
      crayon: { tile: 72, pattern: scratchCtx.createPattern(cc, 'repeat') }
    };
    return brushPat;
  }

  /* 조그만 임시 캔버스에 한 토막을 그린 뒤 종이 결 패턴으로 뚫어(마스크) 본 캔버스에 얹는다 */
  function maskedStroke(p0, p1, pad, drawFn, pat) {
    var minx = Math.max(0, Math.floor(Math.min(p0.x, p1.x) - pad));
    var miny = Math.max(0, Math.floor(Math.min(p0.y, p1.y) - pad));
    var maxx = Math.min(art.w, Math.ceil(Math.max(p0.x, p1.x) + pad));
    var maxy = Math.min(art.h, Math.ceil(Math.max(p0.y, p1.y) + pad));
    var w = maxx - minx, h = maxy - miny;
    if (w <= 0 || h <= 0) return;
    scratchCv.width = w; scratchCv.height = h;
    var s = scratchCtx;
    s.save();
    s.translate(-minx, -miny);
    drawFn(s);
    s.restore();
    s.save();
    s.globalCompositeOperation = 'destination-in';
    var t = pat.tile;
    var tx = -(minx % t), ty = -(miny % t);
    s.setTransform(1, 0, 0, 1, tx, ty);
    s.fillStyle = pat.pattern;
    s.fillRect(-tx - 1, -ty - 1, w + t + 2, h + t + 2);
    s.restore();
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(scratchCv, 0, 0, w, h, minx, miny, w, h);
    ctx.restore();
  }

  function plainSeg(p0, p1) {
    var lw = brushWidth();
    var same = (p0.x === p1.x && p0.y === p1.y);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    if (same) {
      ctx.beginPath(); ctx.arc(p1.x, p1.y, lw / 2, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
    }
    ctx.restore();
  }

  function eraseSeg(p0, p1) {
    var lw = brushWidth() * eraseFactor();
    var same = (p0.x === p1.x && p0.y === p1.y);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#000';
    ctx.fillStyle = '#000';
    if (same) {
      ctx.beginPath(); ctx.arc(p1.x, p1.y, lw / 2, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
    }
    ctx.restore();
  }

  /* ① 색연필 — 가는 심 가닥 여러 올 + 종이 결 구멍 */
  function pencilSeg(p0, p1) {
    var R = brushWidth() * 0.66;
    var dx = p1.x - p0.x, dy = p1.y - p0.y;
    var len = Math.sqrt(dx * dx + dy * dy);
    var nx = len ? -dy / len : 0, ny = len ? dx / len : 1;
    var pat = getBrushPat().pencil;
    var pad = R * 1.5 + 6;
    maskedStroke(p0, p1, pad, function (s) {
      s.lineCap = 'round'; s.lineJoin = 'round';
      s.strokeStyle = color; s.fillStyle = color;
      s.globalAlpha = 0.24; s.lineWidth = R * 1.1;
      if (len < 0.5) { s.beginPath(); s.arc(p1.x, p1.y, R * 0.62, 0, 6.2832); s.fill(); }
      else { s.beginPath(); s.moveTo(p0.x, p0.y); s.lineTo(p1.x, p1.y); s.stroke(); }
      // 가운데 굵은 심
      s.globalAlpha = 0.34; s.lineWidth = R * 0.30;
      if (len < 0.5) { s.beginPath(); s.arc(p1.x, p1.y, R * 0.18, 0, 6.2832); s.fill(); }
      else { s.beginPath(); s.moveTo(p0.x, p0.y); s.lineTo(p1.x, p1.y); s.stroke(); }
      for (var i = 0; i < 7; i++) {
        var off = (Math.random() * 2 - 1) * R * 0.62;
        var ox = nx * off, oy = ny * off;
        s.globalAlpha = 0.30 + Math.random() * 0.36;
        s.lineWidth = Math.max(1.3, R * (0.14 + Math.random() * 0.18));
        if (len < 0.5) {
          s.beginPath(); s.arc(p1.x + ox * 0.5, p1.y + oy * 0.5, R * 0.16, 0, 6.2832); s.fill();
        } else {
          s.beginPath();
          s.moveTo(p0.x + ox, p0.y + oy);
          s.lineTo(p1.x + ox + (Math.random() * 2 - 1) * R * 0.18,
                   p1.y + oy + (Math.random() * 2 - 1) * R * 0.18);
          s.stroke();
        }
      }
    }, pat);
  }

  /* ② 크레파스 — 두꺼운 밀랍 토막 + 성긴 결 구멍 + 울퉁불퉁한 가장자리 */
  function crayonSeg(p0, p1) {
    var R = brushWidth() * 1.20;
    var dx = p1.x - p0.x, dy = p1.y - p0.y;
    var len = Math.sqrt(dx * dx + dy * dy);
    var nx = len ? -dy / len : 0, ny = len ? dx / len : 1;
    var pat = getBrushPat().crayon;
    var pad = R * 1.4 + 6;
    maskedStroke(p0, p1, pad, function (s) {
      s.lineCap = 'round'; s.lineJoin = 'round';
      s.strokeStyle = color; s.fillStyle = color;
      s.globalAlpha = 0.92; s.lineWidth = R;
      if (len < 0.5) { s.beginPath(); s.arc(p1.x, p1.y, R * 0.5, 0, 6.2832); s.fill(); }
      else { s.beginPath(); s.moveTo(p0.x, p0.y); s.lineTo(p1.x, p1.y); s.stroke(); }
      for (var i = 0; i < 2; i++) {
        var off = (Math.random() < 0.5 ? -1 : 1) * R * (0.22 + Math.random() * 0.2);
        var ox = nx * off, oy = ny * off;
        s.globalAlpha = 0.5; s.lineWidth = R * 0.5;
        if (len < 0.5) {
          s.beginPath(); s.arc(p1.x + ox * 0.5, p1.y + oy * 0.5, R * 0.22, 0, 6.2832); s.fill();
        } else {
          s.beginPath(); s.moveTo(p0.x + ox, p0.y + oy); s.lineTo(p1.x + ox, p1.y + oy); s.stroke();
        }
      }
    }, pat);
  }

  /* ③ 수채화 번짐 — 물을 머금은 듯한 부드러운 원형 번짐과 물방울 */
  function watercolorSeg(p0, p1) {
    var R = brushWidth() * 1.1;
    var dx = p1.x - p0.x, dy = p1.y - p0.y;
    var len = Math.sqrt(dx * dx + dy * dy);
    var steps = Math.max(1, Math.round(len / (R * 0.30)));
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    for (var i = 0; i <= steps; i++) {
      var t = steps ? i / steps : 0;
      var x = p0.x + dx * t + (Math.random() * 2 - 1) * R * 0.12;
      var y = p0.y + dy * t + (Math.random() * 2 - 1) * R * 0.12;
      var rr = R * (0.78 + Math.random() * 0.55);
      var g = ctx.createRadialGradient(x, y, rr * 0.05, x, y, rr);
      g.addColorStop(0, rgbaStr(color, 0.20));
      g.addColorStop(0.55, rgbaStr(color, 0.11));
      g.addColorStop(1, rgbaStr(color, 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, rr, 0, 6.2832); ctx.fill();
      if (Math.random() < 0.16) {
        var ang = Math.random() * 6.2832;
        var dd = rr * (0.85 + Math.random() * 0.5);
        var br = R * (0.12 + Math.random() * 0.22);
        var bx = x + Math.cos(ang) * dd, by = y + Math.sin(ang) * dd;
        var g2 = ctx.createRadialGradient(bx, by, 0, bx, by, br);
        g2.addColorStop(0, rgbaStr(color, 0.16));
        g2.addColorStop(1, rgbaStr(color, 0));
        ctx.fillStyle = g2;
        ctx.beginPath(); ctx.arc(bx, by, br, 0, 6.2832); ctx.fill();
      }
    }
    ctx.restore();
  }

  /* ④ 유화 — 두꺼운 물감 바탕 + 붓결 줄무늬 + 밝은 능선 */
  function oilSeg(p0, p1) {
    var R = brushWidth() * 1.32;
    var dx = p1.x - p0.x, dy = p1.y - p0.y;
    var len = Math.sqrt(dx * dx + dy * dy);
    var nx = len ? -dy / len : 0, ny = len ? dx / len : 1;
    var same = len < 0.75;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.globalAlpha = 0.97; ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = R;
    if (same) { ctx.beginPath(); ctx.arc(p1.x, p1.y, R / 2, 0, 6.2832); ctx.fill(); }
    else { ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke(); }
    var passes = [
      { off: -0.36, w: 0.20, col: shade(color, 0.46), a: 0.55 },
      { off: -0.13, w: 0.12, col: shade(color, 0.20), a: 0.52 },
      { off: 0.15, w: 0.12, col: shade(color, -0.20), a: 0.46 },
      { off: 0.36, w: 0.18, col: shade(color, -0.36), a: 0.50 }
    ];
    for (var i = 0; i < passes.length; i++) {
      var ps = passes[i];
      var ox = nx * R * ps.off, oy = ny * R * ps.off;
      ctx.globalAlpha = ps.a; ctx.strokeStyle = ps.col; ctx.fillStyle = ps.col; ctx.lineWidth = R * ps.w;
      if (same) { ctx.beginPath(); ctx.arc(p1.x + ox * 0.5, p1.y + oy * 0.5, R * ps.w * 0.55, 0, 6.2832); ctx.fill(); }
      else { ctx.beginPath(); ctx.moveTo(p0.x + ox, p0.y + oy); ctx.lineTo(p1.x + ox, p1.y + oy); ctx.stroke(); }
    }
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = shade(color, 0.62); ctx.fillStyle = shade(color, 0.62); ctx.lineWidth = R * 0.1;
    var hx = nx * -R * 0.42, hy = ny * -R * 0.42;
    if (same) { ctx.beginPath(); ctx.arc(p1.x + hx * 0.5, p1.y + hy * 0.5, R * 0.09, 0, 6.2832); ctx.fill(); }
    else { ctx.beginPath(); ctx.moveTo(p0.x + hx, p0.y + hy); ctx.lineTo(p1.x + hx, p1.y + hy); ctx.stroke(); }
    ctx.restore();
  }

  function strokeTo(p) {
    if (!lastPt) lastPt = p;
    if (mode === 'erase') { eraseSeg(lastPt, p); lastPt = p; return; }
    if (brushType === 'pencil') pencilSeg(lastPt, p);
    else if (brushType === 'crayon') crayonSeg(lastPt, p);
    else if (brushType === 'watercolor') watercolorSeg(lastPt, p);
    else if (brushType === 'oil') oilSeg(lastPt, p);
    else plainSeg(lastPt, p);
    lastPt = p;
  }

  /* ---------- 터치/마우스 ---------- */
  sheetEl.addEventListener('pointerdown', function (e) {
    if (!mask) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    try { sheetEl.setPointerCapture(e.pointerId); } catch (err) {}
    var p = mapPoint(e);

    if (!noteEl.hidden) hideNoteNow();

    if (mode === 'sticker') {
      var hit = hitSticker(p);
      if (hit) {
        selStickerId = hit.id;
        stkDrag = { id: hit.id, dx: p.x - hit.x, dy: p.y - hit.y, moved: false };
      } else {
        selStickerId = null;
        stkDrag = null;
      }
      renderStickers();
      syncToolRows();
      return;
    }

    if (mode === 'fill') {
      snapshot();
      doFillAt(p);
    } else {
      snapshot();
      drawing = true;
      lastPt = p;
      strokeTo(p);
    }
  });

  sheetEl.addEventListener('pointermove', function (e) {
    if (stkDrag) {
      var st = findSticker(stkDrag.id);
      if (!st) return;
      e.preventDefault();
      if (!stkDrag.moved) {
        stkDrag.moved = true;
        pushSnapshot(snapshotState());
      }
      var p = mapPoint(e);
      st.x = Math.round(p.x - stkDrag.dx);
      st.y = Math.round(p.y - stkDrag.dy);
      renderStickers();
      return;
    }
    if (!drawing || !mask) return;
    e.preventDefault();
    strokeTo(mapPoint(e));
  });

  function endStroke() {
    if (stkDrag) {
      if (stkDrag.moved) scheduleWork();
      stkDrag = null;
      return;
    }
    if (!drawing) return;
    drawing = false;
    lastPt = null;
    scheduleWork();
  }
  sheetEl.addEventListener('pointerup', endStroke);
  sheetEl.addEventListener('pointercancel', endStroke);
  sheetEl.addEventListener('pointerleave', function (e) { if (drawing) endStroke(e); });
  sheetEl.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  /* ---------- 작업 자동 보관 ---------- */
  function scheduleWork() {
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(saveWork, 700);
  }

  function saveWork() {
    if (!art.w) return;
    try {
      var url = cv.toDataURL('image/png');
      localStorage.setItem(KEY_WORK, JSON.stringify({ id: currentId, url: url, stickers: stickers, t: Date.now() }));
    } catch (e) { /* 저장 공간이 부족하면 조용히 넘어갑니다 */ }
  }

  function restoreWork(id) {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY_WORK) || 'null'); } catch (e) {}
    if (!saved || saved.id !== id) return;
    if (saved.stickers && saved.stickers.length) {
      stickers = saved.stickers.filter(function (s) { return s && STICKER_KEYS[s.key]; });
      if (stickers.length) { loadStickerAssets(); renderStickers(); syncToolRows(); }
    }
    if (!saved.url) return;
    var img = new Image();
    img.onload = function () {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, art.w, art.h);
      ctx.drawImage(img, 0, 0, art.w, art.h);
      ctx.restore();
      toast('지난번에 칠하던 그림을 불러왔어요', 2200);
    };
    img.src = saved.url;
  }

  /* ---------- 저장(내려받기) ---------- */
  function savePng() {
    if (!art.w) { toast('도안을 먼저 열어 주세요'); return; }
    var d = null;
    var list = bk().designs;
    for (var i = 0; i < list.length; i++) { if (list[i].id === currentId) { d = list[i]; break; } }

    var stkCanvas = document.createElement('canvas');
    stkCanvas.width = art.w;
    stkCanvas.height = art.h;
    drawStickersTo(stkCanvas.getContext('2d'), false);

    var c = document.createElement('canvas');
    c.width = art.w;
    c.height = art.h;
    var o = c.getContext('2d');
    o.fillStyle = '#FFFFFF';
    o.fillRect(0, 0, c.width, c.height);
    o.drawImage(cv, 0, 0);
    o.drawImage(linesImg, 0, 0, c.width, c.height);
    o.drawImage(stkCanvas, 0, 0);

    var idx = designIndex(currentId);
    var no = (idx < 10 ? '0' : '') + idx;
    var name = (bk().id === 2 ? '할머니의비밀정원_' : '마음을채우는컬러링북_') + no + '_' + (d ? d.title : '') + '.png';

    var finish = function (blob) {
      if (!blob) { toast('저장하지 못했어요. 다시 시도해 주세요'); return; }
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
      markDone(currentId);
      Array.prototype.forEach.call(gridEl.querySelectorAll('.card'), function (card) {
        if (parseInt(card.dataset.id, 10) === currentId) card.classList.add('is-done');
      });
      toast('그림을 저장했어요. 사진첩이나 다운로드 폴더를 확인해 보세요', 3200);
    };

    if (c.toBlob) { c.toBlob(finish, 'image/png'); }
    else {
      var dataUrl = c.toDataURL('image/png');
      var a2 = document.createElement('a');
      a2.href = dataUrl; a2.download = name;
      document.body.appendChild(a2); a2.click(); a2.remove();
      markDone(currentId);
      toast('그림을 저장했어요');
    }
  }

  $('#btn-save').addEventListener('click', savePng);
  $('#btn-undo').addEventListener('click', undo);
  $('#btn-reset').addEventListener('click', resetAll);

  /* ---------- 뒤로 가기 ---------- */
  $('#btn-back').addEventListener('click', function () {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      showScreen('home');
    }
  });

  window.addEventListener('popstate', function () {
    saveWork();
    showScreen('home');
  });

  /* ---------- 홈 화면에 추가 ---------- */
  function openModal(title, html) {
    modalTitle.textContent = title;
    modalBody.innerHTML = html;
    modalEl.hidden = false;
  }
  $('#modal-ok').addEventListener('click', function () { modalEl.hidden = true; });
  modalEl.addEventListener('click', function (e) { if (e.target === modalEl) modalEl.hidden = true; });

  function installTipHtml() {
    var ua = navigator.userAgent || '';
    var isIOS = /iPhone|iPad|iPod/i.test(ua);
    if (isIOS) {
      return '<p>아이폰은 사파리에서 이렇게 하시면 됩니다.</p>' +
        '<ol><li>화면 아래쪽의 <b>공유</b> 버튼(네모에서 화살표가 나오는 모양)을 누릅니다.</li>' +
        '<li>목록을 조금 내려 <b>홈 화면에 추가</b>를 누릅니다.</li>' +
        '<li>오른쪽 위 <b>추가</b>를 누릅니다.</li></ol>' +
        '<p>홈 화면에 생긴 <b>컬러링북</b> 아이콘을 누르면 앱처럼 열립니다.</p>';
    }
    return '<p>안드로이드 크롬에서 이렇게 하시면 됩니다.</p>' +
      '<ol><li>오른쪽 위의 <b>점 세 개(⋮)</b>를 누릅니다.</li>' +
      '<li><b>앱 설치</b> 또는 <b>홈 화면에 추가</b>를 누릅니다.</li>' +
      '<li><b>설치</b>를 누르면 홈 화면에 아이콘이 생깁니다.</li></ol>' +
      '<p>인터넷이 없어도 한 번 열어 둔 도안은 열립니다.</p>';
  }

  $('#btn-install').addEventListener('click', function () {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      deferredPrompt.userChoice.then(function () { deferredPrompt = null; });
    } else {
      openModal('홈 화면에 추가하기', installTipHtml());
    }
  });

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredPrompt = e;
  });

  /* ---------- 시작 ---------- */
  try {
    var savedBook = parseInt(localStorage.getItem(KEY_BOOK) || '0', 10);
    if (savedBook >= 0 && savedBook < BOOKS.length) bookIdx = savedBook;
  } catch (e) {}
  buildBooks();
  buildChips();
  buildPalette();
  buildStickerList();
  renderGrid();
  updateHead();
  setMode('fill');
  document.querySelector('.swatch[data-c="' + COLORS[4] + '"]').classList.add('is-on');
  showScreen('home');
  syncToolRows();

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }

  // 해시로 도안 바로 열기(#12, 2권은 #b2-12)
  var hash = (location.hash || '').replace('#', '');
  var m2 = /^b(\d+)-(\d+)$/.exec(hash);
  if (m2) {
    var bi = parseInt(m2[1], 10) - 1;
    if (bi >= 0 && bi < BOOKS.length) {
      bookIdx = bi;
      buildBooks(); buildChips(); renderGrid(); updateHead();
      var want = bk().designs[parseInt(m2[2], 10) - 1];
      if (want) setTimeout(function () { openDesign(want.id, false); }, 80);
    }
  } else {
    var hashId = parseInt(hash, 10);
    if (hashId) { setTimeout(function () { openDesign(hashId, false); }, 80); }
  }
})();
