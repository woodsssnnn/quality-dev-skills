# AGENTS.md

## What this repo is

通用 AI 质量门禁插件。整仓即插件，自带宿主强制执行层（hooks）+ 4 个精简技能 +
独立 verifier agent 模板 + 消融基准。仓库保持中立，不含任何领域专属内容。

设计立场（对照 FreeHand / pi 的评估结论）：**不给前沿模型规定流程，把确定性放进
harness 而不是 prompt**。模型面向的指令保持极小（4 个 SKILL.md 合计 ~6KB）；
强制力来自宿主钩子——模型不可绕过。

## Repo structure

```
quality-dev-skills/
├── gate/                     # 宿主强制门禁（PostToolUse）
│   ├── run-checks.js         #   入口：stdin 事件 → 规则匹配 → block 违规 exit 2
│   ├── rules.js              #   三层规则发现 + 匹配（builtin → packs → 项目 .qgw/rules）
│   ├── rules/                #   内置规则集（数据文件，42 条）
│   │   ├── secrets.json      #     密钥泄漏（13 条，含私钥/令牌/连接串/.env）
│   │   ├── migration.json    #     迁移安全（10 条：不可逆 DDL / 无 WHERE 全表操作）
│   │   ├── api-compat.json   #     API 兼容（8 条 removed 规则：删导出/路由/权限注解）
│   │   └── hygiene.json      #     工程卫生（11 条：调试残留/冲突标记/吞异常）
│   └── tests/run-tests.js    #   自测（node gate/tests/run-tests.js）
├── verify/receipt.js         # Stop 钩子：检测测试运行器 → 执行 → 哈希链凭证 .qgw/receipt.jsonl
├── hooks/hooks.json          # PostToolUse(Edit|Write|MultiEdit|Bash) + Stop 装配
├── mcp/
│   ├── dashboard-server.mjs  # 质量门禁面板 MCP 服务器（零依赖 stdio，复用 receipt.js 校验）
│   └── dist/panel.html       # 面板页面（构建产物，≤4MiB，离线 bundle）
├── mcp-app/                  # 面板 UI 源码（ext-apps SDK + esbuild；npm run build 重建 dist）
├── agents/verifier.md        # 独立验证者模板（只读、只跑不改、结论必须带 file:line）
├── skills/                   # 4 个技能（模型面向面，合计 ~6KB）
│   ├── verify-before-done/   #   完成前验证清单（≤300 词，清单非工作流）
│   ├── db-migration-gate/    #   迁移安全审查（+ 202 行确定性脚本 + pytest）
│   ├── api-design-review/    #   API 设计审查（+ 217 行确定性脚本 + pytest）
│   └── prd-parse/            #   PRD 1:1 解析（独立工具，与门禁核心无关）
├── evals/                    # 消融基准（3 臂协议 + 10 个场景，01=07 事故重放）
├── assets/logo.png
└── scripts/                  # install.sh / generate-manifest.py / check-banned-terms.sh
```

## Key facts for agents

- **中立性红线** — 仓库与提交记录不得出现任何来源项目品牌词；跑
  `bash scripts/check-banned-terms.sh` 自检（CI 同规则）
- **gate 规则是数据文件** — 加规则不改代码：仓库 `gate/rules/`（内置）→
  `.qgw/packs/<pack>/rules/`（包）→ 项目 `.qgw/rules/`（最高优先），同 id 后者覆盖
- **gate 纪律** — 编辑文件命中 block 规则会 exit 2 喂回错误，必须修复后继续；
  引擎自身故障一律放行（不得误伤 agent）
- **Stop 凭证** — 有未验证改动时 Stop 钩子自动跑测试运行器（npm test / go test /
  pytest / tsc，或项目 `.qgw/verify.json` 显式配置），失败阻断收工；凭证落
  `.qgw/receipt.jsonl`（SHA-256 哈希链），`node verify/receipt.js --verify` 可核链
- **事件流已移除** — 旧 0.9.x 的哈希链事件流/判题机/流程状态机已删；
  凭证链（receipt）承接其完整性职能
- **可视化面板（MCP App）** — ZCode 会话面板：凭证链/规则/消融/运行器四视图；
  服务器零依赖（mcp/dashboard-server.mjs），页面为官方 ext-apps 离线 bundle；
  改 UI 后在 mcp-app/ 跑 `npm run build` 重新生成 mcp/dist/panel.html
  （Claude Code 有 mcpServers 无 ui.surfaces——后者是 ZCode 扩展）
- **evals 是证据层** — 任何"能力提升"声明以 `evals/` 三臂消融结果为准，
  没跑过消融就别说"改善了输出"

## Install / update

```bash
# 插件市场（推荐）：ZCode / Claude Code 添加市场后一行安装
#   市场地址即本仓库地址（woodsssnnn/quality-dev-skills）

# 脚本安装（软链技能，改源码立即生效）
bash scripts/install.sh

# gate 门禁已在插件安装时由 hooks.json 自动装配，无需单独安装
```

## 提交前自检

```bash
bash scripts/check-banned-terms.sh          # 中立性
node gate/tests/run-tests.js                # gate 引擎自测
(cd skills/db-migration-gate/scripts && python -m pytest tests/ -q)
(cd skills/api-design-review/scripts && python -m pytest tests/ -q)
python scripts/generate-manifest.py --validate   # manifest 一致
```
