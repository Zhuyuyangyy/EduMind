# AI 备课搭档（lesson-copilot）· Day 1

面向 Cyberport「智賦香江」教育與文化創意賽道·场景13（智能課件與教學設計）。当前完成模块 1–2，示例章节为人教版七年级上册「一元一次方程」。

## 目录

| 文件 | 说明 |
| --- | --- |
| `curriculum/math-2022.json` | 课标条目库：《义务教育数学课程标准（2022年版）》中与一元一次方程相关的条目（id、原文、出处、核对状态） |
| `curriculum/index.js` | 条目库只读工具 |
| `schema.js` | 教学设计输出 schema（`lesson-design/v1`）与校验器 `validateLessonDesign()` |
| `lesson-design.js` | 教学设计生成器 `generateLessonDesign()` |
| `templates/yiyuan-yici-fangcheng.js` | 离线手写模板（一元一次方程） |
| `*.test.mjs` | 测试 |

## 课标条目库

- 原文来源：教育部官网 PDF <http://www.moe.gov.cn/srcsite/A26/s8001/202204/W020220510531636118932.pdf>（通知页标注“以此为准2022年5月9日”）。该 PDF 为扫描件，条目原文按页面图像逐字转录并人工核对，`printedPage` 为课标印刷页码，`pdfPage` 为 PDF 页序。
- 注意：2022年版课标中 7～9 年级称为 **第四学段**，因此 id 采用 `M22-4-…`。
- `verified: false` 表示原文未能逐字核对；这类条目保留但不可当作原文引用。
- 不要手工编造条目原文。新增条目时请同时填写 `source` 和核对方式。

## 用法

```js
import { generateLessonDesign } from './server/lesson-copilot/lesson-design.js'

const design = await generateLessonDesign({
  textbookVersion: '人教版',
  grade: '七年级上册',
  chapter: '一元一次方程',
  learnerProfile: { level: 'basic', commonMistakes: ['移项不变号'] }, // level: basic | intermediate | advanced
})
console.log(design.mode, design.objectives)
```

命令行快速查看：

```bash
node -e "import('./server/lesson-copilot/lesson-design.js').then(async m => console.log(JSON.stringify(await m.generateLessonDesign({chapter:'一元一次方程'}), null, 2)))"
```

## 两种模式

- **LLM 模式**（`mode: "llm"`）：设置了 `LLM_API_URL` 与 `LLM_API_KEY`（可选 `LLM_MODEL`、`LLM_TIMEOUT_MS`）时，经 `server/llm/provider.js` 生成。输出中课标库不存在的 id 会被移除并写入 `warnings`；输出不符合 schema 时自动回退离线模式。
- **离线模式**（`mode: "offline-fallback"`）：无需任何密钥，用课标条目库 + 手写模板生成确定性结果，并按学情 `level` 增减脚手架题 / 挑战题。没有模板的章节只生成待补充骨架。

无法映射到课标条目的项目一律为 `curriculumIds: []` 且 `unverified: true`（例如学情中输入的易错点）。

## 测试

```bash
npm ci
npm test                                         # 全量
node --test server/lesson-copilot/*.test.mjs     # 仅本模块
```

测试覆盖：schema 合法性、每个目标/例题都有课标 id 或 unverified 标记、无环境变量时离线模式可用、例题答案代入方程自动核算、LLM 输出清洗与回退。
