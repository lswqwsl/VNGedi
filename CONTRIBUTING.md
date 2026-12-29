# 参与贡献

感谢你愿意改进 VNGedi！无论是修 bug、加一个新引擎、补文档，还是报告一个真实存档上的问题，都很有价值。

## 开始之前

- 提 Issue 前先搜一下已有 Issue，避免重复。
- 报告 bug 时请附上：**引擎名**（如 Ren'Py 8.3）、**存档文件名**、**复现步骤**、**期望行为与实际行为**、
  VNGedi 版本与 Windows 版本。
- **不要上传**付费/商业游戏的完整存档；如果需要样例，请说明情况，或提供自己制作的样例。

## 开发环境

- [Node.js](https://nodejs.org/) 20.19 或更新（推荐 22 LTS）
- [Rust](https://www.rust-lang.org/tools/install) 1.90 或更新
- [Tauri 系统依赖](https://tauri.app/start/prerequisites/)
- Windows 10 / 11 是当前发布目标；界面与格式解析代码本身不依赖 Windows。

```bash
npm install
npm run tauri dev     # 带热重载运行
npm test              # 单元测试（vitest）
npm run typecheck     # tsc --noEmit
npm run build         # 只构建前端（dist/）
npm run tauri build   # 打包安装程序（src-tauri/target/release/bundle）
```

提交 PR 前请至少跑一遍：

```bash
npm run typecheck
npm test
npm run build
```

如果改到了 Rust 代码（`src-tauri/`），再跑一遍：

```bash
cd src-tauri && cargo test --locked
```

## 项目结构

```
src/
  formats/         各存档格式的读写、树与编辑器
    codecs.ts      通用可逆编解码（URL / Base64 / Hex / 单字节 XOR）
    renpy/         Ren'Py 存档与 persistent
    sugarcube/     Twine/SugarCube 存档
    tyrano/        TyranoScript / TyranoBuilder (.sav)
    kirikiri/      吉里吉里 / KiriKiri Z / KAG (.ksd)
    ini/           GameMaker / Godot ConfigFile (.ini / .cfg)
    gvas/          Unreal Engine 4 / 5 GVAS (.sav)
    json/          通用 JSON、Unity Easy Save、Naninovel、XOR 自动识别
    marshal/       无损 Ruby Marshal 读写
    rgss/ mvmz/ vx/ vxace/ xp/ rm2k/ wolf/
  components/      界面与弹窗（BackupHistoryModal / SaveCodeModal / QuickJumpModal…）
  hooks/  utils/   状态管理、备份、存档码、路径与并发保护
  config.ts        产品名、仓库地址等品牌常量
src-tauri/         Tauri 壳、自研异步 fs_ops.rs 与打包配置
docs/              使用文档、接入指南、交接维护说明（HANDOVER.md）与截图
.github/workflows/ CI 与发布流水线
```

几个可阅读的入口：

- **[docs/HANDOVER.md](docs/HANDOVER.md)**：项目交接与长期维护手册（架构决策、FUSE 兼容、发版坑点、Dependabot 策略）。
- **[docs/USAGE.md](docs/USAGE.md)**：用户使用说明（按引擎分节）。
- **[docs/vng-format.md](docs/vng-format.md)**：新增一个引擎的完整步骤与注意事项。
- **[NOTICE](NOTICE)**：代码来源、修改声明与第三方组件。

## 新增一个存档引擎

请看 **[docs/vng-format.md](docs/vng-format.md)**。核心要求只有一条：

> **没改过的存档必须能逐字节写回原文件。**

具体来说：

1. 在 `src/formats/<id>/` 下实现 `SaveFormat`（`matches` / `read` / `write` / `tree` / `editor`，可选 `summary`、`related`）。
2. 在 `src/formats/index.ts` 的 `RAW_FORMATS` 中注册；如果是视觉小说，把 id 加进 `PRIMARY_FORMAT_IDS`。
3. 加 `src/formats/__fixtures__/<id>/` 与往返测试。
4. 至少再用一份不同进度的真实存档验证一次，确认没有写死偏移。

## 用真实存档做回归

`src/formats/renpy/corpus.test.ts` 会把一批真实存档逐个打开、改一个值、保存、再读回，并检查没改过的内容是否
逐字节还原。它默认跳过（真实存档不在仓库里），把 `VNGEDI_CORPUS` 指向一个放着 `.save` / `persistent` 的目录
才会运行：

```powershell
# Windows PowerShell
$env:VNGEDI_CORPUS='D:\saves-and-persistents'
npx vitest run src/formats/renpy/corpus.test.ts
```

默认每款游戏只取一份存档（最大的那份非自动存档）；要全跑就设 `VNGEDI_CORPUS_ALL=1`。
`persistent` 是另一种格式、另一套测试，需要一起扫时再加 `VNGEDI_CORPUS_PERSISTENT=1`。

改完 Ren'Py 相关代码、发版之前跑一次；它比单元测试更能发现「在真存档上会炸」的问题。

## 代码风格

- 代码注释、界面文案用中文；标识符与类型用英文。
- 不要 `console.log` 调试代码。
- 新的公共逻辑请配单元测试（`*.test.ts`）。
- 改动 `src/formats/` 时避免改变未修改数据的字节表示（这是本项目的核心承诺）。

## 提交 PR

- 一个 PR 只做一件事，标题说明「改了什么、为什么」。
- 在描述里写清楚**你如何验证**的：跑了哪些测试、用哪个引擎的真实存档试过。
- 修改界面或格式时，欢迎附截图 / 前后对比。
- 不要提交 `node_modules/`、`dist/`、`src-tauri/target/`、日志、真实游戏存档或任何密钥。

## 发布流程（维护者）

1. 更新 `CHANGELOG.md`。
2. 同步版本号：`package.json`、`src-tauri/Cargo.toml`、`src-tauri/tauri.conf.json`；
   如改了 Rust 依赖，让 `Cargo.lock` 一起更新（`cargo check`）。
3. 提交并打标签（先同步 `package-lock.json` 与 `src-tauri/Cargo.lock`）：

   ```bash
   git tag -a v0.10.1 -m "VNGedi v0.10.1"
   git push origin main
   git push origin v0.10.1
   ```

4. `Release` 工作流会自动：跑类型检查、Vitest 与 `cargo test --locked` → 构建 NSIS 安装包 → 生成免安装 zip → 创建 GitHub Release → 自动创建分支 `chore/latest-json-vX.Y.Z` 并向 `main` 开 PR 更新 `latest.json` 与 `docs/latest.json`。
5. 合并该 PR 即可同步更新清单（需确保仓库 `Settings → Actions → General → Workflow permissions` 已勾选 *Allow GitHub Actions to create and approve pull requests*；详情见 [docs/HANDOVER.md](docs/HANDOVER.md)）。
6. 检查 Release 页、资产校验与官网版本号。

### 启用自动更新（当前默认关闭）

应用内自动更新默认关闭（`UPDATES_ENABLED = false`、`active: false`、
`createUpdaterArtifacts: false`、`pubkey` 为空）。需要时：

1. 生成密钥对：`npx tauri signer generate -w ~/.tauri/vngedi.key`（妥善保管私钥）。
2. 把公钥填进 `src-tauri/tauri.conf.json` 的 `plugins.updater.pubkey`。
3. 把 `plugins.updater.active` 与 `bundle.createUpdaterArtifacts` 改成 `true`，
   `endpoints` 指向自己的更新清单（例如 `https://lswqwsl.github.io/VNGedi/latest.json`），
   并把 `src/config.ts` 里的 `UPDATES_ENABLED` 改成 `true`。
4. 在仓库 Secrets 里配置 `TAURI_SIGNING_PRIVATE_KEY`、`TAURI_SIGNING_PRIVATE_KEY_PASSWORD`，
   并在 `release.yml` 的 **Build and create release** 步骤把这两个环境变量加回 `tauri-action`。
5. 推一个标签，确认 Release 里出现 `.sig` 资产，`latest.json` 的 `signature` 有值。
