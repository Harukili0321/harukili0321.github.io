// 哪里变了：随便看，看好了点“关灯”，黑一秒，屋里变了一处，转着找出来。点错扣一颗心，三颗扣完，看撑了几轮。
// 前三轮只变眼前这面墙，再往后是整间屋子，第七轮起小东西也会不见，第十轮起一次变两处
import * as THREE from "three";
import room from "../room.json";
import spots from "../spots.json";
import "./spot.css";

const { boxes } = spots, HEARTS = 3, WALL = 3, ROOM = 6, ONE = 9, BLACK = 1000;
const V3 = (...a) => new THREE.Vector3(...a), any = a => a[Math.floor(Math.random() * a.length)], other = (n, not) => (not + 1 + Math.floor(Math.random() * (n - 1))) % n;
const memo = v => { try { return v ? localStorage.setItem("spot", v) : +localStorage.getItem("spot") || 0; } catch { return 0; } };
const HEART = '<svg viewBox="0 0 24 24"><path d="M12 21 2.6 11.4A5.6 5.6 0 0 1 11 4.2l1 1.1 1-1.1a5.6 5.6 0 0 1 8.4 7.2z"/></svg>';
const GONE = [() => ({ up: 9 }), Infinity, -1, 0];                                    // 抬到画面外面去，原来的地方是背后的样子
const BACK = [t => (t < .2 ? { up: .10 * (1 - t / .2) } : { up: .018 * Math.abs(Math.sin((t - .2) * 12)) * Math.exp(-(t - .2) * 6), sy: 1 - .10 * Math.exp(-(t - .2) * 9) }), .9, -1, 0];
const ELSEWHERE = [.17, .30, .55, .80];                                               // 扫地机器人能停在圈上的哪几处
const VAGUE = ["floor", "loop", "rug", "figure"];                                     // 大块的，点了不算作答；图库下面的小投影，她站过去就会熄，也不算
const BED = ["duvet", "plush", "pillow0", "pillow1", "cushion", "starcushion"];
const TINTS = [[.16, .14, 1], [.04, .72, .60], [.98, .20, .08], [.62, .58, .66]].map(c => V3(...c)); // 机箱灯和六边形灯的四套颜色平时各自慢慢变，这里每套只留一种，不然自己变了会被当成答案
const STAND = { bed: "shelf", backr: "corner" };                                      // 她平时坐在床上、站在门边，会挡住要找的东西，换一处待着

export default class Spot {
  constructor({ stage, sound }) { Object.assign(this, { stage, sound, timers: [], last: [], picked: [], phase: "look" }); }

  start() {
    const { stage } = this, { toys, city, props, monitor, neko } = stage, { robot, lamps, bulbs } = toys;
    this.before = {
      lamps: Object.fromEntries(["star", "moon", "lamp", "pool", "nook", "sign"].map(k => [k, lamps[k].on])), bulbs: bulbs.mode, flow: bulbs.u.uMode.value, scheme: stage.scheme, mode: props.mode, rain: city.wantRain, neon: stage.neonOn,
      open: toys.lock.open, dark: toys.wantDark, channel: monitor.index, focus: stage.wantFocus, robot: { on: robot.on, s: robot.s, v: robot.v }, art: monitor.tiles.map(t => t.art),
    };
    // 开着灯、站在桌前看得见整面墙；没人碰的时候谁也不许自己动，不然分不清是不是变了
    toys.forget();
    Object.assign(toys, { wantDark: 0, quiet: true, matOn: 0, breeze: 0, awake: 0 });
    Object.assign(robot, { on: false, hold: true, s: 0, v: 0 });
    for (const t of monitor.tiles) t.art = t.art.slice(0, 1);                           // 主页的格子平时自己轮播
    if (monitor.index) this.channel(0);
    stage.wantFocus = 0;
    neko.mind.later = [];
    const lights = ["uA", "uB", "uC"].map(k => stage.shared[k].value), tint = lights[1].clone();
    stage.rule = (t, dt) => { tint.lerp(TINTS[stage.scheme], this.phase === "dark" ? 1 : 1 - Math.exp(-dt * 4)); for (const v of lights) v.copy(tint); };
    this.kinds = this.all();
    this.draw();
    this.reset();
    const tick = () => {                                                                // 她站哪儿、圈画在哪儿，每帧跟一下
      this.raf = requestAnimationFrame(tick);
      neko.stay = null;
      const k = neko.want(stage.look.heading, innerWidth < innerHeight * 1.5);
      neko.stay = STAND[k] ?? k;
      if (this.aimed) this.circle(this.aimed);
    };
    tick();
  }

  stop() {
    const { stage, before: b, sound } = this;
    this.gone = true;
    this.timers.forEach(clearTimeout);
    cancelAnimationFrame(this.raf);
    this.ui?.remove();
    if (!b) return;
    const { toys, city, props, monitor, neko } = stage;
    stage.rule = null;
    this.sweep(true);
    for (const k in b.lamps) toys.flip(k, b.lamps[k]);
    toys.bulbs.mode = b.bulbs; toys.bulbs.u.uMode.value = b.flow;
    stage.scheme = b.scheme; stage.neonOn = b.neon;
    props.mode = b.mode; props.tick();
    this.swap(false);
    city.wantRain = b.rain; sound.rain(b.rain);                                         // 雨声要找到了才跟着变，可能和窗外对不上，一起放回去
    toys.lock.open = b.open; toys.lock.draw();
    Object.assign(toys, { wantDark: b.dark, quiet: false, matOn: undefined, nextIdle: toys.t + 9 });
    Object.assign(toys.robot, b.robot, { hold: false });
    monitor.tiles.forEach((t, i) => { t.art = b.art[i]; });
    this.channel(b.channel);
    stage.wantFocus = b.focus;
    neko.stay = null; neko.mind.was = null;                                             // 恢复原样不算屋里出了事，她不用有反应
  }

  // ---- 能变的
  /** tier：哪一档才出来（0 眼前这面墙，1 整间屋子，2 小东西）；hits：点到什么算数；boxes：在屋里哪儿，点到旁边一点也算；at：转过去给你看的时候看哪儿，不写就看 boxes；make 定好这回怎么变，返回的函数把它变过去（true）、变回来（false） */
  all() {
    const { stage } = this, { toys, city, props, monitor } = stage, { robot } = toys;
    const target = k => { const b = new THREE.Box3().setFromObject(stage.targets.find(o => o.name === k)), c = b.getCenter(V3()), h = b.getSize(V3()).multiplyScalar(.5); return [...c, ...h]; };
    const lamp = (k, tier, side, more = [], hits = []) => ({ k, tier, side, hits: [k, ...hits], boxes: [boxes[k]], make: () => { const on = toys.lamps[k].on; return v => { for (const n of [k, ...more]) toys.flip(n, on !== v); }; } });
    const gone = (k, side, box = boxes[k], hits = [k]) => ({ k, tier: 2, side, hits, boxes: [box], gone: true, make: () => v => this.vanish(k, box, v) });
    const slipper = s => { const [x, y, z, , b] = boxes.slippers; return gone("slipper" + s, "back", [x + s * .067, y, z, .06, b, .13], ["slippers"]); };
    const { c: [sx, sy, sz], w, h } = room.screen, shows = monitor.channels.map((c, i) => i).filter(i => monitor.channels[i].screen !== "projects"); // 项目频道要现下预告片，不等它
    return [
      { k: "screen", tier: 0, side: "front", hits: ["screen", "guide", "dial", "holo"], boxes: [[sx, sy, sz, w / 2, h / 2, .04]], make: () => { const a = monitor.index, b = any(shows.filter(i => i !== a)); return v => this.channel(v ? b : a); } },
      // 全息图浮在窗前，点窗户正中点到的是它，所以也算
      { k: "rain", tier: 0, side: "front", hits: ["window", "holo"], boxes: [], at: [-.25, 2, -1.25, .3, .3, .02], make: () => { const a = city.wantRain; return v => { city.wantRain = v ? 1 - a : a; }; } },
      { k: "neon", tier: 0, side: "front", hits: ["neon"], boxes: [target("neon")], make: () => { const on = stage.neonOn; return v => { stage.neonOn = on !== v; }; } },
      { k: "hexes", tier: 0, side: "right", hits: ["hexes", "pc"], boxes: [boxes.hexes], make: () => { const a = stage.scheme, b = other(4, a); return v => { stage.scheme = v ? b : a; }; } },
      { k: "cats", tier: 0, side: "front", hits: ["cat", "dragon"], boxes: [boxes.cat, boxes.dragon], make: () => { const a = !!this.swapped; return v => this.swap(a !== v); } },      // 两块立牌换了位置
      lamp("lamp", 0, "front", ["pool"]), lamp("star", 1, "left"), lamp("moon", 1, "back"), lamp("sign", 1, "right"), lamp("nook", 1, "back", [], BED),
      { k: "fairy", tier: 1, side: "back", hits: ["fairy"], boxes: [boxes.fairy], make: () => { const { bulbs } = toys, a = bulbs.mode, b = other(4, a); return v => { bulbs.mode = v ? b : a; if (bulbs.mode) bulbs.u.uMode.value = bulbs.mode; }; } },
      { k: "clock", tier: 1, side: "left", hits: ["clock"], boxes: [boxes.clock], make: () => { const a = props.mode, b = other(3, a); return v => { props.mode = v ? b : a; props.tick(); }; } },
      { k: "robot", tier: 1, side: "back", hits: ["vacuum"], boxes: [boxes.vacuum], make() { // 离开充电座，停在屋里别的地方，或者又回来了
        const a = robot.s, b = any([0, ...ELSEWHERE.map(k => k * robot.length)].filter(s => s !== a)), at = s => { const p = s ? robot.curve.getPointAt(s / robot.length) : { x: boxes.vacuum[0], z: boxes.vacuum[2] }; return [p.x, .05, p.z, .17, .05, .17]; };
        this.boxes = [at(b), at(a)];
        return v => { robot.s = v ? b : a; };
      } },
      { k: "lock", tier: 2, side: "back", hits: ["lock"], boxes: [boxes.lock], make: () => { const { lock } = toys, a = lock.open; return v => { lock.open = a !== v; lock.draw(); }; } },
      ...["paw", "block", "camera", "speaker1", "succulent0", "bin6"].map(k => gone(k, "left")), ...["headphones", "gift", "plant"].map(k => gone(k, "right")),
      ...["photo0", "photo1", "photo2", "photo3", "mug", "cushion", "starcushion", "plush", "umbrella", "planter", "exit"].map(k => gone(k, "back")), slipper(1), slipper(-1),
    ];
  }
  /** 显示器换台：旁边的频道牌、旋钮、全息图跟着换。频道名那几个字先不出，不然一亮灯就看见了 */
  channel(i) { const { stage } = this, { monitor, guide } = stage; monitor.tune(i, true); monitor.label = 0; guide.index = i; guide.draw(); stage.dial.show(i); stage.holo.show(monitor.holo); }
  swap(on) {
    const { toys } = this.stage, [a, b] = [boxes.cat, boxes.dragon], d = [b[0] - a[0], b[1] - b[4] - a[1] + a[4], b[2] - a[2]];
    this.swapped = on;
    for (const k of ["cat", "dragon"]) toys.jumps.delete(k);
    toys.moves[2].identity(); toys.moves[3].identity();
    if (on) { toys.moves[2].makeTranslation(...d); toys.moves[3].makeTranslation(...d.map(v => -v)); }
  }
  vanish(k, box, v) { if (v || this.stage.toys.acts.has(k)) this.stage.toys.bend(k, box, v ? GONE : BACK); }
  /** 还晃着的先停下来，把位置腾出来（同时只能动四样）。every：连不见了的也放回去 */
  sweep(every) { const { toys, shared } = this.stage; toys.acts.forEach((a, k) => { if (every || a.dur !== Infinity) { shared.uBendA.value[a.i].w = 0; toys.acts.delete(k); } }); }

  /** 这一轮变哪几样 */
  deal() {
    const { stage, round } = this, { shared, toys } = stage, most = round > ROOM ? 2 : round > WALL ? 1 : 0, picked = [];
    const free = c => (c.side === "front" || stage.shown(c.side)) && (!c.gone || shared.tOwn.value && shared.tHid.value) && (toys.lamps.nook.on || !c.gone || c.side !== "back") && !picked.some(p => p.hits.some(h => c.hits.includes(h)));
    while (picked.length < (round > ONE ? 2 : 1)) {
      const list = this.kinds.filter(c => c.tier <= most && free(c)), fresh = list.filter(c => !this.last.includes(c.k)), tier = most && Math.random() > .25 ? 1 + Math.floor(Math.random() * most) : 0;
      const near = round > 1 ? [] : fresh.filter(c => c.k !== "rain" && [c.at ?? c.boxes[0]].some(b => { const q = this.area(b); return q && q[0] > 0 && q[2] < innerWidth && q[1] > 0 && q[3] < innerHeight; }));      // 第一轮就在画面里，不用转身，也别上来就考雨
      picked.push(any([near, fresh.filter(c => c.tier === tier), fresh, list].find(l => l.length)));
    }
    this.last = [...picked.map(c => c.k), ...this.last].slice(0, 5);
    return picked.map(c => ({ ...c, set: c.make(), boxes: c.boxes, found: false }));
  }

  // ---- 一轮
  reset() {
    this.round = 1; this.hearts = HEARTS;
    this.look();
  }
  look() { this.phase = "look"; this.picked = []; this.paint(); }
  async dark() {
    if (this.phase !== "look") return;
    this.phase = "dark"; this.paint();
    const { stage, sound } = this, { toys, city } = stage;
    this.ui.classList.add("black");
    sound.snap();
    stage.hover(null);
    const from = stage.time;
    await this.rest(160);
    if (this.gone) return;
    this.sweep();
    this.picked = this.deal();
    for (const c of this.picked) c.set(true);
    // 平时慢慢变的，趁黑一步到位。雨声、换台声都先不跟着变，听不出来
    for (const l of Object.values(toys.lamps)) l.v = l.on ? 1 : 0;
    toys.bulbs.u.uOn.value = toys.bulbs.mode ? 1 : 0;
    city.rain = city.wantRain;
    stage.neon = stage.neonOn ? 1 : 0;
    do await this.rest(BLACK - 160); while (!this.gone && stage.time - from < .5);       // 画面卡的时候多黑一会儿，等全息图换完
    if (this.gone) return;
    sound.snap();
    this.ui.classList.remove("black");
    this.phase = "find"; this.paint();
    stage.neko.mind.wear({ face: "think", secs: 3 }, true);
  }

  // ---- 指着、点
  pick(x, y) { const hit = this.stage.pick(x, y); return this.phase === "find" ? { ...hit, x, y } : hit; }
  named(hit) { return hit?.name === "guest" ? "window" : hit?.name === "toy" ? !VAGUE.includes(hit.k) && hit.k : ["screen", "guide", "dial", "pc", "neon"].includes(hit?.name) && hit.name; }
  hover(hit) {
    const k = this.phase === "find" && this.named(hit), ok = k && !this.picked.some(c => c.gone && !c.found && c.hits.includes(k));      // 不见了的那块地方，指着没有反应，免得露馅
    this.stage.hover(ok && hit.name === "toy" ? hit : null);
    return !!ok;
  }
  tap(hit) {
    if (this.phase !== "find" || !hit) return;
    if (hit.name === "neko") { this.stage.neko.mind.wear({ face: "smile", move: "tilt" }, true); return; }
    const k = this.named(hit), left = this.picked.filter(c => !c.found), { x, y } = hit, pad = matchMedia("(pointer: coarse)").matches ? 20 : 8;
    const c = left.find(c => c.hits.includes(k)) ?? left.find(c => c.boxes.some(b => { const q = this.area(b); return q && x > q[0] - pad && x < q[2] + pad && y > q[1] - pad && y < q[3] + pad; }));
    if (c) this.right(c, x, y); else if (k) this.wrong(x, y);
  }
  key(e) {
    if (![" ", "Enter"].includes(e.key) || e.target.closest?.("button")) return false;
    if (!e.repeat) this.next();
    return true;
  }
  next() { if (this.phase === "look") this.dark(); else if (this.phase === "over") { this.stage.unzoom(); this.stage.look.face(0); this.sound.click(); this.reset(); } }

  right(c, x, y) {
    const { stage, sound } = this, [bx, by, bz] = c.at ?? c.boxes[0];
    c.found = true;
    this.stamp("yes", x, y);
    sound.chime(1);
    if (c.k === "rain") sound.rain(stage.city.wantRain);
    if (c.gone) { c.set(false); sound.pop(); }
    stage.toys.sparks.burst("star", V3(bx, by, bz), { n: 9, v: [0, .14, 0], wide: .24, size: .034, life: 1.1, colors: ["#ffe07a", "#fff3c4", "#ff9fd0"], spin: 2 });
    stage.neko.mind.wear({ face: "star", move: "bounce", fx: "spark" }, true);
    if (this.picked.every(c => c.found)) {
      this.phase = "won"; this.paint();
      this.later(900, () => { this.round++; this.look(); });
    } else this.paint();
  }
  wrong(x, y) {
    const { stage, sound } = this;
    this.hearts--;
    this.stamp("no", x, y);
    sound.buzz();
    stage.neko.mind.wear({ face: "pout", move: "shake", fx: "sweat" }, true);
    if (this.hearts) { this.paint(); return; }
    this.phase = "tell"; this.paint();
    this.later(700, () => this.over());
  }
  /** 把没找到的亮出来：转过去，圈住，变回去再变过来 */
  async over() {
    const { stage } = this, { look, camera } = stage;
    stage.hover(null);
    for (const c of this.picked.filter(c => !c.found)) {
      const at = c.at ?? c.boxes[0], [x, y, z] = at, d = V3(x, y, z).sub(camera.position);
      stage.unzoom();
      look.take(Math.atan2(d.x, -d.z), THREE.MathUtils.clamp(Math.atan2(d.y, Math.hypot(d.x, d.z)), -.8, .4));
      await this.rest(1000);
      if (this.gone) return;
      this.aimed = at;
      this.ui.classList.add("aimed");
      for (const v of [false, true, false]) { c.set(v); await this.rest(v ? 700 : 900); if (this.gone) return; }
      this.ui.classList.remove("aimed");
      this.aimed = null;
    }
    const n = this.round - 1, best = memo();
    this.record = n > best;
    if (this.record) memo(n);
    this.best = Math.max(n, best);
    this.phase = "over"; this.paint();
    if (this.record) this.sound.party(); else this.sound.chime(.5);
    stage.neko.mind.wear(this.record ? { face: "star", secs: 4, move: "bounce", fx: "flower" } : { face: "smile", secs: 4, move: "nod" }, true);
  }

  // ---- 界面
  draw() {
    this.ui = Object.assign(document.createElement("div"), { id: "spot", innerHTML: `<div class="veil"></div><i class="ring"></i><div class="bar"><span role="img">${HEART.repeat(HEARTS)}</span><b role="status"></b></div>
<div class="foot"><div class="slots"></div><h2></h2><p></p><button class="go"></button></div>` });
    document.body.append(this.ui);
    const $ = s => this.ui.querySelector(s);
    this.$ = { hearts: $(".bar span"), round: $("b"), slots: $(".slots"), title: $("h2"), best: $("p"), go: $(".go"), ring: $(".ring") };
    this.$.go.addEventListener("click", () => this.next());
  }
  paint() {
    const { $, phase, round, hearts } = this, over = phase === "over", first = phase === "look" && round === 1;
    this.ui.dataset.phase = phase;
    [...$.hearts.children].forEach((h, i) => h.classList.toggle("off", i >= hearts));
    $.hearts.setAttribute("aria-label", `${hearts} 颗心`);
    $.round.textContent = `第 ${round} 轮`;
    $.title.textContent = over ? `撑了 ${round - 1} 轮` : first ? "哪里变了" : "";
    $.best.textContent = over && this.best ? (this.record ? "新纪录" : `最高 ${this.best} 轮`) : "";
    $.go.textContent = over ? "再来" : "关灯";
    $.go.hidden = !over && phase !== "look";
    $.slots.replaceChildren(...(["find", "won"].includes(phase) ? this.picked.map(c => Object.assign(document.createElement("i"), { className: c.found ? "yes" : "", textContent: c.found ? "" : "?" })) : []));
  }
  /** 屋里的一块，这会儿在屏幕上占哪儿：左、上、右、下。不在前面就没有 */
  area([x, y, z, a, b, c]) {
    const p = V3(), q = [Infinity, Infinity, -Infinity, -Infinity], { camera } = this.stage;
    for (let i = 0; i < 8; i++) {
      p.set(x + (i & 1 ? a : -a), y + (i & 2 ? b : -b), z + (i & 4 ? c : -c)).project(camera);
      if (p.z > 1) return null;
      const u = (p.x + 1) / 2 * innerWidth, v = (1 - p.y) / 2 * innerHeight;
      q[0] = Math.min(q[0], u); q[1] = Math.min(q[1], v); q[2] = Math.max(q[2], u); q[3] = Math.max(q[3], v);
    }
    return q;
  }
  circle(box) {
    const q = this.area(box), { style } = this.$.ring;
    if (!q) { style.display = "none"; return; }
    const r = Math.max(34, Math.hypot(q[2] - q[0], q[3] - q[1]) / 2 + 8);
    Object.assign(style, { display: "", left: `${(q[0] + q[2]) / 2 - r}px`, top: `${(q[1] + q[3]) / 2 - r}px`, width: `${r * 2}px`, height: `${r * 2}px` });
  }
  /** 点的那一下，对了是个圈，错了是个叉 */
  stamp(kind, x, y) {
    const m = Object.assign(document.createElement("i"), { className: `stamp ${kind}` });
    Object.assign(m.style, { left: `${x}px`, top: `${y}px` });
    m.addEventListener("animationend", () => m.remove());
    this.ui.append(m);
  }
  later(ms, f) { this.timers.push(setTimeout(() => { if (!this.gone) f(); }, ms)); }
  rest(ms) { return new Promise(ok => { setTimeout(ok, ms); }); }
}
