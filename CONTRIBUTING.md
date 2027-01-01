# Contributing to Quality Dev Skills

感谢关注！欢迎各种形式的贡献。

## 行为准则

参与前请阅读 [Code of Conduct](CODE_OF_CONDUCT.md)。

## 如何贡献

### 报告 Bug

用 GitHub Issues，请包含：问题描述、最小复现步骤、期望 vs 实际行为、
环境信息（OS、AI 平台及版本）。

### 提交代码

1. Fork 本仓库
2. 创建功能分支：`git checkout -b feature/your-feature`
3. 提交前自检（CI 同规则）：

```bash
bash scripts/check-banned-terms.sh     # 中立性红线
node gate/tests/run-tests.js           # gate 引擎自测
python -m pytest skills/db-migration-gate/scripts/tests -q   # 在 skills/db-migration-gate/scripts 下运行
python -m pytest skills/api-design-review/scripts/tests -q   # 在 skills/api-design-review/scripts 下运行
python scripts/generate-manifest.py --validate
```

4. **加规则不改引擎**：门禁规则是数据文件（`gate/rules/` 下 JSON）。
   贡献新规则集请直接加 JSON，不改 gate 代码；领域/团队专属规则走
   `.qgw/packs/<pack>/rules/`，不进内置层（仓库中立性红线）。
5. **能力声明要带测量**：声称"提升了输出质量"必须附 `evals/` 消融结果。
6. 提交信息遵循 conventional commits（`feat:` / `fix:` / `docs:` …）。

### 提交信息红线

提交记录不得出现任何来源项目品牌词（CI 会扫）。

## 许可

提交即同意以 [MIT](LICENSE) 许可发布贡献。
