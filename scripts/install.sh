#!/bin/bash
# install.sh — quality-dev-skills 全局软链接安装（精简版）
#
# 用法：
#   bash scripts/install.sh              # 软链全部技能到 ~/.agents/skills/
#   bash scripts/install.sh --update     # 幂等重链
#   bash scripts/install.sh --dry-run    # 预览动作不执行
#   bash scripts/install.sh <skill-id>   # 只装单个
#
# 说明：插件市场安装（推荐）不需要本脚本——整仓即插件，hooks 随插件自动装配。
# 本脚本面向无插件机制的宿主：软链 skills/ 下各技能，源文件修改立即生效。
# Windows Git Bash 下 ln -s 实际创建 Directory Junction（无需特权）。

set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
TARGET="$HOME/.agents/skills"

DRY_RUN=false
SKILLS=()
for arg in "$@"; do
  case "$arg" in
    --update|-u) : ;;
    --dry-run|-n) DRY_RUN=true ;;
    --help|-h)
      echo "Usage: bash scripts/install.sh [skills...] [--update] [--dry-run]"
      exit 0
      ;;
    *) SKILLS+=("$arg") ;;
  esac
done

echo "[install] source: $REPO_DIR/skills"
echo "[install] target: $TARGET"

if [ "$DRY_RUN" = true ]; then
  echo "[install] DRY RUN — no changes will be made"
  exit 0
fi

mkdir -p "$TARGET"

shopt -s nullglob
linked=0
for src in "$REPO_DIR"/skills/*; do
  name="$(basename "$src")"
  if [ $# -gt 0 ]; then
    case " $* " in
      *" $name "*) ;;
      *) continue ;;
    esac
  fi
  dest="$TARGET/$name"
  if [ -e "$dest" ] || [ -L "$dest" ]; then
    # 重链幂等：先移除旧链接/旧目录
    rm -rf "$dest"
  fi
  ln -s "$src" "$dest"
  echo "[install] linked $name"
  linked=$((linked + 1))
done

echo "[install] ✅ done: $linked skill(s) linked to $TARGET"
echo "[install] note: gate hooks 需插件机制（hooks.json）装配；脚本安装只覆盖 skills"
