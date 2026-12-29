# VNGedi 项目交接与维护说明

本文档面向后续维护者（或接手的开发者 / AI 代理），记录项目当前状态、关键架构决策、安全边界、发版踩坑记录与后续演进建议，避免重复排查历史问题。

> 更新日期：2026-12-29 · 对应版本：`v0.10.2` · 仓库：`https://github.com/lswqwsl/VNGedi`

---

## 1. 项目概览与技术栈

- **定位**：免费、开源、完全离线的桌面视觉小说与独立游戏存档编辑器（主目标 Windows 10/11 x64，核心解析逻辑跨平台）。
- **技术栈**：
  - 壳层：**Tauri 2**（Rust edition 2021，`native-tls-vendored`）
  - 前端：**React 18** + **TypeScript 5.9** + **Vite 8** + **styled-components 6**
  - 测试：**Vitest 5**（前端）+ `cargo test --locked`（Rust）
- **版本单一真相**：发版时必须同步以下 5 个文件：
  1. `package.json`（`"version"`）
  2. `package-lock.json`（`npm install --package-lock-only --ignore-scripts`）
  3. `src-tauri/Cargo.toml`（`version = "..."`）
  4. `src-tauri/Cargo.lock`（`cargo check` 或 `cargo test` 自动同步）
  5. `src-tauri/tauri.conf.json`（`"version"`）
  以及发布后更新 `latest.json` 与 `docs/latest.json`。

---

## 2. 关键架构决策（务必不要随意回退）

### 2.1 自研 `src-tauri/src/fs_ops.rs` 取代 `tauri-plugin-fs`

- **历史问题**：在 Windows FUSE 虚拟挂载盘（例如 `Z:\app\game\saves\1-1-LT1.save`）上，`tauri-plugin-fs` 调用的 `Scope::is_allowed()` 会无条件执行 `std::fs::canonicalize()`，而 FUSE 驱动会返回 **OS error 1005**（`此卷不包含可识别的文件系统。`），导致即使配置 `allow: ["**"]` 仍报 `forbidden path`。
- **现方案**：完全移除了 `tauri-plugin-fs` / `@tauri-apps/plugin-fs`，改由 `src-tauri/src/fs_ops.rs` 提供异步 `spawn_blocking` 文件命令：
  - `fs_read_dir` / `fs_read_text_file` / `fs_write_text_file` / `fs_read_file` / `fs_write_file`
  - `fs_backup_file` / `fs_list_backups` / `fs_restore_backup`
  - `fs_exists` / `fs_stat` / `fs_open_random` / `fs_read_at` / `fs_close_random`
  - `fs_env_paths` / `fs_open_dir`
- **安全边界**：
  - `forbidden_roots`（`OnceLock` 缓存）：禁止访问 `$HOME/.config`、`$HOME/.ssh` 及 WebView `EBWebView` 数据目录。
  - 拒绝相对路径、Windows `Prefix::DeviceNS` 及非磁盘/非 UNC 的 `Prefix::Verbatim`；剥离 `\\?\` 与 `\\?\UNC\` 后做词法规范化。
  - `canonicalize()` 失败时回退到 `resolve_symlinks_fallback` 检查 symlink 与 NTFS Junction（`FILE_ATTRIBUTE_REPARSE_POINT`）。
  - 写入统一走原子写（固定长度临时文件 `.vngedi.<pid>.<seq>.tmp` + `sync_all` + `rename`，虚拟盘不支持替换时降级直写）。
  - 滚动备份目录 `<parent>/.vngedi-backups/<filename>/` 每次创建、列出、清理与恢复均重新校验路径与 symlink，防止越界读写。
  - 随机读句柄使用每文件 `Arc<Mutex<File>>` 锁，限制单次最大读取 `MAX_READ_AT_LEN = 64 MiB`。
  - **Windows 大小写比较**：判断备份文件归属时必须使用 `path_eq()`（基于 `component_eq`），禁止直接用 `PathBuf::eq`。

### 2.2 存档格式注册与探测优先级（`src/formats/index.ts`）

- `PRIMARY_FORMAT_IDS`：`['renpy', 'renpy-persistent', 'sugarcube', 'tyrano', 'kirikiri', 'json']`
- 完整格式清单：
  - 视觉小说：`renpy`、`renpy-persistent`、`sugarcube`、`tyrano`、`kirikiri`、`json`
  - 通用与 RPG：`ini`、`gvas`、`mvmz`、`vxace`、`vx`、`xp`、`wolf`、`rm2k`
- **重要防坑规则**：`.sav` 同时被 `tyrano`、`gvas`、`wolf` 匹配。`wolf` 没有 `sniff()`，因此 `detectFormat()` 的回退逻辑**必须是**：
  ```ts
  candidates.find((format) => format.sniff?.(bytes))
    ?? candidates.find((format) => !format.sniff)
    ?? candidates[0]
  ```
  切勿退回成 `?? candidates[0]`，否则 Wolf RPG `.sav` 会被误路由到排在前面的 `tyranoFormat`。

### 2.3 无损写回与 `roundTripCheck` 只读保护

- 所有格式均遵循：**未修改时原字节原样返回**；修改时只修补目标字段，不破坏无关结构/注释/换行/未知块。
- `SaveFormat.roundTripCheck?` 在 `useActions.ts` 的 `readSave()` 中自动执行（带 `try/catch` 防御）：一旦返回错误消息或抛异常，立即写入 `ContentContext.readOnlyReason`，界面显示「只读保护」徽章并拦截 `Ctrl+S` 覆盖原文件（仍允许「另存为」导出副本）。
- **GVAS 注意事项**：`src/formats/gvas/index.ts` 的 `roundTripCheck` 必须同时校验 `encoded.length === rawBytes.length` 和逐字节一致；整数修改必须校验 `(bits, unsigned)` 边界范围，禁止依赖 `DataView` 静默截断。

### 2.4 状态与并发保护（`src/hooks/useActions.ts`）

- `activeLoadId`：单调递增代数计数器，防止慢速打开/重载覆盖用户后选的文件；`useReloadFromDisk`（后台自动刷新）**不递增** `activeLoadId`，仅快照比对并依赖 `isCurrent` 避免抢占。
- `inFlightSaves`：按路径互斥正在写入/恢复的文件，`useExternalChange` 轮询期间会跳过自身正在写的文件。
- `loadVersion`：每次打开、重载、恢复备份或导入存档码均自增，作为 `Content.tsx` 的 remount key，防止旧树节点引用残留。
- `saveCode`：内存态存档码模式（无 `filePath`），`Header` 会将「保存」切换为「复制存档码」并禁用「重新载入」与「备份历史」；`useCopySaveCode` 对 `sugarcube-lz` 必须直接调用 `serializeSugarCubeSave(saveData)`，严禁二次 LZString 压缩。
- **弹窗快捷键屏蔽**：`Hotkeys.tsx` 会检查 `isNotesDialogOpen() || document.querySelector('[role="dialog"][aria-modal="true"]')`。任何新建模态弹窗都必须设置 `role="dialog" aria-modal="true"` 并监听 `Escape` 关闭。

### 2.5 安全配置

- `src-tauri/Cargo.toml`：发布版默认不开启 `devtools` feature。
- `src-tauri/tauri.conf.json`：已配置显式 CSP（仅允许 `'self'`、内联样式、`data:`/`blob:` 图片字体与 `ipc:` 连接）。
- `src-tauri/capabilities/default.json`：已移除宽泛 `fs:*` 与重复/未用权限，保留 `core:default`、**`core:window:allow-destroy`**、`updater:default`、`dialog:allow-open`、`dialog:default`、`opener:default`。
  - ⚠️ **切勿删除 `core:window:allow-destroy`**：`src/components/WindowEvents.tsx` 使用了 Tauri 2 的 `Window.onCloseRequested()`；当处理器未调用 `event.preventDefault()` 时，Tauri 底层会调用 `plugin:window|destroy`，缺少该权限会导致**点击窗口右上角 X 无法关闭程序**（已由 `src/windowClosePermission.test.ts` 回归锁定）。
- `.github/workflows/download-stats.yml`：使用 `http.extraheader` 传递 `GH_TOKEN`，并检查 `git diff --cached --quiet` 防止空提交。

---

## 3. 本地开发、测试与环境注意事项

- **Shell**：本机默认 Windows PowerShell 5.1（不支持 `&&` / `||`，请用 `;` 并检查 `$LASTEXITCODE`）。
- **Cargo 路径**：PowerShell 中若找不到 `cargo` / `rustc`，先执行：
  ```powershell
  $env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"
  ```
- **日常验证命令**：
  ```powershell
  npx tsc --noEmit
  npx vitest run
  npx vite build
  cargo test --locked --manifest-path src-tauri/Cargo.toml
  ```
- **Ren'Py 真实存档语料回归**（默认跳过）：
  ```powershell
  $env:VNGEDI_CORPUS = 'D:\saves-and-persistents'
  npx vitest run src/formats/renpy/corpus.test.ts
  ```
- **本地免安装版打包**：
  ```powershell
  cargo build --release --locked --features custom-protocol --manifest-path src-tauri/Cargo.toml
  ```
  产物位于 `src-tauri/target/release/vngedi.exe` 与 `WebView2Loader.dll`。打包时需连同 `LICENSE`、`NOTICE`、`README.md`、`docs/USAGE.md`（重命名为 `使用说明.md`）一起放入便携目录。

---

## 4. CI/CD、发版流程与已知坑点

### 4.1 工作流说明（`.github/workflows/`）

- `ci-frontend.yml`：PR / `main` push 时运行 `tsc`、`vitest`、`vite build`。
- `ci-rust.yml`：PR / `main` push 时运行 `cargo check --locked` 与 `cargo test --locked`。
- `release.yml`：推送 `v*` 标签触发：
  1. `release (windows-latest)`：跑全量测试 → `tauri-action` 构建 NSIS 安装包并创建 GitHub Release → 构建并上传 `VNGedi-x.y.z-portable.zip`。
  2. `update-latest-json`：生成更新清单并尝试推送 `latest.json` 与 `docs/latest.json` 到 `main`。
- PR #1 已将所有 Actions 升至 Node.js 24 兼容版本（`checkout@v7`、`setup-node@v7`、`github-script@v9`、`tauri-action@v1`）。

### 4.2 `update-latest-json` 自动开 PR 流程

由于 `main` 分支开启了「2 个必过状态检查」保护，机器人无法直推 `main`。
`release.yml` 中的 `update-latest-json` 已改为：
1. 若 `latest.json` 与 `docs/latest.json` 无变化，直接跳过（退出码 0）；
2. 否则创建/强推分支 `chore/latest-json-<tag>`，并自动向 `main` 创建 PR（若该分支已有打开的 PR，仅更新分支）。

**前提设置**：需在 GitHub 仓库 `Settings → Actions → General → Workflow permissions` 中勾选
**"Allow GitHub Actions to create and approve pull requests"**。
（由 `GITHUB_TOKEN` 创建的 PR 默认不会自动触发 `pull_request` CI，如需触发可关闭后重开 PR 或由管理员直接合并。）

### 4.3 应用内自动更新

目前默认**关闭**（`UPDATES_ENABLED = false`、`active: false`、`createUpdaterArtifacts: false`、`pubkey` 为空）。启用步骤见 [CONTRIBUTING.md](../CONTRIBUTING.md)。

---

## 5. Dependabot PR 处理记录（2026-12-29）

| PR | 内容 | 处理结果 | 原因 |
|---|---|---|---|
| **#9** | Cargo 依赖小版本/补丁组（6 项：`tauri 2.12.2` 等） | ✅ 已合并 | CI 全绿、无冲突、安全小版本更新 |
| **#1** | GitHub Actions 升级（4 项，含 `tauri-action@v1`） | ✅ 已合并 | CI 全绿、消除 Node 20 弃用警告 |
| **#3** | npm 小版本/补丁组（9 项） | ❌ 已关闭 | 冲突且仍包含已移除的 `@tauri-apps/plugin-fs`，待 Dependabot 重新生成 |
| **#4** | `typescript` 5.9.3 → 7.0.2 | ❌ 已关闭 | 跨大版本变更且冲突，待生态稳定后单独评估 |
| **#7** | `@fortawesome/react-fontawesome` 0.2.6 → 3.5.0 | ❌ 已关闭 | 跨大版本破坏性升级且冲突，待需要时单独迁移 |

---

## 6. 已知限制与后续建议路线图

1. **格式支持深度**：
   - **Unity Save Game Free**：当前尚未实现 Rijndael-256（32 字节块）+ PBKDF2-SHA1。
   - **Unreal GVAS**：目前可编辑常见标量/字符串/可解析结构体；`ArrayProperty`、`MapProperty`、`SetProperty` 与 UE5.4+ `PropertyTypeName` 新布局按原字节只读保留，若后续有真实复杂样例可扩展。
   - **KiriKiri**：部分商业作品存在自定义加密的 `.ksd` 变体；Mode 0 在极少数边界字符上已由 `roundTripCheck` 自动保护。
   - **RM2K / Wolf RPG**：RM2K 暂未做 GBK 解码与 `RPG_RT.ldb` 名称读取；Wolf RPG 暂限于 ≤ 3.279。
2. **用户体验与性能**：
   - 为 `QuickJumpModal` 增加「跳转并自动填入搜索词/滚动定位」联动。
   - 在 `Header` / 弹窗中接入 `findGamePasswordInFile` 单文件选择器（直接选 `Assembly-CSharp.dll` 或 `global-metadata.dat`）。
   - 大存档性能优化：`ContentContext` 拆分、`DataTable` / `AdvancedContent` 虚拟滚动、格式编解码器与 Ren'Py 词典按需动态 `import()`（当前主 bundle 约 663 kB）。
   - 可选：JSON 补丁（Patch）导入导出、CLI / MCP Server 安全读写接口。
3. **验证提醒**：
   - 每次重大改动 `fs_ops.rs` 后，务必在真实的 Windows FUSE 虚拟盘（如 `Z:\`）上手动验证一次打开、修改、备份与保存流程。
