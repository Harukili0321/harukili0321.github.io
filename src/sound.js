// 声音全部现场合成，不下载音频：雨、城市低鸣、换台时的一串数码音
export class Sound {
  constructor() { this.on = false; this.wet = true; this.loud = 1; }

  /** 和歌共用一个音量 */
  set volume(v) { this.loud = v; this.master?.gain.setTargetAtTime(v, this.ctx.currentTime, .02); }

  start() {
    const a = this.ctx = new AudioContext();
    this.out = a.createGain();
    this.out.gain.value = 0;
    this.master = a.createGain();
    this.master.gain.value = this.loud;
    this.out.connect(this.master).connect(a.destination);
    const len = a.sampleRate * 4, buf = this.noise = a.createBuffer(2, len, a.sampleRate);
    for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; }

    const layer = (type, f, q, g) => {
      const s = a.createBufferSource(), b = a.createBiquadFilter(), v = a.createGain();
      Object.assign(s, { buffer: buf, loop: true });
      s.playbackRate.value = .8 + Math.random() * .4;
      b.type = type; b.frequency.value = f; b.Q.value = q; v.gain.value = g;
      s.connect(b).connect(v).connect(this.out);
      s.start(0, Math.random() * 3);
      return v;
    };
    this.storm = [[layer("bandpass", 1500, .35, this.wet ? .050 : 0), .050], [layer("highpass", 5200, .3, this.wet ? .010 : 0), .010]];
    const gust = layer("lowpass", 210, .5, .16), lfo = a.createOscillator(), depth = a.createGain();
    lfo.frequency.value = .07; depth.gain.value = .07;
    lfo.connect(depth).connect(gust.gain);
    lfo.start();
    for (const [f, g] of [[55, .020], [110.4, .009], [164.6, .004]]) {
      const o = a.createOscillator(), v = a.createGain();
      o.type = "sine"; o.frequency.value = f; v.gain.value = g;
      o.connect(v).connect(this.out);
      o.start();
    }
    this.drops();
  }

  drops() { // 偶尔有一滴砸在窗台上
    const next = () => {
      if (this.on && this.wet) this.blip(900 + Math.random() * 1500, .035, .012 + Math.random() * .02, "sine");
      setTimeout(next, 200 + Math.random() * 1500);
    };
    next();
  }

  blip(f, dur, g, type = "square") {
    const a = this.ctx, o = a.createOscillator(), v = a.createGain(), t = a.currentTime;
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * .55, t + dur);
    v.gain.setValueAtTime(g, t);
    v.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(v).connect(this.out);
    o.start(t);
    o.stop(t + dur + .02);
  }

  toggle(on = !this.on) {
    this.on = on;
    if (on && !this.ctx) this.start();
    if (!this.ctx) return;
    if (on) this.ctx.resume();
    this.out.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, .25);
  }

  /** 每个台音高不同，两个短音叠一点气声 */
  tune(i) {
    if (!this.on) return;
    const f = [392, 440, 523.25, 587.33, 659.25, 784][i % 6];
    this.note(f, 0, .16, .055);
    this.note(f * 1.5, .055, .30, .045);
    this.air(.16, .035);
  }

  note(f, wait, dur, g) {
    const a = this.ctx, o = a.createOscillator(), v = a.createGain(), t = a.currentTime + wait;
    o.type = "triangle";
    o.frequency.value = f;
    v.gain.setValueAtTime(0, t);
    v.gain.linearRampToValueAtTime(g, t + .008);
    v.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(v).connect(this.out);
    o.start(t);
    o.stop(t + dur + .02);
  }

  air(dur, g) {
    const a = this.ctx, s = a.createBufferSource(), b = a.createBiquadFilter(), v = a.createGain(), t = a.currentTime;
    s.buffer = this.noise;
    b.type = "bandpass"; b.Q.value = .8;
    b.frequency.setValueAtTime(5200, t);
    b.frequency.exponentialRampToValueAtTime(900, t + dur);
    v.gain.setValueAtTime(g, t);
    v.gain.exponentialRampToValueAtTime(.0001, t + dur);
    s.connect(b).connect(v).connect(this.out);
    s.start(t, Math.random() * 3, dur + .05);
  }

  /** 被摸头时的咕噜声：低低的噪声，一秒颤二十几下 */
  rumble(on) {
    if (!this.on && on || !this.ctx) return;
    const a = this.ctx;
    if (!this.cat) {
      const s = a.createBufferSource(), f = a.createBiquadFilter(), trill = a.createGain(), lfo = a.createOscillator(), depth = a.createGain();
      this.cat = a.createGain();
      Object.assign(s, { buffer: this.noise, loop: true });
      f.type = "lowpass"; f.frequency.value = 190; f.Q.value = 1.2;
      lfo.type = "triangle"; lfo.frequency.value = 23; depth.gain.value = .5; trill.gain.value = .5; this.cat.gain.value = 0;
      lfo.connect(depth).connect(trill.gain);
      s.connect(f).connect(trill).connect(this.cat).connect(this.out);
      s.start(); lfo.start();
    }
    this.cat.gain.setTargetAtTime(on ? .55 : 0, a.currentTime, on ? .12 : .3);
  }

  /** 贴着耳朵的一口气，side 是从哪边来，-1 到 1 */
  whisper(side = 0) {
    if (!this.on) return;
    const x = this.ctx, s = x.createBufferSource(), f = x.createBiquadFilter(), v = x.createGain(), p = x.createStereoPanner(), t = x.currentTime;
    s.buffer = this.noise; f.type = "bandpass"; f.Q.value = 1.6; f.frequency.setValueAtTime(1500, t); f.frequency.linearRampToValueAtTime(2700, t + .16); f.frequency.linearRampToValueAtTime(1300, t + .5); p.pan.value = side;
    v.gain.setValueAtTime(.0001, t); v.gain.linearRampToValueAtTime(.05, t + .09); v.gain.linearRampToValueAtTime(.018, t + .22); v.gain.linearRampToValueAtTime(.045, t + .32); v.gain.exponentialRampToValueAtTime(.0001, t + .62);
    s.connect(f).connect(v).connect(p).connect(this.out);
    s.start(t, Math.random() * 3, .7);
  }
  /** 敲一下 */
  rap() { if (this.on) { this.blip(170, .09, .30, "sine"); this.sweep(700, 260, .05, .16); } }
  /** 门轴吱呀一声 */
  creak() { this.glide(150, 210, 128, 1.1, .05, "sawtooth", 0, 520); this.sweep(420, 180, 1.0, .07, 2.2); }
  /** 盘子里的水晃一下 */
  slosh() { this.sweep(420, 1300, .34, .13, 1.1); setTimeout(() => this.sweep(900, 380, .42, .09, 1.1), 180); for (const i of [0, 1, 2]) setTimeout(() => { if (this.on) this.blip(620 + Math.random() * 700, .05, .035, "sine"); }, 160 + i * 110); }
  /** 线绷在钉子上，一声比一声紧 */
  pluck(n) { if (this.on) { this.note(196 * 1.122 ** n, 0, .5, .06); this.blip(900 + n * 90, .03, .04, "triangle"); } }
  /** 一段低低的嗡声，慢慢涨起来 */
  drone(sec) {
    if (!this.on) return;
    const x = this.ctx, v = x.createGain(), f = x.createBiquadFilter(), t = x.currentTime;
    f.type = "lowpass"; f.frequency.setValueAtTime(140, t); f.frequency.linearRampToValueAtTime(520, t + sec * .85);
    v.gain.setValueAtTime(.0001, t); v.gain.linearRampToValueAtTime(.13, t + sec * .85); v.gain.linearRampToValueAtTime(.0001, t + sec + .5);
    for (const hz of [55, 58.4, 82.6]) { const o = x.createOscillator(); o.type = "sawtooth"; o.frequency.value = hz; o.connect(f); o.start(t); o.stop(t + sec + .6); }
    f.connect(v).connect(this.out);
  }
  /** 八音盒：一个音，带一点泛音 */
  music(f, wait = 0) { if (this.on) { this.note(f, wait, 1.5, .030); this.note(f * 2.01, wait, .7, .010); } }

  click() { if (this.on) { this.blip(1500, .03, .05, "sine"); this.air(.05, .03); } }

  /** 一段扫过去的气声：从频率 a 滑到 b */
  sweep(a, b, dur, g, q = .9, type = "bandpass") {
    if (!this.on) return;
    const x = this.ctx, s = x.createBufferSource(), f = x.createBiquadFilter(), v = x.createGain(), t = x.currentTime;
    s.buffer = this.noise;
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(a, t);
    f.frequency.exponentialRampToValueAtTime(b, t + dur);
    v.gain.setValueAtTime(.0001, t);
    v.gain.linearRampToValueAtTime(g, t + dur * .25);
    v.gain.exponentialRampToValueAtTime(.0001, t + dur);
    s.connect(f).connect(v).connect(this.out);
    s.start(t, Math.random() * 3, dur + .05);
  }
  /** 一个会滑音的音：a 起、b 高点、c 收 */
  glide(a, b, c, dur, g, type = "triangle", wait = 0, cut = 0) {
    if (!this.on) return;
    const x = this.ctx, o = x.createOscillator(), v = x.createGain(), t = x.currentTime + wait;
    let last = o;
    o.type = type;
    o.frequency.setValueAtTime(a, t);
    o.frequency.exponentialRampToValueAtTime(b, t + dur * .35);
    o.frequency.exponentialRampToValueAtTime(c, t + dur);
    if (cut) { last = x.createBiquadFilter(); last.type = "bandpass"; last.Q.value = 2.4; last.frequency.setValueAtTime(cut * .7, t); last.frequency.linearRampToValueAtTime(cut * 1.4, t + dur * .4); last.frequency.linearRampToValueAtTime(cut * .8, t + dur); o.connect(last); }
    v.gain.setValueAtTime(.0001, t);
    v.gain.linearRampToValueAtTime(g, t + dur * .18);
    v.gain.exponentialRampToValueAtTime(.0001, t + dur);
    last.connect(v).connect(this.out);
    o.start(t);
    o.stop(t + dur + .02);
  }
  beep(f, g = .07) { if (this.on) this.note(f, 0, .12, g); }
  chime(k = 1) { if (this.on) [523.25, 659.25, 783.99].forEach((f, i) => this.note(f * k, i * .06, .6, .04)); }
  snap() { if (this.on) { this.blip(2100, .02, .10, "square"); this.sweep(3000, 1200, .05, .10); } }        // 开关
  tick() { if (this.on) this.blip(1100 + Math.random() * 500, .025, .05, "square"); }                       // 魔方转一格
  key(i = 0) { if (this.on) { this.blip(1500 + i * 37 % 500, .018, .05, "square"); this.sweep(4200, 1700, .045, .09); } } // 键盘
  coin() { if (this.on) { this.note(987.77, 0, .08, .05); this.note(1318.5, .07, .28, .05); } }
  jump() { this.glide(330, 620, 700, .16, .05, "square"); }
  buzz() { this.glide(220, 180, 90, .4, .06, "square"); }
  meow() { const k = .9 + Math.random() * .25; this.glide(520 * k, 880 * k, 460 * k, .46, .16, "sawtooth", 0, 1500); }
  purr() { this.glide(560, 760, 430, .5, .10, "sawtooth", 0, 1300); for (let i = 0; i < 9; i++) if (this.on) setTimeout(() => { if (this.on) this.blip(62, .07, .20, "sine"); }, 420 + i * 95); }
  /** 发夹的挂坠叮铃一声，k 是碰得多重 */
  tinkle(k = 1) { if (this.on) { const f = 1900 + Math.random() * 700; this.note(f, 0, .5, .008 + .010 * k); this.note(f * 1.5, .035, .34, .006 * k); } }
  /** 猫爪挥过去；拍着了；击掌 */
  swish() { this.sweep(800, 3600, .15, .11, .7); }
  grab() { if (this.on) { this.blip(260, .07, .18, "sine"); this.sweep(1800, 700, .07, .16); this.note(1046.5, .05, .22, .035); this.note(1568, .11, .30, .030); } }
  clap() { if (this.on) { this.sweep(3000, 1100, .05, .30); this.blip(420, .04, .10, "triangle"); this.note(1318.5, .06, .24, .030); } }
  poof() { this.sweep(900, 220, .28, .22, .5, "lowpass"); }
  rustle() { for (let i = 0; i < 3; i++) setTimeout(() => this.sweep(3200 + Math.random() * 2500, 5200, .13, .06, .7), i * 85); }
  rattle() { for (let i = 0; i < 6; i++) setTimeout(() => { if (this.on) { this.blip(180 + Math.random() * 160, .05, .10, "triangle"); this.sweep(1600, 800, .05, .06); } }, i * 90); }
  knock() { for (let i = 0; i < 3; i++) setTimeout(() => { if (this.on) { this.blip(170, .09, .30, "sine"); this.sweep(700, 260, .05, .16); } }, i * 150); }
  pop() { this.glide(300, 900, 1100, .09, .10, "sine"); }
  squeak() { this.glide(900, 1500, 1050, .10, .06, "sine"); this.glide(950, 1650, 1100, .10, .06, "sine", .16); }
  slurp() { for (let i = 0; i < 2; i++) setTimeout(() => this.sweep(500, 2100, .30, .16, 3), i * 340); }
  data() { if (this.on) for (let i = 0; i < 12; i++) this.note(700 + Math.floor(Math.random() * 9) * 130, i * .055, .05, .022); }
  party() { this.pop(); if (this.on) [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.note(f, .05 + i * .07, .5, .05)); }
  shutter() { if (this.on) { this.sweep(5200, 2200, .05, .22); setTimeout(() => this.sweep(3800, 1600, .07, .18), 75); } }
  pad() { if (this.on) this.blip(240 + Math.random() * 60, .06, .12, "sine"); }
  thunder() { if (this.on) setTimeout(() => { this.sweep(420, 45, 2.8, .9, .4, "lowpass"); this.sweep(160, 40, 3.6, .7, .4, "lowpass"); }, 380); }
  /** 雨停了只剩城市的低鸣，再下起来 */
  rain(on) { this.wet = on; this.storm?.forEach(([v, g]) => v.gain.setTargetAtTime(on ? g : 0, this.ctx.currentTime, .8)); }
  slide() { this.sweep(700, 2600, .34, .10); }                                                              // 书从架子上抽出来
  page() { this.sweep(1800, 5200, .16, .09, .6); }                                                          // 翻过来
  thud() { if (this.on) { this.blip(150, .12, .22, "sine"); this.sweep(900, 300, .10, .10); } }             // 书放回去

  enter() {
    if (!this.on) return;
    [261.6, 392, 523.25, 783.99].forEach((f, i) => this.note(f, i * .07, .7, .045));
    this.air(.8, .06);
  }
}
