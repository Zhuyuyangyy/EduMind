# VeriLesson · RC1 candidate

**From AI-generated to teacher-approved.** An English/中文 Grade 7–8 mathematics review prototype inside EduMind. The judge service runs **Sample Mode only**: deterministic offline templates and synthetic demo data, not a live external model or real student records. No model API key, database, account or EduMind login is needed for the judge workflow. The existing optional model generators can be checked separately with the local evidence harness below; this does not enable a public live-model feature.

## Judge Quickstart — RC1 evidence review

The three-minute review path below assumes Node.js **22+** and the locked dependencies are installed. Initial `npm ci` needs package-registry access and is not covered by a timing guarantee. These are local prototype instructions, not a claim of a deployed competition entry.

**1. Start VeriLesson**, from the repository root:

```bash
npm ci
npm run lesson:review
```

Keep that terminal running. Open **http://localhost:4318/** on the same computer and click **Sample Mode — Load demo lesson** once. It loads a fresh English Common Core **Linear equations** lesson with every item pending review. Alternatively, **http://localhost:4318/sample** auto-loads the same sample for a new session; reopening it preserves your current saved review. Switch to 中文 before clicking Sample Mode for a Chinese demo. Do **not** copy the root `.env.example`, enter a model key, or launch `npm run dev` for this path.

**2. Review and export.** Find card **E1**, inspect its displayed answer, deterministic result and curriculum evidence, then click **Approve**. **Export approved PPTX** now downloads an editable deck containing approved + passed content, excluding unreviewed items. **Read-only report** and **Report JSON** show what was blocked. Reload the page to confirm your saved approval persists. An automated answer check is not teacher approval; source-text evidence is not comprehensive teaching alignment.

**3. See a deliberate interception.** Click **Controlled Test Case**. Card **E2** displays injected `x = 999` in red while the independent solver returns `x = 4`. This is a controlled injection, **not a natural model error**; approval and export of the entire controlled lesson are forbidden. Click **Sample Mode — Load demo lesson** to return to a fresh ordinary sample, then review again. No sample is auto-approved.

**If blocked:** keep using the same browser/session to access its lessons; other sessions cannot read them. A 429 means wait for `Retry-After`, not bypass the limit: Sample Mode still obeys API rate limits. If port 4318 is occupied, stop your own conflicting service or set `VERILESSON_PORT` before starting. Data persists under ignored `output/verilesson/reviews`; do not delete it to reset budgets. The service binds all interfaces, so restrict it to trusted local access until the public-deployment gates are met.

### Verification and deployment

```bash
npm test
npm run build
```

To include browser tests, use an installed Chromium executable; the Linux validation command is:

```bash
VERILESSON_BROWSER=/usr/bin/chromium LLM_API_KEY= LLM_API_URL= npm test
```

Without `VERILESSON_BROWSER`, browser cases are explicitly skipped; do not report skips as passes. The root build checks the shared EduMind frontend; VeriLesson itself serves its review HTML directly and needs no frontend build to start.

See the [VeriLesson service contract](server/lesson-copilot/README.md), [deployment checklist and unverified gates](deploy/VERILESSON-CHECKLIST.md), [historical RC1 evidence](server/lesson-copilot/RC1.md) and [PPTX compatibility boundaries](server/lesson-copilot/PPTX-COMPATIBILITY.md). No public entry URL, HTTPS deployment, live-model benchmark or educational-effect claim is asserted here.

### Judge operator: health and isolated Docker target

`npm run lesson:health` checks the running local service, without printing a key or calling a provider. `/health` must return `ok:true`, `service:VeriLesson`, `sampleMode:true`, `externalModelEnabled:false`. Opening `/sample` in a fresh browser needs **zero clicks** to load; **Approve E1 → Export approved PPTX** needs two clicks. No registration. The page serves HTML immediately while sample data loads; cold-start browser verification is local, not a deployed-host claim.

```bash
docker compose -f deploy/lesson-review.compose.yml up --build -d
docker compose -f deploy/lesson-review.compose.yml ps
npm run lesson:health
```

The existing `Dockerfile` target `lesson-review` runs non-root, with a health check and persistent storage; Compose publishes loopback only. **Docker build/container execution: Pending (Docker unavailable in the evidence sandbox).** Do not use the root EduMind Compose file. No new account, payment, external submission or public deployment was performed.

### Mason: local real-model evidence attempt (hard stop at 20 minutes)

Prerequisites: Node 22+, locked dependencies/registry access, an **existing authorized** compatible HTTPS provider endpoint/key/model, and optionally installed Chromium. Start a **20-minute operator timer** and stop at the limit: missing configuration, slow installation, provider permission/cost uncertainty or incomplete screenshots stay **Pending**, not a reason to register, bind a card, pay or substitute a mock. This is a bounded checklist, **not a measured setup-time guarantee**. Confirm existing provider usage authorization before making the two calls; no new payment is authorized here. Keep generated files local until privacy-reviewed.

1. Run `npm ci` if needed. Copy `server/lesson-copilot/.env.example` to ignored `server/lesson-copilot/.env.local`. Fill **only locally** `LLM_API_URL` (full HTTPS chat-completions endpoint without embedded credentials/query), `LLM_API_KEY`, `LLM_MODEL`; optionally set `VERILESSON_BROWSER` to installed Chromium. Never photograph credentials. IP/loopback/reserved fixture hosts are deliberately rejected by the evidence readiness check; configuration still does not authenticate provider provenance. If existing shell variables are blank they override `.env.local`: remove those shell overrides locally, not by committing secrets.
2. Run **`npm run lesson:e2e -- --check`**, then **`npm run lesson:e2e`** once. Check exit **0** is configuration only, not provider health. Actual E2E uses **one call per existing design/homework generator, fixed 30-second timeout each, no retries**, followed by persisted independent checks, automated harness approval and native PPTX. Each invocation creates a fresh ignored `output/verilesson/e2e/run-*` directory, printed as `evidenceDirectory`; inspect **that run's** `summary.json` and `01-generated.html`, never an older deck. Actual exit **0** requires both generators live, eligible answer content from both and a nonempty harness export. Exit **2** means live acceptance not achieved; exit **1** means requested screenshots failed. Inspect component fallback reasons and `liveAcceptance`; diagnostics always remain offline. Provider identity, human approval and model accuracy are **not** certified by exit 0. `--sample` makes no provider calls and retains exit 2. Natural 50-question evaluation is not run by this command.
3. Open that run's `01-generated.html` locally. In a separate terminal run `npm run lesson:review`, then `npm run lesson:health` in another. Use the no-key judge path for **manual** controlled interception and **Sample Mode** review/export. Real-model artifacts are private harness evidence, not a live HTTP judge service. Finish the three screenshots below within the hard-stop window or mark missing evidence Pending. Do not replace manual approval with the harness's automatic approvals.

Capture these **three screenshots**, without secrets or student data:

| Screenshot | Capture | Acceptance criterion |
| --- | --- | --- |
| 1 — provenance/mode | Top of this run's `01-generated.html`, component modes and initial eligibility | Design + homework show `Live model mode` only after actual authorized provider calls; diagnostics remain Sample. Record provider/model provenance privately, not the key or endpoint. Either fallback means **real-model acceptance Pending** with its reason retained. Initial eligible count is zero. |
| 2 — controlled interception | Judge UI Controlled Test Case: E2 plus disabled approval/export (a second crop may supplement this item) | Explicit **injected, not natural** label; displayed `x = 999`, independent `x = 4`, failed/red, approval and whole controlled export blocked. |
| 3 — manual approved-only export | Replace the controlled lesson with **Sample Mode — Load demo lesson**, Approve E1, export and open the downloaded PPTX next to its report | One eligible item; native E1 present; E2/unreviewed/rejected content absent. Record editor/version, repair warnings and font substitution. This is **manual Sample Mode review**, not real-model or real-student evidence. `03-harness-approved.html` cannot replace manual approval. |

**Current evidence (2026-12-27): 158 repository tests passed / 0 failed / 0 skipped; module subset 140 / 0 / 0; build exit 0.** Real external model **Not run**; no configuration supplied. Actual no-key E2E returned **2**, and local browser tests proved visible cold-start shell, recoverable API failure and two-click approval/export. LibreOffice imported fresh English/Chinese stress decks into 51/41-page PDFs; **PowerPoint/WPS actual-device validation Pending**. Docker/public deployment/phone Preview remain Pending. Natural and real-model controlled 50-question arms remain **Planned**; the separately executed 50 offline + 10 injected fixtures are not model accuracy. See [current evidence report](experiments/rc1-evidence/REPORT.md), [separated benchmark plan](experiments/rc1-evidence/benchmark-plan.json) and [PROVENANCE.md](PROVENANCE.md) for December-module history, Dubai/Hong Kong intent, Best Youth eligibility Pending and pricing hypotheses. No verified user, market, revenue or prize claims.

---

# EduMind · 智学星枢

> 一个把学习画像、路径规划、检索辅助、智能辅导和效果反馈连接起来的个性化学习系统。  
> A personalized learning workspace with traceable agent workflows.

**项目类型**：全栈学习系统原型 · 软件杯 A3 赛题作品  
**主要技术**：Vue 3 · TypeScript · Pinia · Node.js · RAG · 多智能体编排

[功能与演示](#功能与演示) · [技术架构](#技术架构) · [本地运行](#本地运行) · [验证方式](#验证方式) · [设计边界](#设计边界)

---

## 项目概览

传统学习应用通常将学情分析、资源推荐、辅导与测评拆分为独立页面。EduMind 希望建立一个**可追踪的学习反馈闭环**：学习者的信息进入画像与路径模块，系统选择资源并提供辅导，测评后的证据再用于更新学习建议。

| 关注点 | 当前实现 |
| --- | --- |
| 学习闭环 | 画像、资源、路径、辅导、评估、反思的协调流程 |
| Agent 工作流 | 7 个专业 Agent 与编排器，见 `server/agents/` |
| 检索增强 | 本地 96 维 hash embedding，结合标签与关键词检索 |
| 可解释性 | Agent trace、证据查看与执行路径可视化 |
| 模型接入 | 可配置 OpenAI-compatible API；未配置时提供受限 fallback |
| 应用形态 | Vue 前端 + Node.js API；MySQL 为可选组件 |

这个仓库是**可本地演示的应用原型**，不代表已经完成大规模真实学习效果验证，也不承诺公网服务持续可用。

## 功能与演示

**建议从以下页面体验：**

1. **学习主页（`/home`）**：学习状态、推荐路径与阶段性反馈。
2. **学习画像（`/profile`）**：查看学情信息与个性化建议。
3. **路径规划（`/learning-path`）**：围绕学习目标组织推荐步骤。
4. **智能辅导（`/tutoring`、`/dialogue`）**：与辅导模块交互。
5. **效果评估（`/evaluation`、`/reverse-evaluation`）**：查看测评结果、反馈与路径调整信息。

另外包含资源模块、执行流程与管理侧页面。具体路由以 [`src/router/index.ts`](src/router/index.ts) 为准。

<details>
<summary>仓库中的界面素材</summary>

<p align="center">
  <img src="./public/login.png" alt="EduMind 登录页素材" width="48%" />
  <img src="./public/manager.png" alt="EduMind 管理端素材" width="48%" />
</p>

</details>

## 技术架构

```mermaid
flowchart LR
    U["学习者"] --> UI["Vue 3 / TypeScript"]
    UI --> API["Node.js API"]
    API --> O["Agent Orchestrator"]
    O --> P["学习画像与路径 Agent"]
    O --> T["辅导、评估与反思 Agent"]
    O --> R["检索与知识库"]
    O --> L["可选的模型 API"]
    O --> E["Trace / Evidence"]
    E --> UI
```

- **前端**：Vue Router、Pinia、Three.js / ECharts 等视觉与交互能力；页面代码见 [`src/views/`](src/views)。
- **后端**：Node.js API、学习编排与证据记录，代码见 [`server/`](server)。
- **Agent**：学习画像、资源、路径、知识路径、辅导、评估与反思，见 [`server/agents/`](server/agents)。
- **RAG**：本地哈希表示与混合检索；这**不是**独立向量数据库方案，不能把它描述为生产级语义向量检索。
- **模型调用**：可选外部模型；无密钥或模型调用异常时，部分路径使用确定性/受限 fallback，结果应与真实模型推理区分。

## 本地运行

**前提：** Node.js 20+、npm。MySQL 8、Docker Desktop、兼容 API 的模型密钥是可选或特定部署方式需要的组件。

在仓库根目录执行：

```bash
npm ci
cp .env.example .env
npm run dev
```

PowerShell 可以把第二行改为：

```powershell
Copy-Item .env.example .env
```

`npm run dev` 同时启动 API 与前端开发服务。

| 地址 | 用途 |
| --- | --- |
| `http://localhost:5174/` | 前端开发页面 |
| `http://localhost:8788/api/health` | 后端健康检查 |

<details>
<summary>本地评审演示账号</summary>

仅用于本地 Demo，不对应真实学习者。账号为 `reviewer`，演示密码为 `Zhixue2026!`。请勿将演示认证配置不加修改地用于公网；管理员访问默认关闭，需单独配置。

</details>

**可选模型接入**：通过环境变量 `LLM_API_URL`、`LLM_API_KEY` 与 `LLM_MODEL` 配置。不要把真实密钥提交到 Git；仅提交 `.env.example`。

Docker 部署方案见 [`Dockerfile`](Dockerfile) 与 [`docker-compose.yml`](docker-compose.yml)，它与上面的免外部依赖开发模式不同，需先配置数据库与模型相关环境变量。

## 验证方式

下面是仓库 [`package.json`](package.json) 提供的验证入口；**本 README 更新不等于重新执行或认证这些测试结果**。

```bash
npm test
npm run build
npm run experiment:rag-contest
npm run experiment:anomaly
```

学习闭环实验依赖已启动的 API：在一个终端保持 `npm run dev`，另一终端执行：

```bash
npm run experiment:learning-cycle
```

代码与研究脚本分别在 [`server/`](server)、[`experiments/`](experiments)；前端测试位于 `src/` 与服务端测试文件中。

## 设计边界

- **应用研究原型**，不是已证明可以提升真实教育结果的正式教学系统。
- **检索实现有边界**：96 维 hash embedding 与标签、关键词混合，不能当作通用预训练语义 embedding。
- **模型能力有边界**：真实模型调用和本地 fallback 必须区分；离线演示可用并不表示在线模型已通过验收。
- **数据与权限**：公开仓库仅提供演示代码与相应数据路径，部署真实服务前仍需审核权限、密钥、隐私与日志保留策略。
- **第三方资源**：使用须遵守 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)，不能默认所有素材可再分发。

## 从哪里读源码

| 想了解什么 | 推荐入口 |
| --- | --- |
| 前端路由与页面 | [`src/router/index.ts`](src/router/index.ts) · [`src/views/`](src/views) |
| Agent 结构与编排 | [`server/agents/`](server/agents) |
| API 服务与数据流 | [`server/index.js`](server/index.js) |
| 知识检索 | [`server/knowledge-base/`](server/knowledge-base) |
| 评测脚本 | [`experiments/`](experiments) |
| 环境与部署 | [`.env.example`](.env.example) · [`docker-compose.yml`](docker-compose.yml) |

---

<sub>EduMind is an educational engineering prototype. Its repository documents implemented workflows and verifiable entry points rather than promising educational efficacy.</sub>
