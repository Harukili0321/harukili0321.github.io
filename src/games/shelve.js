// 插书：架上几本按年份从左到右排好，手里来一本，插到它该在的空当里。盖在房间上的一层，书脊和封面用书架那套画法（jacket.js）。
// 插对了留在架上；插错了自己滑到对的位置，扣一颗心，扣完结束，再点架上哪本就把哪本抽出来看。最多插对几本记在浏览器里
import "./shelve.css";
import { FACES, jacket } from "../jacket.js";
import { SLOTS, TITLES } from "../shelf.js";

// 这几本的年份说法不一，或者没找到可靠的来源，不拿来考
const SKIP = ["认识电影", "点线面", "夏日走过山间", "悲伤与理智", "计算机程序的构造和解释", "长恨歌", "许三观卖血记", "三体"];
const POOL = SLOTS.filter(({ i, book }) => typeof book.year === "number" && TITLES.indexOf(book.title) === i && !SKIP.includes(book.title)); // 只写了成书年份的（带引号的）也不考
const LIVES = 3, TALL = 260, SLACK = 10;   // TALL 架子按多高的书留（毫米）；SLACK 空当比书宽多少（像素）
const HEART = "M12 20.6 3.7 12.4a5.3 5.3 0 0 1 7.5-7.5l.8.8.8-.8a5.3 5.3 0 0 1 7.5 7.5z";
const { min, max, round } = Math, clamp = (v, a, b) => max(a, min(b, v));
const el = (tag, name, html = "") => Object.assign(document.createElement(tag), { className: name, innerHTML: html });

let kept = 0;
const best = v => { try { if (v) localStorage.setItem("shelve", v); return +localStorage.getItem("shelve") || kept; } catch { return kept; } finally { kept = max(kept, v ?? 0); } }; // 不让存，就只记到关掉网页

export default class Shelve {
  constructor({ stage, sound, quit, read }) {
    Object.assign(this, { stage, sound, quit, read });
    this.off = new AbortController();
    this.waits = new Set();
    this.still = true;               // 架子盖着整个画面，后面的镜头别跟着鼠标转
  }

  async start() {
    const box = this.box = el("section", "", `<div class="head"><h2>插书</h2><p class="lives" role="img">${`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${HEART}"/></svg>`.repeat(LIVES)}</p><strong class="n"></strong></div>
      <i class="case"></i><div class="rack"><div class="row"><b class="ask">?</b></div></div>
      <div class="name"><h3></h3><p></p></div><i class="grip"></i><div class="air"></div>
      <div class="end"><p>插对 <b class="got"></b> 本</p><p class="top">最多 <b class="best"></b> 本</p><button class="go" type="button">再来一局</button></div><p class="say" role="status"></p>`);
    box.id = "shelve";
    box.setAttribute("aria-label", "插书");
    for (const k of ["rack", "row", "ask", "name", "grip", "air", "end", "n", "say"]) this[k] = box.querySelector("." + k);
    this.hearts = box.querySelector(".lives");
    this.fit();
    this.reset();
    document.body.append(box);
    this.wire();
    this.stage.look.face(-Math.PI / 2);      // 身后转到书架那面墙
    void box.offsetWidth;
    box.classList.add("on");
    await this.begin();
  }

  stop() {
    this.off.abort();
    for (const t of this.waits) clearTimeout(t);
    cancelAnimationFrame(this.frame);
    const { box } = this;
    box.classList.remove("on");
    box.inert = true;
    setTimeout(() => box.remove(), 320);
  }

  later(ms, f) { const t = setTimeout(() => { this.waits.delete(t); f(); }, ms); this.waits.add(t); }

  // ---- 一局
  reset() {
    this.row.querySelectorAll(".bk").forEach(e => e.remove());
    this.air.replaceChildren();
    this.shelf = [];                 // 架上的书，从左往右
    this.left = [...POOL];           // 还没出过的
    this.lives = LIVES; this.count = 0;
    this.hand = this.want = null; this.gap = -1; this.aimed = false; this.over = false;
    this.box.classList.remove("done", "record");
    this.score();
  }

  /** 架上先放好一本，写着年份，再发第一本 */
  async begin() {
    const b = await this.make(this.draw());
    this.next = this.make(this.draw());
    if (this.off.signal.aborted) return;
    this.shelf.push(b);
    this.row.append(b.at);
    b.at.classList.add("known");
    this.lay();
    this.sound.thud();
    this.later(420, () => this.deal());
  }

  draw() { return this.left.splice(Math.floor(Math.random() * this.left.length), 1)[0]; }

  /** 做一本书：先等字体，再画书脊和封面 */
  async make(slot) {
    if (!slot) return null;
    const { book } = slot, face = f => FACES[f].split(",")[0];
    await Promise.race([Promise.allSettled([document.fonts.load(`40px ${face(book.face ?? "song")}`, book.title), document.fonts.load(`40px ${face("song")}`, book.author), document.fonts.load(`40px ${face("clean")}`, book.title + book.author + "1")]), new Promise(r => setTimeout(r, 4000))]);
    const { s, k } = this, t = max(slot.t * 1.4, this.slim / s), fine = min(devicePixelRatio || 1, 2) * s * max(1, k), { c, u } = jacket(book, { ...slot, t }, fine);
    const cut = (name, a, b) => { const e = el("canvas", name), x = round(a * c.width); e.width = max(1, round(b * c.width) - x); e.height = c.height; e.getContext("2d").drawImage(c, -x, 0); return e; };
    const at = el("div", "bk", '<div class="vol"><div class="turn"></div></div><b class="tag"></b>');
    at.style.cssText = `--t: ${t}; --h: ${slot.h}; --d: ${slot.d}`;
    at.querySelector(".turn").append(cut("spine", u[0], u[1]), cut("cover", u[1], 1));
    at.querySelector(".tag").textContent = book.year;
    c.width = c.height = 0;                  // 整张书衣用完就放掉，手机上内存紧
    return { slot, book, year: book.year, t, at };
  }

  async deal() {
    const b = await this.next;
    if (this.off.signal.aborted) return;
    if (!b) { this.finish(); return; }       // 书全插完了
    this.next = this.make(this.draw());
    this.hand = b;
    this.busy = false;
    this.name.querySelector("h3").textContent = b.book.title;
    this.name.querySelector("p").textContent = b.book.author;
    this.say.textContent = `${b.book.title}，${b.book.author}`;
    this.air.append(b.at);
    b.at.classList.add("held");
    const [x, y] = this.rest(b);
    this.move(b, x, y + innerHeight * .5);
    void b.at.offsetWidth;
    this.glide(b, x, y);
    this.name.classList.add("on");
    this.sound.slide();
    if (!best() && !this.played) this.teach();
  }

  /** 第一次玩：没动手之前，手里的书自己往架上探，两边的空当轮流张开 */
  teach() {
    let n = 0;
    const hint = () => {
      if (this.played || !this.hand || this.busy) return;
      const b = this.hand, [x, y] = this.rest(b), on = n % 3 < 2;
      this.part(on ? n % 3 : -1);
      if (on) this.glide(b, x + (n % 3 ? 1 : -1) * this.s * (this.tall ? 9 : 26), y - this.s * 34); else this.glide(b, x, y);
      n++;
      this.later(on ? 950 : 1500, hint);
    };
    this.later(1300, hint);
  }
  /** 动过手了：不用再示范 */
  touch() { if (this.played) return; this.played = true; if (this.hand && !this.busy) { this.part(-1); this.glide(this.hand, ...this.rest(this.hand)); } }

  /** 插到第 g 个空当。从手里、从半空都能走到这儿 */
  put(g) {
    const b = this.hand;
    if (!b || this.busy) return;
    const was = this.row.getBoundingClientRect(), air = this.air.getBoundingClientRect(), wide = this.wide(b);
    this.busy = true; this.aimed = false; this.hold = this.hand = null;
    cancelAnimationFrame(this.frame);
    this.name.classList.remove("on");
    this.part(g);                             // 没拖过去、直接点的，空当这时才张开
    const from = [air.left + b.x, air.top + b.y];
    // 换到架子里：排版跟着加宽，左右两边的书在屏幕上都不动
    const quiet = this.shelf.map(o => o.at);
    quiet.push(b.at);
    for (const e of quiet) e.classList.add("still");
    this.shelf.splice(g, 0, b);
    this.row.append(b.at);
    this.gap = -1;
    this.lay();
    const now = this.row.getBoundingClientRect();
    this.rack.scrollLeft += now.left - was.left + wide / 2;
    const row = this.row.getBoundingClientRect();
    this.shelf.forEach((o, i) => { if (o !== b) this.glide(o, o.mid + (i < g ? -SLACK : SLACK) / 2, 0); });
    this.glide(b, from[0] - row.left, from[1] - row.bottom + this.plank);
    void this.row.offsetWidth;
    for (const e of quiet) e.classList.remove("still");
    b.at.classList.remove("held", "over");
    b.at.classList.add("drop");
    this.lay();                                // 从这儿起，书落下去，两边收拢
    this.marks();
    this.later(260, () => { this.sound.thud(); this.judge(b, g); });
  }

  judge(b, g) {
    const rest = this.shelf.filter(o => o !== b), low = rest.filter(o => o.year < b.year).length, high = rest.filter(o => o.year <= b.year).length; // 同一年的，插在左边右边都算对
    const ok = g >= low && g <= high;
    b.at.classList.remove("drop");
    b.at.classList.add("known", ok ? "yes" : "no");
    this.say.textContent = `${b.year}，${ok ? "对" : "错"}`;
    if (ok) {
      this.count++;
      this.sound.chime(1 + min(this.count, 12) * .06);
    } else {
      this.lives--;
      this.sound.buzz();
      this.later(560, () => {
        this.shelf = [...rest.slice(0, g < low ? low : high), b, ...rest.slice(g < low ? low : high)];
        this.lay();
        this.show(b);
        this.sound.slide();
      });
    }
    this.score();
    this.later(ok ? 620 : 1500, () => {
      b.at.classList.remove("no", "yes");
      if (!ok) { b.at.classList.add("miss"); this.sound.thud(); }
      b.at.querySelector(".cover")?.remove();  // 往后只看得到书脊
      if (this.lives > 0) this.later(ok ? 60 : 380, () => this.deal()); else this.later(560, () => this.finish());
    });
  }

  finish() {
    const old = best(), record = this.count > old;
    if (record) best(this.count);
    this.box.querySelector(".got").textContent = this.count;
    this.box.querySelector(".best").textContent = max(old, this.count);
    this.say.textContent = `插对 ${this.count} 本`;
    this.box.classList.add("done");
    this.box.classList.toggle("record", record);
    for (const { at, book } of this.shelf) { at.tabIndex = 0; at.setAttribute("role", "button"); at.setAttribute("aria-label", book.title); }
    if (record) this.sound.party(); else this.sound.chime(.8);
    this.end.querySelector("button").focus({ preventScroll: true, focusVisible: false });
  }

  score() {
    if (this.n.textContent !== `${this.count}`) { this.n.textContent = this.count; this.n.classList.remove("pop"); void this.n.offsetWidth; this.n.classList.toggle("pop", this.count > 0); }
    [...this.hearts.children].forEach((e, i) => e.classList.toggle("gone", i >= this.lives));
    this.hearts.setAttribute("aria-label", this.lives);
  }

  // ---- 摆在哪儿
  fit() {
    const w = innerWidth, h = innerHeight, tall = w < h, small = h < 520, top = tall ? clamp(h * .115, 84, 130) : small ? 46 : clamp(h * .125, 84, 130);
    const H = tall ? min(h * .30, w * .74, 420) : min(h * (small ? .37 : .35), 460), lift = max(12, H * .13), plank = this.plank = clamp(H * .15, 28, 46), floor = top + lift + H + plank;
    const year = clamp(plank * .56, 16, 27);
    this.s = H / TALL;                       // 架子上一毫米多少像素
    this.slim = year * 2.1 + 4;              // 书脊至少多宽，下面要写得下年份
    const foot = tall ? 34 : small ? 8 : 30, room = h - floor - foot;
    this.k = min(room * .92, H * (tall ? 1.12 : 1.2)) / H; // 手里那本放大多少
    this.floor = floor - plank;
    this.mid = [w / 2, floor + (h - foot - floor) / 2 + H * this.k / 2 * .92];   // 手里那本下沿的中点
    const e = this.box.style;
    for (const [k, v] of Object.entries({ s: this.s, slim: this.slim, year, top, rack: floor - top, plank, hand: this.mid[1] })) e.setProperty("--" + k, v + "px");
    e.setProperty("--k", this.k);
    this.tall = tall;
  }
  wide(b) { return max(b.t * this.s, this.slim) + 4; }
  /** 书拿在手里，书脊下沿的中点在哪儿：封面和旁边的书名合起来居中 */
  rest(b) {
    const d = b.slot.d * this.s * this.k * .93, t = max(b.t * this.s, this.slim) * this.k * .22, gap = this.tall ? 22 : 34, put = (k, v) => this.box.style.setProperty("--" + k, `${round(v)}px`);
    put("text", innerWidth - 36 - d - t * 2 - gap);    // 书名最多能有多宽，放不下就换行
    const text = max(...[...this.name.children].map(e => e.offsetWidth)), x = max(18, (innerWidth - d - t * 2 - gap - text) / 2) + t;
    put("name", x + d + t + gap);
    put("grip", x - t * 2);
    put("gripw", d + t * 4);
    return [x, this.mid[1]];
  }

  /** 架上每本书该在哪儿；空当张开时两边各让半本 */
  lay() {
    const all = this.shelf.reduce((a, b) => a + this.wide(b), 0), spare = 60 * this.s + 24, side = max(20, innerWidth * .04), W = this.gap >= 0 && this.hand ? this.wide(this.hand) + SLACK : 0;
    this.row.style.width = `${all + (spare + side) * 2}px`;
    let x = spare + side;
    this.shelf.forEach((b, i) => {
      const w = this.wide(b);
      b.mid = x + w / 2;                     // 不算空当，稳定的位置：拖的时候按它认是哪个空当，不会来回跳
      this.glide(b, b.mid + (W ? (i < this.gap ? -W / 2 : W / 2) : 0), 0);
      x += w;
    });
    if (W) this.ask.style.transform = `translateX(${this.edge(this.gap)}px)`;
  }
  /** 第 g 个空当在哪儿 */
  edge(g) { const l = this.shelf[g - 1], r = this.shelf[g]; return l ? l.mid + this.wide(l) / 2 : r ? r.mid - this.wide(r) / 2 : 0; }
  /** 屏幕上横着这儿是第几个空当 */
  slot(x) { const at = x - this.row.getBoundingClientRect().left; return this.shelf.filter(b => b.mid < at).length; }

  part(g) {
    if (g === this.gap) return;
    this.gap = g;
    this.lay();
    this.marks();
    if (g >= 0 && this.played) this.sound.tick();
  }
  marks() {
    this.box.classList.toggle("asking", this.gap >= 0);
    this.shelf.forEach((b, i) => b.at.classList.toggle("near", this.gap >= 0 && (i === this.gap - 1 || i === this.gap)));
  }
  /** 滚到看得见这本 */
  show(b) { const { rack } = this, w = rack.clientWidth; if (b.mid < rack.scrollLeft + 60 || b.mid > rack.scrollLeft + w - 60) rack.scrollTo({ left: b.mid - w / 2, behavior: this.stage.calm ? "auto" : "smooth" }); }

  move(b, x, y) { b.at.classList.add("still"); this.glide(b, x, y); void b.at.offsetWidth; b.at.classList.remove("still"); }
  glide(b, x, y) { b.x = x; b.y = y; b.at.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; }

  // ---- 拖
  wire() {
    const { signal } = this.off, on = (e, k, f, o) => e.addEventListener(k, f, { signal, ...o });
    on(this.grip, "pointerdown", e => {
      if (e.button || this.hold || !this.hand || this.busy) return;
      e.preventDefault();
      this.touch();
      this.grip.setPointerCapture(e.pointerId);
      const b = this.hand;
      this.hold = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: b.x - e.clientX, dy: b.y - e.clientY, finger: e.pointerType === "touch", at: performance.now() };
      this.box.classList.add("dragging");
      b.at.classList.add("still");
      this.sound.click();
      this.follow();
    });
    on(this.grip, "pointermove", e => { if (this.hold?.id === e.pointerId) { this.hold.x = e.clientX; this.hold.y = e.clientY; } });
    const drop = (e, ok) => {
      const h = this.hold;
      if (h?.id !== e.pointerId) return;
      h.x = e.clientX || h.x; h.y = e.clientY || h.y;
      this.track();
      this.box.classList.remove("dragging");
      this.hand?.at.classList.remove("still");
      this.hold = null;
      cancelAnimationFrame(this.frame);
      if (ok && this.over) { this.over = false; this.put(this.gap); return; }
      this.over = false;
      this.back();
    };
    on(this.grip, "pointerup", e => drop(e, true));
    on(this.grip, "pointercancel", e => drop(e, false));
    on(this.rack, "click", e => {
      if (this.box.classList.contains("done")) { const at = e.target.closest(".bk"), b = this.shelf.find(o => o.at === at); if (b) this.take(b); return; }
      if (!this.hand || this.busy || this.hold) return;
      this.touch();
      const g = this.slot(e.clientX);
      if (this.aimed && g === this.gap) this.put(g); else { this.aimed = true; this.part(g); }    // 点架子也行：点一下张开，再点一下插进去
    });
    on(this.rack, "wheel", e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) this.rack.scrollLeft += e.deltaY * (e.deltaMode ? 33 : 1); }, { passive: true });
    on(this.end.querySelector("button"), "click", () => { this.sound.click(); this.reset(); this.begin(); });
    on(window, "resize", () => {
      this.fit();
      for (const e of this.box.querySelectorAll(".bk")) e.classList.add("still");
      this.lay();
      if (this.hand && !this.hold) this.glide(this.hand, ...this.rest(this.hand));
      void this.box.offsetWidth;
      for (const e of this.box.querySelectorAll(".bk")) e.classList.remove("still");
    });
  }

  back() { const b = this.hand; this.aimed = false; this.part(-1); if (b) { b.at.classList.remove("over"); this.glide(b, ...this.rest(b)); } }

  /** 手指（鼠标）在哪儿，书就往哪儿去；到了架子跟前转成书脊，停在手指上方，不挡着看 */
  track() {
    const h = this.hold, b = this.hand;
    if (!h || !b) return;
    const over = h.y < this.floor + this.plank + (h.finger ? 64 : 26) && h.y > 0;
    if (over !== this.over) { this.over = over; b.at.classList.toggle("over", over); }
    this.part(over ? this.slot(h.x) : -1);
    h.to = over ? [h.x, clamp(h.y - (h.finger ? 58 : -b.slot.h * this.s * .4), this.floor - this.s * 60, this.floor - this.s * 22)] : [h.x + h.dx, h.y + h.dy];
  }
  follow() {
    let last = performance.now();
    const step = t => {
      const h = this.hold, b = this.hand;
      if (!h || !b) return;
      this.frame = requestAnimationFrame(step);
      const dt = min(.05, max(0, t - last) / 1000), e = 1 - Math.exp(-dt * 26), near = max(44, innerWidth * .11), { rack } = this;
      last = t;
      if (this.over && rack.scrollWidth > rack.clientWidth) { // 拖到架子两头，架子自己滑
        const v = h.x < near ? h.x / near - 1 : h.x > innerWidth - near ? 1 - (innerWidth - h.x) / near : 0;
        if (v) rack.scrollLeft += v * dt * 620;
      }
      this.track();
      this.glide(b, b.x + (h.to[0] - b.x) * e, b.y + (h.to[1] - b.y) * e);
    };
    this.frame = requestAnimationFrame(step);
  }

  /** 结束以后点了架上的一本：退出去，从书架上把它抽出来 */
  take(b) {
    this.want?.at.classList.remove("taken");
    this.want = b;
    b.at.classList.add("taken");             // 屋里的书架还没摆好的话，先抬着等一会儿
    this.stage.books.then(() => { if (this.want === b && !this.off.signal.aborted) this.quit(() => this.read(b.slot.i)); });
  }

  key(e) {
    if (this.box.classList.contains("done")) {
      const b = this.shelf.find(o => o.at === document.activeElement);
      if (b && (e.key === "Enter" || e.key === " ")) { this.take(b); return true; }
      return false;
    }
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (d && this.hand && !this.busy && !this.hold) {
      this.touch();
      const n = this.shelf.length;
      this.aimed = true;
      this.part(this.gap < 0 ? clamp(Math.floor(n / 2) + (d > 0 ? 1 : 0), 0, n) : clamp(this.gap + d, 0, n));
      this.show(this.shelf[min(this.gap, n - 1)]);
      return true;
    }
    if ((e.key === "Enter" || e.key === " " || e.key === "ArrowUp") && !e.repeat && this.aimed && this.gap >= 0 && this.hand && !this.busy && !document.activeElement?.closest("button")) { this.put(this.gap); return true; }
    return /^(Arrow| $|Enter$)/.test(e.key) && !document.activeElement?.closest("button");
  }
}
