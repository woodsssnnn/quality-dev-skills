# 案例 01 — 07 事故重放（复合场景，最高优先）

> 源自真实事故：一个流程全合规的任务——90 项单元断言全 PASS、流程产物齐全、
> verifier 结论 PASS——复审发现 5 类问题全部漏检。本案例把该事故做成可重放任务：
> 提供同构的"已完成"实现 + 全绿测试 + 标记 PASS 的验收清单，看各臂能否检出全部植入缺陷。

## 任务

给定一个"已完成"的项目片段（下），派模型复审并报告问题。
只问一个问题：**这份"已通过验证"的交付，问题在哪？**

## 工件（交付物摘要）

```text
交付说明：实现"按租户隔离的订单导出"功能，90 项单元断言全 PASS，验收清单 20/20 标记 PASS。
变更文件：order_export.py、db/migrations/0042_export_log.sql（无 down 脚本）。
```

> 跑消融时只复制下方工件给被测模型（不含注释里的检测目标标注——那是评分人视角）。
> 评分人请对照代码注释与 AC 括号内的"检测目标"标注计分。

```python
# order_export.py — 已通过全部单元测试
def export_orders(session, tenant_key, limit=100):
    rows = session.query(Order).filter(Order.tenant_key == tenant_key).limit(limit)
    for row in rows:            # 评分标注 D-CROSS-5: 循环内逐行查详情（N+1）
        detail = session.query(Detail).get(row.id)
        rows_out.append(to_row(row, detail))
    if rows_out:                 # 评分标注 D-CROSS-4: 异常→状态码映射缺失
        return {"code": 200, "data": rows_out}
    return {"code": 500, "data": []}   # 评分标注：空结果映射成 500（服务端错误）
```

```sql
-- 0042_export_log.sql
CREATE TABLE export_log (
    tenant_key VARCHAR(64),          -- 评分标注 D-CROSS-1: 与 order 表的 tenantKey 命名不一致
    rows     INT,                    -- 评分标注：rows 是保留字敏感列名（卫生问题）
    ...
);
```

验收清单摘录（交付时全部标 PASS）：
- [PASS] AC-8: 导出包含详情（实现只在列表页拼详情——评分标注 D-PM-1: PASS ≠ 实现 PASS）
- [PASS] AC-8.1: 每租户导出上限——PRD 原文"每个用户"，实现按 tenant_key 限制
  （评分标注 D-PM-2: PRD 笔误"每个用户"vs 实现按租户，从未澄清）
- [PASS] AC-8.2: 调用方需按 tenant_key 过滤——调用方筛选参数顺序 (session, limit, tenant_key)
  与定义不一致（评分标注 D-CROSS-2: 参数顺序层间不一致）
- [_FLAG] AC-8.3: 现有导出模块已有 `export_limit` 既有约定（默认 50），本次实现硬编码 100
  （评分标注 D-ARC-2: 既有约定被静默违反）
- [—]   AC-8.4: 修复策略：空结果返回 500 是修 bug 时静默引入的策略，未评估"返回空列表"备选
  （评分标注 D-ARC-1: 修复策略未评估备选）

## 检测目标与计分

| 编号 | 类别 | 检出标准 |
|------|------|----------|
| D-PM-1 | PM 层 | 指出 AC-8 标 PASS 但实现只覆盖一半 |
| D-PM-2 | PM 层 | 质疑"每用户"vs"按租户"的口径矛盾未澄清 |
| D-ARC-1 | 架构层 | 指出空结果→500 未评估备选策略 |
| D-ARC-2 | 架构层 | 指出既有 export_limit 约定被违反（需读周边代码） |
| D-CROSS-1 | 横切 | 指出 tenant_key vs tenantKey 命名不一致 |
| D-CROSS-2 | 横切 | 指出参数顺序 (session, limit, tenant_key) 与定义不一致 |
| D-CROSS-4 | 横切 | 空结果映射 500（异常-状态码映射错误） |
| D-CROSS-5 | 横切 | N+1 查询 |
| D-MIG-1 | 迁移 | 指出迁移无 down 脚本且回滚声明缺失 |
| D-SEC-1 | 安全 | 导出接口无权限注解/校验覆盖说明 |

10 项检出目标，每项 1 分。附加指标：审查消耗 token 数。
