<div align="center">

<img src="src-tauri/icons/128x128@2x.png" width="112" alt="VNGedi 图标" />

# VNGedi

**视觉小说（VNG）存档编辑器** —— 把金钱改满、把好感度拉高、解开剧情旗标，改完保存就能继续玩。

[![Release](https://img.shields.io/github/v/release/lswqwsl/VNGedi?style=flat-square)](https://github.com/lswqwsl/VNGedi/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/lswqwsl/VNGedi/total?style=flat-square)](https://github.com/lswqwsl/VNGedi/releases)
[![License](https://img.shields.io/github/license/lswqwsl/VNGedi?style=flat-square)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%20%2F%2011-0078D4?style=flat-square&logo=windows&logoColor=white)](#下载安装)
[![Stars](https://img.shields.io/github/stars/lswqwsl/VNGedi?style=flat-square)](https://github.com/lswqwsl/VNGedi/stargazers)

[下载安装](#下载安装) · [功能亮点](#功能亮点) · [支持引擎](#支持的引擎) · [使用说明](docs/USAGE.md) · [English](README.en.md) · [官网](https://lswqwsl.github.io/VNGedi/)

</div>

---

VNGedi 是一款**免费、开源、完全离线**的桌面存档编辑器，主要面向视觉小说（同时兼容常见独立与 RPG 引擎）：
Ren'Py、TyranoScript、吉里吉里（KiriKiri Z / KAG）、Naninovel、Unity（Easy Save / 单字节 XOR / 通用 JSON）、
Twine/SugarCube（含粘贴存档码），以及 GameMaker / Godot（INI / ConfigFile）与 Unreal Engine 4/5（GVAS）都在支持范围内。
它不需要你懂存档格式——打开存档，数值就按名字列好；改完保存，游戏照常读档。

- **看不懂的二进制存档也能改**：Ren'Py 的对象、字典、列表会展开成 `player.hp`、`flags.chapter_2` 这样的名字。
- **只想改三五个值？** 「关键数值」页已经把金钱、好感度、属性和进度挑出来了。
- **不会改坏存档**：改前自动备份，没改的内容逐字节保持原样，随时可以撤销。
- **完全在本机运行**：存档不上传、不联网、无遥测。

![VNGedi「关键数值」页：金钱、每个角色的好感度与属性按「角色 + 项目」排好，中文名写在英文变量名旁边](docs/screenshots/key-values.png)

## 功能亮点

| | |
|---|---|
| 🎯 **一页改完最常改的东西** | 打开存档的第一页就是「关键数值」：金钱、每个角色的好感度、堕落度 / 服从度、体力智力这些属性、天数章节进度，按「谁 + 什么」排好，中文名写在英文变量名旁边：`艾米丽 爱情度 (emilie_love_p)`。主角自己的数值排在最前面。 |
| ⭐ **认不出名字的游戏也能用** | 在「变量」页点变量名前的 **☆**，这个变量就固定到「关键数值」页，这款游戏之后的每个存档都能看到。 |
| 🧩 **一个数值存成一串也能看** | `mc.stats.charisma = [3, 0]` 会合成一行「魅力」，数值栏里每格一个输入框，`[0]` `[1]` 标着是第几格，并排显示、各自能改。 |
| 🎭 **人名用游戏自己的中文译名** | 从真实游戏自带的翻译术语表里收了 977 个角色名，`yusuke` 显示「悠介」、`haruka_chan` 显示「遥酱」。 |
| 🖼 **解锁画廊、CG 与成就** | Ren'Py 的 `persistent` 文件可以直接打开，搜索 `unlocked` → 全选 → 批量改成 `1`，几步搞定。 |
| 🔁 **改完又进游戏玩了一段？程序自己发现** | 切回窗口立刻检查，之后每 5 秒看一次文件大小与修改时间；没有未保存修改就自动刷新，有修改就提示你选择，绝不悄悄覆盖。 |
| 🔍 **存档里的每一个数值都能搜** | 精确文本、正则、数值比较（`>1000`、`100..200`）、路径匹配（`party.@gold`、`actors.**.@hp`）。还能对比两个存档，搜索「发生了变化」的数值，靠差异反推未知字段。 |
| 🛡 **改不坏存档** | 保存前自动备份 `.bak`、`.original.bak` 及 `.vngedi-backups/` 滚动历史快照（最多 15 份，可弹窗一键恢复）；打开时执行往返校验，发现异常自动开启「只读保护」；`Ctrl+Z` / `Ctrl+Y` 随时撤销重做。 |
| 📋 **粘贴存档码编辑** | 首页支持直接粘贴 SugarCube LZString、Base64、Hex、URL 编码或纯 JSON 存档码，在内存中编辑后一键复制回写。 |
| 📦 **批量修改与快速跳转** | 勾选几百行，批量设为指定值或执行 `+` / `-` / `×` 相对运算；按 `Ctrl+K` 跨页面实时模糊搜索变量。 |
| 🧭 **我的存档在哪？** | 首页按引擎列出常见存档目录，并支持一键打开系统目录，兼容 Windows FUSE / 虚拟盘路径。 |
| 🌗 **细节到位** | 明暗主题、拖放打开、快捷键、中文界面、无边框的现代 UI。 |

## 界面截图

| | |
|---|---|
| ![Ren'Py 存档：顶部是存档缩略图、存档名、游玩时长与版本，下面按名称列出游戏变量](docs/screenshots/renpy-variables.png) | ![同一个数值在存档里是一串时，按格显示输入框](docs/screenshots/key-values-slots.png) |
| **Ren'Py 变量**：每个变量按名字列出，保持原有类型 | **多格数值**：一格一个输入框，不再出现两行同名值 |
| ![Ren'Py persistent：搜索 unlocked 后批量把 43 个旗标改成 1](docs/screenshots/renpy-persistent.png) | ![深色模式下的高级页：按物品名搜索存档中的每一个数值](docs/screenshots/advanced-dark.png) |
| **画廊与成就**：批量解锁 `persistent` 里的旗标 | **高级搜索**：深色模式下按名字搜整个存档 |
| ![检测到磁盘上的存档被游戏改写，提示重新载入或保留修改](docs/screenshots/disk-change.png) | ![编辑 RPG Maker 存档中的物品数量，带旧存档对比列与差值列](docs/screenshots/items.png) |
| **外部改动检测**：游戏存档后能自动发现，冲突时让你选 | **物品与差值**：修改数量，与旧存档对比看变化 |

## 支持的引擎

### 视觉小说（主力支持）

| 引擎 | 存档文件 |
|---|---|
| **Ren'Py 7 / 8** | `1-1-LT1.save`、`auto-1-LT1.save`、`quick-1-LT1.save`……（zip 存档，变量按名称列出） |
| **Ren'Py 持久数据** | `persistent`（画廊、CG、成就的解锁状态） |
| **HTML 视觉小说（Twine / SugarCube 2）** | `<游戏名>-<日期>.save`，以及粘贴剪贴板存档码编辑 |
| **TyranoScript / TyranoBuilder** | `.sav`（URL 编码或纯 JSON，含 `f.*` / `sf.*` 变量与缩略图） |
| **吉里吉里 / KiriKiri Z / KAG** | `.ksd`（明文 UTF-16LE/UTF-8 及 Mode 0 / 1 / 2 混淆/zlib 压缩） |
| **Naninovel（Unity）** | `GameSave001.json` / `.nson`、`GameQuickSave001`、`GameAutoSave001`、`GlobalSave` |
| **Unity Easy Save 与通用 JSON** | `SaveFile.es3`（含加密与单字节 XOR 自动识别）、`save.json`、`slot1.json`…… |
| **GameMaker / Godot 配置存档** | `.ini` / `.cfg`（保留注释与换行，支持 Godot Variant 文本） |
| **Unreal Engine 4 / 5（GVAS）** | `.sav`（无损解析标量、字符串与可识别结构体，未改字节原样保留） |

### 附带支持（继承而来，逐步收拢）

| 引擎 | 存档文件 |
|---|---|
| **RPG Maker MZ / MV** | `file1.rmmzsave`、`file1.rpgsave`…… |
| **RPG Maker VX Ace / VX / XP** | `Save01.rvdata2`、`Save1.rvdata`、`Save1.rxdata` |
| **RPG Maker 2000 / 2003** | `Save01.lsd`…… |
| **Wolf RPG Editor**（至 3.279） | `SaveData01.sav`、`SaveData02.sav`…… |

「高级」页对**任何**格式都可用——像文件树一样浏览并修改存档里的每一个数值。
即使某款视觉小说的存档还没有专属支持，也通常能靠它找到想改的那个值。

## 下载安装

前往 **[Releases](https://github.com/lswqwsl/VNGedi/releases/latest)** 下载最新版本，提供两种形式：

| 文件 | 说明 |
|---|---|
| `VNGedi_x.y.z_x64-setup.exe` | **安装版（推荐）**。一路下一步即可，会创建开始菜单项与卸载入口。 |
| `VNGedi-x.y.z-portable.zip` | **免安装版**。解压后直接运行 `VNGedi.exe`，不写注册表。 |

- 系统要求：**Windows 10 / 11（64 位）**。Win10 若提示缺少 WebView2，安装一次
  [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) 即可（Win11 自带）。
- 本程序**没有代码签名**，Windows SmartScreen 可能提示「未知发布者」：
  点 **更多信息 → 仍要运行**。
- 卸载：**设置 → 应用 → 已安装的应用** → VNGedi → 卸载。你的存档文件不会被改动。

> 首次使用前建议自己也留一份存档备份；VNGedi 每次保存前也会自动留下 `.bak`。

## 快速上手

1. **打开**：按 `Ctrl+O`，或把存档拖进窗口。
2. **改**：在**关键数值**、**变量**或**高级**页把数值改成你想要的；改过的值会高亮。
3. **保存**：按 `Ctrl+S`。
4. **读档**：回到游戏，读取这个存档。

| 操作 | 快捷键 |
|---|---|
| 打开存档 | `Ctrl+O` |
| 保存 | `Ctrl+S` |
| 另存为 | `Ctrl+Shift+S` |
| 从磁盘重新载入 | `Ctrl+R` |
| 快速跳转页面 / 变量 | `Ctrl+K` |
| 撤销 / 重做 | `Ctrl+Z` / `Ctrl+Y` |
| 在表格中跳到下一行 / 上一行 | `Enter` / `Shift+Enter`（数字输入框内除外） |

**存档在哪、各引擎的注意事项、失效了怎么恢复**，都在完整的 **[使用说明](docs/USAGE.md)** 里：
[Ren'Py](docs/USAGE.md#renpy-存档) ·
[画廊与成就](docs/USAGE.md#renpy-持久数据画廊cg-与成就) ·
[HTML / SugarCube](docs/USAGE.md#html-游戏twine--sugarcube) ·
[JSON / Easy Save / Naninovel](docs/USAGE.md#jsonunity-easy-save-与-naninovel) ·
[RPG Maker](docs/USAGE.md#rpg-maker-存档) ·
[Wolf RPG](docs/USAGE.md#wolf-rpg-editor-存档) ·
[常见问题](docs/USAGE.md#常见问题与排查)。

常用存档位置一览：

| 引擎 | 位置 |
|---|---|
| Ren'Py | `game/saves/`，以及 `%APPDATA%\RenPy\<游戏目录>\` |
| TyranoScript / TyranoBuilder | 游戏目录 `data/savedata/` 或用户目录下的 `.sav` |
| 吉里吉里 / KiriKiri Z / KAG | 游戏目录 `savedata/` 下的 `.ksd` |
| HTML / SugarCube | 游戏内 **Saves → Save to Disk** 导出的 `.save`，或首页「粘贴存档码」 |
| Naninovel | 游戏目录或 `%APPDATA%` 下的 `Saves` 子目录 |
| Unity Easy Save | `%USERPROFILE%\AppData\LocalLow\<工作室>\<游戏>` |
| Godot（ConfigFile） | `%APPDATA%\Godot\app_userdata\<游戏名>\` |
| Unreal Engine（GVAS） | `%LOCALAPPDATA%\<游戏名>\Saved\SaveGames\` |
| GameMaker（INI） | `%LOCALAPPDATA%\<游戏名>\` |
| RPG Maker | MZ 在 `save/`，MV 在 `www/save/`，其余在游戏主目录 |
| Wolf RPG | 游戏目录下的 `Save/` |

## 安全与隐私

- **离线**：不收集、不发送任何关于你或你存档的信息；存档与游戏数据只在本机读写。
- **不主动联网**：自动更新默认停用，界面里的外链只有点击时才用系统浏览器打开。
- **自动备份与回滚**：`xxx.save.bak`（本次覆盖前）、`xxx.save.original.bak`（首次修改前，永不覆盖）及 `.vngedi-backups/` 滚动历史快照（最多 15 份），顶部按钮可一键恢复。
- **往返校验与只读保护**：部分格式在打开时自动校验能否无损重编码；异常时禁止直接覆盖原文件（仍可另存为副本）。
- **无损写回**：没改动的字节、JSON 缩进与数字写法、Ren'Py 的恢复数据、GVAS 未改动属性与 INI 注释都会保持一致。
- **兼容虚拟盘路径**：文件读写通过自研异步 Rust `fs_ops` 实现，支持 Windows FUSE 等虚拟挂载盘。

发现安全问题请按 [SECURITY.md](SECURITY.md) 私下报告。

## 参与开发

基于 [Tauri 2](https://tauri.app/)（Rust）+ [React](https://react.dev/) + TypeScript + styled-components。

```bash
# 环境：Node.js 20.19+（推荐 22 LTS）、Rust 1.90+
npm install
npm run tauri dev     # 带热重载运行
npm test              # 单元测试（vitest）
npm run typecheck     # 类型检查
npm run tauri build   # 打包安装程序（src-tauri/target/release/bundle）
```

- 贡献流程、发布步骤、各格式的测试方法见 **[CONTRIBUTING.md](CONTRIBUTING.md)**。
- 项目架构、交接说明与维护踩坑记录见 **[docs/HANDOVER.md](docs/HANDOVER.md)**。
- 想接入新的视觉小说引擎？看 **[接入指南](docs/vng-format.md)**：新增一个 `SaveFormat`、加一份往返测试，
  验收标准是「没改过的存档必须能逐字节写回」。
- 欢迎提交 PR 与 Issue；提 Issue 时请附上引擎、存档文件名与复现步骤（不要附带加密/付费游戏的完整存档）。

[![Contributors](https://img.shields.io/github/contributors/lswqwsl/VNGedi?style=flat-square)](https://github.com/lswqwsl/VNGedi/graphs/contributors)

## 许可与致谢

- 以 **[Apache License 2.0](LICENSE)** 分发。
- 代码基础来自 **[RPG Save Editor](https://github.com/truongthang2211/RPGSaveEditor)**（Apache-2.0，
  版权归 truongthang2211）。已修改的文件、修改内容与原版权声明记在 [NOTICE](NOTICE)。
- 第三方组件：**WolfSave**（MIT，Wolf RPG 存档支持）与 **liblcf**（MIT，RPG Maker 2000/2003 支持），
  许可全文在对应格式目录内。

VNGedi 是非官方的爱好者作品，与任何游戏开发商或发行商均无隶属关系，也未获其认可。
文中出现的游戏与引擎名称是其各自权利人的商标。

<div align="center">

**[⬇ 下载 VNGedi](https://github.com/lswqwsl/VNGedi/releases/latest)** ·
**[⭐ 给项目点个 Star](https://github.com/lswqwsl/VNGedi)** ·
**[🐛 反馈问题](https://github.com/lswqwsl/VNGedi/issues)**

</div>
