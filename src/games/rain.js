// 雨滴赛跑：窗上挂着五滴雨，点一滴押它先滑到底。手指在玻璃上擦一道，擦过的地方滑得快，但没有小水珠可吃。怎么滑在 rain/sim.js，这里管画面、手指和输赢
import "./rain.css";
import * as THREE from "three";
import { canvas, FONT, MIX, texOf, world } from "../gl.js";
import room from "../room.json";
import { CELL, FINGER, LANES, N, R0, Race, TRACK } from "./rain/sim.js";

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const { wide: WIDE, high: HIGH } = TRACK, X = -.60, Y = 2.20, Z = room.glass[0][2] + .009;   // 比赛的这块玻璃的左上角在屋里哪儿。左边那扇窗，横梁以下、显示器以上
const REACH = .32;                                     // 一道最长擦多远
const TONES = [[1, .10, .40], [.05, .80, 1], [1, .50, .05], [.16, 1, .32], [.46, .20, 1]];   // 五滴各映着一种霓虹的颜色
const SAVE = "rain", FAT = .0102;                      // FAT：小水珠贴图里 1 是多大
const PX = 768 / WIDE;

const PANE = /* glsl */ `
uniform sampler2D tCity, tClear, tBead;
uniform vec3 uCam, uAir, uTone[${N}];
uniform vec4 uRect, uDrop[${N}], uRing, uTip;          // uDrop：x、y、多大、拉多长。uRing：押的是哪一滴。uTip：示范用的指尖
uniform vec2 uGrid;
uniform float uTime, uLod, uDim, uOn, uSeed, uInk;     // uInk：雾上写着字，字要黑一点才看得清

/** 水珠里倒映着外面。n：在水珠里的哪儿，边上长度是 1，y 往下 */
vec3 lens(vec2 uv, vec2 n) {
  float l = dot(n, n);
  vec3 c = textureLod(tCity, uv - vec2(n.x, -n.y) * .15, 2.2 + uLod).rgb * (1.30 - .85 * l) + textureLod(tCity, uv + vec2(0., .06), 4.5 + uLod).rgb * (.22 + .30 * max(n.y, 0.));
  return c + (1. - smoothstep(.02, .34, length(n - vec2(-.34, -.44)))) * (vec3(.30, .42, .48) + uAir * .4);
}
void main() {
  vec2 p = vec2(vUv.x * ${WIDE.toFixed(3)}, (1. - vUv.y) * ${HIGH.toFixed(3)}), t = vW.xy - uCam.xy;
  vec2 uv = (t / (uCam.z - vW.z) - uRect.xy) / uRect.zw;
  float w = smoothstep(.14, .72, texture(tClear, vUv).r), px = fwidth(p.y);

  // 玻璃上的雾；擦过的、雨滴走过的地方看得清外面
  float mist = mix(.62 + .34 * fbm(p * vec2(5., 4.) + uSeed), .95, uInk) * (1. - w);
  vec3 c = mix(textureLod(tCity, uv, .4 + uLod * .5).rgb, textureLod(tCity, uv, 4.8 + uLod).rgb * .92 + vec3(.034, .052, .064) + uAir * .10, mist);
  c *= 1. - w * (.12 + .62 * uInk);
  vec2 g = mat2(.8, .6, -.6, .8) * p / .0092, id = floor(g), r = hash22(id + uSeed);   // 细细的水汽，只是好看
  float speck = 1. - smoothstep(.05, .10 + .14 * r.x, length(fract(g) - .5 - (r - .5) * .74));
  c += speck * step(.62, hash2(id + 3.1)) * (1. - w) * (textureLod(tCity, uv, 4. + uLod).rgb * .20 + vec3(.006, .010, .012));
  c += w * (1. - w) * 4. * (vec3(.016, .036, .044) + uAir * .08);   // 痕迹边上堆着一点水

  // 能吃的小水珠，一格一颗
  ivec2 at = ivec2(floor(p / ${CELL.toFixed(4)}));
  vec4 b = texelFetch(tBead, clamp(at, ivec2(0), ivec2(uGrid) - 1), 0);
  float br = b.z * ${FAT.toFixed(4)};
  if (br > .0008) {
    vec2 n = (p - (vec2(at) + b.xy) * ${CELL.toFixed(4)}) / br;
    float l = length(n), e = px / br + .04;
    if (l < 1. + e) c = mix(c, lens(uv, n) * 1.12, 1. - smoothstep(1. - e, 1. + e, l));
  }

  // 五滴雨，靠近了会连成一滴
  float d = 1e3, sum = 0., k = .011; vec2 n = vec2(0.); vec3 tone = vec3(0.), halo = vec3(0.);
  for (int i = 0; i < ${N}; i++) {
    vec4 D = uDrop[i];
    if (D.z < .0005) continue;
    vec2 q = p - D.xy;
    if (q.y < 0.) q *= vec2(1. + .55 * D.w * smoothstep(0., 2.2, -q.y / D.z), 1. - .46 * D.w);   // 滑起来上面拖尖
    float s = length(q) - D.z, h = max(k - abs(s - d), 0.) / k, f = exp(-clamp(s / D.z, -1., 6.) * 3.);
    d = min(s, d) - h * h * k * .25;
    n += q / D.z * f; tone += uTone[i] * f; sum += f;
    halo += uTone[i] * exp(-max(s, 0.) * 62.) * step(0., s);
  }
  c += halo * .10 * (.35 + mist);
  if (sum > 0.) {
    n /= sum; tone /= sum;
    float e = max(px, .0004), a = 1. - smoothstep(-e, e, d), l = min(1., length(n));
    vec3 in1 = lens(uv, n) * .75 + tone * (.09 + .62 * l * l * l + .55 * smoothstep(.15, 1., n.y) * l);
    in1 *= mix(vec3(1.), tone * 1.05 + .12, min(1., uAir.g * 1.2));   // 白天外面亮，颜色浓一点才认得出
    c = mix(c * (1. - .35 * (1. - smoothstep(0., .006, d))), in1, a);
  }

  // 押的那滴套着一圈光
  if (uRing.w > 0.) {
    vec2 q = p - uRing.xy; float s = abs(length(q) - uRing.z), turn = atan(q.y, q.x) * 3. + uTime * 2.;
    c += vec3(.72, .58, 1.) * uRing.w * ((1. - smoothstep(.0010, .0026, s)) * (.45 + .9 * smoothstep(-.2, .35, sin(turn))) + exp(-s * 190.) * .22);
  }
  if (uTip.w > 0.) { float s = length(p - uTip.xy) / uTip.z; c += vec3(.8, .75, 1.) * uTip.w * ((1. - smoothstep(.0, 1., s)) * .30 + (1. - smoothstep(.0, .10, abs(s - .86))) * .35); }
  o = vec4(c * uDim * uOn, uOn);
}`;

export default class Rain {
  still = true;

  constructor({ stage, sound }) {
    Object.assign(this, { stage, sound, state: "in", t: 0, streak: 0, best: 0, taught: false, hot: -1, spot: 0, on: 0, bet: -1 });
    try { Object.assign(this, JSON.parse(localStorage.getItem(SAVE))); } catch { /* 读不出就从头来 */ }
  }
  save() { try { localStorage.setItem(SAVE, JSON.stringify({ best: this.best, taught: this.taught })); } catch { /* 不让存就算了 */ } }

  async start() {
    const { stage, sound } = this, { city } = stage, G = city.glass.material.uniforms;
    this.before = { rain: city.wantRain, sound: sound.on, wet: sound.wet, holo: stage.holo.group.visible };
    this.sheet = canvas(768, Math.round(HIGH * PX));
    this.pen = this.sheet.getContext("2d");
    this.pen.lineCap = this.pen.lineJoin = "round";
    this.clear = texOf(this.sheet);
    this.u = {
      tCity: G.tCity, uCam: G.uCam, uAir: G.uAir, uRect: G.uRect, uLod: G.uLod, uDim: G.uDim, uTime: G.uTime, tClear: { value: this.clear }, tBead: { value: null }, uGrid: { value: new THREE.Vector2() },
      uDrop: { value: [...Array(N)].map(() => new THREE.Vector4()) }, uTone: { value: TONES.map(c => new THREE.Vector3(...c)) }, uRing: { value: new THREE.Vector4() }, uTip: { value: new THREE.Vector4() }, uOn: { value: 0 }, uSeed: { value: 0 }, uInk: { value: 0 },
    };
    this.pane = new THREE.Mesh(new THREE.PlaneGeometry(WIDE, HIGH), world(PANE, this.u, MIX));
    this.pane.position.set(X + WIDE / 2, Y - HIGH / 2, Z);
    this.pane.renderOrder = -3;                        // 先画它，屋里别的半透明的东西都在它前面
    this.ui = Object.assign(document.createElement("div"), { id: "rain", innerHTML: `<p role="status"><span>连胜<b></b></span><span>最长<b></b></span></p>` });
    document.body.append(this.ui);
    this.score();

    this.fit();
    addEventListener("resize", this.onsize = () => this.fit());
    if (!sound.on) sound.toggle(true);
    city.wantRain = 1;                                 // 停着的雨先下起来
    if (!sound.wet) sound.rain(1);
    stage.holo.group.visible = false;                  // 显示器上方的投影正好挡在窗前
    this.round();
    stage.rule = (t, dt) => this.tick(Math.min(dt, .05));
    await Promise.all([stage.compile(this.pane), Promise.race([document.fonts.load(`48px ${FONT}`, "押中了没连胜最长"), new Promise(r => setTimeout(r, 2500))]).catch(() => {})]);
    if (this.gone) return;
    stage.scene.add(this.pane);
    this.state = "hang";
  }

  stop() {
    this.gone = true;
    const { stage, sound, before: b } = this, { city } = stage;
    if (!b) return;
    removeEventListener("resize", this.onsize);
    stage.rule = null;
    stage.scene.remove(this.pane);
    this.pane.geometry.dispose(); this.pane.material.dispose(); this.clear.dispose(); this.u.tBead.value?.dispose();
    this.ui.remove();
    stage.holo.group.visible = b.holo;
    city.wantRain = b.rain;
    if (!b.wet) sound.rain(0);
    if (!b.sound) sound.toggle(false);
  }

  // ---- 镜头
  /** 凑到窗前：整块玻璃都在画面里 */
  fit() { this.tall = innerWidth < innerHeight; this.aiming = 1.8; }
  aim() {
    const { stage } = this, a = innerWidth / innerHeight, far = 1.4 - Z, h = stage.base.h, lane = LANES[this.tall ? "tall" : "wide"], [w, tall] = this.tall ? [.86, .9] : [1.36, .94];
    stage.lean([X + (lane.lo + lane.hi) / 2, Y - .42, Z], Math.min(h * far / tall, h * a * far / w));
  }

  // ---- 一场
  round() {
    const race = this.race = new Race({ ...TRACK, ...LANES[this.tall ? "tall" : "wide"] }), { cols, rows } = race;
    this.bet = -1; this.age = 0; this.used = 0; this.auto = null; this.told = false; this.stroke = null;
    this.u.uSeed.value = Math.random() * 40;
    this.u.uGrid.value.set(cols, rows);
    this.u.tBead.value?.dispose();
    const t = this.u.tBead.value = new THREE.DataTexture(new Uint8Array(cols * rows * 4), cols, rows);
    t.magFilter = t.minFilter = THREE.NearestFilter;
    this.dots();
    for (const d of race.drops) { d.px = d.x; d.py = d.y; }
  }
  /** 小水珠的位置和大小写进贴图 */
  dots() {
    const { beads, cols } = this.race, t = this.u.tBead.value, a = t.image.data;
    beads.forEach((b, i) => { a[i * 4] = Math.round((b.x / CELL - i % cols) * 255); a[i * 4 + 1] = Math.round((b.y / CELL - Math.floor(i / cols)) * 255); a[i * 4 + 2] = Math.round(b.r / FAT * 255); a[i * 4 + 3] = 255; });
    t.needsUpdate = true;
  }

  /** 押第 i 滴 */
  choose(i) {
    if (this.state !== "hang" || this.age < .35) return;
    Object.assign(this, { bet: i, state: "run", age: 0 });
    this.sound.pop();
  }

  finish() {
    const { race, stage, sound } = this, w = race.winner, won = race.owner(this.bet) === w, { mind, mesh, calm } = stage.neko;
    this.state = "over"; this.age = 0; this.stroke = this.auto = null; this.won = won;
    this.streak = won ? this.streak + 1 : 0;
    if (this.streak > this.best) { this.best = this.streak; this.save(); }
    this.score(won);
    const p = new THREE.Vector3(X + w.x, Y - w.y, Z + .03), c = TONES[w.i].map(v => Math.round(255 * Math.min(1, v + .25)));
    stage.toys.sparks.burst(won ? "star" : "puff", p, { n: won ? 16 : 5, v: [0, .5, .1], wide: .5, size: won ? .042 : .09, life: won ? 1.5 : .9, colors: [`rgb(${c.join(" ")})`, `rgb(${c.join(" ")})`, "#ffffff"], fall: .8, spin: 3 });
    if (won) { sound.chime(1.2); if (!stage.calm) { stage.city.strike(); sound.thunder(); } } else if (sound.on) sound.glide(330, 300, 190, .5, .06);
    if (mesh.visible && !calm) mind.wear(won ? { face: "star", secs: 3, move: "bounce", fx: "spark" } : { face: "teary", secs: 2.4, move: "tilt", fx: "sweat" }, true);
  }

  score(up) {
    const [a, b] = this.ui.querySelectorAll("b");
    a.textContent = this.streak; b.textContent = this.best;
    this.ui.firstElementChild.classList.toggle("on", this.best > 0);
    if (up) { a.classList.remove("up"); void a.offsetWidth; a.classList.add("up"); }
  }

  // ---- 每一帧
  tick(dt) {
    const { race, u, sound } = this;
    this.t += dt; this.age += dt;
    if (this.aiming > 0) { this.aiming -= dt; this.aim(); }
    if (this.state !== "in") this.on = Math.min(1, this.on + dt * 1.4 * this.stage.city.rain);
    u.uOn.value = this.on;
    if (this.state === "run" && this.age > .5) race.step(dt); else if (this.state === "over") race.step(dt * .55);
    if (this.auto) this.swipe(dt);
    this.trace();
    if (race.fresh) { race.fresh = false; this.dots(); }
    for (const [what, d, size] of race.news.splice(0)) {
      if (this.state !== "run" || !sound.on) continue;
      const mine = race.owner(this.bet) === (d.into ?? d);
      if (what === "eat") sound.blip(1500 - size * 90000 + Math.random() * 160, .045, mine ? .05 : .014, "sine");
      else if (what === "join") sound.glide(260, 620, 480, .16, mine ? .12 : .05, "sine");
      else if (mine) sound.sweep(900, 2600, .3, .05, 1.4);
    }
    race.drops.forEach((d, i) => {
      const grow = this.state === "hang" || this.state === "in" ? smoothstep(this.age, .05 + i * .06, .5 + i * .06) : 1, out = this.state === "over" ? 1 - smoothstep(this.age, d === race.winner ? 1.5 : .5, 2.1) : 1;
      const r = (d.into ? d.was * (1 - d.gone) : d.r) * grow * out, idle = 1 + .035 * Math.sin(this.t * 3.1 + i * 1.9);
      u.uDrop.value[i].set(d.x, d.y, d.wait > 0 || this.state === "hang" ? r * idle : r, lerp(u.uDrop.value[i].w, clamp(d.v / .085, .12, 1), 1 - Math.exp(-dt * 8)));
    });
    this.halo(dt);
    this.hint(dt);
    if (race.done && this.state === "run") this.finish();
    if (this.state === "over" && this.age > .42) this.write();
    u.uInk.value = clamp(u.uInk.value + (this.told ? dt * 5 : -dt * 3), 0, 1);
    if (this.state === "over" && this.age > 2.6) { this.state = "wipe"; this.age = 0; }
    if (this.state === "wipe") { this.fog(dt * 5); if (this.age > .6) { this.fog(9); this.state = "hang"; this.round(); } }
  }

  /** 雨滴走过的地方，雾没了 */
  trace() {
    const c = this.pen;
    if (this.state !== "run") return;
    c.strokeStyle = "rgb(255 255 255 / .9)";
    for (const d of this.race.drops) {
      if (d.into || Math.hypot(d.x - d.px, d.y - d.py) < .0012) continue;
      c.lineWidth = d.r * 1.35 * PX;
      c.beginPath(); c.moveTo(d.px * PX, d.py * PX); c.lineTo(d.x * PX, d.y * PX); c.stroke();
      d.px = d.x; d.py = d.y;
      this.clear.needsUpdate = true;
    }
  }
  /** 雾蒙回去，k 是蒙多少 */
  fog(k) { const c = this.pen; c.fillStyle = `rgb(0 0 0 / ${Math.min(1, k)})`; c.fillRect(0, 0, this.sheet.width, this.sheet.height); this.clear.needsUpdate = true; }
  /** 输赢写在雾上，像手指写的 */
  write() {
    if (this.told) return;
    this.told = true;
    const c = this.pen, lane = LANES[this.tall ? "tall" : "wide"];
    this.fog(1);
    c.save();
    c.font = `${Math.round((this.tall ? .20 : .23) * PX)}px ${FONT}`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "#fff"; c.shadowColor = "rgb(255 255 255 / .5)"; c.shadowBlur = 4;
    c.fillText(this.won ? "押中了" : "没押中", (lane.lo + lane.hi) / 2 * PX, .43 * PX);
    c.restore();
  }

  /** 套在押的那滴上的光圈。还没押的时候挨个指过去，鼠标指着哪滴就停在哪滴 */
  halo(dt) {
    const { race, state } = this, R = this.u.uRing.value;
    if (state === "in" || state === "wipe" || state === "over" && this.age > .5) { R.w = Math.max(0, R.w - dt * 4); return; }
    if (state === "hang") this.spot = this.hot >= 0 ? this.hot : Math.floor(this.t * 1.6) % N;
    const d = race.owner(state === "hang" ? this.spot : this.bet);
    if (state === "hang" || R.w === 0) { this.ringAt = d; this.slide = 1; } else if (this.ringAt !== d) { this.ringAt = d; this.slide = 0; this.from = [R.x, R.y]; }   // 押的那滴被吃掉了，光圈滑到吃它的那滴上
    const k = smoothstep(this.slide = Math.min(1, this.slide + dt * 4), 0, 1), [x, y] = k < 1 ? this.from : [0, 0];
    R.x = lerp(x, d.x, k); R.y = lerp(y, d.y, k);
    const beat = state === "hang" ? Math.sin((this.t * 1.6 % 1) * Math.PI) : 1, shut = state === "run" ? smoothstep(this.age, 0, .4) : 0;
    R.z = d.r * lerp(2.3, 1.75, shut);
    R.w = state === "hang" ? (this.age < .7 ? 0 : this.hot >= 0 ? .8 : .42 * beat) : 1;
  }

  /** 还不会擦的人：雨滴跑起来以后，一个指尖在押的那滴前面比划一下 */
  hint(dt) {
    const T = this.u.uTip.value, d = this.bet >= 0 && this.race.owner(this.bet);
    if (this.taught || this.state !== "run" || this.used || this.stroke || !d || d.y > .56) { T.w = Math.max(0, T.w - dt * 5); this.wave = 0; return; }
    if (this.age < 2.2) return;
    const q = (this.wave = (this.wave ?? 0) + dt / 1.5) % 1, k = smoothstep(q, .15, .8);
    if (this.wave > 4) { T.w = 0; return; }
    if (q < .1 || !T.w) this.tipAt = [d.x, d.y + .05];
    T.set(this.tipAt[0] + .05 * Math.sin(k * 2.4), this.tipAt[1] + .17 * k, FINGER * .95, smoothstep(q, 0, .15) * (1 - smoothstep(q, .82, 1)));
  }

  // ---- 手指
  /** 屏幕上这一点在玻璃上的哪儿；i 是离它最近、够得着的那滴 */
  pick(px, py) {
    const { stage, race } = this, { ray, camera } = stage;
    ray.setFromCamera(new THREE.Vector2(px / innerWidth * 2 - 1, 1 - py / innerHeight * 2), camera);
    const { origin: o, direction: v } = ray.ray, k = (Z - o.z) / v.z, x = o.x + v.x * k - X, y = Y - o.y - v.y * k;
    let i = -1, near = Math.max(R0 * 1.8, 36 * stage.angle * (1.4 - Z));
    if (this.state === "hang") for (const d of race.drops) { const far = Math.hypot(d.x - x, d.y - y); if (far < near) { near = far; i = d.i; } }
    return { x, y, i };
  }
  hover(hit) { this.hot = hit?.i ?? -1; return this.hot >= 0; }
  press(hit, px, py) {
    this.touched = true;
    if (this.state === "over" && this.age > .9) { this.state = "wipe"; this.age = 0; return true; }   // 点一下就直接开下一场
    if (hit.i >= 0) { this.choose(hit.i); return true; }
    if (["hang", "run"].includes(this.state) && !this.used && !this.race.done) { this.stroke = [hit.x, hit.y]; this.rub(hit.x, hit.y); }
    return true;
  }
  move(px, py) { if (this.stroke) { const { x, y } = this.pick(px, py); this.rub(x, y); } }
  lift() { if (!this.stroke) return; this.stroke = null; if (this.used < .02) { this.used = 0; this.race.wipe.length = 0; } else this.learn(); }   // 只碰了一下不算擦
  learn() { if (!this.taught) { this.taught = true; this.save(); } }

  /** 擦到 (x, y)。一场只有一道，擦够长就停 */
  rub(x, y) {
    const [ax, ay] = this.stroke, far = Math.hypot(x - ax, y - ay), k = far ? Math.min(1, (REACH - this.used) / far) : 1, c = this.pen;
    if (far && far < .004) return;
    x = ax + (x - ax) * k; y = ay + (y - ay) * k;
    this.used += far * k;
    if (far) {
      if (!this.race.wipe.length) this.race.rub(ax, ay);
      this.race.rub(x, y);
      c.strokeStyle = "#fff"; c.lineWidth = FINGER * 1.9 * PX;
      c.beginPath(); c.moveTo(ax * PX, ay * PX); c.lineTo(x * PX, y * PX); c.stroke();
      this.clear.needsUpdate = true;
      if (this.t > (this.squeak ?? 0)) { this.squeak = this.t + .09; this.sound.sweep(1500 + Math.random() * 500, 2300 + Math.random() * 700, .11, .05, 5); }
    }
    this.stroke = [x, y];
    if (this.used >= REACH - 1e-4) { this.stroke = null; this.learn(); }
  }

  // ---- 键盘：左右挑一滴，回车或空格押它，也可以直接按 1 到 5；跑起来以后按空格或下，在它前面擦一道
  key(e) {
    const n = +e.key;
    if (this.state === "hang") {
      if (n >= 1 && n <= N) this.choose(n - 1);
      else if (/^Arrow(Left|Right)$/.test(e.key)) this.hot = this.hot < 0 ? (e.key === "ArrowLeft" ? N - 1 : 0) : (this.hot + (e.key === "ArrowLeft" ? N - 1 : 1)) % N;
      else if (["Enter", " "].includes(e.key)) { if (this.hot >= 0) this.choose(this.hot); }
      else return false;
      return true;
    }
    if (![" ", "ArrowDown", "Enter"].includes(e.key)) return false;
    if (this.state === "run" && !this.used && !this.stroke) { const d = this.race.owner(this.bet); this.auto = d.y + .05; this.stroke = [d.x, this.auto]; }
    else if (this.state === "over" && this.age > .9 && !e.repeat) { this.state = "wipe"; this.age = 0; }
    return true;
  }
  swipe(dt) { this.auto += dt * .8; const { stroke } = this; if (stroke) this.rub(stroke[0], this.auto); if (!this.stroke) this.auto = null; }
}
