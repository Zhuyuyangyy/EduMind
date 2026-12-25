# VeriLesson / EduMind — RC1 evidence-hardening 报告

2026-12-25。本轮仅硬化证据与修复复现的边界问题，不增加教学功能或公网 live 功能。这是可审阅的 RC1 证据包，不是部署、正式发布、获奖或教学效果认证。

## 分支与基线

实际检出 `qoder/general-session-dqou4n` 的 HEAD 为 `240c341232b9a41ab7a7097fdd826716e5f85d65`，工作树干净；从该提交创建指定工作分支 **`qoder/general-session-r41day`**。未切换、编辑或推送 `main` / `feat/lesson-copilot`。最终 commit 与远端核对结果见交付时的 `publication.json` 和会话报告；本文件不编造自己的提交 hash。

## 本轮实跑结果（不是沿用数字）

| 检查 | 本轮结果 | 证据 |
| --- | --- | --- |
| 最终全仓库 `npm test`，启用 Chromium、清空模型 key/URL | **139 passed / 0 failed / 0 skipped / 0 cancelled / 0 todo** | `repository-final.log` |
| 最终模块 `node --test server/lesson-copilot/*.test.mjs` | **121 passed / 0 failed / 0 skipped**，是全量的子集，不相加 | `module-final.log` |
| `npm run build` | **exit 0**；包含 Tailwind、vue-tsc、Vite | `build-final.log` |
| 最初新增边界用例 | **14 passed / 1 failed**；复现 null 模型项异常，已修复后通过 | `hardening-initial.log` |
| 修复 null 项后的第一次全量 | **138 passed / 0 failed / 0 skipped**；之后修复 CJK 表格并增加一个回归用例，再跑最终 139 | `repository-first-138.log` |
| `lesson:e2e` | 运行成功生成 Sample 报告；**exit 2（live 验收未达成）**；真实模型 **未跑** | `e2e.log`、`e2e/summary.json` |
| 独立 Node service `/health`、`lesson:health` | 实际通过，监听 `0.0.0.0:4318`；Sample Mode，externalModelEnabled=false | `service.log`、`health.log` |
| 独立服务 Chromium 冷访/导出 | `/sample` 自动载入，Approve E1 → Export 两次点击，导出只有 E1；无页面错误/外部请求 | `judge-browser.json`、`judge-approved-one.pptx` |
| Docker build/container | **Pending / 未跑**：Docker 不可用；只检查已有配置并做静态回归 | `Dockerfile`、`deploy/lesson-review.compose.yml`、新增测试 |

用户提供的上一轮 **123/123** 为**沿用背景**，本轮没有冒充该轮重测；历史 RC1 的其他统计仍按历史记录保留。测试写入的两份已有 runtime JSON 只恢复本轮测试产生的变更，未作为证据打包。构建仍有旧 Browserslist 数据和大 chunk 提示，未为消除提示修改依赖。

## 实际改动与审批边界

新增本地可一键执行的 `lesson:e2e`、`lesson:health`、`lesson:compatibility`，重用现有生成、验证、持久化、审批和导出代码。环境模板只有空占位符；`.env.local`/生成目录忽略，Docker context 显式排除嵌套 env。Judge API 始终 Sample Mode，不新增公网模型开关。

新增 **16 个**回归用例（本轮测试文件中的实际用例数）：配置/占位符、无 key 与非零 live 验收退出码、本地 HTTP 401/空响应/非 JSON/schema/null 项、timeout，以及错答案、正确 Edit 后仍需重批、Reject 已批准项、Unverified 与混合未知 CCSS ID、Docker 配置、CJK 长表格行高。HTTP 回包和 timeout 是**受控 transport fixtures，不是真实模型**。

复现并修复两处：模型输出 schema 合格之后才遍历/清除审批，避免 null 项在降级前抛异常；表格专用行高采用 1.65 保守系数，避免 LibreOffice CJK 字体回退下长行覆盖页脚。没有改变数学支持范围或审批原则。

最终全量仍覆盖：未批准不导出、伪造 approval/cache 不生效、Edit 重验并失效旧审批、Reject 不进入原生文本/映射表、错误答案拦截、Unsupported 标为 Unverified、Controlled Test Case 即使修复答案也禁止整课审批/导出。未核课程依据即使数学通过，也必须显示 Unverified；这不被包装为已核教学对齐。

## 真实模型与 Judge 准备

沙箱未配置 key、URL、model：**真实外部模型未跑，未留任何 live 结果**。E2E 的实际组件均 offline；生成前 eligible=0。后续 harness-approved PPTX 使用自动测试动作，不是教师人工审批。现有 design/homework 模型路径可本地执行一次各自调用；失败显式 Sample，保留原因，诊断模块始终 offline。配置检查不等于 provider 健康；exit 2 不可写成 live 成功。

英文 README 提供 Mason 的 20 分钟目标检查路径（不是测得的耗时承诺），已有授权模型配置、本地健康检查、一步 E2E 和三张图的拍摄/合格判据。人工三图验收仍 Pending；交付的浏览器/报告图均明确为沙箱自动化证据。无需注册。新会话 `/sample` 无点击载入；普通 E1 批准加导出两次点击。冷启动可见 HTML/错误提示，不依赖数据库、模型或 frontend build。

已有 Dockerfile target、启动命令、health、非 root、只读容器、持久卷与 loopback 端口已核查。**容器构建、卷权限/重启实测、公网 HTTPS/代理/手机仍 Pending**。没有对外提交、注册、绑卡或付款。没有可宣称已验证的公网入口或 Preview 网关。

## PPTX 本轮兼容性实测

先生成双语压力课件，LibreOffice 初图复现中文长表格覆盖页脚，保留 `initial-zh-mapping-footer-overlap.png`，未将 XML 无损误报为视觉合格。

修复后重新生成和导入：LibreOffice **7.3.7.2** 成功将英文/中文 PPTX 转成 **51 / 41** 页 PDF，与计划完全一致；**23 / 16** 个原生映射表；第一长行分 **11 / 7** 个续行。ZIP CRC、所有 XML 解析、内部 relationship 目标、每页表头、原生表格的 ID/正文/课程依据全字符重建通过。PDF 全部 40 个 ROW marker 与 LONG-END 存在；所有抽取 word box 均在页面内；有限的映射内容/页脚位置检测通过。英文/中文首个映射页及中文目标页做了实图抽查，**不是全页字体视觉认证**。

字体声明 Microsoft YaHei，不嵌入；缺失时系统/editor 回退。本机 `fc-match` 默认返回 DejaVu Sans，不能据此断言 YaHei 或 CJK 字体已安装；实际中文抽图可读。字体回退、数学符号、全部续页、编辑/保存重开和打印仍需目标编辑器实测。**待 PowerPoint 实机核**；WPS 与 LibreOffice interactive edit/resave 也 Pending。Java warning 原样保留，但 headless import/conversion 完成。

## 50 题基准：真实与受控分开

**natural 真实模型 50 题：Planned / 未跑**，数量与准确率为 null，不填 0 冒充测量。无 key，不接入 mock 后宣称真实模型。真实模型下 controlled 对照也未跑；未来要先 peer-review reference，再保存原始模型输出，先跑 natural，不改写原输出，controlled 注入单独保存、单独统计。

另实跑已有**离线工程回归**：50 题手工 raw fixture（每年级 25）与独立 10 题 controlled injection。raw fixture：0 错答案、15 个正确但不支持而拦截、35 导出、0 错误导出、1 个课程依据 Unverified。controlled fixture：10 注入错误、10 拦截、0 导出。全部只是 synthetic fixture 的回归结果；不能当自然模型准确率、市场数据或真实教师效果。15 个正确 Unsupported 仍是未解决的支持范围限制。参考答案独立外审 Pending。

## 来源、商业与比赛边界

`PROVENANCE.md` 如实区分原 EduMind 与 2026 年 December 新模块的 Git 记录；香港比赛为用户声明的同时参赛意向，正式报名/提交/重复参赛许可未知。Best Youth 是待核资格/定位，不是获奖或已确认资格。官方名称、规则、年龄/团队条件、December 新模块资格全部 Pending。定价只是假设，没有编造价格、用户、市场、营收或访谈。

17 条 CCSS 白名单文件字节未改；本轮不重新声称 source-text 已独立复核。`not_verified`、8.F.B.5 尾部标题疑点、许可/署名及全面教学对齐外审继续 Pending。

## 证据文件清单

**仓库内可追踪**（相对仓库根）：
- `README.md`：英文 Judge Quickstart、Mason 操作/三图判据。
- `PROVENANCE.md`：December/参赛/Best Youth/定价/数据来源边界。
- `server/lesson-copilot/.env.example`、`evidence-e2e.mjs`、`healthcheck.mjs`、`compatibility-evidence.mjs`、`rc1-hardening.test.mjs`。
- `server/lesson-copilot/PPTX-COMPATIBILITY.md`、`README.md`、`deploy/VERILESSON-CHECKLIST.md`。
- `experiments/rc1-evidence/REPORT.md`、`verification.json`、`benchmark-fixture.json`、`e2e-summary.json`、`pptx-structure.json`、`judge-browser.json`。

**下载证据包内**（相对解压目录；完整列表/字节/SHA256 见 `manifest.json`）：
- `publication.json`：最终新分支/commit/远端与保护分支核对，交付时生成。
- `repository-final.log`、`module-final.log`、`build-final.log`、`hardening-initial.log`、`repository-first-138.log`。
- `e2e.log`、`e2e/summary.json`、`e2e/01-generated.{html,json,png}`、`e2e/03-harness-approved.{html,png}`、`e2e/harness-approved.pptx`、`e2e/export-report.json`。
- `health.log`、`service.log`、`judge-browser.json`、`judge-approved-one.{pptx,json}`、`judge-01-sample.png`、`judge-02-controlled.png`、`judge-03-approved-one.png`、`controlled-en.png`、`controlled-zh.png`。
- `compatibility-{en,zh}.{pptx,pdf,json,txt}`、`compatibility-{en,zh}-bbox.html`、`compatibility-{en,zh}-mapping.png`、`compatibility-zh-objectives.png`、`initial-zh-mapping-footer-overlap.png`。
- `compatibility-generation.log`、`libreoffice-conversion.log`、`pdfinfo-{en,zh}.log`、`pptx-structure.json`、`pptx-validation.log`、`verify-pptx.py`。
- `benchmark-fixture.json`、`benchmark-fixture.log`、`REPORT.md`、`PROVENANCE.md`、`verification.json`。

不交付持久化 signing secret/reviewer-grants、runtime 备份、真实 key、学生数据或私人链接。源代码保存在指定 outcome branch；重型 PPTX/PDF/截图作为独立下载证据，不假装已经参赛提交。

## Pending / 未解决

真实模型 E2E；真实模型 natural/controlled 50 题与参考外审；真实教师人工三图/审批；Docker 镜像、非 root 卷写入与正常重启；公网 HTTPS/Secure-cookie/代理/真实手机/Preview；PowerPoint/WPS 编辑保存与全部页面/字体/打印；15 题正确但不支持的数学范围；CCSS 疑点/许可/教学对齐；香港同时参赛与 Best Youth 的官方资格/规则；定价/用户/市场/营收验证。均未包装为通过。
