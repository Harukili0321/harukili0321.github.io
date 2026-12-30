"""生成网站的字体。

用法: python tools/font.py          改了页面文字或 src/books.json 以后跑一次；第一次会下载几款开源字体，存在 tools/fonts/.cache
输出: src/fonts.css，和 public/fonts/ 里的
    display.woff2         得意黑：页面上用到的字。一打开就下载，所以要小
    display-books.woff2   得意黑：书名和作者。鼠标指到书架才会下
    display-neko.woff2    得意黑：猫娘的台词（src/neko-lines.js）里才有的字。她说到才下
    display-luck.woff2    得意黑：今日运势（src/luck.js）里才有的字。拆礼物盒的时候下；书架上的书名也会用到其中一些
    display-dark.woff2    得意黑：停电解谜（src/blackout*.js）里才有的字。门锁连着按了几下才下
    display-bread.woff2   得意黑：小游戏“面包夹”（public/works/bread/）自己用的字，写在那一页里，不进 fonts.css
    display-neon.woff2    得意黑：小游戏“接霓虹”（public/works/neon/）自己用的字，写在那一页里，不进 fonts.css
    display-games.woff2   得意黑：在屋里玩的小游戏（src/games/*.js）里才有的字。玩的时候才下
    display-fatfish.woff2 得意黑：小游戏“合成大肥鱼”那一页用到的字，只有那一页下载
    display-full.woff2    得意黑全字库：写了新字又没重跑时，浏览器自动来这里取，不会缺字，只是多下载 1 MB
    song.woff2            思源宋体：书脊和封面上的字
    song-notes.woff2      思源宋体：封底介绍里其余的字，书架画完以后才下
    slim.woff2 brush.woff2    站酷小薇体、马善政毛笔楷书：books.json 里 face 指定用它们的书名
    OFL.txt OFL-books.txt     许可证
都是 SIL OFL 1.1 授权。「Smiley」「得意黑」「Source」是保留名称，所以裁剪后的版本改名为 HK 开头。
"""
import io
import json
import pathlib
import re
import shutil
import tarfile
import urllib.request

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC, OUT, CACHE = ROOT / "tools/fonts", ROOT / "public/fonts", ROOT / "tools/fonts/.cache"
OUT.mkdir(parents=True, exist_ok=True)
MORE = {  # npm 上打包好的 Google Fonts
    "song": ("noto-serif-sc", "0.4.4", "700Bold/NotoSerifSC_700Bold.ttf"),
    "slim": ("zcool-xiaowei", "0.4.1", "400Regular/ZCOOLXiaoWei_400Regular.ttf"),
    "brush": ("ma-shan-zheng", "0.4.3", "400Regular/MaShanZheng_400Regular.ttf"),
}


def source(name):
    if name == "display":
        return SRC / "SmileySans-Oblique.ttf"
    pkg, ver, file = MORE[name]
    p = CACHE / f"{name}.ttf"
    if not p.exists():
        print("下载", pkg)
        CACHE.mkdir(exist_ok=True)
        with urllib.request.urlopen(f"https://registry.npmjs.org/@expo-google-fonts/{pkg}/-/{pkg}-{ver}.tgz") as r, tarfile.open(fileobj=io.BytesIO(r.read())) as t:
            p.write_bytes(t.extractfile(f"package/{file}").read())
    return p


def make(name, family, out, codes):
    font = TTFont(source(name), recalcTimestamp=False)
    opt = subset.Options(flavor="woff2", layout_features=["kern"], name_IDs=["*"], notdef_outline=True)
    s = subset.Subsetter(opt)
    s.populate(unicodes=codes or font.getBestCmap().keys())
    s.subset(font)
    for r in font["name"].names:
        if r.nameID in (1, 3, 4, 6, 16):
            r.string = family.replace(" ", "") if r.nameID == 6 else family
    subset.save_font(font, str(OUT / out), opt)
    print(out, len(font.getBestCmap()), "字", (OUT / out).stat().st_size // 1024, "KB")
    return set(font.getBestCmap())


def spans(codes):  # 连着的字合成一段
    r = []
    for c in sorted(codes):
        if r and c == r[-1][1] + 1:
            r[-1][1] = c
        else:
            r.append([c, c])
    return r


def css(family, out, r):
    span = ",".join(f"U+{a:X}" if a == b else f"U+{a:X}-{b:X}" for a, b in r)
    return f'@font-face {{ font-family: "{family}"; src: url("/fonts/{out}") format("woff2"); font-display: swap; unicode-range: {span}; }}'


DARK, LUCK, NEKO, GAMES = sorted((ROOT / "src").glob("blackout*.js")), [ROOT / "src/luck.js"], [ROOT / "src/neko-lines.js"], sorted((ROOT / "src/games").glob("*.js"))
pages = [ROOT / "index.html", ROOT / "gallery/index.html", *(p for p in (ROOT / "src").rglob("*.js") if p not in DARK + LUCK + NEKO + GAMES), *(ROOT / f"src/{n}.json" for n in ("channels", "projects", "captions", "songs"))]
read = lambda pages: "".join(re.sub(r"/\*.*?\*/|(?<![:\"'])//[^\n]*|<!--.*?-->", "", p.read_text(encoding="utf-8"), flags=re.S) for p in pages if p.exists())  # 注释里的字不算
shown = lambda c: c.isprintable() or c == "\u3000"  # noqa: E731  全角空格也得算：isprintable 不认它，漏掉的话浏览器会为了一个空格去下全字库
used = {ord(c) for c in read(pages) if shown(c)} | set(range(0x20, 0x7F))

need = {"song": "", "slim": "", "brush": "", "clean": ""}  # 每种字体要画哪些书名，和 src/shelf.js 里一致；作者都用宋体
notes = "0123456789 年首次出版约，。、：；！？“”《》"
for shelf in json.loads((ROOT / "src/books.json").read_text(encoding="utf-8")):
    for b in shelf["books"]:
        need[b.get("face") or shelf.get("face") or "song"] += b["title"]
        need["song"] += b["author"]
        notes += b.get("note", "")
code = lambda s: {ord(c) for c in s}  # noqa: E731
names = code("".join(need.values()))

rules = []
page = make("display", "HK Display", "display.woff2", used)
neko = make("display", "HK Display", "display-neko.woff2", {ord(c) for c in read(NEKO) if shown(c)} - page) - page
luck = make("display", "HK Display", "display-luck.woff2", {ord(c) for c in read(LUCK) if shown(c)} - page - neko) - page - neko   # 排在书名前面：这份小，看书架时多下它，比抽签时去下书名那份划算
books = make("display", "HK Display", "display-books.woff2", names - page - neko - luck) - page - neko - luck
dark = make("display", "HK Display", "display-dark.woff2", {ord(c) for c in read(DARK) if shown(c)} - page - neko - luck - books)
games = {ord(c) for c in read(GAMES) if shown(c)} - page - neko - luck - books - dark
games = make("display", "HK Display", "display-games.woff2", games) if games else games
make("display", "HK Display", "display-full.woff2", None)
have = spans(page | neko | luck | books | dark | games)
gaps = [[a + 1, b - 1] for (_, a), (b, _) in zip([[0, -1], *have], [*have, [0x110000, 0]]) if b - a > 1]
rules += [css("HK Display", f"display{n}.woff2", r) for n, r in (("", spans(page)), ("-neko", spans(neko)), ("-luck", spans(luck)), ("-books", spans(books)), ("-dark", spans(dark)), ("-games", spans(games)), ("-full", gaps)) if r]
song = make("song", "HK Song", "song.woff2", code(need["song"]) | set(range(0x20, 0x7F)))
more = make("song", "HK Song", "song-notes.woff2", code(notes) - song) - song
rules += [css("HK Song", "song.woff2", spans(song)), css("HK Song", "song-notes.woff2", spans(more))]
for k in ("slim", "brush"):
    rules.append(css(f"HK {k.capitalize()}", f"{k}.woff2", spans(make(k, f"HK {k.capitalize()}", f"{k}.woff2", code(need[k])))))
make("display", "HK Display", "display-bread.woff2", {ord(c) for c in read([ROOT / "public/works/bread/index.html"]) if shown(c)})
make("display", "HK Display", "display-neon.woff2", {ord(c) for c in read([ROOT / "public/works/neon/index.html"]) if shown(c)})
make("display", "HK Fish", "display-fatfish.woff2", {ord(c) for c in read([ROOT / "public/works/fatfish/index.html"]) if shown(c)} | set(range(0x20, 0x7F)))   # 单独的网页，自己用自己的，不进 fonts.css
(ROOT / "src/fonts.css").write_text("/* 由 tools/font.py 生成。同一个字体名分成几份，用到哪份里的字才下载哪份；范围不能重叠，否则全字库会被提前下载 */\n" + "\n".join(rules) + "\n", encoding="utf-8", newline="\n")

shutil.copy(SRC / "OFL.txt", OUT / "OFL.txt")
credit = [f"HK {k.capitalize()} ({k}*.woff2) is a subset of {n.getDebugName(1)}.\n{n.getDebugName(0)}" for k in MORE for n in [TTFont(source(k))["name"]]]
credit[0] = credit[0].rstrip(".") + ", with Reserved Font Name 'Source'."
licence = (SRC / "OFL.txt").read_text(encoding="utf-8")
(OUT / "OFL-books.txt").write_text("\n\n".join(credit) + "\n\n" + licence[licence.index("This Font Software"):], encoding="utf-8", newline="\n")
