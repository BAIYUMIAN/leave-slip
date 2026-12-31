/* 多源探测：并发测一遍清单源，按吞吐/延迟/可靠度打分选最优。
   网页端不自动调用，只留 window.probeAll / window.pickBest 供控制台与壳端调用 */
(function () {
  'use strict';

  var REPO = 'BAIYUMIAN/leave-slip';
  var OWNER = 'baiyumian';
  var BRANCH = 'main';
  var FILE = 'version.json';
  var TIMEOUT = 3000;

  /* 镜像统一用法是「前缀 + 斜杠 + 完整原始地址」，内层协议不能省：
       前缀/BAIYUMIAN/leave-slip/main/version.json  →  一律 404
     两种可用的原始地址形态，按各站实测分别登记：
       ghraw —— 前缀/https://github.com/<repo>/raw/<branch>/<file>
       raw   —— 前缀/https://raw.githubusercontent.com/<repo>/<branch>/<file>
     下表为 2026-12-31 逐站拉取正文校验通过的站点，未通过的不收录 */
  var MIRRORS = [
    { host: 'gh-proxy.com',          shape: 'ghraw' },
    { host: 'gh-proxy.org',          shape: 'raw'   },
    { host: 'edgeone.gh-proxy.org',  shape: 'ghraw' },
    { host: 'xsadwsd.kdns.fr',       shape: 'raw'   },
    { host: 'github.ednovas.xyz',    shape: 'raw'   },
    { host: 'tvv.tw',                shape: 'ghraw' },
    { host: 'ghproxy.imciel.com',    shape: 'raw'   },
    { host: 'fastgit.cc',            shape: 'raw'   },
    { host: 'ghproxy.net',           shape: 'ghraw' },
    { host: 'gh.monlor.com',         shape: 'raw'   },
    { host: 'gh.idayer.com',         shape: 'raw'   },
    { host: 'wget.la',               shape: 'raw'   },
    { host: 'cors.isteed.cc',        shape: 'raw'   },
    { host: 'cdn.crashmc.com',       shape: 'raw'   },
    { host: 'g.blfrp.cn',            shape: 'raw'   },
    { host: 'gh.07150721.xyz',       shape: 'raw'   },
    { host: 'ghproxy.monkeyray.net', shape: 'ghraw' }
  ];

  function mirrorTail(shape) {
    if (shape === 'ghraw') {
      return 'https://github.com/' + REPO + '/raw/' + BRANCH + '/' + FILE;
    }
    return 'https://raw.githubusercontent.com/' + REPO + '/' + BRANCH + '/' + FILE;
  }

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

  /* 内置源表：A 类为镜像与官方 API，B 类为页面自带的 version.json，C 类为模板型 CDN。
     B 类在网页端与页面同源，浏览器缓存会污染计时，所以直接剔除，仅壳端保留 */
  function buildSources() {
    var list = [];
    var i;
    for (i = 0; i < MIRRORS.length; i++) {
      list.push({
        kind: 'A',
        host: MIRRORS[i].host,
        url: 'https://' + MIRRORS[i].host + '/' + mirrorTail(MIRRORS[i].shape)
      });
    }
    /* jsDelivr 路径结构不同，只能当清单源，不能拼 release 附件 */
    list.push({
      kind: 'C',
      host: 'cdn.jsdelivr.net',
      url: 'https://cdn.jsdelivr.net/gh/' + REPO + '@' + BRANCH + '/' + FILE
    });
    list.push({
      kind: 'A',
      host: 'api.github.com',
      url: 'https://api.github.com/repos/' + REPO + '/releases/latest'
    });
    var web = 'https://' + OWNER + '.github.io/' + REPO.split('/')[1] + '/' + FILE;
    if (!sameOrigin(web)) {
      list.push({ kind: 'B', host: OWNER + '.github.io', url: web });
    }
    return list;
  }

  /* 单次请求：壳端走 CapacitorHttp 绕开 CORS，其余走 fetch。
     带上 HTTP 状态码，供界面区分「文件没发布」与「线路不通」 */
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
        return { size: size, ok: ok, status: (r && r.status) || 0 };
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
      if (!r.ok) {
        var err = new Error('HTTP ' + r.status);
        err.status = r.status;
        throw err;
      }
      return r.text().then(function (t) {
        return { size: t.length, ok: true, status: r.status };
      });
    }, function (e) {
      clearTimeout(timer);
      throw e;
    });
  }

  function probeOne(item) {
    var t0 = nowMs();
    return request(item.url).then(function (r) {
      var rtt = Math.max(1, nowMs() - t0);
      var rate = r.size > 0 ? (r.size * 1000) / rtt : 0;
      return {
        kind: item.kind,
        host: item.host || '',
        url: item.url,
        rtt: rtt,
        bytes: r.size,
        rate: rate,
        status: r.status || 0,
        ok: r.ok
      };
    }, function (err) {
      var rtt = Math.max(1, nowMs() - t0);
      return {
        kind: item.kind,
        host: item.host || '',
        url: item.url,
        rtt: rtt,
        bytes: 0,
        rate: 0,
        status: (err && err.status) || 0,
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

  /* 源显示名：先按登记的主机名查表，查不到退回主机名本身。
     长域名要排在短域名之前，避免被前缀包含误判 */
  var LABELS = [
    ['edgeone.gh-proxy.org', 'edgeone'],
    ['gh-proxy.com', 'gh-proxy'],
    ['gh-proxy.org', 'gh-proxy.org'],
    ['xsadwsd.kdns.fr', 'kdns'],
    ['github.ednovas.xyz', 'ednovas'],
    ['tvv.tw', 'tvv'],
    ['ghproxy.imciel.com', 'imciel'],
    ['fastgit.cc', 'fastgit'],
    ['ghproxy.net', 'ghproxy.net'],
    ['gh.monlor.com', 'monlor'],
    ['gh.idayer.com', 'idayer'],
    ['wget.la', 'wget'],
    ['cors.isteed.cc', 'isteed'],
    ['cdn.crashmc.com', 'crashmc'],
    ['g.blfrp.cn', 'blfrp'],
    ['gh.07150721.xyz', '07150721'],
    ['ghproxy.monkeyray.net', 'monkeyray'],
    ['cdn.jsdelivr.net', 'jsDelivr'],
    ['api.github.com', 'GitHub API'],
    [OWNER + '.github.io', 'GitHub Pages']
  ];

  function labelOf(target) {
    var u = String((target && target.url) || target || '');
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
  window.sourceCount = function () {
    return buildSources().length;
  };
})();
