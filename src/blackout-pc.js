// 停电解谜里桌上那台电脑：自检、登录、桌面和里面的四个程序，还有旋钮换过去的几个台。画在显示器的画布上（screen.js 的 guest），能点、能用真键盘
import { rings, shade } from "./blackout-art.js";
import { FONT } from "./gl.js";
import { H, W } from "./screen.js";
import { tokyo } from "./tokyo.js";

const PASS = "0792", WORD = "STAR";
export const CODE = "996";                       // 0x3E4
const PALE = "#fbf4ff", SOFT = "#b3a8d8", LILAC = "#b9a8ff", INK = "#120b2e", RED = "#ff3b4e", ROSE = "#ff9fd0", GREEN = "#6ef0c0", GOLD = "#ffd27a", DIM = "#5a4d8c";
const LEAN = 16;                                 // 斜格子每边斜多少
const BOOT = 3.4;                                // 通电以后先黑几秒，像镜子一样映出身后
const POST = ["HARUKILI BIOS", "内存　4 / 4　正常", "硬盘　正常", "网络　没有连接", "正在启动"];
const MEMO = ["0x 开头的是十六进制，逢十六进一。", "9 后面是 A，一直数到 F。", "A=10　B=11　C=12　D=13　E=14　F=15"];
const APPS = [["lock", "封锁"], ["calc", "计算器"], ["net", "网络"], ["bin", "回收站"]];
const PAWS = [[-15, -14, 4.6, 6], [-6, -22, 4.8, 6.4], [6, -22, 4.8, 6.4], [15, -14, 4.6, 6]];

export class Desk {
  /** ask：桌面上要知道的和要做的事，由 blackout.js 给。on 走到哪一步了，before() 停电前拍的，now() 拍一张身后的样子，glass() 黑屏里映出来的，said(什么) 屏幕上出了什么事 */
  constructor(ask) {
    this.ask = ask;
    this.hits = [];
    this.over = null;
    this.page = "off";
    this.typed = "";
    this.shake = 0;
    this.channel = 0;                            // 旋钮拧到哪个台：0 是桌面，4 是雪花
    this.laid = 0;                               // 纸盖在雪花上没有：0 没有，1 放反了，2 放正了
    this.word = "";
    this.win = null;                             // 开着的是哪个程序
    this.file = null;
    this.base = 16;
    this.sum = "";
  }

  boot() { this.page = "post"; this.since = performance.now(); }
  turn(n) { this.channel = n; this.laid = 0; }
  /** 把通知背面那片小方块盖上来；已经盖着就转半圈 */
  lay() { this.laid = this.laid === 1 ? 2 : 1; this.laidAt = performance.now(); }

  // ---- 点和按键
  spot(uv) {
    const x = uv.x * W, y = (1 - uv.y) * H;
    return this.hits.findLast(h => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) ?? null;
  }
  at(uv) { return !!this.spot(uv); }
  hover(uv) { this.over = uv ? this.spot(uv)?.id ?? null : null; return this.over !== null; }
  tap(uv) { const h = this.spot(uv); if (h) { this.ask.said("click"); h.fn(); } return !!h; }

  /** 真键盘。用掉了返回 true */
  key(e) {
    const k = e.key;
    if (this.channel) return false;
    if (this.page === "login") {
      if (/^\d$/.test(k)) this.digit(k); else if (k === "Backspace") this.typed = this.typed.slice(0, -1); else return false;
      this.ask.said("key");
      return true;
    }
    if (this.page !== "desk") return false;
    if (this.win === "calc") {
      if (/^[0-9a-f]$/i.test(k)) this.enter(k.toUpperCase()); else if (k === "Backspace") this.sum = this.sum.slice(0, -1); else if (k === "Delete") this.sum = ""; else if (k === "Escape") this.shut(); else return false;
      this.ask.said("key");
      return true;
    }
    if (this.win === "lock" && this.ask.on.auth && !this.ask.on.word && (/^[a-z]$/i.test(k) || k === "Backspace")) { this.letter(k === "Backspace" ? "删" : k.toUpperCase()); this.ask.said("key"); return true; }
    if (k === "Escape" && this.win) { this.shut(); return true; }
    return false;
  }

  digit(d) {
    if (this.locked) return;
    this.typed += d;
    if (this.typed.length < PASS.length) return;
    this.locked = true;
    setTimeout(() => {
      this.locked = false;
      if (this.typed === PASS) { this.page = "desk"; this.ask.said("login"); }
      else { this.shake = 1; this.ask.said("wrong"); }
      this.typed = "";
    }, 260);
  }

  letter(k) {
    if (this.locked) return;
    this.word = k === "删" ? this.word.slice(0, -1) : this.word + k;
    if (this.word.length < WORD.length) return;
    this.locked = true;
    setTimeout(() => { this.locked = false; if (this.word === WORD) this.ask.said("word"); else { this.word = ""; this.shake = 1; this.ask.said("wrong"); } }, 300);
  }

  open(app) { this.win = app; this.file = null; this.ask.said("open", app); }
  shut() { if (this.file) this.file = null; else this.win = null; }
  enter(d) { if (parseInt(d, 16) < this.base && this.sum.length < { 16: 4, 10: 5, 2: 10 }[this.base]) this.sum = (this.sum === "0" ? "" : this.sum) + d; }
  swap(base) { const v = this.value; this.base = base; this.sum = v ? v.toString(base).toUpperCase() : ""; }
  get value() { return parseInt(this.sum, this.base) || 0; }

  // ---- 画
  hot(id, x, y, w, h, fn) { this.hits.push({ id, x, y, w, h, fn }); return this.over === id; }
  slab(c, x, y, w, h, s = LEAN) { c.beginPath(); c.moveTo(x + s, y); c.lineTo(x + w, y); c.lineTo(x + w - s, y + h); c.lineTo(x, y + h); c.closePath(); }
  text(c, s, x, y, size, color = PALE, align = "left") { c.font = `${size}px ${FONT}`; c.textAlign = align; c.fillStyle = color; c.fillText(s, x, y); }
  button(c, id, label, x, y, w, h, fn, { size = 40, on = false, off = false, color = "#2b2160" } = {}) {
    const over = !off && this.hot(id, x, y, w, h, fn);
    this.slab(c, x, y, w, h, Math.min(LEAN, h * .2));
    c.fillStyle = off ? "rgb(43 33 96 / .35)" : on ? LILAC : over ? "#4b3aa0" : color;
    c.fill();
    this.text(c, label, x + w / 2, y + h / 2 + 2, size, off ? DIM : on ? INK : PALE, "center");
  }
  padlock(c, x, y, k, color, open = false) {
    c.save(); c.translate(x, y); c.scale(k, k);
    c.strokeStyle = c.fillStyle = color; c.lineWidth = 13;
    c.beginPath(); c.arc(open ? 40 : 0, -40, 38, Math.PI, Math.PI * 2); c.moveTo(open ? 2 : -38, -40); c.lineTo(open ? 2 : -38, -12); if (!open) { c.moveTo(38, -40); c.lineTo(38, -12); } c.stroke();
    c.beginPath(); c.roundRect(-60, -18, 120, 88, 16); c.fill();
    c.fillStyle = "#0b0716"; this.paw(c, 0, 32, 1);
    c.restore();
  }
  paw(c, x, y, k) { c.save(); c.translate(x, y); c.scale(k, k); c.beginPath(); c.ellipse(0, 0, 13, 10, 0, 0, 7); c.fill(); for (const [a, b, p, q] of PAWS) { c.beginPath(); c.ellipse(a, b, p, q, 0, 0, 7); c.fill(); } c.restore(); }

  draw(c, t, dt) {
    this.shake = Math.max(0, this.shake - dt * 2.4);
    this.hits = [];
    c.textBaseline = "middle";
    c.fillStyle = "#05030c"; c.fillRect(0, 0, W, H);
    if (this.page !== "off") this.channel ? this.other(c, t) : this[this.page](c, t);
    c.textBaseline = "alphabetic"; c.textAlign = "left";
    return true;
  }

  post(c) {
    const s = (performance.now() - this.since) / 1000; // 按真实时间走：画面卡、没看着屏幕，都照样开机
    if (s < BOOT) { // 刚通电的黑屏像镜子，映出身后
      if (this.mirror) { c.globalAlpha = Math.min(1, s * 2) * (s > BOOT - .2 ? 0 : 1); c.drawImage(this.mirror, 0, 0, W, H); shade(c, W, H); c.globalAlpha = 1; }
      return;
    }
    const q = s - BOOT;
    POST.slice(0, Math.floor(q / .42) + 1).forEach((line, i) => this.text(c, line, 70, 92 + i * 78, i ? 46 : 58, i === 3 ? RED : i ? SOFT : PALE));
    if (Math.floor(q * 3) % 2) { c.fillStyle = PALE; c.fillRect(70, 92 + Math.min(POST.length, Math.floor(q / .42) + 1) * 78 - 22, 24, 40); }
    if (q > POST.length * .42 + .9) this.page = "login";
  }

  back(c, locked = true) {
    const g = c.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, "#1a1240"); g.addColorStop(1, locked ? "#2c0a1c" : "#33205e");
    c.fillStyle = g; c.fillRect(0, 0, W, H);
  }

  login(c) {
    this.back(c);
    const dx = Math.sin(this.shake * 26) * this.shake * 22;
    c.fillStyle = "#2b2160"; c.beginPath(); c.arc(330, 156, 88, 0, 7); c.fill();
    c.fillStyle = LILAC; this.paw(c, 330, 172, 3);
    this.text(c, "Harukili", 330, 286, 56, PALE, "center");
    for (let i = 0; i < 4; i++) {
      const x = 142 + i * 96 + dx;
      this.slab(c, x, 336, 84, 96, 14);
      c.fillStyle = this.shake > .05 ? "#5a1230" : "#0f0a26"; c.fill();
      if (this.typed[i]) this.text(c, this.typed[i], x + 42, 386, 68, PALE, "center");
      else { c.fillStyle = DIM; c.fillRect(x + 24, 414, 36, 5); }
    }
    [..."123456789"].forEach((d, i) => this.button(c, "n" + d, d, 740 + i % 3 * 142, 46 + Math.floor(i / 3) * 114, 132, 104, () => this.digit(d), { size: 60 }));
    this.button(c, "n0", "0", 740 + 142, 46 + 342, 132, 104, () => this.digit("0"), { size: 60 });
    this.button(c, "nx", "删", 740 + 284, 46 + 342, 132, 104, () => { this.typed = this.typed.slice(0, -1); }, { size: 46 });
  }

  /** 别的台：没信号，或者满屏雪花；雪花解开以后屏幕全黑，能当镜子 */
  other(c, t) {
    const n = this.channel;
    if (n === 4 && this.ask.on.snow) { this.ask.glass(c, W, H, t); return; }
    if (n === 4) {
      c.fillStyle = "#cfc5f0"; c.fillRect(0, 0, W, H);
      c.drawImage(this.snow[0], 0, 0, W, H);
      if (this.laid) {
        const k = Math.min(1, (performance.now() - this.laidAt) / 420), e = 1 - (1 - k) ** 3;
        c.save(); c.globalCompositeOperation = "multiply";
        c.translate(W / 2, H / 2 + (this.laid === 1 ? (1 - e) * H : 0)); c.rotate(this.laid === 1 ? Math.PI : Math.PI * (1 + e));
        c.fillStyle = "#e9e2f2"; c.fillRect(-W / 2, -H / 2, W, H);
        c.drawImage(this.snow[1], -W / 2, -H / 2, W, H);
        c.restore();
        if (this.laid === 2 && k === 1 && !this.told) { this.told = true; this.ask.said("snow"); }
        if (this.laid !== 2) this.told = false;
      }
    } else {
      ["#d8cff5", "#b9a8ff", "#8f7fd6", "#6a5bb0", "#483c86", "#2b2160", "#171033"].forEach((s, i) => { c.fillStyle = s; c.fillRect(i * W / 7, 0, W / 7 + 1, H); });
      c.fillStyle = "rgb(8 5 20 / .82)"; c.fillRect(W / 2 - 190, H / 2 - 56, 380, 112);
      this.text(c, "无信号", W / 2, H / 2 + 3, 64, PALE, "center");
    }
    c.fillStyle = "rgb(8 5 20 / .82)"; c.fillRect(W - 128, 20, 108, 62);
    this.text(c, "0" + n, W - 74, 53, 46, PALE, "center");
  }

  desk(c) {
    const net = this.ask.on.auth;
    this.back(c);
    if (!this.win) this.padlock(c, 800, 262, 3, "rgb(255 59 78 / .22)");
    APPS.forEach(([id, name], i) => {
      const y = 24 + i * 118, on = this.win === id, over = this.hot("app" + id, 24, y, 190, 108, () => this.open(id));
      this.slab(c, 24, y, 190, 108);
      c.fillStyle = on ? LILAC : over ? "#4b3aa0" : "rgb(43 33 96 / .7)"; c.fill();
      this.glyph(c, id, 78, y + 54, on ? INK : id === "lock" ? RED : LILAC);
      this.text(c, name, 118, y + 56, id === "calc" || id === "bin" ? 30 : 38, on ? INK : PALE);
    });
    const now = tokyo();
    this.text(c, net ? `${now.hour}:${now.minute}` : "--:--", 120, 516, 34, net ? PALE : DIM, "center");
    if (this.win) this.window(c, this.ask.on.cable);
  }

  glyph(c, id, x, y, color) {
    c.strokeStyle = c.fillStyle = color; c.lineWidth = 5; c.lineJoin = "round";
    c.beginPath();
    if (id === "lock") { this.padlock(c, x, y + 4, .34, color); return; }
    if (id === "calc") { c.rect(x - 20, y - 26, 40, 52); c.moveTo(x - 12, y - 12); c.lineTo(x + 12, y - 12); for (const [a, b] of [[-9, 4], [9, 4], [-9, 16], [9, 16]]) { c.moveTo(x + a - 2, y + b); c.lineTo(x + a + 2, y + b); } }
    if (id === "net") { c.rect(x - 24, y - 24, 22, 18); c.rect(x + 2, y + 6, 22, 18); c.moveTo(x - 13, y - 6); c.lineTo(x - 13, y + 15); c.lineTo(x + 2, y + 15); }
    if (id === "bin") { c.moveTo(x - 22, y - 16); c.lineTo(x + 22, y - 16); c.moveTo(x - 8, y - 16); c.lineTo(x - 8, y - 25); c.lineTo(x + 8, y - 25); c.lineTo(x + 8, y - 16); c.moveTo(x - 17, y - 16); c.lineTo(x - 13, y + 25); c.lineTo(x + 13, y + 25); c.lineTo(x + 17, y - 16); }
    c.stroke();
  }

  window(c, net) {
    const x = 240, y = 24, w = W - 264, h = H - 48;
    c.fillStyle = "rgb(12 8 30 / .94)"; c.fillRect(x, y, w, h);
    c.fillStyle = "#2b2160"; c.fillRect(x, y, w, 62);
    const name = this.file ?? APPS.find(a => a[0] === this.win)[1];
    this.text(c, name, x + 26, y + 33, 38);
    const over = this.hot("x", x + w - 84, y, 84, 62, () => this.shut());
    c.fillStyle = over ? RED : "transparent"; c.fillRect(x + w - 84, y, 84, 62);
    c.strokeStyle = PALE; c.lineWidth = 5; c.beginPath(); c.moveTo(x + w - 54, y + 19); c.lineTo(x + w - 30, y + 43); c.moveTo(x + w - 30, y + 19); c.lineTo(x + w - 54, y + 43); c.stroke();
    this["w_" + this.win](c, x, y + 62, w, h - 62, net);
  }

  w_lock(c, x, y, w, h) {
    const { on } = this.ask;
    if (!on.auth || on.word) {
      const [state, color, more] = !on.cable ? ["离线", RED, "网线没插"] : !on.auth ? ["在线", GOLD, "它在等你回答"] : on.code ? ["密码正确", GREEN, ""] : ["在线", GREEN, "解锁码　在门上"];
      this.padlock(c, x + 170, y + 190, 1.75, on.code ? ROSE : RED);
      this.text(c, "门锁", x + 380, y + 110, 46, SOFT);
      this.text(c, state, x + 540, y + 110, 58, color);
      if (more) this.text(c, more, x + 380, y + 220, 58);
      if (on.code) { c.fillStyle = ROSE; c.globalAlpha = .4 + .6 * Math.abs(Math.sin(performance.now() / 420)); this.paw(c, x + 470, y + 250, 3.4); c.globalAlpha = 1; }
      return;
    }
    this.text(c, "门锁", x + 30, y + 46, 40, SOFT); this.text(c, "在线", x + 130, y + 46, 44, GREEN);
    this.text(c, "解锁码", x + 330, y + 46, 40, SOFT); this.text(c, "在门上", x + 466, y + 46, 44, PALE);
    const dx = Math.sin(this.shake * 26) * this.shake * 14;
    [...WORD].forEach((k, i) => { // 五个圈是一个数，一个数是一个字母
      const X = x + 24 + i * 245, S = X + 164 + dx;
      c.fillStyle = "#05030c"; c.fillRect(X, y + 84, 234, 82);
      rings(c, k.charCodeAt(0) - 64, X + 24, y + 125, 11.5, 30, 4, ROSE, DIM);
      this.slab(c, S, y + 90, 64, 70, 10); c.fillStyle = this.shake > .05 ? "#5a1230" : "#2b2160"; c.fill();
      if (this.word[i]) this.text(c, this.word[i], S + 32, y + 127, 50, PALE, "center"); else { c.fillStyle = DIM; c.fillRect(S + 17, y + 146, 30, 5); }
    });
    [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ删"].forEach((k, i) => this.button(c, "w" + k, k, x + 22 + i % 9 * 109, y + 186 + Math.floor(i / 9) * 80, 103, 72, () => this.letter(k), { size: k === "删" ? 34 : 44 }));
  }

  w_net(c, x, y, w, h, net) {
    const nodes = [["电脑", 150], ["机柜", 500], ["门锁", 850]], Y = y + 190;
    c.lineWidth = 9;
    for (const [a, b, ok] of [[150, 500, true], [500, 850, net]]) {
      c.strokeStyle = ok ? GREEN : RED; c.setLineDash(ok ? [] : [22, 18]); c.beginPath(); c.moveTo(x + a + 70, Y); c.lineTo(x + b - 70, Y); c.stroke();
    }
    c.setLineDash([]);
    if (!net) { const m = x + 675; c.strokeStyle = RED; c.lineWidth = 12; c.beginPath(); c.moveTo(m - 24, Y - 24); c.lineTo(m + 24, Y + 24); c.moveTo(m + 24, Y - 24); c.lineTo(m - 24, Y + 24); c.stroke(); }
    for (const [s, a] of nodes) {
      c.fillStyle = "#0c081e"; c.strokeStyle = s === "门锁" && !net ? RED : LILAC; c.lineWidth = 6;
      c.beginPath(); c.roundRect(x + a - 66, Y - 58, 132, 116, 14); c.fill(); c.stroke();
      this.text(c, s, x + a, Y + 2, 46, PALE, "center");
    }
    this.text(c, net ? "都连上了" : "机柜上有个网口空着", x + w / 2, y + 350, 50, net ? GREEN : ROSE, "center");
  }

  w_bin(c, x, y, w, h) {
    if (this.file === "备忘.txt") { MEMO.forEach((s, i) => this.text(c, s, x + 50, y + 90 + i * 92, 48, i === 2 ? LILAC : PALE)); this.text(c, "计算器会自己换算。", x + 50, y + 90 + 3 * 92, 48, ROSE); return; }
    if (this.file) { const p = this.photo, k = Math.min((w - 40) / p.width, (h - 24) / p.height); c.drawImage(p, x + (w - p.width * k) / 2, y + 12, p.width * k, p.height * k); return; }
    [["备忘.txt", 0], ["停电前.jpg", 1], ["刚刚.jpg", 2]].forEach(([s, i]) => {
      const X = x + 60 + i * 300, over = this.hot(s, X, y + 60, 270, 250, () => { if (i) this.photo = i === 1 ? this.ask.before() : this.ask.now(); this.file = s; this.ask.said("file", s); });
      c.fillStyle = over ? "#4b3aa0" : "rgb(43 33 96 / .6)"; c.fillRect(X, y + 60, 270, 250);
      c.strokeStyle = LILAC; c.lineWidth = 6; c.beginPath();
      if (i) { c.rect(X + 72, y + 92, 106, 90); c.moveTo(X + 82, y + 170); c.lineTo(X + 112, y + 132); c.lineTo(X + 134, y + 156); c.lineTo(X + 148, y + 142); c.lineTo(X + 170, y + 170); }
      else { c.rect(X + 84, y + 84, 82, 106); for (const k of [0, 1, 2]) { c.moveTo(X + 100, y + 112 + k * 24); c.lineTo(X + 150, y + 112 + k * 24); } }
      c.stroke();
      this.text(c, s, X + 135, y + 256, 42, PALE, "center");
    });
  }

  w_calc(c, x, y, w, h) {
    const v = this.value;
    [["HEX", 16, "十六进制"], ["DEC", 10, "十进制"], ["BIN", 2, "二进制"]].forEach(([s, b, name], i) => {
      const Y = y + 24 + i * 132, on = this.base === b, over = this.hot(s, x + 22, Y, 508, 118, () => this.swap(b));
      c.fillStyle = on ? "#4b3aa0" : over ? "#35297a" : "rgb(43 33 96 / .5)"; c.fillRect(x + 22, Y, 508, 118);
      if (on) { c.fillStyle = LILAC; c.fillRect(x + 22, Y, 8, 118); }
      this.text(c, s, x + 50, Y + 40, 40, on ? PALE : SOFT);
      this.text(c, name, x + 50, Y + 86, 27, SOFT);
      const n = (on ? this.sum || "0" : v.toString(b).toUpperCase());
      this.text(c, n, x + 506, Y + 62, b === 2 ? Math.min(46, 620 / n.length) : 70, PALE, "right");
    });
    const keys = ["A", "7", "8", "9", "B", "4", "5", "6", "C", "1", "2", "3", "D", "E", "F", "0"];
    keys.forEach((k, i) => this.button(c, "k" + k, k, x + 556 + i % 4 * 114, y + 24 + Math.floor(i / 4) * 80, 106, 72, () => this.enter(k), { size: 44, off: parseInt(k, 16) >= this.base }));
    this.button(c, "kx", "删", x + 556, y + 24 + 320, 220, 72, () => { this.sum = this.sum.slice(0, -1); }, { size: 38 });
    this.button(c, "kc", "清空", x + 556 + 228, y + 24 + 320, 220, 72, () => { this.sum = ""; }, { size: 38 });
  }
}
