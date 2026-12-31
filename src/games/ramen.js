// 泡面三分钟：盖上盖子，心里数着，觉得到了就揭开。等的时候屋里照常能逛，屏幕上没有倒计时，墙上的钟也只显示日期。
// 盖子、汤、筷子上挑起来的面都在 ramen/bowl.js，这里管时间、镜头和按钮
import "./ramen.css";
import { wrap } from "../look.js";
import { Bowl } from "./ramen/bowl.js";
import room from "../room.json";
import spots from "../spots.json";

const AT = spots.boxes.ramen, SEE = [AT[0], AT[1] + .072, AT[2]]; // 凑近了看哪儿：杯口往上一点，挑起来的面也在画面里
const YAW = Math.atan2(AT[0] - room.eye[0], room.eye[2] - AT[2]);                        // 从屋子中间看过去，杯子在哪边
const tall = () => Math.max(.225, .135 * innerHeight / innerWidth); // 凑近以后画面有多高（正切），越小越近。竖屏按宽度算
const CUPS = [{ sec: 10, name: "10 秒" }, { sec: 180, name: "3 分钟" }];
const now = () => [performance.now(), Date.now()];
/** 过了几秒。手机锁屏时有的浏览器会把前一个表停下来，差得多了就信日历上的钟 */
const since = ([p, d], [q, e] = now()) => (Math.abs(e - d - (q - p)) > 600 && e > d ? e - d : q - p) / 1000;

const memo = v => { try { if (v) localStorage.setItem("ramen", JSON.stringify(v)); else return JSON.parse(localStorage.getItem("ramen")) ?? {}; } catch { return {}; } };
/** 差了多少，写成字。10 秒那档看到 0.01 秒 */
function gap(sec, off) {
  const a = Math.abs(off), s = sec < 60 ? a.toFixed(2) : a < 9.95 ? a.toFixed(1) : String(Math.round(a));
  return +s < 60 ? `${s} 秒` : `${Math.floor(+s / 60)} 分${+s % 60 ? ` ${+s % 60} 秒` : ""}`;
}

export default class Ramen {
  static roam = true;                   // 不独占：没接走的点击、按键照旧归屋里

  constructor({ stage, sound }) {
    Object.assign(this, { stage, sound, best: memo() });
    this.state = "pick";                // pick 选哪一档，shut 正在盖，wait 等着，open 正在揭
    this.down = null;
  }

  async start() {
    const { stage } = this;
    this.mode = stage.props.mode;       // 钟原来显示什么，走的时候还它
    this.bowl = new Bowl(stage, this.sound);
    await stage.compile(this.bowl.group);
    if (this.gone) return;
    stage.scene.add(this.bowl.group);
    this.bowl.take();
    this.ui();
    stage.rule = (t, dt) => this.update(t, dt);
    addEventListener("pointerdown", this.press = e => { this.down = now(); }, true); // 按下去的那一刻才算数，不等手抬起来
    this.near();
    this.show("泡面三分钟");
  }

  /** 屋里恢复原样 */
  stop() {
    const { stage } = this;
    this.gone = true;
    removeEventListener("pointerdown", this.press, true);
    this.box?.remove();
    this.open?.removeEventListener("click", this.go, true);
    document.documentElement.classList.remove("ramen");
    if (!stage.rule) return;            // 还没开始就走了
    stage.rule = null;
    this.clock(this.mode);
    stage.neko.stay = null;
    this.bowl.give();
    if (this.close || stage.wantZoom === this.zoom) this.far();
  }

  ui() {
    const box = this.box = Object.assign(document.createElement("section"), { id: "ramen" });
    box.innerHTML = `<h2 aria-live="polite"></h2><div>${CUPS.map(() => `<button class="go" type="button"></button>`).join("")}</div>`;
    this.title = box.firstElementChild;
    this.buttons = [...box.querySelectorAll("button")];
    this.buttons.forEach((b, i) => b.addEventListener("click", () => this.cover(CUPS[i])));
    document.body.append(box);
    this.open = document.getElementById("go");
    this.open.addEventListener("click", this.go = e => { // 显示器上还选着泡面的时候，“打开”就是揭盖
      const { channel, project } = this.stage.monitor;
      if (channel.screen !== "projects" || project.play !== "ramen" || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (this.state === "wait") this.lift(e.detail ? this.down : now()); else this.near();
    }, true);
  }
  /** 标题和两个按钮。只在凑近了、等着选的时候亮着，别的时候屋里原来的按钮都在 */
  bar(on) { if (on === this.on) return; this.on = on; document.documentElement.classList.toggle("ramen", on); this.box.inert = !on; }
  show(title) {
    this.title.textContent = title;
    CUPS.forEach(({ sec, name }, i) => {
      const b = this.buttons[i], best = this.best[sec];
      b.textContent = name;
      if (best === undefined) { b.removeAttribute("aria-label"); return; }
      b.append(Object.assign(document.createElement("i"), { textContent: `±${best >= 60 ? `${Math.floor(best / 60)}:${String(Math.floor(best % 60)).padStart(2, "0")}` : best.toFixed(sec < 60 ? 2 : 1)}` }));
      b.ariaLabel = `${name}，最准差 ${gap(sec, best)}`;
    });
  }

  // ---- 镜头
  near() { this.close = this.aim = true; this.zoom = 0; this.stage.look.aim = null; } // 正往别处转着的也停下来，改看杯子
  far() { this.close = this.aim = false; this.stage.unzoom(); this.stage.look.face(0); }
  /** 凑近了对准杯子。画幅会随转头变，所以一路跟着算，到手一碰、滚轮一转为止 */
  follow() {
    const { stage } = this, { look, base, eye } = stage;
    if (look.held || look.kx || look.ky || this.aim && this.zoom && stage.wantZoom !== this.zoom) this.aim = false;
    if (this.close && Math.abs(wrap(look.yaw - YAW)) > .3 && !this.aim) { this.close = false; if (stage.wantZoom === this.zoom) stage.unzoom(); } // 自己转走了
    if (!this.aim) return;
    const x = SEE[0] - eye.x, y = SEE[1] - eye.y, z = SEE[2] - eye.z, pitch = Math.atan2(y, Math.hypot(x, z)) - Math.atan(base.cy + tall() * .03);
    if (look.aim) look.aim.pitch = pitch; else if (Math.abs(look.pitch - pitch) + Math.abs(wrap(look.yaw - YAW)) > 2e-3) look.face(YAW, pitch);
    stage.pin = [0, 0];
    this.zoom = stage.wantZoom = base.h / tall();
  }

  clock(mode) { const p = this.stage.props; p.mode = mode; p.tick(); }

  // ---- 一局
  async cover(cup) {
    if (this.state !== "pick") return;
    this.state = "shut";
    this.cup = cup;
    this.near();
    document.activeElement?.blur();     // 空格和回车还给屋里
    await this.bowl.shut();
    if (this.gone) return;
    this.from = now();                  // 盖严了才开始算
    this.state = "wait";
    this.clock(1);
    if (cup.sec > 60) setTimeout(() => { if (this.state === "wait" && !this.gone && this.close) this.far(); }, 900); // 要等好一会儿，先放人去逛
  }

  /** 揭开。at 是按下去的那一刻；过了两倍时间它自己顶开了，算溢出来 */
  async lift(at) {
    const { cup, bowl, stage } = this, took = since(this.from, at), off = took - cup.sec, spilt = bowl.spilt;
    this.state = "open";
    this.clock(this.mode);
    this.near();
    stage.toys.soup = 3;
    await bowl.lift(took / cup.sec);
    if (this.gone) return;
    this.state = "pick";
    if (spilt) { this.show("溢出来了"); this.feel("teary", "sigh", "sweat"); return; }
    const a = +Math.abs(off).toFixed(cup.sec < 60 ? 2 : 1), best = !(this.best[cup.sec] <= a), good = a <= cup.sec * .05;
    if (best) { this.best[cup.sec] = a; memo(this.best); }
    this.show(a ? `${off < 0 ? "早了" : "晚了"} ${gap(cup.sec, off)}` : "分毫不差");
    if (good) { this.sound.party(); bowl.cheer(); } else if (best) this.sound.chime(1);
    if (good) this.feel("star", "bounce", "spark"); else if (off > 0) this.feel("pout", "shake"); else this.feel("huh", "tilt", "what");
  }
  /** 猫娘不说话，只变脸。凑近看面的时候看不见她，等看得见了再做 */
  feel(face, move, fx) { this.mood = { face, secs: 3, move, fx, till: performance.now() + 12000 }; }

  // ---- 屋里的操作先问这儿
  tap(hit) {
    const k = hit?.name === "toy" ? hit.k : null;
    if (k === "ramen") {
      if (this.state === "wait") this.lift(this.down ?? now());
      else if (!this.close) this.near();
      else return this.state !== "pick";
      return true;
    }
    if (k === "clock" && this.state === "wait") { this.clock(3 - this.stage.props.mode); this.sound.beep(880); return true; } // 等的时候只在日期和星期之间换，不露时间
    return false;
  }

  /** 凑近看着杯子的时候，空格和回车也能揭 */
  key(e) {
    if (this.state !== "wait" || !this.close || ![" ", "Enter"].includes(e.key)) return false;
    if (!e.repeat) this.lift(now());
    return true;
  }

  update(t, dt) {
    const { stage, bowl } = this;
    this.follow();
    this.bar(this.close && this.state === "pick");
    this.front = this.state !== "pick" && Math.abs(wrap(stage.look.yaw - YAW)) < (this.front ? .50 : .42);
    stage.neko.stay = this.close || this.front ? (innerWidth < innerHeight * 1.5 ? "top" : "pc") : null; // 看着杯子的时候，她别站到前面来挡着
    if (this.state === "wait" && !bowl.spilt && since(this.from) > this.cup.sec * 2) {
      bowl.spill();
      if (this.close) this.lift(now()); else this.feel("wow", "startle", "bang");
    }
    if (this.mood && !this.close && stage.neko.mesh.visible && stage.neko.k === 1) {
      if (performance.now() < this.mood.till) stage.neko.mind.wear(this.mood, true);
      this.mood = null;
    }
    bowl.update(t, dt);
  }
}
