// 显示器：主页的云由着色器现场生成，其余节目画在画布上。
// 合成好的画面同时给屏幕、窗外的广告牌用，它的平均颜色会照亮整间屋子
import * as THREE from "three";
import { media } from "./aws.js";
import room from "./room.json";
import { canvas, FONT, Pass, stream, texOf, world } from "./gl.js";
import { ICON } from "./icons.js";
import { pictures } from "./pictures.js";
import { groups, projects } from "./projects.js";
import { glsl, MID } from "./sign.js";
import { tokyo } from "./tokyo.js";

export const W = 1280, H = 540;                 // 按这个尺寸排版，弱设备整体缩小画
const SLANT = .21;                              // 斜格子的倾斜度，和得意黑的字一个角度
const MODE = { home: 0, projects: 1, reel: 2, idle: 3, music: 1, guest: 1 };
const LIST = 975, ROW = 66, SHOW = 7, PAD = (H - SHOW * ROW) / 2; // 歌单那一列从哪儿开始，每行多高，一屏放几行，上下各空多少
const NAME = W - LIST - 48 - SLANT * (H / 2 - PAD - ROW / 2); // 歌单里最上面那行放得下多宽的歌名。斜着排，越往上越窄
const SIDE = 340, STEP = Math.min(136, 500 / groups.length), HEAD = (H - STEP * groups.length) / 2, INSET = 14 + SLANT * (H / 2 - HEAD - STEP / 2); // 项目：栏名那一列多宽，每行多高，第一行从哪儿开始；字缩进多少，最下面一行才不会顶到屏幕边
const LILAC = "#b9a8ff", PINK = "#ff9fd0", INK = "#120b2e", PALE = "#fbf4ff";

const MOON = "vec2(.93, .47)";

// 云很软，低清算好再放大就行；四层由远到近，朝着月亮的一面被照亮，边上透出一圈光
const CLOUDS = /* glsl */ `
uniform float uTime; uniform vec3 uP[10];
const mat2 ROT = mat2(.8, .6, -.6, .8);
float puff(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = ROT * p * 2.03 + 11.7; a *= .5; } return s; }
float mass(vec2 p, float t) {
  vec2 q = vec2(puff(p * .8 + vec2(t * .05, 1.3)), puff(p * .8 + vec2(7.3, 2.1 - t * .04)));
  return puff(p + q * .95 + vec2(t * .09, 0.));
}
void main() {
  float t = uTime, y = vUv.y;
  vec2 p = vec2(vUv.x * 2.37, y), moon = ${MOON};
  float d = length(p - moon);
  o = vec4(0.);
  for (int i = 0; i < 4; i++) {
    float k = float(i), z = 2.9 - k * .62, w = t * (.5 + .28 * k);
    vec2 q = vec2(p.x * z + k * 5.1 + t * (.014 + .016 * k), p.y * z * 1.7 + k * 3.3);
    float top = .66 - k * .155, n = mass(q, w), h = n - .47 + (top - y) * (.95 + .2 * k) - (.34 - .07 * k) * exp(-d * d * 26.);
    float a = smoothstep(.0, .13, h) * .93;
    vec2 l = (moon - p) / (d + .30) * .20;
    float lit = clamp((n - mass(q + l * z, w)) * 4.6 + .36 + .30 * exp(-d * 2.2), 0., 1.);
    lit = lit * lit * (3. - 2. * lit);
    vec3 dark = mix(uP[3], uP[4], k / 3.), glow = mix(uP[5], uP[6], k / 3.);
    vec3 v = min(mix(dark, glow, lit) + uP[7] * smoothstep(.16, .0, h) * exp(-d * 2.6) * .55, 1.);
    o = vec4(mix(o.rgb, v, a), o.a + (1. - o.a) * a);
  }
}`;

// 主页的天空跟着东京的天走。每种天色：天边、中间、头顶，远云近云的暗面、亮面，云边，光晕，月亮或太阳；最后是星星有多亮
const AIR = {
  night: [[1, .55, .72], [.55, .30, .84], [.115, .085, .36], [.36, .21, .68], [.085, .055, .27], [1, .74, .84], [.66, .40, .93], [1, .62, .80], [1, .58, .80], [1, .94, .96], 1],
  dusk: [[1, .66, .38], [.98, .42, .44], [.32, .16, .50], [.66, .28, .50], [.22, .08, .30], [1, .82, .56], [.96, .46, .46], [1, .74, .46], [1, .62, .34], [1, .93, .78], .15],
  dawn: [[1, .80, .74], [.80, .62, .88], [.24, .27, .62], [.58, .44, .74], [.18, .16, .43], [1, .88, .84], [.80, .60, .86], [1, .82, .78], [1, .80, .74], [1, .96, .92], .25],
  day: [[.78, .90, .98], [.44, .70, .95], [.13, .36, .78], [.52, .66, .90], [.12, .28, .62], [1, 1, 1], [.48, .68, .95], [1, .98, .92], [1, .96, .84], [1, .99, .92], 0],
};

const COMPOSE = /* glsl */ `
uniform sampler2D tUi, tReel, tClouds; uniform float uTime, uMode, uReel, uRoll, uStars; uniform vec3 uP[10];
vec3 sky(vec2 uv) {
  float t = uTime, y = uv.y;
  vec2 p = vec2(uv.x * 2.37, y);
  vec3 c = mix(uP[0], uP[1], smoothstep(-.05, .36, y));
  c = mix(c, uP[2], smoothstep(.26, .98, y));
  vec2 g = floor(p * 64.), f = fract(p * 64.) - .5;
  float r = hash2(g), d = length(p - ${MOON}), px = fwidth(d);
  c += uStars * vec3(.9, .9, 1.) * step(.972, r) * smoothstep(.16, .0, length(f)) * smoothstep(.42, .8, y) * (.55 + .45 * sin(t * (1. + 3. * r) + r * 90.));
  c += uP[8] * exp(-d * 4.2) * .42;
  c = mix(c, uP[9], smoothstep(.134 + px, .134 - px, d) * .96);
  vec4 k = texture(tClouds, uv);
  return c * (1. - k.a) + k.rgb;
}
vec3 idle(vec2 uv) {
  float s = uv.x * 2.37 - uv.y * .21, w = fract(s * .32 - uTime * .07);
  vec3 c = mix(vec3(.055, .040, .150), vec3(.120, .085, .300), uv.y * .6 + .4 * vnoise(vec2(s * 1.6, uTime * .15)));
  return c + vec3(.42, .32, 1.) * pow(max(0., 1. - abs(w - .5) * 5.), 3.) * .16;
}
void main() {
  vec4 ui = texture(tUi, vUv);
  vec3 c = vec3(.06, .04, .14);
  if (uMode < .5) c = sky(vUv);
  else if (uMode > 1.5 && uMode < 2.5) c = texture(tReel, vec2((vUv.x * ${W}. + uRoll) / uReel, 1. - vUv.y)).rgb;
  else if (uMode > 2.5) c = idle(vUv);
  o = vec4(mix(c, ui.rgb, ui.a), 1.);
}`;

const SMALL = /* glsl */ `
uniform sampler2D tSrc;
void main() { o = textureLod(tSrc, vUv, 7.); }`;

const LCD = /* glsl */ `
uniform sampler2D tScreen; uniform float uTime, uGlitch, uPower, uNeon;
vec3 tap(vec2 uv) { return toLinear(crisp(tScreen, uv).rgb); }
void main() {
  vec2 uv = vUv;
  float g = uGlitch, k = floor(uTime * 30.);
  vec3 v;
  if (g > .001) { // 换台：几层大小不同的方块错位、偏色
    vec3 tint = vec3(1.);
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      vec2 c = floor(uv * vec2(5. + fi * 6., 4. + fi * 8.));
      float on = step(1. - g * (.50 - .12 * fi), hash2(c + vec2(k * 1.71, k * .61 + fi * 13.)));
      uv += on * (vec2(hash2(c + k * 3.1), hash2(c + k * 5.7 + 2.)) - .5) * vec2(.44, .12);
      tint = mix(tint, i == 0 ? vec3(.8, .6, 1.8) : i == 1 ? vec3(1.7, .55, 1.15) : vec3(.4, 1.35, 1.7), on * .7);
    }
    float ca = g * .018;
    v = vec3(tap(uv + vec2(ca, 0.)).r, tap(uv).g, tap(uv - vec2(ca, 0.)).b) * tint;
  } else v = tap(uv);

  vec2 px = vUv * vec2(${W}., ${H}.), fw = fwidth(px); // 凑得很近时露出像素格
  float near = smoothstep(.22, .10, max(fw.x, fw.y));
  if (near > 0.) {
    vec2 q = fract(px);
    vec3 sub = smoothstep(.0, .06, q.x - vec3(.02, .35, .68)) * smoothstep(.0, .06, vec3(.32, .65, .98) - q.x) * smoothstep(.02, .10, q.y) * smoothstep(.98, .90, q.y);
    v *= mix(vec3(1.), sub * 3.1, near);
  }
  v = unfilm(v * .90 * smoothstep(.34, 1., uPower) + vec3(.010, .008, .021) * smoothstep(0., .4, uPower) * smoothstep(1., .6, uPower)); // 颜色和原图一致
  vec2 c = vUv - .5; // 屏面上淡淡的霓虹倒影
  v += ${glsl(MID)} * exp(-sq((c.x + .47 + c.y * .04) * 22.)) * smoothstep(.56, .1, abs(c.y)) * .012 * uNeon;
  o = vec4(v, .03);
}`;

/** 和 front.py 里显示器的弧面同一条公式 */
function curved({ w, h, R }) {
  const n = 64, pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const s = (i / n - .5) * w, x = R * Math.sin(s / R), z = R * (1 - Math.cos(s / R));
    pos.push(x, -h / 2, z, x, h / 2, z);
    uv.push(i / n, 0, i / n, 1);
    if (i < n) idx.push(i * 2, i * 2 + 2, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 画一个线条图标，x、y 是中心，size 是边长 */
function icon(c, d, x, y, size, color, fill) {
  c.save();
  c.translate(x - size / 2, y - size / 2);
  c.scale(size / 24, size / 24);
  c.strokeStyle = c.fillStyle = color;
  c.lineWidth = 2.6;
  c.lineCap = "square";
  if (fill) c.fill(new Path2D(d));
  c.stroke(new Path2D(d));
  c.restore();
}

// 缩略图和封面要画进画布再传给显卡：走 CDN 时 media() 会带上 crossOrigin，CDN 不通就换回本站
const image = src => { const i = new Image(); i.decoding = "async"; i.fetchPriority = "low"; return media(i, src); };
const ready = i => i && (i instanceof HTMLCanvasElement || (i.videoWidth ? i.readyState >= 2 : i.naturalWidth > 0));
const coming = i => !!i && !ready(i) && !i.complete; // 还在下载。下载失败的不等，不然会一直重画
const clock = s => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "");

/** 没有封面的歌：按歌名配一张，颜色每首不同 */
function sleeve(title, c = canvas(640, 640)) {
  const x = c.getContext("2d"), n = [...title].reduce((s, k) => (s * 31 + k.codePointAt(0)) % 9973, 7), hue = 220 + n % 130;
  const g = x.createLinearGradient(0, 0, 640, 640);
  g.addColorStop(0, `hsl(${hue} 72% 24%)`);
  g.addColorStop(1, `hsl(${hue + 62} 78% 58%)`);
  x.fillStyle = g;
  x.fillRect(0, 0, 640, 640);
  for (let i = 0; i < 9; i++) { x.strokeStyle = `hsl(${hue + 40} 90% 80% / ${.10 + .03 * (i % 3)})`; x.lineWidth = 3; x.beginPath(); x.arc(420 + n % 90, 210 + n % 70, 60 + i * 46, 0, 7); x.stroke(); }
  x.fillStyle = "#fbf4ff";
  x.font = `360px ${FONT}`;
  x.textBaseline = "alphabetic";
  x.fillText([...title][0] ?? "", 64, 560);
  return c;
}

/** 等比铺满，多出来的裁掉；fy 是竖直方向保留哪里（0 顶、1 底），图上记着 at 的，左右以那儿为中心 */
function cover(c, im, x, y, w, h, zoom = 1, fy = .5) {
  const iw = im.videoWidth || im.naturalWidth || im.width, ih = im.videoHeight || im.naturalHeight || im.height;
  const k = Math.max(w / iw, h / ih) * zoom, sw = w / k, sh = h / k;
  c.drawImage(im, Math.max(0, Math.min(iw - sw, iw * (im.at ?? .5) - sw / 2)), (ih - sh) * fy, sw, sh, x, y, w, h);
}

/** 写一行字，太长就缩小，缩到底还放不下就截断。返回写出来有多宽 */
export function fit(c, s, x, y, size, room, min = 24) {
  c.font = `${size}px ${FONT}`;
  const w = c.measureText(s).width;
  if (w > room) c.font = `${Math.max(min, size * room / w)}px ${FONT}`;
  while (s.length > 1 && c.measureText(s).width > room) s = s.replace(/.…?$/u, "") + "…";
  c.fillText(s, x, y);
  return c.measureText(s).width;
}

/** 斜格子：左右两条边是 y=H/2 处的 x */
function slab(c, a, b, y0 = 0, y1 = H) {
  c.beginPath();
  c.moveTo(a + SLANT * (H / 2 - y0), y0);
  c.lineTo(b + SLANT * (H / 2 - y0), y0);
  c.lineTo(b + SLANT * (H / 2 - y1), y1);
  c.lineTo(a + SLANT * (H / 2 - y1), y1);
  c.closePath();
}

export class Monitor {
  constructor(channels, lite, player) {
    this.channels = channels;
    this.player = player;
    this.sleeves = new Map();
    this.names = new Map();                              // 歌单里每个歌名写多大、能怎么截，量一次就记住
    this.point = null;
    this.scale = lite ? 1 : 1.5;
    this.rate = 1 / (lite ? 24 : 40);
    const w = W * this.scale, h = H * this.scale;
    this.ui = canvas(w, h);
    this.ctx = this.ui.getContext("2d");
    this.uiTex = texOf(this.ui);
    this.rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.rt.texture.anisotropy = 8;
    this.tex = this.rt.texture;
    this.sky = new THREE.WebGLRenderTarget(lite ? 384 : 576, lite ? 162 : 243, { depthBuffer: false });
    const uP = { value: [...Array(10)].map(() => new THREE.Vector3()) };
    this.clouds = new Pass(CLOUDS, { uTime: { value: 0 }, uP });
    this.compose = new Pass(COMPOSE, { tUi: { value: this.uiTex }, tReel: { value: texOf(canvas(8, 8)) }, tClouds: { value: this.sky.texture }, uTime: { value: 0 }, uMode: { value: 0 }, uReel: { value: 1000 }, uRoll: { value: 0 }, uP, uStars: { value: 1 } });
    this.tiny = new THREE.WebGLRenderTarget(8, 4, { depthBuffer: false });
    this.shrink = new Pass(SMALL, { tSrc: { value: this.tex } });
    this.pixels = new Uint8Array(8 * 4 * 4);

    this.index = this.time = this.skip = 0;
    this.sought = -1;                                    // 胶片要转到第几张，-1 是不用转
    this.glitch = this.power = this.label = 0;
    this.hovered = -1;
    this.air = { night: 1, dusk: 0, dawn: 0, day: 0 };   // 天色，由 stage.js 每帧给
    this.items = projects.map(p => ({ ...p, w: 1, zoom: 0, live: 0 })); // live：预告盖过封面的程度
    this.chosen = 0;                                     // 项目频道里选中了第几个
    this.since = -9;                                     // 这一栏是什么时候翻开的
    this.list = { at: 0, to: 0, k: 14, way: 0, used: -9, held: false }; // 歌单滚到了哪儿、要滚到哪儿、滚得多快、往哪边滚、上次有人动它是什么时候、是不是正按着
    const art = { reel: () => pictures.slice(0, 6).map(p => image(p.thumb)), music: () => player.songs.slice(0, 6).map(s => this.art(s)), projects: () => this.items.filter(p => groups[p.group].id !== "picks").slice(0, 6).map(p => this.poster(p)) }; // 主页上只轮播自己做的
    this.tiles = channels.map((ch, i) => ({ ch, i })).filter(t => art[t.ch.screen]).map(t => ({ ...t, w: 1, zoom: 0, art: art[t.ch.screen]() }));
    this.videos = new Map();
    this.drawnAt = this.composedAt = this.probedAt = -9;
    this.dirty = true;
    this.want = new THREE.Color(0, 0, 0);
    this.avg = new THREE.Color(0, 0, 0);
    this.light = new THREE.Color(0, 0, 0);

    const s = room.screen;
    this.mesh = new THREE.Mesh(curved(s), world(LCD, {
      tScreen: { value: this.tex }, uTime: { value: 0 }, uGlitch: { value: 0 }, uPower: { value: 0 }, uNeon: { value: 1 },
    }));
    this.mesh.position.set(...s.c);
    this.mesh.name = "screen";
  }

  get channel() { return this.channels[this.index]; }
  /** guest：停电解谜时借用屏幕的那台电脑（blackout-pc.js），画面和点击都交给它 */
  get mode() { return this.guest ? "guest" : this.channel.screen; }

  get project() { return this.items[this.chosen]; }
  /** 显示器上方投哪个全息图 */
  get holo() { return this.channel.screen === "projects" ? this.project.holo ?? this.project.clip : this.channel.holo; }
  poster(p) { return p.art ??= Object.assign(image(`/${p.clip}.webp`), { at: p.at }); }

  /** 选中的项目的预告；不在项目频道时没有 */
  video() {
    if (this.channel.screen !== "projects") return null;
    const p = this.project;
    let v = this.videos.get(p.id);
    if (!v) {
      v = Object.assign(document.createElement("video"), { muted: true, loop: true, playsInline: true, preload: "auto", src: `/${p.clip}.mp4` });
      v.setAttribute("playsinline", "");
      this.videos.set(p.id, v);
      const tick = () => { this.dirty = true; v.requestVideoFrameCallback(tick); };
      if (v.requestVideoFrameCallback) tick(); else v.ontimeupdate = () => { this.dirty = true; };
    }
    return v;
  }

  tune(i, quick) {
    this.videos.get(this.project.id)?.pause();
    this.index = i;
    this.point = this.under = null;
    this.list.at = this.list.to = this.middle(this.heard = this.player.i);
    this.since = this.time;
    this.glitch = quick ? 0 : 1;
    this.label = i ? 3 : 0;
    this.hovered = -1;
    this.dirty = true;
    this.composedAt = -9;
    this.video()?.play().catch(() => {});
    if (this.mode === "reel") this.buildReel();
  }

  /** 选中第 n 个项目：它的格子展开。停住一小会儿才去下预告，鼠标只是路过的不下 */
  choose(n) {
    if (n === this.chosen) return;
    const was = this.project;
    this.videos.get(was.id)?.pause();
    this.chosen = n;
    if (this.project.group !== was.group) this.since = this.time;
    this.dirty = true;
    clearTimeout(this.soon);
    this.soon = setTimeout(() => { if (!this.resting) this.video()?.play().catch(() => {}); }, 160);
    this.onchoose?.(n);
  }

  /** 房间被网页盖住时，预告片也停下来 */
  rest(on) { this.resting = on; const v = this.video(); if (on) v?.pause(); else v?.play().catch(() => {}); }

  /** 一首歌的封面 */
  art(song) {
    let a = this.sleeves.get(song.id);
    if (!a) this.sleeves.set(song.id, a = song.cover ? image(song.cover) : sleeve(song.title));
    return a;
  }

  /** 字体到了以后把配的封面重画一遍，歌名重新量 */
  redress() { this.names.clear(); for (const s of this.player.songs) { const a = this.sleeves.get(s.id); if (a instanceof HTMLCanvasElement) sleeve(s.title, a); } this.dirty = true; }

  /** 胶片走到了哪儿（像素） */
  get roll() { const L = this.compose.u.uReel.value; return (((this.time * 30 + this.skip) % L) + L) % L; }

  /** 图库里最后看的是第 i 张，胶片也从它附近接着放。seen：人已经转回来了，换卷时闪一下 */
  seek(i, seen) { this.sought = i; this.seen = seen; this.buildReel(); }

  /** 一卷只放得下十几张：要看的那张和它前后不在这卷里，就另做一卷。它已经露在屏幕上就不动，不然转到正中 */
  async buildReel() {
    if (this.reeling) return;
    this.reeling = true;
    const has = i => this.strip?.some(s => s[3] === pictures[i].id);
    let i;
    do {
      i = this.sought;
      if (i < 0 ? this.strip : [i && i - 1, i, (i + 2) % pictures.length].every(has)) continue;
      await this.wind(Math.max(0, i));
      if (this.seen && this.mode === "reel") this.glitch = 1;
    } while (i !== this.sought);
    this.reeling = false;
    this.sought = -1;
    const s = i >= 0 && this.strip?.find(s => s[3] === pictures[i].id), L = this.compose.u.uReel.value;
    if (s && (s[1] - this.roll + L) % L + s[2] > W) this.skip += s[1] + s[2] / 2 - W / 2 - this.roll;
  }

  /** 做一卷胶片，第 i 张前面留几张：缩略图拼成一整条首尾相接的长图，播放时只是平移，很省 */
  async wind(i) {
    const n = pictures.length, from = i ? i - 3 + n : 0;
    const all = (await Promise.all(pictures.slice(0, 14).map((_, k) => pictures[(from + k) % n]).map(async p => { const im = image(p.thumb); try { await im.ready; await im.decode(); return [im, p.id]; } catch { return null; } }))).filter(Boolean);
    if (!all.length) return;
    const k = this.scale, lean = SLANT * H, limit = 8192 / k, items = [];
    let x = 0;
    for (let n = 0; n < all.length || x < W * 1.5; n++) { // 图太少就重复，保证比屏幕长
      const [im, id] = all[n % all.length], w = Math.max(150, H * Math.min(1.8, im.naturalWidth / im.naturalHeight) - lean);
      if (x + w > limit) break;
      items.push([im, x, w, id]);
      x += w;
    }
    const L = Math.round(x * k) / k;
    const reel = canvas(Math.round(L * k), H * k), frame = () => new Promise(requestAnimationFrame);
    const c = reel.getContext("2d", { alpha: false, willReadFrequently: true }); // 用处理器画。交给显卡的话，浏览器第一次要现编绘图程序，画面会停一下
    c.imageSmoothingQuality = "high";
    c.scale(k, k);
    c.fillStyle = INK;
    c.fillRect(0, 0, L, H);
    for (const [im, a, w] of items) for (const o of [-L, 0, L]) {
      if (a + o + w + lean < 0 || a + o - lean > L) continue;
      await frame(); // 每帧只画一格，画面不卡
      c.save();
      slab(c, a + o + 7, a + o + w - 7);
      c.clip();
      cover(c, im, a + o - lean / 2, 0, w + lean, H, 1, .3);
      c.restore();
    }
    const old = this.compose.u.tReel.value;
    this.compose.u.tReel.value = await stream(this.renderer, reel, THREE.RGBAFormat, false, frame, true);
    this.compose.u.uReel.value = L;
    old.dispose();
    this.strip = items;
  }

  /** 胶片上点到的是哪张图 */
  pictureAt(uv) {
    const L = this.compose.u.uReel.value, x = (uv.x * W + this.roll - SLANT * (uv.y - .5) * H + L) % L;
    const hit = this.strip?.find(([, a, w]) => x >= a && x < a + w);
    return hit ? pictures.findIndex(p => p.id === hit[3]) : 0;
  }

  // ---- 斜格子：主页一个频道一条，项目频道一个项目一条
  /** 从 a 往右排满，按各自的份量分宽窄。want(格子) 给出它想要的份量和放大程度，返回还在不在动。斜着的最后一条有一角在屏幕外面，spill 是另外补给它多宽 */
  spread(list, a, dt, want, spill = 0) {
    const b = W + SLANT * H / 2 + 6 - spill, k = 1 - Math.exp(-dt * 11);
    let moving = false, x = a;
    for (const s of list) {
      const [w, z] = want(s);
      if (Math.abs(w - s.w) > .002 || Math.abs(z - s.zoom) > .004) moving = true;
      s.w += (w - s.w) * k;
      s.zoom += (z - s.zoom) * k;
    }
    const sum = list.reduce((n, s) => n + s.w, 0);
    for (const s of list) { s.x0 = x; x += (b - a) * s.w / sum; s.x1 = x; }
    if (spill) list.at(-1).x1 += spill;
    return moving;
  }

  /** 画一条：pics 是 [图, 多不透明]，一张盖一张。write 往上写字 */
  tile(c, s, pics, write) {
    const x = s.x0 - SLANT * H / 2, w = s.x1 - s.x0 + SLANT * H, z = 1.02 + .06 * s.zoom, all = c.globalAlpha;
    c.save();
    slab(c, s.x0 + 5, s.x1 - 5);
    c.clip();
    c.fillStyle = "#2a1c5e";
    c.fillRect(x, 0, w, H);
    for (const [im, a] of pics) if (a > 0 && ready(im)) { c.globalAlpha = all * a; cover(c, im, x, 0, w, H, z, .28); }
    c.globalAlpha = all;
    const g = c.createLinearGradient(0, H * .52, 0, H);
    g.addColorStop(0, "rgb(20 10 52 / 0)");
    g.addColorStop(1, "rgb(20 10 52 / .86)");
    c.fillStyle = g;
    c.fillRect(x, H * .5, w, H * .5);
    write(s.x0 - SLANT * (H / 2 - 44) + 28, s.x1 - s.x0);
    if (s.zoom > .01) {
      c.fillStyle = PINK;
      slab(c, s.x0 + 5, s.x0 + 5 + (s.x1 - s.x0 - 10) * s.zoom, H - 14, H);
      c.fill();
    }
    c.restore();
  }

  at(uv) {
    if (this.guest) return this.guest.at(uv) ? 0 : -1;
    if (this.mode === "music") return this.musicAt(uv) ? this.index : -1;
    if (this.mode === "projects") return this.projectAt(uv) ? this.index : -1;
    if (this.mode !== "home") return this.mode === "idle" ? -1 : this.index;
    const y = (1 - uv.y) * H, x = uv.x * W - SLANT * (H / 2 - y);
    return this.tiles.find(t => x >= t.x0 && x < t.x1)?.i ?? -1;
  }

  hover(uv) {
    if (this.guest) return this.guest.hover(uv);
    const i = uv ? this.at(uv) : -1;
    this.hovered = i;
    this.under = uv;
    if (uv && this.onList(uv)) this.list.used = this.time;
    if (this.mode === "music" || this.mode === "projects") { const p = uv && (this.mode === "music" ? this.musicAt(uv) : this.projectAt(uv)); if (JSON.stringify(p) !== JSON.stringify(this.point)) { this.point = p; this.dirty = true; } }
    if (this.mode === "projects" && this.point?.item >= 0) this.choose(this.point.item);
    return i >= 0;
  }

  // ---- 主页：左边名字和时间，右边每个频道一条斜格子，点了就换过去
  home(c, t, dt) {
    let moving = this.spread(this.tiles, 622, dt, s => [this.hovered < 0 || this.tiles.length < 2 ? 1 : s.i === this.hovered ? 1.42 : .82, s.i === this.hovered ? 1 : 0]);
    const now = tokyo();
    c.textAlign = "left";
    c.shadowColor = "rgb(40 14 96 / .55)";
    c.shadowBlur = 26 * this.scale;
    c.fillStyle = PALE;
    c.font = `168px ${FONT}`;
    c.fillText("Harukili", 50, 190);
    c.font = `78px ${FONT}`;
    c.fillText(`${now.hour}:${now.minute}`, 42, H - 40);
    c.font = `34px ${FONT}`;
    c.fillText("东京 UTC+9", 60, H - 122);
    c.fillText(now.date, 226, H - 42);
    c.shadowBlur = 0;

    for (const s of this.tiles) {
      const n = s.art.length, p = t / 3.6 + s.i * .37, i = Math.floor(p), f = n > 1 ? Math.max(0, (p % 1 - .82) / .18) : 0, a = s.art[i % n];
      if (f > 0 || coming(a)) moving = true;
      this.tile(c, s, [[a, 1], [s.art[(i + 1) % n], f]], (left, w) => { c.fillStyle = PALE; fit(c, s.ch.title, left, H - 40, w > 220 ? 66 : 46, Math.max(60, w - 34)); });
    }
    return moving;
  }

  // ---- 项目：左边几栏的名字，右边是这一栏的项目。选中的那条展开，放它的预告
  /** 点到的是哪一栏，还是第几个项目。格子还在滑进来的时候不算，不然在主页上双击会直接打开第一个 */
  projectAt(uv) {
    const y = (1 - uv.y) * H, x = uv.x * W - SLANT * (H / 2 - y);
    if (x < SIDE) { const k = Math.floor((y - HEAD) / STEP); return k >= 0 && k < groups.length ? { group: k } : null; }
    const n = this.time - this.since < .45 ? -1 : this.items.findIndex(p => p.group === this.project.group && x >= p.x0 && x < p.x1);
    return n < 0 ? null : { item: n };
  }

  projects(c, t, dt) {
    const P = this.project, list = this.items.filter(p => p.group === P.group), lean = y => SLANT * (H / 2 - y);
    let moving = this.spread(list, SIDE, dt, p => [p === P && list.length > 1 ? 2.6 : 1, p === P ? 1 : 0], SLANT * H / 2 + 6);
    this.wash(c, P.id, this.poster(P));

    c.textAlign = "left";
    c.textBaseline = "middle";
    groups.forEach((g, i) => {
      const y = HEAD + i * STEP, mid = y + STEP / 2, on = i === P.group;
      if (on || this.point?.group === i) { c.fillStyle = on ? LILAC : "rgb(120 98 220 / .42)"; slab(c, -90, SIDE - 12, y + 7, y + STEP - 7); c.fill(); }
      c.fillStyle = on ? INK : PALE;
      fit(c, g.title, INSET + lean(mid), mid + 4, Math.min(68, STEP * .6), SIDE - 32 - INSET, 30);
    });
    c.textBaseline = "alphabetic";

    list.forEach((p, k) => { // 换栏的时候，一条接一条从右边滑进来
      const f = Math.min(1, Math.max(0, (t - this.since - k * .05) / .4)), v = this.videos.get(p.id), im = this.poster(p), want = p === P && ready(v) && v.currentTime > 0 ? 1 : 0;
      p.live += (want - p.live) * (1 - Math.exp(-dt * 9));
      if (f < 1 || coming(im) || Math.abs(want - p.live) > .01) moving = true;
      if (f <= 0) return;
      c.save();
      c.globalAlpha = Math.min(1, f * 2);
      c.translate((1 - f) ** 3 * 240, 0);
      this.tile(c, p, [[im, 1], [v, p.live]], (left, w) => this.name(c, p, left, w));
      c.restore();
    });
    return moving;
  }

  /** 项目的名字：展开的横着写，收着的顺着斜边往上写 */
  name(c, p, left, w) {
    const z = p.zoom, all = c.globalAlpha;
    if (z < 1) {
      const g = c.createLinearGradient(p.x0, H / 2, p.x0 + 150, H / 2 + 150 * SLANT); // 垂直于斜边
      g.addColorStop(0, "rgb(20 10 52 / .82)");
      g.addColorStop(1, "rgb(20 10 52 / .30)");
      c.globalAlpha = all * (1 - z);
      c.fillStyle = g;
      c.fillRect(p.x0 - SLANT * H / 2, 0, w + SLANT * H, H);
      c.globalAlpha = all * Math.max(0, 1 - z * 2.5);
      const x = p.x0 + SLANT * (30 - H / 2) + 68, turn = Math.atan(SLANT);
      c.save();
      c.translate(x, H - 30);
      c.rotate(turn - Math.PI / 2);
      c.fillStyle = PALE;
      fit(c, p.title, 0, 0, 56, Math.min(H - 70, (W - 14 - x) / Math.sin(turn))); // 字往右上斜，别写出屏幕
      c.restore();
    }
    c.globalAlpha = all * Math.max(0, z * 2.5 - 1.5);
    c.fillStyle = PALE;
    const long = fit(c, p.title, left, H - 40, 66, Math.max(60, w - (p.out ? 104 : 34)));
    if (p.out) icon(c, ICON.out, left + long + 38, H - 62, 40, PALE);
    c.globalAlpha = all;
  }

  /** 底色：把一张图缩到很小再放大，就是一片柔和的颜色 */
  wash(c, id, art) {
    if (this.backdrop?.id !== id && ready(art)) {
      const a = canvas(20, 9), b = canvas(160, 68), g = b.getContext("2d");
      cover(a.getContext("2d"), art, 0, 0, 20, 9);
      g.imageSmoothingQuality = "high";
      g.drawImage(a, 0, 0, 160, 68);
      this.backdrop = Object.assign(b, { id });
    }
    c.fillStyle = INK;
    c.fillRect(0, 0, W, H);
    c.imageSmoothingQuality = "high";
    if (this.backdrop) c.drawImage(this.backdrop, 0, 0, W, H);
    c.fillStyle = "rgb(13 7 34 / .66)";
    c.fillRect(0, 0, W, H);
  }

  // ---- 音乐：左边封面，中间歌名、频谱和进度，右边歌单
  /** 歌单：一共几首，第一首的上沿在哪儿，能滚多远。一屏放得下就居中 */
  get rows() {
    const n = this.player.songs.length;
    return { n, top: (H - Math.min(SHOW, n) * ROW) / 2 - this.list.at, far: Math.max(0, n - SHOW) * ROW };
  }
  /** 滚到哪儿，第 i 首就在正中 */
  middle(i) { return Math.max(0, Math.min(this.rows.far, (i - (SHOW - 1) / 2) * ROW)); }
  /** 指着的是不是歌单，而且长得要滚 */
  onList(uv) { return this.mode === "music" && this.rows.far > 0 && uv.x * W - SLANT * (H / 2 - (1 - uv.y) * H) > LIST - 12; }
  /** 滚动歌单。d 是画面里的像素，k 越大跟得越紧 */
  scroll(d, k = 14) {
    const L = this.list;
    L.to = Math.max(0, Math.min(this.rows.far, L.to + d));
    L.k = k;
    L.way = Math.sign(d);
    L.used = this.time;
    this.dirty = true;
  }
  /** 对齐到整行，往刚才滚的那边凑 */
  settle() { const L = this.list; L.to = Math.round(L.to / ROW + L.way * .45) * ROW; }
  /** 按住歌单，正滑着的话就停在这儿。返回刚才是不是还要滑很远 */
  grab() {
    const L = this.list, left = Math.abs(L.to - L.at);
    L.to = L.at;
    L.held = true;
    return left > ROW / 2;
  }
  /** 松手，照刚才的速度 v 顺着滑一段 */
  drop(v = 0) { this.list.held = false; this.scroll(v / 6, 6); this.settle(); }
  get edge() { return this.player.songs.length > 1 ? 905 : 1232; }
  /** 时间那一排中间：播放方式、喇叭、音量条 */
  get dock() {
    const wide = this.player.adjustable, x = (436 + this.edge) / 2 - (wide ? 122 : 0);
    return { mode: x, horn: x + 66, a: x + 98, b: x + 262, wide };
  }

  /** 点到的是哪儿：封面、进度条还是歌单里的某一首 */
  musicAt(uv) {
    const y = (1 - uv.y) * H, x = uv.x * W - SLANT * (H / 2 - y), { n, top } = this.rows;
    if (x < 392) return { toggle: true };
    if (n > 1 && x > LIST - 12) { const i = Math.floor((y - top) / ROW); return i >= 0 && i < n ? { song: i } : null; }
    if (y > 412 && y < 462 && x < this.edge + 8) return { seek: this.slide("seek", uv) };
    const d = this.dock;
    if (y < 462 || y > 520) return null;
    if (Math.abs(x - d.mode) < 32) return { mode: true };
    if (d.wide && Math.abs(x - d.horn) < 30) return { mute: true };
    return d.wide && x > d.a - 6 && x < d.b + 14 ? { volume: this.slide("volume", uv) } : null;
  }
  /** 横着拖进度条或音量条，拖到了几成 */
  slide(what, uv) {
    const x = uv.x * W - SLANT * (H / 2 - (1 - uv.y) * H), [a, b] = what === "seek" ? [436, this.edge] : [this.dock.a, this.dock.b];
    return Math.max(0, Math.min(1, (x - a) / (b - a)));
  }

  music(c) {
    const P = this.player, s = P.song, art = this.art(s), lean = y => SLANT * (H / 2 - y), R = this.edge;
    this.wash(c, s.id, art);

    c.save();
    slab(c, -90, 386);
    c.clip();
    c.fillStyle = "#2a1c5e";
    c.fillRect(0, 0, 460, H);
    if (ready(art)) cover(c, art, -20, 0, H, H, this.point?.toggle ? 1.04 : 1);
    if (!P.playing || this.point?.toggle) {
      c.fillStyle = "rgb(13 7 34 / .42)";
      c.fillRect(0, 0, 460, H);
      c.fillStyle = PALE;
      c.beginPath();
      if (P.playing) for (const x of [168, 226]) { c.moveTo(x + 12, 204); c.lineTo(x + 46, 204); c.lineTo(x + 19, 336); c.lineTo(x - 15, 336); }
      else { c.moveTo(178, 196); c.lineTo(300, 268); c.lineTo(147, 344); }
      c.fill();
    }
    c.restore();
    c.fillStyle = PINK;
    slab(c, 386, 394);
    c.fill();

    c.textAlign = "left";
    c.shadowColor = "rgb(13 7 34 / .6)";
    c.shadowBlur = 18 * this.scale;
    c.fillStyle = PALE;
    fit(c, s.title, 436 + lean(150), 168, 112, R - 436 + (R > 1000 ? -50 : 20), 54);
    if (s.artist) { c.fillStyle = "#ffc4e2"; fit(c, s.artist, 436 + lean(224), 236, 50, R - 436, 30); }
    c.shadowBlur = 0;

    const n = P.bands.length, step = (R - 436) / n, g = c.createLinearGradient(436, 0, R, 0);
    g.addColorStop(0, LILAC);
    g.addColorStop(1, PINK);
    c.fillStyle = g;
    for (let i = 0; i < n; i++) { slab(c, 436 + i * step, 436 + i * step + step * .56, 404 - 7 - 128 * P.bands[i], 404); c.fill(); }

    const f = P.progress, x = 436 + (R - 436) * f;
    c.fillStyle = "rgb(251 244 255 / .24)";
    slab(c, 436, R, 436, 446);
    c.fill();
    c.fillStyle = PALE;
    slab(c, 436, x, 436, 446);
    c.fill();
    if (P.started) { slab(c, x - 7, x + 7, 426, 456); c.fill(); }
    c.font = `36px ${FONT}`;
    const y = 502, d = P.audio.duration;
    if (d) { c.fillText(clock(P.scrub === undefined ? P.audio.currentTime : P.scrub * d), 436 + lean(y), y); c.textAlign = "right"; c.fillText(clock(d), R + lean(y), y); c.textAlign = "left"; }

    const k = this.dock, mid = 489, hot = this.point;
    icon(c, ICON[P.mode], k.mode + lean(mid), mid, 38, hot?.mode ? PINK : PALE);
    if (k.wide) {
      const v = P.volume, color = hot?.mute ? PINK : PALE, x = k.horn + lean(mid);
      icon(c, ICON.horn, x, mid, 36, color, true);
      icon(c, v ? ICON.near + (v > .5 ? ICON.far : "") : ICON.mute, x, mid, 36, color);
      c.fillStyle = "rgb(251 244 255 / .24)";
      slab(c, k.a, k.b, mid - 5, mid + 5);
      c.fill();
      c.fillStyle = PALE;
      slab(c, k.a, k.a + (k.b - k.a) * v, mid - 5, mid + 5);
      c.fill();
      c.fillStyle = hot?.volume === undefined ? PALE : PINK;
      slab(c, k.a + (k.b - k.a) * v - 6, k.a + (k.b - k.a) * v + 6, mid - 14, mid + 14);
      c.fill();
    }
  }

  /** 歌单里的一个歌名写多大。照最上面、最窄的那行来定，滚的时候才不会忽大忽小；还放不下的，记下从写全到只剩一个字各有多宽 */
  measured(c, title) {
    c.font = `40px ${FONT}`;
    c.font = `${Math.max(26, Math.min(40, 40 * NAME / c.measureText(title).width))}px ${FONT}`;
    const all = [...title], cuts = c.measureText(title).width <= NAME + .5 ? [title] : all.map((_, i) => (i ? all.slice(0, -i).join("").trimEnd() + "…" : title));
    return { font: c.font, cuts: cuts.map(s => [s, c.measureText(s).width]) };
  }

  /** 右边的歌单。返回还在不在滚 */
  songs(c, t, dt) {
    const P = this.player, L = this.list, lean = y => SLANT * (H / 2 - y), idle = L.held ? 0 : t - L.used;
    if (P.i !== this.heard) { this.heard = P.i; this.lost = true; }
    if (idle > .12) this.settle();
    if (this.lost && idle > 3) { // 换了歌，它又不在这一屏里，就滚过去。刚有人翻过歌单就先等等，别让手底下的行自己跑掉
      this.lost = false;
      if (Math.abs(P.i * ROW - L.to - (SHOW - 1) / 2 * ROW) > SHOW / 2 * ROW) { L.to = this.middle(P.i); L.k = 6; }
    }
    const gap = L.to - L.at, moving = Math.abs(gap) > .3;
    L.at = moving ? L.at + gap * (1 - Math.exp(-dt * L.k)) : L.to;
    if (moving && this.under) this.point = this.musicAt(this.under); // 鼠标没动，它底下已经是另一首了

    const { n, top } = this.rows, fade = (color, a = "ff") => { // 上下两头化开
      const g = c.createLinearGradient(0, 0, 0, H);
      for (const [y, o] of [[0, "00"], [PAD, a], [H - PAD, a], [H, "00"]]) g.addColorStop(y / H, color + o);
      return g;
    };
    const pale = fade(PALE), ink = fade(INK), lilac = fade(LILAC), dim = fade("#7862dc", "6b");
    c.textBaseline = "middle";
    for (let i = Math.max(0, Math.floor(-top / ROW)); i < n && top + i * ROW < H; i++) {
      const y0 = top + i * ROW, mid = y0 + ROW / 2, on = i === P.i, { title } = P.songs[i];
      if (on || this.point?.song === i) { c.fillStyle = on ? lilac : dim; slab(c, LIST, W + 80, y0 + 3, y0 + ROW - 3); c.fill(); }
      if (!this.names.has(title)) this.names.set(title, this.measured(c, title));
      const { font, cuts } = this.names.get(title), x = LIST + lean(mid) + 26, room = Math.max(NAME, W - 22 - x) + .5;
      c.font = font;
      c.fillStyle = on ? ink : pale;
      c.fillText((cuts.find(s => s[1] <= room) ?? cuts.at(-1))[0], x, mid + 3);
    }
    c.textBaseline = "alphabetic";
    return moving || this.lost || L.to % ROW !== 0;
  }

  // ---- 空频道：几个等着被填上的空格子
  idle(c, t) {
    c.textAlign = "left";
    c.fillStyle = PALE;
    c.font = `132px ${FONT}`;
    c.fillText("等待接入", 50, 316);
    c.lineWidth = 5;
    c.setLineDash([26, 18]);
    for (let i = 0; i < 3; i++) {
      const x = 690 + i * 218, p = .5 + .5 * Math.sin(t * 1.8 - i * .9);
      c.lineDashOffset = -t * 34 - i * 20;
      slab(c, x + 10, x + 200, 54, H - 54);
      c.strokeStyle = i === 0 ? `rgb(255 159 208 / ${.55 + .45 * p})` : `rgb(150 128 255 / ${.25 + .35 * p})`;
      c.stroke();
      if (i === 0) { c.fillStyle = `rgb(255 159 208 / ${.05 + .08 * p})`; c.fill(); }
    }
    c.setLineDash([]);
  }

  tag(c) { // 换台后左上角亮几秒频道名
    const a = Math.min(1, this.label * 2.2), s = this.channel.title;
    c.globalAlpha = a;
    c.font = `64px ${FONT}`;
    const no = String(this.index).padStart(2, "0"), w = c.measureText(`${no}  ${s}`).width;
    slab(c, -90, w + 34, 34, 122);
    c.fillStyle = INK;
    c.fill();
    c.textAlign = "left";
    c.fillStyle = LILAC;
    c.fillText(no, 34, 101);
    c.fillStyle = PALE;
    c.fillText(s, 34 + c.measureText(`${no}  `).width, 101);
    c.globalAlpha = 1;
  }

  draw(t, dt) {
    const c = this.ctx, m = this.mode;
    c.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    c.textBaseline = "alphabetic";
    c.clearRect(0, 0, W, H);
    let again = false;
    if (m === "home") again = this.home(c, t, dt);
    else if (m === "projects") again = this.projects(c, t, dt);
    else if (m === "guest") again = this.guest.draw(c, t, dt);
    else if (m === "idle") { this.idle(c, t); again = true; }
    else if (m === "music") { this.music(c); again = this.player.songs.length > 1 && this.songs(c, t, dt) || this.player.playing || !ready(this.art(this.player.song)) || this.player.bands.some(v => v > .01); }
    if (this.label > 0 && m === "reel") { this.tag(c); again = true; }
    this.uiTex.needsUpdate = true;
    return again;
  }

  measure(renderer) {
    if (this.reading) return;
    this.shrink.render(renderer, this.tiny);
    this.reading = true;
    renderer.readRenderTargetPixelsAsync(this.tiny, 0, 0, 8, 4, this.pixels).then(d => {
      let r = 0, g = 0, b = 0;
      for (let i = 0; i < 128; i += 4) { r += (d[i] / 255) ** 2.2; g += (d[i + 1] / 255) ** 2.2; b += (d[i + 2] / 255) ** 2.2; }
      this.want.setRGB(r / 32, g / 32, b / 32);
    }).catch(() => {}).finally(() => { this.reading = false; });
  }

  /** 几种天色按比例调在一起 */
  tint() {
    const u = this.compose.u, mix = (i, j) => Object.entries(AIR).reduce((s, [k, c]) => s + this.air[k] * (j === undefined ? c[i] : c[i][j]), 0);
    u.uP.value.forEach((v, i) => v.set(mix(i, 0), mix(i, 1), mix(i, 2)));
    u.uStars.value = mix(10);
  }

  update(renderer, t, dt, neon) {
    this.renderer = renderer;
    this.time = t;
    const u = this.mesh.material.uniforms, q = this.compose.u, minute = tokyo().clock;
    this.label -= dt;
    if (this.mode === "home" && (this.hovered !== this.lastHover || minute !== this.minute)) { this.dirty = true; this.lastHover = this.hovered; this.minute = minute; }
    // 图库磁贴轮播时每隔几秒才需要重画；歌单滚着的时候每帧都画，才跟手
    if (t - this.drawnAt > (this.list.at === this.list.to ? this.rate : 0) && (this.dirty || this.again || this.guest || (this.mode === "home" && t - this.drawnAt > .25))) {
      const step = Math.min(.1, t - this.drawnAt);
      this.dirty = false;
      this.again = this.draw(t, step);
      this.drawnAt = t;
      this.composedAt = -9;
    }
    if (t - this.composedAt > (this.mode === "reel" ? 0 : this.rate)) {
      q.uTime.value = t;
      q.uRoll.value = this.roll;
      q.uMode.value = MODE[this.mode];
      if (this.mode === "home") { this.tint(); this.clouds.u.uTime.value = t; this.clouds.render(renderer, this.sky); }
      this.compose.render(renderer, this.rt);
      this.composedAt = t;
    }
    if (t - this.probedAt > .1) { this.measure(renderer); this.probedAt = t; }
    this.power = this.cut ? 0 : Math.min(1, this.power + dt * 1.15 * (this.on ? 1 : 0)); // cut：没电
    this.glitch = Math.max(0, this.glitch - dt * 2.8);
    this.avg.lerp(this.want, 1 - Math.exp(-dt * 7));
    const p = THREE.MathUtils.smoothstep(this.power, .3, 1);
    this.light.copy(this.avg).multiplyScalar(p * (this.glitch > .05 ? .65 + .7 * Math.random() : 1));
    u.uTime.value = t;
    u.uGlitch.value = this.glitch ** 1.4;
    u.uPower.value = this.power;
    u.uNeon.value = neon;
  }
}
