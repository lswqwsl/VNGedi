# 更新日志

所有值得注意的改动都记录在此文件。格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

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
- 类型检查的 `target` / `lib` 提升到 ES2022，与代码实际使用的 `Array.prototype.at` 等特性一致，
  也给 `@types/node` 升级扫清障碍。

### 修复

- 移除发布流水线中指向占位地址的 itch.io 发布任务与不存在的分支重定向工作流。
- 移除 `src-tauri/Cargo.toml` 中重复声明的 updater 依赖。

## [0.9.1] - 2026-12-12

- 磁盘变动检查改为：切回窗口时立刻查一次，之后每 5 秒读一下文件大小与修改时间（不读内容）；
  窗口在后台时完全不查。数值变化仍会自动刷新，有未保存修改时只提示、保存前仍会再问一次。

更早的版本请见 [GitHub Releases](https://github.com/lswqwsl/VNGedi/releases)。

[0.9.2]: https://github.com/lswqwsl/VNGedi/releases/tag/v0.9.2
[0.9.1]: https://github.com/lswqwsl/VNGedi/releases/tag/v0.9.1
