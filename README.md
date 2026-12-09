# Groove in time · 节奏滑行

0.10.0 / BUILD10。默认曲目为Goodbye to Your Light，Kieran；使用用户提供的头像，作词／作曲署名均据截图。音乐声音元素驱动脚步、肩肘、手腕、重心和伸展；中文歌词补充动作意图，无固定花式轮换。

《Goodbye to Your Light》使用专属星云舞台。云层与足迹随乐句舒缓漂移，低频重音从舞者身旁带出星光。芭蕾舞者身穿象牙白练功服和浅豆沙色短裙，单发髻，脚踝系交叉缎带。真实乐句驱动单脚燕式、交叉滑行与单足转身。轻动效固定星空，暂停时星空随播放一起停住。

[公开站点](https://groove-in-time.superspringsun.chatgpt.site)。打开默认显示Goodbye to Your Light，点击播放从头开始；通过曲目菜单可切回《蛹》，约37秒／53秒观察“旋转跳跃”；图片歌词由用户提供，本地模型估计时间。规则与边界见 [MECHANISM](MECHANISM.md)，来源见 [ATTRIBUTION](ATTRIBUTION.md)。

新曲由用户原始WAV生成256kbps AAC网页播放副本，保留完整4分58秒，原件只读不修改；头像使用用户截图的头像区域作为CSS视窗。新曲混音PCM起音／频带／乐句特征由本机生成并绑定播放文件SHA；没有伪称已做人声分离或歌词识别。

《蛹》直接使用用户提供的featured.mp3，保留原始字节；站点不再依赖网易云外链。Demucs分轨、CLAP气质估计和Whisper对时在本机预处理；站点加载派生特征，访客不用等待模型运行。其他导入音频仅在访客浏览器做PCM分频／起音分析，不上传文件。

## 本地运行

需要 Node.js 20 或更高版本。首次运行先执行 `node scripts/prepare-public-media.mjs`，从公开站点取得两首歌曲的播放副本、图像与对时文件。脚本按此版本的 SHA-256 核对文件。随后运行 `npm run dev`，打开 http://127.0.0.1:4178/ 。

运行 `npm test` 执行单元测试。`npm run build` 生成可独立托管的静态目录 dist/。可选的浏览器测试使用 Playwright，安装后运行 `npx playwright install chromium`。浏览器测试支持通过 CHROME_PATH 指定已有 Chrome。

歌曲、图像与原作署名见 [ATTRIBUTION.md](ATTRIBUTION.md)。公开源码对应站点 0.10.0 / BUILD10。
