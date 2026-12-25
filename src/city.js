// 窗外：城市底图 + 实时的广告牌、飞车、雨；再透过挂满水珠的玻璃看出去
import * as THREE from "three";
import room from "./room.json";
import { ADD, canvas, COMMON, Pass, texOf, world } from "./gl.js";
import { W as SW, H as SH } from "./screen.js";
import { glsl, MID } from "./sign.js";

const { clamp } = THREE.MathUtils, { x0, x1, z0, z1, board } = room.city;
const W = x1 - x0, H = z1 - z0;
const FIT = (board[1] - board[0]) / (board[3] - board[2]) / (SW / SH);   // 广告牌没有显示器那么宽，左右要裁掉一些
const RECT = new THREE.Vector4((board[0] - x0) / W, (board[1] - x0) / W, (board[2] - z0) / H, (board[3] - z0) / H);

const CITY = /* glsl */ `
uniform sampler2D tCity, tTint, tScreen, tDay, tHue, tSun;
uniform float uTime, uScale, uBoardOn, uFlash, uPan, uSplit, uRain;
uniform vec4 uBoard;
uniform vec3 uAvg, uLo, uHi, uGlow;   // 天边、头顶的颜色，和太阳
uniform vec2 uRes, uSunAt;
uniform float uLight, uLamps;

vec3 sky(vec2 uv) { vec3 e = texture(tCity, uv).rgb; return dec(uSplit > .5 ? join(e.r, texture(tTint, uv).rg) : e, uScale); }

float streaks(vec2 p, float t, float dens, float len) {
  p.x += p.y * .055;
  vec2 g = vec2(floor(p.x * dens), 0.);
  float r = hash1(g.x * 1.37 + dens), y = p.y * len + t * (5. + 4. * r) + r * 31.;
  float on = step(.62, hash2(vec2(g.x, floor(y))));
  float fx = abs(fract(p.x * dens) - .5), fy = fract(y);
  return on * smoothstep(.42, .0, fx) * smoothstep(0., .5, fy) * smoothstep(1., .55, fy) * r;
}

void main() {
  vec2 fuv = vec2(vUv.x, 1. - vUv.y);
  vec3 c = sky(fuv) * uLamps;

  // 住户开关灯、招牌接触不良
  vec2 cell = floor(vUv * vec2(330., 285.));
  float r = hash2(cell), r2 = hash2(cell + 9.1);
  float off = step(.965, r) * step(.5, fract(uTime * (.02 + .05 * r2) + r2));
  float buzz = step(.9965, hash2(floor(vUv * vec2(26., 14.)))) * step(.55, vnoise(vec2(uTime * 9., r2 * 3.)));
  vec2 e = 5. / vec2(1152., 991.);
  vec3 around = (sky(fuv + e) + sky(fuv - e) + sky(fuv + vec2(e.x, -e.y)) + sky(fuv + vec2(-e.x, e.y))) * .25;
  float lamp = smoothstep(.02, .10, dot(c - around, vec3(.33)));  // 只动窗灯，不动天空和雾
  c = mix(c, around * .7, off * lamp);
  c *= 1. - buzz * smoothstep(.25, .8, max(c.r, max(c.g, c.b))) * .75;

  // 白天：同一座城只照着天光的样子叠上来，颜色从天边到头顶慢慢变；傍晚再加上雾里透出来的太阳
  if (uLight > 0.) {
    vec2 h = texture(tHue, fuv).rg;
    vec3 day = hdr(join(texture(tDay, fuv).r, h)), sun = hdr(join(texture(tSun, fuv).r, h));
    float open = smoothstep(.56, .78, day.g), d = length((vUv - uSunAt) * vec2(${W.toFixed(4)}, ${H.toFixed(4)})), cloud = fbm(vec2(vUv.x * 2.6 - uTime * .010, vUv.y * 6.4 + 3.) + fbm(vUv * 3. + uTime * .006) * .8);   // open：看得到天的地方
    vec3 tone = mix(uLo, uHi, smoothstep(.34, .98, vUv.y + (cloud - .5) * .30 * open)) * mix(1., .72 + .56 * cloud, open);
    c += (day * tone + (sun * mix(1., .80 + .40 * cloud, open) + (smoothstep(.0175, .0150, d) * 2.4 + exp(-d * 26.) * .85 + exp(-d * 8.) * .26) * open) * uGlow) * uLight;
  }

  // 巨幅广告牌播的就是显示器里的画面
  vec2 b = (vUv - uBoard.xz) / (uBoard.yw - uBoard.xz);
  vec2 q = abs(b - .5);
  if (max(q.x, q.y) < .5) {
    vec3 v = toLinear(texture(tScreen, vec2(mix(uPan, b.x, ${FIT.toFixed(4)}), b.y)).rgb);
    vec2 px = fract(b * vec2(150., 86.));
    float led = smoothstep(.05, .3, px.x) * smoothstep(.05, .3, px.y);
    c = (v * 1.45 + .010) * mix(.45, 1.25, led) * uBoardOn;
  } else {
    vec2 d = max(q - .5, 0.) * vec2(1.75, 1.);
    c += uAvg * (.05 + c * 1.6) * exp(-length(d) * 5.) * uBoardOn;
  }

  // 雾慢慢飘，远处闪电
  float high = smoothstep(.35, 1., vUv.y);
  float mist = fbm(vec2(vUv.x * 3.2 - uTime * .018, vUv.y * 4.6 + uTime * .010));
  c = mix(c, vec3(.045, .135, .175) * (1.25 - .7 * vUv.y) * uLamps + mix(uLo, uHi, vUv.y) * .62, smoothstep(.42, .92, mist) * .34);
  c += vec3(.42, .66, 1.) * uFlash * (.12 + .5 * high * fbm(vUv * 5. + 3.));

  // 雨
  vec2 p = vUv * vec2(uRes.x / uRes.y, 1.);
  float rain = streaks(p, uTime, 74., 2.1) * .55 + streaks(p + 3.7, uTime * 1.25, 42., 1.4) * .85;
  c += uRain * rain * (vec3(.030, .055, .066) + c * .22 + vec3(.3, .4, .5) * uFlash);
  o = vec4(c, 1.);
}`;

const CARS = 46;
function makeCars() {
  const lanes = [ // 起点 → 终点（正切坐标），距离，速度
    [-0.34, 0.185, 0.70, 0.150, 900, 0.018], [0.70, 0.205, -0.34, 0.235, 1200, 0.014], [-0.34, 0.045, 0.70, 0.070, 480, 0.026],
    [0.70, 0.015, -0.34, -0.010, 420, 0.030], [-0.34, 0.33, 0.70, 0.30, 1700, 0.009], [0.115, -0.34, 0.150, 0.52, 760, 0.016], [0.70, -0.09, -0.34, -0.075, 312, 0.036],
  ];
  const g = new THREE.BufferGeometry(), a = [], b = [], k = [];
  for (let i = 0; i < CARS; i++) {
    const l = lanes[i % lanes.length], w = (Math.random() - .5) * .012;
    a.push(l[0], l[1] + w, l[2]); b.push(l[3] + w, l[4], l[5] * (.8 + Math.random() * .5));
    k.push(Math.random(), Math.random());
  }
  g.setAttribute("position", new THREE.Float32BufferAttribute(a, 3));
  g.setAttribute("b", new THREE.Float32BufferAttribute(b, 3));
  g.setAttribute("k", new THREE.Float32BufferAttribute(k, 2));
  const m = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, ...ADD,
    uniforms: { uTime: { value: 0 }, tDepth: { value: null }, uRes: { value: new THREE.Vector2() }, uRect: { value: new THREE.Vector4(x0, z0, W, H) } },
    vertexShader: /* glsl */ `
precision highp float;
in vec3 position, b; in vec2 k;
uniform float uTime; uniform vec4 uRect; uniform vec2 uRes;
out float vD, vK; out vec2 vDir;
void main() {
  float t = fract(k.x + uTime * b.z);
  vec2 p = mix(position.xy, vec2(position.z, b.x), t);
  vec2 dir = normalize(vec2(position.z, b.x) - position.xy);
  p.y += sin(uTime * .7 + k.y * 40.) * .0012;
  vD = b.y; vK = k.y; vDir = dir;
  gl_Position = vec4((p - uRect.xy) / uRect.zw * 2. - 1., 0., 1.);
  gl_PointSize = clamp(14865. / b.y, 7., 44.) * uRes.y / 991.;
}`,
    fragmentShader: COMMON + /* glsl */ `
in float vD, vK; in vec2 vDir;
uniform sampler2D tDepth; uniform vec2 uRes; uniform float uTime;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float d = 60. * pow(4000. / 60., texture(tDepth, vec2(uv.x, 1. - uv.y)).r);
  if (d < vD * .97) discard;
  vec2 p = (gl_PointCoord - .5) * vec2(1., -1.) * 2.;
  float u = dot(p, vDir), v = dot(p, vec2(-vDir.y, vDir.x));
  float nose = exp(-(u - .25) * (u - .25) * 90. - v * v * 90.), tail = exp(-(u + .12) * (u + .12) * 110. - v * v * 130.);
  float trail = smoothstep(-1., .1, u) * step(u, .2) * exp(-v * v * 260.) * .20;
  float blink = step(.82, fract(uTime * .9 + vK * 7.)) * exp(-dot(p - vec2(0., .18), p - vec2(0., .18)) * 260.);
  float haze = exp(-vD / 1500.);
  vec3 c = vec3(1., .86, .62) * nose * 2.6 + vec3(1., .10, .05) * (tail * 2. + trail) + vec3(.3, .9, 1.) * blink * 3.;
  o = vec4(c * haze, 0.);
}`,
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  return pts;
}

const GLASS = /* glsl */ `
uniform sampler2D tCity, tWipe, tNote;
uniform vec3 uCam, uAvg, uNeonPos, uAir;   // uAir：白天水珠里映着的天光
uniform vec4 uRect;
uniform float uTime, uNeon, uDrops, uDim, uLod, uMist;   // uLod：城市画布比 1152 宽时，模糊的级数跟着加。uMist：屋里热，整面玻璃蒙上一层雾，tNote 是手指以前写过的地方（停电解谜用）

// 一层沿玻璃往下爬的水珠：返回 xy=折射偏移，z=被水擦清楚的程度
vec3 runners(vec2 p, float t, float cw, float ch, float seed) {
  vec2 g = vec2(p.x / cw, p.y / ch);
  float col = floor(g.x), rc = hash1(col * 7.13 + seed);
  g.y += rc * 9. + t * (.10 + .10 * rc);
  vec2 id = vec2(col, floor(g.y)), f = vec2(fract(g.x) - .5, fract(g.y));
  vec2 r = hash22(id + seed);
  float stage = fract(t * (.045 + .05 * r.x) + r.y);
  float y = .92 - .84 * (stage + .12 * sin(stage * 25.) * (1. - stage));
  float wob = (r.x - .5) * .5 + sin((f.y + r.y) * 11.) * .055 + sin((f.y + r.x) * 29.) * .018;
  vec2 d = vec2((f.x - wob) * cw, (f.y - y) * ch);
  float size = mix(.0042, .0092, r.y * r.y) * step(.34, hash2(id + 3.3 + seed));
  if (size <= 0.) return vec3(0.);   // 这一格没有水珠。smoothstep 的两个边界要从小到大，还不能相等：相等就是除以 0，各家显卡算出来不一样
  float drop = 1. - smoothstep(size * .35, size, length(d * vec2(1., .74)));
  float above = smoothstep(0., .06, f.y - y);
  float w = max(1e-5, size * .62 * sqrt(max(0., 1. - (f.y - y) / max(.001, 1. - y))));
  float wet = above * (1. - smoothstep(w * .3, w, abs(d.x))) * step(f.y, .985);
  // 拖尾上断开的小珠
  float by = fract(p.y / .0075 + r.x * 8.) - .5;
  float bead = above * (1. - smoothstep(.1, .34, length(vec2(d.x / .0032 * .8, by)))) * wet;
  vec2 n = d / max(size, 1e-4) * drop + vec2(d.x / .0032, by) * bead * .5;
  return vec3(n, max(max(drop, bead), wet * .85));
}

vec3 beads(vec2 p, float t, float s, float keep) {
  vec2 g = p / s, id = floor(g), r = hash22(id);
  vec2 d = fract(g) - .5 - (r - .5) * .55;
  float life = fract(t * .03 * (.4 + r.x) + r.y), rad = mix(.08, .30, r.x * r.y) * (1. - smoothstep(.7, 1., life)) * step(keep, hash2(id + 5.));
  if (rad <= 0.) return vec3(0.);
  float a = 1. - smoothstep(rad * .3, rad, length(d));
  return vec3(d / max(rad, .01) * a, a);
}

void main() {
  vec3 dir = vW - uCam;
  vec2 t = dir.xy / -dir.z;
  vec2 uv = (t - uRect.xy) / uRect.zw;
  vec2 p = vW.xy;
  vec3 a = runners(p, uTime, .052, .40, 1.7) + runners(p + vec2(.021, .13), uTime * 1.2, .034, .26, 8.2);
  vec3 b = beads(p, uTime, .0115, .42) + beads(p + 1.3, uTime, .0062, .5) * .7;
  float w = smoothstep(.10, .75, texture(tWipe, vUv).r), wet = uDrops * (1. - w);   // 用手擦过的地方没有水珠也没有雾
  vec2 n = (a.xy + b.xy) * wet;
  float clear = clamp(a.z, 0., 1.) * wet;

  // 玻璃起雾：下沿和边角重，中间轻
  float fog = .30 + .34 * smoothstep(1.35, .70, p.y) + .30 * fbm(p * vec2(5., 3.) + 2.);
  fog *= mix(.55, 1., uDrops) * (1. - w * .92);
  float ink = uMist > 0. ? uMist * smoothstep(.18, .62, texture(tNote, vUv).r) : 0., veil = uMist > 0. ? uMist * (1. - w) * (1. - ink) * (.90 + .20 * fbm(p * 3.1 + 5.)) : 0.;
  fog = mix(fog, 1.25, veil);
  float lod = mix(max(0., fog * 2.5 - .95), .7, clear) * (1. - w) + uLod * .5;   // 雾薄的地方看得清，只有下沿和水汽重的地方才糊
  vec3 c = textureLod(tCity, uv - a.xy * wet * .040, lod).rgb;
  // 小水珠像透镜：倒映一大片天光，中心亮、边缘暗
  float bz = b.z * wet * (1. - a.z);
  vec3 lens = textureLod(tCity, uv - b.xy * .16, 3.2 + uLod).rgb * (1.15 - .55 * dot(b.xy, b.xy)) + textureLod(tCity, uv + vec2(0., .06), 4.5 + uLod).rgb * .35;
  lens = max(lens, c * 1.22) + vec3(.012, .026, .030);
  c = mix(c, lens, clamp(bz, 0., 1.) * .85);
  c += textureLod(tCity, uv, 4.6 + uLod).rgb * .10 * fog;
  if (uMist > 0.) c = mix(c * (1. - .72 * ink), textureLod(tCity, uv, 6.2 + uLod).rgb * .80 + vec3(.058, .080, .096), clamp(veil * .88, 0., 1.));   // 写过字的地方透出外面的黑夜
  float edge = clamp(dot(n, normalize(vec2(-.4, .9))), 0., 1.);
  c = max(c, 0.);
  c += edge * max(clear, bz * .5) * (vec3(.09, .22, .26) + uAir * .30 + uAvg * .10);
  c += w * (1. - w) * 4. * vec3(.020, .045, .055) * uDrops;   // 擦痕边上堆着一点水

  // 室内在玻璃上的淡淡倒影：左边的霓虹、屏幕的反光
  float near = exp(-sq((p.x - uNeonPos.x - .52) * 2.3) - sq((p.y - uNeonPos.y) * 1.5));
  c += ${glsl(MID)} * near * .030 * uNeon + uAvg * .008;
  o = vec4(c * uDim, 1.);
}`;

export class City {
  constructor(tex, depth, screen, lite) {
    const w = lite ? 800 : 1152, h = Math.round(w * H / W);
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false });
    this.pass = new Pass(CITY, {
      tCity: { value: tex }, tTint: { value: null }, uSplit: { value: 0 }, tScreen: { value: screen }, uTime: { value: 0 }, uScale: { value: room.cityScale }, uBoardOn: { value: 1 }, uFlash: { value: 0 }, uPan: { value: .5 }, uRain: { value: 1 },
      tDay: { value: null }, tHue: { value: null }, tSun: { value: null }, uLight: { value: 0 }, uLamps: { value: 1 }, uLo: { value: new THREE.Color() }, uHi: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uSunAt: { value: new THREE.Vector2() },
      uBoard: { value: RECT }, uAvg: { value: new THREE.Color() }, uRes: { value: new THREE.Vector2(w, h) },
    });
    this.cars = makeCars();
    this.cars.material.uniforms.tDepth.value = depth;
    this.cars.material.uniforms.uRes.value.set(w, h);
    this.pass.scene.add(this.cars);
    this.cars.renderOrder = 1;

    this.pane = canvas(256, 217);
    this.paneTex = texOf(this.pane);
    this.rain = this.wantRain = 1;
    const [a, b] = room.glass;
    const g = new THREE.PlaneGeometry(b[0] - a[0], b[1] - a[1]);
    this.glass = new THREE.Mesh(g, world(GLASS, {
      tCity: { value: this.rt.texture }, uCam: { value: new THREE.Vector3() }, uAvg: { value: new THREE.Color() }, uNeonPos: { value: new THREE.Vector3(...room.neon) },
      uRect: { value: new THREE.Vector4(x0, z0, W, H) }, uTime: { value: 0 }, uAir: { value: new THREE.Color() }, uNeon: { value: 1 }, uDrops: { value: 1 }, uDim: { value: 1 }, uLod: { value: 0 }, uMist: { value: 0 }, tNote: { value: this.paneTex }, tWipe: { value: this.paneTex },
    }));
    this.glass.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2]);
    this.nextFlash = 14;
    this.flash = 0;
  }

  /** 换上细底图（亮度、颜色各一张），画布跟着放大 */
  sharpen(light, tint) {
    const u = this.pass.u, w = 2048, h = Math.round(w * H / W);
    u.tCity.value.dispose();
    u.tCity.value = light;
    u.tTint.value = tint;
    u.uSplit.value = 1;
    this.rt.setSize(w, h);
    u.uRes.value.set(w, h);
    this.cars.material.uniforms.uRes.value.set(w, h);
    this.glass.material.uniforms.uLod.value = Math.log2(w / 1152);
  }

  /** 鼠标在玻璃上划过，雾就被擦掉一道，过一会儿再蒙上 */
  wipe({ x, y }) {
    const c = this.pane.getContext("2d"), p = [x * 256, (1 - y) * 217], now = performance.now(), q = now - (this.wipedAt ?? 0) < 220 ? this.last : p;
    c.strokeStyle = "rgb(255 255 255 / .85)"; c.lineWidth = 11; c.lineCap = "round"; c.shadowColor = "#fff"; c.shadowBlur = 5;
    c.beginPath(); c.moveTo(...q); c.lineTo(p[0] + .01, p[1]); c.stroke();
    this.last = p; this.wipedAt = now; this.wiped = 26;
    this.paneTex.needsUpdate = true;
  }
  /** 打一次闪 */
  strike() { this.flash = 1; setTimeout(() => { this.flash = .8; }, 130); }

  update(renderer, time, dt, cam, avg, neon, calm, pan, air) {
    this.rain += clamp(this.wantRain - this.rain, -dt / 2.6, dt / 1.8);
    if (this.wiped > 0 && (this.dry = (this.dry ?? 0) + dt) > .12) { // 擦痕慢慢蒙回去
      const c = this.pane.getContext("2d");
      this.wiped -= this.dry; this.dry = 0;
      c.shadowBlur = 0; c.fillStyle = `rgb(0 0 0 / ${this.wiped > 0 ? .014 : 1})`; c.fillRect(0, 0, 256, 217);
      this.paneTex.needsUpdate = true;
    }
    if (!calm && time > this.nextFlash && this.wantRain) { // 远处偶尔打一次闪
      this.flash = 1;
      this.nextFlash = time + 24 + Math.random() * 40;
      if (Math.random() < .6) setTimeout(() => { this.flash = .7; }, 140);
    }
    this.flash = Math.max(0, this.flash - dt * 3.4);
    const u = this.pass.u, g = this.glass.material.uniforms;
    u.uTime.value = g.uTime.value = this.cars.material.uniforms.uTime.value = time;
    u.uFlash.value = this.flash * this.flash;
    u.uLo.value.setRGB(...air.lo); u.uHi.value.setRGB(...air.hi); u.uGlow.value.setRGB(...air.glow);
    u.uSunAt.value.set((.150 - x0) / W, (Math.tan(air.high * Math.PI / 180) - z0) / H);   // 傍晚的太阳落在中央巨塔右边的空当里，和 room/city.py 的 SUN 一致
    u.uLamps.value += (1 + (air.lamps - 1) * u.uLight.value - u.uLamps.value) * Math.min(1, dt * 3);
    g.uAir.value.setRGB(...air.hi).multiplyScalar(u.uLight.value);
    u.uPan.value += (pan - u.uPan.value) * Math.min(1, dt * 6);
    u.uAvg.value.copy(avg);
    g.uAvg.value.copy(avg);
    g.uNeon.value = neon;
    u.uRain.value = this.rain;
    g.uDrops.value = this.rain ** 2;
    g.uCam.value.copy(cam);
    this.pass.render(renderer, this.rt);
  }
}
