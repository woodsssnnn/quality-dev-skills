# quality-dev-skills

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![CI](https://img.shields.io/badge/CI-passing-2ea44f)](https://gitcode.com/songnan/quality-dev-skills/actions)
[![version](https://img.shields.io/badge/version-1.0.0-1f6feb)](version.json)
[![rules](https://img.shields.io/badge/gate_rules-42-238636)](gate/rules/)

[中文](README.md) | English

A lean, host-enforced quality-gate plugin. The whole repo IS the plugin.
Design stance: **don't prescribe workflows for frontier models — put determinism in the harness.**
Model-facing instructions stay tiny (4 SKILL.md files, ~6KB total); enforcement lives in host hooks.

中文文档见 [README.md](README.md)。

## Two layers

| Layer | Carrier | Enforced by |
|-------|---------|-------------|
| **gate** (host-enforced) | hooks.json: PostToolUse rule gate + Stop verification receipt | host process, exit 2, unbypassable |
| **skills** (model-facing) | 4 lean SKILL.md + verifier agent template | model, loaded on demand |

### gate — 42 built-in rules, 4 rule sets

- **secrets** (13): hardcoded credentials/private keys/tokens/connection strings/.env — blocked on write
- **migration** (10): irreversible DDL, no-WHERE bulk operations — blocked on write
- **api-compat** (8): subtractive edits (removed exports/routes/auth annotations) — alerted
- **hygiene** (11): debug residue/conflict markers/swallowed exceptions — warned

Rules are data files with 3-layer discovery: builtin `gate/rules/` → packs `.qgw/packs/<pack>/rules/` → project `.qgw/rules/` (highest priority, same-id override).
A Stop-hook receipt auto-runs the detected test runner (npm test / go test / pytest / tsc, or project `.qgw/verify.json`) when there are unverified edits; failures block wrap-up.
Receipts append to `.qgw/receipt.jsonl` (SHA-256 hash chain) — `node verify/receipt.js --verify` audits the chain.

### skills

`verify-before-done` (≤300-word checklist) · `db-migration-gate` · `api-design-review` · `prd-parse`
plus `agents/verifier.md` — an independent verifier template: read-only, never edits, every finding must cite file:line.

## evals (evidence layer)

No ablation evidence, no "improved output" claims. `evals/` ships a 3-arm protocol
(bare model / legacy 0.9.x / lean 1.0.0) with 10 scenarios — case 01 replays a real incident
(90 unit assertions PASS, yet 5 categories of defects all missed). See [evals/README.md](evals/README.md).

## Install

### Plugin marketplace (recommended)

Add this repo as a marketplace in ZCode / Claude Code. Hooks wire automatically via hooks.json.

### Script install (hosts without plugin mechanics)

```bash
git clone https://gitcode.com/songnan/quality-dev-skills.git ~/quality-dev-skills
cd ~/quality-dev-skills
bash scripts/install.sh
```

Script install links the 4 skills only (no hooks) — use the plugin route for host enforcement.

## Verify

```bash
bash scripts/check-banned-terms.sh
node gate/tests/run-tests.js
python scripts/generate-manifest.py --validate
```

MIT License. 仓库保持中立——领域规则经 `.qgw/` 包机制由社区贡献。
