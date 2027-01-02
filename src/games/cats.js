// 雨夜来客：窗外吊着一块搁板，流浪猫从后面探出头，头上冒出它想要的东西。点一样的按钮，它就跳上来，拍张照片进相册，集齐四只。
// 规矩在 cats/come.js（谁、什么时候来），画在 cats/art.js。猫画进窗外的城市里（city.js 的画布），所以隔着挂水珠的玻璃看过去，水珠、雾、闪电都照旧。
// 放过东西的人，下次进屋以后 main.js 会先把窗外这一块叫起来（wake），不用点开游戏也看得到猫
import "./cats/style.css";
import * as THREE from "three";
import { BOARD, grip, icon, ledge, LOOKS, peek, photo, PLACE, prints, scene } from "./cats/art.js";
import { CATS, dusk, Visits } from "./cats/come.js";
import { canvas, COMMON, MIX, texOf } from "../gl.js";

const { clamp, lerp, smoothstep } = THREE.MathUtils, AT = [.42, 1.505, -1.335], MM = .001;   // AT：搁板正中在屋里的坐标，窗玻璃外面一点。它要比显示器上的灯条高，又要在全息图右边、窗框左边
const BOX = [AT[0] - BOARD.x * MM, AT[1] - (BOARD.h - BOARD.y) * MM, BOARD.w * MM, BOARD.h * MM];
const NAMES = { coal: "煤球", cube: "方糖", dusk: "阿暮", disc: "黑胶" };                              // 要画在界面上的字都写在这个文件里，tools/font.py 只从这儿取
const COME = .95, GO = .7, UP = .42, DOWN = .24, FRAME = 1 / 22;                                  // 跳上来、跳下去、探头、缩回去各几秒；多久重画一次

const SHOW = /* glsl */ `
in vec2 vUv; out vec4 o;
uniform sampler2D tMap; uniform float uShow, uLamp, uMoon; uniform vec3 uSky;
void main() {
  vec4 k = texture(tMap, vUv); vec3 e = k.a > .002 ? k.rgb / k.a : vec3(0.), c = toLinear(min(e, 1.));
  float own = smoothstep(.955, 1., max(e.r, max(e.g, e.b)));                // 眼睛和灯泡自己会亮，别的靠灯和天光照
  c *= vec3(1.05, .86, .68) * uLamp + uSky * .5 + vec3(.10, .17, .28) * uMoon + own * (.6 + 1.5 * uLamp + 1.2 * uMoon);
  vec2 q = (vUv - vec2(.53, .55)) / vec2(.47, .45);
  vec3 halo = (vec3(1., .50, .20) * uLamp * .42 + vec3(.16, .30, .62) * uMoon * .34) * sq(max(0., 1. - dot(q, q)));  // 灯在雨雾里照出来的一团，猫的影子就衬在它前面。关了灯换成街上的冷光
  float a = k.a * uShow;
  o = vec4(c * a + halo * uShow * (1. - a), a);
}`;

/** 窗外的那一块：一直留在屋里，猫来不来都归它管 */
class Sill {
  constructor({ stage, sound, player }) {
    Object.assign(this, { stage, sound, player, visits: new Visits(), calm: stage.calm });
    this.c = canvas(BOARD.w, BOARD.h); this.x = this.c.getContext("2d");
    this.front = canvas(BOARD.w, BOARD.h);                              // 爪印，变了才重画
    this.tex = texOf(this.c, true);
    this.tex.premultiplyAlpha = true;
    const { u } = stage.city.pass, g = stage.city.glass.material.uniforms;
    this.u = { tMap: { value: this.tex }, uShow: { value: 0 }, uLamp: { value: 1 }, uMoon: { value: 0 }, uSky: { value: new THREE.Vector3() }, uCam: g.uCam, uRect: g.uRect, uBox: { value: new THREE.Vector4(...BOX) } };
    this.lamps = u.uLamps; this.light = u.uLight;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms: this.u, depthTest: false, ...MIX,
      vertexShader: `precision highp float; in vec3 position; in vec2 uv; uniform vec3 uCam; uniform vec4 uRect, uBox; out vec2 vUv;
void main() { vUv = uv; vec2 t = (uBox.xy + uv * uBox.zw - uCam.xy) / (uCam.z - ${AT[2].toFixed(3)}); gl_Position = vec4((t - uRect.xy) / uRect.zw * 2. - 1., 0., 1.); }`,
      fragmentShader: COMMON + SHOW,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;                                          // 在飞车前面
    this.mesh.onBeforeRender = () => this.frame();                      // 窗外每画一帧，它跟着动一帧
    this.hit = new THREE.Mesh(new THREE.BoxGeometry(1, 1, .02), new THREE.MeshBasicMaterial({ visible: false })); // 点得到的地方
    this.hit.name = "guest";
    this.hit.layers.mask = 0;
    stage.targets.push(this.hit);
    this.t = this.drawn = 0; this.last = performance.now(); this.check = 0;
    this.pose = { look: [0, 0], open: 1, ears: 0, down: 0, tilt: 0, happy: 0, sunk: 0 };
    this.blink = 2; this.twitch = 3; this.meal = 2; this.glad = 0;
    this.here = this.visits.s.now?.id ?? null;                          // 画着哪只。跳下去的时候，规矩里它已经走了
    this.set = this.visits.s.thing;                                     // 画着什么东西
    this.face = null; this.peep = this.no = this.gloom = 0;             // 探着头的是哪只、探出来几成；给错了还要摇几秒头；灯关了几成
    this.jump = this.here ? 1 : 0;
    this.visits.keep();
    this.stamp();
    addEventListener("pagehide", () => this.visits.keep());
  }

  /** 屋里现在的样子，猫看这个决定来不来 */
  get has() { const now = Date.now(); return { rain: !!this.stage.city.wantRain, song: this.player.playing, dusk: dusk(now) }; }
  /** 天色属于哪一种，记在照片里 */
  get air() { const { night, day } = this.stage.sky; return night > .55 ? "night" : day > .55 ? "day" : "dusk"; }

  stamp() { // 玻璃上的爪印，越早的越淡
    const c = this.front.getContext("2d"), now = Date.now(), list = this.visits.s.prints.filter(p => p.id !== this.here || this.jump < .1);
    c.clearRect(0, 0, BOARD.w, BOARD.h);
    c.save(); c.translate(BOARD.x, BOARD.y);
    prints(c, list.map((p, i) => ({ id: p.id, spot: CATS.findIndex(k => k.id === p.id), k: Math.max(.45, 1 - (now - p.at) / 6e5) * (1 - (list.length - 1 - i) * .16) })));
    c.restore();
    this.stamped = now;
  }

  /** 点了一样东西。看着的那只想要的正是它，就跳上来；不是，就摇摇头 */
  give(what) {
    const right = this.visits.give(what, Date.now());
    if (what === "song") this.player.skip(1, true); else if (what === "dim") this.sound.click(); else this.sound.pad();
    if (right) { this.sound.rustle(); setTimeout(() => this.sound.meow(), 500); this.nudge("cat"); }
    if (right === false) this.no = .7;
    if (!this.here) this.set = this.visits.s.thing;                     // 猫还在的话，等它跳下去再换
    this.dirty = true;
    this.onchange?.();
    return right;
  }

  /** 给猫拍一张，收进相册。没有猫蹲着就什么也不做。返回是不是头一回拍到它 */
  snap() {
    const { visits, stage } = this, { now } = visits.s;
    if (!now || now.peek || this.jump < .8) return false;
    const rec = { air: this.air, rain: !!stage.city.wantRain, thing: this.set, dim: visits.dim }, first = visits.snap(Date.now(), rec);
    this.sound.shutter();
    if (!this.calm) stage.flash = .8;
    this.glad = 2.6; this.pose.ears = 1;
    setTimeout(() => this.sound.meow(), 420);
    this.nudge("catsnap");
    stage.toys.deeds.photo(photo(canvas(1200, 900), CATS.find(c => c.id === now.id), rec), NAMES[now.id]);
    this.onchange?.();
    return first;
  }

  /** 猫娘也看见了。玩的时候她本来不理人（mind.hold），这两样她没有台词，直接做 */
  nudge(k) { const { neko } = this.stage; if (neko.mesh.visible && neko.mind.free) neko.mind.react(k); }

  frame() {
    const now = performance.now(), dt = Math.min(.1, (now - this.last) / 1000), { classList: on } = document.documentElement, dark = on.contains("dark") || on.contains("gaming") && !this.open, { u, stage, pose } = this;
    this.last = now; this.t += dt;
    u.uShow.value = dark ? 0 : clamp(u.uShow.value + dt * 1.6, 0, this.open || this.set || this.here || this.visits.s.prints.length ? 1 : 0);
    this.gloom += ((this.visits.dim ? 1 : 0) - this.gloom) * (1 - Math.exp(-dt * 9));
    const sky = stage.sky, day = this.light.value;
    if (dark) return;                                                   // 停电、在玩别的小游戏的时候，窗外什么也没有，猫的时间也停着
    u.uLamp.value = lerp(1, clamp((this.lamps.value - .26) / .6, 0, 1), day) * (1 - this.gloom);
    u.uMoon.value = this.gloom * (1 - day);
    u.uSky.value.set(...sky.lo).add({ x: sky.hi[0], y: sky.hi[1], z: sky.hi[2] }).multiplyScalar(day);

    if ((this.check += dt) > .25) {
      this.check = 0;
      const what = this.visits.tick(Date.now(), this.has);
      if (what === "come" || what === "peek") { this.sound.rustle(); setTimeout(() => this.sound.meow(), what === "peek" ? 350 : 700); }
      if (what === "come") this.nudge("cat");
      if (Date.now() - this.stamped > 2e4) { this.stamp(); this.dirty = true; }
      if (what) this.onchange?.();
    }
    const { now: guest } = this.visits.s, want = guest && !guest.peek ? guest.id : null, head = guest?.peek ? guest.id : null;
    if (this.face && this.face !== head) { // 缩回去
      this.peep -= dt / DOWN; this.dirty = true;
      if (this.peep <= 0 || this.calm) { this.face = null; this.peep = 0; }
    } else if (head && !this.here) { if (!this.face) this.face = head; this.peep = this.calm ? 1 : Math.min(1, this.peep + dt / UP); this.dirty = true; }
    this.no = Math.max(0, this.no - dt);
    if (this.here !== want && this.here) { // 跳下去
      this.jump -= dt / GO;
      if (this.jump <= 0 || this.calm) { this.here = null; this.jump = 0; this.glad = 0; this.stamp(); this.dirty = true; }
    } else if (want && !this.face) { if (!this.here) { this.here = want; this.jump = this.calm ? 1 : 0; this.dirty = true; } this.jump = Math.min(1, this.jump + dt / COME); }
    if (!this.here) this.set = this.visits.s.thing;
    this.place();
    this.onframe?.();
    if (this.set !== this.shown || this.here !== this.who) { this.shown = this.set; this.who = this.here; this.dirty = true; }
    if (!stage.city.glass.visible) return;                              // 背对着窗，不用画
    if ((this.here || this.face) && !this.calm) this.live(dt);
    if (!this.dirty && (this.calm || this.t - this.drawn < FRAME)) return;
    this.drawn = this.t; this.dirty = false;
    this.paint();
  }

  /** 眨眼、抖耳朵、看你、吃东西、跟着歌晃 */
  live(dt) {
    const p = this.pose, { look, player } = this.stage, k = 1 - Math.exp(-dt * 5), id = this.here ?? this.face, near = v => 1 - Math.exp(-dt * v);
    this.blink -= dt; this.twitch -= dt; this.meal -= dt; this.glad = Math.max(0, this.glad - dt);
    if (this.blink < -.16) this.blink = 1.6 + Math.random() * 4.5;
    p.open = this.blink < 0 ? Math.abs(this.blink + .08) / .08 : 1;
    if (this.twitch < 0) { this.twitch = 2.5 + Math.random() * 6; p.ears = 1; }
    p.ears *= Math.exp(-dt * 7);
    if (this.meal < 0) { this.eating = !this.eating; this.meal = this.eating ? 3 + Math.random() * 3 : 4 + Math.random() * 5; }
    const eat = this.here && this.set === "can" && this.eating && !this.glad ? 1 : 0, hide = this.here === "cube" && this.eating && !this.glad ? .52 : 0;
    p.down += (eat * (.86 + .14 * Math.sin(this.t * 9)) - p.down) * near(4);
    p.sunk += (hide - p.sunk) * near(6);
    p.happy = this.glad > 0 ? 1 : 0;
    p.look[0] += (clamp(look.mx * 1.1 - .2, -1, 1) - p.look[0]) * k; p.look[1] += (clamp(-look.my + .1, -1, 1) - p.look[1]) * k;
    const beat = id === "disc" && player.playing ? Math.sin(this.t * 3.4) * (.05 + .10 * player.beat) : Math.sin(this.t * .5) * .035;
    p.tilt += (beat + (this.glad ? .10 : 0) - p.tilt) * near(9);
    if (this.no) p.tilt = Math.sin(this.no * 26) * .20 * Math.min(1, this.no * 3);   // 不是这个
  }

  paint() {
    const { x, set, here, jump, pose, t, face, peep } = this, o = { t: this.calm ? 0 : t, ...pose };
    x.clearRect(0, 0, BOARD.w, BOARD.h);
    x.save(); x.translate(BOARD.x, BOARD.y);
    if (face) peek(x, face, peep, o);
    ledge(x, { drip: this.calm ? .3 : t * .55 % 1, wet: this.stage.city.rain, lamp: this.u.uLamp.value });
    x.drawImage(this.front, -BOARD.x, -BOARD.y);                        // 爪印让着猫，不压在它脸上
    if (face) grip(x, peep);
    scene(x, { thing: set, id: here, jump, ...o });
    x.restore();
    this.tex.needsUpdate = true;
  }

  /** 猫在屋里的哪一块，毫米换成米 */
  get spot() {
    const L = LOOKS[this.here], box = this.set === "box", inside = box && this.here === "cube", k = box && !inside ? .86 : 1;
    const x = inside ? PLACE.box : box ? PLACE.beside : PLACE.cat, h = inside ? 190 : (L.h + L.head * 1.1 + L.ear) * k, w = inside ? 180 : Math.max(L.w * 2, 170) * k;
    return { x: AT[0] + x * MM, y: AT[1] + h * MM / 2, w: w * MM, h: h * MM };
  }
  /** 探着的头在哪儿：中间，和头顶 */
  get brow() { const L = LOOKS[this.face]; return { x: AT[0] + PLACE.peek * MM, y: AT[1] + L.head * .4 * MM, top: AT[1] + (L.head * 1.3 + L.ear) * MM, r: L.head * MM }; }
  place() {
    const up = !!this.face && this.peep > .9, on = !!this.here && this.jump > .8;
    this.hit.layers.mask = on || up ? 1 : 0;
    if (!on && !up) return;
    const b = up && this.brow, s = up ? { x: b.x, y: b.y, w: b.r * 2.2, h: b.r * 2.2 } : this.spot;
    this.hit.position.set(s.x, s.y, AT[2] + .09); this.hit.scale.set(s.w, s.h, 1); this.hit.updateMatrixWorld();
  }
}

let sill = null, waking = null;
async function rouse(room) {
  const s = new Sill(room);
  await room.stage.compile(s.mesh);
  room.stage.city.pass.scene.add(s.mesh);
  if (import.meta.env.DEV) window.__sill = s;
  return sill = s;
}
/** 把窗外这一块叫起来。只有一份：刚进屋会叫，点开游戏也会叫，两边撞在一起也只做一个，不然关网页的时候，多出来的那份会拿旧存档盖掉新的 */
export const wake = room => waking ??= rouse(room).catch(e => { waking = null; throw e; });
/** 点了窗外的猫 */
export const tap = () => sill?.snap();

const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const button = (text, cls = "go quiet") => make("button", { type: "button", className: cls, textContent: text });
const GOODS = { can: "罐头", box: "纸箱", dim: "关灯", song: "换歌" }; // 按钮上的字，每个前面都有小图，和猫头上冒出来的一样

/** 点开游戏：凑到窗边。底下四样东西，右上角是相册；猫头上的泡泡、取景框跟着它走 */
export default class Cats {
  constructor({ stage, sound, player }) { Object.assign(this, { stage, sound, player }); }

  async start() {
    const { stage } = this;
    this.sill = await wake(this);
    if (this.over) return;
    this.sill.open = true;
    this.sill.visits.open(Date.now());
    this.before = { focus: stage.wantFocus, most: stage.most };
    stage.holo.group.visible = false;                                   // 全息图就立在窗台旁边，玩的时候收起来，不抢眼
    this.goods = Object.entries(GOODS).map(([k, n]) => {
      const b = button("");
      b.dataset.k = k;
      b.append(icon(canvas(96, 96), k), make("span", { textContent: n }));
      b.addEventListener("click", () => this.give(k));
      return b;
    });
    this.wish = make("button", { type: "button", className: "wish" });                // 点泡泡也算给它
    this.wish.addEventListener("click", () => this.tap(true));
    this.shoot = button("拍照", "go");
    this.shoot.addEventListener("click", () => this.tap(true));
    this.view = make("div", { className: "view" }, this.shoot);
    this.count = make("b");
    this.book = button("相册");
    this.book.classList.add("book");
    this.book.append(this.count);
    this.book.addEventListener("click", () => this.album(!this.showing));
    this.sheet = make("div", { id: "cats-album", inert: true });
    this.sheet.addEventListener("click", () => this.album(false));
    this.ui = make("div", { id: "cats" }, this.wish, this.view, make("h2", { textContent: "雨夜来客" }), make("div", { className: "row" }, ...this.goods), this.sheet, this.book);
    document.body.append(this.ui);
    document.documentElement.classList.add("catting");
    this.sill.onchange = () => this.refresh();
    this.sill.onframe = () => this.follow();
    this.refresh();
    this.near();
    addEventListener("resize", this.fit = () => requestAnimationFrame(() => { if (!this.over) this.near(); })); // 等屋里按新的画面量好了再对准，不然转屏以后用的还是旧尺寸
    requestAnimationFrame(() => this.ui.classList.add("on"));
  }

  /** 镜头凑到窗边。横着看留住半边窗；竖着看搁板占满屏宽，正好落在按钮上面，留出快门的位置 */
  near() {
    const { stage } = this, a = innerWidth / innerHeight, row = this.ui.querySelector(".row").getBoundingClientRect().top;
    stage.wantFocus = 0;
    stage.most = 5;
    this.aim([AT[0] - .02, AT[1], AT[2]], a >= 1 ? -.525 : 1 - (row - 60) / innerHeight * 2, Math.max(.80, .56 / a));
  }
  /** 转过去，让屋里的一点落在画面正中这一列、上下 v 处（-1 到 1），画面里装下 tall 米高。
   *  抬头以后画幅和镜头的位置都会跟着变，所以先悄悄摆过去量几遍，再还原、慢慢转；不然同一块屏幕，每次对出来的高低都不一样 */
  aim([x, y, z], v, tall) {
    const { stage } = this, { look, onzone } = stage, pose = {}, me = {}, d = new THREE.Vector3();
    for (const k of ["yaw", "pitch", "fx", "fy", "peek"]) pose[k] = look[k];
    for (const k of ["focus", "sx", "sy", "panX", "panY", "zone"]) me[k] = stage[k];
    Object.assign(look, { fx: 0, fy: 0, peek: 0 });
    Object.assign(stage, { focus: 0, sx: 0, sy: 0, panX: 0, panY: 0, onzone: null });
    let zoom = 1;
    for (let i = 0; i < 16; i++) {
      stage.frame();
      d.set(x, y, z).sub(stage.camera.position);
      zoom = stage.base.h * d.length() / tall;
      look.yaw = Math.atan2(d.x, -d.z);
      look.pitch += (Math.atan2(d.y, Math.hypot(d.x, d.z)) - Math.atan(stage.base.cy + stage.base.h / zoom / 2 * v) - look.pitch) * .6;
    }
    const { yaw, pitch } = look;
    Object.assign(look, pose);
    Object.assign(stage, me, { onzone });
    stage.frame();
    look.face(yaw, pitch);
    stage.pin = [0, 0];
    stage.wantZoom = zoom;
  }

  /** 屋里的一点在屏幕上的哪儿 */
  at(x, y) { const p = this.p ??= new THREE.Vector3(); p.set(x, y, AT[2]).project(this.stage.camera); return [(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight]; }
  /** 每一帧：泡泡跟着头，取景框跟着猫 */
  follow() {
    const { sill, wish, view } = this, { now } = sill.visits.s, ask = !!now?.peek && sill.face === now.id && sill.peep === 1, sat = !!now && !now.peek && !now.shot && sill.here === now.id && sill.jump === 1;
    wish.classList.toggle("on", ask);
    view.classList.toggle("on", sat);
    if (ask) { const b = sill.brow, [x, y] = this.at(b.x, b.top); wish.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`; }
    if (!sat) return;
    const s = sill.spot, [l, t] = this.at(s.x - s.w * .56, s.y + s.h * .56), [r, d] = this.at(s.x + s.w * .56, s.y - s.h * .52), w = Math.round(r - l), h = Math.round(d - t);
    view.style.translate = `${l.toFixed(1)}px ${t.toFixed(1)}px`;
    if (w !== this.w || h !== this.h) { Object.assign(view.style, { width: `${w}px`, height: `${h}px` }); this.w = w; this.h = h; }
  }

  refresh() {
    const { visits } = this.sill, { thing, met } = visits.s, want = visits.wish, n = Object.keys(met).length;
    for (const b of this.goods) {
      const { k } = b.dataset, on = k === thing || k === "dim" && visits.dim;
      b.classList.toggle("quiet", !on);
      b.classList.toggle("this", !n && k === want);                     // 一张都没拍过的人，该点的那个会自己晃
      if (k !== "song") b.setAttribute("aria-pressed", on);
    }
    if (want && want !== this.asked) { this.wish.replaceChildren(icon(canvas(128, 128), want)); this.wish.setAttribute("aria-label", GOODS[want]); }
    this.asked = want ?? this.asked;                                    // 收起来的时候图还留着，等它淡出去
    this.count.textContent = `${n}/${CATS.length}`;
    if (this.showing) this.cards();
  }

  /** 给它一样东西。不对，泡泡晃两下 */
  give(k) {
    if (this.sill.give(k) === false) this.wish.animate([0, -9, 9, -6, 6, 0].map(x => ({ transform: `translate(calc(-50% + ${x}px), -100%)` })), 360);
  }
  snap() {
    const first = this.sill.snap(), n = Object.keys(this.sill.visits.s.met).length;
    if (!first) return;
    this.count.animate([{ scale: 1 }, { scale: 1.7 }, { scale: 1 }], { duration: 520, delay: 700, easing: "ease-out" });
    if (n === CATS.length) this.done = setTimeout(() => this.album(true), 2600);   // 四只齐了，相册自己翻开
  }

  cards() {
    const { met } = this.sill.visits.s;
    this.sheet.replaceChildren(...CATS.map(k => {
      const rec = met[k.id];
      return make("figure", { className: rec ? "got" : "" }, photo(canvas(640, 480), k, rec), make("figcaption", { textContent: rec ? NAMES[k.id] : "？" }));
    }));
  }
  album(on) {
    clearTimeout(this.done);
    if (!!this.showing === on) return;
    this.showing = on;
    if (on) this.cards();
    this.book.classList.toggle("quiet", !on);
    this.sheet.inert = !on;
    this.ui.classList.toggle("open", on);
    if (on) this.sound.slide(); else this.sound.click();
  }

  // ---- 画面、点击、键盘
  pick(x, y) { const h = this.stage.pick(x, y); return h?.name === "guest" ? h : null; }
  hover(hit) { return !!hit; }
  /** 点猫：蹲着的拍一张，探着头的把它要的给它 */
  tap(hit) {
    const { wish } = this.sill.visits;
    if (this.showing) this.album(false); else if (hit && wish) this.give(wish); else if (hit) this.snap();
  }
  key(e) { if (!["Enter", " "].includes(e.key) || document.activeElement !== document.body) return false; this.tap(true); return true; }

  stop() {
    this.over = true;
    if (!this.before) return;
    const { stage, before, sill } = this;
    clearTimeout(this.done);
    removeEventListener("resize", this.fit);
    sill.open = false; sill.onchange = sill.onframe = null;
    sill.visits.shut(Date.now());
    stage.most = before.most; stage.wantFocus = before.focus; stage.holo.group.visible = true;
    stage.unzoom(); stage.look.face(0);
    this.ui.classList.remove("on");
    document.documentElement.classList.remove("catting");
    setTimeout(() => this.ui.remove(), 300);
  }
}
