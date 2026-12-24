// 声音全部现场合成，不下载音频：雨、城市低鸣、换台时的一串数码音
export class Sound {
  constructor() { this.on = false; this.loud = 1; }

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
    layer("bandpass", 1500, .35, .050);
    layer("highpass", 5200, .3, .010);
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
      if (this.on) this.blip(900 + Math.random() * 1500, .035, .012 + Math.random() * .02, "sine");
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

  click() { if (this.on) { this.blip(1500, .03, .05, "sine"); this.air(.05, .03); } }

  enter() {
    if (!this.on) return;
    [261.6, 392, 523.25, 783.99].forEach((f, i) => this.note(f, i * .07, .7, .045));
    this.air(.8, .06);
  }
}
