// 雨滴赛跑的算法：五滴雨怎么滑、怎么吃小水珠、怎么并成一滴。只管数，不管画，所以能一口气跑一千场看公不公平（tools/rain-odds.mjs）
// 长度都是米，原点在玻璃左上角，y 往下
const { min, max, abs, hypot, exp, floor, sign, cbrt } = Math, clamp = (v, a, b) => max(a, min(b, v));

export const N = 5, R0 = .0185, FINGER = .030;         // 几滴；一开始多大（半径）；手指擦过的地方有多宽（半径）
export const CELL = .047;                              // 小水珠一格一颗，格子多大
const SPEED = .053, GAIN = 4.2, SHED = .62, SLICK = 1.75, DRY = 1.7;   // 平时多快；吃一颗顶几颗；一路上掉多少水；擦过的地方快几倍、多掉几成水
const STEP = 1 / 60;
export const TRACK = { top: .10, end: .765, wide: 1.32, high: .84 };   // 从哪儿起，到哪儿算到底，整块玻璃多宽多高
export const LANES = { wide: { lo: .15, hi: 1.05 }, tall: { lo: .14, hi: .90 } };   // 最左最右到哪儿：横着的屏幕，竖着的手机

export class Race {
  /** lo、hi：雨滴最左最右到哪儿；top 从哪儿起，end 到哪儿算到底；wide、high 整块玻璃多大，小水珠铺满它 */
  constructor({ lo, hi, top, end, wide, high, rand = Math.random }) {
    Object.assign(this, { lo, hi, top, end, rand, t: 0, left: 0, wipe: [], done: false, winner: null, news: [] });
    this.cols = Math.ceil(wide / CELL); this.rows = Math.ceil(high / CELL);
    this.beads = [...Array(this.cols * this.rows)].map((_, i) => {
      const r = rand() < .66 ? .0040 + .0048 * rand() ** 1.6 : 0, room = CELL / 2 - r - .001;
      return { x: (i % this.cols + .5) * CELL + (rand() * 2 - 1) * room, y: (floor(i / this.cols) + .5) * CELL + (rand() * 2 - 1) * room, r };
    });
    const lane = (hi - lo) / N;
    this.pull = lane * .35;                            // 两滴离这么近就会互相吸过去
    this.drops = [...Array(N)].map((_, i) => ({ i, x: lo + lane * (i + .5) + (rand() - .5) * lane * .3, y: top + (rand() - .5) * .012, r: R0 * (.97 + .06 * rand()), v: 0, a: 0, turn: 0, wait: .2 + rand() * .7, run: 0, next: 0, pace: rand(), into: null, gone: 0, wet: false }));
    for (const b of this.beads) if (b.y < top + .035) b.r *= b.y < top - .03 ? 1 : 0;   // 起跑的地方先空着
  }

  /** 第 i 滴现在算哪一滴：被吃掉了就跟着吃它的那滴 */
  owner(i) { let d = this.drops[i]; while (d.into) d = d.into; return d; }

  /** 手指擦到了 (x, y)：路上的小水珠都没了 */
  rub(x, y) {
    const p = this.wipe.at(-1);
    this.wipe.push([x, y]);
    const [px, py] = p ?? [x, y];
    for (const b of this.beads) if (b.r && near(b.x, b.y, px, py, x, y)[0] < FINGER + b.r * .5) { b.r = 0; this.fresh = true; }
  }
  /** (x, y) 在不在擦过的地方：[离中线多远, 中线往下走时往哪边斜, 中线在左还是右] */
  slick(x, y) {
    let best = null;
    for (let i = 1; i < this.wipe.length; i++) {
      const [ax, ay] = this.wipe[i - 1], [bx, by] = this.wipe[i], n = near(x, y, ax, ay, bx, by);
      if (n[0] < (best?.[0] ?? FINGER)) { const dx = bx - ax, dy = by - ay; best = [n[0], abs(dy) > 1e-5 ? clamp(dx / dy, -2.2, 2.2) : sign(dx) * 2.2, n[1] - x, abs(dy) / (hypot(dx, dy) || 1)]; }
    }
    return best;
  }

  step(dt) {
    this.left += dt;
    while (this.left >= STEP) { this.left -= STEP; this.tick(STEP); }
  }

  tick(dt) {
    const { rand } = this;
    this.t += dt;
    for (const d of this.drops) {
      if (d.into) { // 正被吃进去：滑到那一滴里面
        const o = this.owner(d.i), k = 1 - exp(-dt * 11);
        d.gone = min(1, d.gone + dt * 3.4); d.x += (o.x - d.x) * k; d.y += (o.y - d.y) * k;
        continue;
      }
      const big = d.r / R0, w = this.slick(d.x, d.y), wet = !!w;
      if (wet && !d.wet) this.news.push(["slip", d]);
      d.wet = wet;
      // 走走停停：越大停得越短
      if (d.wait > 0) { d.wait -= dt * (wet ? 5 : 1); if (d.wait <= 0) d.run = .35 + rand() * 1.05; }
      else if ((d.run -= dt) <= 0 && !wet) { d.wait = (.10 + rand() * .62) / big ** 2; }
      const go = d.wait > 0 ? .07 : 1, want = SPEED * big ** 1.7 * go * (wet ? SLICK : 1) * (.86 + .28 * d.pace);
      if (!((d.next -= dt) > 0)) { d.next = .4 + rand() * .9; d.pace = rand(); if (rand() < .42) d.turn = (rand() * 2 - 1) * 1.05; else d.turn *= .3; }
      d.v += (want - d.v) * (1 - exp(-dt * (want > d.v ? 7 : 5)));
      // 往哪边偏：偶尔自己拐，前面有小水珠就凑过去；擦过的地方顺着那一道走
      let to = d.turn;
      if (wet) to = w[1] * w[3] + clamp(w[2] / FINGER, -1, 1) * .9 * w[3];
      else {
        let close = .075, side = 0;
        for (const b of this.around(d.x, d.y + .03)) { const dy = b.y - d.y, dx = b.x - d.x, far = hypot(dx, dy); if (b.r && dy > .004 && far < close && abs(dx) < dy * 1.5) { close = far; side = dx / max(dy, .012); } }
        if (side) to = to * .5 + clamp(side, -1.1, 1.1) * .62;
        for (const o of this.drops) if (o !== d && !o.into) { const dx = o.x - d.x, far = hypot(dx, o.y - d.y); if (far < this.pull) to += sign(dx) * (1 - far / this.pull) * 1.4; }
      }
      if (d.x < this.lo + .012) to = max(to, .3); else if (d.x > this.hi - .012) to = min(to, -.3);
      d.a += (to - d.a) * (1 - exp(-dt * (wet ? 14 : 5)));
      const s = d.v * dt, len = hypot(1, d.a * .6);
      d.x = clamp(d.x + s * d.a / len, this.lo, this.hi); d.y += s / len;
      d.r = max(R0 * .72, d.r * (1 - SHED * s * (wet ? DRY : 1)));      // 身后留下水痕，自己小一点
      for (const b of this.around(d.x, d.y)) if (b.r && hypot(b.x - d.x, b.y - d.y) < d.r + b.r * .7) {
        d.r = min(R0 * 1.9, cbrt(d.r ** 3 + b.r ** 3 * GAIN));
        d.v += SPEED * .35; d.wait = 0; d.run = max(d.run, .28);
        this.news.push(["eat", d, b.r]); b.r = 0; this.fresh = true;
      }
    }
    // 两滴碰上了，大的吃掉小的
    for (const a of this.drops) for (const b of this.drops) if (a.i < b.i && !a.into && !b.into && hypot(a.x - b.x, a.y - b.y) < (a.r + b.r) * .92) {
      const [o, d] = a.r >= b.r ? [a, b] : [b, a];
      d.into = o; d.was = d.r; o.r = min(R0 * 2.1, cbrt(o.r ** 3 + d.r ** 3 * .6)); o.wait = .7;      // 并完要晃一会儿才接着走，不然并成一滴就赢定了
      this.news.push(["join", o, d]);
    }
    const first = this.drops.filter(d => !d.into && d.y + d.r >= this.end).sort((a, b) => b.y + b.r - a.y - a.r)[0];
    if (first && !this.done) { this.done = true; this.winner = first; }
  }

  /** 这附近九格里的小水珠 */
  around(x, y) {
    const c = floor(x / CELL), r = floor(y / CELL), out = [];
    for (let j = max(0, r - 1); j <= min(this.rows - 1, r + 1); j++) for (let i = max(0, c - 1); i <= min(this.cols - 1, c + 1); i++) out.push(this.beads[j * this.cols + i]);
    return out;
  }
}

/** 点到线段：[多远, 最近那一点的 x] */
function near(x, y, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, k = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1), qx = ax + dx * k, qy = ay + dy * k;
  return [hypot(x - qx, y - qy), qx];
}
