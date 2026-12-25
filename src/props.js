// 房间里会动的小东西：玻璃频道表、旋钮、水冷头小圆屏、墙上的时钟、指示灯、面碗的热气、空气里的浮尘
import * as THREE from "three";
import room from "./room.json";
import { ADD, canvas, COMMON, FONT, picture, texOf, world } from "./gl.js";
import { fit } from "./screen.js";
import { glsl, MID } from "./sign.js";
import { tokyo } from "./tokyo.js";

const TAU = Math.PI * 2, two = n => String(n).padStart(2, "0");

/** 按位置表里的矩阵摆好 */
export const place = (mesh, m) => { new THREE.Matrix4().fromArray(m).decompose(mesh.position, mesh.quaternion, mesh.scale); return mesh; };

/** 透明玻璃屏上的频道表；点哪行就换到哪个台 */
export class Guide {
  constructor(channels) {
    this.channels = channels;
    this.c = canvas(504, 612);
    this.x = this.c.getContext("2d");
    this.tex = texOf(this.c, true);
    this.step = Math.min(88, 388 / channels.length);
    this.mesh = place(new THREE.Mesh(new THREE.PlaneGeometry(room.guide.w, room.guide.h), world(/* glsl */ `
uniform sampler2D tMap; uniform float uTime, uLevel;
void main() {
  vec3 c = toLinear(texture(tMap, vUv).rgb);
  o = vec4((c * .95 + vec3(.006, .010, .026)) * uLevel * (.97 + .03 * sin(uTime * 37.)), 0.);
}`, { tMap: { value: this.tex }, uTime: { value: 0 }, uLevel: { value: 0 } }, { ...ADD, side: THREE.DoubleSide })), room.guide.m);
    this.mesh.name = "guide";
    this.index = 0;
    this.hover = -1;
    this.level = 0;
  }

  row(i) { return 128 + i * this.step; }
  rowAt(uv) {
    const i = Math.floor(((1 - uv.y) * 612 - 128) / this.step);
    return i >= 0 && i < this.channels.length ? i : -1;
  }

  draw() {
    const { x } = this, now = tokyo(), h = this.step - 10;
    x.fillStyle = "#000";
    x.fillRect(0, 0, 504, 612);
    x.textBaseline = "alphabetic";
    x.font = `62px ${FONT}`;
    x.fillStyle = "#d9d0ff";
    x.textAlign = "left";
    x.fillText("频道", 26, 84);
    x.textAlign = "right";
    x.fillText(`${now.hour}:${now.minute}`, 480, 84);
    const size = Math.min(54, h * .72);
    x.font = `${size}px ${FONT}`;
    this.channels.forEach((ch, i) => {
      const y = this.row(i), on = i === this.index, mid = y + h / 2;
      if (on || i === this.hover) {
        x.fillStyle = on ? "#b9a8ff" : "#2c2168";
        x.beginPath();
        x.moveTo(26, y); x.lineTo(492, y); x.lineTo(478, y + h); x.lineTo(12, y + h);
        x.fill();
      }
      x.fillStyle = on ? "#0d0624" : i === this.hover ? "#ffffff" : "#a99bf0";
      x.textAlign = "left";
      x.textBaseline = "middle";
      x.fillText(two(i), 40, mid + 3);
      fit(x, ch.title, 134, mid + 3, size, 336);
      x.font = `${size}px ${FONT}`;
      x.textBaseline = "alphabetic";
    });
    this.tex.needsUpdate = true;
    this.minute = now.clock;
  }

  update(t, dt, on) {
    const u = this.mesh.material.uniforms;
    this.level += (on - this.level) * Math.min(1, dt * 3);
    u.uTime.value = t;
    u.uLevel.value = this.level;
    if (tokyo().clock !== this.minute) this.draw();
  }
}

/** 桌上的铝旋钮：顶面是块小圆屏，拧一格换一个台 */
export class Dial {
  constructor(channels) {
    this.n = channels.length;
    this.c = canvas(256, 256);
    this.tex = texOf(this.c, true);
    this.turn = this.to = 0;           // 一直累加，转过一圈也不会倒回去
    this.level = 0;
    const r = room.dial.r;
    this.mesh = place(new THREE.Mesh(new THREE.CircleGeometry(r * .94, 48), world(/* glsl */ `
uniform sampler2D tMap; uniform float uTurn, uLevel, uN, uHot;
void main() {
  vec2 p = (vUv - .5) * 2.;
  float d = length(p), a = atan(p.x, p.y), px = fwidth(d) * 1.2;
  vec3 c = vec3(.006, .006, .012) + toLinear(texture(tMap, vUv).rgb) * 1.5;
  float cell = 6.28318 / 40., t = abs(mod(a + cell * .5, cell) - cell * .5) * d;
  float ring = smoothstep(.70 - px, .70, d) * smoothstep(.92 + px, .92, d);
  c += vec3(.30, .24, .70) * smoothstep(.016 + px, .016, t) * ring * .55;
  float near = abs(mod(a - uTurn + 3.14159, 6.28318) - 3.14159);
  c += vec3(.62, .46, 1.) * ring * (smoothstep(.17, .13, near) * 2.6 + exp(-near * 3.4) * .5) * (1. + uHot);
  o = vec4(c * uLevel + vec3(.004), 1.);
}`, { tMap: { value: this.tex }, uTurn: { value: 0 }, uLevel: { value: 0 }, uN: { value: this.n }, uHot: { value: 0 } })), room.dial.m);
    this.mesh.name = "dial";
    this.hit = place(new THREE.Mesh(new THREE.SphereGeometry(r * 1.5, 12, 8), new THREE.MeshBasicMaterial({ visible: false })), room.dial.m);
    this.hit.name = "dial";
  }

  draw(i) {
    const x = this.c.getContext("2d");
    x.fillStyle = "#000";
    x.fillRect(0, 0, 256, 256);
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillStyle = "#f4efff";
    x.font = `124px ${FONT}`;
    x.fillText(two(i), 124, 134);
    this.tex.needsUpdate = true;
  }

  show(i, step = 0) {
    this.to += (step || 0) * TAU / 12;
    this.draw(i);
  }

  update(dt, on, extra = 0) {
    const u = this.mesh.material.uniforms;
    this.level += (on - this.level) * Math.min(1, dt * 3);
    this.turn += (this.to + extra - this.turn) * (1 - Math.exp(-dt * 18));
    u.uTurn.value = this.turn;
    u.uLevel.value = this.level;
    u.uHot.value += ((this.hot ? .8 : 0) - u.uHot.value) * Math.min(1, dt * 10);
  }
}

const STEAM = /* glsl */ `
uniform float uTime, uNeon, uMore; uniform vec3 uAvg;
void main() {
  vec2 p = vec2(vUv.x - .5, vUv.y);
  p.x += (vnoise(vec2(p.y * 3.4 - uTime * .55, uTime * .13)) - .5) * .42 * p.y;
  float body = fbm(vec2(p.x * 5.2, p.y * 3.1 - uTime * .42)) * fbm(vec2(p.x * 9. + 4., p.y * 5. - uTime * .66));
  float w = .10 + .24 * p.y;
  float a = smoothstep(.10, .42, body) * smoothstep(w, w * .2, abs(p.x)) * smoothstep(0., .10, p.y) * smoothstep(1., .30, p.y);
  vec3 c = vec3(.30, .20, .13) + ${glsl(MID)} * .34 * uNeon + uAvg * .14;
  o = vec4(c * a * (.55 + uMore * 1.5), 0.);
}`;

const CLOCK = /* glsl */ `
uniform sampler2D tMap; uniform float uLevel;
void main() { o = vec4(toLinear(texture(tMap, vUv).rgb) * 1.7 * uLevel + vec3(.004, .003, .007), 1.); }`;

const PUMP = /* glsl */ `
uniform sampler2D tMap; uniform float uTime, uLevel; uniform vec3 uRgb;
void main() {
  vec2 p = (vUv - .5) * 2.;
  float d = length(p), px = fwidth(d);
  vec3 c = unfilm(toLinear(crisp(tMap, vec2(.5 + p.x * .54, .5 - p.y * .54)).rgb) * .80) * smoothstep(.90, .90 - px * 1.5, d);
  float sweep = .5 + .5 * cos(atan(p.y, p.x) - uTime * 1.6);
  c += uRgb * smoothstep(.93 - px, .93, d) * (.35 + 1.5 * sweep * sweep * sweep);
  o = vec4(c * uLevel + vec3(.003), .3);
}`;

export class Props {
  constructor() {
    this.group = new THREE.Group();
    this.level = 0;
    this.mode = 0;        // 时钟显示什么：时间、日期、星期几
    this.rush = 0;        // 机柜被点了一下，指示灯闪得更快
    this.steamy = 0;      // 面碗的热气有多浓
    this.mains = 1;       // 有没有电：停电时钟、水冷屏、指示灯都灭
    this.says = null;     // 钟上不显示时间，改成一直闪这几个字；still 是不闪

    const st = new THREE.Mesh(new THREE.PlaneGeometry(.17, .30), world(STEAM, { uTime: { value: 0 }, uMore: { value: 0 }, uNeon: { value: 1 }, uAvg: { value: new THREE.Color() } }, { ...ADD }));
    st.position.set(room.steam[0], room.steam[1] + .145, room.steam[2]);
    this.steam = st;

    const k = room.clock ?? { w: .001, h: .001, m: new THREE.Matrix4().toArray() };
    this.face = canvas(720, Math.round(720 * k.h / k.w));
    this.faceTex = texOf(this.face, true);
    this.clock = place(new THREE.Mesh(new THREE.PlaneGeometry(k.w, k.h), world(CLOCK, { tMap: { value: this.faceTex }, uLevel: { value: 0 } })), k.m);

    this.blank = new THREE.DataTexture(new Uint8Array([30, 20, 60, 255]), 1, 1);
    this.blank.needsUpdate = true;
    this.pump = place(new THREE.Mesh(new THREE.CircleGeometry(room.pump.r, 48), world(PUMP, { tMap: { value: this.blank }, uTime: { value: 0 }, uLevel: { value: 0 }, uRgb: { value: new THREE.Color() } })), room.pump.m);
    picture("/holo/pump.webp").then(t => { this.pump.material.uniforms.tMap.value = t; }).catch(() => {});

    // 指示灯：在底图常亮的灯上叠加闪烁
    const col = { g: [.25, 1, .6], c: [.2, .85, 1], a: [1, .5, .12], r: [1, .14, .06], v: [.55, .35, 1] }, p = [], c = [];
    for (const [x, y, z, k] of room.leds ?? []) { p.push(x, y, z); c.push(...(col[k] ?? col.c)); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute("c", new THREE.Float32BufferAttribute(c, 3));
    this.leds = new THREE.Points(g, new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, ...ADD, uniforms: { uTime: { value: 0 }, uPx: { value: 1 }, uBusy: { value: 0 } },
      vertexShader: /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix, projectionMatrix; uniform float uTime, uPx, uBusy;
in vec3 position, c; out vec3 vC;
float h(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  vec4 v = modelViewMatrix * vec4(position, 1.);
  gl_Position = projectionMatrix * v;
  gl_PointSize = max(2., uPx * .016 / -v.z);
  float id = float(gl_VertexID), rate = mix(1.5, 9., h(id * 3.1)) * (1. + uBusy * 2.);
  float on = step(.52, h(floor(uTime * rate + id * 7.7) * 1.91 + id));
  vC = c * on * (1.6 + uBusy * 2.);
}`,
      fragmentShader: COMMON + /* glsl */ `
in vec3 vC; out vec4 o;
void main() { vec2 p = abs(gl_PointCoord - .5); o = vec4(vC * (smoothstep(.22, .16, max(p.x, p.y * 1.35)) + .10 * smoothstep(.5, 0., length(p))), 0.); }`,
    }));
    this.leds.frustumCulled = false;

    const N = 260, d = new Float32Array(N * 3), r = new Float32Array(N);
    for (let i = 0; i < N; i++) { d.set([-1.5 + Math.random() * 3.2, .35 + Math.random() * 1.9, -1.05 + Math.random() * 4.9], i * 3); r[i] = Math.random(); }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute("position", new THREE.BufferAttribute(d, 3));
    dg.setAttribute("r", new THREE.BufferAttribute(r, 1));
    this.dust = new THREE.Points(dg, new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, ...ADD, uniforms: { uTime: { value: 0 }, uPx: { value: 1 }, uAvg: { value: new THREE.Color() } },
      vertexShader: /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix, projectionMatrix; uniform float uTime, uPx;
in vec3 position; in float r; out float vA;
void main() {
  vec3 p = position + vec3(sin(uTime * .11 + r * 40.), sin(uTime * .07 + r * 71.) * .7, cos(uTime * .09 + r * 23.)) * .06;
  vec4 v = modelViewMatrix * vec4(p, 1.);
  gl_Position = projectionMatrix * v;
  gl_PointSize = clamp(uPx * (.0012 + .0016 * r) / -v.z, 1., 7.);
  vA = (.3 + .7 * r) * (.5 + .5 * sin(uTime * (.4 + r) + r * 90.)) * smoothstep(.25, .7, -v.z);
}`,
      fragmentShader: COMMON + /* glsl */ `
in float vA; uniform vec3 uAvg; out vec4 o;
void main() { o = vec4((vec3(.10, .14, .20) + uAvg * .5) * vA * smoothstep(.5, .05, length(gl_PointCoord - .5)) * .5, 0.); }`,
    }));
    this.dust.frustumCulled = false;
    this.group.add(st, this.clock, this.pump, this.leds, this.dust);
  }

  tick() {
    const x = this.face.getContext("2d"), { width: w, height: h } = this.face, now = tokyo();
    x.fillStyle = "#000";
    x.fillRect(0, 0, w, h);
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillStyle = "#ffb6dc";
    let size = h * .98;
    x.font = `${size}px ${FONT}`;
    const s = this.says ? (now.second % 2 && !this.still ? "     " : this.says) : `${now.hour}${now.second % 2 ? " " : ":"}${now.minute}`, full = x.measureText("00:00").width;
    if (full > w * .92) { size *= w * .92 / full; x.font = `${size}px ${FONT}`; }
    const each = x.measureText("0").width;
    if (this.mode) x.fillText(this.mode === 1 ? `${now.month}.${now.day}` : now.week, w / 2, h * .54, w * .92);
    else [...s].forEach((c, i) => x.fillText(c, w / 2 + (i - 2) * each * 1.02 + (i < 2 ? each * .22 : i > 2 ? -each * .22 : 0), h * .54));
    this.faceTex.needsUpdate = true;
    this.second = now.second;
  }

  update(t, dt, on, monitor, neon, rgb, px) {
    const b = this.steam.material.uniforms, c = this.leds.material.uniforms, d = this.dust.material.uniforms, p = this.pump.material.uniforms;
    this.level += (on - this.level) * Math.min(1, dt * 2.4);
    b.uTime.value = c.uTime.value = d.uTime.value = p.uTime.value = t;
    this.rush = Math.max(0, this.rush - dt * .35);
    c.uBusy.value = Math.max(monitor.glitch, this.rush);
    b.uMore.value += (this.steamy - b.uMore.value) * Math.min(1, dt * 4);
    b.uNeon.value = neon;
    b.uAvg.value.copy(monitor.light);
    d.uAvg.value.copy(monitor.light);
    c.uPx.value = d.uPx.value = px;
    p.uRgb.value.copy(rgb);
    p.uLevel.value = this.clock.material.uniforms.uLevel.value = this.level * this.mains;
    this.leds.visible = this.steam.visible = this.mains > .5;
    if (new Date().getSeconds() !== this.second) this.tick();
  }
}
