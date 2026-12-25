// 视角：按住拖动可以转一整圈，松手带惯性；不拖的时候跟着鼠标微微偏头
const TAU = Math.PI * 2, UP = .87;                 // 上下最多约 50 度
const FOLLOW_X = .165, FOLLOW_Y = .075;            // 鼠标移到边上时偏多少（弧度）
const DRAG_DECAY = 3.6, SNAP = .24;
const PEEK = .57, OUT = 1.5, STAY = .3, BACK = 1.7; // 进门时往右带多少（刚好露出图库，又不算转身），去、停、回各几秒
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const wrap = a => a - TAU * Math.round(a / TAU);

/** 临界阻尼：起步和停下都平滑，不会过冲 */
function damp(o, key, to, speed, time, dt, max) {
  const w = 2 / time, x = w * dt, e = 1 / (1 + x + .48 * x * x + .235 * x * x * x);
  const d = clamp(o[key] - to, -max * time, max * time), base = o[key] - d, t = (o[speed] + w * d) * dt;
  o[speed] = (o[speed] - w * t) * e;
  o[key] = base + (d + t) * e;
}

export class Look {
  constructor(calm) {
    this.calm = calm;
    this.yaw = this.pitch = 0;       // 拖出来的朝向；yaw 向右为正，pitch 抬头为正
    this.fx = this.fy = 0;           // 鼠标带来的偏转
    this.mx = this.my = 0;           // 鼠标在窗口里的位置，-1 到 1
    this.vy = this.vp = 0;           // 转动速度
    this.kx = this.ky = 0;           // 键盘按着的方向
    this.ex = 0;                     // 鼠标停在画面边上，往哪边转、多快（停电解谜里才有）
    this.weight = 1;
    this.aim = null;
    this.held = false;
    this.peek = 0; this.tour = null; // 进门时带的那一眼
  }

  /** 实际朝向，yaw 收在正负半圈之内 */
  get heading() { return wrap(this.yaw + this.fx + this.peek); }
  get tilt() { return this.pitch + this.fy; }

  mouse(x, y) { this.mx = x; this.my = y; }

  /** 第一次来的人不知道能转身：往右带一眼再回来。中途有人动手就提前回来，要是拖着转就从那儿接着 */
  glance() { if (!this.calm) this.tour = 0; }
  stop() { if (this.tour !== null) this.face(0); }

  hold() {
    this.stop();
    this.held = true;
    this.aim = null;
    this.vy = this.vp = 0;
    this.trail = [];
  }

  /** dx、dy 是像素，k 是画面中央每像素对应的弧度：拖哪儿画面就跟到哪儿 */
  drag(dx, dy, k, now) {
    const y = -dx * k, p = dy * k;
    this.yaw += y;
    this.pitch = clamp(this.pitch + p, -UP, UP);
    this.trail.push([now, y, p]);
    while (now - this.trail[0][0] > 90) this.trail.shift();
  }

  release(now) {
    this.held = false;
    const t = this.trail.filter(s => now - s[0] < 90), span = t.length > 1 ? Math.max(24, now - t[0][0]) / 1000 : 0;
    if (span && !this.calm) {
      this.vy = clamp(t.reduce((a, s) => a + s[1], 0) / span, -7, 7);
      this.vp = clamp(t.reduce((a, s) => a + s[2], 0) / span, -3, 3);
    }
    // 拖的时候鼠标跟随是冻结的；松手时把偏转换算进朝向里，画面不会跳
    const [x, y] = this.lean();
    this.yaw += this.fx - x; this.fx = x;
    this.pitch = clamp(this.pitch + this.fy - y, -UP, UP); this.fy = y;
    this.settle();
  }

  /** 停下来的地方离正前方很近，就干脆转正 */
  settle() {
    if (!this.aim && Math.abs(wrap(this.yaw + this.vy / DRAG_DECAY)) < SNAP && Math.abs(this.pitch + this.vp / DRAG_DECAY) < SNAP) this.face(0);
  }

  push(y) { this.aim = null; this.vy = 0; this.yaw += y; }

  /** 转向某个方向，走近的那一边 */
  face(yaw, pitch = 0) {
    this.yaw += this.peek; this.peek = 0; this.tour = null;
    this.aim = { yaw: this.yaw + wrap(yaw - this.yaw), pitch };
    if (this.calm) { this.yaw = this.aim.yaw; this.pitch = pitch; this.aim = null; this.vy = this.vp = 0; }
  }
  /** 打开图库、抽书时把视角接过来：手上正拖着、按着键的都放开，不然会卡在半路 */
  take(yaw, pitch) { this.held = false; this.kx = this.ky = 0; this.face(yaw, pitch); }

  lean() { return this.calm || !this.weight ? [0, 0] : [this.mx * FOLLOW_X * this.weight, this.my * FOLLOW_Y * this.weight]; }

  update(dt) {
    if (this.tour !== null) {
      const t = this.tour += dt, ease = k => k * k * k * (k * (k * 6 - 15) + 10);
      this.peek = PEEK * (t < OUT + STAY ? ease(Math.min(1, t / OUT)) : 1 - ease(Math.min(1, (t - OUT - STAY) / BACK)));
      if (t > OUT + STAY + BACK) { this.peek = 0; this.tour = null; }
    }
    if (this.held) return;
    const [x, y] = this.lean(), k = 1 - Math.exp(-dt * 4.2);
    this.fx += (x - this.fx) * k;
    this.fy += (y - this.fy) * k;
    if (this.kx || this.ky || this.ex) {
      this.aim = null;
      this.vy += ((this.kx || this.ex) * 1.7 - this.vy) * (1 - Math.exp(-dt * 7));
      this.vp += (this.ky * .9 - this.vp) * (1 - Math.exp(-dt * 7));
    }
    if (this.aim) {
      damp(this, "yaw", this.aim.yaw, "vy", .34, dt, 5);
      damp(this, "pitch", this.aim.pitch, "vp", .34, dt, 3);
      if (Math.max(Math.abs(this.yaw - this.aim.yaw), Math.abs(this.pitch - this.aim.pitch)) < 4e-4 && Math.max(Math.abs(this.vy), Math.abs(this.vp)) < .002) { this.yaw = wrap(this.aim.yaw); this.pitch = this.aim.pitch; this.aim = null; this.vy = this.vp = 0; }
      return;
    }
    const e = this.kx || this.ky || this.ex ? 1 : Math.exp(-dt * DRAG_DECAY);
    this.yaw += this.vy * dt;
    this.pitch = clamp(this.pitch + this.vp * dt, -UP, UP);
    this.vy *= e; this.vp *= e;
    if (Math.abs(this.yaw) > Math.PI) this.yaw = wrap(this.yaw);
  }
}
