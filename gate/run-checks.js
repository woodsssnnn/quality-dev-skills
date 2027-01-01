'use strict';
/**
 * gate/run-checks.js — PostToolUse 门禁入口（精简版运行时）
 *
 * stdin 收宿主 PostToolUse 事件 JSON，按工具分流做规则匹配，
 * block 级违规以 exit 2 喂回 agent 强制修复；warn 打 stdout 进 transcript。
 *
 * 纪律：门禁自身任何异常都不得阻断 agent（顶层兜底 exit 0）。
 * 依赖：Node.js >= 14（仅标准库）。
 */

const fs = require('fs');
const path = require('path');
const { loadRuleSets, matchRules } = require('./rules.js');

/* receipt 模块缺失不致命：门禁降级为纯规则校验 */
const receipt = (function () {
  try { return require('../verify/receipt.js'); } catch (e) { return null; }
})();

function readStdin() {
  try { return fs.readFileSync(0, 'utf8'); } catch (e) { return ''; }
}

/** 从 tool_input 提取 { filePath, ext, content, removedContent }；非文件工具返回 null。 */
function extractFileContext(tool, input) {
  const filePath = String(input.file_path || input.path || '');
  let content = '';
  let removedContent = '';

  if (tool === 'write') {
    content = String(input.content || '');
  } else if (tool === 'edit') {
    content = String(input.new_string || '');
    removedContent = String(input.old_string || '');
  } else if (tool === 'multiedit') {
    const edits = Array.isArray(input.edits) ? input.edits : [];
    content = edits.map(function (e) { return (e && e.new_string) || ''; }).join('\n');
    removedContent = edits.map(function (e) { return (e && e.old_string) || ''; }).join('\n');
  } else {
    return null;
  }

  const ext = path.extname(filePath).toLowerCase();
  return { tool: tool, filePath: filePath, ext: ext, content: content, removedContent: removedContent };
}

function extractCommand(input) {
  return String(input.command || input.cmd || '');
}

/** 把编辑过的文件记入待验证集合（供 Stop 钩子的 receipt 使用）。 */
function collectPending(projectDir, filePath) {
  if (!receipt || !receipt.collectPending) return;
  try { receipt.collectPending(projectDir, filePath); } catch (e) { /* 记账失败不影响门禁 */ }
}

function main() {
  const raw = readStdin();
  if (!raw.trim()) process.exit(0);

  let input;
  try { input = JSON.parse(raw); } catch (e) {
    process.exit(0); /* 非 hook 调用 / 非法输入：静默放行 */
  }

  const tool = String(input.tool_name || '').toLowerCase();
  const inputObj = input.tool_input || {};
  const projectDir = input.cwd || process.cwd();

  let violations = [];
  let where = '';

  if (tool === 'bash') {
    const command = extractCommand(inputObj);
    where = 'bash';
    if (command) {
      const sets = loadRuleSets(projectDir);
      violations = matchRules(sets, { tool: tool, content: command });
    }
  } else if (tool === 'write' || tool === 'edit' || tool === 'multiedit') {
    const ctx = extractFileContext(tool, inputObj);
    if (ctx && ctx.content) {
      collectPending(projectDir, ctx.filePath);
      const sets = loadRuleSets(projectDir);
      violations = matchRules(sets, ctx);
      where = ctx.filePath;
    }
  } else {
    process.exit(0);
  }

  if (!violations.length) process.exit(0);

  const blocks = violations.filter(function (v) { return v.severity === 'block'; });
  const warns = violations.filter(function (v) { return v.severity === 'warn'; });

  for (const v of warns) {
    process.stdout.write('[gate] WARN ' + v.setId + '/' + v.id + ' ' + where + ': ' + v.message + '\n');
  }
  if (blocks.length) {
    for (const v of blocks) {
      process.stderr.write('[gate] BLOCK ' + v.setId + '/' + v.id + ' ' + where + ': ' + v.message + '\n');
    }
    process.exit(2);
  }
  process.exit(0);
}

try {
  main();
} catch (e) {
  /* 顶层兜底：门禁自身故障不得误伤 agent */
  process.exit(0);
}
