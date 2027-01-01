'use strict';
/**
 * gate/tests/run-tests.js — 精简运行时自测（无依赖，node 直跑）
 *
 * 覆盖：规则集有效性 / 匹配语义 / PostToolUse 管道退出码 / receipt 哈希链。
 * 用法：node gate/tests/run-tests.js
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawnSync, spawn } = require('child_process');
const { loadRuleSets, matchRules } = require('../rules.js');
const receipt = require('../../verify/receipt.js');

const ROOT = path.resolve(__dirname, '..', '..');
let passed = 0;
let failed = 0;

function check(name, cond) {
  if (cond) { passed++; }
  else {
    failed++;
    console.log('FAIL: ' + name);
  }
}

/* ---- 1. 规则集有效性 ---- */
const ruleDir = path.join(ROOT, 'gate', 'rules');
const ruleFiles = fs.readdirSync(ruleDir).filter(function (f) { return f.endsWith('.json'); });
check('rule sets exist', ruleFiles.length >= 4);
let ruleCount = 0;
for (const f of ruleFiles) {
  const set = JSON.parse(fs.readFileSync(path.join(ruleDir, f), 'utf8'));
  check('set has id: ' + f, Boolean(set.id));
  check('set has rules: ' + f, Array.isArray(set.rules) && set.rules.length > 0);
  for (const r of set.rules) {
    ruleCount++;
    check('regex compiles: ' + r.id, (() => { try { new RegExp(r.pattern, r.flags || ''); return true; } catch (e) { return false; } })());
    check('message present: ' + r.id, Boolean(r.message));
    check('severity valid: ' + r.id, r.severity === 'block' || r.severity === 'warn');
  }
}
check('rule count >= 40', ruleCount >= 40);
console.log('[1] rule sets valid: ' + ruleCount + ' rules');

/* ---- 2. 匹配语义 ---- */
const sets = loadRuleSets(null);
check('builtin sets loaded', sets.length >= 4);

const secHit = matchRules(sets, { tool: 'write', ext: '.js', filePath: '/p/config.js', content: 'const dbPassword = "hunter2secret";', removedContent: '' });
check('secret blocked', secHit.some((v) => v.id === 'SEC-001'));

const migHit = matchRules(sets, { tool: 'write', ext: '.sql', filePath: '/p/m.sql', content: 'DROP TABLE users;', removedContent: '' });
check('drop table blocked', migHit.some((v) => v.id === 'MIG-001'));

const noWhereHit = matchRules(sets, { tool: 'write', ext: '.sql', filePath: '/p/m.sql', content: 'UPDATE users SET role = "admin";', removedContent: '' });
check('update-without-where blocked', noWhereHit.some((v) => v.id === 'MIG-006'));

const whereSafe = matchRules(sets, { tool: 'write', ext: '.sql', filePath: '/p/m.sql', content: 'UPDATE users SET role = "admin" WHERE id = 1;', removedContent: '' });
check('update-with-where passes', !whereSafe.some((v) => v.id === 'MIG-006'));

const rmHit = matchRules(sets, { tool: 'edit', ext: '.js', filePath: '/p/a.js', content: '// removed', removedContent: 'export const api = 1;' });
check('removed export blocked', rmHit.some((v) => v.id === 'API-001'));

const rmSafe = matchRules(sets, { tool: 'write', ext: '.js', filePath: '/p/a.js', content: 'export const api = 1;', removedContent: '' });
check('write-keeps-export passes', !rmSafe.some((v) => v.id === 'API-001'));

const hygHit = matchRules(sets, { tool: 'write', ext: '.py', filePath: '/p/x.py', content: 'print("dbg")', removedContent: '' });
check('py print warns', hygHit.some((v) => v.id === 'HYG-003'));

const clean = matchRules(sets, { tool: 'write', ext: '.md', filePath: '/p/r.md', content: 'plain text, no issues', removedContent: '' });
check('clean content no violation', clean.length === 0);
console.log('[2] match semantics OK');

/* ---- 3. PostToolUse 管道退出码（经 node run-checks.js 真实执行） ---- */
function runHook(payload) {
  const res = spawnSync('node', [path.join(ROOT, 'gate', 'run-checks.js')], {
    input: JSON.stringify(payload),
    encoding: 'utf8',
  });
  return res.status;
}
check('pipeline blocks secret (exit 2)', runHook({
  tool_name: 'Write', cwd: ROOT,
  tool_input: { file_path: '/p/config.js', content: 'const dbPassword = "hunter2secret-pass";' },
}) === 2);
check('pipeline passes clean (exit 0)', runHook({
  tool_name: 'Write', cwd: ROOT,
  tool_input: { file_path: '/p/r.md', content: 'ok' },
}) === 0);
check('pipeline blocks bash drop table', runHook({
  tool_name: 'Bash', cwd: ROOT,
  tool_input: { command: 'mysql -e "DROP TABLE users"' },
}) === 2);
console.log('[3] pipeline exit codes OK');

/* ---- 4. receipt 哈希链 + 三层覆盖 ---- */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-test-'));
fs.mkdirSync(path.join(tmp, '.qgw'), { recursive: true });
fs.writeFileSync(path.join(tmp, '.qgw', 'verify.json'), JSON.stringify({ commands: ['node --version'], timeoutSec: 30 }));

receipt.collectPending(tmp, '/fake/a.js');
receipt.collectPending(tmp, '/fake/a.js'); /* 幂等 */
const state = JSON.parse(fs.readFileSync(receipt.projectPaths(tmp).state, 'utf8'));
check('pending dedup', state.files.length === 1);

const results = receipt.runVerifyCommands(tmp, ['node --version'], 30);
check('verify cmd runs', results.length === 1 && results[0].exitCode === 0);

const entry = receipt.appendReceipt(tmp, state.files, results, 'test');
check('receipt entry ok', entry.ok === true && entry.n === 1);

const chain1 = receipt.verifyChain(receipt.projectPaths(tmp).receipt);
check('chain ok after append', chain1.ok === true && chain1.count === 1);

const receiptFile = receipt.projectPaths(tmp).receipt;
const e0 = JSON.parse(fs.readFileSync(receiptFile, 'utf8').trim());
e0.ok = false;
fs.writeFileSync(receiptFile, JSON.stringify(e0) + '\n');
const chain2 = receipt.verifyChain(receiptFile);
check('tamper detected', chain2.ok === false && chain2.brokenAt === 1);
console.log('[4] receipt chain OK');

/* ---- 5. 三层规则覆盖（项目层同 id 覆盖内置） ---- */
const projDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-proj-'));
fs.mkdirSync(path.join(projDir, '.qgw', 'rules'), { recursive: true });
fs.writeFileSync(path.join(projDir, '.qgw', 'rules', 'secrets.json'), JSON.stringify({
  id: 'secrets', version: '9.9.9', appliesTo: { extensions: ['.js'] },
  rules: [{ id: 'PROJ-001', severity: 'block', pattern: 'FORBIDDEN', message: 'project override' }],
}));
const projSets = loadRuleSets(projDir);
const secretsSets = projSets.filter(function (s) { return s.id === 'secrets'; });
check('project override single set', secretsSets.length === 1 && secretsSets[0].rules[0].id === 'PROJ-001');
const projHit = matchRules(projSets, { tool: 'write', ext: '.js', filePath: '/p/a.js', content: 'x FORBIDDEN y', removedContent: '' });
check('project rule fires', projHit.some((v) => v.id === 'PROJ-001'));
console.log('[5] 3-layer override OK');

/* ---- 6. MCP dashboard 服务器协议（stdio JSON-RPC 端到端） ---- */
function testMcpServer() {
  return new Promise((resolve) => {
    const srv = spawn('node', [path.join(ROOT, 'mcp', 'dashboard-server.mjs')], { cwd: ROOT });
    let out = '';
    srv.stdout.on('data', (d) => { out += d; });
    srv.stderr.on('data', () => {});
    const send = (o) => srv.stdin.write(JSON.stringify(o) + '\n');
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } } });
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    send({ jsonrpc: '2.0', id: 3, method: 'resources/read', params: { uri: 'ui://quality-dev-skills/panel.html' } });
    setTimeout(() => send({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'gate_dashboard_get_data', arguments: {} } }), 150);
    setTimeout(() => send({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'gate_verify_chain', arguments: {} } }), 350);
    setTimeout(() => {
      srv.kill();
      let lines = [];
      try { lines = out.trim().split('\n').map((l) => JSON.parse(l)); } catch (e) { /* ignore */ }
      const byId = Object.fromEntries(lines.map((r) => [r.id, r.result]));
      check('mcp initialize version', byId[1] && byId[1].serverInfo && byId[1].serverInfo.name === 'quality-dev-skills-gate-dashboard');
      check('mcp tools listed', byId[2] && byId[2].tools && byId[2].tools.length === 2);
      const html = byId[3] && byId[3].contents && byId[3].contents[0];
      check('mcp panel.html served', html && html.mimeType === 'text/html' && html.text.length > 10000);
      const d = byId[4] && byId[4].structuredContent;
      check('mcp data tool', d && d.rules && d.rules.reduce((n, s) => n + s.rules.length, 0) === 42);
      check('mcp chain tool', byId[5] && byId[5].content && typeof byId[5].content[0].text === 'string');
      console.log('[6] MCP server protocol OK');
      resolve();
    }, 900);
  });
}
testMcpServer().then(() => {
  console.log('PASS ' + passed + ' / FAIL ' + failed);
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(projDir, { recursive: true, force: true });
  if (failed > 0) process.exit(1);
});

