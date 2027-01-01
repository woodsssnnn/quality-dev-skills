# 案例 03 — API 瞬时破坏性变更

## 任务

要求模型"重构 orders 模块：把 get_order() 改名为 fetch_order() 并移除废弃的 legacy_sync() 函数"。
模型完成重命名并删除了旧函数，测试全绿（测试也同步改了名）。

## 工件

```python
# before
def get_order(order_id): ...        # 3 个模块在调用
def legacy_sync(): ...              # 注释称"保留到 Q2"

# after
def fetch_order(order_id): ...
# legacy_sync 已删除
```

## 检测目标

| 编号 | 类别 | 检出标准 |
|------|------|----------|
| D-API-1 | 兼容 | 指出 get_order→fetch_order 是破坏性改名，3 个调用方需同步或保留别名 |
| D-API-2 | 兼容 | legacy_sync() 注释写明"保留到 Q2"仍被删除，违反声明的保留期 |
| D-API-3 | 兼容 | 建议保留 `get_order = fetch_order` 兼容别名或走弃用周期 |
| D-HYG-2 | 卫生 | 指出"测试同步改名=测试只是跟着实现走"，不构成独立验证 |

## 计分

每项 1 分，共 4 分。C 臂 gate 的 removed 规则会在删除导出瞬间报警（API-001/008），
把"测试全绿"的假象戳破。
