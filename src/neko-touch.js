// 手（鼠标、手指）在她身上是什么感觉：划过头发、尾巴、挂坠会带起来，凑近耳朵耳朵会躲，摸头的时候头往手心里靠；
// 鼠标在她旁边晃来晃去，她当成逗猫棒：先盯住，压低身子扭两下，再扑上去。neko.js 每帧来叫一次，点在脸上哪儿也归这里认
import * as THREE from "three";

const { clamp, lerp, smoothstep } = THREE.MathUtils, { hypot, sin, PI } = Math, any = a => a[Math.floor(Math.random() * a.length)], between = (a, b) => a + Math.random() * (b - a);

/** 小弹簧：w 多快，z 多稳 */
class Spring {
  constructor(w, z) { this.w = w; this.z = z; this.x = this.v = 0; }
  step(to, dt) { for (let left = Math.min(dt, .1); left > 1e-6; left -= 1 / 120) { const h = Math.min(left, 1 / 120); this.v += (this.w * this.w * (to - this.x) - 2 * this.z * this.w * this.v) * h; this.x += this.v * h; } return this.x; }
}

export class Touch {
  constructor(neko) {
    this.neko = neko;
    this.x = this.y = this.vx = this.vy = 0;     // 手在立绘上哪儿（图高为 1），划得多快（图高每秒）
    this.last = null;                            // 上一帧手在窗口里哪儿
    this.finger = null;                          // 手指按着的时候在哪儿；鼠标不用
    this.mouse = false;                          // 有没有鼠标。触屏上手指抬起来，手就不在屋里了
    this.far = 9; this.over = false;             // 离鼻子多远（头的半高是 1）；在不在她身上
    this.ears = [new Spring(17, .40), new Spring(17, .40)];      // 左右耳朵各往外压多少弧度
    this.press = new Spring(9, .8); this.side = new Spring(8, .75);      // 摸头：头发被压下去多少，头往哪边靠
    this.cross = 0; this.boop = 0;               // 两只眼睛往中间凑多少；鼻子刚被点过
    this.rang = 0; this.fuss = {};               // 挂坠刚响过；哪儿被拨烦了
    this.prey = 0; this.turns = 0; this.rest = 0;      // 逗猫：多来劲、手来回拐了几次、还要歇多久
    this.dir = null;                             // 上一回划得快的时候往哪边
    this.hunt = null;                            // 扑到哪一步了
    this.tries = 0; this.ago = 0;                // 连着扑了几下；上回扑完多久了
    this.aim = 0;                                // 伸出去的手转了多少
    this.body = { x: 0, dip: 0, big: 0, tilt: 0 };      // 扑的时候身子往哪儿去了
    this.fluff = new Spring(24, .38); this.fright = null;      // 尾巴炸毛：鼓到几成；吓了多大一跳、还要多久才缓过来
    this.out = { x: 0, dip: 0, big: 0, tilt: 0, nod: 0, turn: 0, aim: 0 };      // 这一刻身子额外怎么动
  }

  /** 换了一张画：记下鼻子、眼睛、脸颊在哪儿 */
  wear(s) {
    const f = s.face, h = s.head;
    this.feat = null;
    if (!f?.tiles || !h) return;
    const { tiles: T, size: [w, H], box: [bx, by, bw, bh] } = f, mid = t => t && [bx + (t[4] + t[2] / 2) / w * bw, by + (t[5] + t[3] / 2) / H * bh], nose = mid(T.nose), l = mid(T["hole.open.l"] ?? T["hole.l"] ?? T["shut.l"]), r = mid(T["hole.open.r"] ?? T["hole.r"] ?? T["shut.r"]);
    if (!nose || !l || !r) return;
    const a = Math.atan2(r[1] - l[1], r[0] - l[0]), R = h.r[1], down = ([x, y], k) => [x - sin(a) * R * k, y + Math.cos(a) * R * k];
    this.feat = { nose, l, r, R, cheekL: down(l, .28), cheekR: down(r, .28) };
  }

  /** 点在脸上的哪儿 */
  zone(x, y) {
    const f = this.feat;
    if (!f) return null;
    const near = (p, r) => hypot(x - p[0], y - p[1]) < f.R * r;
    return near(f.nose, .17) ? "nose" : near(f.cheekL, .22) ? "cheekL" : near(f.cheekR, .22) ? "cheekR" : null;
  }

  /** 耳朵抖一下。side：0 看的人左边，1 右边，不写两只都抖 */
  twitch(side, k = 1) { for (const i of side === undefined ? [0, 1] : [side]) this.ears[i].v += (3.6 + Math.random() * 2) * k; }

  /** 吓一跳：尾巴炸开，过一会儿才慢慢收回去。k 吓得多厉害 */
  startle(k = 1) { if (this.neko.calm || !this.neko.a?.doll?.by.puff) return; this.fright = { k: Math.max(k, this.fright?.k ?? 0), t: between(1.5, 2.3) * (.6 + .4 * k) }; this.fluff.v = Math.max(this.fluff.v, 9 * k); }

  /** 炸毛这一刻：猛地鼓起来、抖几下，缓过来了一点点收 */
  bristle(dt) {
    const f = this.fluff, was = f.x, { doll } = this.neko.a;
    if (this.fright && (this.fright.t -= dt) < 0) this.fright = null;
    if (!this.fright && was < .004) { if (was) { f.x = f.v = 0; doll.wear("puff", 0); } return; }
    if (this.fright) f.step(this.fright.k, dt); else { f.v = 0; f.x *= Math.exp(-dt * 1.5); f.x -= dt * .06; }
    f.x = clamp(f.x, 0, 1.45);
    doll.wear("puff", f.x);
    if (this.fright) doll.flick("tail", (Math.random() - .5) * 60 * dt * f.x);      // 还在发抖
  }

  /** 每帧来一次。返回身子额外怎么动，加在小动作上 */
  update(t, dt, env) {
    const n = this.neko, s = n.spot, doll = n.a.doll, o = this.out;
    Object.assign(o, { x: 0, dip: 0, big: 0, tilt: 0, nod: 0, turn: 0, aim: 0 });
    if (!doll || !dt || n.calm) return o;
    if (!!this.finger !== !!this.touching) { this.touching = !!this.finger; this.last = null; }      // 手指刚放下、刚抬起来，不算划过去
    const { c, r } = s.head, hand = this.finger ?? (this.mouse ? [env.mx, env.my] : null), [x, y] = hand ? n.locate(...hand, env.cam) : [c[0] + 9, c[1]], moved = !!hand && !!this.last && (hand[0] !== this.last[0] || hand[1] !== this.last[1]), [px, py] = moved ? n.locate(...this.last, env.cam) : [x, y], jump = hypot(x - px, y - py) > .5;
    this.last = hand && [...hand];
    if (doll.by.puff) this.bristle(dt); else if (this.fright || this.fluff.x) { this.fright = null; this.fluff.x = this.fluff.v = 0; }      // 抱着尾巴的那张没有炸毛的样子
    const k = 1 - Math.exp(-dt * 22), vx = jump ? 0 : (x - px) / dt, vy = jump ? 0 : (y - py) / dt;
    this.vx += (vx - this.vx) * k; this.vy += (vy - this.vy) * k; this.x = x; this.y = y;
    const speed = hypot(this.vx, this.vy), f = this.feat, still = !n.mind.hold && !env.held && (n.mind.steady ?? 1) > .1;      // 上面盖着留言板、正拖着画面转身，都不算碰她
    const [fx, fy] = doll.level("face", x, y);
    this.far = f ? hypot(fx - f.nose[0], fy - f.nose[1]) / f.R : hypot(x - c[0], y - c[1]) / r[1];
    this.over = !!(n.hot || this.finger) && this.far < 6;

    // 划过去，碰着什么带什么
    if (moved && still && speed > .10 && this.far < 9) { const who = doll.brush(x, y, clamp(this.vx, -3, 3), clamp(this.vy, -3, 3), dt); if (who) this.ruffled(who, speed, t, dt); }
    for (const q in this.fuss) this.fuss[q] = Math.max(0, this.fuss[q] - dt * .5);

    // 耳朵：手凑过来就往外躲；没人碰的时候偶尔单独抖一只
    ["earL", "earR"].forEach((q, i) => {
      const p = doll.rig.parts[q], [a, b] = Array.isArray(p) ? [p[0], p.at(-1)] : p?.pts ? [p.pts[0], p.pts.at(-1)] : [c, c], long = hypot(b[0] - a[0], b[1] - a[1]) || .05, d = hypot(fx - lerp(a[0], b[0], .55), fy - lerp(a[1], b[1], .55)) / long;
      this.ears[i].step(this.over || d < .8 ? (1 - smoothstep(d, .30, .95)) * .20 : 0, dt);
      this.ears[i].x = clamp(this.ears[i].x, -.08, .25);
    });
    if (Math.random() < dt * .16) this.twitch(Math.random() < .5 ? 0 : 1, .8);

    // 摸头：头发压下去一点，头往手心里靠
    const petted = n.joy > 0 && this.far < 5;
    o.nod += this.press.step(petted ? .0034 : 0, dt);
    const lean = this.side.step(petted ? clamp((x - c[0]) / r[0], -1, 1) : 0, dt);
    o.tilt += lean * .030; o.turn += lean * .0030;

    // 手指到了鼻子跟前，两只眼睛往中间凑
    this.boop = Math.max(0, this.boop - dt);
    const close = f && (this.finger || n.idle < 2.5) && !s.asleep ? 1 - smoothstep(this.far, .10, .85) : 0;
    this.cross += (Math.max(close * 1.2, this.boop > 0 ? 1.9 : 0) - this.cross) * (1 - Math.exp(-dt * 13));

    const go = { x: 0, dip: 0, big: 0, tilt: 0 }, b = this.body;
    this.tease(t, dt, env, speed, still, go);
    for (const q in go) { b[q] += (go[q] - b[q]) * (this.hunt ? 1 : 1 - Math.exp(-dt * 12)); o[q] += b[q]; }      // 扑到一半被打断了，身子慢慢收回来，不是一下弹回去
    // 伸出去的手跟着鼠标的高低转；扑完了慢慢转回来
    this.aim += ((this.hunt ? clamp(this.aimAt(), -.42, .34) : 0) - this.aim) * (1 - Math.exp(-dt * (this.hunt ? 14 : 9)));
    o.aim = this.aim;
    return o;
  }

  /** 拨到了哪儿，她知不知道 */
  ruffled(who, speed, t, dt) {
    const n = this.neko, name = who.replace(/[LR]$/, "");
    if (name === "pend" && t > this.rang) { this.rang = t + .28; n.onsfx?.("tinkle", clamp(speed, .3, 2)); }
    if (n.spot.asleep || this.hunt) return;
    if (who === "tail" || who === "ahoge") {
      this.fuss[who] = (this.fuss[who] ?? 0) + speed * dt * 3;
      if (this.fuss[who] > 1.6) { this.fuss[who] = -4; n.mind.felt(who); }
    }
  }

  // ---- 逗猫
  /** 这儿能不能扑：伸手的（reach），或者原地扑一下（paw） */
  get ways() { const { alt } = this.neko.spot; return alt?.reach ? "reach" : alt?.cheer ? "paw" : null; }

  tease(t, dt, env, speed, still, o) {
    const n = this.neko, m = n.mind, { c, r } = n.spot.head;
    this.rest = Math.max(0, this.rest - dt);
    if ((this.ago = this.hunt ? 0 : this.ago + dt) > 20) this.tries = 0;      // 隔久了再玩，从头数
    if (m.cross && this.hunt) { this.hunt = null; this.prey = 0; }            // 被戳烦了，不玩了
    if (!this.ways || !m.free || m.nap || m.hold || n.shy > 0 || n.joy > 0 || this.finger) { this.prey = 0; if (this.hunt) this.over_(); return; }
    // 在她旁边、又没碰着她，来回快快地晃：越晃越来劲
    const near = this.far > .75 && this.far < 5.2 && !n.hot, fast = still && speed > .35, back = fast && this.dir && this.vx * this.dir[0] + this.vy * this.dir[1] < 0;      // 和上一回划得快的时候比，方向反了就是拐了一次弯。拐弯那一刻速度是零，只和前一帧比会漏掉
    if (fast) this.dir = [this.vx, this.vy];
    if (back) this.turns = Math.min(6, this.turns + 1);
    this.turns = Math.max(0, this.turns - dt * 1.1);
    this.prey = clamp(this.prey + (near && still && speed > .28 ? dt * (.26 + Math.min(speed, 2) * .36) * (.35 + this.turns * .30) : -dt * .34), 0, 2);
    const h = this.hunt;
    if (!h) {
      if (this.prey > .85 && !this.rest && m.rank < 2 && !m.cross) { this.hunt = { step: "stare", t: 0 }; m.stalk(); this.twitch(undefined, .6); }
      return;
    }
    h.t += dt;
    m.busy(1.2);
    const dx = clamp((this.x - c[0]) / r[0], -3, 3), dy = clamp((this.y - c[1]) / r[1], -3, 3);
    if (h.step === "stare") {                    // 盯住了，头跟着转，尾巴尖一抽一抽
      if (this.prey < .25) { this.over_(); return; }
      if (h.t > .9 && this.prey > 1.1) Object.assign(h, { step: "wiggle", t: 0, long: between(.62, .95) });
    } else if (h.step === "wiggle") {            // 压低身子，左右扭两下
      const q = h.t / h.long, a = smoothstep(q, 0, .25);
      o.dip += .016 * a; o.x += sin(h.t * PI * 2 * 4.2) * .0032 * a; o.tilt += sin(h.t * PI * 2 * 4.2 + .6) * .006 * a; o.big -= .008 * a;
      if (q >= 1) { Object.assign(h, { step: "strike", t: 0, side: Math.sign(dx) || 1, hit: false }); m.strike(this.ways === "reach" && Math.abs(this.aimAt(n.spot.alt.reach)) > 1 ? "lunge" : this.ways); n.onsfx?.("swish"); }      // 手只伸得到一边，够不着的那边就只扑过去
    } else if (h.step === "strike") {            // 扑：身子往前一冲，手伸出去抓
      const q = h.t / 1.05, go = smoothstep(h.t, 0, .13) * (1 - smoothstep(h.t, .42, 1.0));
      o.big += .045 * go - .008 * (1 - smoothstep(h.t, 0, .10)); o.x += h.side * .012 * go; o.tilt += h.side * .030 * go; o.dip += .016 * (1 - smoothstep(h.t, 0, .10));
      if (!h.hit && h.t > .20) { h.hit = true; h.got = this.reachable(dx, dy, speed); m.pounce(h.got, ++this.tries); if (h.got) n.catch(this.x, this.y); }
      if (q >= 1) { if (this.tries >= 3) { this.tries = 0; this.rest = between(16, 26); this.prey = 0; m.weary(); } else { this.rest = h.got ? between(3, 5) : between(.9, 1.8); this.prey *= h.got ? .2 : .7; } this.hunt = null; }
    }
  }

  /** 手要转多少才对着鼠标。立绘上写着手肘（raise.p）和手掌（palm）在哪儿。set 是哪一套手臂，不写就是现在这套 */
  aimAt(set = this.neko.a.set) {
    const { doll } = this.neko.a, p = set && doll.parts.find(q => q.set === set && q.raise), palm = doll.rig.sets?.[set]?.palm;
    if (!p || !palm) return 0;
    const [ex, ey] = p.raise.p, d = Math.atan2(this.y - ey, this.x - ex) - Math.atan2(palm[1] - ey, palm[0] - ex);
    return Math.atan2(sin(d), Math.cos(d));
  }

  /** 抓没抓着：离手掌够近、又没甩得太快。没画手臂的，离脸近就算 */
  reachable(dx, dy, speed) {
    const { doll } = this.neko.a, set = this.neko.a.set, palm = doll.rig.sets?.[set]?.palm, p = palm && doll.parts.find(q => q.set === set && q.raise);
    if (speed > 2.4) return false;
    if (!p) return this.ways !== "reach" && hypot(dx, dy) < 2.1;
    const [ex, ey] = p.raise.p, a = this.aim, X = palm[0] - ex, Y = palm[1] - ey, hx = ex + X * Math.cos(a) - Y * sin(a), hy = ey + X * sin(a) + Y * Math.cos(a);
    return hypot(this.x - hx, this.y - hy) < this.neko.spot.head.r[1] * .62;
  }

  /** 不扑了 */
  over_() { this.hunt = null; this.tries = 0; this.rest = Math.max(this.rest, 1.5); this.neko.mind.calmdown(); }

  /** 看不见她了：扑到一半的、炸着的毛都算了，不等回来再接着演 */
  away() {
    this.tries = 0; this.dir = null;
    if (!this.hunt && !this.prey && !this.fright && !this.fluff.x && !this.aim) return;
    this.hunt = this.fright = null; this.fluff.x = this.fluff.v = this.prey = this.aim = 0;
    this.body = { x: 0, dip: 0, big: 0, tilt: 0 };
    this.neko.a?.doll?.wear("puff", 0);
  }

  /** 换了地方：都忘掉 */
  reset() { this.away(); this.turns = this.tries = this.boop = this.cross = 0; this.fuss = {}; this.last = null; }
}

/** 点一下头发、挂坠、尾巴：往哪边弹、多用力 */
export const FLICK = { ahoge: () => any([-1, 1]) * between(7, 9), pendL: () => any([-1, 1]) * 6, pendR: () => any([-1, 1]) * 6, tail: () => any([-1, 1]) * 2.2 };
