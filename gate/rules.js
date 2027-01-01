#!/usr/bin/env node
'use strict';
/**
 * gate/rules.js — 声明式规则集：三层发现 + 匹配（纯函数、无状态、可独立测试）
 *
 * 发现顺序（同 id 规则集，后加载覆盖先加载）：
 *   1. gate/rules/ 下的 JSON                内置（仓库自带，保持中立）
 *   2. 项目 .qgw/packs/<pack>/rules/ 下的 JSON   领域/项目包
 *   3. 项目 .qgw/rules/ 下的 JSON           项目本地（最高优先）
 *
 * 规则集 schema（数据文件，贡献者不改引擎即可加规则）：
 *   {
 *     "id": "secrets", "version": "1.0.0",
 *     "appliesTo": { "extensions": [".js", ".py"], "tools": ["bash"] },
 *     "rules": [
 *       { "id": "SEC-001", "severity": "block" | "warn",
 *         "pattern": "<JS 正则源>", "flags": "i",     // 匹配新写入内容
 *         "removed": true,                            // 可选：改匹配被删除内容（Edit/MultiEdit 的 old_string；Write 无删除语义）
 *         "pathPattern": "(^|/)\\.env$",              // 可选：附加文件路径过滤（统一为 / 分隔后测试）
 *         "message": "命中时展示给 agent 的说明" }
 *     ]
 *   }
 *
 * 纪律：引擎自身任何异常一律视为"该条规则不命中"——门禁故障不得误伤 agent。
 * 依赖：Node.js >= 14（仅标准库）。
 */

const fs = require('fs');
const path = require('path');

const BUILTIN_DIR = path.resolve(__dirname, 'rules');

function listJson(dir) {
  try {
    return fs.readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => path.join(dir, f));
  } catch (e) {
    return [];
  }
}

function loadSetFile(file) {
  try {
    const set = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (set && set.id && Array.isArray(set.rules)) return set;
  } catch (e) {
    console.error(`[gate] 规则集解析失败（已跳过）: ${file}`);
  }
  return null;
}

/**
 * 按三层顺序加载全部规则集（同 id 后加载的覆盖先加载的）。
 * @param {string} [projectDir] 项目根目录（可为空）
 * @param {string[]} [packDirs] 领域/项目包目录列表
 */
function loadRuleSets(projectDir, packDirs) {
  const dirs = [BUILTIN_DIR];
  for (const p of packDirs || []) dirs.push(path.join(p, 'rules'));
  if (projectDir) dirs.push(path.join(projectDir, '.qgw', 'rules'));

  const byId = new Map();
  for (const dir of dirs) {
    for (const file of listJson(dir)) {
      const set = loadSetFile(file);
      if (set) byId.set(set.id, set);
    }
  }
  return Array.from(byId.values());
}

/** 规则集是否适用于本次事件：文件事件按扩展名，Bash 事件按 tools。 */
function setApplies(set, ctx) {
  const applies = set.appliesTo || {};
  const exts = (applies.extensions || []).map((e) => String(e).toLowerCase());
  const tools = (applies.tools || []).map((t) => String(t).toLowerCase());
  if (ctx.tool === 'bash') return tools.includes('bash');
  if (exts.length && exts.includes(ctx.ext)) return true;
  return tools.includes('bash') && ctx.content && !ctx.ext;
}

/** 文件路径统一为 POSIX 分隔后测试 pathPattern。 */
function pathMatches(patternSource, filePath) {
  if (!filePath) return false;
  const normalized = String(filePath).replace(/\\/g, '/');
  try {
    return new RegExp(patternSource).test(normalized);
  } catch (e) {
    return false;
  }
}

function toViolation(set, rule) {
  return {
    setId: set.id,
    id: rule.id,
    severity: rule.severity === 'block' ? 'block' : 'warn',
    message: rule.message || '',
  };
}

/**
 * 对一组规则集执行匹配。
 * @param {Array} sets loadRuleSets() 的结果
 * @param {Object} ctx { tool, ext, filePath, content, removedContent }
 * @returns {Array<{setId,id,severity,message}>}
 */
function matchRules(sets, ctx) {
  const hits = [];
  const content = ctx.content || '';
  const removedContent = ctx.removedContent || '';
  const tool = String(ctx.tool || '').toLowerCase();
  const isEdit = tool === 'edit' || tool === 'multiedit' || tool === 'write';

  for (const set of sets) {
    if (!setApplies(set, { ...ctx, tool })) continue;
    for (const rule of set.rules || []) {
      try {
        if (rule.removed) {
          // removed 规则只在真实"减法编辑"上有意义：Write 是整文件重写，无删除语义
          if (!isEdit || tool === 'write' || !removedContent) continue;
          if (rule.pathPattern && !pathMatches(rule.pathPattern, ctx.filePath)) continue;
          if (new RegExp(rule.pattern, rule.flags || '').test(removedContent)) {
            hits.push(toViolation(set, rule));
          }
        } else {
          if (!content) continue;
          if (rule.pathPattern && !pathMatches(rule.pathPattern, ctx.filePath)) continue;
          if (new RegExp(rule.pattern, rule.flags || '').test(content)) {
            hits.push(toViolation(set, rule));
          }
        }
      } catch (e) {
        // 引擎异常 → 该条规则不命中
      }
    }
  }
  return hits;
}

module.exports = { loadRuleSets, matchRules, BUILTIN_DIR };
