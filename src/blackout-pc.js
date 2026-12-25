// 停电解谜里桌上那台电脑：自检、登录、桌面和里面的四个程序，还有旋钮换过去的几个台：01 到 03 是她装的镜头，04 是楼里的频道。
// 画在显示器的画布上（screen.js 的 guest），能点、能用真键盘
import { dayTag } from "./blackout-art.js";
import { LINES } from "./blackout-lines.js";
import { FONT } from "./gl.js";
import { H, W } from "./screen.js";
import { tokyo } from "./tokyo.js";

const PASS = "0312";                             // 四本书的书名各取一位，也就是第一次见面那天
export const WORD = "MASTER", CODE = "637";      // 监控的密码；门锁的密码，0x27D
const PALE = "#fbf4ff", SOFT = "#b3a8d8", LILAC = "#b9a8ff", INK = "#120b2e", RED = "#ff3b4e", ROSE = "#ff9fd0", GREEN = "#6ef0c0", GOLD = "#ffd27a", DIM = "#5a4d8c";
const LEAN = 16;                                 // 斜格子每边斜多少
const BOOT = 3.4;                                // 通电以后先黑几秒，像镜子一样映出身后
const POST = ["HARUKILI BIOS", "内存　4 / 4　正常", "镜头　3 只　正常", "网络　没有连接", "正在启动"];
const MEMO = ["0x 开头的是十六进制，逢十六进一。", "9 后面是 A，一直数到 F。", "A=10　B=11　C=12　D=13　E=14　F=15"];
const APPS = [["lock", "封锁"], ["calc", "计算器"], ["net", "网络"], ["bin", "回收站"]];
const PAWS = [[-15, -14, 4.6, 6], [-6, -22, 4.8, 6.4], [6, -22, 4.8, 6.4], [15, -14, 4.6, 6]];

export class Desk {
  /** ask：桌面上要知道的和要做的事，由 blackout.js 给。on 走到哪一步了，before() 停电前拍的，feed(n) 第几只镜头的画面，day 今天是第几天，glass() 黑屏里映出来的，said(什么) 屏幕上出了什么事 */
  constructor(ask) {
    this.ask = ask;
    this.hits = [];
    this.over = null;
    this.page = "off";
    this.typed = "";
    this.early = [];                             // 正在核对密码的时候按的，先记着，核对完接着填
    this.shake = 0;
    this.channel = 0;                            // 旋钮拧到哪个台：0 是桌面，1 到 3 是她的镜头，4 是雪花
    this.laid = 0;                               // 纸盖在雪花上没有：0 没有，1 放反了，2 放正了
    this.sheet = 0;                              // 盖的是哪张：1 整封信，2 只有右半截
    this.near = 0; this.wantNear = 0; this.eye = [.5, .5];   // 监控画面点一下放大：放大到几成，对着哪儿
    this.word = "";
    this.win = null;                             // 开着的是哪个程序
    this.file = null;
    this.base = 16;
    this.sum = "";
  }

  boot() { this.page = "post"; this.since = performance.now(); }
  turn(n) { this.channel = n; this.laid = 0; this.word = ""; this.early = []; this.near = this.wantNear = 0; this.tuned = performance.now(); this.told = false; }
  /** 把信背面那片小方块盖上来；已经盖着就转半圈 */
  lay(sheet = this.sheet) { this.sheet = sheet; this.laid = this.laid === 1 ? 2 : 1; this.laidAt = performance.now(); this.told = false; }

  /** 竖着拿的手机：显示器只有窄窄一条，按键排大一点，镜头也凑近一点 */
  get tall() { return innerWidth < innerHeight; }
  /** 这会儿在用画面的哪一段，[从, 到]。镜头凑近的就是这一段（blackout-base.js 的 sit）；整块都要看的时候没有 */
  get part() {
    if (this.channel) return this.locked3 ? [304, 1222] : null;
    if (this.page === "login") return [126, 1172];
    return this.page === "desk" && this.win ? [236, 244 + this.wide] : null;
  }
  /** 开着的窗口多宽 */
  get wide() { return this.tall && this.win === "calc" ? 806 : W - 264; }

  // ---- 点和按键
  spot(uv) {
    const x = uv.x * W, y = (1 - uv.y) * H;
    return this.hits.findLast(h => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) ?? null;
  }
  at(uv) { return !!this.spot(uv); }
  hover(uv) { this.over = uv ? this.spot(uv)?.id ?? null : null; return this.over !== null; }
  tap(uv) { this.point = [uv.x * W, (1 - uv.y) * H]; const h = this.spot(uv); if (h) { this.ask.said("click"); h.fn(); } return !!h; }

  /** 真键盘。用掉了返回 true */
  key(e) {
    const k = e.key;
    if (this.locked3 && (/^[a-z]$/i.test(k) || k === "Backspace")) { this.letter(k === "Backspace" ? "删" : k.toUpperCase()); this.ask.said("key"); return true; }
    if (this.channel) return false;
    if (this.page === "login") {
      if (/^\d$/.test(k)) this.digit(k); else if (k === "Backspace") this.digit("删"); else return false;
      this.ask.said("key");
      return true;
    }
    if (this.page !== "desk") return false;
    if (this.win === "calc") {
      if (/^[0-9a-f]$/i.test(k)) this.enter(k.toUpperCase()); else if (k === "Backspace") this.sum = this.sum.slice(0, -1); else if (k === "Delete") this.sum = ""; else if (k === "Escape") this.shut(); else return false;
      this.ask.said("key");
      return true;
    }
    if (k === "Escape" && this.win) { this.shut(); return true; }
    return false;
  }

  digit(d) {
    if (this.locked) { this.early.push(d); return; }
    this.typed = d === "删" ? this.typed.slice(0, -1) : this.typed + d;
    if (this.typed.length < PASS.length) return;
    this.locked = true;
    setTimeout(() => {
      const ok = this.typed === PASS;
      this.locked = false; this.typed = "";
      if (ok) { this.early = []; this.page = "desk"; this.ask.said("login"); return; }
      this.shake = 1; this.ask.said("wrong");
      for (const q of this.early.splice(0)) this.digit(q);
    }, 260);
  }

  /** 正停在上了锁的监控频道 */
  get locked3() { const { on } = this.ask, n = this.channel; return on.auth && !on.watch && n > 0 && n < 4; }
  letter(k) {
    if (this.locked) { this.early.push(k); return; }
    this.word = k === "删" ? this.word.slice(0, -1) : this.word + k;
    if (this.word.length < WORD.length) return;
    this.locked = true;
    setTimeout(() => {
      if (this.word === WORD) { this.known = true; this.shake = 0; setTimeout(() => { this.locked = false; this.early = []; this.ask.said("watch"); }, 1700); return; }
      this.locked = false; this.word = ""; this.shake = 1; this.ask.said("wrong");
      for (const q of this.early.splice(0)) this.letter(q);
    }, 300);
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
    this.near += (this.wantNear - this.near) * (1 - Math.exp(-dt * 9));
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
      if (this.mirror && s < BOOT - .2) {
        c.globalAlpha = Math.min(1, s * 2); c.drawImage(this.mirror, 0, 0, W, H);
        if (this.glint) { const k = Math.min(1, Math.max(0, (s - 1.1) / 1.3)); c.globalAlpha = k * k * (3 - 2 * k); c.drawImage(this.glint, 640, 66, 372, 708); }      // 过一会儿，背后那个人影才睁开眼
        c.globalAlpha = 1;
      }
      return;
    }
    const q = s - BOOT;
    POST.slice(0, Math.floor(q / .42) + 1).forEach((line, i) => this.text(c, line, 70, 92 + i * 78, i ? 46 : 58, i === 3 ? RED : i ? SOFT : PALE));
    const at = POST.length * .42 + .45, said = LINES.boot.slice(0, Math.max(0, Math.floor((q - at) / .075)));      // 最后一行不是电脑写的
    if (said) this.text(c, said, 70, 92 + POST.length * 78, 46, ROSE);
    if (said || Math.floor(q * 3) % 2) { c.fillStyle = said ? ROSE : PALE; c.fillRect(said ? 80 + c.measureText(said).width : 70, 92 + Math.min(POST.length, Math.floor(q / .42) + 1) * 78 - 22, 24, 40); }
    if (q > at + LINES.boot.length * .075 + 1.3) this.page = "login";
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
    this.text(c, LINES.first, 330, 480, 36, ROSE, "center");
    for (let i = 0; i < 4; i++) {
      const x = 142 + i * 96 + dx;
      this.slab(c, x, 336, 84, 96, 14);
      c.fillStyle = this.shake > .05 ? "#5a1230" : "#0f0a26"; c.fill();
      if (this.typed[i]) this.text(c, this.typed[i], x + 42, 386, 68, PALE, "center");
      else { c.fillStyle = DIM; c.fillRect(x + 24, 414, 36, 5); }
    }
    [..."123456789"].forEach((d, i) => this.button(c, "n" + d, d, 740 + i % 3 * 142, 46 + Math.floor(i / 3) * 114, 132, 104, () => this.digit(d), { size: 60 }));
    this.button(c, "n0", "0", 740 + 142, 46 + 342, 132, 104, () => this.digit("0"), { size: 60 });
    this.button(c, "nx", "删", 740 + 284, 46 + 342, 132, 104, () => this.digit("删"), { size: 46 });
  }

  /** 别的台：她的镜头，满屏雪花；雪花解开以后屏幕全黑，能当镜子 */
  other(c, t) {
    const n = this.channel, { on } = this.ask;
    if (n === 4 && on.snow) { this.ask.glass(c, W, H, t); return; }
    if (n < 4) { if (on.watch) this.feed(c, n, t); else if (on.auth) this.gate(c); else this.bars(c); }
    else {
      c.fillStyle = "#cfc5f0"; c.fillRect(0, 0, W, H);
      c.drawImage(this.snow[0], 0, 0, W, H);
      if (this.laid) {
        const k = Math.min(1, (performance.now() - this.laidAt) / 420), e = 1 - (1 - k) ** 3;
        c.save(); c.globalCompositeOperation = "multiply";
        c.translate(W / 2, H / 2 + (this.laid === 1 ? (1 - e) * H : 0)); c.rotate(this.laid === 1 ? Math.PI : Math.PI * (1 + e));
        c.drawImage(this.snow[this.sheet], -W / 2, -H / 2, W, H);
        c.restore();
        if (this.laid === 2 && k === 1 && !this.told) { this.told = true; this.ask.said(this.sheet === 1 ? "snow" : "half"); }
      }
    }
    if (n < 4 && on.watch) return;
    const right = this.tall && this.part ? this.part[1] - 16 : W - 20;                          // 凑近了看，角上的台号也得在画面里
    c.fillStyle = "rgb(8 5 20 / .82)"; c.fillRect(right - 108, 20, 108, 62);
    this.text(c, "0" + n, right - 54, 53, 46, PALE, "center");
  }
  bars(c) {
    ["#d8cff5", "#b9a8ff", "#8f7fd6", "#6a5bb0", "#483c86", "#2b2160", "#171033"].forEach((s, i) => { c.fillStyle = s; c.fillRect(i * W / 7, 0, W / 7 + 1, H); });
    c.fillStyle = "rgb(8 5 20 / .82)"; c.fillRect(W / 2 - 190, H / 2 - 56, 380, 112);
    this.text(c, "无信号", W / 2, H / 2 + 3, 64, PALE, "center");
  }
  /** 三只镜头都上了锁，要六个字母 */
  gate(c) {
    this.back(c);
    // 竖屏一排七个，键高一点；整个靠右放，镜头凑近了旋钮还在画面里
    const dx = Math.sin(this.shake * 26) * this.shake * 16, { tall } = this;
    const [left, boxY, boxH] = tall ? [320, 92, 88] : [74, 166, 104], [cols, keyY, step, keyH] = tall ? [7, 196, 85, 78] : [9, 298, 77, 69];
    c.save(); if (tall) c.translate(left - 74, -42);
    c.strokeStyle = ROSE; c.lineWidth = 7; c.beginPath(); c.moveTo(74, 92); c.quadraticCurveTo(128, 34, 182, 92); c.quadraticCurveTo(128, 150, 74, 92); c.stroke(); c.fillStyle = ROSE; this.paw(c, 128, 97, 1.15);
    this.text(c, this.known ? LINES.master : LINES.hint, 214, 94, 46, ROSE);
    c.restore();
    [...WORD].forEach((_, i) => {
      const x = left + i * 112 + dx;
      this.slab(c, x, boxY, 100, boxH, 14); c.fillStyle = this.shake > .05 ? "#5a1230" : "#0f0a26"; c.fill();
      if (this.word[i]) this.text(c, this.word[i], x + 50, boxY + boxH / 2 + 3, 74, PALE, "center"); else { c.fillStyle = DIM; c.fillRect(x + 30, boxY + boxH - 18, 40, 5); }
    });
    [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ删"].forEach((k, i) => this.button(c, "w" + k, k, left + i % cols * 126, keyY + Math.floor(i / cols) * step, 119, keyH, () => this.letter(k), { size: k === "删" ? 34 : 44 }));
  }
  /** 镜头里的画面。点哪儿就放大哪儿，再点缩回去 */
  feed(c, n, t) {
    const im = this.ask.feed(n), k = 1 + this.near * 1.7, w = 810 * k, h = H * k, x = 235 - (w - 810) * this.eye[0], y = -(h - H) * this.eye[1], age = (performance.now() - (this.tuned ?? 0)) / 1000;
    c.fillStyle = "#05030c"; c.fillRect(0, 0, W, H);
    c.save(); c.beginPath(); c.rect(235, 0, 810, H); c.clip();
    if (im) c.drawImage(im, x, y, w, h);
    if (n === 2 && im) dayTag(c, x, y, w, this.ask.day);
    c.fillStyle = "rgb(20 6 50 / .20)"; c.fillRect(235, 0, 810, H);
    c.fillStyle = "rgb(0 0 0 / .16)"; for (let j = 0; j < H; j += 4) c.fillRect(235, j, 810, 1.6);
    c.fillStyle = "rgb(255 255 255 / .05)"; c.fillRect(235, (t * 70) % (H + 90) - 90, 810, 70);
    if (age < .35) { c.fillStyle = `rgb(235 225 255 / ${.75 * (1 - age / .35)})`; c.fillRect(235, 0, 810, H); }
    c.restore();
    this.hot("feed", 235, 0, 810, H, () => { this.wantNear = this.wantNear ? 0 : 1; if (this.wantNear && this.point) this.eye = [Math.min(1, Math.max(0, (this.point[0] - 235) / 810 * 1.24 - .12)), Math.min(1, Math.max(0, this.point[1] / H * 1.24 - .12))]; });
    // 左边：第几只镜头，她起的名字；右边：在录
    this.text(c, "0" + n, 118, 92, 96, PALE, "center"); this.text(c, LINES.cams[n - 1], 118, 176, 34, ROSE, "center");
    c.strokeStyle = DIM; c.lineWidth = 4; c.strokeRect(40, 230, 156, 0);
    [1, 2, 3].forEach(i => { c.fillStyle = i === n ? ROSE : DIM; this.paw(c, 62 + (i - 1) * 56, 296, i === n ? 1.25 : .95); });
    if (Math.sin(t * 5) > -.2) { c.fillStyle = RED; c.beginPath(); c.arc(1106, 48, 13, 0, 7); c.fill(); }
    this.text(c, "REC", 1130, 50, 42, PALE);
    const s = Math.floor(performance.now() / 1000), two = v => String(v).padStart(2, "0"); this.text(c, `${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`, 1164, 500, 40, SOFT, "center");
    if (n === 3 && im && age > 2.6) { // 录像底下慢慢浮出一行字：后面那双鞋不是你的
      c.save(); c.globalAlpha = Math.min(1, (age - 2.6) / .8); c.shadowColor = "#000"; c.shadowBlur = 16;
      for (let i = 0; i < 2; i++) this.text(c, LINES.behind, 640, 496, 44, ROSE, "center");
      c.restore();
    }
    if (age > .4 && !this.told && im) { this.told = true; this.ask.said("feed", n); }            // 瞥见一眼就算看过了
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
    const x = 240, y = 24, w = this.wide, h = H - 48;
    c.fillStyle = "rgb(12 8 30 / .94)"; c.fillRect(x, y, w, h);
    c.fillStyle = "#2b2160"; c.fillRect(x, y, w, 62);
    const name = this.file ?? APPS.find(a => a[0] === this.win)[1];
    this.text(c, name, x + 26, y + 33, 38);
    const over = this.hot("x", x + w - 84, y, 84, 62, () => this.shut());
    c.fillStyle = over ? RED : "transparent"; c.fillRect(x + w - 84, y, 84, 62);
    c.strokeStyle = PALE; c.lineWidth = 5; c.beginPath(); c.moveTo(x + w - 54, y + 19); c.lineTo(x + w - 30, y + 43); c.moveTo(x + w - 30, y + 19); c.lineTo(x + w - 54, y + 43); c.stroke();
    this["w_" + this.win](c, x, y + 62, w, h - 62, net);
  }

  w_lock(c, x, y) {
    const { on } = this.ask, [state, color, more] = !on.cable ? ["离线", RED, "网线没插"] : !on.auth ? ["在线", GOLD, "它在等着校时"] : on.code ? ["密码正确", GREEN, "还差一只爪印"] : ["在线", GREEN, "解锁码　在门上"];
    this.padlock(c, x + 170, y + 190, 1.75, on.code ? ROSE : RED);
    this.text(c, "门锁", x + 380, y + 110, 46, SOFT); this.text(c, state, x + 540, y + 110, 58, color);
    this.text(c, more, x + 380, y + 220, 58);
    if (on.code) { c.fillStyle = ROSE; c.globalAlpha = .4 + .6 * Math.abs(Math.sin(performance.now() / 420)); this.paw(c, x + 470, y + 340, 3); c.globalAlpha = 1; }
  }

  w_net(c, x, y, w, h, net) {
    const { on } = this.ask, nodes = [["电脑", 150], ["机柜", 500], ["门锁", 850]], Y = y + 120;
    c.lineWidth = 9;
    for (const [a, b, ok] of [[150, 500, true], [500, 850, net]]) { c.strokeStyle = ok ? GREEN : RED; c.setLineDash(ok ? [] : [22, 18]); c.beginPath(); c.moveTo(x + a + 70, Y); c.lineTo(x + b - 70, Y); c.stroke(); }
    c.setLineDash([]);
    if (!net) { const m = x + 675; c.strokeStyle = RED; c.lineWidth = 12; c.beginPath(); c.moveTo(m - 24, Y - 24); c.lineTo(m + 24, Y + 24); c.moveTo(m + 24, Y - 24); c.lineTo(m - 24, Y + 24); c.stroke(); }
    // 机柜底下还连着三只镜头，在旋钮的 01 到 03
    c.strokeStyle = on.watch ? GREEN : DIM; c.lineWidth = 6; c.beginPath(); c.moveTo(x + 500, Y + 58); c.lineTo(x + 500, y + 236); for (const a of [320, 500, 680]) { c.moveTo(x + 500, y + 236); c.lineTo(x + a, y + 236); c.lineTo(x + a, y + 262); } c.stroke();
    [320, 500, 680].forEach((a, i) => { c.fillStyle = "#0c081e"; c.strokeStyle = on.watch ? GREEN : ROSE; c.lineWidth = 5; c.beginPath(); c.roundRect(x + a - 74, y + 262, 148, 72, 12); c.fill(); c.stroke(); c.beginPath(); c.arc(x + a - 40, y + 298, 17, 0, 7); c.stroke(); this.text(c, "0" + (i + 1), x + a + 24, y + 300, 44, PALE, "center"); });
    for (const [s, a] of nodes) { c.fillStyle = "#0c081e"; c.strokeStyle = s === "门锁" && !net ? RED : LILAC; c.lineWidth = 6; c.beginPath(); c.roundRect(x + a - 66, Y - 58, 132, 116, 14); c.fill(); c.stroke(); this.text(c, s, x + a, Y + 2, 46, PALE, "center"); }
    this.text(c, net ? "都连上了" : "机柜上有个网口空着", x + w / 2, y + 388, 46, net ? GREEN : ROSE, "center");
  }

  w_bin(c, x, y, w, h) {
    if (this.file === "备忘.txt") { MEMO.forEach((s, i) => this.text(c, s, x + 50, y + 90 + i * 92, 48, i === 2 ? LILAC : PALE)); this.text(c, "计算器会自己换算。", x + 50, y + 90 + 3 * 92, 48, ROSE); return; }
    if (this.file) { const p = this.photo, k = Math.min((w - 40) / p.width, (h - 24) / p.height); c.drawImage(p, x + (w - p.width * k) / 2, y + 12, p.width * k, p.height * k); return; }
    [["备忘.txt", 0], ["停电前.jpg", 1]].forEach(([s, i]) => {
      const X = x + 180 + i * 360, over = this.hot(s, X, y + 60, 270, 250, () => { if (i) this.photo = this.ask.before(); this.file = s; this.ask.said("file", s); });
      c.fillStyle = over ? "#4b3aa0" : "rgb(43 33 96 / .6)"; c.fillRect(X, y + 60, 270, 250);
      c.strokeStyle = LILAC; c.lineWidth = 6; c.beginPath();
      if (i) { c.rect(X + 72, y + 92, 106, 90); c.moveTo(X + 82, y + 170); c.lineTo(X + 112, y + 132); c.lineTo(X + 134, y + 156); c.lineTo(X + 148, y + 142); c.lineTo(X + 170, y + 170); }
      else { c.rect(X + 84, y + 84, 82, 106); for (const k of [0, 1, 2]) { c.moveTo(X + 100, y + 112 + k * 24); c.lineTo(X + 150, y + 112 + k * 24); } }
      c.stroke();
      this.text(c, s, X + 135, y + 256, 42, PALE, "center");
    });
  }

  w_calc(c, x, y, w, h) {
    // 竖屏：读数窄一点，按键大一点。w 读数多宽，x、y 按键从哪儿排起，step、row 隔多远，key、h 一个多大
    const v = this.value, K = this.tall ? { w: 330, fit: 330, x: 372, y: 10, step: 106, row: 84, key: 99, h: 78 } : { w: 508, fit: 620, x: 556, y: 24, step: 114, row: 80, key: 106, h: 72 };
    [["HEX", 16, "十六进制"], ["DEC", 10, "十进制"], ["BIN", 2, "二进制"]].forEach(([s, b, name], i) => {
      const Y = y + 24 + i * 132, on = this.base === b, over = this.hot(s, x + 22, Y, K.w, 118, () => this.swap(b));
      c.fillStyle = on ? "#4b3aa0" : over ? "#35297a" : "rgb(43 33 96 / .5)"; c.fillRect(x + 22, Y, K.w, 118);
      if (on) { c.fillStyle = LILAC; c.fillRect(x + 22, Y, 8, 118); }
      this.text(c, s, x + 50, Y + 40, 40, on ? PALE : SOFT);
      this.text(c, name, x + 50, Y + 86, 27, SOFT);
      const n = (on ? this.sum || "0" : v.toString(b).toUpperCase());
      this.text(c, n, x + K.w - 2, Y + 62, Math.min(b === 2 ? 46 : 70, K.fit / n.length), PALE, "right");
    });
    const keys = ["A", "7", "8", "9", "B", "4", "5", "6", "C", "1", "2", "3", "D", "E", "F", "0"];
    keys.forEach((k, i) => this.button(c, "k" + k, k, x + K.x + i % 4 * K.step, y + K.y + Math.floor(i / 4) * K.row, K.key, K.h, () => this.enter(k), { size: 44, off: parseInt(k, 16) >= this.base }));
    const wide = K.step + K.key, low = y + K.y + 4 * K.row;
    this.button(c, "kx", "删", x + K.x, low, wide, K.h, () => { this.sum = this.sum.slice(0, -1); }, { size: 38 });
    this.button(c, "kc", "清空", x + K.x + 2 * K.step, low, wide, K.h, () => { this.sum = ""; }, { size: 38 });
  }
}
