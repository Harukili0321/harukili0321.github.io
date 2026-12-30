// 礼物盒里的今日运势：一天一签，跟着屋里的钟，东京零点换。抽到哪张记在浏览器里，当天再拆还是这张
import "./luck.css";
import { media } from "./aws.js";
import { tokyo } from "./tokyo.js";

// odds 多容易抽到；rp 人品从几到几；tone 底色，ink 底色上的字；who 配哪几张图：图库里的文件名，写开头几个字就行，图删掉了就换别的；say 里挑一句。
// 改了字跑一次 python tools/font.py。宜和忌每样别超过六个字，手机上才排得下一行
const SLIPS = {
  大吉: { odds: 18, rp: [85, 100], tone: "#ffd65e", who: ["12222747", "cat-selfie", "08774ced"], say: ["拖了很久的那件事，今天一口气就能做完。", "路上全是绿灯，电梯刚好停在你这层。", "找了好久的东西，会自己冒出来。", "今天抽卡，十连里有惊喜。", "随手点开的一首歌，会陪你一整天。", "今天说出口的愿望，有人听见了。"] },
  中吉: { odds: 24, rp: [70, 94], tone: "#ff9fd0", who: ["e216bcf4", "dragon-selfie", "2901117d"], say: ["会收到一条让你笑出声的消息。", "下午三点以后，事情顺得不像话。", "今天的饭，比平时好吃。", "卡住的地方换个方向，一下就通了。", "有人正好也想起了你。"] },
  小吉: { odds: 20, rp: [55, 84], tone: "#b9a8ff", who: ["f49405c1", "3445e7fd"], say: ["好运不多，刚好够买一杯奶茶。", "早十分钟出门，能坐到靠窗的位子。", "猫会主动来蹭你，前提是你有猫。", "会捡到一点小便宜，比如第二件半价。", "今天的小聪明，有一次能用上。"] },
  吉: { odds: 20, rp: [45, 79], tone: "#7fe3ee", who: ["2901117d", "b7f6daf8", "dragon-selfie"], say: ["平平稳稳的一天，晚上会睡得很香。", "没有坏消息，就是好消息。", "按计划走就行，不用临时加戏。", "慢慢来，今天没人催你。", "适合窝在屋里听雨，哪儿也不去。"] },
  末吉: { odds: 12, rp: [20, 54], tone: "#c6bfe2", who: ["0bb8de35", "a55db755", "cat-bread"], say: ["好运在路上，可能堵车了。", "上午有点背，晚上会补回来。", "别急着下结论，答案明天才到。", "泡面的调料包，别忘了放。", "今天的运气，省着点用。"] },
  凶: { odds: 6, rp: [0, 30], tone: "#4a37a8", ink: "#f6f1ff", who: ["ab2abc91", "68fae38f", "13b1137e"], say: ["坏运气只到零点，忍一忍就过期了。", "出门前再摸一遍：手机、钥匙、耳机。", "今天先别立 flag。", "不怪水逆，怪昨晚睡太少。", "今天的抽卡，就当没看见。"] },
};
const DO = ["拍一张天空", "整理桌面", "听一首新歌", "给泡面加个蛋", "重看一部老番", "摸猫", "出门走走", "伸个懒腰", "吃顿好的", "备份文件", "拼一会儿拼图", "夸自己一句", "晒被子", "换张壁纸", "开窗透气", "泡一杯茶", "找老朋友聊天", "把书看完", "早点下班", "发呆五分钟"];
const DONT = ["熬夜", "空腹喝咖啡", "临下班上线", "和 AI 吵架", "翻旧账", "走路看手机", "再看一集", "冲动下单", "已读不回", "赖床", "把外卖放凉", "开太多标签页", "不存盘就关机", "跟猫讲道理", "深夜刷美食", "嘴硬"];
const STAR = "M50 0Q54 46 100 50 54 54 50 100 46 54 0 50 46 46 50 0Z", PLUMP = "M50 0Q60 40 100 50 60 60 50 100 40 60 0 50 40 40 50 0Z"; // 盒子上那种四角星；胖一点的，里面写人品

const spans = (list, gap) => list.map(t => `<span>${t}</span>`).join(gap); // 要换行就整句整句地换

/** 随便挑一个，skip 里的不要 */
const any = (list, ...skip) => { const left = list.filter(v => !skip.includes(v)), from = left.length ? left : list; return from[Math.floor(Math.random() * from.length)]; };

let kept = null;
function today() {
  const { year, month, day } = tokyo(), date = `${year}-${month}-${day}`;
  try { kept = JSON.parse(localStorage.getItem("luck")) ?? kept; } catch { /* 不让存，就只记到关掉网页 */ }
  if (kept?.date === date && SLIPS[kept.name] && kept.rp >= 0) return kept;
  let n = Math.random() * Object.values(SLIPS).reduce((a, s) => a + s.odds, 0);
  const name = Object.keys(SLIPS).find(k => (n -= SLIPS[k].odds) < 0), { say, who, rp: [a, b] } = SLIPS[name], yes = any(DO), no = any(DONT);
  kept = { date, name, rp: a + Math.floor(Math.random() * (b - a + 1)), say: any(say, kept?.say), who: any(who, kept?.who), yes: [yes, any(DO, yes)], no: [no, any(DONT, no)] }; // 不和昨天重样
  try { localStorage.setItem("luck", JSON.stringify(kept)); } catch { /* 同上 */ }
  return kept;
}

let ready = null;
/** 抽今天的签，图和字都取好，当天都用这一份。返回 { bad, mood, open(at, done) }：bad 是抽到了凶；mood 签好不好，good、fine、bad；at 是礼物盒在屏幕上的位置，done 是点了收下以后；open 返回收起来的函数 */
export function draw(pictures) {
  const slip = today();
  if (ready?.date !== slip.date) ready = { date: slip.date, got: prepare(slip, pictures) };
  return ready.got;
}

async function prepare(slip, pictures) {
  const { tone, ink = "#120b2e", who } = SLIPS[slip.name], { date } = tokyo();
  const pic = [slip.who, ...who].map(k => pictures.find(p => p.cut && p.id.startsWith(k))).find(Boolean), img = new Image();
  if (pic) { Object.assign(img, { fetchPriority: "low", alt: pic.title }); media(img, pic.full, false).ready.catch(() => { img.remove(); ready = null; }); } // 配了 CDN 先从 CDN 取，不行换本站；都没下到的，下回再拆时重新取
  const waits = [document.fonts.load('30px "HK Display"', "今日运势人品宜忌收下" + slip.name + slip.say + slip.yes.join("") + slip.no.join("") + date), pic && img.ready.then(() => img.decode())];
  await Promise.race([Promise.allSettled(waits), new Promise(r => setTimeout(r, 4000))]);

  return { bad: slip.name === "凶", mood: { 大吉: "good", 中吉: "good", 末吉: "bad", 凶: "bad" }[slip.name] ?? "fine", open(at, done) {
    const box = document.createElement("div");
    box.id = "luck";
    box.style.cssText = `--tone: ${tone}; --on: ${ink}`;
    box.innerHTML = `<article role="dialog" aria-modal="true" aria-label="今日运势" aria-describedby="luck-say">
      <figure><svg viewBox="0 0 490 440" aria-hidden="true">${[[392, 34, .62], [70, 300, .5], [318, 330, .34], [150, 60, .3], [30, 190, .2]].map(([x, y, s]) => `<path d="${STAR}" transform="translate(${x} ${y}) scale(${s})"/>`).join("")}</svg></figure>
      <section id="luck-say"><i></i>
        <h2>今日运势 <time>${date}</time></h2>
        <strong>${slip.name}</strong>
        <div class="rp${slip.rp > 99 ? " full" : ""}"><svg viewBox="0 0 100 100" aria-hidden="true"><path d="${PLUMP}"/></svg><span>人品</span><span class="n">${slip.rp}</span></div>
        <p>${spans(slip.say.match(/[^，：]+[，：]?/g), "")}</p>
        <p class="do"><b>宜</b><i>${spans(slip.yes, " ")}</i></p>
        <p class="do not"><b>忌</b><i>${spans(slip.no, " ")}</i></p>
      </section>
      <button class="go" type="button">收下</button>
    </article>`;
    const card = box.firstElementChild;
    if (pic && (img.naturalWidth || !img.complete)) { card.firstElementChild.className = pic.h > pic.w ? "tall" : ""; card.firstElementChild.append(img); } else box.className = "bare";
    document.body.append(box);
    const r = card.getBoundingClientRect();
    card.style.setProperty("--x", `${at[0] - r.left - r.width / 2}px`);
    card.style.setProperty("--y", `${at[1] - r.top - r.height / 2}px`);
    void card.offsetWidth;
    box.classList.add("on");
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) { // 人品从 0 跳上去
      const n = card.querySelector(".n"), t0 = performance.now() + 420, run = t => { const k = Math.min(1, Math.max(0, (t - t0) / 900)); n.textContent = Math.round(slip.rp * (1 - (1 - k) ** 3)); if (k < 1 && box.isConnected) requestAnimationFrame(run); };
      run(0);
    }
    box.addEventListener("click", done);
    card.lastElementChild.focus({ preventScroll: true, focusVisible: false });
    return () => { box.classList.add("off"); box.inert = true; setTimeout(() => box.remove(), 340); };
  } };
}
