// 摆设：房间里的东西点了都有反应。画在底图里的，按各自的轮廓挪动，原来的地方换成背后的样子（stage.js 的 uBend）；桌上的有自己的模型，真的会动。
// 没人碰的时候，偶尔也会有一样东西自己动一下
import * as THREE from "three";
import room from "./room.json";
import spots from "./spots.json";
import { Bulbs, Cube, Globe, Keys, Lock, Pad, Robot, Tablet, traffic, Words } from "./gadgets.js";
import { ADD, LIT, MIX, world } from "./gl.js";
import { Sparks } from "./sparks.js";

const { boxes } = spots, TAU = Math.PI * 2, { clamp, lerp, smoothstep } = THREE.MathUtils;
const EYE = new THREE.Vector3(...room.eye), V3 = (...a) => new THREE.Vector3(...a), rest = ms => new Promise(r => setTimeout(r, ms));
const AWAKE = 2.2; // 玩偶被摸一下醒几秒
const PINK = ["#ff9fd0", "#ffd0e6", "#ff7ab8"], NOTES = ["#b9a8ff", "#ff9fd0", "#fff6ff"], GOLD = ["#ffe07a", "#fff3c4", "#ffb86a"], PARTY = ["#ff9fd0", "#b9a8ff", "#ffe07a", "#7fe3ee", "#ff8a6a", "#fff6ff"];

// ---- 动作：给出第 t 秒的姿态。turn 转、lean 斜、up 抬高、sx sy 压扁拉长
const swing = (a, f = 2, k = 2.4) => t => ({ turn: a * Math.sin(TAU * f * t) * Math.exp(-k * t) });
const sway = (a, f = .9, k = 1.2) => t => ({ lean: a * Math.sin(TAU * f * t) * Math.exp(-k * t) });
const squash = (a, f = 2.3, k = 3.6) => t => { const s = a * Math.sin(TAU * f * t + .5) * Math.exp(-k * t) * Math.min(1, t * 16); return { sy: 1 - s, sx: 1 + s * .5 }; };
const hop = (h, n = 1, T = .32, late = 0) => t => {
  t -= late; const i = Math.floor(t / T), u = t / T - i;
  return t < 0 || i >= n ? {} : { up: h * (1 - i * .38) * 4 * u * (1 - u), sy: 1 + .10 * Math.sin(u * Math.PI) - (u < .12 || u > .88 ? .09 : 0) };
};
const rattle = (a, T = .7) => t => (t > T ? {} : { turn: a * Math.sin(t * 58) * (1 - t / T), up: Math.abs(Math.sin(t * 29)) * .004 * (1 - t / T) });

// 名字: [动作, 几秒, 支点（中心往上多少个半高；-1 是底，1 是顶）, 只动支点哪一边（1 上面，-1 下面，0 整个）]
const MOVES = {
  paw: [swing(.36, 2.1, 1.7), 2, -1, 1], paw2: [swing(.36, 2.1, 1.7), 2, -.74, 1], star: [swing(.15, 1.5, 2), 1.8, -1, 1], block: [swing(.10, 2.4, 2.8), 1.4, -1, 1], camera: [hop(.007, 2, .13), .5, -1, 0],
  succulent0: [sway(.20, 2.4, 3), 1.2, -.1, 1], succulent1: [sway(.20, 2.4, 3), 1.2, -.1, 1], succulent2: [sway(.20, 2.4, 3), 1.2, -.1, 1], planter: [sway(.13, .8, 1), 3, -.5, 1], plant: [sway(.13, .8, 1), 3, -.5, 1], vine1: [sway(.09, .75, 1), 3, .7, -1], // 书架上那盆吊兰在 vine.js
  speaker1: [squash(.09), 1, -1, 1], speaker2: [squash(.09), 1, -1, 1], ...Object.fromEntries([...Array(8)].map((_, i) => ["bin" + i, [rattle(.028), .8, -1, 0]])),
  plush: [squash(.16), 1.6, -1, 1], pillow0: [squash(.17), 1.3, -1, 1], pillow1: [squash(.22), 1.3, -1, 1], cushion: [squash(.17), 1.3, -1, 1], starcushion: [squash(.20), 1.3, -1, 1], mug: [swing(.12, 2.6, 3), 1.1, -1, 1],
  photo0: [swing(.17, 1.4, 1.5), 2.2, 1.2, 0], photo1: [swing(.17, 1.4, 1.5), 2.2, 1.2, 0], photo2: [swing(.17, 1.4, 1.5), 2.2, 1.2, 0], photo3: [swing(.17, 1.4, 1.5), 2.2, 1.2, 0], umbrella: [sway(.10, 1.2, 1.4), 2.4, -.2, 1], headphones: [swing(.07, 2.8, 2.6), 1.4, -1, 1], gift: [rattle(.055, .9), 1, -1, 1], exit: [swing(.05, 2, 2.4), 1.2, 1, 0],
};
// 桌上有模型的东西：编号，和怎么动。编号要和 move 的顺序对上，0 是不动的
const PROPS = ["", "ramen", "cat", "dragon", "bonsai", "mouse", "piece0", "piece1", "piece2", "piece3"];
const JUMPS = { ramen: hop(.020, 2), cat: swing(.15, 2, 2.2), dragon: swing(.15, 2, 2.2), bonsai: rattle(.035, .8), mouse: t => (t > .5 ? {} : { slide: -.014 * Math.sin(t / .5 * Math.PI) }), piece0: hop(.050, 2, .34), piece1: hop(.064, 2, .34, .07), piece2: hop(.044, 2, .34, .13), piece3: hop(.056, 2, .34, .19) };
// 大块的、稀疏的东西垫底：先看有没有点到别的，都没有才轮到它们
const LAST = ["nook", "duvet", "door", "floor", "loop", "window", "fairy", "rack", "vine0", "vine1"];
// 会照到四周的灯：[位置, 照多远, 关了以后剩多少]。照多远给三个数的是方的一块。moonlight 反过来：床龛关了灯，月亮灯那一圈还亮着
const LAMPS = {
  star: [[-1.375, 1.273, 2.005], .17, [.10, .09, .14]], moon: [[-1.13, 1.25, 4.965], .30, [.10, .11, .18]], lamp: [[-.904, 1.225, -.04], .26, [.03, .03, .04]], pool: [[-.72, .78, .12], .42, [.42, .55, .80]],
  nook: [[-.44, 1.035, 4.52], [1.05, .64, .62], [.10, .10, .15]], moonlight: [[-1.13, 1.25, 4.965], .25, [9, 8.4, 5.4]], sign: [[1.735, 1.868, .4], .15, [.05, .05, .05]],
  bulbs: [[-.44, 1.445, 5.02], [.86, .075, .06], [0, 0, 0], 3],
};
// 立在光幕里的几样。编号从 1 数，stage.js 的 uGone 用
const LIT_UP = ["", "headphones", "gift", "plant"];
const IDLE = ["paw", "paw2", "plush", "gift", "ramen", "cat", "dragon", "planter", "plant", "slippers", "photo1", "figure", "headphones", "star", "succulent0", "succulent1", "vine0", "vine1"];

// 玩偶睁开的眼睛
const EYES = shared => world(LIT + /* glsl */ `
uniform float uOpen, uSlit; uniform vec3 uHue;
void main() {
  vec2 p = (vUv - .5) * 2.;
  float a = smoothstep(1., .88, length(p / vec2(.82, .94 * max(uOpen, .06)))) * step(.02, uOpen);
  vec3 c = mix(vec3(.013, .010, .024), vec3(.24, .13, .50), smoothstep(.1, -.95, p.y));
  c = mix(c, vec3(.95, .88, 1.1), smoothstep(.30, .22, length(p - vec2(-.24, .34))) + smoothstep(.15, .09, length(p - vec2(.28, -.30))) * .7);
  o = vec4(dimmed(c, vec3(uRoom)) * uDim * a, a);
  float g = mix(smoothstep(.95, .1, length(p)), smoothstep(.98, .72, length(p / vec2(.82, .94))), uSlit), s = 1. - uSlit * smoothstep(1., .72, length(p / vec2(.20, .60)));
  if (uCut > 0.) o.rgb = (o.rgb + (blackout(c * .5 + uHue * g * (1. - .8 * uSlit), vW, 0.) + uHue * .27 * g * uCut) * a) * s;   // 猫的眼睛在手电里会反光，黑里也看得见一点。uSlit 是竖瞳，停电解谜里她借它看人的时候才有
}`, { ...shared, uOpen: { value: 0 }, uSlit: { value: 0 }, uHue: { value: V3(.30, .95, .62) } }, { ...MIX, depthTest: false });
// 地上发光的爪印：aAt 是位置和朝向，aBorn 是什么时候踩的
const PRINTS = () => {
  const m = world(/* glsl */ `
in float vAge;
void main() {
  vec2 p = (vUv - .5) * 2.4;
  float d = length((p + vec2(0., .22)) * vec2(1., 1.22)) - .40;
  for (int i = 0; i < 4; i++) { float s = i < 2 ? -1. : 1., k = i == 0 || i == 3 ? 1. : 0.; d = min(d, length((p - vec2(s * mix(.24, .64, k), mix(.56, .20, k))) * vec2(1.25, 1.)) - .19); }
  float on = smoothstep(0., .12, vAge) * smoothstep(6.5, 3., vAge);
  o = vec4(vec3(.42, .26, 1.) * (smoothstep(.03, -.03, d) * .55 + exp(-max(d, 0.) * 7.) * .10) * on * (1. + 2. * exp(-vAge * 5.)), 0.);
}`, { uTime: { value: 0 } }, ADD);
  m.vertexShader = `precision highp float; uniform mat4 viewMatrix, projectionMatrix; uniform float uTime; in vec3 position; in vec2 uv; in vec4 aAt; in float aBorn; out vec3 vW, vN; out vec2 vUv; out float vAge;
void main() { float c = cos(aAt.w + 3.14159), s = sin(aAt.w + 3.14159); vW = aAt.xyz + vec3(position.x * c + position.z * s, 0., position.z * c - position.x * s); vN = vec3(0.); vUv = uv; vAge = uTime - aBorn; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`;
  return m;
};

// ---- 点了以后。this 是下面的 Toys；n 是名字后面的数字，top 是这件东西的顶上，point 是点到的地方
const load = () => import("./blackout.js");        // 停电解谜。从这里引，打包时才不会把 3D 主程序拆成两个文件
const LEAFY = ["#6fae7a", "#9fc98a"], DOWN = ["#fff6ff", "#e2d8ff"], BINS = [0, 3, 2, 1, 2, 2, 0, 3]; // 每个收纳盒贴的标签：线材、手柄、信件、杂物
const ALIAS = { vine: "succulent", plant: "succulent", planter: "succulent", cushion: "pillow", starcushion: "pillow", duvet: "pillow", tablet: "speaker", headphones: "speaker", loop: "switch", lock: "door", stand: "umbrella", doormat: "umbrella", dragon: "cat" };
const TAPS = {
  // 左墙
  paw({ top }) { this.sound.meow(); this.sparks.burst("paw", top, { n: 5, wait: .10, v: [.10, .24, 0], wide: .09, size: .030, life: 1.4, colors: PINK, fall: .06, spin: .8 }); },
  star({ b }) {
    const on = this.flip("star");
    this.sound.chime(on ? 1 : .5);
    if (on) this.sparks.burst("star", V3(...b), { n: 9, v: [.18, .10, 0], wide: .26, size: .030, life: 1.1, colors: GOLD, spin: 2 });
  },
  globe() { this.globe.spin(); this.sound.sweep(500, 1500, .5, .05); },
  cube() { this.cube.twist(); },
  async camera() { // 闪一下，拍一张屋里的样子。每次换个方向
    this.sound.beep(1320, .06);
    await rest(260);
    this.sound.beep(1320, .06);
    await rest(260);
    this.sound.shutter();
    this.deeds.photo(this.stage.snapshot(...[[0, 0], [.55, .02], [Math.PI, 0], [Math.PI / 2, -.04]][this.shots++ % 4]));
    if (!this.calm) this.stage.flash = 1;
  },
  pad() { // 第一下凑近了开始玩，之后每一下都是跳
    const s = this.pad.tap();
    if (s === "start") { this.stage.lean(boxes.pad, 3.4); this.sound.coin(); } else if (s) this.sound.jump();
  },
  block() { this.sound.click(); }, // 印着图的摆设（亚克力砖、照片、灯牌）只晃一下，不跳去图库
  clock() { const p = this.stage.props; p.mode = (p.mode + 1) % 3; p.tick(); this.sound.beep(880); },
  switch() { this.wantDark = 1 - this.wantDark; this.sound.snap(); },
  rack() { this.busy = this.stage.props.rush = 1; this.sound.data(); },
  bin({ n, top }) {
    const kind = ["bolt", "heart", "mail", "star"][BINS[n]], colors = { mail: ["#fff6e6", "#ffd0e6"], bolt: GOLD }[kind] ?? PARTY;
    this.sound.rattle();
    this.sparks.burst(kind, top, { n: kind === "mail" ? 3 : 6, wait: .07, v: [.16, .42, 0], wide: .16, size: .045, life: 1.3, colors, fall: .7, spin: 2 });
  },
  succulent({ k, point }) { this.sound.rustle(); this.sparks.burst("petal", point, { n: k[0] === "s" ? 2 : 4, v: [.05, .02, 0], wide: .08, size: .020, life: 2, colors: LEAFY, fall: .22, drag: 2, spin: 2.4 }); },
  speaker({ k, top }) { this.deeds.music(k === "tablet"); this.sparks.burst("note", top, { n: 5, wait: .12, v: [.03, .22, 0], wide: .10, size: .042, life: 1.6, colors: NOTES, drag: .6, spin: .5 }); },
  // 床龛
  plush({ top }) { this.awake = AWAKE; this.sound.purr(); this.sparks.burst("heart", top, { n: 6, wait: .16, v: [0, .20, -.05], wide: .10, size: .046, life: 1.7, colors: PINK, drag: .6 }); },
  pillow({ point }) { this.sound.poof(); this.sparks.burst("feather", point, { n: 5, v: [0, .16, -.10], wide: .20, size: .036, life: 2.6, colors: DOWN, fall: .13, drag: 1.8, spin: 1.6 }); },
  moon() { this.sound.chime(this.flip("moon") ? .75 : .4); },
  nook() { this.flip("nook"); this.sound.snap(); },
  fairy() { this.bulbs.next(); this.sound.beep(1200, .05); },
  mug({ top }) { this.sound.beep(1900, .04); this.sparks.burst("puff", top, { n: 7, wait: .12, v: [0, .13, 0], wide: .03, size: .05, life: 1.8, colors: ["#e9dcff"], drag: .7, grow: 1.6, alpha: .42 }); },
  photo() { this.sound.click(); },
  // 门边和地上
  aircon() {
    this.degrees = this.degrees > 18 ? this.degrees - 1 : 26;
    this.air.say(this.degrees, 128, "#9fd8ff");
    this.breeze = 5;
    this.sound.beep(1560, .09);
    this.sound.sweep(300, 900, 2.4, .05, .4);
  },
  door({ k }) { // 敲敲门，或者直接按门锁
    if (k === "door") this.sound.knock();
    this.later(k === "door" ? 480 : 0, () => { this.lock.toggle(); this.sound.beep(this.lock.open ? 1320 : 740, .09); });
  },
  exit() { this.sound.beep(520, .08); },
  umbrella({ k }) { // 雨停了吗：伞、伞桶、门垫都能让雨停下来，再点又下
    const { city } = this.stage;
    if (k === "stand") this.nudge("umbrella");
    city.wantRain = 1 - city.wantRain;
    this.sound.rain(city.wantRain);
    if (this.lock.open === !!city.wantRain) this.lock.toggle(); // 雨停了，门也开了锁
    if (!city.wantRain) this.mat.say("雨停了", 230, "#8d7dff");
  },
  slippers() { this.sound.squeak(); },
  vacuum() { this.sound.beep(this.robot.toggle() ? 988 : 660, .12); },
  floor({ point }) { this.step(point); this.sound.pad(); },
  // 右墙
  gift({ top }) { // 晃一晃，喷彩纸，拆出一张今日运势
    const unfold = this.deeds.luck();   // 现在就去取，彩纸喷完正好摊开
    this.sound.rattle();
    this.later(this.calm ? 0 : 760, () => {
      this.sound.party();
      this.sparks.burst("paper", top, { n: 46, v: [-.25, .95, 0], wide: .62, size: .032, life: 2.4, colors: PARTY, fall: 1.15, drag: .9, spin: 7 });
      this.sparks.burst("star", top, { n: 8, v: [-.2, .7, 0], wide: .5, size: .04, life: 1.6, colors: GOLD, fall: .5, spin: 3 });
    });
    this.open(this.calm ? 0 : 1250, () => { const { opening } = this; unfold(() => opening === this.opening && this.onScreen("gift")); });
  },
  sign() { this.sound.beep(660, .1); this.flicker("sign"); this.open(480, () => this.deeds.gallery()); },
  figure({ point }) { this.sound.jump(); this.sparks.burst("star", point, { n: 7, v: [-.1, .12, 0], wide: .24, size: .036, life: 1.1, colors: PARTY, spin: 2 }); },
  hexes() { this.stage.recolor(); this.sound.chime(.9); },
  // 桌上和窗外
  ramen() { this.soup = 3; this.sound.slurp(); },
  cat() { this.sound.click(); },
  bonsai({ b: [x, y, z] }) { // 花瓣飞起来，慢慢落回苔藓上。贴着玻璃罩的外面转，看上去就是在里面飞
    const r = [...Array(60)].map(() => [Math.random() * TAU, Math.random(), .6 + Math.random()]), path = (p, t, i) => {
      const [a, h, s] = r[i], lift = Math.min(1, t * 1.8) * Math.exp(-Math.max(0, t - .7) * .42), q = a + t * (s * 3.2 * lift + .2);
      p.set(x + Math.cos(q) * .0945, y - .070 + lift * (.05 + h * .15) + Math.sin(t * 3 + i) * .004, z + Math.sin(q) * .0945);
    };
    this.sound.rustle();
    this.sparks.burst("petal", V3(x, y, z), { n: 60, size: .0135, life: 6.5, colors: ["#ffe6ec", "#ffc6d6", "#ffd8e2"], spin: 4, path });
  },
  lamp() { this.flip("pool", this.flip("lamp")); this.sound.snap(); },
  keyboard({ point }) { const i = this.keys.at(point); this.keys.press(i); this.sound.key(i); },
  mouse() { this.sound.key(3); },
  piece() { for (const i of [0, 1, 2, 3]) this.nudge("piece" + i); this.sound.pop(); this.open(620, () => this.deeds.project("puzzle")); },
  holo() { this.stage.holo.poke(); this.sound.chime(1.2); },
  window({ uv }) { this.stage.city.wipe(uv); if (!this.calm) this.stage.city.strike(); this.sound.thunder(); },
};

const GAMES = import.meta.glob("./games/*.js"); // 在屋里玩的小游戏，选中才下。从这里引，道理和上面的 blackout.js 一样

export class Toys {
  /** deeds：点了以后要网页去做的事（放歌、换台、摊开运势……），由 main.js 给 */
  constructor(stage, sound, deeds) {
    Object.assign(this, { stage, sound, deeds });
    this.group = new THREE.Group();
    this.calm = stage.calm;
    this.t = 0;
    this.acts = new Map();          // 正在动的底图物件 → 占着第几个槽
    this.jumps = new Map();
    this.lamps = Object.fromEntries(Object.keys(LAMPS).map(k => [k, { on: true, v: 1 }]));
    Object.values(LAMPS).forEach(([p, r], i) => { stage.shared.uLampAt.value[i].set(...p, 0); stage.shared.uLampR.value[i].set(...(r.length ? r : [r, r, r]).map(v => 1 / v)); });
    this.dark = 0; this.wantDark = 0;
    this.hot = null; this.warm = 0;
    this.nextIdle = 9;
    this.degrees = 24;
    this.shots = this.soup = this.breeze = this.busy = 0;
    const { shared, player } = stage, add = (...m) => this.group.add(...m);

    this.sparks = new Sparks();
    this.sparks.off = this.calm;
    this.globe = new Globe(shared);
    this.cube = new Cube(shared);
    this.pad = new Pad();
    this.lock = new Lock();
    this.keys = new Keys(shared);
    this.bulbs = new Bulbs();
    this.robot = new Robot(stage);
    this.rack = traffic();
    this.air = new Words(spots.screens.aircon, stage.patch("back", [.075, .05], { shift: V3(.11, 0, 0) }), 200, 160, 3.6);
    this.mat = new Words(spots.screens.doormat, stage.patch("back", [.69, .23], { from: V3(0, 0, boxes.doormat[2] - .135), flat: V3(0, 0, 1), soft: .06 }), 1200, 732, .20);
    add(this.globe.mesh, this.cube.mesh, this.pad.mesh, this.lock.mesh, this.keys.mesh, this.bulbs.points, this.robot.group, this.rack, this.air.group, this.mat.group, this.sparks.points);
    if (player.songs.length) add((this.tablet = new Tablet(stage.monitor, player)).mesh);
    this.eyes = this.wake();
    add(this.eyes);
    this.desk = stage.patch("front", [.26, .20], { shift: V3(0, 0, .128), soft: .28 }); // 拼图块跳起来时，盖住桌上压出来的黑影
    this.desk.rotation.x = -Math.PI / 2; this.desk.position.set(.563, .7540, .296); this.desk.visible = false;
    add(this.desk);
    this.mark = this.prints();
    add(this.mark.mesh);

    // 点击范围
    const box = (k, [x, y, z, a, b, c], pad = .006) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry((a + pad) * 2, (b + pad) * 2, (c + pad) * 2), new THREE.MeshBasicMaterial({ visible: false }));
      m.position.set(x, y, z);
      m.name = "toy";
      m.userData = { k, last: LAST.includes(k) };
      add(m);
      return m;
    };
    this.targets = Object.fromEntries(Object.entries(boxes).filter(([k]) => !["hexes", "rug", "figure", "nook", "lampbase"].includes(k)).map(([k, b]) => [k, box(k, b)]));
    this.targets.hexes = box("hexes", boxes.hexes);
    this.targets.lampbase = box("lamp", boxes.lampbase, -.02);
    this.targets.floor = box("floor", [.1, -.05, 2.2, 1.6, .05, 1.8], 0);
    const [nx, ny, nz, na, nb] = boxes.nook; // 床龛外面一圈发光的框：上下左右四条
    for (const b of [[nx, ny + nb - .06, nz, na, .06, .06], [nx, ny - nb + .06, nz, na, .06, .06], [nx - na + .06, ny, nz, .06, nb, .06], [nx + na - .06, ny, nz, .06, nb, .06]]) box("nook", b);
    if (room.figure) this.targets.figure = box("figure", [room.figure.m[12], room.figure.m[13] + .13, room.figure.m[14], .06, .15, .11]);
    this.targets.holo = box("holo", [room.holo.c[0], room.holo.c[1] - .02, room.holo.c[2], .13, .12, .06]);
    stage.city.glass.name = "window";
    stage.city.glass.userData.last = true;
    this.group.updateMatrixWorld(true);
    stage.targets.push(...this.group.children.filter(m => m.name === "toy"), stage.city.glass);
    this.sort();
    this.relief();
  }

  /** 右墙的模型里，哪些三角形是立在光幕里的那几样：连在一起的面，整个落在谁的范围里就算谁的 */
  relief() {
    const m = this.stage.meshes.right, parts = this.blocks(m), id = new Float32Array(m.geometry.attributes.position.count);
    const owner = new Map([...parts.box].map(([r, b]) => [r, Math.max(0, LIT_UP.findIndex(k => k && [0, 1, 2].every(i => b.min.getComponent(i) > boxes[k][i] - boxes[k][i + 3] - .02 && b.max.getComponent(i) < boxes[k][i] + boxes[k][i + 3] + .02)))]));
    for (let i = 0; i < id.length; i++) id[i] = owner.get(parts.root(i));
    m.geometry.setAttribute("id", new THREE.BufferAttribute(id, 1));
  }

  /** 模型是合在一起存的：按连在一起的面拆开。root：第 i 个顶点属于哪一块，box：每一块的范围 */
  blocks(m) {
    const p = m.geometry.attributes.position, ix = m.geometry.index.array, n = p.count, up = Int32Array.from({ length: n }, (_, i) => i);
    const root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    for (let i = 0; i < ix.length; i += 3) { const a = root(ix[i]); up[root(ix[i + 1])] = a; up[root(ix[i + 2])] = a; }
    const box = new Map(), v = V3();
    for (let i = 0; i < n; i++) { const r = root(i); v.fromBufferAttribute(p, i).multiply(m.scale).add(m.position); if (!box.has(r)) box.set(r, new THREE.Box3()); box.get(r).expandByPoint(v); }
    return { root, box };
  }
  /** 桌上那层：每一块落在谁的范围里 */
  sort() {
    const m = this.stage.meshes.fg, n = m.geometry.attributes.position.count, id = new Float32Array(n), { root, box } = this.blocks(m);
    const owner = new Map([...box].map(([r, b]) => {
      const c = b.getCenter(V3());
      return [r, Math.max(0, PROPS.findIndex(k => k && [0, 1, 2].every(i => Math.abs(c.getComponent(i) - boxes[k][i]) < boxes[k][i + 3] + (k === "ramen" ? .045 : .012))))];
    }));
    for (let i = 0; i < n; i++) id[i] = owner.get(root(i));
    m.geometry.setAttribute("id", new THREE.BufferAttribute(id, 1));
    this.moves = m.material.uniforms.uMove.value;
    this.hotId = m.material.uniforms.uHotId;
  }

  // ---- 晃
  /** 让一样东西动起来，不带声音和后果 */
  nudge(k) {
    if (this.calm) return;
    if (JUMPS[k]) { this.jumps.set(k, 0); return; }
    if (k === "slippers") { // 两只一前一后地蹦
      const [x, y, z, , b] = boxes.slippers;
      for (const s of [1, -1]) this.bend("slipper" + s, [x + s * .067, y, z, .06, b, .13], [hop(.024, 2, .26, s > 0 ? 0 : .13), 1, -1, 0]);
      return;
    }
    if (k === "figure") { this.twirl = 0; return; }
    if (k === "vine0") { this.stage.vine?.push(); return; }
    if (MOVES[k]) this.bend(k, boxes[k], MOVES[k]);
  }
  /** 底图里的一样东西动起来。它要先在 room/props.py 里登记、渲染过，不然不动 */
  bend(k, [, , , a, b, c], [pose, dur, pivot, side]) {
    const { tOwn, tHid, uBendA, uBendE } = this.stage.shared, p = tOwn.value && tHid.value && room.props?.[k], used = [...this.acts.values()].map(v => v.i), i = this.acts.get(k)?.i ?? [0, 1, 2, 3].find(n => !used.includes(n));
    if (!p || i === undefined) return;
    const n = V3(p[0], p[1], p[2]).sub(EYE), L = n.length(), U = V3(-n.z, 0, n.x).normalize().cross(n.divideScalar(L));
    uBendA.value[i].set(n.x, n.y, n.z, L);
    uBendE.value[i].set(...p.slice(5));
    this.acts.set(k, { i, t: 0, pose, dur, w: p[3] * L, h: p[4] * L, pivot: pivot * (Math.abs(U.x) * a + Math.abs(U.y) * b + Math.abs(U.z) * c), side });
  }
  shake(dt) {
    const { uBendB: B, uBendC: C, uBendA: A, uBendD: D } = this.stage.shared;
    for (const [k, s] of this.acts) {
      s.t += dt;
      const end = s.t >= s.dur, { turn = 0, lean = 0, up = 0, sx = 1, sy = 1 } = end ? {} : s.pose(s.t), q = smoothstep(s.dur - s.t, 0, .25), c = Math.cos(s.tilt = turn * q), n = Math.sin(turn * q);
      B.value[s.i].set(s.w, s.h, s.pivot, -up);
      C.value[s.i].set(c / sx - 1, -n / sy, n / sx + lean * q, c / sy - 1);
      D.value[s.i] = s.side;
      if (end) { A.value[s.i].w = 0; this.acts.delete(k); }
    }
    this.stage.shared.uGone.value.fromArray([...this.acts.keys(), "", "", "", ""].map(k => Math.max(0, LIT_UP.indexOf(k))));
    this.desk.visible = this.jumps.has("piece0");
    if (this.desk.visible) { const t = this.jumps.get("piece0"); this.desk.material.uniforms.uAlpha.value = smoothstep(t, .02, .10) * smoothstep(1.0 - t, .10, .24); }
    for (const [k, t0] of this.jumps) {
      const t = t0 + dt, [x, y, z, , b] = boxes[k], { turn = 0, up = 0, sx = 1, sy = 1, slide = 0 } = JUMPS[k](t), m = this.moves[PROPS.indexOf(k)];
      if (t > 2) { m.identity(); this.jumps.delete(k); continue; }
      this.jumps.set(k, t);
      m.makeTranslation(x, y - b + up, z + slide).multiply(new THREE.Matrix4().makeRotationZ(-turn)).multiply(new THREE.Matrix4().makeScale(sx, sy, sx)).multiply(new THREE.Matrix4().makeTranslation(-x, b - y, -z));
    }
  }

  // ---- 灯
  flip(k, on = !this.lamps[k].on) { this.lamps[k].on = on; return on; }
  /** 接触不良似的闪几下 */
  async flicker(k, n = 5) { if (this.calm) return; for (let i = 0; i < n; i++) { this.lamps[k].on = i % 2 === 1; await rest(40 + Math.random() * 90); } this.lamps[k].on = true; }

  /** 小猫玩偶醒着的时候：闭着的眼睛用旁边的毛盖住，再画上睁开的 */
  wake() {
    const g = new THREE.Group(), [x, y, z] = boxes.plush, out = EYE.clone().sub(V3(x, y, z)).setY(0).normalize();
    g.position.set(x, y, z);
    this.lids = []; this.pupils = []; this.out = out;
    for (const e of spots.eyes) {
      const p = V3(...e).addScaledVector(out, .006).sub(g.position), look = new THREE.Object3D(), cover = this.stage.patch("back", [.066, .040], { shift: V3(0, .040, 0), depth: false, soft: .30 });
      look.position.copy(p); look.lookAt(p.clone().add(out));
      const eye = new THREE.Mesh(new THREE.PlaneGeometry(.030, .034), EYES(this.stage.shared));
      eye.renderOrder = -1;
      cover.quaternion.copy(look.quaternion); cover.position.copy(p);
      eye.quaternion.copy(look.quaternion); eye.position.copy(p).addScaledVector(out, .001);
      g.add(cover, eye);
      this.lids.push(cover.material.uniforms.uAlpha, eye.material.uniforms.uOpen); this.pupils.push(eye);
    }
    g.visible = false;
    this.awake = 0;
    return g;
  }

  /** 地上的爪印：踩过的地方亮一会儿 */
  prints() {
    const N = 24, g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(.17, .17).rotateX(-Math.PI / 2);
    g.index = q.index; g.setAttribute("position", q.attributes.position); g.setAttribute("uv", q.attributes.uv);
    const at = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4), born = new THREE.InstancedBufferAttribute(new Float32Array(N).fill(-99), 1);
    g.setAttribute("aAt", at); g.setAttribute("aBorn", born);
    g.instanceCount = N;
    const mesh = new THREE.Mesh(g, PRINTS());
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    return { mesh, at, born, n: 0, N, last: null };
  }
  step(p) {
    const m = this.mark, i = m.n++ % m.N, d = m.last ? Math.atan2(p.x - m.last.x, p.z - m.last.z) : Math.random() * TAU;
    m.last = p.clone();
    m.at.setXYZW(i, p.x, .019, p.z, d); m.born.setX(i, this.t);
    m.at.needsUpdate = m.born.needsUpdate = true;
  }

  // ---- 指着
  hover(hit) {
    const k = hit?.k ?? null;
    if (k === "window") this.stage.city.wipe(hit.uv);
    this.hot = k && (!LAST.includes(k) || k.startsWith("vine")) ? k : null;
    return !!k && k !== "floor" && k !== "window";
  }

  // ---- 点
  tap({ k, point, uv }) {
    const b = boxes[k], name = k.replace(/\d+$/, "");
    if (this.pry(k)) return;
    this.nextIdle = this.t + 9;
    this.forget();
    this.nudge(k);
    TAPS[ALIAS[name] ?? name]?.call(this, { k, n: +k.match(/\d+$/)?.[0], point, uv, b, top: b && V3(b[0], b[1] + b[4], b[2]) });
    this.stage.neko.tell("toy", { k: name, point, on: name !== "vacuum" || this.robot.on });
  }
  /** 门锁连着按五下，它当成有人在撬：封锁，停电（blackout.js）。第三下就先把那边的代码取来，到时候不用等 */
  pry(k) {
    if (k === "lock" && this.lock.alarm) { this.sound.buzz(); return true; }   // 已经红了，正等着停电
    const now = performance.now();
    this.pries = k === "lock" && now - this.pried < 1500 ? this.pries + 1 : +(k === "lock");
    this.pried = now;
    if (this.pries === 3) this.deeds.blackout(load, false);
    if (this.pries < 5) return false;
    this.pries = 0;
    this.deeds.blackout(load, true);
    return true;
  }
  /** 玩过的人多半还会再来，东西先在后台备好：按下去不用等，网页开久了、网站更新过也不怕旧文件没了 */
  arm() { let been = null; try { been = localStorage.getItem("blackout-seen"); } catch { /* 读不出就当没玩过 */ } if (been) this.deeds.blackout(load, false); }
  /** 按了门锁，可网页是旧的，刚刷新过：转到门锁那儿接着停电 */
  raid() { this.stage.lean(boxes.lock, 1); this.deeds.blackout(load, true); }
  game(name) { return GAMES[`./games/${name}.js`](); }
  later(ms, f) { setTimeout(f, ms); }
  /** 动作演完再打开图库、频道、运势。还没打开就点了别的，那就不打开了 */
  open(ms, f) { this.opening = setTimeout(f, ms); }
  forget() { clearTimeout(this.opening); this.opening = 0; }
  /** 一样东西这会儿在屏幕上的哪儿。已经转过身去了，就算在画面中间 */
  onScreen(k) { const p = V3(...boxes[k]).project(this.stage.camera); return p.z < 1 ? [(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight] : [innerWidth / 2, innerHeight / 2]; }

  key(code) { const i = this.keys.index(code); if (i >= 0) this.keys.press(i, false); }

  update(t, dt, px) {
    const { stage, sparks } = this, { shared: s, camera, look } = stage, on = 1 - Math.exp(-dt * 9);
    this.t = t;
    this.shake(dt);
    const front = camera.getWorldDirection(V3()), seen = (k, c = .62) => V3(...boxes[k]).sub(camera.position).normalize().dot(front) > c;

    // 灯
    Object.entries(this.lamps).forEach(([k, l], i) => {
      l.v += ((l.on ? 1 : 0) - l.v) * (k === "sign" ? .6 : on);
      const [, r, dim, kind = r.length ? 2 : 1] = LAMPS[k];
      s.uLampAt.value[i].w = l.v > .995 ? 0 : kind;
      s.uLampK.value[i].set(...dim).lerp(V3(1, 1, 1), l.v);
    });
    this.lamps.moonlight.on = this.lamps.nook.on || !this.lamps.moon.on;
    this.lamps.bulbs.on = !this.bulbs.mode; // 换了闪法，底图里一直亮着的那串就先灭掉
    this.dark += (this.wantDark - this.dark) * (1 - Math.exp(-dt * 12));
    s.uRoom.value = lerp(1, .11, this.dark);

    // 指着的东西亮一点
    const prop = this.hot ? PROPS.indexOf(this.hot) : -1, own = this.hot === "vine0" && !!stage.vine, want = this.hot && prop < 0 && !own ? 1 : 0;
    if (stage.vine) stage.vine.hot = own;
    this.hotId.value = prop > 0 ? prop : -1;
    if (want && this.lastHot !== this.hot) {
      this.lastHot = this.hot; this.warm = 0;
      const [x, y, z, a, b, c] = boxes[this.hot] ?? [0, 0, 0, 0, 0, 0], p = s.tOwn.value && room.props?.[this.hot], n = V3(...(p ? p.slice(0, 3) : [x, y, z])).sub(EYE), L = n.length(); n.divideScalar(L);
      const R = V3(-n.z, 0, n.x).normalize(), U = R.clone().cross(n);
      s.uHotA.value.set(n.x, n.y, n.z, L);
      if (p) s.uHotB.value.set(p[3] * L, p[4] * L, 0, 0);
      else s.uHotB.value.set(1 / ((Math.abs(R.x) * a + Math.abs(R.z) * c) * 1.25 + .01), 1 / ((Math.abs(U.x) * a + Math.abs(U.y) * b + Math.abs(U.z) * c) * 1.25 + .01), 0, 0);
      s.uHotC.value.set(...(p ? p.slice(5) : [0, 0, 0, 0]));
    }
    this.warm += (want - this.warm) * (1 - Math.exp(-dt * 14));
    s.uHotB.value.z = this.warm < .01 ? 0 : this.warm;
    if (!want && this.warm < .01) this.lastHot = null;

    this.globe.update(dt);
    if (this.cube.update(dt)) this.sound.tick();
    this.keys.update(dt);
    if (!this.calm) this.lock.wait(t);
    this.bulbs.update(t, dt, px);
    this.targets.vacuum.position.copy(this.robot.update(t, dt) ?? V3(boxes.vacuum[0], 0, boxes.vacuum[2])).y = .055;
    this.targets.vacuum.updateMatrixWorld();
    if (seen("pad")) { const said = this.pad.update(dt); if (said === "star") this.sound.coin(); else if (said === "over") { this.sound.buzz(); this.stage.neko.tell(this.pad.record ? "record" : "gameover"); } }
    if (this.tablet && seen("tablet")) this.tablet.update(dt);
    this.busy = Math.max(0, this.busy - dt * .4);
    this.rack.material.uniforms.uTime.value = t;
    this.rack.material.uniforms.uBusy.value = this.busy;

    // 热汤、冷风、醒着的猫、转圈的小人
    this.soup = Math.max(0, this.soup - dt);
    stage.props.steamy = Math.min(1, this.soup);
    this.breeze = Math.max(0, this.breeze - dt);
    if (this.breeze && !this.calm) {
      if (Math.random() < dt * 26) sparks.burst("streak", V3(boxes.aircon[0] + (Math.random() - .5) * .7, 2.03, 3.80), { v: [0, -.50, -.62], wide: .03, size: .26, life: 1.1, colors: ["#dcebff"], drag: .3, turn: Math.PI / 2, alpha: .32 });
      if (!this.acts.has("photos")) this.bend("photos", [-.605, 1.36, 5.014, .32, .10, .01], [q => ({ lean: .10 * Math.sin(q * 5.2) * Math.sin(Math.PI * q / 4.6) }), 4.6, 1, -1]);
      if (!this.acts.has("planter")) this.nudge("planter");
    }
    this.awake = Math.max(0, this.awake - dt);
    this.eyes.visible = this.awake > 0;
    if (this.eyes.visible) {
      const past = AWAKE - this.awake, act = this.acts.get("plush"), sy = act ? clamp(1 / (1 + s.uBendC.value[act.i].w), .7, 1.2) : 1; // 身子被压扁时眼睛也跟着
      this.lids.forEach((u, i) => { u.value = i % 2 ? smoothstep(this.awake, 0, .12) * smoothstep(past, .16, .30) : smoothstep(this.awake, 0, .10) * smoothstep(past, .1, .2); });
      this.eyes.scale.y = sy;
      this.eyes.quaternion.setFromAxisAngle(this.out, act?.tilt ?? 0);                    // 歪头的时候，眼睛绕着底下那一点一起转
      this.eyes.position.set(0, boxes.plush[4] * sy, 0).applyQuaternion(this.eyes.quaternion).add(V3(boxes.plush[0], boxes.plush[1] - boxes.plush[4], boxes.plush[2]));
    }
    if (this.twirl !== undefined && stage.gallery.figure) {
      this.twirl += dt / 1.1;
      const e = Math.min(1, this.twirl), f = stage.gallery.figure;
      f.rotation.y = TAU * (1 - (1 - e) ** 3);
      f.position.y = room.figure.h / 2 + .022 + Math.abs(Math.sin(e * Math.PI * 2)) * .07 * (1 - e);
      if (e >= 1) this.twirl = undefined;
    }

    // 门垫上的字、雨、爪印
    this.mat.fade(this.matOn ?? smoothstep(1 - stage.city.rain, .4, .9));
    this.mark.mesh.material.uniforms.uTime.value = t;
    this.mark.mesh.visible = t - Math.max(...this.mark.born.array) < 7;

    // 放歌时三个音箱偶尔飘出音符；玩偶睡着时冒 z；没人动的时候，看得见的东西自己动一下
    if (this.quiet) { sparks.update(dt, px); return; }   // 停电的时候，没人碰就谁也不许动
    if (stage.player.playing && Math.random() < dt * 1.1) {
      const [x, y, z] = [boxes.speaker1, boxes.speaker2, room.speaker.m.slice(12)][Math.floor(Math.random() * 3)];
      sparks.burst("note", V3(x, y + .08, z), { v: [0, .14, 0], wide: .05, size: .032, life: 2, colors: NOTES, drag: .3, alpha: .8 });
    }
    if (!this.awake && Math.random() < dt * .34 && seen("plush")) sparks.burst("z", V3(boxes.plush[0] + .10, boxes.plush[1] + .13, boxes.plush[2] - .08), { v: [.035, .10, 0], wide: .01, size: .034, life: 2.8, colors: ["#d8ccff"], drag: .2, alpha: .75, grow: .5 });
    if (look.held || look.aim || stage.gallery.on || stage.shelf?.now || this.hot) this.nextIdle = Math.max(this.nextIdle, t + 4);
    if (t > this.nextIdle && stage.started) {
      const near = IDLE.filter(k => boxes[k] && seen(k, .80));
      this.nextIdle = t + 5 + Math.random() * 6;
      if (near.length) this.nudge(near[Math.floor(Math.random() * near.length)]);
    }
    sparks.update(dt, px);
  }
}
