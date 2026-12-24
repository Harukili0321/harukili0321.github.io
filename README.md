# harukili0321.github.io

我的个人网站：一间赛博朋克风格的雨夜小屋，可以原地转一整圈。桌上的带鱼屏一个频道放一个网页，图库是右边墙前的一排全息投影，点开会环绕在面前。

线上地址：<https://harukili0321.github.io/>

## 加图片、歌和网页

**在这台电脑上**：选中图片、歌、html 文件或网页文件夹（可以一次选很多），右键，发送到，放到个人网站。浏览器会弹出一个小页面，看着缩略图起名字，点“公开发布”。之后全自动：

- 图片：去掉拍摄地点、设备、提示词等附加信息，像素不变，进图库。
- 歌：去掉附加信息，封面单独存；无损或码率很高的转成 192k AAC，每首约 5 MB。音乐频道有了第一首歌才会出现。
- 网页：检查有没有写进密钥，录一段 9 秒的预告，加成一个新频道，左上角自动带“回到房间”。
- 提交、上传，等网站更新好（一两分钟），直链放进剪贴板。

传过的图片和歌再发一次不会重复上传，只用来改名字。

右键里没有这一项就运行一次 `node tools/add.mjs --menu on`，`off` 去掉。脚本里用：`node tools/add.mjs --yes --names "名字1|歌名/歌手" 照片.jpg 歌.mp3`，加 `--no-push` 只放进仓库。加歌要用到 ffmpeg。

**在手机或别的电脑上**：打开 <https://github.com/Harukili0321/harukili0321.github.io/upload/main/public/img>，把图拖进去，点 Commit changes；歌放到 [public/music](https://github.com/Harukili0321/harukili0321.github.io/upload/main/public/music)，文件名写成“歌手 - 歌名.mp3”。这条路不会清掉照片里的拍摄地点，手机照片先处理一下。

其他要知道的：

- 图片直链是 `https://harukili0321.github.io/img/<文件名>`，打开图库后每张图也有“复制链接”按钮。改名字不影响链接，改文件名或删除文件，旧链接就失效。
- 房间里的投影、显示器里的胶片和图库页会自动出现新图，新传的排在最前。
- 白底的图会自动抠成透明底来投影。觉得抠得不干净，就把自己抠好的放到 `public/holo/<文件名>.webp`。
- 图片标题在 `src/captions.json`，歌名、歌手和播放顺序在 `src/songs.json`，频道的名字和顺序在 `src/channels.json`。封面是和歌同名的 `.webp`，自己换也行。
- 预告不满意就自己换：`public/clips/<频道>.mp4`（1280x540，不带声音）和同名封面 `.webp`。`holo` 是显示器上方的全息图：写封面路径就投封面，也可以在 `src/hologram.js` 里做专属的。
- 网页的“回到房间”默认一直显示，会自己避开网页的按钮。只想在某个状态下显示，就在频道里写 `"back": "CSS 选择器"`，选得到元素时才出现。
- 仓库和网站都是公开的，删掉的东西在历史里也翻得到。别放私密内容；歌要是自己的，或者对方允许公开放的。

## 本地运行

```bash
npm install
npm run dev
```

标题用的得意黑只打包了网站用到的字，别的字会自动改从完整字库取。加了很多新文字的话，跑一次 `python tools/font.py` 重新裁剪，打开会快一点。

## 房间是怎么做的

房间和窗外的城市用 Blender 脚本建模（`room/`）。镜头站在屋子中间，朝前、后、左、右、上、下各渲染一张底图；六组光（环境、霓虹、显示器、全息、机箱 RGB、图库投影）分开渲染，再由网页按实时亮度和颜色叠加，所以换台时整间屋子的光会跟着变。底图按渲染时的机位投影回简模上，镜头移动时有真实的前后遮挡。

| 文件 | 内容 |
| --- | --- |
| `kit.py` | 建模工具、材质、灯 |
| `front.py` `right.py` `back.py` `left.py` `shell.py` | 四面墙，地面和天花板 |
| `city.py` | 窗外的城市 |
| `render_room.py` `pack.py` | 出图、打包成网页要的文件 |
| `cutouts.py` | 把白底角色图抠成透明底，给桌上的灯牌和全息图用 |

重新渲染要有 Blender 4.5 和一张 NVIDIA 显卡：

```bash
python room/city_textures.py && python room/prop_textures.py && python room/wall_textures.py && python room/cutouts.py
blender -b --factory-startup -P room/back.py -- soft      # 模拟被子和枕头，约 1 分钟
blender -b --factory-startup -P room/city.py -- final
for f in front fg right back left up down; do
  blender -b --factory-startup -P room/render_room.py -- face $f 900
done
blender -b --factory-startup -P room/render_room.py -- proxy
python room/pack.py
```

只想看看效果时用 `preview`，十秒出一张，参数说明在 `render_room.py` 开头。

贴图里的字体要先放进 `room/.build/fonts/`：Michroma、ZCOOL QingKe HuangYou、ZCOOL KuaiLe、ZCOOL XiaoWei、Ma Shan Zheng 来自 Google Fonts；`Smiley.ttf` 就是 `tools/fonts/SmileySans-Oblique.ttf`。

`tools/split_puzzle.py` 把拼图的单文件离线版拆成按需加载的目录。

## 授权

页面字体裁剪自[得意黑](https://github.com/atelier-anchor/smiley-sans)，SIL OFL 1.1，许可证在 `public/fonts/OFL.txt`。
