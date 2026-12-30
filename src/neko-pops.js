// 猫娘身边冒出来的小符号：问号、感叹号、爱心、爪印……画好的十二个拼在一张图里（public/neko/fx），一跳一跳地冒出来，过一秒多飘走
import * as THREE from "three";
import { COMMON, OVER, picture } from "./gl.js";

const KINDS = ["paw", "prints", "spark", "bang", "what", "heart", "note", "flower", "puff", "sweat", "anger", "swipe"], COLS = 4, ROWS = 3, MAX = 8;
/** 每种怎么动：size 多大（头的半高是 1），life 几秒，up 往上飘多快，out 往外飘多快，swing 左右摆几弧度，at 冒在头的哪儿（右、上，头的半宽半高是 1），n 冒几个 */
const WAYS = {
  paw: { size: .62, up: .25 }, prints: { size: .62, up: .30, swing: .10 }, spark: { size: .60, up: .12, swing: .06, n: 2 }, bang: { size: .52, life: 1.1, up: .06 }, what: { size: .56, up: .08, swing: .10 },
  heart: { size: .46, up: .34, swing: .10, n: 2 }, note: { size: .48, up: .26, out: .10, swing: .16, n: 3 }, flower: { size: .46, up: .16, swing: .20, n: 2 }, puff: { size: .60, life: 1.1, up: .06, out: .42, at: [1.0, .28] },
  sweat: { size: .40, life: 1.3, up: -.22, at: [.92, .66] }, anger: { size: .46, life: 1.4, at: [.78, .74] }, swipe: { size: .7, up: 0 },
};

export class Pops {
  constructor() {
    const g = this.geo = new THREE.BufferGeometry(), arr = (k, n) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(MAX * 4 * n), n).setUsage(THREE.DynamicDrawUsage));
    arr("position", 3); arr("uv", 2); arr("a", 1);
    g.setIndex([...Array(MAX)].flatMap((_, i) => [0, 1, 2, 2, 1, 3].map(k => i * 4 + k)));
    this.u = { tMap: { value: null }, uKey: { value: 1 } };
    this.mesh = Object.assign(new THREE.Mesh(g, new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, ...OVER, depthTest: false, side: THREE.DoubleSide, uniforms: this.u,
      vertexShader: "precision highp float; uniform mat4 modelViewMatrix, projectionMatrix; in vec3 position; in vec2 uv; in float a; out vec2 vUv; out float vA; void main() { vUv = uv; vA = a; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: COMMON + "uniform sampler2D tMap; uniform float uKey; in vec2 vUv; in float vA; out vec4 o; void main() { vec4 m = crisp(tMap, vUv); float a = m.a * vA; if (a < .004) discard; o = vec4(unfilm(toLinear(m.rgb / max(m.a, .004)) * uKey) * a, a); }",
    })), { frustumCulled: false, renderOrder: 46, visible: false });
    this.list = [];
  }

  /** 进屋以后再取 */
  load() { return this.got ??= window.early.then(({ ext }) => picture(`/neko/fx.${ext}`)).then(t => { this.u.tMap.value = t; }).catch(e => { console.warn(e); setTimeout(() => { this.got = null; }, 4000); }); }

  /** 冒一下。side 冒在哪一边（1 右，-1 左；哼气的云在左边时整张翻过来，才是往外喷的）。上一个还没飘走就让它先收掉，不叠在一起 */
  add(kind, side = 1) {
    if (!this.u.tMap.value) { this.load(); return; }
    const w = WAYS[kind], n = w.n ?? 1;
    this.list = this.list.filter(p => p.t >= 0);
    for (const p of this.list) p.life = Math.min(p.life, p.t + .16);
    for (let i = 0; i < n && this.list.length < MAX; i++) {
      const s = i % 2 ? -side : side, [x, y] = w.at ?? [i > 1 ? .55 : .98, i > 1 ? 1.12 : .82 - i * .14];
      this.list.push({ kind, t: -i * .16, life: w.life ?? 1.6, x: x * s, y, size: w.size * (i ? .74 : 1), vx: (w.out ?? .04) * s, vy: w.up ?? .1, swing: (w.swing ?? .04) * s, tilt: (kind === "bang" || kind === "what" ? .12 : .05) * s, flip: kind === "puff" && s < 0 });
    }
  }

  clear() { this.list = []; this.mesh.visible = false; }

  /** head 是头的中心和半径（图高为 1），put(x, y) 把图上的一点放到屋里，写进第一个参数 */
  update(dt, { c, r }, put, key) {
    if (!this.list.length) { this.mesh.visible = false; return; }
    const { position: P, uv: U, a: A } = this.geo.attributes, v = new THREE.Vector3();
    this.list = this.list.filter(p => (p.t += dt) < p.life);
    this.list.forEach((p, i) => {
      const q = Math.max(0, p.t), pop = q < .13 ? 1.22 * Math.sin(q / .13 * Math.PI / 2) : q < .26 ? 1.22 - .22 * (q - .13) / .13 : 1, fade = Math.min(1, (p.life - q) / .38), k = KINDS.indexOf(p.kind);
      const x = c[0] + r[0] * (p.x + p.vx * q), y = c[1] - r[1] * (p.y + p.vy * q), h = p.size * r[1] * .5 * pop * (.92 + .08 * fade), t = p.tilt + p.swing * Math.sin(q * 4.2), cs = Math.cos(t), sn = Math.sin(t);
      for (let j = 0; j < 4; j++) {
        const a = j % 2 ? h : -h, b = j >> 1 ? h : -h, n = i * 4 + j;
        put(v, x + a * cs - b * sn, y + a * sn + b * cs);
        P.setXYZ(n, v.x, v.y, v.z);
        U.setXY(n, (k % COLS + (p.flip ? 1 - j % 2 : j % 2)) / COLS, (Math.floor(k / COLS) + (j >> 1)) / ROWS);
        A.setX(n, p.t < 0 ? 0 : fade);
      }
    });
    P.needsUpdate = U.needsUpdate = A.needsUpdate = true;
    this.geo.setDrawRange(0, this.list.length * 6);
    this.u.uKey.value = key;
    this.mesh.visible = this.list.length > 0;
  }
}
