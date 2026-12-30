// 项目频道里有什么：分几栏，每栏几个项目，都写在 projects.json 里
import list from "./projects.json";

export const groups = list.filter(g => g.items.length); // 空着的栏不显示
/** 所有项目排成一长条。group：在第几栏。out：别的网站，开新标签页；自己网站上的盖在房间上面打开；写了 play 的就在屋里玩，没有网页 */
export const projects = groups.flatMap((g, group) => g.items.map(p => { const out = /^https?:/.test(p.href); return { ...p, group, out, url: out ? p.href : "/" + (p.play ? "#projects/" + p.id : p.href) }; }));
