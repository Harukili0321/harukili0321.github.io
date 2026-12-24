// 每个网页里的“回到房间”。放在影子节点里，和网页自己的样式互不影响
(() => {
  const { home = "/", when } = document.currentScript.dataset, host = document.createElement("div"), root = host.attachShadow({ mode: "open" });
  if (window.top !== window) return;
  host.style.cssText = "all:initial;position:fixed;z-index:2147483647";
  root.innerHTML = `<style>
a { display: flex; align-items: center; gap: 8px; height: 42px; padding: 0 22px 0 16px; color: #f6f1ff; background: rgb(66 51 142 / .95); font: 21px/1 "HK Display", "MiSans", "PingFang SC", "Microsoft YaHei UI", sans-serif;
  text-decoration: none; white-space: nowrap; clip-path: polygon(10px 0, 100% 0, calc(100% - 10px) 100%, 0 100%); transition: background .15s, color .15s; -webkit-tap-highlight-color: transparent; }
a:hover, a:focus-visible { background: #b9a8ff; color: #120b2e; outline: 0; }
svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2.8; stroke-linecap: square; }
@media (max-width: 560px) { a { padding: 0 17px 0 15px; } span { display: none; } }
@media print { a { display: none; } }
</style><a href="${home}" aria-label="回到房间"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4 7 12l8 8"/></svg><span>回到房间</span></a>`;
  new FontFace("HK Display", "url(/fonts/display.woff2)").load().then(f => document.fonts.add(f)).catch(() => {});

  // 从房间过来的就后退，房间还是离开时的样子；直接打开的就去房间里对应的频道
  const depth = history.length;
  let from = "";
  try { const u = new URL(document.referrer); if (u.origin === location.origin) from = u.pathname; } catch { /* 没有来源 */ }
  root.querySelector("a").addEventListener("click", e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || from !== "/" || depth < 2 || history.length !== depth) return;
    e.preventDefault();
    history.back();
  });

  // 左上角要是被网页自己的按钮或文字占着，就换一个角
  const CORNERS = ["top left", "bottom left", "top right", "bottom right"], gap = side => `max(14px, env(safe-area-inset-${side}))`;
  let corner = 0;
  const put = i => { corner = i; for (const s of ["top", "bottom", "left", "right"]) host.style[s] = CORNERS[i].includes(s) ? gap(s) : "auto"; };
  const busy = () => {
    const r = host.getBoundingClientRect();
    host.style.visibility = "hidden";
    let hit = false;
    for (const x of [.08, .5, .92]) for (const y of [.15, .5, .85]) {
      const el = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y);
      if (!el || el === document.body || el === document.documentElement) continue;
      if (el.closest("a, button, input, select, textarea, summary, label, [role=button], [onclick]") || (el.getBoundingClientRect().height < 220 && [...el.childNodes].some(n => n.nodeType === 3 && n.data.trim()))) hit = true;
    }
    host.style.visibility = "";
    return hit;
  };
  const settle = () => {
    const show = !when || !!document.querySelector(when);
    host.style.display = show ? "" : "none";
    if (!show || !busy()) return;
    const was = corner;
    for (let i = 0; i < CORNERS.length; i++) { put(i); if (!busy()) return; }
    put(was);
  };
  let timer;
  const later = () => { clearTimeout(timer); timer = setTimeout(settle, 160); };
  const start = () => {
    document.body.append(host);
    put(0);
    settle();
    new MutationObserver(m => { if (m.some(x => x.target !== host)) later(); }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "hidden", "open", "data-view", "style"] });
    addEventListener("resize", later);
    addEventListener("load", later);
  };
  if (document.body) start(); else addEventListener("DOMContentLoaded", start);
})();
