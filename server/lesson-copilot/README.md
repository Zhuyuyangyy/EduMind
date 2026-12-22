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
| `checks.js` | 公共工具：课标 id 清洗、方程答案代入核算、线性方程解析、作答解析 |
| `answer-validation.js` | 确定性答案校验与逐项报告，未知题型默认拦截 |
| `generation.js` | 模块内模型边界、超时与 JSON 检查；`mode: live/offline` 及明确降级原因 |
| `result-view.js` | 可离线打开的 HTML 校验 / 模式报告 UI，不依赖 EduMind 前端 |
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
- **LLM 模式**：配置模型后经模块内 `generation.js` 生成；课标库不存在的 id 被移除并标记 `unverified`；答案核算失败的题目被剔除并写入 `warnings` 与 `validationReport`；无法确定性验证的题目标记 `answerChecked: false`，禁止导出。任一层级不足 3 题则回退离线题库，报告仍保留被剔除题目的原因。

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
const { buffer, slides, validationReport, mode, degradationReason, warnings } = await exportLessonPptx(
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

CLI 同时写出 `<课件路径>.report.json` 与 `<课件路径>.report.html`。HTML 是自包含、无脚本/无联网的报告 UI，可直接离线打开；`renderLessonResultHtml(result)` 也可渲染生成器的结果，显示模式、原因、答案校验与分页警告。

- **章节顺序**：封面 → 教学目标（附课标 id）→ 教学重难点（含突破策略）→ 教学过程（各环节时长、对应目标）→ 例题精讲（含解答）→ 课前前测 → 三层作业（含推荐层级与答案）→ 中测 / 后测 → 课标对应表（表格）→ 课堂小结。每个章节至少 1 页，示例共 17 页。
- **可编辑**：全部为文本框和原生表格，不嵌入图片，可直接在 PowerPoint / WPS 中修改；16:9 版式。
- **中文字体**：所有文字设置 `Microsoft YaHei`（同时写入 latin / ea 字体与主题字体），缺字体的电脑会由 PowerPoint / WPS 自动回退到系统中文字体；文本语言标记为 `zh-CN`。
- **分页与防溢出**：文本块按字号估算分页；课标表手动分页、重复表头，显式写入每行高度与表格高度。单个超长单元格按列宽拆成续行，所有列的字符保留，`warnings` 给出 `{ code: 'table-row-split', rowIndex, parts, message }`，不静默截断。排版仍为保守估算，PowerPoint / WPS 的字体差异需要人工复核。
- **导出强制答案校验**：导出前重新核算例题、全部作业和前/中/后测，不信任缓存的 `answerChecked`、模型提供的 `check.solution` 或自报正确标记。`rejected` 与 `unsupported` 项同时从题目页和课标表移除。`validationReport` 包含逐项类型、编号、分组、状态、依据/原因，以及通过与拦截数量；之前生成阶段剔除的项目也保留在报告。
- **校验边界**：已知手写题库按题干匹配独立答案（包括选择、判断、带单位与多答案题）；题库外仅接受可解析、唯一解的线性方程和单个数值赋值形式的答案。开放题、未知选择/判断题、复杂应用题或未核实的长解答一律 `unsupported`，由教师复核后扩展确定性规则，不把模型自报答案当依据。
- 作业层级：若生成作业时传入了诊断结果，封面、作业页与小结会显示推荐层级及原因；示例脚本用一组前测作答（3/5，60%）得到「提高」层。

## 两种模式

- **LLM 模式**（`mode: "live"`、`degradationReason: null`）：设置 `LLM_API_URL` 与 `LLM_API_KEY`（可选 `LLM_MODEL`、`LLM_TIMEOUT_MS`）后，经模块内 `generation.js` 生成。输出中课标库不存在的 id 会被移除；输出不符合 schema 时自动回退离线模式。
- **离线模式**（`mode: "offline"`）：无需任何密钥，使用课标库与手写模板。`degradationReason: { code, message }` 区分 `missing-key`、`missing-url`、`timeout`、`non-json`、`empty-response`、`request-failed`、`invalid-output`、`forced-offline`、`offline-template`、`template-only`。空响应不能标记为 live。
- 导出汇总 `generationModes`，任一来源为 offline 则整份课件标为 offline；诊断题库目前固定 offline（`template-only`）。每页页脚及报告 UI 均显示 **Offline template mode** 与全部去重后的原因，不隐瞒部分来源降级。
- 模块只使用 Node 标准库与既有 `pptxgenjs`；不再导入 EduMind 的 `server/llm/provider.js`，可拆为独立仓库。测试注入 `options.generate` 或假 `fetch`，无需真实模型或密钥。

无法映射到课标条目的项目一律为 `curriculumIds: []` 且 `unverified: true`（例如学情中输入的易错点）。

## 测试

```bash
npm ci
npm test                                         # 全量
node --test server/lesson-copilot/*.test.mjs     # 仅本模块
```

测试覆盖：schema 合法性、每个目标/例题/作业/诊断题都有课标 id 或 unverified 标记、无环境变量时离线模式可用、例题/作业/诊断题答案代入方程自动核算、前测得分改变作业层级、对应表中缺少映射且未标记的项为 0、离线输出确定、LLM 输出清洗与回退；PPTX：是合法 zip 且含 `ppt/slides/*.xml`、页数与章节计划一致、章节标题 / 课标 id / 作业答案以可编辑文本出现、不含图片、所有形状在幻灯片边界内、长内容自动续页、两次生成的幻灯片 XML 完全一致（测试自带极简 zip 读取，不依赖第三方包）。

> 全量 `npm test` 会改写 `server/evidence-data/traces.json` 与 `server/store.json`；提交前只还原本次测试生成的变化，不覆盖开发者原有改动。

T1–T3 回归覆盖：所有现有题型的错误答案注入与实际 PPTX XML 排除、伪造校验标志、无 check / 未支持题型拦截、重复编号、生成后回退报告、回退重用编号与旧映射替换；200 行表格加超长内容/编号/课标单元格的逐字符 XML 保留；无 key、超时、非 JSON、六种空响应、假 HTTP 包装响应、UI 内容转义和逐页离线页脚。全量 76 项（原 41 项均保留），备课模块 58 项（原 23 项均保留）。
