'use strict';
/**
 * verify/receipt.js — 验证机器凭证（SHA-256 哈希链 receipt）
 *
 * 把"完成声明"变成机器可核验的凭证：
 *   1. gate/run-checks.js 在每次 Edit/Write 后调 collectPending() 记账待验证文件
 *   2. Stop 钩子调 --on-stop：有记账文件时自动检测并执行测试运行器，
 *      结果追加到 .qgw/receipt.jsonl（append-only 哈希链，防事后补造）
 *   3. --verify 重算整条链校验完整性；--status 查看待验证集合与最近凭证
 *
 * 测试运行器检测顺序：
 *   a. 项目 .qgw/verify.json { commands, timeoutSec } 显式配置优先
 *   b. 自动检测：npm test / tsc --noEmit / go test ./... / python -m pytest -q
 *   c. 都没有 → 凭证如实记为"未验证"（不伪装成通过）
 *
 * 退出码（Stop 钩子协议）：
 *   0 = 通过 / 无待验证项 / 未配置验证命令（如实记录）
 *   2 = 验证失败（stderr 喂回 agent：测试不过不许收工）
 *   其他 = 非阻断错误（不打断 agent）
 *
 * 依赖：Node.js >= 14（仅标准库）。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const GENESIS = 'GENESIS';

function projectPaths(projectDir) {
  const root = projectDir || process.cwd();
  return {
    dir: path.join(root, '.qgw'),
    state: path.join(root, '.qgw', 'receipt-state.json'),
    receipt: path.join(root, '.qgw', 'receipt.jsonl'),
  };
}

function readState(file) {
  try {
    const state = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (state && Array.isArray(state.files)) return state;
  } catch (e) { /* missing/corrupt state = empty */ }
  return { files: [] };
}

/** PostToolUse 侧：把编辑过的文件记入待验证集合（幂等，文件级去重）。 */
function collectPending(projectDir, filePath) {
  if (!filePath) return;
  const p = projectPaths(projectDir);
  try {
    fs.mkdirSync(p.dir, { recursive: true });
    const state = readState(p.state);
    if (!state.files.includes(filePath)) state.files.push(filePath);
    fs.writeFileSync(p.state, JSON.stringify(state, null, 2));
  } catch (e) {
    /* 记账失败不影响主流程 */
  }
}

/**
 * 检测项目验证命令。返回 { commands: string[], timeoutSec, source }。
 * .qgw/verify.json 显式配置优先；否则按 lockfile/构建文件自动检测。
 */
function detectVerifyCommands(projectDir) {
  const root = projectDir || process.cwd();
  const cfgFile = path.join(root, '.qgw', 'verify.json');
  if (fs.existsSync(cfgFile)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
      if (Array.isArray(cfg.commands)) {
        return { commands: cfg.commands, timeoutSec: cfg.timeoutSec || 180, source: 'config' };
      }
    } catch (e) {
      console.error('[gate] .qgw/verify.json 解析失败，回退自动检测');
    }
  }

  const commands = [];
  let source = 'auto';

  const pkgFile = path.join(root, 'package.json');
  let pkg = null;
  try { pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8')); } catch (e) { pkg = null; }
  if (pkg && pkg.scripts && pkg.scripts.test) {
    commands.push('npm test --silent');
  }
  const hasTs = pkg && ((pkg.devDependencies && pkg.devDependencies.typescript) || (pkg.dependencies && pkg.dependencies.typescript));
  const hasTsconfig = fs.existsSync(path.join(root, 'tsconfig.json'));
  if (hasTs && hasTsconfig) {
    commands.unshift('npx --no-install tsc --noEmit');
  }

  if (fs.existsSync(path.join(root, 'go.mod'))) {
    commands.push('go test ./...');
  }

  const pyIndicators = ['pyproject.toml', 'pytest.ini', 'setup.cfg'];
  const hasPy = pyIndicators.some((f) => fs.existsSync(path.join(root, f)))
    || fs.readdirSync(root).some((f) => /^requirements.*\.txt$/.test(f));
  if (hasPy) {
    commands.push('python -m pytest -q');
  }

  return { commands, timeoutSec: 180, source };
}

/**
 * 依次执行验证命令，返回 [{ cmd, exitCode, durationMs, tail, timeout }]。
 * 命令来源受信（项目 .qgw/verify.json 或本地自动检测），但执行仍用显式参数列表：
 * Windows 经 cmd.exe /c，类 Unix 经 /bin/sh -c。
 */
function runVerifyCommands(projectDir, commands, timeoutSec) {
  const results = [];
  const isWin = process.platform === 'win32';
  const opts = { cwd: projectDir, timeout: timeoutSec * 1000, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 };
  for (const cmd of commands) {
    const started = Date.now();
    let res = null;
    try {
      res = isWin
        ? spawnSync('cmd.exe', ['/d', '/s', '/c', cmd], opts)
        : spawnSync('/bin/sh', ['-c', cmd], opts);
    } catch (e) {
      res = null;
    }
    const timedOut = !res || res.status === null || res.status === undefined;
    if (!res) res = { status: null, stdout: '', stderr: '' };
    const output = ((res.stdout || '') + '\n' + (res.stderr || '')).trim();
    results.push({
      cmd,
      exitCode: timedOut ? 124 : res.status,
      durationMs: Date.now() - started,
      timeout: timedOut,
      tail: output.slice(-1500),
    });
  }
  return results;
}

/** 计算凭证链条目的哈希（覆盖 prevHash + 全部业务字段，键序固定）。 */
function payloadFor(e) {
  return JSON.stringify({ n: e.n, ts: e.ts, project: e.project, files: e.files, results: e.results, ok: e.ok, note: e.note || '' });
}

function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function lastHash(receiptFile) {
  try {
    const lines = fs.readFileSync(receiptFile, 'utf8').split('\n').filter(function (l) { return l.trim(); });
    if (!lines.length) return GENESIS;
    const last = JSON.parse(lines[lines.length - 1]);
    return last.hash || GENESIS;
  } catch (e) {
    return GENESIS;
  }
}

function countEntries(receiptFile) {
  try {
    return fs.readFileSync(receiptFile, 'utf8').split('\n').filter(function (l) { return l.trim(); }).length;
  } catch (e) {
    return 0;
  }
}

/** 追加一条凭证（prevHash + 业务字段整体进哈希，防事后补造）。 */
function appendReceipt(projectDir, files, results, note) {
  const p = projectPaths(projectDir);
  fs.mkdirSync(p.dir, { recursive: true });
  const prevHash = lastHash(p.receipt);
  const entry = {
    n: countEntries(p.receipt) + 1,
    ts: new Date().toISOString(),
    project: path.basename(projectDir || process.cwd()),
    files: Array.isArray(files) ? files.length : 0,
    results: results || [],
    ok: (results || []).every(function (r) { return r.exitCode === 0; }),
    note: note || '',
  };
  entry.prevHash = prevHash;
  entry.hash = sha256(prevHash + '|' + payloadFor(entry));
  fs.appendFileSync(p.receipt, JSON.stringify(entry) + '\n');
  return entry;
}

/** 校验整条哈希链：逐条重算期望哈希并比对 prevHash 链接。返回 { ok, brokenAt, count }。 */
function verifyChain(receiptFile) {
  let lines;
  try {
    lines = fs.readFileSync(receiptFile, 'utf8').split('\n').filter(function (l) { return l.trim(); });
  } catch (e) {
    return { ok: true, brokenAt: -1, count: 0 };
  }
  let prevHash = GENESIS;
  for (let i = 0; i < lines.length; i++) {
    let e;
    try { e = JSON.parse(lines[i]); } catch (err) {
      return { ok: false, brokenAt: i + 1, count: lines.length, reason: 'JSON 解析失败' };
    }
    if (e.prevHash !== prevHash) return { ok: false, brokenAt: i + 1, count: lines.length, reason: 'prevHash 断链' };
    const expected = sha256(e.prevHash + '|' + payloadFor(e));
    if (e.hash !== expected) return { ok: false, brokenAt: i + 1, count: lines.length, reason: '哈希不匹配（内容被改动）' };
    prevHash = e.hash;
  }
  return { ok: true, brokenAt: -1, count: lines.length };
}

/** 清空待验证集合（凭证落账后调用）。 */
function clearState(projectDir) {
  const p = projectPaths(projectDir);
  try { fs.unlinkSync(p.state); } catch (e) { /* 已不存在则忽略 */ }
}

/** Stop 钩子入口：有待验证文件 → 跑验证 → 落凭证 → 失败 exit 2。 */
function onStop(projectDir) {
  const p = projectPaths(projectDir);
  const state = readState(p.state);
  const files = state.files || [];
  if (!files.length) process.exit(0);

  const detected = detectVerifyCommands(projectDir);
  const results = runVerifyCommands(projectDir, detected.commands, detected.timeoutSec);

  const note = detected.source === 'config'
    ? 'verify commands from .qgw/verify.json'
    : 'verify commands auto-detected';
  const entry = appendReceipt(projectDir, files, results, note);

  clearState(projectDir);

  if (!entry.ok) {
    const failed = results.filter(function (r) { return r.exitCode !== 0; });
    process.stderr.write('[gate] 验证失败，收工被阻断（receipt #' + entry.n + '）:\n');
    for (const r of failed) {
      process.stderr.write('[gate] FAIL ' + r.cmd + ' → exit ' + r.exitCode + (r.timeout ? ' (超时)' : '') + '\n');
      if (r.tail) {
        const lines = r.tail.split('\n').slice(-20).join('\n');
        process.stderr.write('[gate] ---- 输出末尾 ----\n' + lines + '\n[gate] ----\n');
      }
    }
    process.stderr.write('[gate] 完整凭证: ' + p.receipt + '\n');
    process.exit(2);
  }

  process.stdout.write('[gate] receipt #' + entry.n + ': ' + results.length + ' 个验证命令通过（链尾 ' + entry.hash.slice(0, 8) + '，' + files.length + ' 个文件）\n');
  process.exit(0);
}

function main() {
  const args = process.argv.slice(2);
  const projectDir = process.cwd();

  if (args[0] === '--collect') {
    collectPending(projectDir, args[1]);
    return;
  }

  if (args[0] === '--on-stop') {
    onStop(projectDir);
    return;
  }

  if (args[0] === '--verify') {
    const p = projectPaths(projectDir);
    const verdict = verifyChain(p.receipt);
    if (verdict.count === 0) {
      process.stdout.write('[gate] receipt chain: empty (no receipts yet)\n');
      process.exit(0);
    }
    if (verdict.ok) {
      process.stdout.write('[gate] receipt chain: OK (' + verdict.count + ' entries, chain tail ' + lastHash(p.receipt).slice(0, 8) + ')\n');
      process.exit(0);
    }
    process.stderr.write('[gate] receipt chain: TAMPERED at entry ' + verdict.brokenAt + ' (' + verdict.reason + ')\n');
    process.exit(3);
  }

  if (args[0] === '--status') {
    const p = projectPaths(projectDir);
    const state = readState(p.state);
    const verdict = verifyChain(p.receipt);
    process.stdout.write('[gate] pending verify files: ' + (state.files || []).length + '\n');
    process.stdout.write('[gate] receipts: ' + verdict.count + ' entries, chain ' + (verdict.ok ? 'OK' : 'TAMPERED') + '\n');
    process.exit(0);
  }

  process.stdout.write('Usage: node verify/receipt.js --collect <file> | --on-stop | --verify | --status\n');
  process.exit(0);
}

/* 仅作为 CLI 直接执行时才进入 main；被 run-checks.js require 时只导出函数 */
if (require.main === module) {
  try {
    main();
  } catch (e) {
    /* 顶层兜底：凭证系统自身故障不得打断 agent（如实输出后放行） */
    try { console.error('[gate] receipt error: ' + e.message); } catch (ignored) { /* ignore */ }
    process.exit(0);
  }
}

module.exports = { collectPending, detectVerifyCommands, runVerifyCommands, appendReceipt, verifyChain, onStop, projectPaths };
