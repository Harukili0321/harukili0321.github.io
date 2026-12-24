import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const VIRTUAL_ID = "virtual:gallery";
const RESOLVED_ID = "\0" + VIRTUAL_ID;
const IMG_EXT = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"]);
const ANIM_EXT = new Set([".gif", ".webp"]);

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function toSlug(name) {
  return name
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase() || "img";
}

// 一次 git log 取回所有图片首次加入仓库的时间戳，拿不到则退回空表
function readGitAddedTimes(root) {
  const times = new Map();
  try {
    const out = execFileSync(
      "git",
      ["-c", "core.quotepath=false", "log", "--no-renames", "--diff-filter=A", "--format=%x1e%at", "--name-only", "-z", "--", "public/img"],
      { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    );
    for (const block of out.split("\x1e")) {
      if (!block) continue;
      const parts = block.split("\0");
      const ts = Number(parts[0].trim());
      if (!Number.isFinite(ts)) continue;
      for (let i = 1; i < parts.length; i++) {
        const rel = parts[i].replace(/^\n+/, "");
        if (!rel.startsWith("public/img/")) continue;
        const name = rel.slice("public/img/".length);
        if (!name || name.includes("/")) continue;
        // log 按提交从新到旧输出，持续覆盖即可保留首次加入时间
        times.set(name, ts);
      }
    }
  } catch {
    return times;
  }
  return times;
}

function readCaptions(captionsPath) {
  try {
    const raw = JSON.parse(fs.readFileSync(captionsPath, "utf8"));
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

// 背景里有多大比例离画面内容超过 far 个像素：真正的白底有大片空白，白框和白线没有
function openShare(bg, tw, th, far) {
  const d = new Uint16Array(tw * th);
  let n = 0, open = 0;
  const near = (i, j) => { if (d[j] + 1 < d[i]) d[i] = d[j] + 1; };
  for (let i = 0; i < d.length; i++) {
    d[i] = bg[i] ? 60000 : 0;
    if (i % tw) near(i, i - 1);
    if (i >= tw) near(i, i - tw);
  }
  for (let i = d.length - 1; i >= 0; i--) {
    if (i % tw < tw - 1) near(i, i + 1);
    if (i + tw < d.length) near(i, i + tw);
    if (bg[i]) { n++; if (d[i] > far) open++; }
  }
  return n ? open / n : 0;
}

// 从顶边及左右上 45% 泛洪抠出白底，柔化 1px 边缘并压暗 2-3px 白边
async function buildAutoCut(buf) {
  const { data, info } = await sharp(buf)
    .rotate()
    .resize({ width: 800, height: 800, fit: "inside", withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const tw = info.width;
  const th = info.height;
  const total = tw * th;
  const bg = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const isNearWhite = idx => {
    const p = idx * 4;
    if (data[p + 3] < 16) return true;
    const r = data[p], g = data[p + 1], b = data[p + 2];
    const min = r < g ? (r < b ? r : b) : (g < b ? g : b);
    const max = r > g ? (r > b ? r : b) : (g > b ? g : b);
    return min >= 238 && max - min < 12;
  };

  const seed = idx => {
    if (bg[idx] || !isNearWhite(idx)) return;
    bg[idx] = 1;
    queue[tail++] = idx;
  };

  for (let x = 0; x < tw; x++) seed(x);
  const sideLimit = Math.min(th, Math.ceil(th * 0.45));
  for (let y = 1; y < sideLimit; y++) {
    seed(y * tw);
    seed(y * tw + tw - 1);
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % tw;
    const y = (idx - x) / tw;
    if (x > 0) seed(idx - 1);
    if (x + 1 < tw) seed(idx + 1);
    if (y > 0) seed(idx - tw);
    if (y + 1 < th) seed(idx + tw);
  }

  const ratio = tail / total;
  if (ratio < 0.08 || ratio > 0.92) return null;
  if (openShare(bg, tw, th, 40) < 0.05) return null; // 只有一圈白框、几条白线的不是白底图，抠了会伤到画面

  // 3x3 高斯柔化（约 1px）
  const alpha = new Float32Array(total);
  for (let y = 0; y < th; y++) {
    const y0 = y > 0 ? y - 1 : 0;
    const y2 = y + 1 < th ? y + 1 : th - 1;
    for (let x = 0; x < tw; x++) {
      const x0 = x > 0 ? x - 1 : 0;
      const x2 = x + 1 < tw ? x + 1 : tw - 1;
      const fg = (px, py) => (bg[py * tw + px] ? 0 : 1);
      alpha[y * tw + x] = (
        fg(x0, y0) + 2 * fg(x, y0) + fg(x2, y0) +
        2 * fg(x0, y) + 4 * fg(x, y) + 2 * fg(x2, y) +
        fg(x0, y2) + 2 * fg(x, y2) + fg(x2, y2)
      ) / 16;
    }
  }

  // 计算前景到背景的 1-3px 边界距离，压暗残留白边防止暗底出现白晕
  const dist = new Uint8Array(total);
  dist.fill(4);
  for (let i = 0; i < total; i++) {
    if (bg[i]) dist[i] = 0;
  }
  for (let ring = 1; ring <= 3; ring++) {
    const prev = ring - 1;
    for (let y = 0; y < th; y++) {
      for (let x = 0; x < tw; x++) {
        const i = y * tw + x;
        if (dist[i] !== 4) continue;
        if (
          (x > 0 && dist[i - 1] === prev) ||
          (x + 1 < tw && dist[i + 1] === prev) ||
          (y > 0 && dist[i - tw] === prev) ||
          (y + 1 < th && dist[i + tw] === prev)
        ) {
          dist[i] = ring;
        }
      }
    }
  }

  const out = Buffer.from(data);
  const fringeScale = [0, 0.42, 0.68, 0.86];
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const a = alpha[i];
    if (a <= 0) {
      out[p] = 0;
      out[p + 1] = 0;
      out[p + 2] = 0;
      out[p + 3] = 0;
      continue;
    }
    const d = dist[i];
    if (d >= 1 && d <= 3) {
      const r = out[p], g = out[p + 1], b = out[p + 2];
      const min = r < g ? (r < b ? r : b) : (g < b ? g : b);
      const whiteness = (min / 255) * (min / 255);
      const factor = 1 - (1 - fringeScale[d]) * (0.45 + 0.55 * whiteness);
      out[p] = Math.round(r * factor);
      out[p + 1] = Math.round(g * factor);
      out[p + 2] = Math.round(b * factor);
    }
    out[p + 3] = Math.round(out[p + 3] * a);
  }

  return sharp(out, { raw: { width: tw, height: th, channels: 4 } })
    .webp({ quality: 85 })
    .toBuffer();
}

async function analyzeAndEncode(buf, ext) {
  const hash8 = crypto.createHash("sha256").update(buf).digest("hex").slice(0, 8);
  const maybeAnim = ANIM_EXT.has(ext);
  const meta = await sharp(buf, maybeAnim ? { animated: true } : undefined).metadata();
  const animated = maybeAnim && (meta.pages || 1) > 1;
  const swap = !animated && (meta.orientation || 1) >= 5;
  const frameH = animated ? (meta.pageHeight || meta.height) : meta.height;
  const w = swap ? frameH : meta.width;
  const h = swap ? meta.width : frameH;

  let thumbPipe = sharp(buf, animated ? { animated: true } : undefined);
  if (!animated) thumbPipe = thumbPipe.rotate();
  const thumbBuf = await thumbPipe
    .resize({ width: 800, height: 800, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();

  // 取首帧计算平均色与外圈 1% 是否近白（贴纸型白底图）
  const base = sharp(buf).rotate().flatten({ background: "#ffffff" });
  const [stats, grid] = await Promise.all([
    base.clone().stats(),
    base.clone().resize(100, 100, { fit: "fill" }).removeAlpha().raw().toBuffer(),
  ]);
  const color = "#" + stats.channels.slice(0, 3)
    .map(c => Math.max(0, Math.min(255, Math.round(c.mean))).toString(16).padStart(2, "0"))
    .join("");

  let nearWhite = 0;
  let edgeCount = 0;
  for (let y = 0; y < 100; y++) {
    for (let x = 0; x < 100; x++) {
      if (x === 0 || x === 99 || y === 0 || y === 99) {
        const i = (y * 100 + x) * 3;
        edgeCount++;
        if (grid[i] >= 240 && grid[i + 1] >= 240 && grid[i + 2] >= 240) nearWhite++;
      }
    }
  }
  const white = nearWhite / edgeCount >= 0.5;

  return { hash8, w, h, bytes: buf.length, color, white, thumbBuf, autoCutChecked: false, autoCutBuf: null };
}

function hexToRgbTriplet(hex) {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

function renderStaticList(items) {
  return items.map((item, idx) => {
    const ratio = Number((item.w / item.h).toFixed(6));
    const glow = hexToRgbTriplet(item.color);
    const alt = escapeHtml(item.title || "图片");
    const lazy = idx >= 3 ? ` loading="lazy"` : "";
    const isCut = Boolean(item.cut);
    const imgSrc = item.cut || item.thumb;
    const bgStyle = isCut ? "" : `;background:rgb(${glow} / .18)`;
    const titleHtml = item.title ? `<span class="name">${escapeHtml(item.title)}</span>` : "";
    const idAttr = escapeHtml(item.id);
    const cls = isCut ? "item is-cut" : "item";
    return (
      `<li class="${cls}" style="--r:${ratio};--glow:${glow};--i:${idx}" data-id="${idAttr}">` +
        `<a class="frame" href="${escapeHtml(item.url)}" data-open="${idAttr}">` +
          `<span class="curtain" aria-hidden="true"></span>` +
          `<span class="proj">` +
            `<img src="${escapeHtml(imgSrc)}" alt="${alt}" width="${item.w}" height="${item.h}"${lazy} decoding="async" style="aspect-ratio:${item.w}/${item.h}${bgStyle}">` +
          `</span>` +
        `</a>` +
        `<span class="rail" aria-hidden="true"></span>` +
        `<div class="meta">` +
          titleHtml +
          `<button class="copy" type="button" data-copy="${idAttr}">` +
            `<span class="lbl">复制链接</span>` +
            `<span class="ok" aria-hidden="true">已复制</span>` +
          `</button>` +
        `</div>` +
      `</li>`
    );
  }).join("");
}

export default function gallery() {
  let root = process.cwd();
  // 按内容哈希缓存转码结果，进程生命周期内每张图只编码一次
  const encodedByDigest = new Map();
  let cachePromise = null;

  function dropCache() {
    cachePromise = null;
  }

  async function buildManifest() {
    const imgDir = path.join(root, "public", "img");
    const holoDir = path.join(root, "public", "holo");
    const captionsPath = path.join(root, "src", "captions.json");
    const captions = readCaptions(captionsPath);
    const captionOrder = new Map(Object.keys(captions).map((k, i) => [k, i]));
    const gitTimes = readGitAddedTimes(root);

    let entries = [];
    try {
      entries = fs.readdirSync(imgDir, { withFileTypes: true })
        .filter(d => d.isFile() && IMG_EXT.has(path.extname(d.name).toLowerCase()))
        .map(d => d.name);
    } catch {
      entries = [];
    }

    entries.sort((a, b) => {
      const ta = gitTimes.has(a) ? gitTimes.get(a) : Infinity;
      const tb = gitTimes.has(b) ? gitTimes.get(b) : Infinity;
      if (ta !== tb) return tb - ta;
      const ca = captionOrder.has(a) ? captionOrder.get(a) : Infinity;
      const cb = captionOrder.has(b) ? captionOrder.get(b) : Infinity;
      if (ca !== cb) return ca - cb;
      return a.localeCompare(b, "zh-CN");
    });

    const thumbs = new Map();
    const seenIds = new Set();
    const items = [];

    for (const file of entries) {
      const fullPath = path.join(imgDir, file);
      const buf = fs.readFileSync(fullPath);
      const digest = crypto.createHash("sha256").update(buf).digest("hex");
      const ext = path.extname(file).toLowerCase();

      let info = encodedByDigest.get(digest);
      if (!info) {
        info = await analyzeAndEncode(buf, ext);
        encodedByDigest.set(digest, info);
      }

      const parsed = path.parse(file);
      let id = parsed.name;
      if (seenIds.has(id)) id = `${parsed.name}${parsed.ext}`;
      seenIds.add(id);

      const slug = toSlug(parsed.name);
      const thumb = `/img/t/${slug}-${info.hash8}.webp`;
      thumbs.set(thumb, info.thumbBuf);

      const item = {
        id,
        file,
        title: typeof captions[file] === "string" ? captions[file] : "",
        url: "/img/" + encodeURIComponent(file),
        thumb,
        w: info.w,
        h: info.h,
        bytes: info.bytes,
        color: info.color,
        white: info.white,
      };

      if (info.white) {
        const handCutFile = `${id}.webp`;
        if (fs.existsSync(path.join(holoDir, handCutFile))) {
          item.cut = "/holo/" + encodeURIComponent(handCutFile);
        } else {
          if (!info.autoCutChecked) {
            info.autoCutBuf = await buildAutoCut(buf);
            info.autoCutChecked = true;
          }
          if (info.autoCutBuf) {
            const cutPath = `/img/t/${slug}-${info.hash8}-cut.webp`;
            thumbs.set(cutPath, info.autoCutBuf);
            item.cut = cutPath;
          }
        }
      }

      items.push(item);
    }

    return { items, thumbs };
  }

  function getManifest() {
    if (!cachePromise) cachePromise = buildManifest();
    return cachePromise;
  }

  return {
    name: "gallery",
    configResolved(cfg) {
      root = cfg.root;
    },
    resolveId(id) {
      if (id === VIRTUAL_ID) return RESOLVED_ID;
    },
    async load(id) {
      if (id !== RESOLVED_ID) return;
      const { items } = await getManifest();
      return `export default ${JSON.stringify(items)};`;
    },
    async transformIndexHtml(html) {
      if (!html.includes("<!--gallery-->")) return html;
      const { items } = await getManifest();
      return html.replace("<!--gallery-->", renderStaticList(items));
    },
    configureServer(server) {
      const imgDir = path.resolve(root, "public", "img");
      const holoDir = path.resolve(root, "public", "holo");
      const captionsPath = path.resolve(root, "src", "captions.json");

      server.watcher.add([imgDir, holoDir, captionsPath]);

      const onWatchChange = changed => {
        const resolved = path.resolve(changed);
        const inImg = resolved === imgDir || resolved.startsWith(imgDir + path.sep);
        const inHolo = resolved === holoDir || resolved.startsWith(holoDir + path.sep);
        if (!inImg && !inHolo && resolved !== captionsPath) return;
        dropCache();
        const mod = server.moduleGraph.getModuleById(RESOLVED_ID);
        if (mod) server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: "full-reload" });
      };

      server.watcher.on("add", onWatchChange);
      server.watcher.on("change", onWatchChange);
      server.watcher.on("unlink", onWatchChange);

      server.middlewares.use(async (req, res, next) => {
        const reqPath = (req.url || "").split("?")[0];
        if (!reqPath.startsWith("/img/t/")) return next();
        try {
          const { thumbs } = await getManifest();
          const buf = thumbs.get(reqPath);
          if (!buf) return next();
          res.statusCode = 200;
          res.setHeader("Content-Type", "image/webp");
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          res.end(buf);
        } catch (err) {
          next(err);
        }
      });
    },
    async generateBundle() {
      const { thumbs } = await getManifest();
      for (const [thumbPath, source] of thumbs) {
        this.emitFile({
          type: "asset",
          fileName: thumbPath.slice(1),
          source,
        });
      }
    },
  };
}
