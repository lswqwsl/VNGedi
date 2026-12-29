# 更新日志

所有值得注意的改动都记录在此文件。格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [0.10.2] - 2026-12-29

### 修复

- **严重**：恢复 `src-tauri/capabilities/default.json` 中的 `core:window:allow-destroy` 权限，修复点击窗口右上角 **×** 无法关闭程序的 bug（Tauri 2 的 `onCloseRequested` 未阻止关闭时会调用 `plugin:window|destroy`，此前安全收紧时误删了该权限）。
- 新增回归测试 `src/windowClosePermission.test.ts`，防止后续误删 `core:window:allow-destroy`。
- 在 [docs/HANDOVER.md](docs/HANDOVER.md) 中补充该 Tauri 2 权限陷阱说明。

## [0.10.1] - 2026-12-29

*(已合并依赖与文档更新，被 `v0.10.2` 取代发布)*

### 变更

- 合并 Dependabot **PR #9**：升级 `src-tauri/Cargo.lock` 中 6 个 Cargo 依赖（`tauri` 2.12.2、`serde` 1.0.230、`serde_json` 1.0.157、`tauri-plugin-dialog` 2.8.4、`tauri-plugin-opener` 2.7.3、`tauri-build` 2.7.2）。
- 合并 Dependabot **PR #1**：升级 GitHub Actions（`actions/checkout@v7`、`actions/setup-node@v7`、`actions/github-script@v9`、`tauri-apps/tauri-action@v1`），消除 Node.js 20 弃用警告。
- 关闭冲突/跨大版本 Dependabot PR（`#3` 含已移除的 `@tauri-apps/plugin-fs`，`#4` TypeScript 7.0，`#7` react-fontawesome 3.5）。
- 全面更新 `README.md`、`README.en.md`、`docs/USAGE.md`、`docs/vng-format.md`、`CONTRIBUTING.md`，并新增维护交接文档 [docs/HANDOVER.md](docs/HANDOVER.md)。

## [0.10.0] - 2026-12-29

### 新增支持引擎

- **TyranoScript / TyranoBuilder**（`.sav`）：支持 URL 编码（含 `%uXXXX`）、纯 JSON 与 Base64 包装，列出 `f.*` / `sf.*` 变量及存档摘要/缩略图。
- **吉里吉里 / KiriKiri Z / KAG**（`.ksd`）：支持明文 UTF-16LE / UTF-8 及 Mode 0 / Mode 1 / Mode 2（zlib）格式，保留原文本布局与 `(const)`。
- **GameMaker / Godot 配置存档**（`.ini` / `.cfg`）：无损保留注释、引号与换行符，支持 Godot Variant 文本。
- **Unreal Engine 4 / 5（GVAS）**（`.sav`）：无损解析标量、字符串与可识别结构体，未改字节原样保留，写入前校验长度与位宽范围。
- **通用编解码与 Unity 增强**：新增 `src/formats/codecs.ts`（URL / Base64 / Hex / 单字节 XOR 自动识别并接入 JSON 存档），以及 `gameScan.ts` 单文件密码扫描（`Assembly-CSharp.dll` / `global-metadata.dat`）。

### 安全与实用功能

- **往返校验与只读保护**：格式实现 `roundTripCheck` 后在打开时自动校验，失败即锁定原文件覆盖（仍可另存为副本）。
- **滚动历史备份与恢复界面**：每次保存前在 `.vngedi-backups/` 自动保留最多 15 份时间戳快照，顶部弹窗支持一键恢复。
- **另存为（`Ctrl+Shift+S`）** 与 **显式选择旧存档对比** 按钮。
- **粘贴存档码编辑**：首页支持直接粘贴纯 JSON、URL 编码、SugarCube LZString、Base64、Hex 存档码并一键复制回写。
- **「我的存档在哪？」引导面板**：按引擎列出常见存档目录并支持一键打开。
- **快速跳转（`Ctrl+K`）**：跨页面、关键数值和变量实时模糊搜索。
- **批量相对运算**：批量修改条支持 `设为` / `增加 (+)` / `减少 (-)` / `乘以 (×)`（含多格数值）。

### 修复与架构改进

- 使用自研异步 Rust `src-tauri/src/fs_ops.rs` 替代 `tauri-plugin-fs`，彻底修复 Windows FUSE / 虚拟盘（如 `Z:\`）打开存档报 `forbidden path`（OS error 1005）的问题。
- 移除发布版 `devtools` feature，收紧 CSP 与 `capabilities/` 权限，完成全仓安全与前后端 Bug 批量加固。
- 修复 Wolf RPG `.sav` 多格式扩展名回退优先级、SugarCube 存档码双压缩、GVAS `roundTripCheck` 长度校验与整数位宽越界保护、`fs_ops.rs` 滚动备份目录符号链接校验与 Windows 大小写路径匹配、KiriKiri/INI/XOR/URL 嗅探边界、弹窗 `Escape` 关闭与后台快捷键屏蔽等 17 项审查问题。

## [0.9.2] - 2026-12-16

首个公开开源版本。

### 新增

- 官网与 GitHub Pages 站点部署流程。
- Release 自动构建**免安装版** zip（`VNGedi-x.y.z-portable.zip`），与 NSIS 安装包一起发布。
- 英文 README、完整使用文档（[docs/USAGE.md](docs/USAGE.md)）、[贡献指南](CONTRIBUTING.md)、
  [安全策略](SECURITY.md)、CHANGELOG 与 Issue 模板。
- Dependabot 自动更新（npm、Cargo、GitHub Actions），CI 在 `main` 分支推送时同样运行。

### 变更

- 仓库地址、官网地址与更新清单地址改为本项目的实际地址；移除原站点遗留的 Google 站点验证标记。
- 清理未使用的依赖（`react-hotkeys-hook`、`react-icons`、`@types/react-window`）。
- 清理界面与样式里残留的外文注释，修正图标的无障碍名称拼写。
- 类型检查的 `target` / `lib` 提升到 ES2022。

### 修复

- 移除发布流水线中指向占位地址的 itch.io 发布任务与不存在的分支重定向工作流。
- 移除 `src-tauri/Cargo.toml` 中重复声明的 updater 依赖。

## [0.9.1] - 2026-12-12

- 磁盘变动检查改为：切回窗口时立刻查一次，之后每 5 秒读一下文件大小与修改时间（不读内容）；
  窗口在后台时完全不查。

更早的版本请见 [GitHub Releases](https://github.com/lswqwsl/VNGedi/releases)。

[0.10.2]: https://github.com/lswqwsl/VNGedi/releases/tag/v0.10.2
[0.10.1]: https://github.com/lswqwsl/VNGedi/releases/tag/v0.10.1
[0.10.0]: https://github.com/lswqwsl/VNGedi/releases/tag/v0.10.0
[0.9.2]: https://github.com/lswqwsl/VNGedi/releases/tag/v0.9.2
[0.9.1]: https://github.com/lswqwsl/VNGedi/releases/tag/v0.9.1
