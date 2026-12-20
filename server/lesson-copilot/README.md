# AI 备课搭档（lesson-copilot）· Day 3

面向 Cyberport「智賦香江」教育與文化創意賽道·场景13（智能課件與教學設計）。当前完成：课标条目库、教学设计生成（Day 1），课标对应表、三层作业、前测/中测/后测诊断（Day 2），可编辑 PPTX 课件导出（Day 3）。示例章节为人教版七年级上册「一元一次方程」。

## 目录

| 文件 | 说明 |
| --- | --- |
| `curriculum/math-2022.json` | 课标条目库：《义务教育数学课程标准（2022年版）》中与一元一次方程相关的条目（id、原文、出处、核对状态） |
| `curriculum/index.js` | 条目库只读工具 |
| `schema.js` | 教学设计输出 schema（`lesson-design/v1`）与校验器 `validateLessonDesign()` |
| `lesson-design.js` | 教学设计生成器 `generateLessonDesign()` |
| `templates/yiyuan-yici-fangcheng.js` | 离线手写模板（一元一次方程） |
| `homework.js` | 三层作业（基础 / 提高 / 拓展）生成 `generateHomework()` 与层级推荐 `recommendTier()` |
| `diagnostics.js` | 前测 / 中测 / 后测 `generateDiagnostics()` 与评分 `scoreDiagnostic()` |
| `mapping.js` | 课标对应表 `buildCurriculumMapping()`，导出 `toJson` / `toCsv` / `toMarkdown` |
| `pptx-export.js` | 可编辑 PPTX 导出 `exportLessonPptx()`（pptxgenjs），分页计划 `planLessonSlides()` |
| `export-pptx.mjs` | 示例课件生成脚本（`npm run lesson:pptx`） |
| `checks.js` | 公共工具：课标 id 清洗、方程答案代入核算、作答解析 |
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

## Day 2：作业、诊断与课标对应表

```js
import { buildOfflineLessonDesign } from './server/lesson-copilot/lesson-design.js'
import { generateHomework } from './server/lesson-copilot/homework.js'
import { generateDiagnostics, scoreDiagnostic } from './server/lesson-copilot/diagnostics.js'
import { buildCurriculumMapping, toCsv, toMarkdown } from './server/lesson-copilot/mapping.js'

const input = { chapter: '一元一次方程', learnerProfile: { level: 'intermediate' } }
const diagnostics = generateDiagnostics(input)                       // 前测/中测/后测，每段 ≥3 题
const pre = scoreDiagnostic(diagnostics, 'pre', { 'PRE-1': 'C', 'PRE-4': 'x = 10' })
const homework = await generateHomework(input, { diagnosticResults: pre })
console.log(homework.recommendation)                                 // { tier: 'basic', reason: '前测得分率 40%…' }

const mapping = buildCurriculumMapping({ design: buildOfflineLessonDesign(input), homework, diagnostics })
console.log(mapping.summary)                                         // missingBothCount 应为 0
console.log(toMarkdown(mapping))                                     // 或 toCsv(mapping, { bom: true }) 供 Excel 打开
```

### 三层作业（`homework.js`，`homework/v1`）

- 基础 / 提高 / 拓展三层，每层 ≥3 题，每题含 `answer`、`solution`、`curriculumIds`；方程类题目带 `check: { equation, solution, variable? }`，测试会代入核算。
- **层级推荐**：先按学情 `level`（basic→基础，intermediate→提高，advanced→拓展）给出初判；若传入诊断结果，则按得分率覆盖：< 60% 基础，60%–85% 提高，≥ 85% 拓展。传入多次诊断时以最新一次（后测 > 中测 > 前测）为准。`recommendation.basis` 标明依据。
- **LLM 模式**：配置 LLM 后经 `server/llm/provider.js` 生成；课标库不存在的 id 被移除并标记 `unverified`；`check` 代入不成立的题目被剔除并写入 `warnings`；没有 `check` 的题目标记 `answerChecked: false`；任一层级不足 3 题则回退离线题库。

### 诊断（`diagnostics.js`，`diagnostics/v1`）

- 前测（已有基础：方程的意义、方程的解、等式的基本性质）5 题，中测（移项、去括号、去分母）4 题，后测（列方程解决实际问题并检验合理性）4 题。题型：`number`（填数值）/ `choice`（单选）/ `judge`（是/否）。
- `scoreDiagnostic(diagnostics, phase, responses)` 返回得分、得分率、等级（needs-support / on-track / mastered）、`suggestedTier` 以及按课标条目汇总的薄弱点 `weakCurriculumIds`。数值作答兼容 `x = 4`、`28/3` 等写法。
- 诊断目前只有离线题库（不走 LLM）。

### 课标对应表（`mapping.js`，`curriculum-mapping/v1`）

- 每行：`{itemType, itemId, text, curriculumIds, clauseExcerpts, unverified, group?}`，覆盖教学目标、重点、难点、例题、作业、诊断题；`clauseExcerpts` 与 `curriculumIds` 一一对应（原文前 40 字）。
- `coverage`：每条课标被多少项、哪些类型覆盖；`summary` 给出已映射数、unverified 数、缺少映射且未标记数（`missingBothCount`，必须为 0）及未覆盖的课标条目。
- 示例章节当前结果：40 项，39 项已映射，1 项 unverified（学情输入的易错点），7 条课标全部被覆盖。

## Day 3：可编辑 PPTX 课件导出

```js
import { exportLessonPptx } from './server/lesson-copilot/pptx-export.js'

// design / homework / diagnostics / mapping 可传入已生成的结果；缺省部分按离线模式补全
const { buffer, slides } = await exportLessonPptx(
  { design, homework, diagnostics, mapping },
  { outputPath: 'output/lesson-copilot/my-lesson.pptx' },   // 可选：同时写文件（自动建目录）
)
// buffer: Node Buffer（.pptx）；slides: [{ section, title, kind, estimatedHeight }]
```

生成示例课件（人教版七年级上册「一元一次方程」，离线、确定性）：

```bash
npm run lesson:pptx                       # 写到 output/lesson-copilot/yiyuan-yici-fangcheng.pptx（output/ 已加入 .gitignore）
npm run lesson:pptx -- /tmp/demo.pptx     # 自定义输出路径
```

- **章节顺序**：封面 → 教学目标（附课标 id）→ 教学重难点（含突破策略）→ 教学过程（各环节时长、对应目标）→ 例题精讲（含解答）→ 课前前测 → 三层作业（含推荐层级与答案）→ 中测 / 后测 → 课标对应表（表格）→ 课堂小结。每个章节至少 1 页，示例共 17 页。
- **可编辑**：全部为文本框和原生表格，不嵌入图片，可直接在 PowerPoint / WPS 中修改；16:9 版式。
- **中文字体**：所有文字设置 `Microsoft YaHei`（同时写入 latin / ea 字体与主题字体），缺字体的电脑会由 PowerPoint / WPS 自动回退到系统中文字体；文本语言标记为 `zh-CN`。
- **分页与防溢出**：按字号估算行数（中文/全角 1em、其他字符 0.55em，行高按 1.32×字号×行距，偏保守），超出正文区（5.55in）自动续页，标题加「（1/2）」；同一题目（题干 + 答案 + 课标）尽量不拆页，单段超过一页时按字数硬切；课标对应表按估算行高分页（不依赖 pptxgenjs 的 autoPage）。这是估算而非排版引擎，若改用更大字号或更窄字体请在 PowerPoint 中复核。
- 作业层级：若生成作业时传入了诊断结果，封面、作业页与小结会显示推荐层级及原因；示例脚本用一组前测作答（3/5，60%）得到「提高」层。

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

测试覆盖：schema 合法性、每个目标/例题/作业/诊断题都有课标 id 或 unverified 标记、无环境变量时离线模式可用、例题/作业/诊断题答案代入方程自动核算、前测得分改变作业层级、对应表中缺少映射且未标记的项为 0、离线输出确定、LLM 输出清洗与回退；PPTX：是合法 zip 且含 `ppt/slides/*.xml`、页数与章节计划一致、章节标题 / 课标 id / 作业答案以可编辑文本出现、不含图片、所有形状在幻灯片边界内、长内容自动续页、两次生成的幻灯片 XML 完全一致（测试自带极简 zip 读取，不依赖第三方包）。

> 注意：全量 `npm test` 会改写 `server/evidence-data/traces.json` 与 `server/store.json`，提交前请 `git checkout -- server/evidence-data/traces.json server/store.json`。
