---
name: db-migration-gate
description: "审查数据库迁移文件的安全性与约定符合度，防止不可逆 schema 变更进入生产。触发场景：迁移文件提交前、schema 变更评审、发布前检查。"
metadata:
  version: 1.0.0.0
---

# 数据库迁移门禁

**核心原则**：安全优先（禁止无回滚方案的破坏性变更）、向后兼容（迁移须与旧代码并行运行）、可逆性（每个迁移必须有 down 脚本）。

## 用法

```bash
python skills/db-migration-gate/scripts/check-migration-safety.py <migration-dir-or-file>
```

对迁移目录全量扫描；code review 时对变更的迁移文件运行。

## 检查项

| # | 检查项 | 严重度 |
|---|--------|--------|
| 1 | DROP TABLE/COLUMN 需确认 + 回滚方案 | ERROR |
| 2 | 迁移必须有 down 脚本 | ERROR |
| 3 | 大表 ALTER 需分批执行 | WARN |
| 4 | 索引命名 idx_{table}_{column} | WARN |
| 5 | 禁止迁移中做大数据回填 | ERROR |
| 6 | 迁移文件命名含时间戳 | ERROR |

## 配套（宿主层）

gate 规则集 `migration`（10 条）在 PostToolUse 写入瞬间已拦截不可逆 DDL 与无 WHERE 全表操作；
本技能是流程层复核——写完后对整个迁移目录跑一遍脚本即可，无需重复读规则。

## 参考

- [迁移约定](references/migration-conventions.md)（命名/确认标记/大表操作/回填规范）
