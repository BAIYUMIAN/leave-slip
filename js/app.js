/*!
 * 虚拟假条生成器 — app.js
 * 本文件负责本页的交互逻辑，不改变 虚拟假条生成器 视图的布局：
 *   1) 顶部三个标签页在 base / edit / flow 之间切换（浮层，可用 #edit、#flow 直达）
 *   2) 编辑界面可修改表单全部字段，实时同步到正文
 *   3) 请假时长按起止时间自动算；请假事由由 原因 / 类别 / 住宿 / 地点 / 交通 自动拼成，
 *      编辑页以卡片预览，正文里就是这段话本身
 *   4) 材料区支持选择本地图片：图片落进材料条目的图位（结构一致），
 *      并在编辑页的“实际效果”卡片里实时镜像
 *   5) 流程界面可设置申请人/辅导员信息，审批用时自动算
 * 初始状态不含任何示例数据，除结构性文案（标题、状态）外一切为空。
 */
(function () {
  'use strict';

  /* ---------- 数据（初始全空） ---------- */
  var DEFAULTS = {
    no: '',
    title: '本科生请假申请',
    name: '', sid: '', sex: '男', age: '', college: '', klass: '', phone: '',
    sick: '', symptom: '', visited: '', hospital: '', diagnosis: '',
    start: '', end: '',
    leaveType: '', cause: '', stayDorm: '', dest: '', traffic: '',
    leave: '', parentKnow: '是', parentPhone: '',
    statusText: '已通过',
    reviewer: '', reviewerSex: '男', role: '辅导员',
    submitAt: '', approvedAt: ''
  };

  /* ---------- 本地草稿 ---------- */
  var DRAFT_KEY = 'leave-slip:draft:v1';

  var LABELS = {
    no: '编号', name: '姓名', sid: '学号', sex: '性别', age: '年龄',
    college: '所在学院', klass: '所在班级', phone: '手机号码',
    sick: '是否因病', symptom: '主要症状', visited: '是否就诊',
    hospital: '就诊医院', diagnosis: '诊断结果',
    start: '请假开始时间', end: '请假结束时间', days: '请假时长',
    leave: '是否离校', parentKnow: '家长是否知情', parentPhone: '家长联系方式',
    reason: '请假事由'
  };

  var state;

  /* ---------- 小工具 ---------- */
  function each(sel, fn) {
    var nodes = document.querySelectorAll(sel);
    for (var i = 0; i < nodes.length; i++) fn(nodes[i], i);
  }
  function setText(sel, text) {
    var el = document.querySelector(sel);
    if (el) el.textContent = text;
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function fmtTime(v) {
    if (!v) return '';
    var s = String(v).replace('T', ' ');
    return s.length > 16 ? s.slice(0, 16) : s;
  }
  function toDate(v) {
    if (!v) return null;
    var d = new Date(String(v).replace(' ', 'T'));
    return isNaN(d.getTime()) ? null : d;
  }
  /* 毫秒 → "30天" / "1天2小时" / "5小时" / "30分钟" */
  function fmtDuration(ms) {
    if (!(ms > 0)) return '';
    var mins = Math.round(ms / 60000);
    var d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60), m = mins % 60;
    var out = '';
    if (d) out += d + '天';
    if (h) out += h + '小时';
    if (m) out += m + '分钟';
    return out;
  }
  function span(a, b) {
    var x = toDate(a), y = toDate(b);
    if (!x || !y || y <= x) return '';
    return fmtDuration(y - x);
  }
  function leaveSpan() { return span(state.start, state.end); }
  function usedSpan() { return span(state.submitAt, state.approvedAt); }
  /* "2026-12-01T09:30" → "12月1日（周二）上午9:30" */
  function cnTime(v) {
    var d = toDate(v);
    if (!d) return '';
    var h = d.getHours(), m = d.getMinutes();
    var ap, hh;
    if (h === 0) { ap = '凌晨'; hh = 0; }
    else if (h < 6) { ap = '凌晨'; hh = h; }
    else if (h < 12) { ap = '上午'; hh = h; }
    else if (h === 12) { ap = '中午'; hh = 12; }
    else if (h < 18) { ap = '下午'; hh = h - 12; }
    else { ap = '晚上'; hh = h - 12; }
    return (d.getMonth() + 1) + '月' + d.getDate() + '日（周' +
      '日一二三四五六'.charAt(d.getDay()) + '）' + ap + hh + ':' + ('0' + m).slice(-2);
  }

  /* ---------- 请假事由：自动拼句 ---------- */
  var PH = '＿＿';
  function seg(v, html) {
    if (v) return html ? esc(v) : v;
    return html ? '<span class="ph">' + PH + '</span>' : PH;
  }
  function composeReason(html) {
    var s = cnTime(state.start), e = cnTime(state.end), days = leaveSpan();
    var stay = state.stayDorm === '是' ? '在学校宿舍住宿'
      : state.stayDorm === '否' ? '不在学校宿舍住宿' : '';
    return '老师您好，我因' + seg(state.cause, html) + '，申请' + seg(state.leaveType, html) + '。'
      + '请假时间为' + seg(s, html) + '至' + seg(e, html) + '，共计' + seg(days, html) + '，'
      + '期间' + seg(stay, html) + '，'
      + '前往地点为' + seg(state.dest, html) + '。'
      + '往返交通为' + seg(state.traffic, html) + '，' + seg(e, html) + '前返校，不影响课程安排。'
      + '家长知情并同意。请老师批准。';
  }

  /* ---------- 渲染 ---------- */
  /* 正文内容改过就把导出预览标记为过期，进导出页时重新栅格化，
     没改过则复用上一次的成图，省一次重算 */
  var exportDirty = true;
  function renderBase() {
    exportDirty = true;
    each('[data-f]', function (p) {
      var k = p.getAttribute('data-f');
      var label = LABELS[k] || k;
      var v;
      if (k === 'reason') v = (freeMode && freeReason) ? freeReason : composeReason(false);
      else if (k === 'days') v = leaveSpan() || '—';
      else if (k === 'start' || k === 'end') v = fmtTime(state[k]);
      else v = state[k];
      v = (v == null ? '' : String(v));
      p.textContent = v ? (label + ': ' + v) : (label + ':');
    });
    setText('#title', state.title);
    setText('#applicant-name', state.name || '');
    setText('#startTime', fmtTime(state.submitAt));
    setText('#reply-name', state.reviewer || '');
    setText('#reply-role', state.role ? '【' + state.role + '】' : '');
    setText('#reply-status', state.statusText || '');
    setText('#reply-time', fmtTime(state.approvedAt));
    setText('#reply-duration', '用时' + (usedSpan() || '—'));
    renderReasonCard();
    renderDerived();
    syncConditionalReq();
  }

  /* ---------- 请假事由：自动生成 / 自由编辑 ---------- */
  var freeMode = false;
  var freeReason = '';
  var freeBtn = document.getElementById('btn-free-reason');
  var FREE_REQ = ['leaveType', 'cause', 'stayDorm', 'dest', 'traffic'];

  function renderReasonCard() {
    exportDirty = true;
    var card = document.getElementById('reason-preview');
    if (card) {
      if (freeMode) {
        card.setAttribute('contenteditable', 'true');
        if (!card.getAttribute('data-filled')) {
          card.innerHTML = freeReason ? esc(freeReason) : composeReason(true);
          card.setAttribute('data-filled', '1');
        }
      } else {
        card.removeAttribute('contenteditable');
        card.removeAttribute('data-filled');
        card.innerHTML = composeReason(true);
      }
    }
    var hint = document.getElementById('reason-hint');
    if (hint) hint.textContent = freeMode ? '由上述字段自动生成，也可自由编辑' : '由上述字段自动生成';
    if (freeBtn) {
      freeBtn.classList.toggle('on', freeMode);
      freeBtn.textContent = freeMode ? '自动生成' : '自由编辑';
    }
    /* 自由编辑时，只服务于自动拼句的字段不再必填 */
    FREE_REQ.forEach(function (k) {
      var el = document.querySelector('#page-edit [data-bind="' + k + '"]');
      if (!el || !el.closest) return;
      var row = el.closest('.set-row');
      var label = row ? row.querySelector('label') : null;
      if (!label) return;
      if (freeMode) label.classList.remove('req');
      else if (k !== 'traffic') label.classList.add('req');
    });
  }
  if (freeBtn) {
    freeBtn.addEventListener('click', function (ev) {
      ev.preventDefault();
      freeMode = !freeMode;
      if (!freeMode) freeReason = '';
      renderReasonCard();
      renderBase();
      writeDraft();
    });
  }
  (function bindReasonEditing() {
    var card = document.getElementById('reason-preview');
    if (!card) return;
    card.addEventListener('input', function () {
      if (!freeMode) return;
      freeReason = card.innerText.replace(/\u00a0/g, ' ').trim();
      each('[data-f="reason"]', function (p) {
        p.textContent = freeReason ? ('请假事由: ' + freeReason) : '请假事由:';
      });
      writeDraft();
    });
  })();
  /* 是否因病=是 时，症状/就诊/医院/诊断才标必填 */
  var COND_REQ = ['symptom', 'visited', 'hospital', 'diagnosis'];
  function syncConditionalReq() {
    var on = state.sick === '是';
    COND_REQ.forEach(function (k) {
      var el = document.querySelector('#page-edit [data-bind="' + k + '"]');
      if (!el) return;
      var row = el.closest ? el.closest('.set-row') : null;
      var label = row ? row.querySelector('label') : null;
      if (label) {
        if (on) label.classList.add('req');
        else label.classList.remove('req');
      }
    });
  }
  function renderDerived() {
    var d = leaveSpan(), u = usedSpan();
    each('[data-bind="days"]', function (el) { el.value = d || '—'; });
    each('[data-bind="used"]', function (el) { el.value = u || '—'; });
  }
  function fillInputs() {
    each('[data-bind]', function (el) {
      var k = el.getAttribute('data-bind');
      if (k === 'days' || k === 'used') return;
      el.value = state[k] == null ? '' : state[k];
    });
    renderDerived();
  }

  /* ---------- 字段输入绑定 ---------- */
  function onInput(el) {
    var k = el.getAttribute('data-bind');
    if (k === 'days' || k === 'used') return;
    state[k] = el.value;
    /* 选“住宿假”时，默认不在宿舍住宿，省一步 */
    if (k === 'leaveType' && el.value === '住宿假' && !state.stayDorm) {
      state.stayDorm = '否';
      each('[data-bind="stayDorm"]', function (o) { o.value = '否'; });
    }
    each('[data-bind="' + k + '"]', function (other) {
      if (other !== el) other.value = el.value;
    });
    renderBase();
    scheduleDraft();
  }
  each('[data-bind]', function (el) {
    if (el.hasAttribute('readonly')) return;
    el.addEventListener('input', function () { onInput(el); });
    el.addEventListener('change', function () { onInput(el); });
  });

  /* ---------- 视图切换 ---------- */
  var BASE_NODES = '#info-panel,#detail-content-view,#read';
  var TAB_BTN = { base: '#btn-base', edit: '#btn-form', flow: '#btn-flow', qr: '#btn-base', data: '#btn-base' };
  var TAB_OF = { 'btn-base': 'base', 'btn-form': 'edit', 'btn-flow': 'flow' };
  var HASH = { base: '#base', edit: '#edit', flow: '#flow', qr: '#qr', data: '#data' };
  var PANES = { edit: 1, flow: 1, qr: 1, data: 1 };

  function show(view) {
    if (!PANES[view]) view = 'base';
    var isBase = view === 'base';
    each(BASE_NODES, function (el) { el.style.display = isBase ? '' : 'none'; });
    each('.view-pane', function (el) {
      el.style.display = (el.id === 'page-' + view) ? 'block' : 'none';
    });
    each('#btn-base,#btn-form,#btn-flow', function (el) { el.classList.remove('weui_bar_item_on'); });
    var btn = TAB_BTN[view] ? document.querySelector(TAB_BTN[view]) : null;
    if (btn) btn.classList.add('weui_bar_item_on');
    if (!isBase) {
      var pane = document.getElementById('page-' + view);
      if (pane) pane.scrollTop = 0;
    }
    if (view === 'data') refreshDataPanel();
  }
  function currentView() {
    var h = (location.hash || '').replace('#', '');
    return PANES[h] ? h : 'base';
  }
  function go(view) {
    writeDraft();
    var target = HASH[view] || HASH.base;
    if (location.hash === target) show(view);
    else location.hash = target;
  }

  each('#btn-base,#btn-form,#btn-flow', function (el) {
    el.addEventListener('click', function (ev) {
      ev.preventDefault();
      go(TAB_OF[el.id] || 'base');
    });
  });
  window.addEventListener('hashchange', function () {
    var v = currentView();
    show(v);
    /* 内容没改过就复用上一次的成图，改过才重新栅格化 */
    if (v === 'qr' && (!exportData || exportDirty)) runPreview();
  });

  var btnDetail = document.getElementById('btn-show-detail');
  if (btnDetail) {
    btnDetail.addEventListener('click', function (ev) {
      ev.preventDefault();
      go('data');
    });
  }

  /* ---------- 材料：本地图片 + 实际效果镜像 ---------- */
  var uploads = [];                    /* [{name, size, url}] */
  var materialEmpty = false;           /* 勾了 材料留空：正文里不显示任何材料条目 */
  var emptyBtn = document.getElementById('btn-empty-mat');
  var pickBtn = document.querySelector('label.set-upload[for="file-input"]');
  var baseList = document.getElementById('file-list');
  var previewList = document.getElementById('attach-preview');
  var defaultItem = baseList ? baseList.querySelector('.attach-item') : null;
  var defaultItemHTML = '';

  if (defaultItem) {
    defaultItemHTML = defaultItem.outerHTML
      .replace(/\sid="[^"]*"/g, '')
      .replace(/\sid=[^\s>]+/g, '');
  }

  function fmtSize(bytes) {
    if (bytes >= 1048576) return (bytes / 1048576).toFixed(2) + 'MB';
    return (bytes / 1024).toFixed(2) + 'KB';
  }
  /* 选图压缩：最长边压到 PIC_MAX 再按 JPEG 0.85 重编码。
     任何一步不可用都退回原始数据，最坏结果与不压缩时一致 */
  var PIC_MAX = 1024;      /* 材料图最长边像素，缩略图实际只显示 60px 宽 */
  var PIC_LIMIT = 9;       /* 材料张数上限，超出的只提示不强行塞进列表 */
  function dataUrlBytes(url) {
    var i = url.indexOf(',');
    return i < 0 ? 0 : Math.round((url.length - i - 1) * 3 / 4);
  }
  function compressPic(file, done) {
    var raw = function () {
      var r = new FileReader();
      r.onload = function (ev) { done(String(ev.target.result), file.size); };
      r.onerror = function () { done(null, 0); };
      r.readAsDataURL(file);
    };
    var draw = function (src, w, h) {
      var s = (w && h) ? Math.min(1, PIC_MAX / Math.max(w, h)) : 0;
      if (!s || s >= 1) { raw(); return; }      /* 已在范围内：不重编码，不损画质 */
      var cv = document.createElement('canvas');
      cv.width = Math.round(w * s);
      cv.height = Math.round(h * s);
      var ctx = cv.getContext && cv.getContext('2d');
      if (!ctx) { raw(); return; }
      /* JPEG 没有透明通道，先铺白底，否则透明图会出黑块 */
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.drawImage(src, 0, 0, cv.width, cv.height);
      var out = '';
      try { out = cv.toDataURL('image/jpeg', 0.85); } catch (e) { raw(); return; }
      if (!out) { raw(); return; }
      done(out, dataUrlBytes(out));
    };
    var byImg = function () {
      if (!window.URL || !window.URL.createObjectURL) { raw(); return; }
      var u = window.URL.createObjectURL(file);
      var im = new Image();
      im.onload = function () {
        draw(im, im.naturalWidth, im.naturalHeight);
        window.URL.revokeObjectURL(u);
      };
      im.onerror = function () { window.URL.revokeObjectURL(u); done(null, 0); };
      im.src = u;
    };
    /* 优先走 createImageBitmap 的 imageOrientation，让浏览器在解码阶段按 EXIF 转正，
       否则手机竖拍的照片会被画成横的 */
    if (window.createImageBitmap) {
      try {
        window.createImageBitmap(file, { imageOrientation: 'from-image' })
          .then(function (bmp) {
            draw(bmp, bmp.width, bmp.height);
            if (bmp.close) bmp.close();
          }, function () { byImg(); });
      } catch (e) { byImg(); }
    } else {
      byImg();
    }
  }
  /* 材料条目结构：图位（height:28px/max-width:60px 由样式表决定）+ 文件名 + 大小 + ⋮ */
  function itemHTML(a) {
    return '<div class="weui_cell attach-item" data-upload="1">' +
      '<div class="weui_cell_hd" style="padding-right:.35em"><img class="att-thumb" alt src="' + a.url + '"></div>' +
      '<div class="weui_cell_bd weui_cell_primary" style="overflow:hidden">' +
      '<p style="padding:0px;margin:0px;word-break:break-all;white-space:normal">' + esc(a.name) + '</p>' +
      '<p style="padding:0px;margin:0px;font-size:12px">' + a.size + '</p>' +
      '</div><div class="btn-more" title="移除"></div></div>';
  }
  function bindRemove(node, idx) {
    var btn = node.querySelector('.btn-more');
    if (!btn) return;
    btn.addEventListener('click', function (ev) {
      ev.preventDefault();
      uploads.splice(idx, 1);
      renderAttachments();
      writeDraft();
    });
  }
  function renderAttachments() {
    exportDirty = true;
    /* 材料留空：上传请假相关材料 整块连同标题一起隐去，正文里不出现该板块 */
    var attachSection = document.getElementById('attach-section');
    if (attachSection) attachSection.style.display = materialEmpty ? 'none' : '';
    if (baseList) {
      each('#file-list [data-upload]', function (el) { el.parentNode.removeChild(el); });
      var shown = !materialEmpty;
      if (defaultItem) {
        defaultItem.style.display = (shown && !uploads.length) ? '' : 'none';
      }
      if (shown) {
        uploads.forEach(function (a, i) {
          var box = document.createElement('div');
          box.innerHTML = itemHTML(a);
          var node = box.firstChild;
          node.setAttribute('data-upload', String(i));
          bindRemove(node, i);
          baseList.appendChild(node);
        });
      }
    }
    if (previewList) {
      if (materialEmpty) {
        previewList.innerHTML = '<div class="att-empty">当前无材料显示</div>';
      } else {
        previewList.innerHTML =
          (uploads.length ? '' : defaultItemHTML) + uploads.map(itemHTML).join('');
        each('#attach-preview [data-upload]', function (el) {
          bindRemove(el, parseInt(el.getAttribute('data-upload'), 10));
        });
      }
    }
    if (emptyBtn) {
      emptyBtn.classList.toggle('on', materialEmpty);
      emptyBtn.textContent = materialEmpty ? '恢复材料' : '材料留空';
      emptyBtn.title = materialEmpty ? '恢复材料区的显示' : '暂时隐去材料区，已选图片不会丢失';
    }
    /* 留空态下整块材料已经隐去，选择图片入口一并收起，避免选了看不到 */
    if (pickBtn) pickBtn.style.display = materialEmpty ? 'none' : '';
  }

  /* 全局轻提示：固定在页面底部，不依赖任何板块是否可见。
     原来只写 #up-hint，而它在查看流程页里，别的页出错时用户根本看不到 */
  var toastEl = null, toastTimer = 0;
  function toast(msg, bad) {
    if (!toastEl) toastEl = document.getElementById('toast');
    if (!toastEl || !msg) return;
    toastEl.textContent = msg;
    toastEl.style.color = bad ? '#ffdcdc' : '#fff';
    toastEl.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove('on');
    }, 2600);
  }
  function flash(msg) { toast(msg, true); }

  /* 材料留空：切换后正文里整块隐去，连板块标题一起，不留空标题 */
  if (emptyBtn) {
    emptyBtn.addEventListener('click', function (ev) {
      ev.preventDefault();
      materialEmpty = !materialEmpty;
      renderAttachments();
      writeDraft();
    });
  }

  var picker = document.getElementById('file-input');
  if (picker) {
    picker.addEventListener('change', function () {
      materialEmpty = false;
      var queue = Array.prototype.slice.call(picker.files || []);
      /* 串行处理，保证多选时材料的先后顺序与选择顺序一致 */
      var next = function () {
        var file = queue.shift();
        if (!file) return;
        if (!/^image\//.test(file.type)) {
          flash('只演示图片，其他类型暂不支持（' + file.name + ' 已忽略）');
          next();
          return;
        }
        if (uploads.length >= PIC_LIMIT) {
          flash('材料最多 ' + PIC_LIMIT + ' 张（' + file.name + ' 已忽略）');
          next();
          return;
        }
        compressPic(file, function (url, bytes) {
          if (!url) {
            flash('这张图片读不出来，可能格式不被支持（' + file.name + ' 已忽略）');
            next();
            return;
          }
          uploads.push({ name: file.name, size: fmtSize(bytes), url: url });
          renderAttachments();
          writeDraft();
          next();
        });
      };
      next();
      picker.value = '';
    });
  }

  /* ---------- 清空 ---------- */
  var resetBtn = document.getElementById('btn-reset');
  if (resetBtn) {
    resetBtn.addEventListener('click', function () {
      clearDraft();
      state = JSON.parse(JSON.stringify(DEFAULTS));
      uploads = [];
      materialEmpty = false;
      freeMode = false;
      freeReason = '';
      genSeq++;                        /* 让进行中的导出作废 */
      fillInputs();
      renderBase();
      renderAttachments();
      resetExportPanel();
    });
  }

  /* ---------- 导出图片 ---------- */
  /* 导出对象固定是 虚拟假条生成器 视图：顶部导航栏 + 信息卡 + 正文，
     不含底栏（底栏是固定定位的空容器，入图只会多一条灰带）。 */
  var EXPORT_BG = '#efeff4';
  var exportFmt = 'png';
  var exportScale = 2;
  var exportWidth = 390;               /* 逻辑宽度：模拟所选设备的屏幕宽度 */
  var exportRatio = 0;                 /* 0 = 跟随内容；否则为 高/宽 比 */
  var exportClip = 0;                  /* 内容高于一屏时：0 保留全部，1 截断到一屏 */
  var exportData = null;               /* {url, width, height} */
  var genSeq = 0;                      /* 连点时的请求序号，只认最后一次 */
  var qrCap = document.getElementById('qr-cap');
  var qrBox = document.getElementById('qr-preview');
  var qrSave = document.getElementById('qr-save');
  var qrGen = document.getElementById('qr-gen');

  function setCap(text) {
    if (qrCap) qrCap.textContent = text;
  }
  /* 把五个分段的高亮对齐到给定值；缺省项回默认档。
     注意 0 是合法值（跟随内容 / 保留全部），不能用 || 判空 */
  function applyExportPanel(o) {
    o = o || {};
    var fmt = (o.fmt === 'jpg' || o.fmt === 'png') ? o.fmt : 'png';
    var w = typeof o.width === 'number' ? o.width : 390;
    var r = typeof o.ratio === 'number' ? o.ratio : 0;
    var c = typeof o.clip === 'number' ? o.clip : 0;
    var sc = typeof o.scale === 'number' ? o.scale : 2;
    function seg(id, match) {
      var box = document.getElementById(id);
      if (!box) return;
      var btns = box.getElementsByTagName('button');
      for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('on', match(btns[i]));
    }
    seg('qr-fmt', function (b) { return b.getAttribute('data-fmt') === fmt; });
    seg('qr-dev', function (b) { return b.getAttribute('data-w') === String(w); });
    seg('qr-ratio', function (b) { return b.getAttribute('data-r') === String(r); });
    seg('qr-clip', function (b) { return b.getAttribute('data-c') === String(c); });
    seg('qr-scale', function (b) { return b.getAttribute('data-scale') === String(sc); });
    exportFmt = fmt; exportWidth = w; exportRatio = r; exportClip = c; exportScale = sc;
    exportData = null;
    setCap('尚未生成');
    if (qrBox) qrBox.innerHTML = '<div class="qr-empty">尚未生成</div>';
    if (qrSave) qrSave.disabled = true;
  }
  function resetExportPanel() {
    applyExportPanel({ fmt: 'png', width: 390, ratio: 0, clip: 0, scale: 2 });
  }

  /* ---------- 关于工具：版本与环境 ---------- */
  function verRow(label, value) {
    var row = document.createElement('div');
    row.className = 'ver-row';
    var k = document.createElement('span');
    k.className = 'ver-k';
    k.textContent = label;
    var v = document.createElement('span');
    v.className = 'ver-v';
    v.textContent = value;
    row.appendChild(k);
    row.appendChild(v);
    return row;
  }
  function chromiumVersion() {
    var m = /Chrome\/([0-9]+)/.exec(navigator.userAgent || '');
    return (m && m[1]) || '未知';
  }
  /* 容器类型 + Chromium 版本，同一套取法覆盖网页端与壳端 */
  function envLabel() {
    var isApp = !!(window.Capacitor && window.Capacitor.Plugins);
    return (isApp ? 'App' : 'Web') + ' (Chrome ' + chromiumVersion() + ')';
  }
  function fillAbout() {
    var box = document.getElementById('ver-body');
    if (!box) return;
    box.innerHTML = '';
    var toolVer = (window.BUILD_INFO && window.BUILD_INFO.tool) || '—';
    box.appendChild(verRow('工具版本', toolVer));
    box.appendChild(verRow('运行环境', envLabel()));
    /* 应用版本只有壳端才拿得到；网页端整行不出现 */
    var Cap = window.Capacitor;
    var appPlug = Cap && Cap.Plugins && Cap.Plugins.App;
    if (appPlug && typeof appPlug.getInfo === 'function') {
      try {
        var ret = appPlug.getInfo();
        if (ret && typeof ret.then === 'function') {
          ret.then(function (info) {
            if (info && info.version) {
              var vt = info.build ? (info.version + ' (' + info.build + ')') : info.version;
              box.insertBefore(verRow('应用版本', vt), box.firstChild);
            }
          });
        }
      } catch (e) { /* 拿不到就不显示这一行 */ }
    }
  }
  /* ---------- 连通性与更新 ---------- */
  var UPDATE_KEY = 'leave-slip:update:last';
  var UPDATE_TTL = 24 * 60 * 60 * 1000;   /* 缓存有效期：24 小时，过期不自动重测 */
  var APK_BASE = 'https://github.com/BAIYUMIAN/leave-slip/releases/download/v';

  /* 带状态色的信息行：绿为通、红为不通，其余沿用默认灰黑 */
  function updateRow(label, value, cls) {
    var row = verRow(label, value);
    if (cls) {
      var v = row.lastChild;
      if (v) v.className = 'ver-v ' + cls;
    }
    return row;
  }

  function vnum(v) {
    var p = String(v === null || v === undefined ? '' : v).split('.');
    var out = [];
    var i;
    for (i = 0; i < p.length; i++) out.push(parseInt(p[i], 10) || 0);
    return out;
  }
  /* 按数字段比较，不能用字符串比：1.0.10 与 1.0.9 在字符串下会判反 */
  function vgt(a, b) {
    var x = vnum(a);
    var y = vnum(b);
    var n = Math.max(x.length, y.length);
    var i, p, q;
    for (i = 0; i < n; i++) {
      p = x[i] || 0;
      q = y[i] || 0;
      if (p !== q) return p > q;
    }
    return false;
  }
  /* 两侧超时都发生在 3000ms 附近；三套超时文案各不相同，只认耗时 */
  function isTimeout(r) {
    return !!(r && !r.ok && r.rtt >= 2900);
  }

  /* 第四张折叠卡动态建在 关于工具 板块末尾，前三张保持静态不动 */
  function buildUpdateCard() {
    var block = document.getElementById('block-about');
    if (!block) return null;
    var det = document.getElementById('update-card');
    if (det) return det;
    det = document.createElement('details');
    det.className = 'disclaimer';
    det.id = 'update-card';
    var sum = document.createElement('summary');
    sum.textContent = '连通性与更新';
    det.appendChild(sum);
    var body = document.createElement('div');
    body.className = 'disclaimer-body';
    body.id = 'update-body';
    det.appendChild(body);
    block.appendChild(det);
    return det;
  }

  function fetchJson(url) {
    var C = window.Capacitor;
    var http = C && C.Plugins && C.Plugins.CapacitorHttp;
    if (http && typeof http.request === 'function') {
      return http.request({ url: url, method: 'GET' }).then(function (r) {
        var d = r && r.data;
        return typeof d === 'string' ? JSON.parse(d) : d;
      });
    }
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  /* 拉版本只用能给出 version.json 的源；GitHub API 只参与连通性检测 */
  function pickJsonSource(raw) {
    var i;
    for (i = 0; i < raw.length; i++) {
      if (raw[i].ok && String(raw[i].url).indexOf('version.json') >= 0) return raw[i];
    }
    return null;
  }

  /* 镜像站用法是 前缀 + 完整 URL；首选源本身就是 github 系时走直链 */
  function apkUrlOf(remote, best) {
    if (!remote || !remote.app || !remote.app.apk) return '';
    var ver = remote.app.versionName || '';
    var direct = APK_BASE + ver + '/' + remote.app.apk;
    var host = best ? (/^https?:\/\/([^\/]+)/i.exec(String(best.url)) || [])[1] : '';
    if (!host) return direct;
    /* GitHub 系主机直连；jsDelivr 是路径模板，拼不出 release 附件，也退回直链 */
    if (host.indexOf('github') >= 0) return direct;
    if (host.indexOf('jsdelivr') >= 0) return direct;
    return 'https://' + host + '/' + direct;
  }

  /* ---------- 环境能力自检 ----------
     只做存在性 / 一次性探测，不真的发起导出或导入，避免出现奇怪的副作用 */
  var envCache = null;
  function collectEnv() {
    var C = window.Capacitor;
    var P = C && C.Plugins;
    var native = !!(P && P.Filesystem && P.Share);
    var a = document.createElement('a');
    var canDownload = ('download' in a);
    var canBlob = (typeof Blob === 'function') && (typeof URL !== 'undefined') &&
      (typeof URL.createObjectURL === 'function');
    var canWebShare = !!(navigator.canShare && navigator.share);
    var canPickFile = (typeof File === 'function') && (typeof FileReader === 'function') &&
      (typeof FileReader.prototype.readAsText === 'function');
    var shot = !!(window.modernScreenshot && window.modernScreenshot.domToCanvas);
    var canvasOk = false;
    try {
      /* 1x1 探测：确认画布能真正出图，不生成任何可见产物 */
      var cv = document.createElement('canvas');
      cv.width = 1;
      cv.height = 1;
      canvasOk = !!(cv.getContext && cv.getContext('2d')) &&
        String(cv.toDataURL('image/png')).indexOf('data:image/png') === 0;
    } catch (e) { canvasOk = false; }

    var img = !!(shot && canvasOk);
    var imgSave = false, imgHow = '';
    var dataOut = false, dataHow = '';
    if (native) {
      imgSave = true;
      imgHow = P.Media ? '相册' : '分享';
      dataOut = true;
      dataHow = '文件';
    } else {
      if (canDownload) { imgSave = true; imgHow = '下载'; }
      else if (isIOS() && canWebShare) { imgSave = true; imgHow = '分享'; }
      if (canBlob && canDownload) { dataOut = true; dataHow = '下载'; }
    }
    var dataIn = canPickFile;

    var bad = 0;
    if (!img) bad++;
    if (!imgSave) bad++;
    if (!dataOut) bad++;
    if (!dataIn) bad++;

    return {
      img: img, imgSave: imgSave, imgHow: imgHow,
      dataOut: dataOut, dataHow: dataHow, dataIn: dataIn, bad: bad
    };
  }
  function envRowsFor(body) {
    var c = envCache || collectEnv();
    body.appendChild(updateRow('环境能力', c.bad ? (c.bad + ' 项不支持') : '全部可用',
      c.bad ? 'is-bad' : 'is-ok'));
    body.appendChild(updateRow('图片生成', c.img ? '可' : '不可', c.img ? 'is-ok' : 'is-bad'));
    body.appendChild(updateRow('图片保存',
      c.imgSave ? ('可（' + c.imgHow + '）') : '不可', c.imgSave ? 'is-ok' : 'is-bad'));
    body.appendChild(updateRow('数据导出',
      c.dataOut ? ('可（' + c.dataHow + '）') : '不可', c.dataOut ? 'is-ok' : 'is-bad'));
    body.appendChild(updateRow('数据导入', c.dataIn ? '可' : '不可', c.dataIn ? 'is-ok' : 'is-bad'));
  }
  /* 缺能力时给一次明确提示，别让用户在一片无反应里猜 */
  function runEnvWarn() {
    var c = envCache;
    if (!c || !c.bad) return;
    var missing = [];
    if (!c.img) missing.push('图片生成');
    if (!c.imgSave) missing.push('图片保存');
    if (!c.dataOut) missing.push('数据导出');
    if (!c.dataIn) missing.push('数据导入');
    toast('当前环境缺少：' + missing.join('、') + '，详情见 关于工具', true);
  }

  function renderUpdate(st) {
    var body = document.getElementById('update-body');
    if (!body) return;
    body.innerHTML = '';
    /* 每次重渲染回到非静默态，进度区重新从 0% 摆出来 */
    updateSilent = false;
    updateState = '';
    pendingApk = '';
    st = st || {};
    var raw = st.raw || [];
    var best = st.best || null;
    var remote = st.remote || null;
    var i, r, label, txt;

    if (!raw.length) {
      body.appendChild(updateRow('连接检测', '尚未检测', ''));
    } else {
      var okCount = 0;
      for (i = 0; i < raw.length; i++) {
        if (raw[i].ok) okCount++;
      }
      body.appendChild(updateRow('源状态', okCount + ' / ' + raw.length + ' 可用',
        okCount ? 'is-ok' : 'is-bad'));
      for (i = 0; i < raw.length; i++) {
        r = raw[i];
        label = window.sourceLabel ? window.sourceLabel(r) : String(r.url);
        if (best && r.url === best.url) label = label + ' ★';
        /* 404 说明线路通了但文件没发布，和连不上要分开说 */
        txt = r.ok ? (Math.round(r.rtt) + ' ms')
          : (isTimeout(r) ? '超时' : (r.status === 404 ? '未发布' : '不通'));
        body.appendChild(updateRow(label, txt, r.ok ? 'is-ok' : 'is-bad'));
      }
    }

    if (st.at) {
      var mins = Math.round((Date.now() - st.at) / 60000);
      body.appendChild(updateRow('上次检测', mins <= 0 ? '刚刚' : (mins + ' 分钟前'), ''));
    }
    if (best) {
      body.appendChild(updateRow('首选源',
        window.sourceLabel ? window.sourceLabel(best.url) : String(best.url), ''));
    }

    var local = (window.BUILD_INFO && window.BUILD_INFO.tool) || '';
    var newer = false;
    var upVer = '';
    if (remote && remote.app && remote.app.versionName) {
      upVer = remote.app.versionName;
      var code = remote.app.versionCode;
      if (vgt(upVer, local)) {
        newer = true;
        body.appendChild(updateRow('可更新', upVer + ' (' + code + ')', 'is-ok'));
      } else {
        body.appendChild(updateRow('已是最新', upVer + ' (' + code + ')', ''));
      }
    }

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'up-btn';
    btn.id = 'btn-check-update';
    btn.textContent = '检查更新';
    body.appendChild(btn);

    if (newer && window.Capacitor && window.Capacitor.Plugins &&
        window.Capacitor.Plugins.FileOpener) {
      /* 进度区先摆出来（0%），下载时才动；也可以随时转后台更新 */
      var prog = document.createElement('div');
      prog.className = 'up-prog';
      prog.id = 'update-progress';
      var bar = document.createElement('div');
      bar.className = 'up-prog-bar';
      var fill = document.createElement('i');
      fill.id = 'update-fill';
      bar.appendChild(fill);
      var pctEl = document.createElement('span');
      pctEl.className = 'up-prog-pct';
      pctEl.id = 'update-pct';
      pctEl.textContent = '0%';
      prog.appendChild(bar);
      prog.appendChild(pctEl);
      body.appendChild(prog);

      var dl = document.createElement('button');
      dl.type = 'button';
      dl.className = 'up-btn primary';
      dl.id = 'btn-update-install';
      dl.textContent = '下载并安装 ' + upVer;
      body.appendChild(dl);

      var bg = document.createElement('button');
      bg.type = 'button';
      bg.className = 'up-btn';
      bg.id = 'btn-update-bg';
      bg.textContent = '后台更新';
      body.appendChild(bg);
    }

    /* 环境能力放卡片最后：属于一次性诊断信息，不挡检测与下载这些常用操作 */
    envRowsFor(body);
  }

  function readUpdateCache() {
    try {
      var s = localStorage.getItem(UPDATE_KEY);
      if (!s) return null;
      var o = JSON.parse(s);
      if (!o || !o.at) return null;
      if (Date.now() - o.at > UPDATE_TTL) return null;
      return o;
    } catch (e) { return null; }
  }
  function writeUpdateCache(st) {
    try { localStorage.setItem(UPDATE_KEY, JSON.stringify(st)); } catch (e) {}
  }

  function checkUpdate() {
    var btn = document.getElementById('btn-check-update');
    if (btn) { btn.disabled = true; btn.textContent = '检测中…'; }
    var probe = window.probeRaw ? window.probeRaw() : Promise.resolve([]);
    probe.then(function (raw) {
      var best = null;
      var i;
      for (i = 0; i < raw.length; i++) {
        if (raw[i].ok) { best = raw[i]; break; }
      }
      var st = { at: Date.now(), raw: raw, best: best, remote: null };
      var js = pickJsonSource(raw);
      if (!js) { renderUpdate(st); writeUpdateCache(st); return; }
      return fetchJson(js.url).then(function (j) {
        st.remote = j;
        renderUpdate(st);
        writeUpdateCache(st);
      }).catch(function () {
        renderUpdate(st);
        writeUpdateCache(st);
      });
    });
  }

  /* 下载用 Filesystem，不走 fetch：大文件走 fetch 会把整个 APK 读进内存 */
  var updateSilent = false;   /* 用户点了后台更新：不显示进度，也不自动拉起安装器 */
  var updateState = '';       /* '' | 'downloading' | 'ready' */
  var pendingApk = '';
  var STALL_MS = 12000;       /* 单源无字节超时，超过就换下一个源 */
  /* Android 上 downloadFile 不创建缺失的父目录，必须先建 update/，
     否则第一次下载必定 ENOENT（下载前顺手清掉上一次的包，避免堆叠） */
  function resetUpdateDir(P) {
    if (!P || !P.Filesystem) return Promise.resolve();
    var fs = P.Filesystem;
    var rm = (typeof fs.rmdir === 'function')
      ? fs.rmdir({ path: 'update', directory: 'CACHE', recursive: true }).catch(function () {})
      : Promise.resolve();
    return rm.then(function () {
      if (typeof fs.mkdir !== 'function') return null;
      return fs.mkdir({ path: 'update', directory: 'CACHE', recursive: true }).catch(function () {});
    });
  }
  /* 换源重试时只补目录，不再删：上一个源可能还在写自己的文件，各源文件名互不相同 */
  function ensureUpdateDir(P) {
    if (!P || !P.Filesystem || typeof P.Filesystem.mkdir !== 'function') return Promise.resolve();
    return P.Filesystem.mkdir({ path: 'update', directory: 'CACHE', recursive: true })
      .catch(function () {});
  }
  /* 总大小拿不到时就报已下载量，单位跟材料列表保持一致 */
  function sizeText(n) {
    var b = n > 0 ? n : 0;
    if (b >= 1048576) return (Math.round(b / 104857.6) / 10) + ' MB';
    return Math.round(b / 1024) + ' KB';
  }

  /* 候选地址：首选源 → 直链 → 其余可用源，去重后最多三个，
     避免单个镜像站挂掉就整条链路失败 */
  function apkCandidates(st) {
    var remote = st && st.remote;
    if (!remote || !remote.app || !remote.app.apk) return [];
    var direct = APK_BASE + (remote.app.versionName || '') + '/' + remote.app.apk;
    var out = [], seen = {};
    function add(u) {
      if (!u || seen[u] || out.length >= 3) return;
      seen[u] = 1;
      out.push(u);
    }
    var best = st.best;
    var raw = st.raw || [];
    var i;
    if (best) add(apkUrlOf(remote, best));
    add(direct);
    for (i = 0; i < raw.length; i++) {
      if (!raw[i] || !raw[i].ok) continue;
      if (best && raw[i].url === best.url) continue;
      add(apkUrlOf(remote, raw[i]));
      if (out.length >= 3) break;
    }
    return out;
  }

  function downloadAndInstall(P, st) {
    if (updateState === 'downloading') return;
    var urls = apkCandidates(st);
    if (!urls.length) {
      toast('拿不到下载地址，请稍后再试', true);
      return;
    }
    var btn = document.getElementById('btn-update-install');
    var prog = document.getElementById('update-progress');
    var fill = document.getElementById('update-fill');
    var pctEl = document.getElementById('update-pct');
    var base = 'update-' + ((st.remote && st.remote.app && st.remote.app.versionName) || 'new');
    var lastMsg = '';
    updateState = 'downloading';
    if (prog && !updateSilent) prog.style.display = 'flex';
    if (btn) {
      btn.disabled = true;
      btn.textContent = updateSilent ? '正在后台下载…' : '正在下载 0%';
    }

    function attempt(i) {
      if (i >= urls.length) return Promise.reject(new Error(lastMsg || 'all sources failed'));
      if (i > 0) {
        if (fill) fill.style.width = '0%';
        if (pctEl) pctEl.textContent = '0%';
        if (btn && !updateSilent) btn.textContent = '正在下载 0%';
      }
      var prep = (i === 0) ? resetUpdateDir(P) : ensureUpdateDir(P);
      return prep.then(function () {
        return new Promise(function (resolve, reject) {
          var settled = false;
          var timer = null;
          var seen = 0;
          /* 12 秒没有任何字节进来就判定这一源卡死，换下一个 */
          function arm() {
            if (timer) clearTimeout(timer);
            timer = setTimeout(function () {
              if (settled) return;
              settled = true;
              lastMsg = 'stalled';
              reject(new Error('stalled'));
            }, STALL_MS);
          }
          arm();
          P.Filesystem.downloadFile({
            url: urls[i],
            path: 'update/' + base + '-' + i + '.apk',
            directory: 'CACHE',
            progress: function (p) {
              if (settled) return;
              arm();
              if (!p) return;
              var b = p.bytes || 0;
              if (b > seen) seen = b;
              if (updateState !== 'downloading') return;   /* 已完成就别再往前改文案 */
              if (p.contentLength) {
                var pc = Math.min(100, Math.max(0, Math.round((b * 100) / p.contentLength)));
                if (fill) fill.style.width = pc + '%';
                if (pctEl) pctEl.textContent = pc + '%';
                if (btn && !updateSilent) btn.textContent = '正在下载 ' + pc + '%';
              } else if (pctEl) {
                /* 源不给总大小时报已下载量，避免看起来一直停在 0% */
                pctEl.textContent = sizeText(seen);
                if (btn && !updateSilent) btn.textContent = '正在下载 ' + sizeText(seen);
              }
            }
          }).then(function (res) {
            if (settled) return;
            settled = true;
            if (timer) clearTimeout(timer);
            resolve(res);
          }, function (e) {
            if (settled) return;
            settled = true;
            if (timer) clearTimeout(timer);
            reject(e);
          });
        });
      }).then(function (res) {
        if (!res || !res.path) throw new Error('empty path');
        return res;
      }).catch(function (e) {
        lastMsg = (e && e.message) || 'failed';
        return attempt(i + 1);
      });
    }

    attempt(0).then(function (res) {
      updateState = 'ready';
      pendingApk = res.path;
      if (fill) fill.style.width = '100%';
      if (pctEl) pctEl.textContent = '100%';
      /* 后台模式不抢前台，等用户自己点安装 */
      if (updateSilent) {
        if (btn) { btn.disabled = false; btn.textContent = '安装新版本'; }
        toast('新版本已下载，点安装新版本完成安装');
        return null;
      }
      if (btn) btn.textContent = '正在打开安装器…';
      return P.FileOpener.open({
        filePath: res.path,
        contentType: 'application/vnd.android.package-archive',
        openWithDefault: true
      }).then(function () {
        if (btn) { btn.disabled = false; btn.textContent = '安装新版本'; }
        toast('安装器已打开');
      }, function () {
        if (btn) { btn.disabled = false; btn.textContent = '安装新版本'; }
        toast('安装包已下载，但无法打开系统安装器', true);
      });
    }, function () {
      updateState = '';
      pendingApk = '';
      if (btn) { btn.disabled = false; btn.textContent = '下载失败，重试'; }
      toast(lastMsg === 'stalled'
        ? '下载超时：当前线路传不动，换网络后可再点一次重试'
        : '下载失败：网络或存储异常，可再点一次重试', true);
    });
  }

  /* 卡片里的按钮是动态生成的，统一用委托，避免重建后监听丢失 */
  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (!t || t.nodeName !== 'BUTTON') return;
    var wrap = document.getElementById('update-body');
    if (!wrap || !wrap.contains(t)) return;
    if (t.id === 'btn-check-update') {
      ev.preventDefault();
      if (!t.disabled) checkUpdate();
    } else if (t.id === 'btn-update-install') {
      ev.preventDefault();
      if (t.disabled) return;
      var P = window.Capacitor && window.Capacitor.Plugins;
      /* 后台模式下载完成后按钮变成安装新版本，直接用它存好的路径 */
      if (updateState === 'ready' && pendingApk && P && P.FileOpener) {
        P.FileOpener.open({
          filePath: pendingApk,
          contentType: 'application/vnd.android.package-archive',
          openWithDefault: true
        }).catch(function () { toast('无法打开安装器', true); });
        return;
      }
      var cached = readUpdateCache();
      if (P && cached) downloadAndInstall(P, cached);
    } else if (t.id === 'btn-update-bg') {
      ev.preventDefault();
      var progEl = document.getElementById('update-progress');
      if (progEl) progEl.style.display = 'none';
      updateSilent = true;
      toast('已转为后台更新，下载完成后再提示');
      /* 还没开跑的话，这一下直接开始，不必再点第二次 */
      if (updateState === '') {
        var Pb = window.Capacitor && window.Capacitor.Plugins;
        var cb = readUpdateCache();
        if (Pb && cb) downloadAndInstall(Pb, cb);
      }
    }
  });

  /* file:// 下画布不能读取本地图片文件，assets 里的小图走预置数据 */
  function assetData(src) {
    var m = /([^\/\\]+\.(?:png|jpe?g|gif))$/i.exec(src || '');
    if (!m) return '';
    return (window.ASSET_DATA || {})[m[1].toLowerCase()] || '';
  }
  /* 建一个固定宽度的导出容器：克隆导航栏、信息卡、正文，
     把固定/绝对定位的栏改成文档流占位，原页面元素一律不动 */
  function buildExportNode() {
    var wrap = document.createElement('div');
    wrap.style.cssText = 'position:fixed;left:-20000px;top:0;width:' + exportWidth +
      'px;background:' + EXPORT_BG + ';overflow:hidden';
    var nav = document.querySelector('#detail-header-view .weui_navbar');
    if (nav) {
      var n = nav.cloneNode(true);
      n.style.position = 'relative';   /* 原为 absolute，需占住 50px 高度 */
      n.style.zIndex = '0';
      wrap.appendChild(n);
    }
    var ip = document.getElementById('info-panel');
    if (ip) {
      var c = ip.cloneNode(true);
      /* 壳端有一条带 !important 的 margin-top 让位规则，内联必须同样 important 才能压住 */
      c.style.setProperty('margin-top', '0', 'important');
      c.style.display = 'block';       /* 导出面板打开时原节点是隐藏的 */
      wrap.appendChild(c);
    }
    var dc = document.getElementById('detail-content-view');
    if (dc) {
      var d = dc.cloneNode(true);
      d.style.setProperty('padding-bottom', '0', 'important');   /* 同上，原值用来避让底栏 */
      d.style.display = 'block';       /* 同上 */
      /* 底部那条固定空栏在原页里用来避让底栏，跟着正文克隆进来会在成图底部留一条灰带 */
      var rd = d.querySelector('#read');
      if (rd && rd.parentNode) rd.parentNode.removeChild(rd);
      wrap.appendChild(d);
    }
    var imgs = wrap.getElementsByTagName('img');
    for (var i = 0; i < imgs.length; i++) {
      var inline = assetData(imgs[i].getAttribute('src'));
      if (inline) imgs[i].setAttribute('src', inline);
    }
    document.body.appendChild(wrap);
    return wrap;
  }
  /* 设备画布有上限（iOS 单边 4096、面积约 1600 万像素），超出会整张失败，
     所以按内容实际尺寸先裁一下倍率，宁可小一点也不出错 */
  /* 像素预算：按设备内存估一个 面积 上限（像素²），超了就降倍率。
     注意 maximumCanvasSize 比的是边长，不是面积，别把预算塞那儿 */
  function pixelBudget() {
    var gb = navigator.deviceMemory || 0;
    if (gb && gb <= 2) return 20e6;
    if (gb && gb <= 4) return 32e6;
    if (gb && gb <= 8) return 48e6;
    if (gb) return 64e6;
    return 32e6;
  }
  function fitScale(w, h) {
    var s = exportScale;
    var maxSide = isIOS() ? 4096 : 8192;
    var maxArea = isIOS() ? 16777216 : 268435456;
    var cap = Math.min(maxArea, pixelBudget());
    while (s > 1 && (w * s > maxSide || h * s > maxSide || (w * s) * (h * s) > cap)) s--;
    return s;
  }
  /* 导出只在离屏容器里作画：页面的宽度、比例、字号一律不动 */
  function makeExport() {
    if (!window.modernScreenshot || !window.modernScreenshot.domToCanvas) {
      return Promise.reject(new Error('导出组件未加载'));
    }
    var wrap = buildExportNode();
    var restore = function () {
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
    };
    var w = wrap.offsetWidth || exportWidth;
    var natural = wrap.offsetHeight || 1;
    /* 画面比例：内容不足一屏时用底色补齐；高于一屏时按需截断 */
    var targetH = exportRatio > 0 ? Math.round(w * exportRatio) : 0;
    var clipped = !!(targetH && natural > targetH + 1);
    if (targetH && natural < targetH) wrap.style.minHeight = targetH + 'px';
    if (clipped && exportClip) wrap.style.height = targetH + 'px';
    var h = wrap.offsetHeight || natural;
    var s = fitScale(w, h);
    return window.modernScreenshot
      .domToCanvas(wrap, {
        backgroundColor: EXPORT_BG,
        scale: s,
        /* 兜底护栏，单位是边长：估算有偏差时插件会再等比缩一次 */
        maximumCanvasSize: isIOS() ? 4096 : 8192
      })
      .then(function (cv) {
        var mime = exportFmt === 'jpg' ? 'image/jpeg' : 'image/png';
        var url = cv.toDataURL(mime, 0.92);   /* 必须先取图再清零 */
        var cw = cv.width, ch = cv.height;    /* 尺寸也要在清零前记下 */
        cv.width = 0;
        cv.height = 0;                        /* 主动释放位图 */
        return {
          url: url,
          width: cw,
          height: ch,
          scale: s,
          targetH: targetH,
          clipped: clipped,
          cut: !!(clipped && exportClip)
        };
      })
      .then(function (res) {
        restore();
        return res;
      }, function (err) {
        restore();
        throw err;
      });
  }
  /* 导出预览的调度：防抖 + 单飞。genSeq 只丢弃过期产物，不阻止旧任务继续栅格化，
     多个大画布同时存在会顶到设备的内存上限 */
  var genTimer = 0, genBusy = false, genDirty = false;
  function runPreview() {
    if (genBusy) { genDirty = true; return; }
    genBusy = true;
    genPreview().then(function () {
      genBusy = false;
      if (genDirty) { genDirty = false; runPreview(); }
    }, function () { genBusy = false; });
  }
  function schedulePreview() {
    clearTimeout(genTimer);
    genTimer = setTimeout(runPreview, 300);
  }
  function genPreview() {
    var seq = ++genSeq;
    setCap('正在生成…');
    if (qrBox) qrBox.innerHTML = '<div class="qr-empty">正在生成…</div>';
    if (qrSave) qrSave.disabled = true;
    return makeExport().then(function (res) {
      if (seq !== genSeq) return;      /* 已有更新的请求，丢弃这次的产物 */
      exportData = res;
      exportDirty = false;
      if (qrBox) {
        qrBox.innerHTML = '';
        var img = document.createElement('img');
        img.src = res.url;
        img.alt = '导出预览';
        qrBox.appendChild(img);
      }
      var line = (exportFmt === 'png' ? 'PNG' : 'JPG') + '，' + res.width + '×' + res.height + ' 像素';
      if (res.targetH) {
        if (res.cut) line += '，已按一屏截断';
        else if (res.clipped) line += '，内容高于一屏，保留全部';
        else line += '，按比例补齐了底部';
      }
      if (res.scale && res.scale !== exportScale) {
        line += '；超出本机画布上限，已降为 ' + res.scale + '×';
      }
      setCap(line);
      if (qrSave) qrSave.disabled = false;
    }, function (err) {
      if (seq !== genSeq) return;
      exportData = null;
      if (qrBox) qrBox.innerHTML = '<div class="qr-empty">生成失败</div>';
      setCap('生成失败：' + ((err && err.message) || '未知错误'));
      if (qrSave) qrSave.disabled = true;
    });
  }
  function stampName() {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return '虚拟假条_' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) +
      '-' + p(d.getHours()) + p(d.getMinutes()) +
      (exportFmt === 'jpg' ? '.jpg' : '.png');
  }
  function isIOS() {
    var nav = navigator || {};
    return /iPad|iPhone|iPod/.test(nav.userAgent || '') ||
      ((nav.platform === 'MacIntel') && nav.maxTouchPoints > 1);
  }

  /* ---------- 导出与导入：数据文件 ---------- */
  var DATA_KIND = 'leave-slip-draft';
  var DATA_SCHEMA = 1;
  /* 固定值或已锁死的字段不参与 已填 统计，只统计用户动手填的那些 */
  var FIXED_FIELDS = { title: 1, sex: 1, reviewerSex: 1, role: 1, statusText: 1, parentKnow: 1 };
  var dataOutBtn = document.getElementById('btn-data-out');
  var dataFileEl = document.getElementById('data-file');
  var dataCountEl = document.getElementById('data-count');
  var dataCapEl = document.getElementById('data-cap');
  var dataInCapEl = document.getElementById('in-cap');

  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function dataFieldTotal() {
    var n = 0, k;
    for (k in DEFAULTS) if (!FIXED_FIELDS[k]) n++;
    return n;
  }
  function filledCount() {
    var n = 0, k, v;
    for (k in DEFAULTS) {
      if (FIXED_FIELDS[k]) continue;
      v = state[k];
      if (String(v == null ? '' : v).length) n++;
    }
    return n;
  }
  function refreshDataPanel() {
    if (dataCountEl) dataCountEl.value = filledCount() + ' 项 / 共 ' + dataFieldTotal() + ' 项';
  }
  function setDataCap(el, msg, bad) {
    if (!el) return;
    el.textContent = msg;
    el.style.color = bad ? '#d72222' : '';
  }
  function dataStampName() {
    var d = new Date();
    return '虚拟假条_' + d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) +
      '-' + p2(d.getHours()) + p2(d.getMinutes()) + '.json';
  }
  function dataJson() {
    var d = new Date();
    return JSON.stringify({
      kind: DATA_KIND,
      schema: DATA_SCHEMA,
      exportedAt: d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) +
        'T' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds()),
      data: {
        state: state,
        materialEmpty: materialEmpty,
        freeMode: freeMode,
        freeReason: freeReason
      }
    }, null, 2);
  }
  function saveDataFile() {
    var text = dataJson();
    var name = dataStampName();
    var C = window.Capacitor;
    var P = C && C.Plugins;
    /* 壳端写进 CACHE 再交给系统分享，网页端直接生成 Blob 下载 */
    if (P && P.Filesystem && P.Share) {
      /* 分享面板在个别系统版本上被拉起后不回调，用兜底定时器避免界面停在 正在导出 */
      var settled = false;
      var timer = 0;
      var done = function (msg, bad) {
        if (settled) return;
        settled = true;
        if (timer) { clearTimeout(timer); timer = 0; }
        setDataCap(dataCapEl, msg, bad);
      };
      setDataCap(dataCapEl, '正在导出…');
      timer = setTimeout(function () {
        timer = 0;
        done('已生成 ' + name + '，请在系统分享面板中保存');
      }, 5000);
      var b64 = btoa(unescape(encodeURIComponent(text)));
      P.Filesystem.writeFile({ path: 'share/' + name, data: b64, directory: 'CACHE', recursive: true })
        .then(function (res) {
          return P.Share.share({ title: '虚拟假条生成器', url: res.uri, dialogTitle: '导出数据文件' });
        })
        .then(function () { done('已导出 ' + name); })
        .catch(function () { done('导出失败，请重试', true); });
      return;
    }
    try {
      var blob = new Blob([text], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
      setDataCap(dataCapEl, '已导出 ' + name);
    } catch (e) {
      setDataCap(dataCapEl, '导出失败，请重试', true);
    }
  }
  /* 导入时逐字段按 DEFAULTS 的类型过滤，多余键与类型不符的键一律丢掉 */
  function applyImported(obj) {
    var src = obj && obj.data && obj.data.state;
    if (!src || typeof src !== 'object') throw new Error('文件里没有表单数据');
    var st = {}, k;
    for (k in DEFAULTS) {
      if (!Object.prototype.hasOwnProperty.call(src, k)) continue;
      if (typeof src[k] !== typeof DEFAULTS[k]) continue;
      st[k] = src[k];
    }
    var keep = JSON.parse(JSON.stringify(DEFAULTS));
    for (k in keep) {
      if (Object.prototype.hasOwnProperty.call(st, k)) keep[k] = st[k];
    }
    keep.parentKnow = '是';
    state = keep;
    var d = obj.data;
    materialEmpty = (typeof d.materialEmpty === 'boolean') ? d.materialEmpty : false;
    freeMode = (typeof d.freeMode === 'boolean') ? d.freeMode : false;
    freeReason = (typeof d.freeReason === 'string') ? d.freeReason : '';
    uploads = [];
    fillInputs();
    renderBase();
    renderAttachments();
    renderReasonCard();
    writeDraft();
    refreshDataPanel();
    toast('已导入表单数据，已选图片按新数据清空');
  }
  if (dataOutBtn) {
    dataOutBtn.addEventListener('click', function (ev) {
      ev.preventDefault();
      saveDataFile();
    });
  }
  /* 选择文件由 label 的 for 原生触发，脚本不再代点，壳端文件选择器才稳 */
  if (dataFileEl) {
    dataFileEl.addEventListener('change', function () {
      var f = (dataFileEl.files || [])[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function (ev) {
        var obj = null;
        try {
          obj = JSON.parse(String(ev.target.result || ''));
        } catch (e) {
          setDataCap(dataInCapEl, '导入失败：文件不是有效的 JSON', true);
          return;
        }
        if (!obj || obj.kind !== DATA_KIND) {
          setDataCap(dataInCapEl, '导入失败：不是本工具导出的数据文件', true);
          return;
        }
        if (!window.confirm('导入会覆盖当前已填写的内容，确定继续？')) {
          setDataCap(dataInCapEl, '已取消导入');
          return;
        }
        try {
          applyImported(obj);
          setDataCap(dataInCapEl, '已导入，当前已填 ' + filledCount() + ' 项');
        } catch (err) {
          setDataCap(dataInCapEl, '导入失败：' + ((err && err.message) || '文件内容不完整'), true);
        }
      };
      reader.readAsText(f);
      dataFileEl.value = '';
    });
  }

  /* ---------- 壳端保存：相册 → 分享 ---------- */
  var ALBUM = '虚拟假条';

  /* 相册 id 三级取法：先建；建失败回查列表；仍拿不到就退到第一个相册 */
  function ensureAlbum(Media) {
    function pick(list) {
      var i, it;
      if (!list) return '';
      for (i = 0; i < list.length; i++) {
        it = list[i];
        if (!it) continue;
        if (it.identifier === ALBUM || it.name === ALBUM) return it.identifier || it.name || '';
      }
      if (list.length) {
        it = list[0];
        return (it && (it.identifier || it.name)) || '';
      }
      return '';
    }
    return Media.createAlbum({ name: ALBUM }).then(function (res) {
      if (res && (res.identifier || res.name)) return res.identifier || res.name;
      return Media.getAlbums().then(function (r) { return pick(r && r.albums); });
    }).catch(function () {
      return Media.getAlbums().then(function (r) { return pick(r && r.albums); })
        .catch(function () { return ''; });
    });
  }

  /* ① 存进相册：path 直接吃 data URI，fileName 在 Android 上不带扩展名 */
  function saveToAlbum(P, name) {
    return ensureAlbum(P.Media).then(function (albumId) {
      return P.Media.savePhoto({
        path: exportData.url,
        albumIdentifier: albumId || '',
        fileName: String(name).replace(/\.[^.]+$/, '')
      });
    });
  }

  /* ② 写进 CACHE 再交给系统分享 */
  function shareFromCache(P, name) {
    return P.Filesystem.writeFile({
      path: 'share/' + name,
      data: (exportData.url.split(',')[1]) || '',
      directory: 'CACHE',
      recursive: true
    }).then(function (res) {
      return P.Share.share({
        title: '虚拟假条生成器',
        url: res.uri,
        dialogTitle: '保存或分享图片'
      });
    });
  }

  /* 结果就地写在导出页说明位，切走再由下次生成重置。
     相册插件在个别系统版本上会写盘成功却不回调，所以成败交给兜底定时器保底，
     不让界面停在“没反应”的状态 */
  function nativeSave(P, name) {
    var settled = false;
    var timer = 0;
    function unlock() {
      if (qrSave) qrSave.disabled = false;
    }
    function done(msg) {
      if (settled) return;
      settled = true;
      if (timer) { clearTimeout(timer); timer = 0; }
      setCap(msg);
      unlock();
    }
    function fallback() {
      shareFromCache(P, name)
        .then(function () { done('已打开系统分享'); })
        .catch(function () { done('保存失败，请重试', true); });
    }
    if (!P.Media) { fallback(); return; }
    if (qrSave) qrSave.disabled = true;
    setCap('正在存入相册…');
    timer = setTimeout(function () {
      timer = 0;
      done('已存入相册 ' + ALBUM + '，请到相册查看');
    }, 4000);
    saveToAlbum(P, name)
      .then(function () { done('已存入相册 ' + ALBUM); })
      .catch(function () { fallback(); });
  }

  /* 启动时清掉上回分享留下的临时文件；目录不存在时 rmdir 会 reject，吞掉即可 */
  function cleanShareCache(P) {
    if (!P || !P.Filesystem || typeof P.Filesystem.rmdir !== 'function') return;
    try {
      P.Filesystem.rmdir({ path: 'share', directory: 'CACHE', recursive: true })
        .catch(function () {});
    } catch (e) { /* 插件未就绪 */ }
  }
  /* 历史安装包每个约 5MB，启动时清掉，等下次点更新再重新下载 */
  function cleanUpdateCache(P) {
    if (!P || !P.Filesystem || typeof P.Filesystem.rmdir !== 'function') return;
    try {
      P.Filesystem.rmdir({ path: 'update', directory: 'CACHE', recursive: true })
        .catch(function () {});
    } catch (e) { /* 插件未就绪 */ }
  }
  function saveImage() {
    if (!exportData) return;
    if (qrSave && qrSave.disabled) return;   /* 尚未生成或保存正进行中，避免压出重复图 */
    var name = stampName();
    var mime = exportFmt === 'jpg' ? 'image/jpeg' : 'image/png';
    /* 能力阶梯：① 存系统相册 → ② 写 CACHE 再系统分享 → ③ 浏览器文件分享 → ④ 下载。
       ①② 只在壳端成立（需 Filesystem + Share） */
    var C = window.Capacitor;
    var P = C && C.Plugins;
    var native = !!(P && P.Filesystem && P.Share);
    if (native) {
      nativeSave(P, name, mime);
      return;
    }
    /* ③ iOS 与部分内置浏览器不支持 a[download]，交给系统分享 */
    if (isIOS() && navigator.canShare) {
      try {
        var bin = atob(exportData.url.split(',')[1] || '');
        var bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        var file = new File([new Blob([bytes], { type: mime })], name, { type: mime });
        if (navigator.canShare({ files: [file] })) {
          navigator.share({ files: [file], title: '虚拟假条生成器' })
            .then(function () {
              setCap('已发送到系统分享');
              toast('已发送到系统分享');
            })
            .catch(function () {
              setCap('分享未完成');
              toast('分享未完成，可长按图片另存', true);
            });
          return;
        }
      } catch (e) { /* 落到下载分支 */ }
    }
    var a = document.createElement('a');
    /* 部分内置浏览器没有 download 属性，点了会静默什么也不发生，先探一下 */
    if (!('download' in a)) {
      var w = window.open(exportData.url, '_blank');
      if (w) {
        setCap('已在新窗口打开图片');
        toast('已在新窗口打开图片，请长按或右键保存');
      } else {
        setCap('当前浏览器不支持保存图片');
        toast('当前浏览器不支持保存图片，请换用系统浏览器打开', true);
      }
      return;
    }
    a.href = exportData.url;
    a.download = name;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      if (a.parentNode) a.parentNode.removeChild(a);
    }, 100);
    /* 浏览器不会回调下载结果，只能明确告知已投递并带上文件名，方便去下载列表核对 */
    setCap('已投递下载 ' + name);
    toast('已开始下载 ' + name + '，若未见文件请到下载列表查看');
  }

  (function bindExport() {
    var btnCode = document.getElementById('btn-show-code');
    if (btnCode) {
      btnCode.addEventListener('click', function (ev) {
        ev.preventDefault();
        go('qr');
      });
    }
    var bindSeg = function (id, onPick) {
      var box = document.getElementById(id);
      if (!box) return;
      var btns = box.getElementsByTagName('button');
      var bindOne = function (btn) {
        btn.addEventListener('click', function () {
          for (var k = 0; k < btns.length; k++) btns[k].classList.toggle('on', btns[k] === btn);
          onPick(btn);
          writeDraft();
          schedulePreview();
        });
      };
      for (var i = 0; i < btns.length; i++) bindOne(btns[i]);
    };
    bindSeg('qr-fmt', function (btn) {
      exportFmt = btn.getAttribute('data-fmt') === 'jpg' ? 'jpg' : 'png';
    });
    bindSeg('qr-dev', function (btn) {
      exportWidth = parseInt(btn.getAttribute('data-w'), 10) || 390;
    });
    bindSeg('qr-ratio', function (btn) {
      exportRatio = parseFloat(btn.getAttribute('data-r')) || 0;
    });
    bindSeg('qr-clip', function (btn) {
      exportClip = btn.getAttribute('data-c') === '1' ? 1 : 0;
    });
    bindSeg('qr-scale', function (btn) {
      exportScale = parseInt(btn.getAttribute('data-scale'), 10) || 2;
    });
    if (qrGen) qrGen.addEventListener('click', runPreview);
    if (qrSave) qrSave.addEventListener('click', saveImage);
    if (qrSave) qrSave.disabled = true;
  })();

  /* ---------- 本地草稿读写 ---------- */
  /* 表单字段嵌在 state 下，状态位平铺在顶层；两层各管各的。
     校验对象必须是 obj.state，对着顶层遍历 DEFAULTS 的键会全部落空 */
  function readDraft() {
    try {
      var raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return {};
      var obj = JSON.parse(raw);
      if (!obj || typeof obj !== 'object') return {};
      var src = (obj.state && typeof obj.state === 'object') ? obj.state : {};
      var st = {}, k;
      for (k in DEFAULTS) {
        if (!Object.prototype.hasOwnProperty.call(src, k)) continue;
        if (typeof src[k] !== typeof DEFAULTS[k]) continue;
        st[k] = src[k];
      }
      return {
        state: st,
        materialEmpty: obj.materialEmpty, freeMode: obj.freeMode, freeReason: obj.freeReason,
        exportFmt: obj.exportFmt, exportScale: obj.exportScale, exportRatio: obj.exportRatio,
        exportWidth: obj.exportWidth, exportClip: obj.exportClip
      };
    } catch (e) { return {}; }
  }
  /* 只存文本与状态位，不存 uploads / exportData（图片体积不可控） */
  function writeDraft() {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({
        state: state,
        materialEmpty: materialEmpty, freeMode: freeMode, freeReason: freeReason,
        exportFmt: exportFmt, exportScale: exportScale, exportRatio: exportRatio,
        exportWidth: exportWidth, exportClip: exportClip
      }));
    } catch (e) { /* 配额满 / 无痕 / 被策略禁用：静默跳过 */ }
  }
  function clearDraft() {
    try { localStorage.removeItem(DRAFT_KEY); } catch (e) {}
  }
  var draftTimer = 0;
  function scheduleDraft() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(writeDraft, 500);
  }

  /* ---------- 启动 ---------- */

  var saved = readDraft();
  state = JSON.parse(JSON.stringify(DEFAULTS));
  var sk, srcState = saved.state || {};
  for (sk in srcState) {
    if (Object.prototype.hasOwnProperty.call(srcState, sk)) state[sk] = srcState[sk];
  }
  /* 家长知情固定为 是 并锁死：老草稿里的空值或 否 一律归一，否则会锁在一个与正文句子矛盾的值上 */
  state.parentKnow = '是';
  if (typeof saved.materialEmpty === 'boolean') materialEmpty = saved.materialEmpty;
  if (typeof saved.freeMode === 'boolean') freeMode = saved.freeMode;
  if (typeof saved.freeReason === 'string') freeReason = saved.freeReason;
  if (saved.exportFmt === 'jpg' || saved.exportFmt === 'png') exportFmt = saved.exportFmt;
  if ([1, 2, 3].indexOf(saved.exportScale) >= 0) exportScale = saved.exportScale;
  if ([390, 430, 768].indexOf(saved.exportWidth) >= 0) exportWidth = saved.exportWidth;
  if ([0, 2.1667, 1.7778, 1.3333, 0.75].indexOf(saved.exportRatio) >= 0) exportRatio = saved.exportRatio;
  if ([0, 1].indexOf(saved.exportClip) >= 0) exportClip = saved.exportClip;
  fillInputs();
  renderBase();
  renderAttachments();
  applyExportPanel({
    fmt: exportFmt, width: exportWidth, ratio: exportRatio, clip: exportClip, scale: exportScale
  });
  fillAbout();
  show(currentView());
  if (currentView() === 'qr') runPreview();

  var capP = window.Capacitor && window.Capacitor.Plugins;
  if (capP && capP.Filesystem) { cleanShareCache(capP); cleanUpdateCache(capP); }

  buildUpdateCard();
  /* 能力自检先算好，renderUpdate 一渲染就能带上；不联网、不产生任何导出动作 */
  envCache = collectEnv();
  var uc = readUpdateCache();
  renderUpdate(uc || { at: 0, raw: [], best: null, remote: null });
  runEnvWarn();

  /* 移动端被切后台时不走 unload，靠这一条兜底；
     桌面按 F5 时它不触发，所以状态位变更处都当场写 */
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') writeDraft();
  });
})();
