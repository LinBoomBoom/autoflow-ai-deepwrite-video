#!/usr/bin/env node
// scripts/check-workflow.mjs
// 校验 DSH `workflow` 工具的脚本体（script body）：
//   1) 语法检查：用 vm.Script 包装成引擎同款 async IIFE 编译（顶层 return/await 不误报）。
//   2) 通用检查（任意 workflow 脚本）：顶层 return、args、agent()/parallel()/pipeline()/phase()
//      计数、沙箱禁止项（require/import/process/console/fetch/fs）、硬编码密钥。
//   3) 主流水线专属检查（未传参或传主脚本时）：v2 八阶段名、roles 引用、runs/ 落盘、
//      分片（25-segments + segments/ + manifest）、agent 数量下限、扇出、defaults/schemas/platforms 可解析。
//
// 用法：
//   node scripts/check-workflow.mjs                                    # workflows/pipeline.workflow.js（含主流水线专属检查）
//   node scripts/check-workflow.mjs workflows/repair.workflow.js       # 通用检查
//   node scripts/check-workflow.mjs workflows/repair2.workflow.js
//
// 输出最后一行：OK 或 FAIL: N 项；退出码 0/1

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSET_ROOT = path.resolve(HERE, '..');
const MAIN_SCRIPT = path.join(ASSET_ROOT, 'workflows', 'pipeline.workflow.js');

const log = (...args) => console.log(...args);
const results = [];
const pass = (msg) => results.push({ level: 'ok', msg });
const fail = (msg) => results.push({ level: 'fail', msg });
const warn = (msg) => results.push({ level: 'warn', msg });

/** v2 八阶段（固定 id）。 */
const REQUIRED_PHASES = ['G0_brief', 'S1_script', 'S2_bible', 'S3_storyboard', 'S4_assets', 'S5_assembly', 'S6_review', 'S7_publish'];

function syntaxCheck(code) {
  try {
    // eslint-disable-next-line no-new
    new vm.Script(`(async () => {\n${code}\n})()`, { filename: 'workflow:script', lineOffset: -1 });
    return { ok: true };
  } catch (error) {
    const stack = String(error?.stack ?? '');
    const match = stack.match(/workflow:script:(\d+)/);
    return { ok: false, message: error?.message ?? String(error), line: match ? Number(match[1]) : 0 };
  }
}

const count = (code, re) => (code.match(re) ?? []).length;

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
    if (lineNo >= 1 && lineNo <= lines.length) log(`   ${String(lineNo).padStart(4)} | ${lines[lineNo - 1]}`);
  }
}

function main() {
  const targetArg = process.argv[2];
  if (targetArg === '--help' || targetArg === '-h') {
    log('用法: node scripts/check-workflow.mjs [scriptPath]');
    log('  不传参数：检查主流水线 workflows/pipeline.workflow.js（含 v2 八阶段专属检查）');
    log('  传路径：  通用检查（任意 workflow 脚本体）');
    process.exit(0);
  }

  const target = path.resolve(targetArg || MAIN_SCRIPT);
  const isMain = target === path.resolve(MAIN_SCRIPT);
  log(`🔍 检查 workflow 脚本：${target}`);
  log(`   模式：${isMain ? '主流水线（通用 + v2 八阶段专属检查）' : '通用检查（跳过主流水线专属规则）'}`);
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

  // 1. 语法
  const syntax = syntaxCheck(code);
  if (syntax.ok) pass(`语法通过（async IIFE 编译，${lineCount} 行）`);
  else {
    fail(`语法错误：${syntax.message}（约第 ${syntax.line} 行）`);
    printContext(code, syntax.line);
  }

  const parallelCount = count(code, /\bparallel\s*\(/g);
  const pipelineCount = count(code, /\bpipeline\s*\(/g);
  const agentCount = count(code, /\bagent\s*\(/g);
  const agentAwaitCount = count(code, /await\s+agent\s*\(/g) + count(code, /return\s+agent\s*\(/g) + count(code, /await\s+Promise\.all/g);
  const phasesFound = extractPhases(code);

  // 2. 阶段
  if (isMain) {
    for (const phaseId of REQUIRED_PHASES) {
      if (new RegExp(`phase\\(\\s*['"\`]${phaseId}['"\`]\\s*\\)`).test(code)) pass(`phase 标注存在：${phaseId}`);
      else fail(`缺少 phase('${phaseId}') 标注（v2 八阶段）`);
    }
    const order = phasesFound.filter((name) => REQUIRED_PHASES.includes(name));
    if (order.join('→') === REQUIRED_PHASES.join('→')) pass(`阶段顺序正确：${order.join(' → ')}`);
    else fail(`阶段顺序不符：${order.join(' → ') || '（无）'}`);
  } else if (phasesFound.length > 0) {
    pass(`phase 标注存在（${phasesFound.length} 个：${phasesFound.join(' → ')}）`);
  } else {
    fail('没有任何 phase() 阶段标注');
  }
  const duplicated = phasesFound.filter((name, index) => phasesFound.indexOf(name) !== index);
  if (duplicated.length > 0) warn(`phase 名称重复：${[...new Set(duplicated)].join(', ')}`);

  // 3. 扇出与 agent
  if (isMain) {
    if (parallelCount + pipelineCount > 0) pass(`存在并行扇出：parallel ${parallelCount} 处 / pipeline ${pipelineCount} 处`);
    else fail('没有任何 parallel()/pipeline() 扇出');
    if (agentCount >= 8) pass(`agent() 调用 ${agentCount} 处（8 阶段多 Agent 编排）`);
    else fail(`agent() 调用仅 ${agentCount} 处，至少需要 8 处`);
  } else {
    if (agentCount > 0) pass(`agent() 调用 ${agentCount} 处（await/return 形式 ${agentAwaitCount} 处）`);
    else fail('没有任何 agent() 调用');
    if (parallelCount + pipelineCount > 0) pass(`存在并行扇出：parallel ${parallelCount} 处 / pipeline ${pipelineCount} 处`);
  }
  if (agentCount > 0 && agentAwaitCount === 0) fail('agent() 调用没有被 await / return');

  // 4. args 与 return
  if (/\bargs\b/.test(code)) pass('使用 args 入参（约定 { runId, briefPath, dryRun, root, assetRoot }）');
  else if (isMain) fail('没有引用 args 入参');
  else warn('没有引用 args 入参');
  if (isMain) {
    if (/briefPath/.test(code)) pass('支持 args.briefPath 覆盖 brief 路径');
    else fail('缺少 args.briefPath 约定');
    if (/dryRun|dry_run/.test(code)) pass('支持 dry_run 分支');
    else fail('缺少 dry_run 分支');
    if (/assetRoot|ASSETS/.test(code)) pass('支持 assetRoot（技能目录）与 root（项目目录）分离');
    else fail('缺少 assetRoot 约定');
  }
  if (/^\s*return\s+[{\[]/m.test(code)) pass('存在顶层 return（结构化摘要）');
  else fail('缺少顶层 return 结构化摘要');

  // 5. 沙箱禁止项/密钥
  const forbidden = [
    { re: /\brequire\s*\(/, label: 'require()' },
    { re: /^\s*import\s+/m, label: 'ESM import 语句' },
    { re: /\bprocess\.\w+/, label: 'process.*' },
    { re: /\bconsole\.\w+/, label: 'console.*（用 log()）' },
    { re: /\bfetch\s*\(/, label: 'fetch()（无网络）' },
    { re: /node:fs|node:path|child_process/, label: 'Node 内置模块' },
    { re: /\bwriteFile|readFileSync|mkdirSync/, label: '文件系统调用' },
  ];
  for (const item of forbidden) if (item.re.test(code)) fail(`脚本内出现禁止项：${item.label}`);
  if (!forbidden.some((item) => item.re.test(code))) pass('无 Node API / 网络 / 文件系统调用（符合沙箱约束）');
  const hasSecret = /sk-[A-Za-z0-9]{12,}/.test(code) || /(api[_-]?key|access[_-]?token|secret)\s*[:=]\s*['"][A-Za-z0-9_\-]{8,}/i.test(code);
  if (hasSecret) fail('疑似硬编码密钥/Token');
  else pass('无硬编码密钥');

  // 6. 主流水线专属：roles / runs / 分片 / 物料链
  if (isMain) {
    if (/roles\//.test(code)) pass('prompt 中引用了 roles/*.md 角色文件');
    else warn('未引用 roles/*.md');
    if (/runs\//.test(code)) pass('prompt 中给出 runs/<runId>/ 落盘路径');
    else fail('没有给出 runs/<runId>/ 落盘路径');
    const hasSegments = /25-segments/.test(code) && /segments\//.test(code) && /manifest\.json/.test(code);
    if (hasSegments) pass('S3/S4 采用 25-segments + segments/ 分片 + manifest.json 汇总（避免并发写冲突）');
    else fail('缺少 25-segments / segments/ / manifest.json 分片约定');
    if (/15-bible/.test(code) && /bible\.json/.test(code) && /anchors\.md/.test(code)) pass('S2 建模定型落盘 15-bible/bible.json + anchors.md');
    else fail('缺少 15-bible/bible.json + anchors.md 约定');
    if (/35-edit\/edl\.json/.test(code) && /subtitles\.srt/.test(code) && /35-master\/master\.json/.test(code)) pass('S5 组装落盘 edl.json + subtitles.srt + master.json');
    else fail('缺少 35-edit/edl.json + subtitles.srt + 35-master/master.json 约定');
    if (/douyin\.json/.test(code) && /hongguo\.json/.test(code)) pass('S7 双平台发布包 douyin.json + hongguo.json');
    else fail('缺少双平台发布包约定');
    if (/config\/platforms\.json/.test(code) || /PLATFORMS_JSON/.test(code)) pass('S7 平台规格读取 config/platforms.json');
    else warn('未显式读取 config/platforms.json（建议平台规则以它为唯一来源）');
    if (/pipeline_version/.test(code) && /2\.0/.test(code)) pass('run.json/99-summary 写 pipeline_version "2.0"');
    else fail('缺少 pipeline_version "2.0"');
  }

  // 7. 配置/契约文件
  if (isMain) {
    const defaultsFile = path.join(ASSET_ROOT, 'config', 'defaults.json');
    try {
      const defaults = JSON.parse(fs.readFileSync(defaultsFile, 'utf8'));
      const okDefaults = defaults && defaults.parallel && Number(defaults.parallel.bible) > 0 && Array.isArray(defaults.stages) && defaults.stages.length === 8;
      if (okDefaults) pass('config/defaults.json 可解析且含 v2 parallel/stages');
      else fail('config/defaults.json 缺少 v2 字段（parallel.bible / stages×8）');
    } catch (error) {
      fail(`config/defaults.json 解析失败：${error.message}`);
    }

    const platformsFile = path.join(ASSET_ROOT, 'config', 'platforms.json');
    if (fs.existsSync(platformsFile)) {
      try {
        const platforms = JSON.parse(fs.readFileSync(platformsFile, 'utf8'));
        if (platforms?.platforms?.douyin && platforms?.platforms?.hongguo) pass('config/platforms.json 含抖音/红果两套规格');
        else fail('config/platforms.json 缺少 platforms.douyin/hongguo');
      } catch (error) {
        fail(`config/platforms.json 解析失败：${error.message}`);
      }
    } else {
      fail('缺少 config/platforms.json');
    }

    const schemaDir = path.join(ASSET_ROOT, 'schemas');
    const requiredSchemas = ['script', 'shot', 'manifest', 'review', 'publish', 'bible', 'segment', 'edl', 'master', 'platform-publish'];
    const files = fs.existsSync(schemaDir) ? fs.readdirSync(schemaDir).filter((file) => file.endsWith('.schema.json')) : [];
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
    else pass(`schemas 齐备且可解析（${files.length} 个）`);
  }

  // 8. 结构摘要
  log('');
  log('🧩 结构摘要');
  log(`   phase（${phasesFound.length} 个）：${phasesFound.join(' → ') || '（无）'}`);
  log(`   agent() 调用：${agentCount} 处（await/return ${agentAwaitCount} 处）`);
  log(`   扇出：parallel ${parallelCount} / pipeline ${pipelineCount}`);
  log(`   行数：${lineCount} 行 / ${(code.length / 1024).toFixed(1)} KB`);
  log('');

  for (const result of results) log(`${result.level === 'ok' ? '✅' : result.level === 'warn' ? '⚠️' : '❌'} ${result.msg}`);
  const failures = results.filter((result) => result.level === 'fail');
  const warnings = results.filter((result) => result.level === 'warn');
  const passed = results.filter((result) => result.level === 'ok').length;
  log('');
  if (failures.length === 0) {
    log(isMain
      ? `OK: v2 workflow 脚本语法与结构检查通过（${passed} 项通过，${warnings.length} 项警告）`
      : `OK: workflow 脚本通用检查通过（${passed} 项通过，${warnings.length} 项警告；主流水线专属检查已跳过）`);
    process.exit(0);
  }
  log(`FAIL: ${failures.length} 项检查失败`);
  for (const failure of failures) log(`  - ${failure.msg}`);
  process.exit(1);
}

main();
