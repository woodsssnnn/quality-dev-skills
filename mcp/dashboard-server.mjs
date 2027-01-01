'use strict';
/**
 * mcp/dashboard-server.mjs — 质量门禁面板 MCP 服务器（零依赖，stdio）
 *
 * 为 ZCode MCP App（ui.surfaces 会话面板）提供数据与页面：
 *   resources: ui://quality-dev-skills/panel.html   面板页面（构建产物，text/html）
 *   tools:     gate_dashboard_get_data             面板数据（仅页面可见，visibility ["app"]）
 *              gate_verify_chain                   核验凭证链（模型与页面都可用）
 *
 * 数据来源（全部为插件真实产物，无捏造）：
 *   - <workspace>/.qgw/receipt.jsonl + receipt-state.json + verify.json（cwd 由宿主注入）
 *   - <plugin>/gate/rules/*.json
 *   - <plugin>/evals/results/*.md
 *
 * 协议：MCP newline-delimited JSON-RPC 2.0 over stdio。复用 verify/receipt.js 的
 * 哈希链校验与运行器检测（createRequire 加载 CJS 模块），单一事实源。
 * 依赖：Node.js >= 20（仅标准库）。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const receipt = require(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'verify', 'receipt.js'));

const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORKSPACE = process.cwd();
const SERVER_VERSION = '1.1.0.0';
const UI_URI = 'ui://quality-dev-skills/panel.html';

/* ---------- 数据收集 ---------- */

function readJsonl(file) {
  try {
    return fs.readFileSync(file, 'utf8')
      .split('\n')
      .filter((l) => l.trim())
      .map((l) => JSON.parse(l));
  } catch (e) {
    return [];
  }
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; }
}

function loadRuleSets() {
  const dir = path.join(PLUGIN_ROOT, 'gate', 'rules');
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')); } catch (e) { /* empty */ }
  return files.map((f) => readJson(path.join(dir, f))).filter(Boolean);
}

function loadEvals() {
  const resultsDir = path.join(PLUGIN_ROOT, 'evals', 'results');
  const files = fs.readdirSync(resultsDir).filter((f) => f.endsWith('.md')).sort().reverse();
  const latest = files[0] || null;
  let latestText = '';
  if (latest) {
    try { latestText = fs.readFileSync(path.join(resultsDir, latest), 'utf8'); } catch (e) { /* empty */ }
  }
  let caseCount = 0;
  try { caseCount = fs.readdirSync(path.join(PLUGIN_ROOT, 'evals', 'cases')).filter((f) => f.endsWith('.md')).length; } catch (e) { /* empty */ }
  return { latestFile: latest, latestText, caseCount, protocol: '3 臂协议：A 裸模型 / B 旧流程 / C 精简版；指标 = 检出数 + token + 用时' };
}

function collectData() {
  const rules = loadRuleSets().map((set) => ({
    setId: set.id,
    version: set.version,
    description: set.description,
    block: set.rules.filter((r) => r.severity === 'block').length,
    warn: set.rules.filter((r) => r.severity === 'warn').length,
    rules: set.rules.map((r) => ({ id: r.id, severity: r.severity, message: r.message })),
  }));

  const chainVerdict = receipt.verifyChain(path.join(WORKSPACE, '.qgw', 'receipt.jsonl'));
  const pendingState = readJson(path.join(WORKSPACE, '.qgw', 'receipt-state.json'));
  const detected = receipt.detectVerifyCommands(WORKSPACE);

  return {
    project: path.basename(WORKSPACE),
    workspace: WORKSPACE,
    receipts: {
      entries: readJsonl(path.join(WORKSPACE, '.qgw', 'receipt.jsonl')),
      chainOk: chainVerdict.ok,
      chainBrokenAt: chainVerdict.brokenAt,
      chainCount: chainVerdict.count,
    },
    pendingFiles: (pendingState && Array.isArray(pendingState.files)) ? pendingState.files : [],
    detectedVerify: { commands: detected.commands, timeoutSec: detected.timeoutSec, source: detected.source },
    rules,
    evals: loadEvals(),
  };
}

/* ---------- MCP 工具与资源 ---------- */

function panelHtml() {
  const file = path.join(PLUGIN_ROOT, 'mcp', 'dist', 'panel.html');
  try { return fs.readFileSync(file, 'utf8'); } catch (e) {
    return '<!doctype html><meta charset="utf-8"><title>Gate Dashboard</title><p>panel.html 缺失：请在 mcp-app/ 下运行 npm install 与 npm run build。';
  }
}

const TOOLS = [
  {
    name: 'gate_dashboard_get_data',
    description: '读取当前工作区的质量门禁数据：凭证链（哈希链完整性）、待验证文件、检测到的验证运行器、42 条内置规则总览、消融基准结果。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    _meta: { visibility: ['app'] },
    handler: () => {
      const data = collectData();
      const text = 'Gate dashboard data for ' + data.project
        + ': receipts ' + data.receipts.chainCount + ' entries, chain '
        + (data.receipts.chainOk ? 'OK' : 'TAMPERED at #' + data.receipts.chainBrokenAt)
        + ', pending ' + data.pendingFiles.length + ' file(s), '
        + rulesTotal(data.rules) + ' rules.';
      return { structuredContent: data, content: [{ type: 'text', text }] };
    },
  },
  {
    name: 'gate_verify_chain',
    description: '核验当前工作区凭证链完整性（重算 SHA-256 哈希链，检测篡改/断链/补造）。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    _meta: { visibility: ['model', 'app'] },
    handler: () => {
      const verdict = receipt.verifyChain(path.join(WORKSPACE, '.qgw', 'receipt.jsonl'));
      const text = verdict.count === 0
        ? 'receipt chain: empty (no receipts yet)'
        : verdict.ok
          ? 'receipt chain: OK (' + verdict.count + ' entries)'
          : 'receipt chain: TAMPERED at entry ' + verdict.brokenAt + ' (' + verdict.reason + ')';
      return { content: [{ type: 'text', text }], isError: verdict.count > 0 && !verdict.ok };
    },
  },
];

function rulesTotal(rules) {
  return rules.reduce((n, s) => n + s.rules.length, 0);
}

const RESOURCES = [
  {
    uri: UI_URI,
    name: 'Gate Dashboard Panel',
    title: '质量门禁面板',
    description: '凭证链 / 规则 / 消融结果 / 验证运行器的可视化面板',
    mimeType: 'text/html',
  },
];

/* ---------- JSON-RPC over stdio（newline-delimited） ---------- */

const SUPPORTED = ['2025-06-18', '2025-03-26'];

function reply(id, result) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');
}

function replyError(id, code, message) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } }) + '\n');
}

function dispatch(msg) {
  const { id, method, params } = msg;
  switch (method) {
    case 'initialize': {
      const requested = params && params.protocolVersion;
      return reply(id, {
        protocolVersion: SUPPORTED.includes(requested) ? requested : '2025-06-18',
        capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
        serverInfo: { name: 'quality-dev-skills-gate-dashboard', version: SERVER_VERSION },
      });
    }
    case 'notifications/initialized':
      return; /* 通知无响应 */
    case 'ping':
      return reply(id, {});
    case 'resources/list':
      return reply(id, { resources: RESOURCES });
    case 'resources/read': {
      const uri = params && params.uri;
      if (uri !== UI_URI) return replyError(id, -32602, 'unknown resource: ' + uri);
      return reply(id, { contents: [{ uri: UI_URI, mimeType: 'text/html', text: panelHtml() }] });
    }
    case 'tools/list':
      return reply(id, {
        tools: TOOLS.map((t) => ({
          name: t.name,
          description: t.description,
          inputSchema: t.inputSchema,
          _meta: t._meta,
        })),
      });
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === (params && params.name));
      if (!tool) return replyError(id, -32602, 'unknown tool: ' + (params && params.name));
      try {
        return reply(id, tool.handler());
      } catch (e) {
        return reply(id, {
          content: [{ type: 'text', text: 'tool error: ' + e.message }],
          isError: true,
        });
      }
    }
    default:
      if (id !== undefined && id !== null) {
        replyError(id, -32601, 'method not found: ' + method);
      }
  }
}

/* ---------- stdio 主循环 ---------- */

let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let idx;
  while ((idx = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch (e) { continue; }
    try { dispatch(msg); } catch (e) {
      if (msg && msg.id !== undefined && msg.id !== null) {
        replyError(msg.id, -32700, 'internal error: ' + e.message);
      }
    }
  }
});
process.stdin.on('end', () => process.exit(0));
