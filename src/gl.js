// 全屏通道、着色器公共片段、贴图加载
import * as THREE from "three";
import room from "./room.json";
import { glsl, HI, LO } from "./sign.js";

export const EXPOSURE = 1.2;

export const COMMON = /* glsl */ `
precision highp float;
precision highp sampler2D;
float sq(float x) { return x * x; }   // 别用 pow(x, 2.)：x 为负时有的显卡会算出坏点
float hash1(float n) { return fract(sin(n) * 43758.5453); }
float hash2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 hash22(vec2 p) { float n = hash2(p); return vec2(n, hash2(p + n + 17.1)); }
float grain(ivec2 p, int t) {
  uvec3 v = uvec3(p.x, p.y, t) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z;
  return float(v.x >> 8u) / 16777215.;
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { return vnoise(p) * .55 + vnoise(p * 2.1 + 7.3) * .3 + vnoise(p * 4.3 + 1.7) * .15; }
vec3 dec(vec3 e, float s) { return pow(e, vec3(2.2)) * s; }
vec3 hdr(vec3 e) { vec3 x = pow(e, vec3(${room.gamma.toFixed(3)})); return ${room.knee.toFixed(3)} * x / (1.0005 - x); } // 和 pack.py 的 curve 互逆
// 细底图拆成两张存（pack.py 的 split_tone）：y 是亮度，t 是红、绿各占多少。压缩有误差，负数要夹掉，不然取幂会出坏点
vec3 join(float y, vec2 t) { return clamp(3. * y * vec3(t, 1. - t.x - t.y), 0., 1.); }
// 后期 film() 的逆运算：图片着色器先定好屏幕上要的颜色，过完后期正好还原成原图。
// film() 里「过曝变白」那一步没法还原（亮橙色会变粉），所以图片要把透明通道写成 0，跳过它
vec3 unfilm(vec3 y) {
  y = clamp(y, 0., .93);
  vec3 a = 2.51 - 2.43 * y, b = .03 - .59 * y;
  return (sqrt(b * b + .56 * a * y) - b) / (2. * a) / ${EXPOSURE.toFixed(3)} + .0022;
}
// 缩小时取四个错开的点再平均：清楚，又不会闪
vec4 crisp(sampler2D t, vec2 uv) {
  vec2 a = dFdx(uv), b = dFdy(uv);
  return .25 * (texture(t, uv + a * .125 + b * .375, -1.) + texture(t, uv - a * .125 - b * .375, -1.) + texture(t, uv + a * .375 - b * .125, -1.) + texture(t, uv - a * .375 + b * .125, -1.));
}
// 房间底图取样。放大时用双三次（Catmull-Rom，四个角几乎没分量，省掉），边缘利落，不会糊成一格一格；缩小时取多级贴图里偏清楚的一档
vec3 fine(sampler2D t, vec2 uv, vec2 dx, vec2 dy) {
  vec2 n = vec2(textureSize(t, 0));
  float s = max(length(dx * n), length(dy * n)), k = smoothstep(1.3, .9, s);   // s：一个屏幕像素跨过几个贴图像素
  vec3 v = k < 1. ? textureLod(t, uv, log2(max(s, 1.)) - .5).rgb : vec3(0.);
  if (k <= 0.) return v;
  vec2 p = uv * n, c = floor(p - .5) + .5, f = p - c;
  vec2 w0 = f * (f * (1. - .5 * f) - .5), w1 = 1. + f * f * (1.5 * f - 2.5), w3 = f * f * (.5 * f - .5), w2 = 1. - w0 - w1 - w3, w = w1 + w2;
  vec2 m = (c + w2 / w) / n, a = (c - 1.) / n, b = (c + 2.) / n;
  vec3 q = textureLod(t, m, 0.).rgb * w.x * w.y
    + textureLod(t, vec2(m.x, a.y), 0.).rgb * w.x * w0.y + textureLod(t, vec2(m.x, b.y), 0.).rgb * w.x * w3.y
    + textureLod(t, vec2(a.x, m.y), 0.).rgb * w0.x * w.y + textureLod(t, vec2(b.x, m.y), 0.).rgb * w3.x * w.y;
  q /= w.x * w.y + w.x * (w0.y + w3.y) + w.y * (w0.x + w3.x);
  return mix(v, clamp(q, 0., 1.), k);
}
vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
`;

/** 停电以后（blackout.js）还照得到东西的光有几处：门锁、出口灯牌、掌机…… */
export const GLOWS = 14;
/** 灯全灭了还看得见的：手电、窗外漏进来的一点光、几盏有电池的小灯。平时 uCut 是 0，用它的地方先看这个，什么也不多算 */
const CUT = /* glsl */ `
uniform float uCut; uniform vec4 uTorch; uniform vec3 uGloom, uTint, uGlowCol[${GLOWS}]; uniform vec4 uGlowAt[${GLOWS}];   // uTorch：照向哪儿，多亮；uTint 是手电的颜色
vec3 seen(vec3 c) { return pow(clamp(c, 0., .5), vec3(.6)); }   // 底图是亮着灯拍的，压平一点，当成东西本来的颜色
/** 手电照到 p 有多亮 */
float beam(vec3 p) {
  vec3 d = p - vec3(${room.eye.map(v => v.toFixed(4)).join(", ")}); float L = length(d), c = dot(d, uTorch.xyz) / L;
  return uTorch.w * (smoothstep(.958, .990, c) + .30 * smoothstep(.985, 1., c) + .09 * smoothstep(.78, 1., c)) * 1.7 / (.35 + .75 * L);
}
vec3 blackout(vec3 a, vec3 p, float sky) {
  vec3 l = uGloom * (1. + uFlash * sky * 7.) + uTint * beam(p);
  for (int i = 0; i < ${GLOWS}; i++) if (uGlowAt[i].w > 0.) { vec3 r = p - uGlowAt[i].xyz; l += uGlowCol[i] / (1. + dot(r, r) * uGlowAt[i].w); }
  return a * l * uDim * uCut;
}`;

/** 几组光怎么叠：底图和现场画的书脊、摆设用同一套，换台、关灯、放歌时才会一起变 */
export const LIT = /* glsl */ `
uniform vec3 uTv, uGal, uPc, uA, uB, uC, uDay, uBeam; uniform float uTime, uNeon, uHolo, uFlash, uDim, uBeat, uRoom; uniform sampler2D tSign;
/** 霓虹灯牌照到 p 这儿的光是什么颜色（sign.js）：在牌子上就看离哪根灯管近，别处是几种颜色混起来的 */
vec3 neonAt(vec3 p) {
  vec3 q = (p - vec3(${[room.neon[0], room.neon[1] + .009, room.neon[2] - .012].map(v => v.toFixed(4)).join(", ")})) / vec3(.3375, 1.089, .06);
  vec3 c = mix(${glsl(LO)}, ${glsl(HI)}, smoothstep(.9, 2.1, p.y));
  if (max(abs(q.x), max(abs(q.y), abs(q.z))) < .5) c = toLinear(textureLod(tSign, q.xy + .5, 0.).rgb);
  return c;
}
// 机箱和键盘的灯光：颜色沿着机箱流动，离得越远越均匀，墙上不会出现彩虹条纹
vec3 rgbAt(vec3 p) {
  vec3 d = p - uPc;
  float r = length(d), s = .5 + .5 * sin(uTime * .55 + dot(d, vec3(3.4, 6.2, 1.8)) / (1. + r * 1.6));
  return s < .5 ? mix(uA, uB, s * 2.) : mix(uB, uC, s * 2. - 1.);
}
/** 单独做的摆设没有渲染好的日光，按朝向估一个：窗在 -z 那头 */
vec3 window(vec3 n) { return uDay * (.22 + .50 * max(dot(n, vec3(.12, .30, -.94)), 0.)); }
/** 关灯：照到的地方按比例变暗，灯本身（特别亮的地方）几乎全灭 */
vec3 dimmed(vec3 c, vec3 k) { return c * k / (1. + c * (1. - k) * 1.5); }
/** base 常亮的灯，tv 显示器，k 霓虹、全息、机箱，gal 图库投影；sky 是窗外闪电照得到多少 */
vec3 lit(vec3 base, vec3 tv, vec3 k, float gal, vec3 p, float sky) {
  vec3 c = dimmed(base, vec3(uRoom)) * (1. + uFlash * sky * vec3(.9, 1.5, 2.1)) + tv * uTv;
  k.r *= .75 / (1. + k.r * .42);   // 灯管本身很亮，压一压，才看得出颜色，不会冲成白的
  c += neonAt(p) * k.r * uNeon + vec3(.10, .78, 1.) * k.g * uHolo + rgbAt(p) * k.b * uBeat;   // 放歌时机箱灯跟着鼓点
  return c * uDim + gal * uGal;    // 打开图库时屋里的灯压暗，只剩投影的光
}` + CUT;

/** 画在底图里的东西晃起来（toys.js 的 bend 来填）：不动模型，只看每个方向现在该画什么。tOwn 红：它的轮廓；绿：挡在它前面的东西 */
export const BENDS = 4;
export const SWAY = /* glsl */ `
uniform sampler2D tOwn; uniform vec4 uBendA[${BENDS}], uBendB[${BENDS}], uBendC[${BENDS}], uBendE[${BENDS}]; uniform float uBendD[${BENDS}];
/** 视线 d 落在一张正对镜头的平面上的哪儿。a：平面中心的方向，和离镜头多远 */
vec3 onto(vec3 d, vec4 a, out vec3 R, out vec3 U) {
  R = normalize(vec3(-a.z, 0., a.x)); U = cross(R, a.xyz);
  float k = dot(d, a.xyz);
  vec3 h = d * (a.w / max(k, 1e-4));
  return vec3(dot(h, R), dot(h, U), step(0., k));
}
/** 离中心 p 米的地方在小图里的哪儿。size：这一小块的半宽半高（米），at：它在图里的左上角和宽高。出了这一小块 z 是 0 */
vec3 tile(vec2 p, vec2 size, vec4 at) { vec2 u = p / size; return vec3(at.xy + (vec2(u.x, -u.y) * .5 + .5) * at.zw, step(max(abs(u.x), abs(u.y)), 1.)); }
float own(vec2 p, vec2 size, vec4 at) { vec3 t = tile(p, size, at); return t.z * textureLod(tOwn, t.xy, 0.).r; }
/** 这个方向现在画的是不是正在晃的东西：是就返回大于 0 的数，to 是该去底图的哪个方向取。hid：露出来的背后在小图里的哪儿，z 是 1 才算 */
float swayed(vec3 d, out vec3 to, out vec3 hid) {
  float on = 0.; vec3 R, U;
  to = d; hid = vec3(0.);
  for (int i = 0; i < ${BENDS}; i++) {
    vec4 A = uBendA[i], B = uBendB[i], E = uBendE[i];
    if (A.w <= 0.) continue;
    vec3 q = onto(d, A, R, U);
    if (q.z < .5 || abs(q.x) > B.x * 1.9 || abs(q.y) > B.y * 1.9) continue;
    vec3 t = tile(q.xy, B.xy, E);
    if (t.z > .5) {
      if (textureLod(tOwn, t.xy, 0.).g > .5) continue;             // 挡在它前面的东西照旧
      if (textureLod(tOwn, t.xy, 2.5).r > .02) hid = t;            // 比轮廓宽一圈：底图上它的边会晕开一两个像素
    }
    float k = abs(uBendD[i]) > .5 ? smoothstep(0., .015, (q.y - B.z) * uBendD[i]) : 1.;   // 花盆不动，只有叶子动
    vec2 s = q.xy + k * (mat2(uBendC[i]) * vec2(q.x, q.y - B.z) + vec2(0., B.w));
    float a = own(s, B.xy, E);
    if (a > max(on, .4)) { on = a; to = A.xyz * A.w + R * s.x + U * s.y; }
  }
  return on;
}`;

const FS_VERT = /* glsl */ `
in vec3 position;
out vec2 vUv;
void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }
`;

const tri = new THREE.BufferGeometry();
tri.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const quadCam = new THREE.Camera();

/** 画满整个目标的一次着色 */
export class Pass {
  constructor(frag, uniforms) {
    this.u = uniforms;
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: "precision highp float;\n" + FS_VERT, fragmentShader: COMMON + "in vec2 vUv;\nout vec4 o;\n" + frag,
      uniforms, depthTest: false, depthWrite: false,
    });
    this.mesh = new THREE.Mesh(tri, this.mat);
    this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.mesh);
  }
  render(renderer, target) {
    renderer.setRenderTarget(target);
    renderer.render(this.scene, quadCam);
  }
}

export const world = (frag, uniforms, extra = {}) => new THREE.RawShaderMaterial({
  glslVersion: THREE.GLSL3,
  vertexShader: /* glsl */ `
precision highp float;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
in vec3 position; in vec2 uv; in vec3 normal;
out vec3 vW; out vec2 vUv; out vec3 vN;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vW = w.xyz; vUv = uv; vN = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
  fragmentShader: COMMON + "in vec3 vW; in vec2 vUv; in vec3 vN;\nout vec4 o;\n" + frag,
  uniforms, ...extra,
});

/** 贴图：画布内容每次改完设 needsUpdate */
export const canvas = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
export const texOf = (c, mip = false) => {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = mip;
  t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.anisotropy = mip ? 4 : 1;
  return t;
};

export const FONT = '"HK Display", "MiSans", "PingFang SC", "Microsoft YaHei UI", sans-serif';

/** 按透明度正常混合，颜色事先乘过透明度 */
export const MIX = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
/** 图片盖在场景上：正常混合，同时把主画面的透明通道（后期强度，见 post.js）降到 0 */
export const OVER = { ...MIX, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };
export const ADD = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor };

// ---- 加载
// 开场要用的文件在 index.html 里就开始下了，这里直接接着用
const early = window.early;

const bitmap = async (blob, opt) => createImageBitmap(blob, opt).catch(() => createImageBitmap(blob));
const RAW = { colorSpaceConversion: "none", premultiplyAlpha: "none" };

/** 几千万像素的图在主线程上解码，收尾时画面会停三四十毫秒，所以放到单独的线程里解。用完 stop() */
function decoder() {
  const url = URL.createObjectURL(new Blob([`onmessage = e => createImageBitmap(e.data, ${JSON.stringify(RAW)}).then(b => postMessage(b, [b]), () => postMessage(null))`], { type: "text/javascript" }));
  const w = new Worker(url);
  return {
    decode: blob => new Promise(ok => { w.onmessage = e => ok(e.data); w.onerror = () => ok(null); w.postMessage(blob); }).then(b => b ?? bitmap(blob, RAW)),
    stop() { w.terminate(); URL.revokeObjectURL(url); },
  };
}

export function bitmapTexture(bmp, mip = false) {
  const t = new THREE.Texture(bmp);
  t.flipY = false;
  t.userData.ratio = bmp.width / bmp.height;
  t.generateMipmaps = mip;
  t.colorSpace = THREE.NoColorSpace;
  t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.onUpdate = () => { t.onUpdate = null; bmp.close(); }; // 传到显卡后就放掉内存里的那份
  t.needsUpdate = true;
  return t;
}

/** 大图分条传给显卡，pace 每等一次传一条，画面不卡。format 只留一两个通道时显存跟着省；loop 是左右首尾相接，aniso 是斜着看时多取几个点 */
export async function stream(renderer, bmp, format, mip, pace, loop, aniso = 1) {
  const { width: w, height: h } = bmp, t = new THREE.DataTexture(null, w, h, format), src = new THREE.Texture(bmp), rows = Math.ceil(2e6 / w);
  t.source.dataReady = false; // 先只占位置
  t.generateMipmaps = mip;
  t.mipmapsAutoUpdate = false;
  t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  if (loop) t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  await pace();
  renderer.initTexture(t);
  for (let y = 0; y < h; y += rows) {
    await pace();
    const end = Math.min(h, y + rows);
    t.mipmapsAutoUpdate = end === h; // 传完最后一条再算缩小的几级
    renderer.copyTextureToTexture(src, t, new THREE.Box2(new THREE.Vector2(0, y), new THREE.Vector2(w, end)), new THREE.Vector2(0, y));
  }
  bmp.close?.();
  return t;
}

/** 普通图片（图库的图、立绘）→ 贴图。颜色已经乘过透明度，这样缩放时边缘不会发黑发白 */
export async function picture(url, priority = "low") {
  const r = await fetch(url, { priority });
  if (!r.ok || r.headers.get("content-type")?.startsWith("text/html")) throw new Error(`${url}: ${r.status}`);
  const t = bitmapTexture(await bitmap(await r.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "premultiply" }), true);
  t.anisotropy = 8;
  return t;
}

export class Loader {
  /** url：文件名 → 网址 */
  constructor(url, onProgress) { this.url = url; this.got = 0; this.need = 0; this.tell = onProgress; }

  async bytes(path, guess) {
    const { get } = await early, first = get[path];
    delete get[path];
    const r = await (first ?? fetch(this.url(path)));
    if (!r.ok || r.headers.get("content-type")?.startsWith("text/html")) throw new Error(`${path}: ${r.status}`);
    const size = Number(r.headers.get("content-length")) || guess;
    this.need += size;
    const chunks = [];
    let mine = 0;
    for (const reader = r.body.getReader(); ;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      mine += value.length;
      this.got += value.length;
      this.tell?.(Math.min(1, this.got / this.need));
    }
    this.need += mine - size;
    return new Blob(chunks);
  }

  /** folders 按顺序试，前一个没有就用后一个 */
  async texture(name, { folders = [""], guess = 200000, red = false, format = red ? THREE.RedFormat : undefined, mip = false } = {}) {
    const { ext } = await early;
    let raw;
    for (const [i, f] of folders.entries()) {
      try { raw = await this.bytes(`${f}${name}.${ext}`, guess); break; } catch (e) { if (i === folders.length - 1) throw e; }
    }
    const t = bitmapTexture(await bitmap(new Blob([raw], { type: `image/${ext}` }), RAW), mip);
    if (format) t.format = format; // 灰度图只占四分之一显存
    return t;
  }

  /** 渲染原尺寸的底图：不抢带宽，下完分条传上去 */
  async big(renderer, name, pace, { format = THREE.RGBAFormat, mip = false } = {}) {
    this.worker ??= decoder();
    await pace();
    const r = await fetch(this.url(`max/${name}.avif`), { priority: "low" });
    if (!r.ok || r.headers.get("content-type")?.startsWith("text/html")) throw new Error(`${name}: ${r.status}`);
    const blob = new Blob([await r.arrayBuffer()], { type: "image/avif" });
    return stream(renderer, await this.worker.decode(blob), format, mip, pace);
  }
}
