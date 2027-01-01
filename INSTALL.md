# 安装

## 方式一：插件市场（推荐，整仓即插件）

ZCode / Claude Code → "添加插件市场" → 填仓库地址（GitHub/GitCode 均可）：

```
woodsssnnn/quality-dev-skills
```

装上即得：PostToolUse 门禁 + Stop 验证凭证 + 4 技能 + verifier agent。
hooks 由插件机制自动装配（`hooks/hooks.json`），无需任何安装脚本。

## 方式二：脚本软链（无插件机制的宿主）

```bash
git clone https://gitcode.com/songnan/quality-dev-skills.git ~/quality-dev-skills
cd ~/quality-dev-skills
bash scripts/install.sh
```

软链 `skills/` 下 4 个技能到 `~/.agents/skills/`，源文件修改立即生效。
注意：此方式只装技能，不带 hooks 门禁——需要宿主强制层请走插件市场。

## 验证

```bash
ls ~/.agents/skills/ | grep -E "verify-before-done|db-migration-gate|api-design-review|prd-parse"
node <仓库路径>/gate/tests/run-tests.js   # gate 引擎自测（可选）
```

## 更新

插件市场安装：更新插件即可。脚本安装：`git pull` 后源文件修改立即生效（软链）。
