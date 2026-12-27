# VeriLesson 迪拜参赛证据硬化与提交准备

2026-12-27。本轮只硬化现有证据路径、补边界回归和更新真实记录，不增加教学功能或公网 live 功能。**可供审阅，不等于已部署、正式参赛提交、获奖或教学效果认证。**

## 先行核对（编辑之前已执行）

仓库 `zhuyuyangyy/edumind`，起始分支 `qoder/general-session-r41day`，初始工作树干净。HEAD **正好等于**上一批交付 `8f7a6d636b3b45072a5334c5a3b84763a167ec19`，不存在起点差异；`240c341232b9a41ab7a7097fdd826716e5f85d65` 是其祖先，两者之间只有上一批交付提交。由该已验收 HEAD 创建指定新交付分支 **`qoder/general-session-g171ah`**。

实际 `git ls-remote` 并只读 fetch 核对：

| 保护分支 | 远端 HEAD | 与起始 HEAD 的关系 |
| --- | --- | --- |
| `main` | `a3b2c2fc76e1615ee95aea4cb45172e8ced9e69a` | 是祖先；起始 HEAD 多 13 个提交，远端独有 0 |
| `feat/lesson-copilot` | `5e98d5b51733e3b33a36bff392b0dd301e856c4b` | 是祖先；起始 HEAD 多 10 个提交，远端独有 0 |
| `qoder/general-session-r41day` | `8f7a6d636b3b45072a5334c5a3b84763a167ec19` | 与初始本地 HEAD 相同 |

没有切换、修改或推送 `main` / `feat/lesson-copilot`；只读更新本地 remote-tracking 信息不改变远端。最终提交与发布核对在交付证据包 `publication.json` 中记录，避免本报告编造自身 commit hash。用户提供的 **139/0/0 全量、121/0/0 模块、build 0** 是上一批已验收记录，不冒充本次实跑。

## 本轮实际执行结果

| 检查 | 结果 | 下载证据包文件 |
| --- | --- | --- |
| 全仓库 `npm test`，启用 `/usr/bin/chromium`，模型 key/URL/model 为空 | **158 通过 / 0 失败 / 0 跳过 / 0 cancelled / 0 todo** | `repository-final.log` |
| 模块 `node --test server/lesson-copilot/*.test.mjs` | **140 / 0 / 0**，为全量子集，不相加 | `module-final.log` |
| 新增证据/冷启动文件的 focused run | **40 / 0 / 0**，也是子集 | `focused.log` |
| `npm run build`：Tailwind、vue-tsc、Vite | **exit 0** | `build-final.log` |
| 无配置 `npm run lesson:e2e` | 实际生成 Sample 证据，**exit 2，live 验收未达成** | `e2e.log`、`e2e/run-*/summary.json` |
| 独立 Node Judge 服务 | `0.0.0.0:4318` 监听；启动调用结束后另行实测 `/health`、`/sample` HTML、`lesson:health` 成功 | `service.log`、`health.log` |
| 独立服务 Chromium | 新会话自动载入、Approve E1 → Export 两次点击、刷新保留审批、下载成功、无 page error | `judge-service-browser.json`、`judge-service-approved.pptx` |
| 浏览器冷启动回归 | API 暂挂时 HTML 外壳可见；API abort 后显示错误、按钮恢复并可重新载入；普通样例两次点击导出 | `repository-final.log`、`judge-browser.json` |
| Docker 镜像/容器 | **Pending / 未跑：本机 Docker 不可用**；已有配置仅静态回归通过 | 原 `Dockerfile`、`deploy/lesson-review.compose.yml`、测试日志 |
| 双语压力 PPTX + LibreOffice 导入转 PDF + 校验 | **实际通过**，51/41 页；边界详见下节 | `compatibility-*`、`pptx-validation.json`、校验日志 |

第一轮 focused、全量、模块和构建均通过，没有隐去失败或跳过。构建仍提示旧 Browserslist 数据与大 chunk；未为消除提示改依赖。全仓库测试确实改写了 `server/evidence-data/traces.json`、`server/store.json`；已核实这些差异由本轮测试产生，交付前仅恢复这两个文件，不夹带 runtime 数据。

## 1. 真实模型 E2E 与 Mason 操作

在**已有** `lesson:e2e` 中修正证据边界：IP、loopback、保留 fixture 域名不能通过真实 provider 就绪检查；配置仍不证明 provider 身份。两个现有可用模型生成器每个固定 **30 秒上限、一次调用、无重试**，不受无限制环境 timeout 覆盖。每次 CLI 写入独立 `run-*` 目录，旧 PPTX 不会混为新证据。请求截图失败时保留生成 summary、标 Failed，并非零退出。

实际 E2E exit 0 还要求 design/homework 都 live、双方均有经独立检查的 eligible 答案内容以及非空 harness 导出；只有 Sample 或只成功一个组件不会给绿灯。**这不是模型准确率、provider 身份或人工审批认证。** Diagnostics 始终 offline，Judge HTTP 服务始终 Sample Mode。

本机无 key/endpoint/model：**真实外部模型 Not run**；accepted live components 为空，`liveAcceptance.passed=false`。自动 harness 导出了 44 个合格的 Sample 条目，仅是自动回归动作，不是教师审批。真实模型成功路径、授权 provider 溯源/用量权限均 Pending，没有拿 mock 充数。

英文根 README 已给 Mason 的 **20 分钟硬停止清单**：只使用已安装/可安装的锁定依赖与已有授权配置；缺前提、安装延误或用量/费用权限未知就停止并标 Pending，不注册、不绑卡、不付款。20 分钟是操作预算，不是测得的安装/人工截图时间保证。

三张人工截图清单：

1. **模式/来源**：本次 `01-generated.html` 顶部，design + homework 实际 live，diagnostics Sample，初始 eligible=0；有 fallback 就原样保留，live Pending。
2. **受控拦截**：E2 显示注入 `x=999`、独立 `x=4`、failed 红色、Approve 和整课 Export 禁用；明确非自然错误。
3. **人工 Sample 批准导出**：替换受控课，人工批准 E1，导出并在实际编辑器旁展示报告；只有 E1 eligible，其他未审批项不导出，记录编辑器/字体/repair warning。不能把它称为 live 课或用 harness-approved 代替人工。

**Mason 人工三图和真实教师审批仍 Pending。** 本包的 UI/报告图片来自沙箱自动化；第三张 UI 图不是实际 PowerPoint 打开图。

## 2. Judge 部署准备与冷启动

复用已存在的 Docker `lesson-review` target：非 root、health、只读文件系统、持久卷、loopback 发布端口、capability drop。无数据库/模型 key/账号依赖，`/sample` 新会话零点击载入；E1 批准和导出需要两次点击。Dockerfile/Compose 未为本轮新增功能而改动。

实际运行的是隔离 Node 服务，不是容器。浏览器同时验证了局部服务工厂和独立后台进程。延迟/失败的 sample API 不造成白屏；可见标题/按钮/错误并能恢复。**局部 API 延迟测试不是云平台冷启动、手机网络或公网 HTTPS 保证。**

Docker build、容器启动、非 root 卷写入/重启、公网代理/HTTPS/Secure cookie、真实 judge 手机与 Preview 网关均 Pending。没有可宣称已验证的公网入口；未对外提交、创建账号、绑卡或付款。

## 3. 新增校验/审批边界

新增 **19 个实际回归用例**：8 个 fixture/loopback/IP endpoint 就绪否定、2 个重复运行/截图失败证据用例、6 个非唯一/非线性/零分母/多未知数/矛盾长解答拦截、1 个非法编辑/跨条目 fingerprint/stale action 不改持久化版本和历史、2 个浏览器冷启动/失败恢复用例。已有 HTTP 401/非 JSON/schema/null/timeout fixtures 继续运行，明确不是真实模型。

未扩大数学支持范围。无解/恒等式/非线性/多变量等正确答案仍可能 Unverified；伪造缓存或审批、过期版本/fingerprint、未批准/Reject 内容、受控课答案修复后整课导出禁止等既有 gates 均全量覆盖。

## 4. PPTX 兼容实测

本轮重新生成英文/中文合成压力课件；LibreOffice **7.3.7.2** 实际导入转为 **51 / 41 页 PDF**，与 slides 计划相同，原生映射表 **23 / 16**，首长行 **11 / 7** 个续行。Java warning 保留，转换成功。

`verify-pptx.py` 实跑通过 ZIP CRC、全部 XML 解析/内部 relationship 目标、每个原生映射表重复表头、ID/正文/课程依据全字符重建、PDF 全部 40 个 ROW markers/LONG-END、抽取 word box 页内边界。普通 Judge 下载的原生 PPTX 有 E1，没有 E2/E3/E4/HW-B1/PRE-1/`x=999`。

英文 PDF 页 28、中文页 25 实图抽查：长表内容可读，所查页面未见页脚覆盖。**仅抽查，不是全页/全字形认证。** 字体声明 Microsoft YaHei、不嵌入；本机 `fc-match` 返回 DejaVu Sans，中文实际通过系统 fallback 可读，不能据此说 YaHei 已安装。

**待 PowerPoint 实机核**：PowerPoint/WPS 无修复打开、原生编辑/保存/重开、所有续页、字体替换/数学符号/打印；LibreOffice interactive edit/resave 与人工教师审批也 Pending。不得将 headless PDF 转换冒充目标编辑器兼容认证。

## 5. 来源、商业与参赛边界

`PROVENANCE.md` 核对 12 月提交日期，明确 VeriLesson 是既有 EduMind 中的 December 新模块，不是把整个旧平台说成新发明。迪拜准备与同时香港参赛均按用户声明记录；确切赛事名称/规则/报名/提交/重复参赛许可/资格未知，全部 Pending。Best Youth 仅为待核类别/定位，不是获奖或确认符合年龄条件。

定价只是假设；无真实用户、市场规模、访谈、收入、付费试点或教学提升数据，不引入数值定价假设。17 条 CCSS 白名单字节不改；保留 `not_verified` 和 `8.F.B.5` 尾部标题疑点。来源/授权/署名和全面教学对齐外审 Pending；本轮没有重新声称独立核了 standards 原文。

## 6. 50 题基准严格分臂

`benchmark-plan.json` 明确：natural 原始真实模型输出先独立留存/hash，不修补、不注错；controlled 只对副本注入，记录 before/after/source hash，独立统计。真实 provider 权限和 references 外审须先完成。**natural 50 题与真实模型 controlled 臂仍 Planned / 未跑，实际数量、准确率、成本为 null。** `lesson:e2e` 的一课不是 50 题；`lesson:benchmark` 仅运行离线工程 fixtures。

本轮实际离线结果：50 题 raw fixture，0 错答案，15 个正确但不支持而拦截，35 导出，0 错误导出，1 个课程依据 Unverified；单列 10 个 controlled injection，10 错/10 拦截/0 导出。只是合成回归，不是自然模型准确率。15 个正确 Unsupported 和参考答案独立外审继续列为限制。

## 可追踪证据与下载文件

仓库：根 `README.md`、`PROVENANCE.md`；部署 checklist；模块 E2E/环境模板/边界及冷启动测试/README/PPTX checklist；`experiments/rc1-evidence/verification.json`、`e2e-summary.json`、`judge-browser.json`、`judge-service-browser.json`、`benchmark-fixture.json`、`benchmark-plan.json`、`pptx-validation.json`、`verify-pptx.py`、本报告。旧 `pptx-structure.json` 是上一批历史记录，不冒充本轮证据。

独立下载证据包：本轮测试/构建/E2E/health/LibreOffice/校验 logs；生成与自动审批 HTML/JSON/PNG/PPTX；普通 Judge E1 deck/report 和三张自动 UI 图；双语压力 PPTX/PDF/JSON/text/bbox 与映射页图；结构化结果、报告/PROVENANCE/README、`publication.json`、每个最终文件的 SHA256/字节 `manifest.json`。不含 `.env.local`、signing state、reviewer grants、持久化 runtime 目录或学生数据；不交付不相关的大型 budget 截图。

## Pending / 未解决清单

真实外部模型 E2E、provider 溯源/已有用量或费用权限；Mason 人工三图/真实教师审批；natural/controlled 真实模型 50 题与 references 外审；Docker 镜像/容器/卷/重启；公网 HTTPS/代理/Secure cookie/手机/Preview；PowerPoint/WPS 编辑保存与全页字体/打印；15 题正确 Unsupported；CCSS 疑点/授权/教学对齐；迪拜/香港并赛与 Best Youth 官方规则/资格；定价/用户/市场/收入验证。**均未包装为通过；没有擅自用真实 key、付款或对外提交。**
