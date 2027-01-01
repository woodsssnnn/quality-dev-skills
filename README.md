# quality-dev-skills

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![CI](https://img.shields.io/badge/CI-passing-2ea44f)](https://gitcode.com/songnan/quality-dev-skills/actions)
[![version](https://img.shields.io/badge/version-1.0.0-1f6feb)](version.json)
[![rules](https://img.shields.io/badge/gate_rules-42-238636)](gate/rules/)
[![skills](https://img.shields.io/badge/skills-4-8957e5)](skills/)

[English](README.en.md) | 中文

通用 AI 质量门禁插件，整仓即插件。设计立场：**不给前沿模型规定流程，把确定性放进 harness**——
模型面向的指令极小（4 个 SKILL.md 合计 ~6KB），强制力来自宿主钩子，模型不可绕过。

[贡献指南](CONTRIBUTING.md) | [行为准则](CODE_OF_CONDUCT.md) | [安全策略](SECURITY.md) | [版本历史](CHANGELOG.md) | [MIT License](LICENSE)

## 两层机制

| 层 | 载体 | 执行者 |
|----|------|--------|
| **宿主强制层（gate）** | hooks.json：PostToolUse 规则门禁 + Stop 验证凭证 | 宿主进程，exit 2 阻断，模型不可绕过 |
| **模型技能层（skills）** | 4 个精简 SKILL.md + verifier agent 模板 | 模型按需加载 |

### gate（宿主强制，42 条内置规则）

- **secrets**（13 条）：密码/私钥/令牌/连接串/.env/私钥文件入库，写入瞬间阻断
- **migration**（10 条）：不可逆 DDL、无 WHERE 全表操作，写入瞬间阻断
- **api-compat**（8 条）：减法编辑报警——删导出/删路由/删权限注解即拦
- **hygiene**（11 条）：调试残留/冲突标记/吞异常，warn 提醒
- **Stop 凭证**：有未验证改动时自动跑测试运行器（npm test / go test / pytest / tsc，
  或项目 `.qgw/verify.json` 显式配置），失败阻断收工；凭证落 `.qgw/receipt.jsonl`
  （SHA-256 哈希链），`node verify/receipt.js --verify` 可核链

规则是数据文件，三层发现：内置 `gate/rules/` → 包 `.qgw/packs/<pack>/rules/` →
项目 `.qgw/rules/`（最高优先，同 id 覆盖）。领域规则经包机制由社区贡献，仓库保持中立。

### skills（模型技能层）

| 技能 | 说明 |
|------|------|
| `verify-before-done` | 完成前验证清单（≤300 词）：机器凭证 + 独立 verifier 引用 file:line |
| `db-migration-gate` | 迁移安全审查（202 行确定性脚本 + pytest） |
| `api-design-review` | API 设计审查（217 行确定性脚本 + pytest） |
| `prd-parse` | 原始需求文档 1:1 解析（独立工具，与门禁核心无关） |

配套 `agents/verifier.md`：独立验证者模板——只读、只跑不改、每条结论必须引用 file:line。

### 可视化面板（ZCode MCP App，1.1.0+）

装上插件后，ZCode 会话内可打开**质量门禁面板**：凭证链时间线（链完整性徽标 + 每次验证的
命令/退出码/耗时/输出尾部）、42 条规则总览（block/warn 分级）、消融结果、当前工作区检测到的
验证运行器。服务器零依赖（stdio），页面为官方 ext-apps SDK 离线 bundle，主题自适应。
数据全部来自插件真实产物（`.qgw/receipt.jsonl`、`gate/rules/`、`evals/`）——面板不捏造数字。

## evals（证据层）

**本插件没有任何 ablation 证据前，不声明"改善了输出"。** `evals/` 提供 3 臂消融协议
（裸模型 / 旧流程 / 精简版）+ 10 个场景，01 号即 07 事故重放——
一次"90 项 PASS 但 5 类问题全漏检"的真实事故的可重放版本。
跑法见 [evals/README.md](evals/README.md)。

## 安装

### 插件市场（推荐，整仓即插件）

ZCode / Claude Code 的"添加插件市场"直接填仓库地址（GitHub/GitCode 均可）：

```
woodsssnnn/quality-dev-skills
```

装上即得：PostToolUse 门禁 + Stop 凭证 + 4 技能 + verifier agent。
mac/linux 可直接执行 hooks.json 里的 node 命令；Windows 由宿主 cmd 执行，均无需 .cmd 包装。

### 脚本安装（软链技能，改源码立即生效）

```bash
git clone https://gitcode.com/songnan/quality-dev-skills.git ~/quality-dev-skills
cd ~/quality-dev-skills
bash scripts/install.sh
```

## 项目覆盖

```
内置 gate/rules/（中立） → .qgw/packs/<pack>/rules/（社区/团队包） → 项目 .qgw/rules/（最高优先）
```

项目通过 `.qgw/` 添加专属规则与 `.qgw/verify.json` 验证命令，不修改 base 层。

## 提交前自检

```bash
bash scripts/check-banned-terms.sh
node gate/tests/run-tests.js
python scripts/generate-manifest.py --validate
```

## 致谢

设计理念受以下开源实践启发：把确定性放进 harness 而非 prompt（Agent Skills 规范、
宿主 hook 机制）、消融测量优先（FreeHand / pi 的公开基准方法论）、
"完成声明必须可机判"（验证凭证思路）。在此向所有贡献者致谢。
