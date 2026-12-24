// 天线之间的全息图：每个频道投一个，换台时塌成一条线再重新展开
import * as THREE from "three";
import room from "./room.json";
import { ADD, COMMON, world } from "./gl.js";

const CYAN = new THREE.Color(.16, .82, 1.0), HOT = new THREE.Color(1.0, .30, .12);

const SOLID = /* glsl */ `
uniform vec3 uCam, uColor; uniform float uTime, uPower, uMid;
void main() {
  vec3 v = normalize(uCam - vW), n = normalize(vN);
  float rim = pow(1. - abs(dot(n, v)), 1.5);
  float scan = .50 + .50 * sin(vW.y * 1500. - uTime * 11.);
  float sweep = exp(-pow((fract((vW.y - uMid) * 3.2 - uTime * .33) - .5) * 11., 2.));
  float a = (.055 + rim * .62) * (.45 + .75 * scan) + sweep * .34;
  o = vec4(uColor * a * uPower, 0.);
}`;

const LINE = /* glsl */ `
uniform vec3 uColor; uniform float uTime, uPower;
void main() { o = vec4(uColor * uPower * (.75 + .25 * sin(vW.y * 700. - uTime * 14.)), 0.); }`;

const WIND = /* glsl */ `
uniform vec3 uColor; uniform float uTime, uPower;
void main() { o = vec4(uColor * uPower * 1.2 * smoothstep(0., .85, vUv.x) * smoothstep(1., .985, vUv.x), 0.); }`;

/** 边线：用细长方片代替 1 像素的线，高分屏上才看得清 */
function ribbons(edges, t) {
  const p = edges.attributes.position, pos = [], idx = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 2) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1);
    d.subVectors(b, a).normalize();
    u.set(0, 1, 0);
    if (Math.abs(d.y) > .9) u.set(1, 0, 0);
    w.crossVectors(d, u).normalize().multiplyScalar(t / 2);
    u.crossVectors(d, w).normalize().multiplyScalar(t / 2);
    for (const s of [w, u]) {
      const k = pos.length / 3;
      pos.push(a.x - s.x, a.y - s.y, a.z - s.z, a.x + s.x, a.y + s.y, a.z + s.z, b.x + s.x, b.y + s.y, b.z + s.z, b.x - s.x, b.y - s.y, b.z - s.z);
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3));
  g.setIndex(idx);
  return g;
}

function pieceShape(s) {
  const prof = [[0, 0], [.34, 0], [.40, .03], [.38, .10], [.33, .17], [.36, .25], [.44, .29], [.5, .30], [.56, .29], [.64, .25], [.67, .17], [.62, .10], [.60, .03], [.66, 0]];
  const c = [[-.5, .5], [.5, .5], [.5, -.5], [-.5, -.5]], pts = [];
  [1, 1, -1, -1].forEach((k, i) => {
    const a = c[i], b = c[(i + 1) % 4], dx = b[0] - a[0], dy = b[1] - a[1];
    for (const [t, n] of prof) pts.push(new THREE.Vector2((a[0] + dx * t - dy * n * k) * s, (a[1] + dy * t + dx * n * k) * s));
  });
  return new THREE.Shape(pts);
}

const uniforms = color => ({ uCam: { value: new THREE.Vector3() }, uColor: { value: color.clone() }, uTime: { value: 0 }, uPower: { value: 1 }, uMid: { value: room.holo.c[1] } });

const makers = {
  jigsaw() {
    const g = new THREE.Group();
    const add = (s, d, x, y, z, r, color) => {
      const ge = new THREE.ExtrudeGeometry(pieceShape(s), { depth: d, bevelEnabled: false, curveSegments: 1 }).translate(0, 0, -d / 2);
      const p = new THREE.Group();
      p.add(new THREE.Mesh(ge, world(SOLID, uniforms(color), { ...ADD, side: THREE.DoubleSide })));
      p.add(new THREE.Mesh(ribbons(new THREE.EdgesGeometry(ge, 30), s * .017), world(LINE, uniforms(color), { ...ADD, side: THREE.DoubleSide })));
      p.position.set(x, y, z);
      p.rotation.z = r;
      p.userData = { r, x, y };
      g.add(p);
      return p;
    };
    const big = add(.128, .024, 0, 0, 0, 0, CYAN);
    const small = [add(.034, .008, .118, .050, .02, .5, HOT), add(.028, .007, -.116, -.040, .03, -.8, CYAN), add(.024, .006, -.088, .082, -.03, 1.9, CYAN)];
    g.userData.tick = t => {
      big.rotation.y = Math.sin(t * .55) * .62;
      big.rotation.x = Math.sin(t * .37) * .12;
      small.forEach((p, i) => {
        p.rotation.set(Math.sin(t * .8 + i) * .5, t * (.5 + i * .2), p.userData.r + t * .3);
        p.position.y = p.userData.y + Math.sin(t * 1.1 + i * 2.1) * .009;
      });
    };
    return g;
  },

  cloud() { // 一朵像素云，几缕风绕着它转：风起，云涌
    const S = .0118, balls = [[-4.6, -.6, .2, 3.0], [-.6, 1.5, 0, 4.4], [4.2, .1, -.2, 3.4], [1.6, -.6, 1.6, 3.0], [-7.2, -1.8, 0, 1.9], [7.0, -1.7, .2, 2.0]];
    const solid = (x, y, z) => y >= -3 && balls.some(([a, b, c, r]) => (x - a) ** 2 + ((y - b) * 1.06) ** 2 + ((z - c) * 1.25) ** 2 < r * r);
    const pos = [], nor = [], idx = [];
    const faces = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    for (let x = -11; x <= 11; x++) for (let y = -4; y <= 7; y++) for (let z = -5; z <= 5; z++) {
      if (!solid(x, y, z)) continue;
      for (const [i, j, k] of faces) {
        if (solid(x + i, y + j, z + k)) continue;
        const u = [j, k, i], v = [k, i, j], n = pos.length / 3;
        for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          pos.push((x + (i + u[0] * p + v[0] * q) / 2) * S, (y + (j + u[1] * p + v[1] * q) / 2) * S, (z + (k + u[2] * p + v[2] * q) / 2) * S);
          nor.push(i, j, k);
        }
        idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
      }
    }
    const ge = new THREE.BufferGeometry();
    ge.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    ge.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    ge.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
    ge.setIndex(idx);
    const g = new THREE.Group(), c = new THREE.Group();
    c.add(new THREE.Mesh(ge, world(SOLID, uniforms(CYAN), { ...ADD, side: THREE.FrontSide })));
    c.add(new THREE.Mesh(ribbons(new THREE.EdgesGeometry(ge, 20), .00115), world(LINE, uniforms(new THREE.Color(.10, .52, .64)), { ...ADD, side: THREE.DoubleSide })));
    g.add(c);
    const winds = [[.118, -.012, 2.1, .9, CYAN], [.104, .034, 1.5, -1.25, HOT], [.128, -.040, 1.1, 1.6, CYAN]].map(([r, y, arc, sp, col]) => {
      const t = new THREE.Mesh(new THREE.TorusGeometry(r, .00125, 5, 60, arc), world(WIND, uniforms(col), { ...ADD, side: THREE.DoubleSide }));
      const h = new THREE.Group();
      t.rotation.x = Math.PI / 2;
      if (sp < 0) t.rotation.y = Math.PI;
      h.add(t);
      h.position.y = y;
      h.userData.sp = sp;
      g.add(h);
      return h;
    });
    g.userData.tick = t => {
      c.rotation.y = Math.sin(t * .42) * .55;
      c.position.y = Math.sin(t * .9) * .004;
      winds.forEach((h, i) => { h.rotation.set(.16 * Math.sin(t * .5 + i * 2), t * h.userData.sp, .10 * Math.cos(t * .4 + i)); });
    };
    return g;
  },

  lost() { // 空频道：一个等着被填上的虚线盒子
    const g = new THREE.Group(), box = new THREE.BoxGeometry(.118, .118, .118);
    const e = new THREE.EdgesGeometry(box), src = e.attributes.position, seg = [];
    for (let i = 0; i < src.count; i += 2) for (let k = 0; k < 6; k++) for (const q of [k / 6 + .02, k / 6 + .11])
      seg.push(...[0, 1, 2].map(c => THREE.MathUtils.lerp(src.array[i * 3 + c], src.array[i * 3 + 3 + c], q)));
    const d = new THREE.BufferGeometry();
    d.setAttribute("position", new THREE.Float32BufferAttribute(seg, 3));
    const line = new THREE.Mesh(ribbons(d, .0020), world(LINE, uniforms(CYAN), { ...ADD, side: THREE.DoubleSide }));
    g.add(line);
    g.userData.tick = t => {
      g.rotation.set(.42, t * .5, 0);
      const j = Math.random();
      line.visible = j > .07;
      line.position.x = j > .94 ? (Math.random() - .5) * .03 : 0;
    };
    return g;
  },
};

const BEAM = /* glsl */ `
uniform vec3 uColor; uniform float uTime, uPower;
void main() {
  float s = .55 + .45 * vnoise(vec2(vUv.x * 26., uTime * 2.3));
  float a = pow(max(0., 1. - vUv.y), 1.35) * s * smoothstep(0., .06, vUv.y);
  o = vec4(uColor * a * uPower, 0.);
}`;

export class Hologram {
  constructor() {
    this.group = new THREE.Group();
    this.group.position.set(...room.holo.c);
    this.body = new THREE.Group();
    this.group.add(this.body);
    this.shown = null;
    this.open = 0;
    this.cache = {};

    // 天线尖和底座射出来的光
    this.beam = world(BEAM, uniforms(CYAN), { ...ADD, side: THREE.DoubleSide });
    const c = new THREE.Vector3(...room.holo.c), pos = [], uv = [], idx = [];
    const fan = (from, pts) => {
      const k = pos.length / 3;
      pts.forEach((p, i) => { pos.push(...from, ...p); uv.push(i / (pts.length - 1), 0, i / (pts.length - 1), 1); });
      for (let i = 0; i < pts.length - 1; i++) idx.push(k + i * 2, k + i * 2 + 1, k + i * 2 + 3, k + i * 2, k + i * 2 + 3, k + i * 2 + 2);
    };
    for (const tip of room.holo.tips) {
      const f = new THREE.Vector3(...tip).sub(c), s = Math.sign(f.x);
      fan(f.toArray(), [...Array(9)].map((_, i) => { const a = (i / 8 - .5) * 2.3; return [s * .070 * Math.cos(a) * .5, .085 * Math.sin(a), .01]; }));
    }
    const hub = new THREE.Vector3(...room.holo.hub).sub(c);
    fan(hub.toArray(), [...Array(25)].map((_, i) => { const a = i / 24 * Math.PI * 2; return [Math.cos(a) * .088, -.062, Math.sin(a) * .088]; }));
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3));
    g.setIndex(idx);
    this.group.add(new THREE.Mesh(g, this.beam));
  }

  show(kind) { this.next = kind; }

  update(t, dt, cam, px) {
    if (this.next && this.next !== this.shown) { // 先收起旧的
      this.open -= dt * 7;
      if (this.open <= 0) {
        this.body.clear();
        this.shown = this.next;
        this.body.add(this.cache[this.shown] ??= makers[this.shown]());
        this.open = 0;
      }
    } else this.open = Math.min(1, this.open + dt * 2.6);
    const e = 1 - Math.pow(1 - Math.max(0, this.open), 3);
    this.body.scale.set(.25 + .75 * e, Math.max(.012, e), .25 + .75 * e);
    const flick = .86 + .14 * Math.sin(t * 31) * Math.sin(t * 17.3) - (Math.random() < .015 ? .4 : 0);
    this.level = flick * (.25 + .75 * e);
    this.body.children[0]?.userData.tick(t);
    this.group.traverse(o => {
      const u = o.material?.uniforms;
      if (!u?.uPower) return;
      u.uTime.value = t;
      u.uCam.value.copy(cam);
      u.uPower.value = (o.material === this.beam ? .085 : 1.5 + 2.5 * (1 - e)) * flick;
      if (u.uPx) u.uPx.value = px;
    });
  }
}
