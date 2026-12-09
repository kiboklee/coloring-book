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

  var $ = function (s) { return document.querySelector(s); };

  var screenHome = $('#screen-home');
  var screenPaint = $('#screen-paint');
  var chipsEl = $('#chips');
  var gridEl = $('#grid');
  var stageEl = $('#stage');
  var sheetEl = $('#sheet');
  var cv = $('#cv');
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
  var undoStack = [];
  var MAX_HISTORY = 12;
  var drawing = false;
  var lastPt = null;
  var activeChapter = 0;
  var deferredPrompt = null;
  var fillStack = null;
  var autosaveTimer = 0;
  var hintShown = false;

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

  /* ---------- 토스트 ---------- */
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
      html += '<button class="card' + (done.indexOf(d.id) >= 0 ? ' is-done' : '') + '" data-id="' + d.id + '">' +
        '<div class="thumb" style="--sheet:url(' + b.sheet + ');--c:' + c + ';--r:' + r + '" role="img" aria-label="' + d.title + ' 도안">' +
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
      if (mode === 'erase') setMode('fill');
    });
  }

  function setMode(m) {
    mode = m;
    Array.prototype.forEach.call(document.querySelectorAll('.mode'), function (b) {
      b.classList.toggle('is-on', b.dataset.mode === m);
    });
    if (m === 'brush') toast('손가락으로 문질러 칠해 보세요', 1600);
    if (m === 'erase') toast('지우고 싶은 곳을 문질러 주세요', 1600);
  }

  document.querySelectorAll('.mode').forEach(function (b) {
    b.addEventListener('click', function () { setMode(b.dataset.mode); });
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

    paintNo.textContent = (idx < 10 ? '0' : '') + idx;
    paintName.textContent = d.title;
    $('.paint-title span').textContent = (idx < 10 ? '0' : '') + idx;

    cv.width = d.w;
    cv.height = d.h;
    ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.clearRect(0, 0, d.w, d.h);

    noteEl.hidden = false;
    noteEl.textContent = '도안을 불러오는 중이에요…';

    showScreen('paint');
    fitStage();

    if (push) { try { window.history.pushState({ paint: id }, '', '#' + id); } catch (e) {} }

    var done = function () {
      buildMask();
      fitStage();
      restoreWork(id);
      noteEl.hidden = true;
      maybeHint();
      scrollTopZero();
    };

    linesImg.onload = done;
    linesImg.onerror = function () {
      noteEl.hidden = false;
      noteEl.textContent = '도안을 불러오지 못했어요. 잠시 후 다시 열어 주세요.';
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
    noteEl.hidden = false;
    noteEl.textContent = '칸 안쪽을 콕 누르면 색이 채워져요';
    setTimeout(function () { if (noteEl.textContent.indexOf('콕') >= 0) noteEl.hidden = true; }, 4200);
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
  function snapshot() {
    try {
      undoStack.push(cv.toDataURL('image/png'));
      if (undoStack.length > MAX_HISTORY) undoStack.shift();
    } catch (e) {}
  }

  function undo() {
    if (!undoStack.length) { toast('되돌릴 단계가 없어요'); return; }
    var url = undoStack.pop();
    var img = new Image();
    img.onload = function () {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, art.w, art.h);
      ctx.drawImage(img, 0, 0, art.w, art.h);
      ctx.restore();
      scheduleWork();
    };
    img.src = url;
  }

  function resetAll() {
    if (!art.w) return;
    snapshot();
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, art.w, art.h);
    ctx.restore();
    try { localStorage.removeItem(KEY_WORK); } catch (e) {}
    toast('처음 상태로 돌아갔어요');
  }

  /* ---------- 색 채우기(플러드 필) ---------- */
  function hexToRgb(h) {
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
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
    if (!noteEl.hidden && noteEl.textContent.indexOf('콕') >= 0) noteEl.hidden = true;
  }

  /* ---------- 브러시 ---------- */
  function brushWidth() {
    return Math.max(8, Math.round(Math.min(art.w, art.h) / 26));
  }

  function strokeTo(p) {
    var lw = brushWidth();
    ctx.save();
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (mode === 'erase') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.fillStyle = 'rgba(0,0,0,1)';
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
    }
    if (lastPt && (lastPt.x !== p.x || lastPt.y !== p.y)) {
      ctx.beginPath();
      ctx.moveTo(lastPt.x, lastPt.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(p.x, p.y, lw / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    lastPt = p;
  }

  /* ---------- 터치/마우스 ---------- */
  sheetEl.addEventListener('pointerdown', function (e) {
    if (!mask) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    try { sheetEl.setPointerCapture(e.pointerId); } catch (err) {}
    var p = mapPoint(e);

    if (!noteEl.hidden) noteEl.hidden = true;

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
    if (!drawing || !mask) return;
    e.preventDefault();
    strokeTo(mapPoint(e));
  });

  function endStroke(e) {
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
      localStorage.setItem(KEY_WORK, JSON.stringify({ id: currentId, url: url, t: Date.now() }));
    } catch (e) { /* 저장 공간이 부족하면 조용히 넘어갑니다 */ }
  }

  function restoreWork(id) {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY_WORK) || 'null'); } catch (e) {}
    if (!saved || saved.id !== id || !saved.url) return;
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
    var c = document.createElement('canvas');
    c.width = art.w;
    c.height = art.h;
    var o = c.getContext('2d');
    o.fillStyle = '#FFFFFF';
    o.fillRect(0, 0, c.width, c.height);
    o.drawImage(cv, 0, 0);
    o.drawImage(linesImg, 0, 0, c.width, c.height);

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
      var a = document.createElement('a');
      a.href = dataUrl; a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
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
  renderGrid();
  updateHead();
  setMode('fill');
  document.querySelector('.swatch[data-c="' + COLORS[4] + '"]').classList.add('is-on');
  showScreen('home');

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
