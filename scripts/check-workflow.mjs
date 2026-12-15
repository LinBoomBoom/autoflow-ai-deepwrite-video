#!/usr/bin/env node
// scripts/check-workflow.mjs
// 校验 DSH `workflow` 工具的脚本体（script body）：
//   1) 语法检查：用 vm.Script 包装成引擎同款 async IIFE 编译，
//      因此顶层 return / 顶层 await 不会误报（node --check 会误报）。
//   2) 通用检查（任意 workflow 脚本）：顶层 return、是否引用 args、agent()/parallel()/pipeline()/phase()
//      调用计数、是否 await agent、沙箱禁止项（require/import/process/console/fetch/fs）、硬编码密钥。
//   3) 主流水线专属检查（仅在目标为主脚本或未传参时启用）：六个阶段名、roles 角色文件引用、
//      runs/<runId>/ 落盘路径、S3 分片 + manifest 汇总、agent 数量下限、扇出、defaults.json / schemas 可解析。
//   修复流水线（workflows/repair*.workflow.js）等其它脚本只跑通用检查，不会被主流水线的阶段名判 FAIL。
//
// 用法：
//   node scripts/check-workflow.mjs                                   # 默认检查主脚本（20 项检查）
//   node scripts/check-workflow.mjs workflows/repair.workflow.js      # 通用检查（修复流水线）
//   node scripts/check-workflow.mjs workflows/repair2.workflow.js
//
// 输出最后一行：OK 或 FAIL: N 项（可 grep）；退出码 0/1

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG_DIR = path.resolve(HERE, '..');
const MAIN_SCRIPT = path.join(PKG_DIR, 'workflows', 'pipeline.workflow.js');

const log = (...args) => console.log(...args);
const results = [];
const pass = (msg) => results.push({ level: 'ok', msg });
const fail = (msg) => results.push({ level: 'fail', msg });
const warn = (msg) => results.push({ level: 'warn', msg });

const REQUIRED_PHASES = ['G0_brief', 'S1_script', 'S2_storyboard', 'S3_assets', 'S4_review', 'S5_publish'];

/** 与 DSH workflow 引擎一致：包成 async IIFE 后编译。lineOffset=-1 让报错行号回到脚本体行号。 */
function syntaxCheck(code) {
  try {
    // eslint-disable-next-line no-new
    new vm.Script(`(async () => {\n${code}\n})()`, {
      filename: 'workflow:script',
      lineOffset: -1,
    });
    return { ok: true };
  } catch (error) {
    const stack = String(error?.stack ?? '');
    const match = stack.match(/workflow:script:(\d+)/);
    const line = match ? Number(match[1]) : 0;
    return { ok: false, message: error?.message ?? String(error), line, stack };
  }
}

function count(code, re) {
  return (code.match(re) ?? []).length;
}

/** 提取脚本里出现的 phase('...') 标题（按出现顺序）。 */
function extractPhases(code) {
  const names = [];
  const re = /phase\(\s*(['"`])([^'"`]+)\1\s*\)/g;
  let match;
  while ((match = re.exec(code)) !== null) names.push(match[2]);
  return names;
}

function printContext(code, line) {
  if (!Number.isFinite(line) || line <= 0) return;
  const lines = code.split('\n');
  for (let offset = -2; offset <= 2; offset += 1) {
    const lineNo = line + offset;
    if (lineNo >= 1 && lineNo <= lines.length) {
      log(`   ${String(lineNo).padStart(4)} | ${lines[lineNo - 1]}`);
    }
  }
}

function main() {
  const targetArg = process.argv[2];
  if (targetArg === '--help' || targetArg === '-h') {
    log('用法: node scripts/check-workflow.mjs [scriptPath]');
    log('  不传参数：检查主流水线脚本 workflows/pipeline.workflow.js（含主流水线专属检查）');
    log('  传路径：  通用检查（任意 workflow 脚本体，跳过主流水线专属检查）');
    process.exit(0);
  }

  const target = path.resolve(targetArg || MAIN_SCRIPT);
  const isMain = target === path.resolve(MAIN_SCRIPT);
  log(`🔍 检查 workflow 脚本：${target}`);
  log(`   模式：${isMain ? '主流水线（通用 + 主流水线专属检查）' : '通用检查（跳过主流水线专属规则）'}`);
  log('');

  if (!fs.existsSync(target)) {
    log(`❌ FAIL: 文件不存在：${target}`);
    process.exit(1);
  }
  const code = fs.readFileSync(target, 'utf8');
  if (code.trim().length === 0) {
    log('❌ FAIL: 文件为空');
    process.exit(1);
  }
  const lineCount = code.split('\n').length;

  // ---------- 1. 语法（通用） ----------
  const syntax = syntaxCheck(code);
  if (syntax.ok) pass(`语法通过（async IIFE 编译，${lineCount} 行）`);
  else {
    fail(`语法错误：${syntax.message}（约第 ${syntax.line} 行）`);
    printContext(code, syntax.line);
  }

  // 计数（先算好，供后续检查与摘要复用）
  const parallelCount = count(code, /\bparallel\s*\(/g);
  const pipelineCount = count(code, /\bpipeline\s*\(/g);
  const agentCount = count(code, /\bagent\s*\(/g);
  const agentAwaitCount = count(code, /await\s+agent\s*\(/g) + count(code, /return\s+agent\s*\(/g) + count(code, /await\s+Promise\.all/g);
  const phasesFound = extractPhases(code);

  // ---------- 2. 阶段标注 ----------
  if (isMain) {
    for (const phaseId of REQUIRED_PHASES) {
      const re = new RegExp(`phase\\(\\s*['"\`]${phaseId}['"\`]\\s*\\)`);
      if (re.test(code)) pass(`phase 标注存在：${phaseId}`);
      else fail(`缺少 phase('${phaseId}') 标注`);
    }
  } else if (phasesFound.length > 0) {
    pass(`phase 标注存在（${phasesFound.length} 个：${phasesFound.join(' → ')}）`);
  } else {
    fail('没有任何 phase() 阶段标注');
  }
  const duplicatePhases = phasesFound.filter((name, index) => phasesFound.indexOf(name) !== index);
  if (duplicatePhases.length > 0) warn(`phase 名称重复：${[...new Set(duplicatePhases)].join(', ')}`);

  // ---------- 3. 扇出与 agent 数量 ----------
  if (isMain) {
    if (parallelCount + pipelineCount > 0) pass(`存在并行扇出：parallel ${parallelCount} 处 / pipeline ${pipelineCount} 处`);
    else fail('没有任何 parallel()/pipeline() 扇出');
    if (agentCount >= 8) pass(`agent() 调用 ${agentCount} 处（多 Agent 编排）`);
    else fail(`agent() 调用仅 ${agentCount} 处，至少需要 8 处（G0/S1/S2/S3/S4/S5/汇总）`);
  } else {
    if (agentCount > 0) pass(`agent() 调用 ${agentCount} 处（await/return 形式 ${agentAwaitCount} 处）`);
    else fail('没有任何 agent() 调用（workflow 脚本应派单给子 Agent）');
    if (parallelCount + pipelineCount > 0) pass(`存在并行扇出：parallel ${parallelCount} 处 / pipeline ${pipelineCount} 处`);
  }
  if (agentCount > 0 && agentAwaitCount === 0) fail('agent() 调用没有被 await / return（脚本拿不到子 Agent 结果）');

  // ---------- 4. args 与顶层 return（通用；args 在通用模式下只告警） ----------
  if (/\bargs\b/.test(code)) pass('使用 args 入参（约定 { root, assetRoot, briefPath, dryRun }）');
  else if (isMain) fail('没有引用 args 入参');
  else warn('没有引用 args 入参（若该脚本无需入参可忽略）');

  if (isMain) {
    if (/briefPath/.test(code)) pass('支持 args.briefPath 覆盖 brief 路径');
    else fail('缺少 args.briefPath 约定');
    if (/dryRun|dry_run/.test(code)) pass('支持 dry_run 分支');
    else fail('缺少 dry_run 分支');
  }

  if (/^\s*return\s+[{\[]/m.test(code)) pass('存在顶层 return（结构化摘要）');
  else fail('缺少顶层 return 结构化摘要');

  // ---------- 5. 沙箱禁止项与密钥（通用，不放宽） ----------
  const forbidden = [
    { re: /\brequire\s*\(/, label: 'require()' },
    { re: /^\s*import\s+/m, label: 'ESM import 语句' },
    { re: /\bprocess\.\w+/, label: 'process.*（workflow 沙箱无 process）' },
    { re: /\bconsole\.\w+/, label: 'console.*（沙箱无 console，改用 log()）' },
    { re: /\bfetch\s*\(/, label: 'fetch()（沙箱无网络）' },
    { re: /node:fs|node:path|child_process/, label: 'Node 内置模块（沙箱无文件系统）' },
    { re: /\bwriteFile|readFileSync|mkdirSync/, label: '文件系统调用（落盘必须由子 Agent 完成）' },
  ];
  for (const item of forbidden) {
    if (item.re.test(code)) fail(`脚本内出现禁止项：${item.label} → 违反 workflow 沙箱约束`);
  }
  if (!forbidden.some((item) => item.re.test(code))) pass('无 Node API / 网络 / 文件系统调用（符合沙箱约束）');

  const hasSecret = /sk-[A-Za-z0-9]{12,}/.test(code) || /(api[_-]?key|access[_-]?token|secret)\s*[:=]\s*['"][A-Za-z0-9_\-]{8,}/i.test(code);
  if (hasSecret) fail('疑似硬编码密钥/Token（必须通过环境变量或 config 注入）');
  else pass('无硬编码密钥');

  // ---------- 6. 主流水线专属：角色文件 / 落盘路径 / S3 分片 ----------
  if (isMain) {
    if (/roles\//.test(code)) pass('prompt 中引用了 roles/*.md 角色文件');
    else warn('未引用 roles/*.md（角色提示词可能不完整）');
    if (/runs\//.test(code)) pass('prompt 中给出 runs/<runId>/ 落盘路径');
    else fail('没有给出 runs/<runId>/ 落盘路径');
    if (/30-assets\/shot-/.test(code) && /manifest\.json/.test(code)) pass('S3 采用 shot-<id>.json 分片 + manifest.json 汇总（避免并发写冲突）');
    else fail('缺少 S3 分片（30-assets/shot-<id>.json）与 manifest 汇总约定');
  }

  // ---------- 7. 主流水线专属：config / schemas ----------
  if (isMain) {
    const defaultsFile = path.join(PKG_DIR, 'config', 'defaults.json');
    if (fs.existsSync(defaultsFile)) {
      try {
        const defaults = JSON.parse(fs.readFileSync(defaultsFile, 'utf8'));
        if (defaults && typeof defaults === 'object' && defaults.parallel && typeof defaults.budget_stop_ratio === 'number') {
          pass('config/defaults.json 可解析且含 parallel / budget_stop_ratio');
        } else {
          fail('config/defaults.json 字段缺失（需要 parallel / budget_stop_ratio）');
        }
      } catch (error) {
        fail(`config/defaults.json 解析失败：${error.message}`);
      }
    } else {
      warn('缺少 config/defaults.json');
    }

    const schemaDir = path.join(PKG_DIR, 'schemas');
    const requiredSchemas = ['script', 'shot', 'manifest', 'review', 'publish'];
    if (fs.existsSync(schemaDir)) {
      const files = fs.readdirSync(schemaDir).filter((file) => file.endsWith('.schema.json'));
      const broken = [];
      for (const file of files) {
        try {
          JSON.parse(fs.readFileSync(path.join(schemaDir, file), 'utf8'));
        } catch {
          broken.push(file);
        }
      }
      const missing = requiredSchemas.filter((name) => !files.includes(`${name}.schema.json`));
      if (broken.length > 0) fail(`schema 文件 JSON 损坏：${broken.join(', ')}`);
      else if (missing.length > 0) fail(`缺少 schema：${missing.map((name) => `${name}.schema.json`).join(', ')}`);
      else pass(`schemas 齐备且可解析（${files.length} 个：${files.join(' / ')}）`);
    } else {
      fail('缺少 schemas/ 目录');
    }
  }

  // ---------- 8. 结构摘要 ----------
  log('');
  log('🧩 结构摘要');
  log(`   phase（${phasesFound.length} 个）：${phasesFound.join(' → ') || '（无）'}`);
  log(`   agent() 调用：${agentCount} 处（await/return 形式 ${agentAwaitCount} 处）`);
  log(`   扇出：parallel ${parallelCount} 处 / pipeline ${pipelineCount} 处`);
  log(`   行数：${lineCount} 行 / ${(code.length / 1024).toFixed(1)} KB`);
  log('');

  // ---------- 输出 ----------
  for (const result of results) {
    log(`${result.level === 'ok' ? '✅' : result.level === 'warn' ? '⚠️' : '❌'} ${result.msg}`);
  }
  const failures = results.filter((result) => result.level === 'fail');
  const warnings = results.filter((result) => result.level === 'warn');
  const passed = results.filter((result) => result.level === 'ok').length;
  log('');
  if (failures.length === 0) {
    log(isMain
      ? `OK: workflow 脚本语法与结构检查通过（${passed} 项通过，${warnings.length} 项警告）`
      : `OK: workflow 脚本通用检查通过（${passed} 项通过，${warnings.length} 项警告；主流水线专属检查已跳过）`);
    process.exit(0);
  }
  log(`FAIL: ${failures.length} 项检查失败`);
  for (const failure of failures) log(`  - ${failure.msg}`);
  process.exit(1);
}

main();
