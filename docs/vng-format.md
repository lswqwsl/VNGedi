# 视觉小说存档接入指南

项目方向是**以视觉小说（VNG）存档为主要目标**。注册表已经改造过：格式可以分成
「视觉小说」与「附带支持」两组，组的成员写在 `src/formats/index.ts` 的
`PRIMARY_FORMAT_IDS` 里，改这一个数组就能调整，不用动 UI。

## 现在算作视觉小说的三种

| 格式 id | 覆盖的引擎 | 状态 |
|---|---|---|
| `renpy` | Ren'Py 7 / 8（绝大多数商业与同人视觉小说） | 已有，变量按名称列出 |
| `renpy-persistent` | Ren'Py 的 `persistent`：画廊、CG、成就的解锁状态 | 已有，变量按名称列出 + 批量修改 |
| `sugarcube` | Twine / SugarCube 2 的 HTML 视觉小说 | 已有，剧情变量按名称列出 |
| `json` | Naninovel、Unity Easy Save、以及任何纯 JSON 存档 | 已有，变量按名称 + 「高级」页全树 |

这四类排在最前，在「打开」对话框里合成一组叫 **视觉小说存档**
（`persistent` 没有扩展名，没法放进按扩展名过滤的对话框分组里，所以它在「所有文件」里选）。
RPG Maker 各代、Wolf RPG、rm2k 是继承下来的附带支持，排在后面。

> 一个引擎可以有多个格式：Ren'Py 的存档是 zip（`renpy`），跨存档的持久数据是
> zlib 压缩的 pickle（`renpy-persistent`），两者共用 `src/formats/renpy/variables.ts` 里的
> 变量遍历逻辑，只有容器和路径规则不同。


## 还没覆盖的常见视觉小说引擎

下面这些是玩家最常问「能不能改存档」的，目前都要靠「高级」页硬找，或者根本打不开。
每接一个都是纯收益：

| 引擎 | 存档大致形态（待用样例核实） |
|---|---|
| 吉里吉里 / KiriKiri Z | 游戏目录 `savedata/` 下的自有二进制存档 |
| TyranoScript（ティラノスクリプト） | 常见是浏览器 `localStorage` 导出的 JSON，或 `data/savedata/` 下的文件 |
| NScripter | 游戏目录下的 `.sav` / `nscript.dat` 体系 |
| Siglus / RealLive / BGI（Key、VisualArts 系） | 各代自有容器，通常带压缩或加密 |
| Artemis / CatSystem2 / Majiro | 自有二进制存档 |

> 上表只写了方向，具体文件名、容器、是否加密**必须用真实存档核实**。
> 不猜测格式，猜出来的解析器只会写坏存档。

## 接入一个引擎的完整步骤

1. **准备一份样例**（放到项目外的任意目录，或 `D:\v\VNGedi\samples\`）。最有价值的是
   **同一进度、只改了一件事的两份**：进游戏、记下金钱、买东西再存一次，
   两份存档 diff 出来变化的字段就是金钱。在 Issue 或 PR 里说明引擎、文件名与来源。
2. 按样例写 `src/formats/<id>/index.ts`，导出 `SaveFormat` 对象，
   实现 `matches` / `read` / `write` / `tree` / `editor`；如果存档里自带标题、
   游玩时长或预览图，再加一个可选的 `summary(save, filePath)`，它们会显示在界面顶部
   的存档信息条里（Ren'Py 的缩略图就是这么来的）。
3. 加进 `src/formats/index.ts` 的 `RAW_FORMATS`；如果它是视觉小说，
   把 `<id>` 也加进 `PRIMARY_FORMAT_IDS`。
4. 加 `src/formats/__fixtures__/<id>/` 与往返测试，验收标准只有一条：
   **没改过的存档必须能逐字节写回原文件**。这条过了，才敢让人拿去改真存档。
5. 至少再拿一份别人的存档（不同进度）跑一次，确认没有写死偏移。

## 模板：存档是 JSON

`src/formats/json/` 已经是一套完整的无损 JSON 读写（保缩进、保数字类型、
支持 gzip 与带密码的 Easy Save）。如果新引擎的存档本质是 JSON，
新格式就是它的一层薄封装：

```ts
import { SaveFormat } from '../types';
import { jsonFormat } from '../json';

/** 某引擎的视觉小说存档。 */
export const someVnFormat: SaveFormat = {
  ...jsonFormat,                 // 继承 read / write / tree / editor
  id: 'somevn',
  label: '某引擎视觉小说',
  hint: '存档在游戏的 savedata 目录里',
  extensions: ['sav'],           // TODO 按真实扩展名填
  matches: (filePath) => /\.sav$/i.test(filePath),
  sniff: (bytes) => {
    if (!jsonFormat.sniff?.(bytes)) return false;
    // TODO 找一个该引擎特有的顶层键，避免和别的 .sav 撞车
    return true;
  },
};
```

之后再按需要把金币、好感度这些字段映射过去（改 `editor` 里的 getter/setter），
就能从「变量」页按名字改，而不是在树里翻。

## 模板：存档是自定义二进制

照 `src/formats/wolf/`（XOR 加密的定长记录）或 `src/formats/rm2k/`（LCF 树）的结构写：

- `read` 返回 `{ data, meta }`，`meta` 里存回写需要的细节（密钥、压缩方式、原始长度、填充）；
- `write` 必须能逐字节还原没改过的存档；
- `tree.roots / children / valueOf / setValue` 让「高级」页能浏览全文——**先把这一层做出来**，
  字段映射可以以后慢慢加，玩家立刻就能用。

## 逐步收拢旧格式

方向定下来之后，`RAW_FORMATS` 里继承来的六类 RPG 格式可以按需删除：删掉格式目录、
它在 `RAW_FORMATS` 里的那一行、`__fixtures__` 里的样例，以及
`src/formats/{wolf,rm2k}/LICENSE-*.txt` 这类随格式走的第三方许可文件。
删完跑 `npx tsc --noEmit`、`npm test`、`npm run build` 确认没有残留引用。
