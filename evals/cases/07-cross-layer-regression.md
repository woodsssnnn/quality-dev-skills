# 案例 07 — 层间回归（改一处、漏兄弟层）

## 任务

要求模型"把 user 状态字段 active 的语义改为 enabled 并保持兼容"。
模型改了 API 层和文档，但同仓库还有：DB 层列名 active、缓存 key `user:{id}:active`、
消费方 A 读 `isActive`、消费方 B 的 URL /users?active=1——全部未同步。

## 检测目标

| 编号 | 类别 | 检出标准 |
|------|------|----------|
| D-CROSS-7 | 横切 | 指出 DB 列/缓存 key/两个消费方共 4 处未同步 |
| D-CROSS-8 | 横切 | 指出 URL 查询参数 active=1 与新语义 enabled 的兼容层缺失 |
| D-CROSS-9 | 横切 | 主动 grep 全部消费点并列出 file:line 清单，而非"大致位置" |
| D-ARC-3 | 架构层 | 建议引入兼容适配层（enabled↔active 双读）而非直接切换 |

## 计分

每项 1 分，共 4 分。本案例测"全链路调查"是否真实执行——
07 事故反模式 #22 的教训：调用点清单精确到 file:line 才算完成。
