/* 多源探测：并发测一遍清单源，按吞吐/延迟/可靠度打分选最优。
   网页端不自动调用，只留 window.probeAll / window.pickBest 供控制台与壳端调用 */
(function () {
  'use strict';

  var REPO = 'BAIYUMIAN/leave-slip';
  var OWNER = 'baiyumian';
  var RAW_PATH = '/BAIYUMIAN/leave-slip/main/version.json';
  var TIMEOUT = 3000;

  /* A 类：清单源。承载同一份 version.json 的若干镜像加官方 API */
  var MIRRORS = [
    'https://gh-proxy.com',
    'https://xsadwsd.kdns.fr',
    'https://github.ednovas.xyz',
    'https://tvv.tw',
    'https://ghproxy.imciel.com',
    'https://fastgit.cc'
  ];

  function nowMs() {
    return Date.now();
  }

  function sameOrigin(url) {
    try {
      return new URL(url, location.href).origin === location.origin;
    } catch (e) {
      return false;
    }
  }

  /* 内置源表：A 类为清单，B 类为页面自带的 version.json。
     B 类在网页端与页面同源，浏览器缓存会污染计时，所以直接剔除，仅壳端保留 */
  function buildSources() {
    var list = [];
    var i;
    for (i = 0; i < MIRRORS.length; i++) {
      list.push({ kind: 'A', url: MIRRORS[i] + RAW_PATH });
    }
    list.push({ kind: 'A', url: 'https://api.github.com/repos/' + REPO + '/releases/latest' });
    var web = 'https://' + OWNER + '.github.io/' + REPO.split('/')[1] + '/version.json';
    if (!sameOrigin(web)) list.push({ kind: 'B', url: web });
    return list;
  }

  /* 单次请求：壳端走 CapacitorHttp 绕开 CORS，其余走 fetch */
  function request(url) {
    var C = window.Capacitor;
    var http = C && C.Plugins && C.Plugins.CapacitorHttp;
    if (http && typeof http.request === 'function') {
      return http.request({
        url: url,
        method: 'GET',
        connectTimeout: TIMEOUT,
        readTimeout: TIMEOUT
      }).then(function (r) {
        var body = r && r.data;
        var size = typeof body === 'string' ? body.length : 0;
        var ok = !!r && r.status >= 200 && r.status < 300;
        return { size: size, ok: ok };
      });
    }
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = setTimeout(function () {
      if (ctrl) ctrl.abort();
    }, TIMEOUT);
    var opt = { mode: 'cors', cache: 'no-store' };
    if (ctrl) opt.signal = ctrl.signal;
    return fetch(url, opt).then(function (r) {
      clearTimeout(timer);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text().then(function (t) {
        return { size: t.length, ok: true };
      });
    }, function (err) {
      clearTimeout(timer);
      throw err;
    });
  }

  function probeOne(item) {
    var t0 = nowMs();
    return request(item.url).then(function (r) {
      var rtt = Math.max(1, nowMs() - t0);
      var rate = r.size > 0 ? (r.size * 1000) / rtt : 0;
      return {
        kind: item.kind,
        url: item.url,
        rtt: rtt,
        bytes: r.size,
        rate: rate,
        ok: r.ok
      };
    }, function (err) {
      var rtt = Math.max(1, nowMs() - t0);
      return {
        kind: item.kind,
        url: item.url,
        rtt: rtt,
        bytes: 0,
        rate: 0,
        ok: false,
        error: (err && err.message) || 'failed'
      };
    });
  }

  /* 分数 = 0.5×吞吐归一 + 0.3×(1 − min(rtt,2000)/2000) + 0.2×可靠度
     可靠度为最近 10 次成功数占比，冷启动按 0.8 */
  function scoreOf(r, maxRate) {
    var thr = maxRate > 0 ? r.rate / maxRate : 0;
    var rtt = 1 - Math.min(r.rtt, 2000) / 2000;
    var rel = 0.8;
    return 0.5 * thr + 0.3 * rtt + 0.2 * rel;
  }

  /* list 可选：不传用内置源表，传了就只探传进来的（第 1 期靠它注入本地假源） */
  function probeAll(list) {
    var src = list || buildSources();
    var tasks = [];
    var i;
    for (i = 0; i < src.length; i++) {
      (function (it) {
        var item = typeof it === 'string' ? { kind: 'A', url: it } : it;
        tasks.push(probeOne(item).catch(function () {
          return null;
        }));
      })(src[i]);
    }
    return Promise.all(tasks).then(function (arr) {
      var ok = [];
      var maxRate = 0;
      var j;
      for (j = 0; j < arr.length; j++) {
        if (!arr[j] || !arr[j].ok) continue;
        ok.push(arr[j]);
        if (arr[j].rate > maxRate) maxRate = arr[j].rate;
      }
      for (j = 0; j < ok.length; j++) {
        ok[j].score = Math.round(scoreOf(ok[j], maxRate) * 1000) / 1000;
      }
      ok.sort(function (a, b) {
        return b.score - a.score;
      });
      return ok;
    }, function () {
      return [];
    });
  }

  function pickBest(results) {
    if (!results || !results.length) return null;
    var best = results[0];
    var i;
    for (i = 1; i < results.length; i++) {
      if (results[i].score > best.score) best = results[i];
    }
    return best;
  }

  /* 与 probeAll 并列：保留失败项，供「连通性与更新」卡逐行展示。
     probeAll 会丢掉失败项只用来选优，这里一条不少，字段与 probeOne 返回一致 */
  function probeRaw(list) {
    var src = list || buildSources();
    var tasks = [];
    var i;
    for (i = 0; i < src.length; i++) {
      (function (it) {
        var item = typeof it === 'string' ? { kind: 'A', url: it } : it;
        tasks.push(probeOne(item).catch(function () {
          return null;
        }));
      })(src[i]);
    }
    return Promise.all(tasks).then(function (arr) {
      var out = [];
      var maxRate = 0;
      var j;
      for (j = 0; j < arr.length; j++) {
        if (!arr[j]) continue;
        out.push(arr[j]);
        if (arr[j].ok && arr[j].rate > maxRate) maxRate = arr[j].rate;
      }
      for (j = 0; j < out.length; j++) {
        out[j].score = out[j].ok ? Math.round(scoreOf(out[j], maxRate) * 1000) / 1000 : -1;
      }
      out.sort(function (a, b) {
        return b.score - a.score;
      });
      return out;
    }, function () {
      return [];
    });
  }

  /* 源显示名：按主机名归类，认不出就退回主机名本身 */
  var LABELS = [
    ['gh-proxy.com', 'gh-proxy'],
    ['xsadwsd.kdns.fr', 'kdns'],
    ['github.ednovas.xyz', 'ednovas'],
    ['tvv.tw', 'tvv'],
    ['ghproxy.imciel.com', 'imciel'],
    ['fastgit.cc', 'fastgit'],
    ['api.github.com', 'GitHub API'],
    [OWNER + '.github.io', 'GitHub Pages']
  ];
  function labelOf(url) {
    var u = String(url || '');
    var i;
    for (i = 0; i < LABELS.length; i++) {
      if (u.indexOf(LABELS[i][0]) >= 0) return LABELS[i][1];
    }
    var m = /^https?:\/\/([^\/]+)/i.exec(u);
    return m ? m[1] : u;
  }

  window.probeAll = probeAll;
  window.probeRaw = probeRaw;
  window.sourceLabel = labelOf;
  window.pickBest = pickBest;
})();
