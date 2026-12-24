// 东京现在的天：按太阳高度算出窗外的天色、照进屋里的光、显示器主页的天空。屋里的钟也走东京时间，两边对得上
const RAD = Math.PI / 180, LAT = 35.68 * RAD, LON = 139.77, DAY = 864e5, EAST = 9 * 36e5; // 日本一直是 UTC+9

export const at = (high, pm) => ({ high, pm, lit: high > -13, slant: pm && high > -5 && high < 20 });

/** 太阳有多高（度，落到地平线以下是负的）；pm 过了中午没有；lit 天亮着没有；slant 傍晚的太阳照不照得进窗（窗朝西） */
export function solar(ms) {
  const d = ms / DAY - 10957.5;                                    // 从 2000 年元旦正午算起的天数
  const g = (357.529 + .98560028 * d) * RAD, L = (280.459 + .98564736 * d + 1.915 * Math.sin(g) + .020 * Math.sin(2 * g)) * RAD, e = 23.439 * RAD;
  const dec = Math.asin(Math.sin(e) * Math.sin(L)), hour = (280.46062 + 360.98564737 * d + LON) * RAD - Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  return at(Math.asin(Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(hour)) / RAD, Math.sin(hour) > 0);
}

/** 想看别的时刻：网址后面加 ?at=17:00，屋里的钟和天色都从那一刻开始走 */
export const shift = (m => (m ? (m[1] * 60 + +m[2]) * 6e4 - (Date.now() + EAST) % DAY : 0))(/[?&]at=(\d{1,2}):(\d\d)/.exec(location.search));
export const now = () => Date.now() + shift;
