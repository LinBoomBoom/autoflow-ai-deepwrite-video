#!/usr/bin/env node
// scripts/lib/schema-lite.mjs
// 纯标准库 JSON Schema 子集校验器（draft-07 子集：type / properties / required /
// additionalProperties / items / enum / const / oneOf）。
// 不依赖 ajv，供 validate-run.mjs 与其它脚本复用。
// 用法：
//   import { validateJson, loadSchema, readJson } from './lib/schema-lite.mjs';
//   const errs = validateJson(value, schema);           // -> ['0-script.json.scenes[0].est_sec 应为 number，实际 string']
// 说明：只做结构/类型校验，不做业务规则（业务规则在 validate-run.mjs 里）。

import fs from 'node:fs';
import path from 'node:path';

const SCALAR = new Set(['object', 'array', 'string', 'number', 'integer', 'boolean', 'null']);

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function matchesType(value, expected) {
  const actual = typeOf(value);
  if (expected === 'integer') return actual === 'number' && Number.isInteger(value);
  return actual === expected;
}

function childPath(base, key) {
  return /^[A-Za-z_$][\w$]*$/.test(key) ? `${base}.${key}` : `${base}[${JSON.stringify(key)}]`;
}

/**
 * 校验一个 JSON 值是否符合 schema 子集。
 * @param {unknown} value 被校验的值
 * @param {object} schema  JSON Schema（子集）
 * @param {string} base    报错路径前缀
 * @returns {string[]} 错误列表（空数组=通过）
 */
export function validateJson(value, schema, base = '$') {
  const errors = [];
  if (schema === true || schema === undefined) return errors;
  if (schema === false) {
    errors.push(`${base} 不允许出现`);
    return errors;
  }
  if (typeof schema !== 'object' || schema === null) {
    errors.push(`${base} 的 schema 不是对象`);
    return errors;
  }

  if (Object.hasOwn(schema, 'const') && JSON.stringify(value) !== JSON.stringify(schema.const)) {
    errors.push(`${base} 必须等于 ${JSON.stringify(schema.const)}，实际 ${JSON.stringify(value)}`);
  }
  if (Array.isArray(schema.enum) && !schema.enum.some((v) => JSON.stringify(v) === JSON.stringify(value))) {
    errors.push(`${base} 必须是 ${schema.enum.map((v) => JSON.stringify(v)).join(' | ')} 之一，实际 ${JSON.stringify(value)}`);
  }

  if (Array.isArray(schema.oneOf)) {
    const hits = schema.oneOf.filter((sub) => validateJson(value, sub, base).length === 0);
    if (hits.length !== 1) errors.push(`${base} 必须恰好匹配 oneOf 的 1 个子 schema（实际匹配 ${hits.length} 个）`);
    return errors;
  }

  if (typeof schema.type === 'string') {
    if (!SCALAR.has(schema.type)) {
      errors.push(`${base} 的 schema.type="${schema.type}" 不在支持子集内`);
      return errors;
    }
    if (!matchesType(value, schema.type)) {
      errors.push(`${base} 应为 ${schema.type}，实际 ${typeOf(value)}`);
      return errors; // 类型不符时不再深挖子结构，避免噪音
    }
  }

  if (typeOf(value) === 'object') {
    const required = Array.isArray(schema.required) ? schema.required : [];
    for (const key of required) {
      if (!Object.hasOwn(value, key)) errors.push(`${base}.${key} 缺少必填字段`);
    }
    const props = schema.properties && typeof schema.properties === 'object' ? schema.properties : {};
    for (const [key, sub] of Object.entries(props)) {
      if (Object.hasOwn(value, key)) {
        errors.push(...validateJson(value[key], sub, childPath(base, key)));
      }
    }
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(value)) {
        if (!Object.hasOwn(props, key)) errors.push(`${base}.${key} 是不允许的额外字段（additionalProperties=false）`);
      }
    }
    return errors;
  }

  if (typeOf(value) === 'array' && schema.items) {
    value.forEach((item, index) => {
      errors.push(...validateJson(item, schema.items, `${base}[${index}]`));
    });
  }

  return errors;
}

/** 读取 schemas/<name>.schema.json；不存在则返回 null。 */
export function loadSchema(schemaDir, name) {
  const file = path.join(schemaDir, name.endsWith('.schema.json') ? name : `${name}.schema.json`);
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/** 读 JSON 文件，返回 {ok, value, error}。 */
export function readJson(file) {
  try {
    const raw = fs.readFileSync(file, 'utf8');
    return { ok: true, value: JSON.parse(raw), error: '' };
  } catch (error) {
    return { ok: false, value: undefined, error: error.message };
  }
}

/** 目录是否存在且为目录。 */
export function isDir(target) {
  try {
    return fs.statSync(target).isDirectory();
  } catch {
    return false;
  }
}

export { typeOf };
