import { App, applyDocumentTheme, applyHostStyleVariables, applyHostFonts } from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'gate-dashboard', version: '1.1.0' }, {});
let data = null; // collectData() 的 structuredContent
let tab = 'receipts';
const $root = document.getElementById('root');

/* ---------- 样式 ---------- */
const CSS = `
:root { color-scheme: light dark; }
* { box-sizing: border-box; }
body { margin: 0; padding: 14px; font: 13px/1.55 var(--zcode-font-family, ui-sans-serif, system-ui, sans-serif); }
button.refresh { float: right; border: 1px solid var(--zcode-border, #ccc); background: transparent; color: inherit; border-radius: 6px; padding: 3px 10px; cursor: pointer; }
button.refresh:hover { background: rgba(127,127,127,.15); }
h1 { font-size: 15px; margin: 0 90px 2px 0; }
.sub { color: var(--zcode-fg-muted, #888); margin: 0 0 12px; }
.tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--zcode-border, #ccc); margin-bottom: 12px; }
.tabs button { border: 0; background: transparent; color: inherit; padding: 5px 12px; cursor: pointer; border-radius: 6px 6px 0 0; font: inherit; }
.tabs button.active { background: rgba(127,127,127,.15); font-weight: 600; }
.badge { display: inline-block; padding: 1px 8px; border-radius: 10px; font-size: 11px; font-weight: 600; }
.badge.ok { background: #2ea44f22; color: #2ea44f; }
.badge.bad { background: #d1242f22; color: #d1242f; }
.badge.muted { background: rgba(127,127,127,.15); color: var(--zcode-fg-muted, #888); }
.card { border: 1px solid var(--zcode-border, #ccc); border-radius: 8px; padding: 10px 12px; margin-bottom: 8px; }
.card h3 { margin: 0 0 6px; font-size: 13px; display: flex; gap: 8px; align-items: center; }
.muted { color: var(--zcode-fg-muted, #888); }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; }
.chip { display: inline-block; background: rgba(127,127,127,.12); border-radius: 6px; padding: 1px 7px; margin: 2px 4px 2px 0; font-size: 11px; }
.row { display: flex; gap: 8px; align-items: baseline; padding: 3px 0; flex-wrap: wrap; }
.rule-row { padding: 4px 0; border-top: 1px dashed var(--zcode-border, #ccc); }
.rule-row:first-of-type { border-top: 0; }
details pre { white-space: pre-wrap; word-break: break-word; margin: 4px 0 0; font-size: 11px; }
.empty { text-align: center; color: var(--zcode-fg-muted, #888); padding: 30px 0; }
pre.md { white-space: pre-wrap; word-break: break-word; font-size: 12px; margin: 0; }
`;
/* ---------- 渲染原语 ---------- */

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function badge(text, cls) {
  return '<span class="badge ' + cls + '">' + esc(text) + '</span>';
}

function card(titleHtml, bodyHtml) {
  return '<div class="card"><h3>' + titleHtml + '</h3>' + bodyHtml + '</div>';
}

/* ---------- 四个视图 ---------- */

function vReceipts() {
  const r = data.receipts || { entries: [], chainOk: true, chainCount: 0 };
  const entries = r.entries || [];
  let h = '';
  if (data.pendingFiles && data.pendingFiles.length) {
    h += card('待验证文件（Stop 钩子收工时将自动验证）', data.pendingFiles.map((f) => '<span class="chip mono">' + esc(f) + '</span>').join(''));
  }
  if (!entries.length) {
    h += '<div class="empty">尚无凭证——agent 编辑文件并收工后，Stop 钩子会自动跑测试并落哈希链凭证</div>';
    return h;
  }
  h += entries.slice().reverse().map((e) => {
    const cmds = (e.results || []).map((c) =>
      '<div class="row"><span class="mono">' + esc(c.cmd) + '</span>' + badge('exit ' + c.exitCode, c.exitCode === 0 ? 'ok' : 'bad') + (c.timeout ? badge('超时', 'bad') : '') + '<span class="muted">' + (c.durationMs || 0) + 'ms</span></div>' +
      (c.tail ? '<details><summary class="muted">输出末尾</summary><pre>' + esc(c.tail) + '</pre></details>' : '')
    ).join('');
    const meta = badge(e.ok ? 'PASS' : 'FAIL', e.ok ? 'ok' : 'bad')
      + '<span class="muted">#' + e.n + ' · ' + esc((e.ts || '').replace('T', ' ').slice(0, 19))
      + ' · ' + (e.files || 0) + ' 文件 · 链 ' + esc(String(e.hash || '').slice(0, 8)) + ' ← ' + esc(String(e.prevHash || '').slice(0, 8));
    return card(meta, cmds || '<span class="muted">未配置验证命令，如实记录未验证</span>');
  }).join('');
  return h;
}
function vRules() {
  return data.rules.map((s) => card(
    esc(s.setId) + ' v' + esc(s.version) + ' ' + badge(s.rules.length + ' 条', 'muted')
    + badge(s.block + ' block', 'bad') + badge(s.warn + ' warn', 'muted'),
    '<div class="muted">' + esc(s.description) + '</div>'
    + s.rules.map((r) => '<div class="rule-row"><span class="mono">' + esc(r.id) + '</span> ' + badge(r.severity, r.severity === 'block' ? 'bad' : 'muted') + '<div class="muted" style="flex:1">' + esc(r.message) + '</div></div>').join(''),
  )).join('');
}
function vEvals() {
  const e = data.evals || {};
  let h = '<div class="muted">' + esc(e.protocol || '') + ' · ' + (e.caseCount || 0) + ' 个场景</div>';
  if (!e.latestText) {
    h += '<div class="empty">尚无实测结果——跑 evals/cases/ 下的三臂消融后结果落 evals/results/</div>';
    return h;
  }
  h += '<div class="card"><h3>' + esc(e.latestFile) + '</h3><pre class="md">' + esc(e.latestText) + '</pre></div>';
  return h;
}
function vRunner() {
  const d = data.detectedVerify || { commands: [], source: 'auto' };
  let h = '<div class="muted">来源：' + esc(d.source === 'config' ? '项目 .qgw/verify.json 显式配置' : '本地自动检测（package.json / go.mod / pytest / tsconfig）') + ' · 超时 ' + esc(d.timeoutSec) + 's</div>';
  h += d.commands && d.commands.length
    ? d.commands.map((c) => '<div class="row"><span class="mono">' + esc(c) + '</span><span class="muted">Stop 钩子收工时自动执行</span></div>').join('')
    : '<div class="empty">未检测到测试运行器——凭证会如实记为"未验证"。可在项目 .qgw/verify.json 里显式配置</div>';
  return h;
}
/* ---------- 外壳与主流程 ---------- */

const TABS = [
  { id: 'receipts', label: '凭证链' },
  { id: 'rules', label: '规则' },
  { id: 'evals', label: '消融' },
  { id: 'runner', label: '运行器' },
];
const VIEWS = { receipts: vReceipts, rules: vRules, evals: vEvals, runner: vRunner };

function render() {
  if (!data) {
    $root.innerHTML = '<div class="empty">加载中…</div>';
    return;
  }
  const chain = data.receipts || {};
  const chainBadge = chain.chainCount === 0
    ? badge('无凭证', 'muted')
    : chain.chainOk
      ? badge('链完整 ' + chain.chainCount + ' 条', 'ok')
      : badge('链损坏 @#' + chain.chainBrokenAt, 'bad');
  $root.innerHTML =
    '<button class="refresh" id="btn-refresh">刷新</button>'
    + '<h1>质量门禁面板 · ' + esc(data.project) + '</h1>'
    + '<p class="sub">宿主强制 gate（42 规则）+ Stop 验证凭证 + 消融基准 —— ' + chainBadge + '</p>'
    + '<div class="tabs">' + TABS.map((t) => '<button data-tab="' + t.id + '" class="' + (t.id === tab ? 'active' : '') + '">' + t.label + '</button>').join('') + '</div>'
    + '<div id="view">' + VIEWS[tab]() + '</div>';
  $root.querySelectorAll('[data-tab]').forEach((b) => {
    b.onclick = () => { tab = b.dataset.tab; render(); };
  });
  const btn = document.getElementById('btn-refresh');
  if (btn) btn.onclick = loadData;
}
async function loadData() {
  try {
    const res = await app.callServerTool({ name: 'gate_dashboard_get_data', arguments: {} });
    data = res.structuredContent || null;
  } catch (e) {
    $root.innerHTML = '<div class="empty">数据加载失败：' + esc(e.message || String(e)) + '</div>';
    return;
  }
  render();
}

/* ---------- 启动（先装处理器再连接，防丢初始数据） ---------- */

const ctx = app.getHostContext();
if (ctx) {
  applyDocumentTheme(ctx.theme);
  applyHostStyleVariables(document, ctx.styles);
  applyHostFonts(document, ctx.typography);
}
app.onhostcontextchanged = () => {
  const c = app.getHostContext();
  if (c) {
    applyDocumentTheme(c.theme);
    applyHostStyleVariables(document, c.styles);
    applyHostFonts(document, c.typography);
  }
};
render();
(async () => {
  await app.connect();
  await loadData();
})();
