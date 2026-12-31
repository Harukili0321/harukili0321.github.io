# harukili0321.github.io

我的个人网站：一间赛博朋克风格的小屋，窗外下着雨，天色跟着东京的日出日落变，可以原地转一整圈。桌上的带鱼屏能换台，做过的网页和小游戏都在“项目”频道里；图库是右边墙前的一排全息投影，点开会环绕在面前。书架上的书能抽出来看，屋里的东西大多点一下都有反应。

线上地址：<https://harukili0321.github.io/>

## 加图片、歌和网页

**在这台电脑上**：选中图片、歌、html 文件、网页文件夹或网址快捷方式（.url，可以一次选很多），右键，发送到，放到个人网站。浏览器会弹出一个小页面，看着缩略图起名字，网页还要选放进“项目”的哪一栏，点“公开发布”。传完小页面自己关掉，网站更新好了（一般一两分钟，GitHub 忙的时候要排队）弹一条系统通知，点它就能打开。中间这些是自动的：

- 图片：去掉拍摄地点、设备、提示词等附加信息，像素不变，进图库。每张都能点亮“仅自己可见”，锁好了再放上去，别人看不到（见下面）。
- 歌：去掉附加信息；无损或码率很高的转成 192k AAC，每首约 5 MB。音乐频道有了第一首歌才会出现。
- 歌的封面：先用文件里带的，再看旁边有没有同名的图或 `cover.jpg`，都没有就拿歌名、歌手和时长去 Apple Music、网易云、QQ 音乐的公开曲库里对，三样对得上才自动选用。不对就点旁边的候选，或者点加号自己选一张。
- 网页：检查有没有写进密钥，录一段 9 秒的预告，放进“项目”频道，左上角自动带“回到房间”。
- 网址：不搬内容，只录一段预告，在“项目”频道里放一个链接。打不开的不收；网页上写着公网 IP 的不录，那多半是这台电脑的。
- 提交、上传，直链放进剪贴板。

传过的图片和歌再发一次不会重复上传，只用来改名字、换封面、把图锁起来或者重新公开；发过的网址再发一次，只改名字、换一栏，不重录预告；想重录，先删掉 `public/clips/` 里那一份。

右键里没有这一项就运行一次 `node tools/add.mjs --menu on`，`off` 去掉。脚本里用：`node tools/add.mjs --yes --names "名字1|歌名/歌手" 照片.jpg 歌.mp3`，网页和网址加 `--to 小游戏` 选放进哪一栏，加 `--mine` 这次的图都仅自己可见，加 `--no-push` 只放进仓库。加歌要用到 ffmpeg。

**在手机或别的电脑上**：打开 <https://github.com/Harukili0321/harukili0321.github.io/upload/main/public/img>，把图拖进去，点 Commit changes；歌放到 [public/music](https://github.com/Harukili0321/harukili0321.github.io/upload/main/public/music)，文件名写成“歌手 - 歌名.mp3”。这条路不会清掉照片里的拍摄地点，手机照片先处理一下；放上去的都是公开的，锁不了。

其他要知道的：

- 图片直链是 `https://harukili0321.github.io/img/<文件名>`，打开图库后每张图也有“复制链接”按钮。改名字不影响链接，改文件名或删除文件，旧链接就失效。
- 房间里的投影、显示器里的胶片和图库页会自动出现新图，新传的排在最前。
- 白底的图会抠成透明底来投影，人物直接浮在空中。发布的小页面上能选用抠好的还是原图；带大段黑字的、只有白边框的、好几幅拼在一起的设定稿默认用原图，会动的 GIF 也不抠。抠好的存在 `public/holo/<文件名>.webp`，自己抠的放进去也行；选了用原图的记在 `src/plain.json`。
- 抠图时边缘按颜色定；哪些白是背景、哪些是白衣服白头发，先看颜色，再由两个专认动漫角色的模型来分：[ToonOut](https://huggingface.co/joelseytre/toonout) 认得出头发和手臂间的小缝，[anime-seg](https://huggingface.co/skytnt/anime-seg) 不会把白花边当成背景。模型只装在本机的 `tools/.cutout`，每次用要先装载十几秒；换电脑后运行一次 `node tools/cutout.js --install`（约 700 MB）。没装也能抠，只是头发缝里的小块白底会留下。
- 哪一块分错了可以重抠：`node tools/cutout.js public/img/图.jpg --out public/holo --also 0.19,0.77`。`--also` 指的那块白要抠掉，`--keep` 指的那块要留着，两个数是从左、从上数的比例，可以写好几个。
- 图片标题在 `src/captions.json`，歌名、歌手和播放顺序在 `src/songs.json`，频道的名字和顺序在 `src/channels.json`，“项目”频道里的东西在 `src/projects.json`（见下面）。封面是和歌同名的 `.webp`，自己换也行。
- 仓库和网站都是公开的，删掉的东西在历史里也翻得到。不想让别人看到的图，第一次发就点亮“仅自己可见”；歌要是自己的，或者对方允许公开放的。

## 仅自己可见的图

发布的小页面上，每张图的名字下面都有“仅自己可见”，点亮就锁起来。已经在网站上的图，再发一次就能改：锁起来，或者重新公开。

- 只有认得你的浏览器看得到，和猫娘认主人用同一把钥匙（见“猫娘”）。换了设备，先打开私密仓库里的链接认一次。想看别人看到的样子，网址加 `?guest`。
- 名字旁边有一把锁的就是。它没有直链，所以不能复制链接，下载原图照旧。
- 以前公开过的图，锁起来以后，仓库的历史里还翻得到。印在屋里摆设上的那几张锁不了。
- 原图、缩略图、抠好的图、连同名字，都锁成 `public/mine/` 里的小文件，名单是 `list.bin`。别人只看得出有几个、各多大。别手动删改，要动就用发布工具。
- 上锁要用到钥匙：私密仓库得放在这个文件夹旁边，没有的话小页面上不出现这个选项。换钥匙在私密仓库里运行 `node lock.mjs --new-key`，这些图会一起换成新锁。
- 上锁在 `tools/mine.js`，浏览器里开锁在 `src/pictures.js`。

## 项目频道

显示器左边是几栏的名字，右边是这一栏的项目：选中的那条展开放预告，再点一下打开。都写在 `src/projects.json`，一栏一段，一个项目一条，换顺序、换栏、加一栏，改这个文件就行。空着的栏不显示，一栏放十来个还看得清。

```json
{ "id": "egress", "title": "IP 测评", "href": "egress-observatory/", "clip": "clips/egress", "holo": "globe" }
```

- `href` 写网站里的路径，网页就盖在房间上面打开，歌不会断；写完整网址，就开新标签页，名字后面会多一个箭头。同一个账号下别的仓库发布的网页（比如 IP 测评）也算网站里的路径，“回到房间”会自动加上。本地预览时那一个去线上取，写在 `vite.config.js` 的 `proxy`。
- `clip` 是预告和封面：`public/clips/<名字>.mp4`（1280x540，不带声音）和同名 `.webp`，不满意就自己换。一栏里项目多的时候两边会裁掉，主角放在正中间，左下角留给名字；封面的主角不在正中间，就写 `"at": 0.34`，从左边数到它的比例。
- `holo` 是显示器上方的全息图：写封面路径就投封面，也可以在 `src/hologram.js` 里做专属的。
- 要在屋里玩的小游戏不写 `href`，写 `"play": "名字"`，代码是 `src/games/名字.js`，默认导出一个类：`start()` 开始，`stop()` 把屋里恢复原样，别的写法在 `src/main.js` 的 `play` 上面。代码选中了才下载；玩的时候按 Esc、点“回到房间”、后退都是退出。没有 3D 的设备上不列出来。写了新字也要跑 `python tools/font.py`，这些字单独一份，不拖慢首屏。
- “回到房间”默认一直显示，会自己避开网页的按钮。只想在某个状态下显示，就写 `"back": "CSS 选择器"`，选得到元素时才出现。
- 每个项目有自己的链接：`https://harukili0321.github.io/#projects/egress`，打开就选中它。
- “面包夹”是一个网页，`public/works/bread/index.html`：谁能夹、谁不能夹写在脚本开头的 `WHO`，越来越快的节奏在 `HARD`。图是 `python tools/bread.py` 从图库抠好的图里裁出来另存的，图库删了原图也不影响；加人先改那个脚本里的 `WHO`。改了字跑一次 `python tools/font.py`。
- “接霓虹”是一个网页，`public/works/neon/index.html`：牌子几乘几在 `X`、`Y`，怎么长出来在 `grow`，颜色在 `HUES`，到头亮起来的小图案在 `ICONS`。每天那张由东京的日期算出来，改了 `X`、`Y` 或 `grow`，把 `SAVE` 加一，旧进度作废。改了字跑一次 `python tools/font.py`。
- “插书”（`src/games/shelve.js`）的题目就是 `src/books.json` 里的书：`year` 写成数字的才考，加了引号的不考；年份说法不一的列在文件开头的 `SKIP` 里，也不考。
- “哪里变了”（`src/games/spot.js`）能变的东西都在 `all` 里，一样一条：第几档才出来、点到什么算对、怎么变过去和变回来。第几轮换档、几颗心在文件开头。平时会自己变的东西（灯的颜色、主页的轮播、猫娘站的位置），玩的时候要先定住，不然会冤枉人。
- “合成大肥鱼”是一个网页，`public/works/fatfish/index.html`：十级各多大写在脚本开头的 `R`，每级的样子在 `ICON`、`BASE`、`RIM`，手里会来前几级在 `pick`。头像和背景是 `python tools/fatfish.py` 从图库抠好的图和窗外夜景里裁出来另存的。改了字跑一次 `python tools/font.py`，它自己有一份小字体，不占首屏。
- “泡面三分钟”（`src/games/ramen.js`）有几档、各多少秒，写在开头的 `CUPS`；泡到几成算还硬着、几成算坨了，在 `src/games/ramen/bowl.js` 的 `feel`。盖子、面和溢出来的汤都是现画的，没有图片。
- “叠橘子”（`src/games/orange.js`）的手感都在文件开头：橘子多大、每五个缩多少在 `SIZE`、`SHRINK`，摆多宽、多快在 `SWING`、`pace`，偏多少会滑下去在 `HOLD`，歪多少全倒在 `LEAN`、`FALL`；耳朵多久抖一次、预兆多长在 `twitch`。橘子是现场画的，没有图片。
- “雨滴赛跑”（`src/games/rain.js`）里雨滴滑多快、吃多少水、怎么并成一滴，都在 `src/games/rain/sim.js`。改完跑一次 `node tools/rain-odds.mjs`：它跑一千场，不擦玻璃的时候五滴的赢面都该在 15% 到 25%。
- “敲键盘”（`src/games/keys.js`）只读排好的谱面：和歌同名，`public/music/<歌>.json`。现在只有 Sakura Tears 的轻松一档，重新排运行 `node tools/chart.mjs sakura-tears`，要用到 ffmpeg；后面加 `--click 试听.wav`，会另外合一份落点带“嗒”声的歌，用耳朵核对。中途忽快忽慢的歌排不了，会说明原因，不写文件。多密写在 `tools/chart.mjs` 的 `LEVELS`，差多少算“准”、几秒落到底写在 `keys.js` 开头。成绩和“对拍”量出来的延迟都只记在浏览器里。

## 放歌

- 进网站随机放一首。浏览器不许没点过的网页自己出声，所以多半要等第一次点击或按键才响。
- 播放方式有随机播放、列表循环、单曲循环，音量管歌和雨声，两样都记在浏览器里。显示器上、左下角和右上角都能调，键盘按 `-` `=` 调音量，`M` 静音，空格暂停。
- 超过七首，显示器上的歌单就能滚：鼠标指着歌单转滚轮，或者按住歌单上下拖，手机上也是上下拖。指着别处，滚轮照旧是缩放画面。换到一首不在眼前的歌，歌单会自己滚过去。
- 从“项目”里打开网站自己的网页时，网页是盖在房间上面的（`src/main.js` 里的 `open`），房间和歌都留着，所以音乐不断，回来也不用重新加载。直接输网址打开的网页没有这一层。

## 换书架上的书

书都写在 `src/books.json`，一层一段，一本一行，从左往右排：

```json
{ "title": "挪威的森林", "author": "村上春树", "year": 1987, "art": "trees", "note": "封底上的一两句介绍" }
```

- 书脊、封面、封底都是网页现场画的，不用准备图片。`art` 是图案，可选的在 `src/jacket.js` 的 `ART` 里，名字就是画的东西。
- `face` 是书名的字体：不写是宋体，`slim` 小薇体，`brush` 毛笔字，`clean` 得意黑。写在一层上，整层都用。
- `year` 是首次出版的年份。只知道写成的年份，就加引号写，比如 `"1598"`、`"约1008"`，封底上不会说成“首次出版”。
- `volumes` 是一套有几本，会连着排。
- 每层放几本、每本多厚多高，跟着房间的模型走。写少了会从头再排一遍，写多了后面的放不下。
- 每本书有自己的链接：`https://harukili0321.github.io/#shelf/挪威的森林`，打开就是抽出来的样子。
- 改完跑一次 `python tools/font.py`。不跑也不会缺字，只是第一次看书架要多下载 1 MB。

## 白天和晚上

屋里的钟走东京时间，天色也按东京现在太阳有多高来定：夜里、清晨、白天、傍晚连着变，冬天天黑得早。会跟着变的有窗外的城市、照进屋里的光、显示器主页的天空，还有开场的海报。傍晚太阳从窗口斜射进来，落在桌面和床上。

想马上看别的时刻，网址后面加 `?at=17:00`，屋里的钟和天色都从那一刻开始走。

- 太阳的高度在 `src/sun.js` 里算，每个高度是什么颜色、多亮写在 `src/sky.js`，一行一个时刻，改完刷新就能看到。
- 主页天空的四种颜色在 `src/screen.js` 的 `AIR`。
- 夜里不会下载白天的光，不多花流量。

## 屋里的东西

点了有什么反应写在 `src/toys.js`，每样东西一条：`TAPS` 是点了以后做什么，`MOVES` 是怎么晃，`LAMPS` 是能关的灯。画在底图里的东西想让它晃，先在 `room/props.py` 的 `SWAY` 里登记，再渲染一遍 `props`（见下面），网页才知道它的轮廓和它背后是什么样，晃的时候不会把后面的墙一起拉歪。掌机、地球仪、扫地机器人这些要现场画的在 `src/gadgets.js`。

图库那面墙前的礼物盒，拆开是今日运势和人品（0 到 100）：一天一签，跟着屋里的钟在东京零点换，同一台设备当天再拆还是那张。签文、宜忌、每种签多容易抽到、人品从几到几、配哪几张图，都在 `src/luck.js`；配图用的是图库里抠好的图，图删掉了会自己换一张。改了字跑一次 `python tools/font.py`。

## 图片加速和留言板（AWS）

两个地址写在 `src/aws.js` 开头：`CDN` 是 CloudFront 的域名，`API` 是 Lambda 的 Function URL。也可以用环境变量 `VITE_MEDIA_CDN`、`VITE_API_BASE` 覆盖。

- 填了 `CDN`：图库的图、抠图、歌和封面（`/img/`、`/holo/`、`/music/` 下的）从 CDN 取，取不到自动换回本站；连着失败三次，后面的都直接走本站。本地开发照旧从本站取，`VITE_MEDIA_CDN_DEV=1` 时也走 CDN。复制出去的直链和“下载原图”还是本站地址。
- CDN 要回跨域头（`Access-Control-Allow-Origin`）：显示器和投影要把图画进画布再传给显卡，歌接了频谱分析，CDN 不回这个头的话它们都会退回本站去取，CDN 就白配了。
- 填了 `API`：右上角出现“留言”，访客数、点赞和留言存在 DynamoDB 的 `harukili-site-data` 表里。Function URL 要开 CORS，允许 `https://harukili0321.github.io`，本地预览再加上 `http://127.0.0.1:5188`、`http://127.0.0.1:5189`。
- 没填 `API` 时“留言”不出现，也不发请求。
- 在本机看（`127.0.0.1`、`localhost`）时不连真的后端，免得把自己算进访客数：开发版用假数据，刷新就没了；打包后的预览不出现“留言”，网址加 `?demo-guestbook` 才有。要连真的，设 `VITE_API_BASE` 再启动。
- 一台设备只能点一次赞，两条留言之间要隔 15 秒，留言的时间按东京时间显示。

## 本地缓存

来过的人再打开网站，图、字体和脚本直接从自己的浏览器里取，只问 GitHub 网页有没有更新。发布了新版，只下变过的文件；断了网也能打开上次看过的样子。怎么存、怎么取在 `src/sw.js`，打包的一半在 `tools/cache.js`。

- 打包时给每个文件的内容算一个指纹，写成清单 `assets/files-*.json`。浏览器按指纹存、按指纹取，内容对不上就不存，所以不会拿旧图配新网页。平时发布不用管它。
- 歌、视频、`works` 里的网页、别的仓库的网页、仅自己可见的图都不存，和以前一样。填了 `CDN` 以后，走 CDN 的图也不归它管。
- 网页超过 3 秒还没来，就先用上次的；新的到了会存下来，下次打开就是它。
- 新加了放图片的文件夹，要写进 `tools/cache.js` 的 `DIRS`。忘了写也能用，只是不会存。
- `npm run dev` 没有这一层，打包后的预览有。
- 要停用：把 `tools/cache.js` 里的 `ON` 改成 `false` 再发布，来过的人下次打开时会自动清干净。别直接删掉 `sw.js`，那样他们的浏览器会一直留着旧的。

## 本地运行

```bash
npm install
npm run dev
```

标题用的得意黑只打包了网站用到的字，别的字会自动改从完整字库取。加了很多新文字的话，跑一次 `python tools/font.py` 重新裁剪，打开会快一点。书架上另外几种字体的原件第一次跑时会自动下载。

## 房间是怎么做的

房间和窗外的城市用 Blender 脚本建模（`room/`）。镜头站在屋子中间，朝前、后、左、右、上、下各渲染一张底图；六组光（环境、霓虹、显示器、全息、机箱 RGB、图库投影）分开渲染，再由网页按实时亮度和颜色叠加，所以换台时整间屋子的光会跟着变。底图按渲染时的机位投影回简模上，镜头移动时有真实的前后遮挡。

| 文件 | 内容 |
| --- | --- |
| `kit.py` | 建模工具、材质、灯 |
| `front.py` `right.py` `back.py` `left.py` `shell.py` | 四面墙，地面和天花板 |
| `city.py` | 窗外的城市 |
| `render_room.py` `pack.py` | 出图、打包成网页要的文件 |
| `day.py` `pack_day.py` | 白天的光：窗外的天光、傍晚斜射进来的太阳，还有六边形灯落在墙上的光；出图、打包 |
| `cutouts.py` | 把白底角色图抠成透明底，给桌上的灯牌和全息图用 |
| `props.py` `pack_props.py` | 会晃的东西有哪些、各由哪些零件组成；把它们的轮廓和背后的样子拼成两张图 |
| `spots.py` | 把建模脚本再走一遍，记下每本书和能点的东西在哪儿、吊兰每片叶子的形状，再从底图里反推书脊上的光 |

重新渲染要有 Blender 4.5 和一张 NVIDIA 显卡：

```bash
python room/city_textures.py && python room/prop_textures.py && python room/wall_textures.py && python room/cutouts.py
blender -b --factory-startup -P room/back.py -- soft      # 模拟被子和枕头，约 1 分钟
blender -b --factory-startup -P room/city.py -- final
for f in front fg right back left up down; do
  blender -b --factory-startup -P room/render_room.py -- face $f 320
done
blender -b --factory-startup -P room/render_room.py -- clean vine 320   # 书架上那盆吊兰背后的样子：它单独一层，晃起来不带着后面的东西
blender -b --factory-startup -P room/render_room.py -- proxy
blender -b --factory-startup -P room/render_room.py -- props 320        # 会晃的东西各自的轮廓和背后的样子，约 3 分钟
python room/pack.py
blender -b --factory-startup -P room/city.py -- final day       # 白天的城市
for f in front fg right back left up down vine props; do
  blender -b --factory-startup -P room/day.py -- $f 256         # 白天的光
done
python room/pack_day.py     # 要在 pack.py 后面跑，它会往位置表里补几个数
python room/pack_props.py   # 也会改位置表，放在最后
python room/spots.py        # 不用显卡，要先 pip install numpy scipy pillow mathutils
node tools/poster.mjs       # 重拍四个时段的开场海报
```

全部重渲约 80 分钟，其中白天的光约 15 分钟。底图打包成三套：`lo` 给手机，`hi` 是电脑上先看到的，`max` 是渲染原尺寸。显卡够好、没开省流量的时候，进屋以后在后台逐面换成 `max`，凑近看才清楚；`hi` 要等它下完才能进屋，别再加大。

只想看看效果时用 `preview`，十秒出一张，参数说明在 `render_room.py` 开头。

墙上霓虹灯牌的图案和颜色都在 `src/sign.json`，一行一根灯管：前面是形状（SVG 路径，100 格宽、456 格高），后面是颜色。只改颜色，刷新就能看到，照在墙上的光也跟着变；改了形状要重新渲染：上面的 `render_room.py` 只跑 `face front`、`face fg`、`proxy`，`day.py` 只跑 `front`、`fg`，然后 `python room/pack.py only=front,fg`、`python room/pack_day.py only=front,fg`，再跑 `spots.py` 和 `tools/poster.mjs`，一共约 25 分钟。

只改窗外的城市（楼、招牌），屋里不用重渲：跑上面两条 `city.py`，然后 `python room/pack.py only=city`、`python room/pack_day.py only=city`，再跑 `tools/poster.mjs`，约 10 分钟。

贴图里的字体要先放进 `room/.build/fonts/`：Michroma、ZCOOL QingKe HuangYou、ZCOOL KuaiLe、ZCOOL XiaoWei、Ma Shan Zheng 来自 Google Fonts；`Smiley.ttf` 就是 `tools/fonts/SmileySans-Oblique.ttf`。

`tools/split_puzzle.py` 把拼图的单文件离线版拆成按需加载的目录。

## 猫娘

她住在屋里，你往哪儿看她就在哪儿：桌前趴在机箱上，图库左边招招手、再抱着自己的尾巴待着，右边背着手站着，书架边看书，背后的床上睡觉；窗口窄的时候趴在显示器上沿。她的头和眼睛跟着鼠标走，蹭她的头会眯起眼，点她会说话，连着戳会生气。屋里有动静她都知道：换台时扭头去看显示器，鼠标指着墙上的画，她就转过身去一起看，凑近看书的她，她就从书后面偷看你；打雷、关灯、换歌、敲键盘，也各有反应。没人理的时候自己找事做：托腮、点着下巴挑画、叉腰、比耶、哼歌，困了就打瞌睡。

手碰到哪儿都有回应：划过头发、尾巴、发夹的挂坠会带起来，凑近一只耳朵那只就往外躲，点鼻子会愣一下、有时打个喷嚏，戳脸颊会眯起那边的眼睛，拨呆毛、碰发夹、和举着的手击掌也各有反应。鼠标在她旁边来回晃，她当成逗猫棒，先盯住、压低身子扭两下，再扑上来抓。打雷、关灯、尾巴被抓，尾巴会炸毛。放着歌她会戴上耳机，屋里暗了瞳孔会放大。

| 文件 | 内容 |
| --- | --- |
| `src/neko-mind.js` | 什么时候做什么：屋里出了什么事，配哪种表情、动作、姿势、哪一组话，在 `REACT`；闲着时做什么在 `ACTS` |
| `src/neko-face.js` | 每种表情由哪种眼睛、眉毛、嘴拼成，说话时嘴怎么动 |
| `src/neko-moves.js` | 点头、歪头、蹦一下这些小动作 |
| `src/neko-pops.js` | 身边冒出来的问号、爱心、爪印 |
| `src/neko-spots.js` | 她待的几处地方，每处有哪些姿势，灯怎么照她 |
| `src/neko-touch.js` | 手碰到她哪儿、怎么动：划头发、躲耳朵、逗猫 |
| `src/neko-lines.js` | 对来客说的话 |
| `src/neko-temper.js` | 认主人，对来客和主人的两副脾气 |
| `src/neko-doll.js` | 拆成一层层的身子怎么动 |
| `src/neko.js` | 把上面这些合起来，画进屋里 |

改的时候要知道的：

- **台词**在 `src/neko-lines.js`，按什么时候说来分组，`{h}` 是几点，`{n}` 是看了几张图。句尾少用句号，换成～、♪ 或颜文字；颜文字只用气泡字体（得意黑）里有的字符，说的时候整个一起冒出来，嘴不念它。一句别超过 20 个字宽，小屏手机上会在标点后面断成两行。写了新字跑一次 `python tools/font.py`。
- **加一种表情**：在 `src/neko-face.js` 的 `FACES` 里照着写一条，再到 `src/neko-mind.js` 写上什么时候用。平时是圆眼睛加小 w 嘴，开心是圆眼睛加张嘴露虎牙，别的都从这两张变。哪个姿势平时不用这张脸，就在 `src/neko-spots.js` 给它写 `rest`，抱尾巴那张就是。
- **每个姿势两张图**：`public/neko/<姿势>-doll` 是身子的零件，`<姿势>-bits` 是五官，各存 AVIF 和 WebP 两份。零件在图里的哪儿记在 `src/neko-art.json`，关节和骨头在 `src/neko-rigs.json`。这几样都由拆图的工具生成，别手改；拆图的工具和原画不在这个仓库里。身子一样、只换手臂的姿势（叉腰、比耶、托腮……）共用一套图：换上的手臂也在这套图里，名字带着姿势（`hips:armL`），原来的哪几条手臂要收起来，写在 `neko-rigs.json` 的 `sets` 里。耳机（`phones`）和炸毛的尾巴（`puff`）也是套图里的一层，用到时才显出来；看书的几张和床上那张没有耳机，抱尾巴和床上那张没有炸毛的尾巴。
- **图不小，所有姿势约 6 MB。** 进屋只等眼前那个姿势；其余的，电脑上在后台慢慢下，手机走到哪儿下到哪儿，走远了就从显存里放掉。
- 她认得主人。来客摸头，她头两回会躲，也没有爱心；主人一来她就高兴，会说多久没见、墙上多了几张图，说的话也不一样。对来客说的话在 `src/neko-lines.js`，两副脾气在 `src/neko-temper.js`，对主人说的话锁在 `public/me.bin` 里，原文在私密仓库。
- 怎么认的：浏览器里有钥匙、打得开 `public/me.bin`，来的就是主人（`src/me.js`）。钥匙不在这个仓库里。主人想看来客看到的样子，网址加 `?guest`；让一台设备忘掉主人，打开 `/#me=off`；本地预览时打开 `/me` 就是主人。
- 她是平面的画，拆成五六十层：刘海、鬓发、五官、手臂、裙摆各是一层，只转、只挪，头发和尾巴顺着自己的骨头弯，从不拉伸；转头时前后几层错开一点，看着就有厚薄。整片前发（刘海、鬓发、头顶、耳机）共用一个按位置算的位移（`neko-doll.js` 的 `field`），相邻两缕在交界处挪得一样多，发丝才不会断开；发夹、挂坠、呆毛钉在上面。零件先叠成一张透明的图，再立在屋里打光：屋里的灯给整张画染色，再朝着灯描一道亮边，所以换台、关霓虹、换机箱灯色都会照到她身上；窗外的天光和傍晚的太阳也一样，跟着天色变。

## 雨夜来客

窗外吊着一块搁板，流浪猫从后面探出头，头上冒出它想要的东西：罐头、纸箱、关灯、换歌。点画着同一个小图的按钮，它就跳上来，在取景框里拍一张进相册，集齐四只相册自己翻开。

没点开游戏的时候不提要求：窗台上放着什么、屋里放没放歌、是不是傍晚，合它意的就自己来，点它也能拍。放过东西的人下次进屋也看得到。存档只在浏览器里。

| 文件 | 内容 |
| --- | --- |
| `src/games/cats.js` | 画进窗外、眨眼和抖耳朵、按钮、泡泡、取景框、相册。猫的名字也在这里 |
| `src/games/cats/come.js` | 谁在什么时候来、想要什么、待多久，离开以后补几只。开着游戏和没开着是两套 |
| `src/games/cats/art.js` | 雨棚、罐头、纸箱、四只猫、爪印、照片、按钮上的小图，全是现画的 |

- **加一只猫要改三处**：`come.js` 的 `CATS`（想要什么、什么时候肯来）、`art.js` 的 `LOOKS` 和 `FEET`（长相、爪子多大），`cats.js` 的 `NAMES`。爪印走哪条路在 `PATHS`，一只一条。
- **别只靠字来教。** 泡泡、按钮、相册里没拍到的那几格用的是同一个小图（`art.js` 的 `HINTS`），一张都没拍过的人，该点的按钮会自己晃。
- **界面上的字都写在 `cats.js` 里。** `python tools/font.py` 只从 `src/games/` 最外面一层的 `.js` 里取这个游戏的字。
- **搁板的位置别往右挪。** 右边在手机上会被猫娘挡住，往下会被显示器上的灯条挡住，往左会撞上全息图（玩的时候全息图是收起来的）。

## 屋里的小游戏

屋里藏着一个解谜小游戏。怎么进去、每一关怎么解，都不写在这里，提交说明里也别写。它的代码、图和字，找到入口的人才会下载。

| 文件 | 内容 |
| --- | --- |
| `src/blackout.js` | 谜题，从上到下就是玩的顺序 |
| `src/blackout-base.js` | 停电以后的屋子：断电和复原、手电和小灯、物品栏、凑近看、展开的纸、存档，还有她站在哪儿、怎么说话 |
| `src/blackout-den.js` | 暗室。东西的位置在 `src/den.json`，由 `room/den.py` 算出来 |
| `src/blackout-pc.js` | 桌上那台电脑里的画面 |
| `src/blackout-lines.js` | 台词，和屏幕上、纸上的字 |
| `src/blackout-art.js` | 现画的东西：信、贴纸、海报、照片的边框 |
| `src/blackout.css` | 物品栏、字幕、展开的纸 |

改的时候要知道的：

- **台词不能替她改。** `src/blackout-lines.js` 里的 `LINES` 全是猫娘自己写的，要换就请她重写。`LETTER` 和 `PROOF` 是物业的信，可以改，改之前先看上面的注释：信撕成了两半，哪个字在哪一半都有用处。
- **流程改了，存档版本要加一。** 关卡的先后、存档里记的东西变了，就把 `src/blackout-base.js` 里的 `VERSION` 加一，旧进度作废，玩家从头来。只改画面、手感和字，不用加。
- **进去那一下不能没反应。** 东西还没下完、网断了一下，都先给反应再等；网页开着的时候网站更新过，要用的旧文件没了，就刷新一次接着进。玩过的人，以后进屋会在后台先备好。见 `src/main.js` 里的 `insist`、`renew` 和 `blackout`，在屋里玩的小游戏也用这一套。
- **写了新字，跑一次 `python tools/font.py`。** 小游戏才有的字单独在 `display-dark.woff2` 里。忘了跑也不会缺字，但玩到那儿会多下载 1.1 MB 的全字库。
- **新建的贴图要能收走。** 挂在 `group` 里的和暗室里的，退出时会自动从显存里放掉；别处用的（比如窗外广告牌上那张），加进 `this.extra`。
- **两种屏幕都要看。** 竖着的手机画面窄，她、显示器和展开的纸都有单独的摆法。
- **她在这里的两张立绘没有拆层。** `public/neko/` 里的 `yan` 和 `yanlit`，整张铺在网格上动，用 `python tools/neko.py 立绘.png 名字` 打包，怎么摆见文件开头。平时的屋子用不到，清理旧图时别当成没用的删掉。

图由 `room/` 里的四个脚本出，要用的环境和渲染房间时一样（见上面“房间是怎么做的”）：

| 脚本 | 画什么 |
| --- | --- |
| `den_textures.py` | 暗室墙上的拍立得、刻痕和抓痕；也切出点开看的那十二张小照片（`public/blackout/snap/`） |
| `den.py` | 暗室的六个面（`public/blackout/den/`），顺带把里面东西的位置写进 `src/den.json` |
| `plush.py` | 玩偶：贴近的脸、坐在凳子上、骑着机器人的两种表情，还有空凳子（`public/blackout/plush-*.webp`） |
| `blackout.py` | 物品栏里的图标（`public/blackout/*.webp`） |

```bash
python room/den_textures.py 照片文件夹      # 里面放 snapsA.png、snapsB.png，每张三列两行，中间留白缝。要先跑，暗室用得着
blender -b --factory-startup -P room/den.py -- face front,right,back,left,up,down 200      # 约 3 分钟
python room/den.py                          # 压成网页要的文件
blender -b --factory-startup -P room/plush.py -- 180         # 只画几张就加 only=face,stool
python room/plush.py
python room/blackout.py paint               # 先画便签
blender -b --factory-startup -P room/blackout.py -- 96       # 只画几样就加 only=torch,ram
python room/blackout.py
```

命令末尾的数是采样，越大越干净、越慢。每个脚本开头还写着别的用法。监控画面、照片和合照（`feed*`、`day*`、`hall`、`pair`、`duo`）是另外合成的，这几个脚本出不了。

## 授权

页面字体裁剪自[得意黑](https://github.com/atelier-anchor/smiley-sans)，书架上的字还用了[思源宋体](https://fonts.google.com/noto/specimen/Noto+Serif+SC)、[站酷小薇体](https://fonts.google.com/specimen/ZCOOL+XiaoWei)和[马善政毛笔楷书](https://fonts.google.com/specimen/Ma+Shan+Zheng)。都是 SIL OFL 1.1，许可证在 `public/fonts/` 的 `OFL.txt` 和 `OFL-books.txt`。

书架上的书名、作者和年份都是真的，封面是自己画的图案，和原书的封面没有关系。
