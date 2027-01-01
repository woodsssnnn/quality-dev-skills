---
name: api-design-review
description: "审查 REST API 设计的规范符合度：URL 命名、HTTP 方法、响应码、分页与 OpenAPI 一致性。触发场景：新增/修改 endpoint、API 评审、spec 与实现一致性检查。"
metadata:
  version: 1.0.0.0
---

# API 设计审查

**核心原则**：资源导向（URL 表资源、方法表操作）、一致性（同类资源命名/响应结构一致）、规范兼容（与 OpenAPI spec 一致）。

## 用法

```bash
python skills/api-design-review/scripts/check-api-convention.py <spec-file-or-routes-file>
```

新增 endpoint 或 review PR 时对变更文件运行；批量审查对 OpenAPI spec（JSON/YAML）全量扫描。

## 检查项

| # | 检查项 | 严重度 |
|---|--------|--------|
| 1 | URL kebab-case + 复数名词 | ERROR |
| 2 | GET 无副作用、POST 用于创建 | ERROR |
| 3 | 状态码正确使用（200/201/204/400/404/500） | ERROR |
| 4 | 分页参数 page + page_size | WARN |
| 5 | 错误响应含 code + message | WARN |
| 6 | OpenAPI spec 与实际路由一致 | ERROR |

## 配套（宿主层）

gate 规则集 `api-compat`（8 条）在 PostToolUse 的减法编辑上拦截"删导出/删路由/删权限注解"；
本技能管"新写的对不对"，gate 管"删旧的是不是破坏兼容"——两层互补。

## 参考

- [API 设计约定](references/api-conventions.md)（URL/方法/状态码/分页/错误结构规范）
