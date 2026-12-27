// 图库页的一格。公开的打包时就写进 HTML（tools/gallery.js），仅自己可见的由 main.js 在主人的浏览器里补，两边用同一份
import { ICON } from "../icons.js";

export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function hexToRgbTriplet(hex) {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

/** src 是 <img> 上写地址的那一段。仅自己可见的没有直链：点开的地址写成 #图，复制按钮换成一把锁 */
export function card(item, idx, src) {
  const ratio = Number((item.w / item.h).toFixed(6));
  const glow = hexToRgbTriplet(item.color);
  const alt = escapeHtml(item.title || "图片");
  const lazy = idx >= 3 ? ` loading="lazy"` : "";
  const isCut = Boolean(item.cut);
  const bgStyle = isCut ? "" : `;background:rgb(${glow} / .18)`;
  const titleHtml = item.title ? `<span class="name">${escapeHtml(item.title)}</span>` : "";
  const idAttr = escapeHtml(item.id);
  const cls = isCut ? "item is-cut" : "item";
  return (
    `<li class="${cls}" style="--r:${ratio};--glow:${glow};--i:${idx}" data-id="${idAttr}">` +
      `<a class="frame" href="${escapeHtml(item.mine ? "#" + encodeURIComponent(item.id) : item.url)}" data-open="${idAttr}">` +
        `<span class="curtain" aria-hidden="true"></span>` +
        `<span class="proj">` +
          `<img ${src} alt="${alt}" width="${item.w}" height="${item.h}"${lazy} decoding="async" style="aspect-ratio:${item.w}/${item.h}${bgStyle}">` +
        `</span>` +
      `</a>` +
      `<span class="rail" aria-hidden="true"></span>` +
      `<div class="meta">` +
        titleHtml +
        (item.mine
          ? `<svg class="mine" viewBox="0 0 24 24" role="img" aria-label="仅自己可见"><title>仅自己可见</title><path d="${ICON.lock}"/></svg>`
          : `<button class="copy" type="button" data-copy="${idAttr}">` +
              `<span class="lbl">复制链接</span>` +
              `<span class="ok" aria-hidden="true">已复制</span>` +
            `</button>`) +
      `</div>` +
    `</li>`
  );
}
