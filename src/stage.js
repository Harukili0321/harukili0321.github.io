// 总装：把渲染好的光影投影到简模上，叠加实时的部分，管镜头
import * as THREE from "three";
import room from "./room.json";
import { City } from "./city.js";
import { Gallery, YAW } from "./gallery3d.js";
import { FONT, Loader, stream, world } from "./gl.js";
import { Hologram } from "./hologram.js";
import { Look } from "./look.js";
import { Post } from "./post.js";
import { Dial, Guide, Props } from "./props.js";
import { Monitor } from "./screen.js";

// 屋子是从 eye 这一点往六个方向渲染的（像骰子的六个面），每个面配一块切好的简模，
// 把底图按原来的机位投回去：原地转身时严丝合缝，小幅平移时有真实的前后遮挡
const ROOM = /* glsl */ `
uniform sampler2D tBase, tTint, tTv, tLamp, tGal;   // uSplit 为 1 时底图拆成两张：tBase 只有亮度，tTint 是颜色
uniform vec3 uEye, uF, uR, uU, uTv, uGal, uPc, uA, uB, uC; uniform vec4 uRect;
uniform float uTime, uNeon, uHolo, uFlash, uSky, uShow, uDim, uBeat, uFine, uSplit;
// 机箱和键盘的灯光：颜色沿着机箱流动，离得越远越均匀，墙上不会出现彩虹条纹
vec3 rgbAt(vec3 p) {
  vec3 d = p - uPc;
  float r = length(d), s = .5 + .5 * sin(uTime * .55 + dot(d, vec3(3.4, 6.2, 1.8)) / (1. + r * 1.6));
  return s < .5 ? mix(uA, uB, s * 2.) : mix(uB, uC, s * 2. - 1.);
}
void main() {
  vec3 d = vW - uEye;
  vec2 uv = (vec2(dot(d, uR), dot(d, uU)) / dot(d, uF) - uRect.xz) / (uRect.yw - uRect.xz);
  uv.y = 1. - uv.y;
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  vec3 e = uFine > .5 ? fine(tBase, uv, dx, dy) : texture(tBase, uv).rgb;
  if (uSplit > .5) e = join(e.r, texture(tTint, uv).rg);
  vec3 c = hdr(e), k = hdr(uFine > .5 ? fine(tLamp, uv, dx, dy) : texture(tLamp, uv).rgb);
  c *= 1. + uFlash * uSky * vec3(.9, 1.5, 2.1);
  c += hdr(texture(tTv, uv).rgb) * uTv;
  k.r *= .75 / (1. + k.r * .13);   // 灯管本身很亮，压一压，牌子的底板才不会一片通红
  c += vec3(1., .012, .008) * k.r * uNeon + vec3(.10, .78, 1.) * k.g * uHolo + rgbAt(vW) * k.b * uBeat;   // 放歌时机箱灯跟着鼓点
  c = c * uDim + hdr(texture(tGal, uv).rrr) * uGal;   // 打开图库时屋里的灯压暗，只剩投影的光
  o = vec4(c * uShow, 1.);
}`;

// 机箱灯的几套配色，点机箱会换
const SCHEMES = [
  [[.03, .26, .92], [.26, .10, 1.0], [.92, .15, .60]],
  [[.04, .72, .62], [.05, .34, .92], [.20, .16, 1.0]],
  [[.98, .22, .05], [.95, .09, .26], [.50, .12, .88]],
  [[.60, .58, .66], [.44, .44, .74], [.68, .52, .62]],
];

const { lerp, clamp, smoothstep } = THREE.MathUtils, ease = t => t * t * (3 - 2 * t);
const SIDES = ["front", "right", "back", "left", "up", "down"];
const rest = ms => new Promise(r => setTimeout(r, ms));
const file = path => `/room/${path}${__ROOM__}`; // 房间文件的网址都从这儿出（开场那几张在 index.html 里就开始下了）

/** 还原 pack.py 里 squeeze 存的数：高低字节分开放，每个数是和前面第 step 个的差 */
function unpack(buf, at, n, step) {
  const b = new Uint8Array(buf, at, n * 2), out = new Uint16Array(n);
  for (let i = 0; i < n; i++) { const z = b[i] | b[i + n] << 8; out[i] = (i < step ? 0 : out[i - step]) + ((z >>> 1) ^ -(z & 1)); }
  return out;
}

export class Stage {
  constructor(canvas, channels, { calm, lite, player }) {
    this.calm = calm;
    this.player = player;
    this.lite = lite;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance", stencil: false, depth: false });
    this.renderer.setClearColor(0x05070b, 1);
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV; // 查错要等显卡把手头的活干完，正式版里不查，画面不停顿
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera();
    this.camera.rotation.order = "YXZ";
    this.look = new Look(calm);
    this.monitor = new Monitor(channels, lite, player);
    this.guide = new Guide(channels);
    this.dial = new Dial(channels);
    this.gallery = new Gallery(calm);
    this.holo = new Hologram(player);
    this.props = new Props();
    this.post = new Post(lite);
    this.ray = new THREE.Raycaster();
    this.time = 0;
    this.sx = this.sy = 0;
    this.focus = this.wantFocus = 0;
    this.dive = 0;
    this.neon = 1; this.neonOn = true;
    this.scheme = 0;
    this.zoom = this.wantZoom = 1;           // 滚轮、双指缩放：像凑近看照片，透视不变
    this.pin = [0, 0];                       // 缩放时屏幕上哪一点不动
    this.panX = this.panY = 0;
    this.base = { h: 1, cy: 0 };
    this.scaleDown = 1;
    this.slow = 0;
    this.zone = "front";
    this.shared = {
      uEye: { value: new THREE.Vector3(...room.eye) }, uTv: { value: new THREE.Color(0, 0, 0) }, uNeon: { value: 1 }, uHolo: { value: 0 }, uFlash: { value: 0 }, uTime: { value: 0 }, uGal: { value: new THREE.Color(0, 0, 0) }, uDim: { value: 1 }, uBeat: { value: 1 }, uFine: { value: lite ? 0 : 1 },
      uPc: { value: new THREE.Vector3(room.pc.m[12], room.pc.m[13], room.pc.m[14]) },
      ...Object.fromEntries(["uA", "uB", "uC"].map((k, i) => [k, { value: new THREE.Vector3(...SCHEMES[0][i]) }])),
    };
    const box = (name, w, h, d, m) => { // 看不见的点击范围
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false }));
      new THREE.Matrix4().fromArray(m).decompose(b.position, b.quaternion, b.scale);
      b.name = name;
      this.scene.add(b);
      return b;
    };
    this.targets = [
      this.monitor.mesh, this.dial.hit, this.guide.mesh, ...this.gallery.targets,
      box("pc", room.pc.w, room.pc.h, room.pc.d, room.pc.m), box("neon", .34, 1.10, .06, new THREE.Matrix4().makeTranslation(...room.neon).toArray()),
      ...(player.songs.length ? [box("speaker", room.speaker.r * 2.2, room.speaker.h * 1.1, room.speaker.r * 2.2, room.speaker.m)] : []),
    ];
  }

  async load(tell) {
    this.loader = new Loader(file, tell);
    const bin = this.loader.bytes("room.bin", 400000).then(b => b.arrayBuffer());
    const city = this.loader.texture("city", { guess: 90000 }), depth = this.loader.texture("city-depth", { guess: 41000 });
    const first = Promise.all([this.fetchFace("front"), this.fetchFace("fg")]);
    const fonts = Promise.race([document.fonts.load(`48px ${FONT}`, "Harukili频道主页风起云涌0123456789:月日星期" + this.monitor.channels.map(c => c.title).join("")), rest(4000)]).catch(() => {});
    const buf = await bin;
    this.meshes = {};
    for (const key of [...SIDES, "fg"]) {
      const m = room.geo[key], f = room.faces[key], g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(unpack(buf, m.at, m.verts * 3, 3), 3, true));
      g.setIndex(new THREE.BufferAttribute(unpack(buf, m.at + m.verts * 6, m.tris * 3, 1), 1));
      const mat = world(ROOM, {
        ...this.shared, uSplit: { value: 0 }, tTint: { value: null }, tBase: { value: null }, tTv: { value: null }, tLamp: { value: null }, tGal: { value: null }, uShow: { value: 0 }, uSky: { value: key === "front" || key === "fg" ? 1 : .3 },
        uF: { value: new THREE.Vector3(...f.f) }, uR: { value: new THREE.Vector3(...f.r) }, uU: { value: new THREE.Vector3(...f.u) }, uRect: { value: new THREE.Vector4(...f.rect) },
      }, { side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(g, mat);
      mesh.position.set(...m.lo);
      mesh.scale.set(...m.hi.map((h, i) => h - m.lo[i]));
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.meshes[key] = mesh;
      this.scene.add(mesh);
    }
    this.city = new City(await city, await depth, this.monitor.tex, this.lite);
    this.scene.add(this.city.glass, this.monitor.mesh, this.guide.mesh, this.dial.mesh, this.dial.hit, this.gallery.group, this.holo.group, this.props.group);
    const shaders = this.compile(this.scene);
    const [front, fg] = await first;
    await Promise.all([fonts, shaders]);
    this.monitor.redress();
    this.showFace("front", front, 1);
    this.showFace("fg", fg, 1);
    this.guide.draw();
    this.props.tick();
    this.resize();
    addEventListener("resize", () => this.resize());
    document.fonts.addEventListener("loadingdone", () => { this.guide.draw(); this.props.tick(); this.monitor.redress(); }); // 新频道用到的字可能晚一步才到
  }

  /** 着色器先在后台编好。有些东西进屋以后才露面，到那时再编会卡一下 */
  compile(what) {
    this.renderer.setRenderTarget(this.post.main);
    return Promise.race([this.renderer.compileAsync(what, this.camera, this.scene), rest(2500)]);
  }

  fetchFace(key) {
    const folders = this.lite ? ["lo/"] : ["hi/", "lo/"];
    return Promise.all(["base", "tv", "lamp", "gal"].map(k => this.loader.texture(`${key}-${k}`, { folders, red: k === "gal" })));
  }

  showFace(key, tex, show = 0) {
    const m = this.meshes[key], u = m.material.uniforms;
    [u.tBase.value, u.tTv.value, u.tLamp.value, u.tGal.value] = tex;
    u.uShow.value = show;
    m.userData.ready = true;
  }

  /** 开场后再取其余几个方向，先取离视线最近的；一张张传给显卡，不卡画面 */
  async loadRest() {
    this.loader.tell = null;
    const left = SIDES.filter(k => !this.meshes[k].userData.ready);
    while (left.length) {
      const key = this.nearest(left);
      try {
        const tex = await this.fetchFace(key);
        for (const [i, t] of tex.entries()) tex[i] = await stream(this.renderer, t.image, t.format, false, () => new Promise(requestAnimationFrame));
        this.showFace(key, tex);
      } catch (e) { console.warn(e); }
    }
    this.monitor.buildReel();
    await this.holo.prepare(this.monitor.channels.map(c => c.holo), g => this.compile(g));
    await this.refine().catch(e => console.warn(e));
    this.loader.worker?.stop();
  }

  /** 从 list 里取走离视线最近的一面 */
  nearest(list) {
    const h = this.look.heading, dir = { front: [0, -1], fg: [0, -1.01], right: [1, 0], left: [-1, 0], back: [0, 1], up: [0, 0], down: [0, 0] };
    list.sort((a, b) => dir[b][0] * Math.sin(h) - dir[b][1] * Math.cos(h) - dir[a][0] * Math.sin(h) + dir[a][1] * Math.cos(h));
    return list.shift();
  }

  /** 把底图逐面换成渲染原尺寸的一套，凑近看才清楚。内容和先前那套完全重合，换的时候只会变清楚 */
  async refine() {
    const { renderer, loader } = this, net = navigator.connection, gl = renderer.getContext(), info = gl.getExtension("WEBGL_debug_renderer_info");
    // 每帧最多做一步；正要打开网页、上面盖着网页、或者歌还没缓冲够的时候先等着
    const pace = async () => { do await new Promise(requestAnimationFrame); while (this.diving || this.asleep || this.player.playing && this.player.audio.readyState < 4); };
    await pace();
    if (!this.quick) this.measure(); // 刚打开时显卡可能还没提速，再量一次
    if (!this.quick || this.scaleDown < 1 || (await window.early).ext !== "avif" || renderer.capabilities.maxTextureSize < 8192 || net?.saveData || net?.effectiveType?.includes("2g")) return; // 浏览器说的 3g 多半只是延迟高（走代理就会），不算慢
    let spare = /NVIDIA|Radeon (RX|Pro)|Arc|Apple M/i.test(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) ? 400 : 110; // 比现在最多再多占多少显存（MB）：核显和认不出的少换几面
    const slot = { light: "tBase", tint: "tTint", lamp: "tLamp" }, how = { light: { format: THREE.RedFormat, mip: true }, tint: { format: THREE.RGFormat } };
    const get = (key, k, opt = how[k]) => loader.big(renderer, `${key}-${k}`, pace, opt);
    for (const left = [...SIDES, "fg"]; left.length;) {
      const key = this.nearest(left), { mb, layers } = room.max[key], u = this.meshes[key].material.uniforms, fresh = [];
      if (mb > spare) continue;
      spare -= mb;
      try {
        for (const k of ["light", "tint", ...layers]) fresh.push([u[slot[k]], await get(key, k)]);
        const old = fresh.map(([x, t]) => { const was = x.value; x.value = t; return was; });
        u.uSplit.value = 1; // 这一面的几张一起换，中间不会有半新半旧的一帧
        old.forEach(t => t?.dispose());
      } catch (e) { fresh.forEach(([, t]) => t.dispose()); console.warn(e); } // 没下全就还用先前那套
    }
    if (spare > 40) this.city.sharpen(await get("city", "light", { format: THREE.RedFormat }), await get("city", "tint"));
  }

  resize() {
    const w = innerWidth, h = innerHeight, cap = this.lite ? 1.6 : 2;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, cap) * this.scaleDown);
    this.renderer.setSize(w, h, false);
    const s = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.post.size(s.x, s.y);
    this.px = s.y;
  }

  /** 镜头位置和画幅（正切坐标）：面朝桌子时随频道推近、随鼠标平移；转开以后回到 eye，因为底图就是从那儿看的 */
  frame() {
    const a = innerWidth / innerHeight, wide = a >= 1, f = ease(this.focus), d = ease(this.dive), L = this.look, eye = room.eye, s = room.screen;
    const yaw = L.heading, pitch = L.tilt, away = this.away = Math.max(smoothstep(Math.abs(yaw), .28, .85), smoothstep(Math.abs(pitch), .24, .62));
    let h, cx = 0, cy, x = 0, y = eye[1], z = eye[2];
    const half = s.R * Math.sin(s.w / 2 / s.R), lip = s.c[2] + s.R * (1 - Math.cos(s.w / 2 / s.R)); // 弧面两边离镜头更近
    if (wide) { // 选了频道就推近，让显示器占到画面宽的六成多；文字和按钮在屏幕下沿以下
      h = Math.min(.97, 2.1 / a);
      z = lerp(z, clamp(lip + 2 * half / Math.min(1.11, h * a * .93), 1.02, z), f);
      y = lerp(y, 1.275, f);
      cy = lerp(-.100, -.062, f);
    } else { // 竖屏：整块显示器正好占满屏宽，下面留给文字
      h = Math.min(2.0, 2 * half / (z - lip) / .95 / a);
      cy = -.075 - h * 84 / innerHeight;
    }
    const t = this.time, sway = this.calm ? 0 : 1, still = (1 - away) / this.zoom;
    const lx = (this.sx * .046 + Math.sin(t * .23) * .0045 * sway) * still, ly = (this.sy * .020 + Math.sin(t * .31 + 1) * .0028 * sway) * still;
    const far = z - s.c[2] + 1e-3;
    x = lerp(x, 0, away) + lx; y = lerp(y, eye[1], away) + ly; z = lerp(z, eye[2], away);
    cx = (cx - lx / far * .86) * still;
    cy = lerp(cy, wide ? -.03 : -.10, away) - ly / far * .86;
    h *= lerp(1, wide ? 1.10 : .92, away);
    this.base.h = h;
    this.base.cy = cy;
    const Z = lerp(this.zoom, 1, d), slack = Math.max(0, 1 - 1 / Z) / 2; // 放大后最多挪到原画面的边
    this.panX = clamp(this.panX, -h * a * slack, h * a * slack);
    this.panY = clamp(this.panY, -h * slack, h * slack);
    cx += this.panX;
    cy += this.panY;
    h /= Z;
    let ry = yaw, rx = pitch;
    if (d > 0) {
      const g = this.goal;
      x = lerp(x, g.p[0], d); y = lerp(y, g.p[1], d); z = lerp(z, g.p[2], d);
      cx *= 1 - d; cy *= 1 - d;
      ry = lerp(yaw, yaw + Math.atan2(Math.sin(g.yaw - yaw), Math.cos(g.yaw - yaw)), Math.min(1, d * 1.6));
      rx = lerp(pitch, g.pitch, Math.min(1, d * 1.6));
    }
    this.camera.position.set(x, y, z);
    this.camera.rotation.set(rx, -ry, 0);
    this.camera.updateMatrixWorld();
    const n = .03, end = 14, hh = h / 2, hw = hh * a;
    this.camera.projectionMatrix.makePerspective((cx - hw) * n, (cx + hw) * n, (cy + hh) * n, (cy - hh) * n, n, end);
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    this.h = h;
    this.angle = h / innerHeight; // 画面中央一个像素对应多少弧度
    // 只画视野里碰得到的面：在（放大一圈的）画面上撒点，看落在哪几个面里
    const m = this.camera.matrixWorld.elements, seen = new Set();
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      const u = cx + hw * i / 3 * 1.3, v = cy + hh * j / 3 * 1.3;
      const X = m[0] * u + m[4] * v - m[8], Y = m[1] * u + m[5] * v - m[9], Z = m[2] * u + m[6] * v - m[10], ax = Math.abs(X), ay = Math.abs(Y), az = Math.abs(Z);
      seen.add(ax > ay && ax > az ? (X > 0 ? "right" : "left") : ay > az ? (Y > 0 ? "up" : "down") : Z < 0 ? "front" : "back");
    }
    for (const k of SIDES) this.meshes[k].visible = !!this.meshes[k].userData.ready && seen.has(k);
    this.meshes.fg.visible = seen.has("front");
    this.city.glass.visible = seen.has("front");

    const deg = Math.abs(yaw) * 57.3, wall = yaw > 0 && deg > 52 && deg < 128 && Math.abs(pitch) < .6;
    const zone = wall ? "wall" : Math.abs(yaw) > (this.zone === "front" ? .66 : .56) || Math.abs(pitch) > .60 ? "away" : "front";
    if (zone !== this.zone) { this.zone = zone; this.onzone?.(zone); }
  }

  /** 缩放 f 倍，屏幕上 (px, py) 指着的地方不动 */
  zoomBy(f, px, py, now) {
    this.pin = [px / innerWidth * 2 - 1, 1 - py / innerHeight * 2];
    this.wantZoom = clamp(this.wantZoom * f, innerWidth > innerHeight ? .8 : .9, this.gallery.on ? 4 : 3);
    if (now) this.zoomTo(this.wantZoom);
  }
  zoomTo(z) {
    const k = this.base.h / 2 * (1 / this.zoom - 1 / z);
    this.panX += this.pin[0] * k * innerWidth / innerHeight;
    this.panY += this.pin[1] * k;
    this.zoom = z;
  }
  unzoom() { this.wantZoom = 1; }
  get zoomed() { return this.wantZoom > 1.02; }
  /** 放大以后拖着看别处 */
  panBy(dx, dy) { this.panX -= dx * this.angle; this.panY += dy * this.angle; }

  pick(px, py) {
    this.ray.setFromCamera(new THREE.Vector2(px / innerWidth * 2 - 1, 1 - py / innerHeight * 2), this.camera);
    const h = this.ray.intersectObjects(this.gallery.on ? this.gallery.targets : this.targets, false).find(x => x.object.name !== "card" || x.object.visible);
    if (!h) return null;
    const name = h.object.name;
    if (name === "guide") return { name, row: this.guide.rowAt(h.uv) };
    if (name === "screen") return { name, uv: h.uv, channel: this.monitor.at(h.uv) };
    if (name === "card") return { name, i: h.object.userData.i };
    return { name };
  }

  /** 鼠标停在哪儿就提亮哪儿；返回这里能不能点 */
  hover(hit) {
    const row = hit?.name === "guide" ? hit.row : -1;
    if (row !== this.guide.hover) { this.guide.hover = row; this.guide.draw(); }
    this.monitor.hover(hit?.name === "screen" ? hit.uv : null);
    this.dial.hot = hit?.name === "dial";
    this.gallery.hover = hit?.name === "card" ? hit.i : -1;
    if (!hit) return false;
    return hit.name === "guide" ? row >= 0 : hit.name === "screen" ? hit.channel >= 0 : hit.name === "card" ? !this.gallery.on || hit.i !== this.gallery.picked : true;
  }

  tune(i, quick, step = 0) {
    this.monitor.tune(i, quick);
    this.guide.index = i;
    this.guide.draw();
    this.dial.show(i, step);
    this.holo.show(this.monitor.channels[i].holo);
    this.wantFocus = i === 0 ? 0 : 1;
    this.unzoom();
    if (!quick) this.look.face(0);
  }

  frameTick(dt) {
    const t = (this.time += dt), { monitor, renderer, look } = this, on = this.started ? 1 : 0;
    look.weight = lerp(1, .62, this.focus) * (this.dive ? 0 : 1) * (this.gallery.on ? .22 : 1) / this.zoom;
    look.update(dt);
    const k = 1 - Math.exp(-dt * 4.5);
    this.sx += (look.mx - this.sx) * k;
    this.sy += (look.my - this.sy) * k;
    this.focus += (this.wantFocus - this.focus) * (1 - Math.exp(-dt * 3.2));
    this.dive = this.diving ? Math.min(1, this.dive + dt * Math.min(1.05, this.reach < 1 ? (this.reach - this.dive) * 5 : 2)) : Math.max(0, this.dive - dt / .7);
    if (Math.abs(this.wantZoom / this.zoom - 1) > 1e-4) this.zoomTo(this.zoom * (this.wantZoom / this.zoom) ** (1 - Math.exp(-dt * 13)));

    // 霓虹灯管偶尔接触不良；点它可以关掉
    const n = Math.sin(t * 1.7) * Math.sin(t * .43 + 2) * Math.sin(t * .29);
    const want = !this.neonOn ? 0 : this.calm ? 1 : n > .80 ? (Math.random() < .5 ? .25 : 1) : .97 + .03 * Math.sin(t * 50);
    this.neon += (want - this.neon) * Math.min(1, dt * (this.neonOn ? 40 : 14));

    this.player.update(t, dt);
    this.frame();
    const cam = this.camera.position, px = this.px / this.h, s = this.shared;
    ["uA", "uB", "uC"].forEach((key, i) => s[key].value.lerp(new THREE.Vector3(...SCHEMES[this.scheme][i]), 1 - Math.exp(-dt * 4)));
    const w = .5 + .5 * Math.sin(t * .55), rgb = w < .5 ? s.uA.value.clone().lerp(s.uB.value, w * 2) : s.uB.value.clone().lerp(s.uC.value, w * 2 - 1);
    monitor.on = this.started;
    monitor.update(renderer, t, dt, this.neon);
    this.holo.update(t, on ? dt : 0, cam);
    this.guide.update(t, dt, on);
    this.dial.update(dt, on, this.twist || 0);
    this.gallery.update(t, dt, on, { ...this.base, a: innerWidth / innerHeight, px: this.px });
    this.props.update(t, dt, on, monitor, this.neon, new THREE.Color(rgb.x, rgb.y, rgb.z), px);
    this.city.update(renderer, t, dt, cam, monitor.light, this.neon, this.calm, monitor.mode === "home" ? 0 : .5);

    s.uTime.value = t;
    s.uTv.value.copy(monitor.light).multiplyScalar(1.5 + this.dive * 2);
    s.uNeon.value = this.neon;
    s.uBeat.value += ((this.player.playing ? .68 + 1.15 * this.player.beat : 1) - s.uBeat.value) * (1 - Math.exp(-dt * 26));
    s.uHolo.value = on ? this.holo.level * 1.5 : 0;
    s.uFlash.value = this.city.flash ** 2;
    s.uDim.value = this.city.glass.material.uniforms.uDim.value = lerp(1, .27, ease(this.gallery.e));
    s.uGal.value.copy(this.gallery.light).multiplyScalar(1.5);
    for (const key of SIDES) { const u = this.meshes[key].material.uniforms.uShow; if (this.meshes[key].userData.ready && u.value < 1) u.value = Math.min(1, u.value + dt * 1.6); }
    this.post.final.u.uWhite.value = Math.max(0, (this.dive - .62) / .38) ** 2;

    renderer.setRenderTarget(this.post.main);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    this.post.render(renderer, t);
  }

  run() {
    let last = performance.now(), sum = 0, count = 0;
    const loop = now => {
      this.raf = requestAnimationFrame(loop);
      if (now - last < 12) return; // 高刷屏上限制在 60 到 80 帧，省电
      const dt = Math.min(.05, (now - last) / 1000);
      if (now - last < 250) { sum += now - last; count++; } // 窗口被挡住时系统会降帧，不算数
      last = now;
      this.frameTick(dt);
      if (count === 50) { // 跑不动就降分辨率
        const ms = sum / count;
        sum = count = 0;
        this.slow = ms > 27 ? this.slow + 1 : 0;
        if (this.slow >= 2 && this.scaleDown > .55) { this.scaleDown *= .8; this.slow = 0; this.resize(); }
      }
    };
    this.raf = requestAnimationFrame(loop);
    document.addEventListener("visibilitychange", this.wake = () => {
      cancelAnimationFrame(this.raf);
      if (!document.hidden && !this.asleep) { last = performance.now(); sum = count = 0; this.raf = requestAnimationFrame(loop); }
    });
  }
  /** 上面盖着网页的时候不画，省电 */
  sleep(on) { this.asleep = on; this.wake(); this.monitor.rest(on); }

  /** 实测画一帧要多久（毫秒）；够快就开双三次取样和轻微锐化，之后还会换细底图 */
  measure() {
    const gl = this.renderer.getContext(), px = new Uint8Array(4);
    const draw = () => { this.frameTick(.016); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    draw(); draw();
    const t = performance.now();
    draw(); draw(); draw();
    const ms = (performance.now() - t) / 3;
    this.quick = !this.lite && ms < 14;
    this.shared.uFine.value = this.quick ? 1 : 0;
    this.post.final.u.uSharp.value = this.quick ? .12 : 0;
    return ms;
  }

  /** 开场前量一次。没有显卡加速时会非常慢，那就不该硬跑 */
  probe() {
    const ms = this.measure();
    if (ms > 26) { this.scaleDown = .7; this.resize(); }
    return ms;
  }

  /** 镜头扎进显示器。网页还没来就先贴近屏幕等着，来了再扎到底 */
  async enter(ready) {
    this.goal = { p: [room.screen.c[0], room.screen.c[1], room.screen.c[2] + .13], yaw: 0, pitch: 0 };
    this.diving = true;
    this.reach = .62;
    await ready;
    this.reach = 1;
    for (const t = performance.now(); this.diving && this.dive < 1 && performance.now() - t < 650;) await rest(30); // 画面卡的时候也不多等
  }
  leave() { this.diving = false; }

  /** 打开投影图库：转向右墙，画面飞出来；收起时转回打开前的方向 */
  showGallery(i) {
    this.before = this.look.aim ?? { yaw: this.look.yaw, pitch: this.look.pitch };
    this.look.face(YAW);
    this.unzoom();
    this.gallery.open(i);
  }
  hideGallery() {
    this.gallery.close();
    this.unzoom();
    this.look.face(this.before.yaw, this.before.pitch);
  }
  /** 墙上离视线最近的那张 */
  facing() { return this.gallery.nearest(this.camera.getWorldDirection(new THREE.Vector3())); }

  recolor() { this.scheme = (this.scheme + 1) % SCHEMES.length; }
}
