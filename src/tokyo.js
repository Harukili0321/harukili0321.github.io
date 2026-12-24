// 屋里的钟都走东京时间，不管打开网页的人在哪儿。日本没有夏令时，一直是 UTC+9
import { now } from "./sun.js";

const two = n => String(n).padStart(2, "0");
export function tokyo() {
  const d = new Date(now() + 9 * 3600e3), month = d.getUTCMonth() + 1, day = d.getUTCDate(), week = "星期" + "日一二三四五六"[d.getUTCDay()];
  return { clock: `${d.getUTCHours()}:${d.getUTCMinutes()}`, hour: two(d.getUTCHours()), minute: two(d.getUTCMinutes()), second: d.getUTCSeconds(), year: d.getUTCFullYear(), month: two(month), day: two(day), week, date: `${month}月${day}日 ${week}` };
}
