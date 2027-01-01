# Changelog

All notable changes to this project are documented here.

> **权威版本历史（机器可读）在 [version.json](version.json)** —— 本文件仅做导航与摘要。
> The authoritative, machine-readable history lives in [version.json](version.json);
> this file is a navigation summary.

## Recent Releases

### 1.1.0.0 (2027-01-01)

- **质量门禁可视化面板**（ZCode MCP App）：凭证链时间线（哈希链完整性徽标 + 每次验证的命令/退出码/耗时）、42 条规则总览、消融结果、验证运行器四视图，主题自适应
- 零依赖 MCP stdio 服务器复用 receipt.js 校验逻辑（单一事实源）；面板 UI 经官方 `@modelcontextprotocol/ext-apps` 离线 bundle（449KB）
- 双清单接线：`.zcode-plugin` 含 `mcpServers` + `ui.surfaces`；`.claude-plugin` 含 `mcpServers`（`ui.surfaces` 为 ZCode 扩展）

### 1.0.0.0 (2027-01-01)

- **10× 精简**：删除流程状态机（1,718 行 gate-enforcer）与全套流程产物机器、7 个平台适配层、
  skill-optimizer、qgw-init、shared 模板、旧 governance 事件流运行时（245 → ~45 文件）
- **能力换防**：宿主强制门禁收拢为 `gate/`（PostToolUse，42 条内置规则四规则集），
  新增 `verify/` Stop 哈希链凭证（自动检测测试运行器，失败阻断收工）
- **skills 收敛**：4 个精简技能 + `agents/verifier.md`（结论必须引用 file:line）
- **测量优先**：新增 `evals/` 3 臂消融协议 + 10 场景（01=07 事故重放）；
  无 ablation 证据不声明"改善了输出"

### 0.9.0.1 (2026-10-19)

- ZCode plugin mechanism adaptation: `platforms/zcode/` adapter +
  self-contained plugin builder (`scripts/build-zcode-plugin.py`)

### 0.9.0.0 (2026-10-19)

- **governance/**: code-level governance runtime — declarative PostToolUse rule
  gating (block via exit 2), verification machine receipts, SHA-256 hash-chained
  event stream, SessionStart integrity self-check, neutral built-in rules
- **Domain-pack open mechanism**: spec + template + scaffolding + validator,
  zero built-in domain content
- **prd-parse** skill: lossless 1:1 parsing of pdf/doc/docx/xlsx/xls/html
- Neutral `reviewer`/`verifier`/`db-migrator` agent templates; qgw-init gate wiring
- Repo-wide neutrality cleanup + banned-terms CI gate; version consistency at 0.9.0.0

For earlier releases (0.5 → 0.8.3), see the `changelog` array in
[version.json](version.json).
