/* 壳端能力：状态栏让位、安卓返回键。
   网页端整段不执行，也不会给 body 打 in-app 标记，页面几何与行为零变化。 */
(function () {
  'use strict';

  var C = window.Capacitor;
  var P = C && C.Plugins;
  if (!P) return;

  document.body.classList.add('in-app');

  var root = document.documentElement;

  /* 状态栏高度写成 CSS 变量，页面侧只认 var(--status-bar-h,0px)；
     拿不到就让变量留空，所有 calc 自然回落为 0 */
  if (P.StatusBar && typeof P.StatusBar.getInfo === 'function') {
    try {
      P.StatusBar.getInfo().then(function (info) {
        /* info.height 是物理像素，CSS 里要用逻辑像素，除以像素密度再取整 */
        var h = info && info.height;
        if (typeof h === 'number' && h > 0) {
          var px = Math.round(h / (window.devicePixelRatio || 1));
          root.style.setProperty('--status-bar-h', px + 'px');
        }
      }).catch(function () {});
      if (typeof P.StatusBar.setStyle === 'function') {
        P.StatusBar.setStyle({ style: 'DARK' }).catch(function () {});
      }
    } catch (e) { /* 插件不可用就不让位 */ }
  }

  /* 返回键：只要不在首屏就先回处理表单，首屏再按才退出 */
  if (P.App && typeof P.App.addListener === 'function') {
    P.App.addListener('backButton', function () {
      var h = String(location.hash || '');
      if (h && h !== '#base') {
        location.hash = '#base';
      } else if (typeof P.App.exitApp === 'function') {
        P.App.exitApp();
      }
    });
  }
})();
