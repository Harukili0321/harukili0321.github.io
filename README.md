# harukili0321.github.io

我的个人网站：一间赛博朋克风格的雨夜小屋，桌上的老电视一个频道放一个网页。

线上地址：<https://harukili0321.github.io/>

## 加一个新网页

1. 把网页整个文件夹放进 `public/works/<名字>/`，里面要有 `index.html`。
2. 在 `src/channels.json` 里加一段：

   ```json
   {
     "id": "clock",
     "title": "时钟",
     "text": "一句话介绍。",
     "href": "works/clock/",
     "action": "打开时钟",
     "holo": "jigsaw",
     "clip": "clips/clock"
   }
   ```

   - `clip` 是电视里播的预告：`public/clips/clock.mp4`（4:3，建议 512x384、15 秒以内、不带声音）和同名封面 `clock.webp`。
   - `holo` 是天线上方的全息图，在 `src/hologram.js` 里定义，现有 `cloud`（云）、`jigsaw`（拼图块）、`lost`（空盒子）。
3. 用到了新的汉字就跑一次 `python tools/font.py`，重新裁剪像素字体。
4. 推到 `main`，GitHub Actions 会自动发布。

## 本地运行

```bash
npm install
npm run dev
```

## 房间是怎么做的

房间和窗外的城市用 Blender 脚本建模（`room/`），四组光（城市、霓虹、电视、全息）分开渲染，再由网页按实时亮度和颜色叠加，所以换台时整间屋子的光会跟着变。底图按渲染时的机位投影回简模上，镜头移动时有真实的前后遮挡。

重新渲染要有 Blender 4.5 和一张 NVIDIA 显卡：

```bash
python room/city_textures.py && python room/prop_textures.py
blender -b --factory-startup -P room/city.py -- final
blender -b --factory-startup -P room/render_room.py -- plate wide bg 900    # 还有 wide fg、tall bg、tall fg
blender -b --factory-startup -P room/render_room.py -- proxy
python room/pack.py
```

贴图里的字体要先放进 `room/.build/fonts/`：Michroma、ZCOOL QingKe HuangYou、ZCOOL KuaiLe、ZCOOL XiaoWei、Ma Shan Zheng，都来自 Google Fonts。

`tools/split_puzzle.py` 把拼图的单文件离线版拆成按需加载的目录。

## 授权

页面里的像素字体裁剪自[缝合像素字体](https://github.com/TakWolf/fusion-pixel-font)，SIL OFL 1.1，许可证在 `public/fonts/OFL.txt`。
