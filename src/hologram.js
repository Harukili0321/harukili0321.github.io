// 显示器上方的全息图：每个频道、每个项目投一个，换的时候塌成一条线再重新展开
import * as THREE from "three";
import room from "./room.json";
import { ADD, OVER, picture, world } from "./gl.js";

const CYAN = new THREE.Color(.16, .82, 1.0), HOT = new THREE.Color(1.0, .34, .72);

// 立绘：正面和原图一样清楚；背后叠几层轮廓，转起来有厚度，边上透出一圈辉光
const FIGURE = /* glsl */ `
uniform sampler2D tMap; uniform float uTime, uLevel, uSlice;
void main() {
  vec2 uv = vec2(gl_FrontFacing ? vUv.x : 1. - vUv.x, 1. - vUv.y);
  float edge = min(min(vUv.x, 1. - vUv.x), vUv.y), keep = smoothstep(.0, .09, edge + (vnoise(vUv * 46. + uTime * .6) - .5) * .06 - .010);
  float rise = smoothstep(uLevel * 1.15, uLevel * 1.15 - .08, vUv.y + (vnoise(vUv * 30. + uTime * 3.) - .5) * .06);
  vec3 tint = mix(vec3(.30, .55, 1.), vec3(.95, .42, .90), vUv.y * .55 + .25 + .2 * sin(uTime * .7));
  if (uSlice > .5) {
    float soft = textureLod(tMap, uv, 3.6).a, rim = clamp(soft - textureLod(tMap, uv, 1.).a * .55, 0., 1.);
    o = vec4(tint * rim * keep * rise * (.10 + .05 * sin(uTime * 2.1 + vUv.y * 9.)), 0.);
    return;
  }
  vec4 m = crisp(tMap, uv);
  float a = m.a * keep * rise;
  vec3 c = toLinear(m.rgb / max(m.a, .004)) * .90 * (1. - .03 * (.5 + .5 * sin(vUv.y * 420. - uTime * 8.)) * smoothstep(.006, .002, fwidth(vUv.y)));
  o = vec4(unfilm(c) * a, a);
}`;

/** 一张抠好的图立在光里。tick(时间, 亮度 0..1) */
export function standee(url, height, swing = 1) {
  const g = new THREE.Group(), body = new THREE.Group(), tex = { value: null }, layers = [];
  g.add(body);
  body.visible = false;
  picture(url).then(t => {
    tex.value = t;
    const plane = new THREE.PlaneGeometry(height * t.userData.ratio, height);
    for (let i = 5; i >= 0; i--) {
      const u = { tMap: tex, uTime: { value: 0 }, uLevel: { value: 0 }, uSlice: { value: i ? 1 : 0 } };
      const m = new THREE.Mesh(plane, world(FIGURE, u, { ...(i ? ADD : OVER), side: THREE.DoubleSide }));
      m.position.z = -i * height * .011;
      m.renderOrder = 10 - i;
      layers.push(u);
      body.add(m);
    }
    body.visible = true;
  }).catch(e => console.warn(e));
  g.userData.tick = (t, level = 1) => {
    body.rotation.y = Math.sin(t * .62) * .40 * swing;
    body.position.y = Math.sin(t * 1.1) * height * .015;
    for (const u of layers) { u.uTime.value = t; u.uLevel.value += (level - u.uLevel.value) * .08; }
  };
  return g;
}

const SOLID = /* glsl */ `
uniform vec3 uCam, uColor; uniform float uTime, uPower, uMid;
void main() {
  vec3 v = normalize(uCam - vW), n = normalize(vN);
  float rim = pow(max(0., 1. - abs(dot(n, v))), 1.5);
  float scan = .50 + .50 * sin(vW.y * 1500. - uTime * 11.);
  float sweep = exp(-sq((fract((vW.y - uMid) * 3.2 - uTime * .33) - .5) * 11.));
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

const light = (shader, color, side = THREE.DoubleSide) => world(shader, uniforms(color), { ...ADD, side });
const tint = (color, k) => color.clone().multiplyScalar(k);

function strokes(points, color, width) {
  const ge = new THREE.BufferGeometry();
  ge.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  return new THREE.Mesh(ribbons(ge, width), light(LINE, color));
}

function shell(group, ge, color, width = .0014) {
  const p = new THREE.Group();
  p.add(new THREE.Mesh(ge, light(SOLID, color)), new THREE.Mesh(ribbons(new THREE.EdgesGeometry(ge, 34), width), light(LINE, color)));
  group.add(p);
  return p;
}

function plate(points, depth) {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
}

function loop(points, at, n = 48) {
  for (let i = 0; i < n; i++) points.push(...at(i / n * 2 * Math.PI), ...at((i + 1) / n * 2 * Math.PI));
}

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

  chibi() { // 图库：挥爪的猫娘
    const g = standee("/holo/cat-selfie.webp", .27), tick = g.userData.tick;
    g.position.y = .018;
    g.userData.tick = t => tick(t, 1);
    return g;
  },

  spectrum(player) { // 音乐：一圈光柱跟着歌跳，中间浮着音符
    const N = 56, R = .098, pos = [], k = [], idx = [], g = new THREE.Group(), w = .0030;
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), b = i < N / 2 ? i : N - 1 - i;
      for (const [u, v] of [[-s * w, c * w], [c * w, s * w]]) { // 十字交叉的两片，哪边看都有粗细
        const n = pos.length / 3;
        for (const [d, e] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { pos.push(c * R + u * d, 0, s * R + v * d); k.push(b, e); }
        idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
      }
    }
    const ge = new THREE.BufferGeometry();
    ge.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    ge.setAttribute("k", new THREE.Float32BufferAttribute(k, 2));
    ge.setIndex(idx);
    const ring = new THREE.Mesh(ge, new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, ...ADD, side: THREE.DoubleSide, uniforms: { ...uniforms(CYAN), uBands: { value: player.bands }, uHot: { value: HOT } },
      vertexShader: `precision highp float;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform float uBands[${player.bands.length}];
in vec3 position; in vec2 k; out float vE, vV;
void main() { vV = uBands[int(k.x + .5)]; vE = k.y; vec3 p = position; p.y += (k.y - .5) * (.010 + vV * .150); gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.); }`,
      fragmentShader: `precision highp float;
uniform vec3 uColor, uHot; uniform float uPower; in float vE, vV; out vec4 o;
void main() { o = vec4(mix(uColor, uHot, abs(vE - .5) * 2. * smoothstep(.1, .7, vV)) * (.42 + .8 * vV) * uPower * .62, 0.); }`,
    }));
    ring.frustumCulled = false;
    const head = (x, y) => { const s = new THREE.Shape(); s.absellipse(x, y, .0185, .0135, 0, 7, false, .42); return s; };
    const beam = new THREE.Shape([[-.0225, -.034], [-.0175, -.034], [-.0175, .034], [.0345, .046], [.0345, -.022], [.0395, -.022], [.0395, .064], [-.0225, .050]].map(p => new THREE.Vector2(...p)));
    const note = new THREE.Group();
    for (const s of [head(-.0345, -.035), head(.0225, -.023), beam]) {
      const e = new THREE.ExtrudeGeometry(s, { depth: .010, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, -.005);
      note.add(new THREE.Mesh(e, world(SOLID, uniforms(CYAN), { ...ADD, side: THREE.DoubleSide })), new THREE.Mesh(ribbons(new THREE.EdgesGeometry(e, 34), .0014), world(LINE, uniforms(CYAN), { ...ADD, side: THREE.DoubleSide })));
    }
    g.add(ring, note);
    g.userData.tick = t => {
      ring.rotation.y = t * .22;
      note.rotation.y = Math.sin(t * .7) * .55;
      note.position.y = Math.sin(t * 1.2) * .004;
      note.scale.setScalar(1 + player.beat * .16);
    };
    return g;
  },

  globe() { // 经纬圈慢慢转，粉色光点荡出涟漪
    const g = new THREE.Group(), globe = new THREE.Group(), r = .091, grid = [], ring = [];
    g.add(globe);
    globe.add(new THREE.Mesh(new THREE.SphereGeometry(r, 40, 24), light(SOLID, tint(CYAN, .33), THREE.FrontSide)));
    for (const lat of [-.60, 0, .60]) {
      const y = r * Math.sin(lat), d = r * Math.cos(lat);
      loop(grid, a => [d * Math.cos(a), y, d * Math.sin(a)]);
    }
    for (const lon of [0, Math.PI / 3, Math.PI * 2 / 3])
      loop(grid, a => [r * Math.cos(a) * Math.cos(lon), r * Math.sin(a), r * Math.cos(a) * Math.sin(lon)]);
    globe.add(strokes(grid, tint(CYAN, .67), .00125));
    loop(ring, a => [.028 * Math.cos(a), .028 * Math.sin(a), 0], 36);
    const pings = [[-.57, .39], [.49, -.38]].map(([lon, lat]) => {
      const p = new THREE.Group(), normal = new THREE.Vector3(Math.sin(lon) * Math.cos(lat), Math.sin(lat), Math.cos(lon) * Math.cos(lat));
      p.position.copy(normal).multiplyScalar(r + .001);
      p.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
      const point = new THREE.Mesh(new THREE.SphereGeometry(.0056, 12, 8), light(SOLID, tint(HOT, 1.3), THREE.FrontSide));
      const ripple = strokes(ring, HOT, .00145);
      p.add(point, ripple);
      globe.add(p);
      return ripple;
    });
    g.rotation.z = -.19;
    g.userData.tick = t => {
      globe.rotation.set(.17, .50 * Math.sin(t * .39), 0);
      for (let i = 0; i < pings.length; i++) {
        const p = (t * .44 + i * .43) % 1, r = pings[i];
        r.scale.setScalar(.22 + .78 * p);
        r.material.uniforms.uColor.value.copy(HOT).multiplyScalar((1 - p) * .94);
      }
    };
    return g;
  },

  graph() { // 光沿着知识节点一颗颗传过去
    const g = new THREE.Group(), path = [], links = [];
    const pts = [[-.086, -.056, .019], [-.054, .012, .051], [-.076, .069, -.026], [-.010, .081, .009], [.004, .012, .021], [.068, .057, -.032], [.087, -.020, .038], [.050, -.075, -.039], [-.021, -.078, .008]];
    for (let i = 1; i < pts.length; i++) path.push(...pts[i - 1], ...pts[i]);
    for (const [a, b] of [[0, 8], [1, 4], [2, 4], [3, 5], [4, 7], [6, 8]]) links.push(...pts[a], ...pts[b]);
    g.add(strokes(links, tint(CYAN, .36), .00085), strokes(path, tint(CYAN, .67), .00115));
    const dot = new THREE.IcosahedronGeometry(1, 0);
    const nodes = pts.map((p, i) => {
      const size = i === 4 ? .015 : i % 3 === 1 ? .012 : .010;
      const n = shell(g, dot.clone().scale(size, size, size), i === 4 ? HOT : CYAN, .00095);
      n.position.set(...p);
      return n;
    });
    g.userData.tick = t => {
      g.rotation.set(.08 * Math.sin(t * .41), .64 * Math.sin(t * .43), -.06);
      for (let i = 0; i < nodes.length; i++) {
        const d = ((t * 2 - i) % 10 + 10) % 10;
        nodes[i].scale.setScalar(1 + .38 * Math.max(0, 1 - Math.min(d, 10 - d) / 1.15) ** 2);
      }
    };
    return g;
  },

  fox() { // 大耳尖吻，亮色勾出狐狸的白颊
    const g = new THREE.Group(), pos = [], bib = [], ears = [], rim = [], cheeks = [], eyes = [];
    const pale = new THREE.Color(.68, .94, 1);
    for (const d of [-1, 1]) {
      const p = (x, y, z) => [x * d, y, z];
      const a = p(0, .024, .030), b = p(.028, .035, .006), c = p(.078, .101, -.016), e = p(.081, .011, -.007);
      const f = p(.099, -.021, -.005), h = p(.061, -.049, .026), n = p(0, -.077, .065), j = p(0, -.089, .033);
      const k = p(.041, -.013, .036), m = p(.030, -.041, .048), back = p(.064, -.025, -.046), crown = p(0, .022, -.044);
      pos.push(...a, ...b, ...k, ...b, ...e, ...k, ...e, ...f, ...k, ...b, ...c, ...e, ...a, ...k, ...m, ...a, ...m, ...n);
      pos.push(...a, ...crown, ...b, ...b, ...crown, ...c, ...c, ...back, ...e, ...e, ...back, ...f, ...f, ...back, ...h, ...h, ...back, ...j, ...j, ...back, ...crown);
      bib.push(...f, ...h, ...k, ...k, ...h, ...m, ...m, ...h, ...n, ...h, ...j, ...n);
      const u = p(.040, .034, .006), v = p(.072, .082, -.009), w = p(.071, .019, -.001);
      ears.push(...u, ...v, ...w);
      rim.push(...a, ...b, ...b, ...c, ...c, ...e, ...e, ...f, ...b, ...e);
      cheeks.push(...f, ...h, ...h, ...j, ...f, ...k, ...k, ...m, ...m, ...n);
      if (d === 1) {
        rim.push(...a, ...n);
        cheeks.push(...j, ...n);
      }
      eyes.push(...p(.023, -.013, .043), ...p(.041, -.007, .039), ...p(.041, -.007, .039), ...p(.051, -.001, .031));
    }
    const facets = (points, color) => {
      const ge = new THREE.BufferGeometry();
      ge.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
      ge.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(points.length / 3 * 2), 2));
      ge.computeVertexNormals();
      g.add(new THREE.Mesh(ge, light(SOLID, color)));
    };
    facets(pos, tint(CYAN, .74)); facets(bib, pale); facets(ears, HOT);
    g.add(strokes(rim, tint(CYAN, .78), .0014), strokes(cheeks, pale, .00145), strokes(eyes, pale, .0027));
    const nose = plate([[-.012, .004], [.012, .004], [0, -.007]], .004).translate(0, -.070, .070);
    shell(g, nose, HOT, .00135);
    g.userData.tick = t => {
      g.rotation.set(.08 + .06 * Math.sin(t * .50), .42 * Math.sin(t * .54), .06 * Math.sin(t * .62));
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

/** 没有专属全息图的项目：把预告封面投成一块悬浮的画面 */
function cover(path) {
  const g = standee(`/${path}.webp`, .130), tick = g.userData.tick;
  g.position.y = .012;
  g.userData.tick = t => tick(t, 1);
  return g;
}

const BEAM = /* glsl */ `
uniform vec3 uColor; uniform float uTime, uPower;
void main() {
  float s = .55 + .45 * vnoise(vec2(vUv.x * 26., uTime * 2.3));
  float a = pow(max(0., 1. - vUv.y), 1.35) * s * smoothstep(0., .06, vUv.y);
  o = vec4(uColor * a * uPower, 0.);
}`;

export class Hologram {
  constructor(player) {
    this.player = player;
    this.group = new THREE.Group();
    this.group.position.set(...room.holo.c);
    this.body = new THREE.Group();
    this.group.add(this.body);
    this.shown = null;
    this.open = 0;
    this.cache = {};

    // 投影器射上来的一圈光
    this.beam = world(BEAM, uniforms(CYAN), { ...ADD, side: THREE.DoubleSide });
    const hub = new THREE.Vector3(...room.holo.hub).sub(new THREE.Vector3(...room.holo.c)), pos = [], uv = [], idx = [], N = 40;
    for (const [r0, r1, top] of [[.012, .098, -.070], [.006, .052, -.082]]) for (let i = 0, k = pos.length / 3; i <= N; i++) {
      const a = i / N * Math.PI * 2, x = Math.cos(a), z = Math.sin(a);
      pos.push(hub.x + x * r0, hub.y, hub.z + z * r0, x * r1, top, z * r1);
      uv.push(i / N, 0, i / N, 1);
      if (i < N) idx.push(k + i * 2, k + i * 2 + 1, k + i * 2 + 3, k + i * 2, k + i * 2 + 3, k + i * 2 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3));
    g.setIndex(idx);
    this.group.add(new THREE.Mesh(g, this.beam));
  }

  show(kind) { this.next = kind; }
  make(kind) { return this.cache[kind] ??= (makers[kind] ?? (() => cover(kind)))(this.player); }

  /** 别的频道的全息图也提前做好，换台时不卡 */
  async prepare(kinds, compile) {
    for (const k of kinds) if (k && !this.cache[k]) { await new Promise(r => setTimeout(r, 60)); await compile(this.make(k)); }
  }
  /** 被戳了一下：抖一抖，转一圈 */
  poke() { this.open = Math.min(this.open, .30); this.kick = 1; }

  update(t, dt, cam) {
    if (this.next && this.next !== this.shown) { // 先收起旧的
      this.open -= dt * 7;
      if (this.open <= 0) {
        this.body.clear();
        this.shown = this.next;
        this.body.add(this.make(this.shown));
        this.open = 0;
      }
    } else this.open = Math.min(1, this.open + dt * 2.6);
    const e = 1 - Math.pow(1 - Math.max(0, this.open), 3);
    this.body.scale.set(.25 + .75 * e, Math.max(.012, e), .25 + .75 * e);
    const flick = .86 + .14 * Math.sin(t * 31) * Math.sin(t * 17.3) - (Math.random() < .015 ? .4 : 0);
    this.level = flick * (.25 + .75 * e);
    this.kick = Math.max(0, (this.kick ?? 0) - dt / 1.3);
    this.body.rotation.y = -Math.PI * 2 * this.kick ** 3;
    this.body.children[0]?.userData.tick(t);
    this.group.traverse(o => {
      const u = o.material?.uniforms;
      if (!u?.uPower) return;
      u.uTime.value = t;
      u.uCam.value.copy(cam);
      u.uPower.value = (o.material === this.beam ? .11 : 1.5 + 2.5 * (1 - e)) * flick;
    });
  }
}
