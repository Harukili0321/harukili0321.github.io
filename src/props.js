// 房间里会动的小东西：玻璃频道表、示波器、机架指示灯、面碗的热气、空气里的浮尘
import * as THREE from "three";
import room from "./room.json";
import { ADD, COMMON, world } from "./gl.js";

const FONT = '"HK Pixel", "MiSans", "Microsoft YaHei", sans-serif';

/** 透明玻璃屏上的频道表；点哪行就换到哪个台 */
export class Guide {
  constructor(channels) {
    this.channels = channels;
    this.c = Object.assign(document.createElement("canvas"), { width: 504, height: 612 });
    this.x = this.c.getContext("2d");
    this.tex = new THREE.CanvasTexture(this.c);
    this.tex.colorSpace = THREE.NoColorSpace;
    this.tex.generateMipmaps = true;
    this.tex.minFilter = THREE.LinearMipmapLinearFilter;
    this.tex.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(room.guide.w, room.guide.h), world(/* glsl */ `
uniform sampler2D tMap; uniform float uTime, uLevel;
void main() {
  vec3 c = toLinear(texture(tMap, vUv).rgb);
  float s = .84 + .16 * sin(vUv.y * 612. * 1.05);
  o = vec4(c * .85 * s * uLevel * (.96 + .04 * sin(uTime * 41.)) + vec3(.004, .016, .020), 0.);
}`, { tMap: { value: this.tex }, uTime: { value: 0 }, uLevel: { value: 0 } }, { ...ADD, side: THREE.DoubleSide }));
    new THREE.Matrix4().fromArray(room.guide.m).decompose(this.mesh.position, this.mesh.quaternion, this.mesh.scale);
    this.mesh.name = "guide";
    this.index = 0;
    this.hover = -1;
  }

  row(i) { return 132 + i * 84; }
  rowAt(uv) {
    const i = Math.floor(((1 - uv.y) * 612 - 132) / 84);
    return i >= 0 && i < this.channels.length ? i : -1;
  }

  draw() {
    const { x } = this, W = 504, now = new Date(), hh = String(now.getHours()).padStart(2, "0"), mm = String(now.getMinutes()).padStart(2, "0");
    x.fillStyle = "#000";
    x.fillRect(0, 0, W, 612);
    x.textBaseline = "alphabetic";
    x.textAlign = "left";
    x.font = `48px ${FONT}`;
    x.fillStyle = "#8ff6ff";
    x.fillText("频道表", 28, 84);
    x.textAlign = "right";
    x.fillText(`${hh}:${mm}`, W - 28, 84);
    this.channels.forEach((ch, i) => {
      const y = this.row(i), on = i === this.index;
      if (on) { x.fillStyle = "#ff4a2c"; x.fillRect(16, y, W - 32, 72); }
      else if (i === this.hover) { x.fillStyle = "#0f5560"; x.fillRect(16, y, W - 32, 72); }
      x.fillStyle = on ? "#120302" : "#62dfee";
      x.textAlign = "left";
      x.fillText(String(i).padStart(2, "0"), 32, y + 53);
      x.fillText(ch.title, 128, y + 53);
    });
    x.font = `36px ${FONT}`;
    x.fillStyle = "#3a98a6";
    x.textAlign = "left";
    x.fillText("外面还在下雨", 32, this.row(this.channels.length) + 52);
    this.tex.needsUpdate = true;
    this.minute = now.getMinutes();
  }

  update(t, level) {
    const u = this.mesh.material.uniforms;
    u.uTime.value = t;
    u.uLevel.value = level;
    if (new Date().getMinutes() !== this.minute) this.draw();
  }
}

const SCOPE = /* glsl */ `
uniform float uTime, uGlitch, uLevel;
void main() {
  vec2 p = vUv;
  vec2 g = abs(fract(p * vec2(8., 5.)) - .5);
  float grid = smoothstep(.47, .5, max(g.x, g.y)) * .10;
  float t = uTime * 1.4, a = .16 + .10 * sin(uTime * .7) + uGlitch * .28;
  float y = .5 + a * sin(p.x * 13. - t * 4.) * sin(p.x * 3.1 + t) + (vnoise(vec2(p.x * 40., uTime * 22.)) - .5) * (.05 + uGlitch * .8);
  float d = abs(p.y - y), w = fwidth(p.y) * 1.6;
  float line = smoothstep(w + .012, .0, d) + exp(-d * 34.) * .28;
  o = vec4(vec3(.22, 1., .70) * (line * 1.7 + grid) * uLevel, 0.);
}`;

const STEAM = /* glsl */ `
uniform float uTime, uNeon; uniform vec3 uAvg;
void main() {
  vec2 p = vec2(vUv.x - .5, vUv.y);
  p.x += (vnoise(vec2(p.y * 3.4 - uTime * .55, uTime * .13)) - .5) * .42 * p.y;
  float body = fbm(vec2(p.x * 5.2, p.y * 3.1 - uTime * .42)) * fbm(vec2(p.x * 9. + 4., p.y * 5. - uTime * .66));
  float w = .10 + .24 * p.y;
  float a = smoothstep(.10, .42, body) * smoothstep(w, w * .2, abs(p.x)) * smoothstep(0., .10, p.y) * smoothstep(1., .30, p.y);
  vec3 c = vec3(.30, .20, .13) + vec3(.34, .035, .025) * uNeon + uAvg * .14;
  o = vec4(c * a * .55, 0.);
}`;

export class Props {
  constructor() {
    this.group = new THREE.Group();
    const s = new THREE.Mesh(new THREE.PlaneGeometry(room.scope.w, room.scope.h), world(SCOPE, { uTime: { value: 0 }, uGlitch: { value: 0 }, uLevel: { value: 1 } }, { ...ADD, side: THREE.DoubleSide }));
    new THREE.Matrix4().fromArray(room.scope.m).decompose(s.position, s.quaternion, s.scale);
    this.scope = s;

    const st = new THREE.Mesh(new THREE.PlaneGeometry(.17, .30), world(STEAM, { uTime: { value: 0 }, uNeon: { value: 1 }, uAvg: { value: new THREE.Color() } }, { ...ADD }));
    st.position.set(room.steam[0], room.steam[1] + .145, room.steam[2]);
    this.steam = st;

    // 机架指示灯：在底图常亮的灯上叠加闪烁
    const col = { g: [.25, 1, .6], c: [.2, .85, 1], a: [1, .5, .12], r: [1, .14, .06] }, p = [], c = [];
    for (const [x, y, z, k] of room.leds) { p.push(x, y, z + .002); c.push(...col[k]); }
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

    const N = 90, d = new Float32Array(N * 3), r = new Float32Array(N);
    for (let i = 0; i < N; i++) { d.set([(Math.random() - .5) * 2.2, .85 + Math.random() * 1.1, .55 - Math.random() * 1.3], i * 3); r[i] = Math.random(); }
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
  vA = (.3 + .7 * r) * (.5 + .5 * sin(uTime * (.4 + r) + r * 90.));
}`,
      fragmentShader: COMMON + /* glsl */ `
in float vA; uniform vec3 uAvg; out vec4 o;
void main() { o = vec4((vec3(.10, .16, .18) + uAvg * .5) * vA * smoothstep(.5, .05, length(gl_PointCoord - .5)) * .5, 0.); }`,
    }));
    this.dust.frustumCulled = false;
    this.group.add(s, st, this.leds, this.dust);
  }

  update(t, tv, neon, px) {
    const a = this.scope.material.uniforms, b = this.steam.material.uniforms, c = this.leds.material.uniforms, d = this.dust.material.uniforms;
    a.uTime.value = b.uTime.value = c.uTime.value = d.uTime.value = t;
    a.uGlitch.value = c.uBusy.value = Math.max(tv.glitch, tv.channels[tv.index].holo === "lost" ? .35 : 0);
    b.uNeon.value = neon;
    b.uAvg.value.copy(tv.light);
    d.uAvg.value.copy(tv.light);
    c.uPx.value = d.uPx.value = px;
  }
}
