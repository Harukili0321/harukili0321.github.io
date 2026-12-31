// 猫娘的脸。每张立绘有一整套零件：眼珠、眼皮、嘴、眉毛、腮红、眼泪、胡须（tools/neko.py 打包，位置在 neko-art.json）。
// 按现在的表情挑几样拼成一小张脸，neko.js 把它盖在立绘上。零件只平移、转一点角度，从不拉伸
import * as THREE from "three";
import { MIX } from "./gl.js";

/** 每种表情由什么拼成。不写的照 calm。标准是两种：平时圆眼睛加小 w 嘴（calm），打招呼、开心圆眼睛加张嘴露虎牙（smile）
    eye 眼珠：norm 平时，wide 瞳孔又圆又大，tear 泪汪汪，tiny 吓得缩小，dizzy 转圈圈，love 爱心
    lid 眼皮：open 睁着，shut 闭着，happy 笑弯了，wink 只眨看的人左边那只，one 只闭左边那只，oner 只闭右边那只
    lip 嘴：omega 小 w 嘴，hm 抿成一小条，tsk 歪着抿，fang 小 w 嘴露一点牙尖，nya 从小 w 底下张开，big 张嘴露虎牙，还有 smile wavy tremble flat smirk tongue grin half slit o oh wow yawn（不用往下撇的 pout）
    up 眉毛抬多高，sad 眉毛里头那端抬起几度（负的是压下去）；red 脸红多少；tear 有眼泪；whisk 有胡须
    look 眼睛往哪儿看，写了就不跟鼠标，1 是平时看得到的最边上，瞟得远的写到 2；head 头跟着偏几成（不写就是 1）；ear 耳朵往后压多少（负的是竖起来）；wag、beat 尾巴甩多开、多快
    talk 说话时嘴在哪几样之间动 */
export const FACES = {
  calm: { eye: "norm", lid: "open", lip: "omega", up: 0, sad: 0, red: 0, ear: 0, wag: 1, beat: 1, talk: ["slit", "half", "oh", "half"] },
  smile: { lip: "big", up: -2, wag: 1.3, talk: ["half", "big", "oh", "big"] },
  smug: { lip: "fang", up: -3, sad: -4, ear: -.2, wag: 1.5, beat: .9, talk: ["half", "fang", "slit", "half"] },
  cool: { lip: "flat", up: 0, sad: -1, look: [1.5, .1], wag: .8, beat: .8, talk: ["slit", "flat", "o", "slit"] },
  happy: { lid: "happy", lip: "half", up: -2, wag: 1.5, beat: 1.15, talk: ["half", "omega", "oh", "half"] },
  laugh: { lid: "happy", lip: "big", up: -3, wag: 1.7, beat: 1.4, talk: ["big", "half", "grin", "half"] },
  nya: { lid: "happy", lip: "half", up: -2, whisk: 1, ear: -.3, wag: 1.8, beat: 1.3, talk: ["half", "omega", "oh", "half"] },
  meow: { eye: "wide", lip: "big", up: -3, whisk: 1, ear: -.4, wag: 1.6, beat: 1.3, talk: ["half", "big", "oh", "big"] },
  wonder: { eye: "wide", lip: "omega", up: -5, sad: 3, ear: -.5, beat: .8 },
  huh: { eye: "wide", lip: "oh", up: -6, sad: 4, ear: -.5, wag: .7, beat: .7 },
  think: { lip: "flat", up: -3, sad: -3, look: [1, 1.4], beat: .7 },
  star: { eye: "wide", lip: "big", up: -4, sad: 1, ear: -.5, wag: 2, beat: 1.8, talk: ["half", "big", "oh", "big"] },
  love: { eye: "love", lip: "big", up: -4, sad: 3, red: .55, ear: -.3, wag: 2, beat: 1.7, talk: ["half", "big", "oh", "big"] },
  wow: { eye: "tiny", lip: "wow", up: -8, ear: .9, wag: .15, beat: .4, talk: ["wow", "oh", "half", "oh"] },
  shy: { lip: "wavy", up: -1, sad: 13, red: 1, look: [1.4, -.8], ear: .55, wag: .8, beat: 1.4, talk: ["o", "wavy", "slit", "o"] },
  hugshy: { lip: "wavy", up: -1, sad: 11, red: .9, look: [1.2, -.5], head: "free", fixed: true, peek: true, talk: ["o", "wavy", "slit", "o"] },
  blush: { lid: "shut", lip: "omega", up: -2, sad: 10, red: .9, ear: .4, wag: 1.2, talk: ["o", "omega", "slit", "o"] },
  proud: { lid: "shut", lip: "fang", up: -4, sad: 2, ear: -.3, wag: 1.6, beat: 1.1, talk: ["half", "fang", "slit", "half"] },
  pout: { lip: "tsk", up: 2, sad: -8, red: .4, look: [-2.1, .2], head: .6, fixed: true, ear: .35, wag: 1.3, beat: 2.1, talk: ["o", "tsk", "slit", "o"] },
  hmph: { lip: "tsk", up: 2, sad: -8, red: .4, look: [-2.1, .2], head: 1.1, fixed: true, ear: .5, wag: 1.5, beat: 2.4, talk: ["o", "tsk", "slit", "o"] },
  teary: { eye: "tear", lip: "tremble", up: -2, sad: 15, red: .3, tear: 1, ear: .85, wag: .35, beat: .6, talk: ["o", "tremble", "slit", "o"] },
  wink: { lid: "wink", lip: "fang", up: -3, wag: 1.5, beat: 1.2, talk: ["half", "fang", "oh", "half"] },
  yawn: { lid: "shut", lip: "yawn", up: -4, sad: 6, ear: .45, wag: .5, beat: .5 },
  sing: { lid: "shut", lip: "oh", up: -3, sad: 2, wag: 1.2, beat: .9 },
  dizzy: { eye: "dizzy", lip: "wavy", sad: 10, ear: .6, wag: .6, beat: .5, talk: ["wavy", "o", "wavy", "oh"] },
  peep: { lip: "o", up: -4, ear: -.4 },
  drowsy: { lid: "shut", lip: "omega", up: 1, sad: 5, ear: .3, wag: .5, beat: .5, talk: ["o", "slit", "o", "flat"] },
  sleep: { lid: "shut", lip: "omega", ear: .35, wag: .45, beat: .45, talk: ["o", "omega", "o", "slit"] },
  dream: { lid: "shut", lip: "omega", up: -1, ear: .3, wag: .6, beat: .5, talk: ["o", "omega", "o", "slit"] },
  oneeye: { lid: "one", lip: "flat", up: -1, ear: .2, wag: .6, beat: .6, talk: ["o", "slit", "o", "flat"] },
  // 被碰到的时候：戳左脸、戳右脸（闭上那边的眼睛），看头顶的呆毛
  pokel: { lid: "one", lip: "wavy", up: -1, sad: 6, red: .55, ear: .25, wag: 1.2, beat: 1.3, talk: ["o", "wavy", "slit", "o"] },
  poker: { lid: "oner", lip: "wavy", up: -1, sad: 6, red: .55, ear: .25, wag: 1.2, beat: 1.3, talk: ["o", "wavy", "slit", "o"] },
  lookup: { eye: "wide", lip: "o", up: -6, sad: 2, look: [.2, 1.6], head: .4, ear: -.4 },
  // 逗猫：盯住了（尾巴尖一抽一抽，耳朵朝前），扑上去那一下
  stalk: { lip: "omega", up: -2, ear: -.7, wag: .55, beat: 3.4 },
  pounce: { eye: "wide", lip: "big", up: -5, ear: -.5, wag: 1.8, beat: 2.2, talk: ["half", "big", "oh", "big"] },
  // 看书看得入神：眼睛一直在书上（neko-spots.js 的 eyes）
  amused: { lip: "fang", up: -3, wag: 1.4 },
  gasp: { lip: "oh", up: -8, ear: -.5, wag: .3, beat: .5 },
  moved: { lip: "tremble", up: -2, sad: 14, red: .3, ear: .5, wag: .5, beat: .6 },
  racy: { lip: "wavy", sad: 9, red: 1, ear: .5, wag: 1.2, beat: 1.8 },
};
for (const k in FACES) FACES[k] = { ...FACES.calm, ...FACES[k] };

const MAX = 28, PACE = .098;                       // 说话时嘴多久换一个样子
// 颜文字（括号内不含汉字且至少带一个非普通字母数字的符号，带常见前后缀）与纯装饰符：不念出来，也不计入说话时长
const KAOMOJI = /(?:[Σヾヽﾉ✧✦☆♪♥♡ฅ°*+=~～]|\bo)*[(（](?=[^)）]*[^A-Za-z0-9.,!?:;'"\s-])[^()（）\u4e00-\u9fff]{1,18}[)）](?:zzZ|ZZZ|zzz|[ノﾉゞっつゎ☆★♪♫♥♡✧✦~～°*+]|\bo(?![A-Za-z]))*/g;
const SILENT = /[～♪☆♥]/g;
const PAUSE = /[，。！？、…~\s～♪☆♥]/;
const spoken = text => text.replace(KAOMOJI, "\0").replace(SILENT, "\0").replace(/^[\0\s]+|[\0\s]+$/g, "");
/** 说一句话嘴要动多久 */
export const mouthful = text => {
  const n = [...spoken(text).replace(/\0/g, "")].length;
  return n ? .15 + n * .075 : 0;
};

export class Face {
  constructor(calm) {
    this.calm = calm;
    this.rest = "calm"; this.alias = null; this.fang = false;         // 没事的时候什么表情；calm 在当前姿势映射成什么（仅 hugtail）；meow/love 是否改用 fang（仅 hugtail）
    this.name = "calm"; this.want = null;          // 现在的，和等眨眼闭上那一下再换的
    this.left = 0;                                 // 这个表情还留多久
    this.blinkAt = 2; this.shut = -9; this.t = 0;  // 下次什么时候眨；上次什么时候闭上的
    this.dark = 0;                                 // 瞳孔放大几成：屋里暗、盯上猎物的时候
    this.up = this.sad = this.red = this.tear = this.whisk = this.ear = 0; this.wag = this.beat = 1;
    this.said = 0; this.speech = 0; this.shape = 0;     // 说到哪儿了；还要说多久
    const g = this.geo = new THREE.BufferGeometry(), arr = (n, k) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(MAX * 4 * n), n).setUsage(THREE.DynamicDrawUsage));
    arr(2, "position"); arr(4, "uv"); arr(1, "a");
    g.setIndex([...Array(MAX)].flatMap((_, i) => [0, 1, 2, 2, 1, 3].map(k => i * 4 + k)));
    g.boundingSphere = new THREE.Sphere();
    this.u = { tMap: { value: null }, uSize: { value: new THREE.Vector2(1, 1) } };
    const mesh = new THREE.Mesh(g, new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, ...MIX, depthTest: false, side: THREE.DoubleSide, uniforms: this.u,
      vertexShader: "precision highp float; uniform vec2 uSize; in vec2 position; in vec4 uv; in float a; out vec4 vUv; out float vA; void main() { vUv = uv; vA = a; gl_Position = vec4(position / uSize * 2. - 1., 0., 1.); }",
      fragmentShader: "precision highp float; uniform sampler2D tMap; in vec4 vUv; in float vA; out vec4 o; void main() { o = texture(tMap, vUv.xy) * vA; if (vUv.z > -.5) o *= texture(tMap, vUv.zw).a; }",   // 后两个数是眼眶：眼珠只在眼眶里看得见
    }));
    mesh.frustumCulled = false;
    this.scene = new THREE.Scene().add(mesh);
    this.cam = new THREE.Camera();
    this.rt = null; this.key = "";
  }

  /** 换上一张立绘的零件。data 是 neko-art.json 里的那一条，sheet 是零件拼成的小图 */
  wear(data, sheet) {
    this.data = data; this.sheet = sheet; this.key = "";
    if (!data) return;
    const [w, h] = data.size;
    this.rt ??= new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
    if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    this.u.tMap.value = sheet; this.u.uSize.value.set(w, h);
  }

  get f() {
    const f = FACES[this.name];
    return this.fang && (this.name === "meow" || this.name === "love") ? { ...f, lip: "fang", talk: FACES.smug.talk } : f;
  }
  has(k) { return !!this.data?.tiles[k]; }

  /** 换个表情，留 secs 秒再回到平时的样子。趁眨眼闭上的那一下换；now 马上换（吓一跳的时候等不得） */
  show(name, secs = 2.4, now = false) {
    if (name === "calm" && this.alias) name = this.alias;
    this.left = secs;
    if (name === this.name && !this.want) return;
    if (now || this.calm) { this.name = name; this.want = null; } else { this.want = name; if (this.t - this.shut > .3) this.shut = this.t; }
  }

  /** 立刻对齐到当前表情的数值，不慢慢过渡（闭眼换姿势时用） */
  snap() {
    const { f } = this;
    this.up = f.up; this.sad = f.sad; this.red = f.red; this.tear = f.tear ?? 0; this.whisk = f.whisk ?? 0; this.ear = f.ear; this.wag = f.wag; this.beat = f.beat;
  }

  /** 从头来过：换到别处的时候 */
  reset(rest) { if (rest === "calm" && this.alias) rest = this.alias; this.rest = this.name = rest; this.want = null; this.left = 0; this.speech = 0; this.snap(); }

  /** 平时的样子换一种（睡着、看书……）。正做着别的表情就等它做完 */
  settle(name) { if (name === "calm" && this.alias) name = this.alias; if (this.rest === name) return; this.rest = name; if (this.left <= 0) this.show(name, 0); }

  /** 开口说话：嘴跟着动，说完停下 */
  speak(text) {
    const s = spoken(text);
    this.speech = mouthful(text); this.said = 0; this.tick = -1;
    this.text = [...s.replace(/\0+/g, " ")];
    this.step = this.text.length && this.speech > .15 ? Math.min(.075, (this.speech - .15) / this.text.length) : .075;
  }
  hush() { this.speech = 0; }
  blink(t = this.t) { this.shut = t; }

  /** tired 越困眨得越慢、越勤 */
  update(t, dt, tired = 0) {
    this.t = t;
    if (this.left > 0 && (this.left -= dt) <= 0 && this.name !== this.rest) this.show(this.rest, 0);
    if (t > this.blinkAt) { this.shut = t; this.blinkAt = t + (Math.random() < .18 ? .34 : (2.2 + Math.random() * 3.8) * (1 - tired * .35)); }   // 隔几秒一次，偶尔连着两次
    this.closed = !this.calm && (t - this.shut < .11 + tired * .09 || this.still);          // still：正在换姿势，一直闭着
    if (this.want && (this.closed || this.calm)) { this.name = this.want; this.want = null; }
    const { f } = this, go = (k, to, v) => { this[k] = this.calm ? to : this[k] + (to - this[k]) * (1 - Math.exp(-dt * v)); };
    go("up", f.up, 16); go("sad", f.sad, 14); go("red", f.red, f.red > this.red ? 7 : 2.2); go("tear", f.tear ?? 0, f.tear ? 9 : 5); go("whisk", f.whisk ?? 0, 10); go("ear", f.ear, 9); go("wag", f.wag, 4); go("beat", f.beat, 4);
    if (this.speech > 0 && this.text?.length) {
      this.speech -= dt; this.said += dt;
      const i = Math.floor(this.said / PACE);
      if (i !== this.tick) { this.tick = i; const c = this.text[Math.min(this.text.length - 1, Math.floor(this.said / (this.step || .075)))]; this.shape = PAUSE.test(c) ? -1 : (c.codePointAt(0) + i) % f.talk.length; }
      if (this.speech <= 0 || this.calm) this.shape = -1;
    } else this.shape = -1;
  }

  /** 这一刻的嘴 */
  get lip() { return this.shape >= 0 ? this.f.talk[this.shape] : this.f.lip; }

  /** 两只眼睛的眼皮，左右各一。没画这一种的，睁着的都用 open，眯眼笑的就闭着 */
  lids() {
    const ok = k => (this.has(`${k}.l`) ? k : k === "happy" ? "shut" : "open"), { lid } = this.f;
    const one = k => (k === "shut" || k === "happy" ? ok(k) : this.closed ? "shut" : ok(k));
    return lid === "wink" ? [one("happy"), one("open")] : lid === "one" ? [one("shut"), one("open")] : lid === "oner" ? [one("open"), one("shut")] : [one(lid), one(lid)];
  }

  /** 拼出这一刻的脸。gx、gy 是眼珠往哪儿挪（零件图的像素），cross 是两只眼珠各往中间凑多少。和上次一样就不重画 */
  paint(renderer, gx, gy, cross = 0) {
    const d = this.data;
    if (!d) return;
    const { f } = this, [ll, lr] = this.lids(), { lip } = this, q = v => Math.round(v * 20) / 20, up = q(this.up * d.k), sad = q(this.sad), red = q(this.red), tear = q(this.tear), whisk = q(this.whisk);
    gx = q(gx); gy = q(gy); cross = q(cross);
    const wide = this.f.eye === "norm" && this.has("iris.wide.l") ? Math.round(Math.min(1, this.dark) * 12) / 12 : 0;
    const open = [ll, lr].some(k => k !== "shut" && k !== "happy"), eye = this.has(`iris.${f.eye}.l`) ? f.eye : "norm", key = [eye, ll, lr, lip, open ? gx : 0, open ? gy : 0, up, sad, red, tear, whisk, open ? cross : 0, open ? wide : 0].join();
    if (key === this.key) return;
    this.key = key;
    this.n = 0;
    const moved = d.whole || Math.abs(up) > .04 || Math.abs(sad) > .2, a = d.tilt * Math.PI / 180, vx = -Math.sin(a), vy = Math.cos(a);
    if (d.whole) this.add("nose");                                                                   // 底上什么也没有的脸：五官每次都全画
    else if (moved) { this.add("bare.l"); this.add("bare.r"); }
    for (const [s, lid] of [["l", ll], ["r", lr]]) {
      const k = s === "l" ? cross : -cross, in_ = { dx: gx + k * vy, dy: gy - k * vx + Math.abs(k) * .35 }, iris = hole => { this.add(`iris.${eye}.${s}`, { ...in_, hole }); if (wide) this.add(`iris.wide.${s}`, { ...in_, hole, a: wide }); };      // 瞳孔放大：大瞳孔那张慢慢盖上来
      if (this.has(`white.${lid}.${s}`)) { this.add(`white.${lid}.${s}`); iris(`hole.${lid}.${s}`); this.add(`${lid}.${s}`); continue; }      // 眼白、眼珠、睫毛三层：睫毛压在眼珠上面
      if (lid !== d.eye) this.add(`${lid}.${s}`);                                                  // 原画里就是这样的不用盖
      if (lid === "open") iris(`hole.${s}`);
    }
    if (lip !== d.own) this.add(`lips.${lip}`);
    if (red > .02) this.add("blush", { a: red });
    if (moved) for (const [s, k] of [["l", -1], ["r", 1]]) this.add(`brow.${s}`, { dx: vx * up, dy: vy * up, turn: sad * k * Math.PI / 180, pin: d.brow[s] });
    if (tear > .02 && open) this.add("tears", { a: tear });
    if (whisk > .02) this.add("whisk", { a: Math.min(1, whisk * 1.4) });
    const { position, uv, a: A } = this.geo.attributes, old = renderer.getClearColor(new THREE.Color()), oldA = renderer.getClearAlpha();
    position.needsUpdate = uv.needsUpdate = A.needsUpdate = true;
    this.geo.setDrawRange(0, this.n * 6);
    renderer.setRenderTarget(this.rt);
    renderer.setClearColor(0, 0);
    renderer.clear();
    renderer.render(this.scene, this.cam);
    renderer.setClearColor(old, oldA);
    renderer.setRenderTarget(null);
  }

  /** 放上一个零件：dx、dy 挪多少，turn 绕 pin 转多少，a 多浓，hole 只在哪个眼眶里露出来 */
  add(name, { dx = 0, dy = 0, turn = 0, pin, a = 1, hole } = {}) {
    const { tiles, sheet: [W, H] } = this.data, t = tiles[name];
    if (!t || this.n >= MAX) return;
    const [sx, sy, w, h, x, y] = t, m = hole && tiles[hole], P = this.geo.attributes.position, U = this.geo.attributes.uv, A = this.geo.attributes.a, c = Math.cos(turn), s = Math.sin(turn);
    let [l, r, u, d] = [0, w, 0, h];               // 眼珠只画落在眼眶那一块里的，不然会取到小图上隔壁的零件
    if (m) { l = Math.max(l, m[4] - x - dx); r = Math.min(r, m[4] + m[2] - x - dx); u = Math.max(u, m[5] - y - dy); d = Math.min(d, m[5] + m[3] - y - dy); if (l >= r || u >= d) return; }
    for (let i = 0; i < 4; i++) {
      const X = i % 2 ? r : l, Y = i >> 1 ? d : u, k = this.n * 4 + i;
      let px = x + X, py = y + Y;
      if (turn) { const ex = px - pin[0], ey = py - pin[1]; px = pin[0] + ex * c - ey * s; py = pin[1] + ex * s + ey * c; }
      px += dx; py += dy;
      P.setXY(k, px, py);
      U.setXYZW(k, (sx + X) / W, (sy + Y) / H, m ? (m[0] + px - m[4]) / W : -1, m ? (m[1] + py - m[5]) / H : -1);
      A.setX(k, a);
    }
    this.n++;
  }

  dispose() { this.rt?.dispose(); this.geo.dispose(); }
}
