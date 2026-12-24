// 屋里的钟都走东京时间，不管打开网页的人在哪儿。日本没有夏令时，一直是 UTC+9
const two = n => String(n).padStart(2, "0");
export function tokyo() {
  const d = new Date(Date.now() + 9 * 3600e3);
  return { hour: two(d.getUTCHours()), minute: two(d.getUTCMinutes()), second: d.getUTCSeconds(), date: `${d.getUTCMonth() + 1}月${d.getUTCDate()}日 星期${"日一二三四五六"[d.getUTCDay()]}` };
}
