# 视觉小说与多引擎存档接入指南

项目方向是**以视觉小说（VNG）存档为主要目标**，同时兼容常见独立与 RPG 引擎。
注册表位于 `src/formats/index.ts`：主分组（视觉小说）成员写在 `PRIMARY_FORMAT_IDS` 里，
改这一个数组就能调整分组与默认排序，无需改动 UI。

## 当前已支持格式

### 视觉小说主分组（`PRIMARY_FORMAT_IDS`）

| 格式 id | 覆盖的引擎 | 扩展名 / 文件 | 状态 |
|---|---|---|---|
| `renpy` | Ren'Py 7 / 8 | `.save` | 已支持：zip 存档、缩略图、关键数值中文映射、rollback 同步 |
| `renpy-persistent` | Ren'Py 持久数据 | `persistent`（无扩展名） | 已支持：zlib + pickle，支持批量解锁画廊/成就 |
| `sugarcube` | Twine / SugarCube 2 | `.save` | 已支持：磁盘存档与剪贴板存档码 |
| `tyrano` | TyranoScript / TyranoBuilder | `.sav` | 已支持：URL 编码（含 `%uXXXX`）/ 纯 JSON / Base64，`f.*` / `sf.*` 变量与缩略图 |
| `kirikiri` | 吉里吉里 / KiriKiri Z / KAG | `.ksd` | 已支持：明文 UTF-16LE / UTF-8 及 Mode 0 / 1 / 2（zlib） |
| `json` | Naninovel、Unity Easy Save、通用 JSON | `.json` / `.es3` / `.nson` / `.bytes` | 已支持：gzip/deflate/zlib、ES3/AES 密码扫描、单字节 XOR 自动识别、XML plist |

### 其他引擎格式

| 格式 id | 覆盖的引擎 | 扩展名 | 备注 |
|---|---|---|---|
| `ini` | GameMaker / Godot ConfigFile | `.ini` / `.cfg` | 无损保留注释、引号与换行符，支持 Godot Variant 文本 |
| `gvas` | Unreal Engine 4 / 5（GVAS） | `.sav` | 无损修补标量、字符串与可解析结构体，带整数位宽校验 |
| `mvmz` | RPG Maker MZ / MV | `.rmmzsave` / `.rpgsave` | 完整页面（队伍/物品/装备/开关/变量/高级） |
| `vxace` / `vx` / `xp` | RPG Maker VX Ace / VX / XP | `.rvdata2` / `.rvdata` / `.rxdata` | 基于无损 Ruby Marshal |
| `wolf` | Wolf RPG Editor（≤ 3.279） | `.sav` | 无 `sniff()`，依赖 `detectFormat` 回退规则 |
| `rm2k` | RPG Maker 2000 / 2003 | `.lsd` | 基于 liblcf 树结构 |

> **关键约定**：多格式共用扩展名（例如 `.sav` 同时属于 `tyrano`、`gvas`、`wolf`）时，
> `detectFormat()` 会先依次调用每个候选格式的 `sniff(bytes)`；若均未命中，优先回退到**没有定义 `sniff()`** 的格式
> （如 `wolf`），因此**绝不能**给 `sniff()` 写过于宽泛的匹配条件！

## 还没覆盖的常见引擎（建议有真实样例再接）

| 引擎 | 存档大致形态（待用样例核实） |
|---|---|
| NScripter / ONScripter | 游戏目录下的 `.sav` / `nscript.dat` 体系 |
| Wolf RPG 3.28+ | 新版加密存档 |
| Unity Save Game Free | Base64 + Rijndael-256（32 字节块）+ PBKDF2-SHA1 |
| Godot 二进制（`var_to_bytes`） | Godot Variant 二进制序列化 |
| Siglus / RealLive / BGI / Artemis / CatSystem2 / Majiro | 各代自有容器，通常带压缩或加密 |

> 具体文件名、容器与加密方式**必须用真实存档核实**，不要盲猜格式。

## 接入一个引擎的完整步骤

1. **准备真实样例**（放到项目外的目录）。最有价值的是**同一进度、只改了一件事的两份**，
   diff 出来变化的字段即为目标数值。
2. 在 `src/formats/<id>/index.ts` 实现并导出 `SaveFormat` 对象：
   - 必填：`id`、`label`、`extensions`、`matches`、`read`、`write`、`loadDatabase`、`gameName`、`editor`、`tree`
   - 推荐：`sniff`（严格匹配特征，避免误抢扩展名）、`roundTripCheck`（打开时验证无损往返，失败自动只读保护）、
     `sameData`、`pages`、`namedVariables`、`summary`、`related`
3. 在 `src/formats/index.ts` 的 `RAW_FORMATS` 中注册；若属于视觉小说主分组，同步加入 `PRIMARY_FORMAT_IDS`。
4. 添加 `*.test.ts` 往返测试：验收标准只有一条——**未改动的存档必须能逐字节写回原文件**。
5. 若格式本质是 JSON、URL 编码、Base64、Hex 或单字节 XOR，优先复用 `src/formats/codecs.ts` 与 `src/formats/json/`。
6. 若格式包含自定义二进制，照 `src/formats/gvas/` 或 `src/formats/wolf/` 的模式设计：保留未知块原始字节，修改时精确重算长度头。

## 逐步收拢旧格式

如未来需要精简 inherited RPG 格式，只需删除对应格式目录、它在 `RAW_FORMATS` 中的注册项、
对应 `__fixtures__` 样例以及随格式附带的第三方许可文件，再跑 `npm run typecheck && npm test && npm run build` 即可。
