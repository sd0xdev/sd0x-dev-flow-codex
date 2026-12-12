#!/usr/bin/env node
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { isBuiltin } = require('node:module');
const { compileFunction } = require('node:vm');
const { DEFAULT_CONFIG } = require('./generate-skill-manifest');
const {
  ALIAS_CANDIDATES,
  legacyTargetPackage,
  targetPackage
} = require('./initialize-skill-disposition');
const {
  routingTestSource,
  validateRoutingContract
} = require('./skill-routing-test');
const {
  semanticTestSource,
  researchBehaviorTestSource,
  PAYLOAD_VALIDATORS,
  trustedSemanticContract,
  TRUSTED_VALIDATORS,
  validateSemanticContract
} = require('./research-contract-test');
const {
  auditEvidenceLedger,
  auditRequestClosures,
  evidenceRefOid,
  hashPayloadTree,
  latestCompletionEvidenceSnapshot,
  withEvidenceBatch
} = require('../plugin/sd0x-dev-flow-codex/scripts/runtime/state');
const {
  snapshot: snapshotWorktree
} = require('../plugin/sd0x-dev-flow-codex/scripts/runtime/worktree');
const {
  markdownField,
  parseRequestContent
} = require('../plugin/sd0x-dev-flow-codex/skills/create-request/scripts/request-tool');
const {
  canonicalRequestStatus,
  renderedMarkdownLines
} = require('../plugin/sd0x-dev-flow-codex/scripts/runtime/request-metadata');
const {
  RUNTIME_ENTRYPOINTS
} = require('../plugin/sd0x-dev-flow-codex/scripts/runtime/runner');

const ROOT = path.resolve(__dirname, '..');
const CANDIDATE_COMPLETE_EVIDENCE = Symbol('candidate-complete-evidence');
const BYTEWISE = (left, right) => Buffer.from(left).compare(Buffer.from(right));
const DISPOSITIONS = new Set(['keep', 'port', 'adapt', 'merge', 'optional', 'retire']);
const PACKAGES = new Set([
  'core',
  'planning-pack',
  'research-pack',
  'development-pack',
  'quality-pack',
  'delivery-pack',
  'docs-ops-pack',
  'domain-pack',
  'retired'
]);
const DELIVERY_STATES = new Set(['planned', 'candidate', 'pack-ready', 'promoted', 'retired']);
const CAPABILITIES = new Set(['core', 'git', 'web', 'connector', 'local-cli', 'claude-mcp']);
const OPERATIONS = new Set([
  'read',
  'local-write',
  'commit',
  'push',
  'pr-write',
  'history-rewrite',
  'connector-write'
]);
const SENSITIVE_OPERATIONS = new Set([
  'commit', 'push', 'pr-write', 'history-rewrite', 'connector-write'
]);
const { CURRENT_POLICY, POLICIES, validateAuthorizationInstructions } = require('./skill-authorization-policy');
const CLEAN_GIT_OS_DECLARATION = "const os = require('node:os');";
const CLEAN_GIT_PROCESS_DECLARATION = "const nodeProcess = require('node:process');";
const CLEAN_GIT_ENV_DECLARATION = "const CLEAN_GIT_ENV = Object.freeze({ GIT_CONFIG_GLOBAL: nodeProcess.platform === 'win32' ? 'NUL' : os.devNull, GIT_CONFIG_NOSYSTEM: '1', GIT_NO_REPLACE_OBJECTS: '1', PATH: nodeProcess.env.PATH });";
const CLOSED_GIT_ENV_DECLARATION = "const CLOSED_GIT_ENV = Object.freeze({ GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_NOSYSTEM: '1', GIT_NO_REPLACE_OBJECTS: '1', GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' });";
const CLOSED_GIT_NO_LAZY_ENV_DECLARATION = "const CLOSED_GIT_ENV = Object.freeze({ GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_NOSYSTEM: '1', GIT_NO_LAZY_FETCH: '1', GIT_NO_REPLACE_OBJECTS: '1', GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' });";
const GIT_ENVIRONMENT_PATTERN = /\b(?:GIT_CONFIG_(?:COUNT|GLOBAL|KEY_\d+|NOSYSTEM|PARAMETERS|SYSTEM|VALUE_\d+)|GIT_(?:ALTERNATE_OBJECT_DIRECTORIES|CEILING_DIRECTORIES|COMMON_DIR|DIR|DISCOVERY_ACROSS_FILESYSTEM|EXEC_PATH|EXTERNAL_DIFF|INDEX_FILE|NAMESPACE|OBJECT_DIRECTORY|PAGER|REPLACE_REF_BASE|SSH|SSH_COMMAND|WORK_TREE))\b/;
const GIT_ENVIRONMENT_QUOTED_KEY_PATTERN = /['"](?:GIT_CONFIG_(?:COUNT|GLOBAL|KEY_\d+|NOSYSTEM|PARAMETERS|SYSTEM|VALUE_\d+)|GIT_(?:ALTERNATE_OBJECT_DIRECTORIES|CEILING_DIRECTORIES|COMMON_DIR|DIR|DISCOVERY_ACROSS_FILESYSTEM|EXEC_PATH|EXTERNAL_DIFF|INDEX_FILE|NAMESPACE|OBJECT_DIRECTORY|PAGER|REPLACE_REF_BASE|SSH|SSH_COMMAND|WORK_TREE))['"]\s*\]?\s*:/;
const ENVIRONMENT_MUTATION_PATTERN = /\bdelete\s*\(?\s*process\.env\b|\b(?:Object\.assign|Object\.defineProperty|Reflect\.(?:deleteProperty|set))\s*\(\s*process\.env\b|(?:\+\+|--)\s*\(?\s*process\.env(?:\.[A-Za-z_$][\w$]*|\[['"][^'"]+['"]\])|\bprocess\.env(?:\s*|\.[A-Za-z_$][\w$]*|\[['"][^'"]+['"]\])[\s)\]}]*(?:=(?!=)|\+=|-=|\*=|\*\*=|\/=|%=|<<=|>>=|>>>=|&=|\^=|\|=|\?\?=|&&=|\|\|=|\+\+|--)|[\[{][^\]}\n]*process\.env[^\]}\n]*[\]}]\s*=/;
const SHELL_GIT_ENV_MUTATION_PATTERN = /\b[A-Z_][A-Z0-9_]*(?:\[[^\]\n]+\])?\s*(?:\+?=)|\b(?:export|unset)\s+(?:-[^\s]+\s+)*[A-Z_][A-Z0-9_]*\b|\benv\s+(?:-[^\s]+|--[A-Za-z-]+|[^\n;`]*\b[A-Z_][A-Z0-9_]*(?:\[[^\]\n]+\])?\s*(?:\+?=))|\bprintf\s+-v(?:\s+|(?=[A-Z_]))[A-Z_][A-Z0-9_]*\b|\b(?:read|readarray|mapfile)\s+(?:-[^\s]+\s+)*[A-Z_][A-Z0-9_]*\b|\bgetopts\s+\S+\s+[A-Z_][A-Z0-9_]*\b|(?:^|[;&|]\s*)(?:source|\.)\s+\S+/m;
const FRONTMATTER_FIELDS = new Set(['name', 'description']);
const ALIAS_CAPABILITY_PATH = 'migration/alias-capability.json';
const ALIAS_REGISTRY_DUMP_PATH = 'migration/evidence/alias-registry-dump.json';
const ALIAS_CAPABILITY_CANONICAL_OWNER_HISTORY = Object.freeze([
  Object.freeze({
    path: 'docs/features/skill-toolkit-migration/requests/2026-07-10-skill-alias-capability-r4.md',
    sha256: 'f5484fb1478539f307ae0d27b2d7cd936fbfb5f48338df28951c3e682f01930e'
  }),
  Object.freeze({
    path: 'docs/features/skill-toolkit-migration/requests/2026-07-14-alias-capability-codex-0-144-4-refresh.md',
    sha256: 'f4fa86534711a75dacfe02b8a330ab8ffa4ee05eef6f5bbabc024fafe0b56f7d'
  }),
  Object.freeze({
    path: 'docs/features/skill-toolkit-migration/requests/2026-07-23-alias-capability-codex-0-144-6-refresh.md',
    sha256: '30f3b7b9a7721cd405be6925846972521296166018f60f92cac0b873462e086b'
  }),
  Object.freeze({
    path: 'docs/features/skill-toolkit-migration/requests/2026-07-23-alias-capability-codex-0-145-0-refresh.md',
    sha256: 'fa2d56fb7bfe463c9d46e48e40257f03a9f99bccbda684344d6d961e8ed25c98'
  }),
  Object.freeze({
    path: 'docs/features/skill-toolkit-migration/requests/2026-09-05-alias-capability-codex-0-153-4-refresh.md',
    sha256: 'b3ab64ee2d9d3a8d8cc4e9b5305d08b628a07c1c41974c4bbecb2efcf4afb47e'
  }),
  Object.freeze({
    path: 'docs/features/skill-toolkit-migration/requests/2026-09-14-alias-capability-codex-0-154-0-refresh.md',
    sha256: 'a5289c15a4af89b215532004ec1d8ac29a602aca4490a46f5d230fdd618e61eb'
  }),
  Object.freeze({
    path: 'docs/features/skill-toolkit-migration/requests/2026-09-30-alias-capability-codex-0-159-2-refresh.md',
    sha256: '6e747a05009cac3f12d19e6865109666219985827610d307ab52e03b32949abb'
  }),
  Object.freeze({
    path: 'docs/features/skill-toolkit-migration/requests/2026-09-30-alias-capability-local-runner-refresh.md',
    sha256: 'c13df4e221cdc9693a6360e6611aeaa9492d2fb78720d45c2d394e8d77f8daa9'
  }),
  Object.freeze({
    path: 'docs/features/skill-toolkit-migration/requests/2026-10-03-alias-capability-codex-0-160-0-refresh.md',
    sha256: '321fe61e5d4d545764cd351f13e3e3df0f28a179e5a00fb18be4bac14952475f'
  }),
  Object.freeze({
    path: 'docs/features/skill-toolkit-migration/requests/2026-10-08-alias-capability-codex-0-161-0-refresh.md',
    sha256: '062c0ebaab2358d016c651243fbd5b4a850da9b2d7d2c506ec23fe0c438a3f82'
  })
]);
const WAVE1_READINESS_PATH = 'migration/evidence/wave1-delivery-readiness.json';
const SUPPLEMENTAL_BEHAVIOR_REGISTRY_PATH = 'scripts/supplemental-behavior-tests.json';
const SUPPLEMENTAL_BUILTINS = new Set([
  'node:assert/strict', 'node:child_process', 'node:events', 'node:fs', 'node:os',
  'node:path', 'node:test'
]);
const PINNED_SUPPLEMENTAL_MODULES = new Map([
  [
    'test/debug-probe-policy.test.js',
    'b3fd91f38a61a18e0a52f44636cacf214e7e6b2615e55340a6ad37769b84199b'
  ],
  [
    'scripts/debug-probe/probe-spawn.js',
    '1f22d9572bd399d92c9595afea9e4307a2ab3f4bf3ba40ad13100322e80549d2'
  ],
  [
    'scripts/supplemental-active-skill.js',
    '5f946c75108dfca2c94e04b4126231022e642251cdb1e5e3550a0afafc122a0c'
  ]
]);
const ACTIVE_CANDIDATE_MOVE_WINDOW = Symbol('active-candidate-move-window');
// Preserve only the historical create-request owner format. A successor must
// satisfy the ordinary candidate/closure rules, even for the same unit.
const ACTIVE_CANDIDATE_FINAL_EVIDENCE_EXEMPTIONS = new Map([
  '2026-07-14-wave1-create-request-promotion.md',
  '2026-07-23-create-request-recovery-repromotion.md',
  '2026-07-27-create-request-windows-git-repromotion.md'
].map((name) => [
  `docs/features/skill-toolkit-migration/requests/${name}`,
  { unit: 'create-request/default', acceptance: 'Complete' }
]));
const BOUNDARY_MARKER = '<!-- sd0x-skill-migration-boundary:v2 live=plugin/sd0x-dev-flow-codex/skills legacy-packs=migration/packs staging=migration/staging candidates=migration/candidates -->';
// Retained only to audit immutable historical migration payloads.
const TRUSTED_RUNTIME_TOOL = 'mcp__sd0x_skill_runtime__run_skill_script';
const TRUSTED_RUNTIME_RUNNER = '<plugin-root>/scripts/runtime/runner.js';
const READ_ONLY_RUNTIME_ENTRYPOINTS = new Set([
  'doctor/doctor.js',
  'remind/status.js'
]);
const GRANDFATHERED_LIVE_TARGETS = Object.freeze(['reset']);
const APPROVED_ROUTING_CATALOG_SHA256 = Object.freeze({
  formal: '21886416a7719d32475840270ebd8926467bdf2ef2f7a51493dd1c12923562f4',
  legacy: 'ac750a3b2e80e5d6aec7be7c0476b219f7fc27c195ab39f491c8e9278994649e'
});
const LEGACY_CORE_TARGETS = Object.freeze([
  'bug-fix', 'create-request', 'doctor', 'feature-dev', 'remind',
  'req-analyze', 'review', 'setup', 'tech-spec', 'test-review', 'verify'
]);
const MAX_JAVASCRIPT_ARRAY_PROBES = 16;
const MAX_JAVASCRIPT_ARRAY_PROBES_PER_AUDIT = 32;
const MAX_JAVASCRIPT_FILES_PER_CANDIDATE = 64;
const MAX_JAVASCRIPT_BYTES_PER_CANDIDATE = 1024 * 1024;
const MAX_JAVASCRIPT_PROBE_SOURCES = 256;
const FORBIDDEN_ASSUMPTIONS = Object.freeze([
  ['Codex bridge MCP', /mcp__codex__/],
  ['Claude AskUserQuestion tool', /\bAskUserQuestion\b/],
  ['Claude Agent tool', /\b(?:use|invoke|call|dispatch)\s+(?:the\s+)?Agent(?:\s+tool)?\b/i],
  ['Claude Skill tool', /\b(?:use|invoke|call)\s+(?:the\s+)?Skill(?:\s+tool)?\b/i],
  ['Claude hook event', /\b(?:PreToolUse|PostToolUse|PostToolUseFailure|PermissionRequest|SessionStart|UserPromptSubmit|SubagentStart|SubagentStop|PreCompact|SessionEnd|TeammateIdle|TaskCompleted|ConfigChange|WorktreeCreate|WorktreeRemove|Notification)\b|(?:\b(?:hook|event)\s+Stop\b|\bStop\s+(?:hook|event)\b|[`'"]Stop[`'"])/],
  ['Claude hook payload', /\b(?:hook_event_name|tool_input|stop_hook_active)\b/],
  ['Claude project path', /(?:^|[\s`'"(])\.claude(?:\/|\\)|\bCLAUDE\.md\b|\.claude-plugin\//],
  ['Claude review state', /\.claude_review_state\.json/],
  ['Claude slash argument', /\$ARGUMENTS\b/]
]);

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function sha256(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

function canonicalJson(value) {
  const canonical = (item) => {
    if (Array.isArray(item)) return item.map(canonical);
    if (item && typeof item === 'object') {
      return Object.fromEntries(Object.keys(item).sort().map((key) => [
        key, canonical(item[key])
      ]));
    }
    return item;
  };
  return `${JSON.stringify(canonical(value))}\n`;
}

function sortedUnique(values) {
  return [...new Set(values)].sort(BYTEWISE);
}

function assertSortedUnique(values, label) {
  assert(Array.isArray(values), `${label} must be an array`);
  assert(JSON.stringify(values) === JSON.stringify(sortedUnique(values)),
    `${label} must be bytewise sorted and unique`);
}

function assertExactKeys(value, expected, label) {
  assert(value && typeof value === 'object' && !Array.isArray(value),
    `${label} must be an object`);
  const actual = Object.keys(value).sort(BYTEWISE);
  const wanted = [...expected].sort(BYTEWISE);
  assert(JSON.stringify(actual) === JSON.stringify(wanted),
    `${label} fields must exactly equal: ${wanted.join(', ')}`);
}

function normalizeRelative(value, label = 'path') {
  assert(typeof value === 'string' && value.length > 0, `${label} must be non-empty`);
  assert(!value.includes('\\') && !path.posix.isAbsolute(value),
    `${label} must be a relative POSIX path: ${value}`);
  const normalized = path.posix.normalize(value);
  assert(normalized === value && normalized !== '..' && !normalized.startsWith('../'),
    `${label} must be normalized and contained: ${value}`);
  return normalized;
}

function lstatIfPresent(filePath) {
  try {
    return fs.lstatSync(filePath);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function realDirectory(filePath, label) {
  const stat = lstatIfPresent(filePath);
  assert(stat && stat.isDirectory() && !stat.isSymbolicLink(),
    `${label} must be a real directory: ${filePath}`);
  return fs.realpathSync(filePath);
}

function containedPath(root, relative, options = {}) {
  const label = options.label || 'path';
  const rootReal = realDirectory(root, `${label} root`);
  let current = root;
  for (const component of normalizeRelative(relative, label).split('/')) {
    current = path.join(current, component);
    const stat = lstatIfPresent(current);
    assert(stat, `${label} is missing: ${relative}`);
    assert(!stat.isSymbolicLink(), `${label} must not contain symlinks: ${relative}`);
  }
  const resolved = fs.realpathSync(current);
  assert(resolved === rootReal || resolved.startsWith(`${rootReal}${path.sep}`),
    `${label} escapes its root: ${relative}`);
  if (options.type === 'file') {
    assert(fs.lstatSync(current).isFile(), `${label} must be a regular file: ${relative}`);
  }
  if (options.type === 'directory') {
    assert(fs.lstatSync(current).isDirectory(), `${label} must be a directory: ${relative}`);
  }
  return current;
}

function captureContainedRegularFile(root, relative, label = 'captured file') {
  const absolute = containedPath(root, relative, { label, type: 'file' });
  const noFollow = fs.constants.O_NOFOLLOW || 0;
  const descriptor = fs.openSync(absolute, fs.constants.O_RDONLY | noFollow);
  try {
    const before = fs.fstatSync(descriptor, { bigint: true });
    assert(before.isFile(), `${label} must be a regular file: ${relative}`);
    const bytes = fs.readFileSync(descriptor);
    const after = fs.fstatSync(descriptor, { bigint: true });
    for (const field of ['dev', 'ino', 'size', 'mtimeNs', 'ctimeNs']) {
      assert(before[field] === after[field],
        `${label} changed while its bytes were captured: ${relative}`);
    }
    const current = containedPath(root, relative, { label, type: 'file' });
    const pathStat = fs.lstatSync(current, { bigint: true });
    assert(pathStat.dev === after.dev && pathStat.ino === after.ino,
      `${label} path identity changed while its bytes were captured: ${relative}`);
    return { bytes, identity: after };
  } finally {
    fs.closeSync(descriptor);
  }
}

function readJson(root, relative, label) {
  const filePath = containedPath(root, relative, { label, type: 'file' });
  try {
    const bytes = fs.readFileSync(filePath);
    return { value: JSON.parse(bytes.toString('utf8')), filePath, bytes };
  } catch (error) {
    throw new Error(`${label} is not valid JSON: ${error.message}`);
  }
}

function regularTreeFiles(directory, prefix = '') {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    const absolute = path.join(directory, entry.name);
    assert(!entry.isSymbolicLink(), `tree contains symlink: ${relative}`);
    if (entry.isDirectory()) files.push(...regularTreeFiles(absolute, relative));
    else {
      assert(entry.isFile(), `tree contains non-regular entry: ${relative}`);
      files.push(relative);
    }
  }
  return files.sort(BYTEWISE);
}

function totalsFor(files) {
  const skills = new Set();
  let references = 0;
  let scripts = 0;
  for (const file of files) {
    const match = /^skills\/([^/]+)\/(.+)$/.exec(file.path);
    assert(match, `source file is outside a skill directory: ${file.path}`);
    skills.add(match[1]);
    if (match[2].startsWith('references/')) references += 1;
    if (match[2].startsWith('scripts/')) scripts += 1;
  }
  return { skills: skills.size, skill_files: files.length, references, scripts };
}

function assertTotals(actual, expected, label) {
  for (const key of ['skills', 'skill_files', 'references', 'scripts']) {
    assert(actual[key] === expected[key],
      `${label} ${key} mismatch: expected ${expected[key]}, got ${actual[key]}`);
  }
}

function validateDelivery(row) {
  assert(DELIVERY_STATES.has(row.delivery_state),
    `${row.source_name}: invalid delivery_state ${row.delivery_state}`);
  if (row.delivery_state === 'promoted') {
    assert(row.target_package === 'core', `${row.source_name}: promoted requires core package`);
  }
  if (row.delivery_state === 'pack-ready') {
    assert(/-pack$/.test(row.target_package), `${row.source_name}: pack-ready requires pack package`);
  }
  if (row.delivery_state === 'retired') {
    assert(row.disposition === 'retire' && row.target_package === 'retired',
      `${row.source_name}: retired state requires retire disposition/package`);
    assert(typeof row.promotion_request === 'string' && row.promotion_request.length > 0,
      `${row.source_name}: retired row needs promotion_request`);
    assert(row.license_status === 'approved',
      `${row.source_name}: retired row needs approved license`);
  }
  if (['pack-ready', 'promoted'].includes(row.delivery_state)) {
    assert(row.capabilities.length > 0, `${row.source_name}: delivered row needs capabilities`);
    assert(row.operations.includes('read'), `${row.source_name}: delivered row needs read operation`);
    assert(row.license_status === 'approved', `${row.source_name}: delivered row needs approved license`);
    assert(typeof row.promotion_request === 'string' && row.promotion_request.length > 0,
      `${row.source_name}: delivered row needs promotion_request`);
  }
}

function validateDisposition(disposition, inventoryNames) {
  assert(disposition?.schema_version === 1, 'disposition schema_version must be 1');
  assertSortedUnique(disposition.compatibility_alias_candidates,
    'compatibility_alias_candidates');
  assert(JSON.stringify(disposition.compatibility_alias_candidates) === JSON.stringify(ALIAS_CANDIDATES),
    'compatibility_alias_candidates differ from the approved catalog');
  assert(Array.isArray(disposition.skills) && disposition.skills.length === 100,
    'disposition must contain exactly 100 rows');
  const names = disposition.skills.map((row) => row.source_name);
  assertSortedUnique(names, 'disposition source names');
  assert(JSON.stringify(names) === JSON.stringify(inventoryNames),
    'inventory and disposition source-name sets differ');
  const aliases = new Set(ALIAS_CANDIDATES);
  const catalogModes = new Map();
  const formalPluginCatalog = disposition.skills.every((row) =>
    row.target_package === 'core' && row.disposition !== 'retire');
  for (const row of disposition.skills) {
    assert(DISPOSITIONS.has(row.disposition), `${row.source_name}: invalid disposition`);
    assert(PACKAGES.has(row.target_package), `${row.source_name}: invalid target_package`);
    const expectedPackage = formalPluginCatalog
      ? targetPackage(row)
      : legacyTargetPackage(row);
    assert(row.target_package === expectedPackage, `${row.source_name}: target_package drift`);
    assert(Number.isInteger(row.wave) && row.wave >= 1 && row.wave <= 7,
      `${row.source_name}: wave must be 1..7`);
    const retired = row.disposition === 'retire';
    if (retired) {
      assert(row.target_skill === null && row.target_mode === null,
        `${row.source_name}: retired row cannot have a target`);
      assert(row.routing_owner === null, `${row.source_name}: retired row cannot route`);
      assert(row.promotion_unit_id === `retire/${row.source_name}`,
        `${row.source_name}: invalid retire promotion unit`);
    } else {
      assert(typeof row.target_skill === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(row.target_skill),
        `${row.source_name}: invalid target_skill`);
      assert(row.target_mode === null || /^[a-z0-9][a-z0-9-]*$/.test(row.target_mode),
        `${row.source_name}: invalid target_mode`);
      assert(row.routing_owner === row.target_skill,
        `${row.source_name}: routing owner must equal canonical target`);
      assert(row.promotion_unit_id === `${row.target_skill}/${row.target_mode || 'default'}`,
        `${row.source_name}: promotion unit does not match target/mode`);
      if (row.target_mode) {
        if (!catalogModes.has(row.target_skill)) catalogModes.set(row.target_skill, new Set());
        catalogModes.get(row.target_skill).add(row.target_mode);
      }
    }
    assert(row.alias_candidate === aliases.has(row.source_name),
      `${row.source_name}: alias_candidate drift`);
    assert(
      row.alias_candidate
        ? ['mapping-only', 'manual-only'].includes(row.alias_policy)
        : row.alias_policy === 'none',
      `${row.source_name}: invalid alias_policy`
    );
    assertSortedUnique(row.capabilities, `${row.source_name}.capabilities`);
    assert(row.capabilities.every((value) => CAPABILITIES.has(value)),
      `${row.source_name}: invalid capability`);
    assertSortedUnique(row.operations, `${row.source_name}.operations`);
    assert(row.operations.every((value) => OPERATIONS.has(value)),
      `${row.source_name}: invalid operation`);
    assert(['approved', 'blocked', 'unknown'].includes(row.license_status),
      `${row.source_name}: invalid license_status`);
    assert(typeof row.rationale === 'string' && row.rationale.trim(),
      `${row.source_name}: rationale is required`);
    assert(row.promotion_request === null || typeof row.promotion_request === 'string',
      `${row.source_name}: invalid promotion_request`);
    validateDelivery(row);
  }

  const routingCatalog = disposition.skills.map((row) => Object.fromEntries([
    'source_name', 'disposition', 'target_package', 'target_skill', 'target_mode',
    'wave', 'routing_owner', 'promotion_unit_id'
  ].map((field) => [field, row[field]])));
  const routingCatalogSha256 = sha256(canonicalJson(routingCatalog));
  assert(routingCatalogSha256 === APPROVED_ROUTING_CATALOG_SHA256[
    formalPluginCatalog ? 'formal' : 'legacy'
  ],
    'disposition routing/package fields differ from the approved R1 catalog');
  const coreTargets = sortedUnique(disposition.skills
    .filter((row) => row.target_package === 'core')
    .map((row) => row.target_skill));
  if (formalPluginCatalog) {
    assert(coreTargets.length === 85 && !coreTargets.includes(null),
      'formal plugin targets differ from the approved 85-target catalog');
  } else {
    assert(JSON.stringify(coreTargets) === JSON.stringify(LEGACY_CORE_TARGETS),
      'legacy core targets differ from the approved eleven-target catalog');
  }

  const expectedTargets = {};
  for (const target of [...catalogModes.keys()].sort(BYTEWISE)) {
    expectedTargets[target] = { modes: [...catalogModes.get(target)].sort(BYTEWISE) };
  }
  assert(JSON.stringify(disposition.canonical_targets) === JSON.stringify(expectedTargets),
    'canonical_targets does not exactly describe all planned target modes');
  return new Map(disposition.skills.map((row) => [row.source_name, row]));
}

function currentCodexVersion(root, required = true) {
  try {
    return execFileSync('codex', ['--version'], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, CODEX_HOME: path.join(root, '.codex-dev-home') },
      stdio: ['ignore', 'pipe', 'pipe']
    }).trim();
  } catch (error) {
    if (!required && error.code === 'ENOENT') return null;
    throw new Error(`alias capability validation requires the repository-only Codex CLI: ${String(error.stderr || error.message).trim()}`);
  }
}

function repositoryIdentity(root) {
  const revisions = runGit(root, [
    'rev-parse', '--revs-only', 'HEAD^{commit}', 'HEAD^{tree}'
  ]).trim().split('\n');
  assert(revisions.length === 2 && revisions.every((value) => /^[0-9a-f]{40,64}$/.test(value)),
    'repository identity revisions are invalid');
  return {
    fingerprint: snapshotWorktree(root).fingerprint,
    head_sha: revisions[0],
    tree_sha: revisions[1]
  };
}

function validateWave1Readiness(root, disposition, options = {}) {
  const readinessRead = readJson(root, WAVE1_READINESS_PATH,
    'Wave 1 delivery readiness');
  const readiness = readinessRead.value;
  if (options.snapshotBindings instanceof Map) {
    options.snapshotBindings.set(WAVE1_READINESS_PATH, readinessRead.bytes);
  }
  assertExactKeys(readiness, [
    'schema_version', 'wave', 'implementation_subject', 'review', 'verify',
    'reload', 'units'
  ], 'Wave 1 delivery readiness');
  assert(readiness.schema_version === 1 && readiness.wave === 1,
    'Wave 1 delivery readiness schema or wave is invalid');

  const subject = readiness.implementation_subject;
  assertExactKeys(subject, ['kind', 'base_sha', 'head_sha', 'tree_sha'],
    'Wave 1 readiness implementation subject');
  assert(subject.kind === 'commit' &&
      [subject.base_sha, subject.head_sha, subject.tree_sha]
        .every((value) => /^[0-9a-f]{40}$/.test(value)),
  'Wave 1 readiness implementation subject is invalid');
  assert(runGit(root, ['rev-parse', '--verify', `${subject.head_sha}^{commit}`]).trim() ===
    subject.head_sha, 'Wave 1 readiness subject commit is unavailable');
  assert(runGit(root, ['rev-parse', '--verify', `${subject.head_sha}^{tree}`]).trim() ===
    subject.tree_sha, 'Wave 1 readiness subject tree is stale');
  try {
    runGit(root, ['merge-base', '--is-ancestor', subject.base_sha, subject.head_sha]);
    runGit(root, ['merge-base', '--is-ancestor', subject.head_sha, 'HEAD']);
  } catch {
    throw new Error('Wave 1 readiness subject ancestry is invalid');
  }

  const review = readiness.review;
  assertExactKeys(review, [
    'provider', 'agents', 'findings', 'subject_sha256', 'attested_at'
  ], 'Wave 1 readiness review');
  assert(review.provider === 'codex' && review.findings === 0 &&
      JSON.stringify(review.agents) === JSON.stringify([
        'sd0x_codex_primary_reviewer', 'sd0x_test_reviewer'
      ]) && review.subject_sha256 === sha256(Buffer.from(canonicalJson(subject))) &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(review.attested_at),
  'Wave 1 readiness review evidence is invalid');

  const verify = readiness.verify;
  assertExactKeys(verify, [
    'runner', 'command', 'exit_code', 'tests', 'duration_ms', 'recorded_at'
  ], 'Wave 1 readiness verification');
  assert(verify.runner === 'sd0x-deterministic-v1' &&
      verify.command === 'npm run check' && verify.exit_code === 0 &&
      Number.isInteger(verify.tests) && verify.tests >= 390 &&
      Number.isInteger(verify.duration_ms) && verify.duration_ms > 0 &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(verify.recorded_at),
  'Wave 1 readiness verification evidence is invalid');

  const reload = readiness.reload;
  assertExactKeys(reload, [
    'commands', 'exit_codes', 'local_home', 'final_state', 'copied_files',
    'linked_files', 'user_home_touched', 'recorded_at'
  ], 'Wave 1 readiness reload');
  assert(JSON.stringify(reload.commands) === JSON.stringify([
    'npm run dev:local:unlink',
    'npm run dev:local:link',
    'npm run dev:local:status'
  ]) && JSON.stringify(reload.exit_codes) === JSON.stringify([0, 0, 0]) &&
      reload.local_home === true && reload.final_state === 'linked' &&
      Number.isInteger(reload.copied_files) && reload.copied_files > 0 &&
      Number.isInteger(reload.linked_files) && reload.linked_files > 0 &&
      reload.user_home_touched === false &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(reload.recorded_at),
  'Wave 1 readiness reload evidence is invalid');

  assert(readiness.units && typeof readiness.units === 'object' &&
      !Array.isArray(readiness.units) && Object.keys(readiness.units).length > 0,
  'Wave 1 readiness units are required');
  const reviewedDisposition = jsonAtCommit(
    root, subject.head_sha, 'migration/source-disposition.json',
    'Wave 1 readiness source disposition'
  );
  const expectedUnits = sortedUnique(reviewedDisposition.skills.filter((row) => {
    if (row.wave !== 1) return false;
    const request = gitBlobAtPath(root, subject.head_sha, row.promotion_request)
      .toString('utf8');
    return /^> \*\*Status\*\*: Candidate Complete$/m.test(request);
  }).map((row) => row.promotion_unit_id));
  const actualUnits = Object.keys(readiness.units).sort(BYTEWISE);
  assert(JSON.stringify(actualUnits) === JSON.stringify(expectedUnits),
    'Wave 1 readiness unit set differs from reviewed Candidate Complete requests');
  for (const [promotionUnitId, unit] of Object.entries(readiness.units)) {
    assertExactKeys(unit, [
      'target_skill', 'target_package', 'request_path', 'payload_path',
      'payload_tree_sha256', 'preflight_audit_fingerprint',
      'final_audit_fingerprint', 'behavior_test_path', 'behavior_test_sha256'
    ], `${promotionUnitId} Wave 1 readiness unit`);
    assert(/^[a-z0-9][a-z0-9-]*\/(?:default|deep)$/.test(promotionUnitId),
      `${promotionUnitId}: readiness promotion unit is invalid`);
    const rows = reviewedDisposition.skills.filter((row) =>
      row.promotion_unit_id === promotionUnitId
    );
    const deliveryStates = unit.target_package === 'core'
      ? new Set(['candidate', 'promoted'])
      : new Set(['candidate', 'pack-ready']);
    assert(rows.length > 0 && rows.every((row) =>
      row.wave === 1 && deliveryStates.has(row.delivery_state) &&
      row.target_skill === unit.target_skill &&
      row.target_package === unit.target_package &&
      row.promotion_request === unit.request_path),
    `${promotionUnitId}: readiness unit differs from Wave 1 disposition`);
    const currentRows = disposition.skills.filter((row) =>
      row.promotion_unit_id === promotionUnitId
    );
    assert(currentRows.length > 0 && currentRows.every((row) =>
      row.wave === 1 && row.target_skill === unit.target_skill && (
        (deliveryStates.has(row.delivery_state) &&
          row.target_package === unit.target_package) ||
        (unit.target_package.endsWith('-pack') &&
          ['candidate', 'promoted'].includes(row.delivery_state) &&
          row.target_package === 'core')
      )),
    `${promotionUnitId}: current readiness unit is outside candidate/delivered evidence`);
    const expectedPayloadPath = unit.target_package === 'core'
      ? `plugin/sd0x-dev-flow-codex/skills/${unit.target_skill}`
      : `migration/packs/${unit.target_package}/${unit.target_skill}`;
    assert(unit.payload_path === expectedPayloadPath,
    `${promotionUnitId}: readiness payload path is invalid`);
    assert(hashPayloadTreeAtCommit(root, subject.head_sha, unit.payload_path) ===
      unit.payload_tree_sha256,
    `${promotionUnitId}: readiness payload differs from reviewed subject`);
    const expectedAudit = candidateAuditIdentitiesAtCommit(
      root, subject.head_sha, unit, promotionUnitId
    );
    assert(unit.preflight_audit_fingerprint === expectedAudit.preflight &&
      unit.final_audit_fingerprint === expectedAudit.final &&
      expectedAudit.preflight !== expectedAudit.final,
    `${promotionUnitId}: readiness audit fingerprints differ from reviewed subject`);
    const [, targetMode] = promotionUnitId.split('/');
    assert(unit.behavior_test_path ===
      `test/${unit.target_skill}-${targetMode}-routing.test.js`,
    `${promotionUnitId}: readiness behavior test path is invalid`);
    assert(sha256(gitBlobAtPath(root, subject.head_sha, unit.behavior_test_path)) ===
      unit.behavior_test_sha256,
    `${promotionUnitId}: readiness behavior test differs from reviewed subject`);
  }
  return { units: Object.keys(readiness.units).length };
}

function assertSourceTransaction(root, transaction, options = {}) {
  assert(transaction && typeof transaction === 'object',
    'source transaction binding is missing');
  if (typeof options.beforeRevalidation === 'function') options.beforeRevalidation();
  assert(JSON.stringify(requestFiles(root)) === JSON.stringify(transaction.request_manifest),
    'request file set changed during the source transaction');
  for (const [relative, bytes] of transaction.snapshots) {
    const absolute = containedPath(root, relative, {
      label: 'source snapshot binding', type: 'file'
    });
    assert(fs.readFileSync(absolute).equals(bytes),
      `${relative}: source snapshot changed while auditing`);
  }
  const stagingRoot = containedPath(root, 'migration/staging', {
    label: 'migration staging root', type: 'directory'
  });
  assert(JSON.stringify(regularTreeFiles(stagingRoot)) ===
    JSON.stringify(transaction.staging_manifest),
  'migration staging manifest changed while auditing');
  assert(evidenceRefOid(root) === transaction.evidence_oid,
    'evidence ref changed while auditing source');
  const currentIdentity = repositoryIdentity(root);
  assert(canonicalJson(currentIdentity) ===
    canonicalJson(transaction.repository_identity),
  'source repository identity changed while auditing');
  return currentIdentity;
}

function validateAliasCapability(root, disposition, options = {}) {
  const decisionRead = readJson(root, ALIAS_CAPABILITY_PATH, 'alias capability decision');
  const decision = decisionRead.value;
  if (typeof options.afterDecisionRead === 'function') {
    options.afterDecisionRead({
      decisionPath: decisionRead.filePath,
      decisionBytes: decisionRead.bytes
    });
  }
  assertExactKeys(decision, [
    'schema_version', 'decision', 'codex_version', 'registry_mechanism', 'alias',
    'manual_invocation', 'auto_route_excluded', 'registry_dump_path',
    'registry_dump_hash', 'fixture_manifest_path', 'fixture_manifest_hash',
    'plugin_fingerprint', 'owner_request_path', 'owner_history',
    'reproduce_argv', 'tested_at', 'rationale'
  ], 'alias capability decision');
  assert(decision.schema_version === 2, 'alias capability schema_version must be 2');
  assert(['mapping-only', 'manual-only'].includes(decision.decision),
    'alias capability decision must be mapping-only or manual-only');
  assert(/^codex-cli \d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$/.test(decision.codex_version),
    'alias capability codex_version must be exact');
  assert(decision.alias === 'r4-alias-probe', 'alias capability probe identity drift');
  assert(decision.manual_invocation === true,
    'alias capability must record successful explicit invocation support');
  assert(decision.registry_dump_path === ALIAS_REGISTRY_DUMP_PATH,
    'alias capability registry dump path drift');
  assert(/^[0-9a-f]{64}$/.test(decision.registry_dump_hash),
    'alias capability registry dump hash is invalid');
  assert(/^[0-9a-f]{64}$/.test(decision.fixture_manifest_hash),
    'alias capability fixture manifest hash is invalid');
  assert(/^[0-9a-f]{64}$/.test(decision.plugin_fingerprint),
    'alias capability plugin fingerprint is invalid');
  assert(/^docs\/features\/skill-toolkit-migration\/requests\/\d{4}-\d{2}-\d{2}-alias-capability-[a-z0-9-]+\.md$/.test(
    decision.owner_request_path),
  'alias capability owner request path is invalid');
  assert(Array.isArray(decision.owner_history) && decision.owner_history.length > 0,
    'alias capability owner history is required');
  assert(canonicalJson(decision.owner_history) ===
    canonicalJson(ALIAS_CAPABILITY_CANONICAL_OWNER_HISTORY),
  'alias capability owner history must match the complete canonical R4 owner chain');
  const ownerHistoryPaths = new Set();
  for (const entry of decision.owner_history) {
    assertExactKeys(entry, ['path', 'sha256'], 'alias capability owner history entry');
    assert(/^docs\/features\/skill-toolkit-migration\/requests\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+\.md$/.test(
      entry.path) && entry.path !== decision.owner_request_path &&
      !ownerHistoryPaths.has(entry.path),
    'alias capability owner history path is invalid or duplicated');
    assert(/^[0-9a-f]{64}$/.test(entry.sha256),
      'alias capability owner history hash is invalid');
    ownerHistoryPaths.add(entry.path);
  }
  assert(Array.isArray(decision.reproduce_argv) && decision.reproduce_argv.length >= 3 &&
    decision.reproduce_argv.every((command) => typeof command === 'string' && command.length > 0),
  'alias capability reproduce_argv must contain reproducible commands');
  assert(decision.reproduce_argv.every((command) =>
    command.includes('CODEX_HOME=$PWD/.codex-dev-home') && !command.includes('~/.codex')),
  'alias capability reproduction must stay in repository-only CODEX_HOME');
  assert(Number.isFinite(Date.parse(decision.tested_at)),
    'alias capability tested_at must be an ISO timestamp');
  assert(typeof decision.rationale === 'string' && decision.rationale.trim(),
    'alias capability rationale is required');

  const dumpPath = containedPath(root, decision.registry_dump_path, {
    label: 'alias registry dump', type: 'file'
  });
  const dumpBytes = fs.readFileSync(dumpPath);
  assert(sha256(dumpBytes) === decision.registry_dump_hash,
    'alias registry dump hash mismatch');
  let dump;
  try {
    dump = JSON.parse(dumpBytes.toString('utf8'));
  } catch (error) {
    throw new Error(`alias registry dump is not valid JSON: ${error.message}`);
  }
  assertExactKeys(dump, [
    'schema_version', 'codex_version', 'normalized', 'redactions', 'fixture',
    'registry_schema', 'observations', 'conclusion'
  ], 'alias registry dump');
  assert(dump.schema_version === 1 && dump.codex_version === decision.codex_version,
    'alias registry dump version binding drift');
  assert(dump.normalized === true &&
    dump.redactions?.absolute_paths === 'removed' &&
    dump.redactions?.account_data === 'removed',
  'alias registry dump must declare path/account redaction');
  const serializedDump = JSON.stringify(dump);
  assert(!/(?:\/Users\/|\/home\/|[A-Za-z]:\\\\|@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/.test(serializedDump),
    'alias registry dump contains user/account/absolute-path data');
  assert(dump.fixture?.alias === decision.alias &&
    dump.fixture.manifest_path === decision.fixture_manifest_path,
  'alias registry dump fixture identity drift');

  const manifestPath = containedPath(root, decision.fixture_manifest_path, {
    label: 'alias fixture manifest', type: 'file'
  });
  const manifestBytes = fs.readFileSync(manifestPath);
  assert(sha256(manifestBytes) === decision.fixture_manifest_hash &&
    dump.fixture.manifest_sha256 === decision.fixture_manifest_hash,
  'alias fixture manifest hash mismatch');
  const fixtureManifest = JSON.parse(manifestBytes.toString('utf8'));
  assert(fixtureManifest.name === 'sd0x-alias-capability-fixture' &&
    fixtureManifest.skills === './skills/',
  'alias fixture manifest contract drift');
  const skillPath = containedPath(root, dump.fixture.skill_path, {
    label: 'alias fixture skill', type: 'file'
  });
  const skillBytes = fs.readFileSync(skillPath);
  assert(sha256(skillBytes) === dump.fixture.skill_sha256,
    'alias fixture skill hash mismatch');
  const skillFrontmatter = parseFrontmatter(skillBytes.toString('utf8'));
  assert(skillFrontmatter.name === decision.alias,
    'alias fixture skill name differs from probe alias');

  const pluginManifestPath = containedPath(root,
    'plugin/sd0x-dev-flow-codex/.codex-plugin/plugin.json', {
      label: 'core plugin manifest', type: 'file'
    });
  assert(sha256(fs.readFileSync(pluginManifestPath)) === decision.plugin_fingerprint,
    'alias capability evidence is stale for the core plugin fingerprint');
  const schema = dump.registry_schema;
  assertSortedUnique(schema.skills_list_metadata_fields,
    'alias registry SkillMetadata fields');
  assertSortedUnique(schema.skills_list_interface_fields,
    'alias registry SkillInterface fields');
  assertSortedUnique(schema.skills_config_write_fields,
    'alias registry SkillsConfigWrite fields');
  assertSortedUnique(schema.explicit_invocation_input_fields,
    'alias registry explicit invocation fields');
  assertSortedUnique(schema.automatic_candidate_exclusion_fields,
    'alias registry exclusion fields');
  assert(schema.skills_list_metadata_fields.includes('enabled') &&
    schema.skills_list_metadata_fields.includes('description'),
  'alias registry dump must retain enabled/candidate metadata');
  assert(dump.observations?.manual_invocation?.supported === true &&
    dump.observations.manual_invocation.selector === `$${decision.alias}`,
  'alias registry dump must retain explicit invocation evidence');
  assert(dump.observations?.negative_prompt_regression?.can_upgrade_policy === false,
    'prompt sampling cannot upgrade alias policy');
  assert(dump.observations?.repository_probe?.explicit_selector_present === true &&
    dump.observations.repository_probe.explicit_catalog_has_alias === true &&
    dump.observations.repository_probe.manual_invocation_marker_observed === true &&
    dump.observations.repository_probe.user_or_account_data_retained === false &&
    dump.observations.repository_probe.absolute_paths_retained === false,
  'repository-only alias probe evidence is incomplete');

  const aliasRows = disposition.skills.filter((row) => row.alias_candidate);
  assert(aliasRows.length === ALIAS_CANDIDATES.length,
    'alias capability disposition coverage drift');
  assert(aliasRows.every((row) => row.alias_policy === decision.decision),
    `every compatibility alias must remain ${decision.decision}`);
  assertExactKeys(disposition.alias_policy_decision,
    ['policy', 'codex_version', 'evidence', 'rationale'],
    'disposition alias_policy_decision');
  assert(disposition.alias_policy_decision.policy === decision.decision &&
    disposition.alias_policy_decision.codex_version === decision.codex_version &&
    disposition.alias_policy_decision.evidence === ALIAS_CAPABILITY_PATH &&
    typeof disposition.alias_policy_decision.rationale === 'string' &&
    disposition.alias_policy_decision.rationale.includes('registry'),
  'disposition alias decision/rationale differs from capability evidence');
  const liveRoot = containedPath(root, 'plugin/sd0x-dev-flow-codex/skills', {
    label: 'core skills root', type: 'directory'
  });
  const liveNames = new Set(directoryNames(liveRoot));

  const runtimeVersion = options.codexVersion === undefined
    ? currentCodexVersion(root, decision.decision === 'manual-only')
    : options.codexVersion;
  if (runtimeVersion !== null) {
    assert(runtimeVersion === decision.codex_version,
      `${decision.decision} alias evidence is stale for Codex version: ${runtimeVersion}`);
  }

  const ownerHistorySnapshots = [];
  let priorOwnerPath = null;
  for (const entry of decision.owner_history) {
    const historicalPath = containedPath(root, entry.path, {
      label: 'historical alias capability owner request', type: 'file'
    });
    const historicalBytes = fs.readFileSync(historicalPath);
    assert(sha256(historicalBytes) === entry.sha256,
      `${entry.path}: historical alias capability owner request hash mismatch`);
    const historicalMarkdown = historicalBytes.toString('utf8');
    const historicalRecord = parseRequestContent(
      historicalMarkdown, historicalPath, root
    );
    assert(['candidate complete', 'completed'].includes(
      historicalRecord.status.toLowerCase()
    ) && historicalRecord.parse_errors.length === 0 &&
      historicalRecord.total > 0 &&
      historicalRecord.checked === historicalRecord.total,
    `${entry.path}: historical alias capability owner is not acceptance-ready`);
    if (priorOwnerPath) {
      const dependencies = metadataLinks(markdownField(
        historicalMarkdown, 'Depends On'
      )).map((link) => resolveRequestLink(root, entry.path, link));
      assert(dependencies.includes(priorOwnerPath),
        `${entry.path}: historical alias capability owner chain is broken`);
    }
    ownerHistorySnapshots.push({
      relative: entry.path,
      absolute: historicalPath,
      bytes: historicalBytes
    });
    priorOwnerPath = entry.path;
  }

  const ownerRequestPath = containedPath(root, decision.owner_request_path, {
    label: 'alias capability owner request', type: 'file'
  });
  const ownerRequestBytes = fs.readFileSync(ownerRequestPath);
  const ownerRequest = ownerRequestBytes.toString('utf8');
  if (typeof options.afterOwnerRequestRead === 'function') {
    options.afterOwnerRequestRead({ ownerRequestPath, ownerRequest });
  }
  const ownerRecord = parseRequestContent(ownerRequest, ownerRequestPath, root);
  assert(['candidate complete', 'completed'].includes(ownerRecord.status.toLowerCase()),
    'alias capability owner request must be acceptance-ready');
  assert(ownerRecord.parse_errors.length === 0 && ownerRecord.total > 0 &&
    ownerRecord.checked === ownerRecord.total,
    'alias capability owner request must have complete acceptance criteria');
  const ownerDependencies = metadataLinks(markdownField(ownerRequest, 'Depends On'))
    .map((link) => resolveRequestLink(root, decision.owner_request_path, link));
  assert(ownerDependencies.includes(priorOwnerPath),
    'alias capability owner request does not extend the immutable owner history');
  const ownerEvidenceMatches = Array.from(ownerRequest.matchAll(
    /^<!-- sd0x-alias-capability-owner:v1 ([^\r\n]+) -->$/gm
  ));
  assert(ownerEvidenceMatches.length === 1,
    'alias capability owner request must contain exactly one evidence record');
  let ownerEvidence;
  try {
    ownerEvidence = JSON.parse(ownerEvidenceMatches[0][1]);
  } catch (error) {
    throw new Error(`alias capability owner evidence is not valid JSON: ${error.message}`);
  }
  assertExactKeys(ownerEvidence, [
    'codex_version', 'decision', 'decision_sha256', 'registry_mechanism', 'tested_at'
  ], 'alias capability owner evidence');
  assert(ownerEvidence.codex_version === decision.codex_version &&
    ownerEvidence.tested_at === decision.tested_at &&
    ownerEvidence.decision === decision.decision &&
    ownerEvidence.registry_mechanism === decision.registry_mechanism &&
    ownerEvidence.decision_sha256 === sha256(decisionRead.bytes),
  'alias capability owner evidence does not match the decision artifact');
  if (options.snapshotBindings instanceof Map) {
    options.snapshotBindings.set(ALIAS_CAPABILITY_PATH, decisionRead.bytes);
    options.snapshotBindings.set(decision.owner_request_path, ownerRequestBytes);
    for (const snapshot of ownerHistorySnapshots) {
      options.snapshotBindings.set(snapshot.relative, snapshot.bytes);
    }
  }

  if (decision.decision === 'mapping-only') {
    assert(decision.registry_mechanism === null && decision.auto_route_excluded === false,
      'mapping-only decision cannot claim a registry exclusion mechanism');
    assert(dump.observations?.manual_only_exclusion?.supported === false &&
      dump.observations.manual_only_exclusion.inspectable_mechanism === null &&
      schema.automatic_candidate_exclusion_fields.length === 0 &&
      dump.observations.repository_probe.neutral_catalog_has_alias === true,
    'mapping-only evidence must retain the absent exclusion result');
    assert(aliasRows.every((row) => !liveNames.has(row.source_name)),
      'mapping-only compatibility aliases cannot have live skill directories');
  } else {
    assert(typeof decision.registry_mechanism === 'string' &&
      decision.registry_mechanism.length > 0 && decision.auto_route_excluded === true,
    'manual-only requires an inspectable registry mechanism and exclusion result');
    assert(dump.observations?.manual_only_exclusion?.supported === true &&
      dump.observations.manual_only_exclusion.inspectable_mechanism ===
        decision.registry_mechanism &&
      schema.automatic_candidate_exclusion_fields.includes(decision.registry_mechanism) &&
      dump.observations.repository_probe.neutral_catalog_has_alias === false,
    'manual-only registry evidence is missing or ambiguous');
  }
  const currentOwnerRequestPath = containedPath(root, decision.owner_request_path, {
    label: 'alias capability owner request', type: 'file'
  });
  assert(fs.readFileSync(currentOwnerRequestPath).equals(ownerRequestBytes),
    'alias capability owner request changed while validating capability');
  for (const snapshot of ownerHistorySnapshots) {
    assert(fs.readFileSync(snapshot.absolute).equals(snapshot.bytes),
      `${snapshot.relative}: historical alias capability owner changed while validating capability`);
  }
  assert(fs.readFileSync(decisionRead.filePath).equals(decisionRead.bytes),
    'alias capability decision changed while validating capability');
  return { decision: decision.decision, codex_version: decision.codex_version };
}

function kindForExternal(filePath) {
  if (filePath.startsWith('rules/')) return 'rule';
  if (filePath.startsWith('scripts/')) return 'root-script';
  if (filePath.startsWith('templates/')) return 'template';
  if (filePath.startsWith('assets/')) return 'asset';
  return 'other';
}

function validateInventory(root, inventory, rawInventory) {
  assert(sha256(rawInventory) === DEFAULT_CONFIG.inventory_sha256,
    'generated inventory differs from the approved pinned inventory hash');
  assert(inventory?.schema_version === 1 && inventory.generator_version === 1,
    'inventory schema/generator version must be 1');
  assert(inventory.hash_algorithm === 'sha256', 'inventory hash_algorithm must be sha256');
  assert(Array.isArray(inventory.sources) && inventory.sources.length === 2,
    'inventory must contain exactly primary and overlay sources');
  const [primary, overlay] = inventory.sources;
  assert(primary.id === DEFAULT_CONFIG.primary.id && primary.kind === 'git',
    'invalid primary source identity');
  assert(primary.repository === DEFAULT_CONFIG.repository,
    'primary source repository drift');
  assert(primary.commit === DEFAULT_CONFIG.primary.commit,
    'primary source commit drift');
  assertTotals(primary.totals, DEFAULT_CONFIG.primary.totals, 'primary inventory');
  assert(overlay.id === DEFAULT_CONFIG.overlay.id && overlay.kind === 'local-overlay',
    'invalid overlay source identity');
  assert(overlay.base_commit === DEFAULT_CONFIG.overlay.base_commit,
    'overlay base commit drift');
  assertTotals(overlay.totals, DEFAULT_CONFIG.overlay.totals, 'overlay inventory');
  assert(overlay.acquisition?.origin === 'sibling-repository-working-tree',
    'overlay acquisition origin drift');
  assert(overlay.acquisition.repository === DEFAULT_CONFIG.repository,
    'overlay acquisition repository drift');
  assert(overlay.acquisition.relative_path_from_target === '../sd0x-dev-flow',
    'overlay acquisition path drift');
  assert(overlay.acquisition.observed_head === DEFAULT_CONFIG.overlay.base_commit,
    'overlay observed HEAD drift');
  assert(overlay.acquisition.observed_on === DEFAULT_CONFIG.overlay.observed_on,
    'overlay observation date drift');
  assert(overlay.license_source_id === primary.id, 'overlay license source drift');
  assert(JSON.stringify(overlay.files) === JSON.stringify(DEFAULT_CONFIG.overlay.files),
    'overlay exact file records drift');
  assertTotals(inventory.totals, {
    skills: 100,
    skill_files: 266,
    references: 139,
    scripts: 25
  }, 'composite inventory');

  assert(Array.isArray(inventory.skills) && inventory.skills.length === 100,
    'inventory must contain exactly 100 skills');
  const names = inventory.skills.map((skill) => skill.source_name);
  assertSortedUnique(names, 'inventory source names');
  const allFiles = [];
  const sourceIds = new Set([primary.id, overlay.id]);
  for (const skill of inventory.skills) {
    assert(sourceIds.has(skill.source_id), `${skill.source_name}: unknown source_id`);
    assert(skill.source_dir === `skills/${skill.source_name}`,
      `${skill.source_name}: source_dir mismatch`);
    assert(Array.isArray(skill.source_files) && skill.source_files.length > 0,
      `${skill.source_name}: source_files required`);
    const paths = skill.source_files.map((file) => file.path);
    assertSortedUnique(paths, `${skill.source_name}.source_files`);
    assert(paths.includes(`skills/${skill.source_name}/SKILL.md`),
      `${skill.source_name}: missing SKILL.md`);
    for (const file of skill.source_files) {
      assert(file.path.startsWith(`skills/${skill.source_name}/`),
        `${skill.source_name}: file escapes source_dir`);
      assert(Number.isInteger(file.size) && file.size >= 0, `${file.path}: invalid size`);
      assert(/^[0-9a-f]{64}$/.test(file.sha256), `${file.path}: invalid sha256`);
      const stagedRelative = `migration/staging/${file.path.replace(/^skills\//, '')}`;
      const staged = containedPath(root, stagedRelative, {
        label: 'staged source file',
        type: 'file'
      });
      const bytes = fs.readFileSync(staged);
      assert(bytes.length === file.size && sha256(bytes) === file.sha256,
        `${file.path}: staged raw bytes differ from inventory`);
      allFiles.push(file);
    }
  }
  assertTotals(totalsFor(allFiles), inventory.totals, 'staged composite');

  const license = primary.license;
  assert(license.path === 'LICENSE' &&
    license.staged_path === 'migration/staging/LICENSE.upstream',
  'primary license paths drift');
  const licensePath = containedPath(root, license.staged_path, {
    label: 'upstream license',
    type: 'file'
  });
  const licenseBytes = fs.readFileSync(licensePath);
  assert(licenseBytes.length === license.size && sha256(licenseBytes) === license.sha256,
    'upstream license raw bytes differ');
  assert(Array.isArray(primary.notices), 'primary notices must be an array');
  for (const notice of primary.notices) {
    const noticePath = containedPath(root, notice.staged_path, {
      label: 'upstream notice',
      type: 'file'
    });
    const bytes = fs.readFileSync(noticePath);
    assert(bytes.length === notice.size && sha256(bytes) === notice.sha256,
      `${notice.path}: notice raw bytes differ`);
  }
  const stagingRoot = containedPath(root, 'migration/staging', {
    label: 'staging root',
    type: 'directory'
  });
  const expectedStaging = [
    'LICENSE.upstream',
    ...primary.notices.map((notice) => path.basename(notice.staged_path)),
    ...allFiles.map((file) => file.path.replace(/^skills\//, ''))
  ].sort(BYTEWISE);
  assert(JSON.stringify(regularTreeFiles(stagingRoot)) === JSON.stringify(expectedStaging),
    'staging file set differs from the exact inventory/license/NOTICE set');

  assert(Array.isArray(inventory.external_dependencies),
    'external_dependencies must be an array');
  const dependencyPaths = inventory.external_dependencies.map((entry) => entry.path);
  assertSortedUnique(dependencyPaths, 'external dependency paths');
  const nameSet = new Set(names);
  for (const dependency of inventory.external_dependencies) {
    normalizeRelative(dependency.path, 'external dependency path');
    assert(dependency.kind === kindForExternal(dependency.path),
      `${dependency.path}: external dependency kind drift`);
    assert(Number.isInteger(dependency.size) && dependency.size >= 0,
      `${dependency.path}: invalid external size`);
    assert(/^[0-9a-f]{64}$/.test(dependency.sha256),
      `${dependency.path}: invalid external hash`);
    assertSortedUnique(dependency.consumers, `${dependency.path}.consumers`);
    assert(dependency.consumers.length > 0 &&
      dependency.consumers.every((name) => nameSet.has(name)),
    `${dependency.path}: invalid external consumers`);
  }
  return names;
}

function validateBoundaryMarkers(root) {
  const files = ['AGENTS.md', 'docs/MIGRATION.md', 'docs/PROJECT-MIGRATION-GUIDE.md'];
  for (const relative of files) {
    const filePath = containedPath(root, relative, { label: 'guidance marker', type: 'file' });
    assert(fs.readFileSync(filePath, 'utf8').includes(BOUNDARY_MARKER),
      `${relative} is missing ${BOUNDARY_MARKER}`);
  }
}

function directoryNames(directory) {
  const names = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    assert(!entry.isSymbolicLink(), `core skills directory contains symlink: ${entry.name}`);
    assert(entry.isDirectory(), `core skills directory contains non-directory entry: ${entry.name}`);
    names.push(entry.name);
  }
  return names.sort(BYTEWISE);
}

function validateDistribution(root, disposition) {
  const manifestRead = readJson(
    root,
    'plugin/sd0x-dev-flow-codex/.codex-plugin/plugin.json',
    'core plugin manifest'
  );
  const manifest = manifestRead.value;
  assert(manifest.skills === './skills/', 'core plugin manifest skills path must remain ./skills/');
  const serialized = JSON.stringify(manifest);
  for (const forbidden of ['migration/staging', 'migration/candidates', 'migration/packs']) {
    assert(!serialized.includes(forbidden), `core plugin manifest discovers ${forbidden}`);
  }
  const pluginRoot = containedPath(root, 'plugin/sd0x-dev-flow-codex', {
    label: 'core plugin root',
    type: 'directory'
  });
  const liveRoot = containedPath(pluginRoot, 'skills', {
    label: 'core skills root',
    type: 'directory'
  });
  const liveNames = new Set(directoryNames(liveRoot));
  const liveFrontmatterNames = new Set();
  for (const liveName of liveNames) {
    const skillPath = containedPath(liveRoot, `${liveName}/SKILL.md`, {
      label: 'live skill entrypoint',
      type: 'file'
    });
    const frontmatter = parseFrontmatter(fs.readFileSync(skillPath, 'utf8'));
    assert(frontmatter.name === liveName, `${liveName}: live frontmatter name mismatch`);
    assert(!liveFrontmatterNames.has(frontmatter.name),
      `duplicate live frontmatter name: ${frontmatter.name}`);
    liveFrontmatterNames.add(frontmatter.name);
  }
  const targetPackages = new Map();
  for (const row of disposition.skills) {
    if (!row.target_skill) continue;
    if (!targetPackages.has(row.target_skill)) targetPackages.set(row.target_skill, new Set());
    targetPackages.get(row.target_skill).add(row.target_package);
    if (row.delivery_state === 'promoted') {
      assert(liveNames.has(row.target_skill),
        `${row.source_name}: promoted core target is missing from plugin`);
    }
    if (row.delivery_state === 'pack-ready') {
      const packRelative = `migration/packs/${row.target_package}/${row.target_skill}`;
      containedPath(root, packRelative, { label: 'pack-ready payload', type: 'directory' });
    }
    if (['pack-ready', 'promoted'].includes(row.delivery_state)) {
      const candidate = physicalDirectoryState(
        root,
        `migration/candidates/${row.target_skill}`,
        'delivered candidate residue'
      );
      assert(!candidate.populated,
        `${row.source_name}: delivered target cannot retain a populated candidate directory`);
    }
  }
  const approvedLiveNames = new Set([
    ...disposition.skills.map((row) => row.target_skill).filter(Boolean),
    ...GRANDFATHERED_LIVE_TARGETS
  ]);
  for (const liveName of liveNames) {
    const packages = targetPackages.get(liveName);
    if (packages) {
      assert(packages.has('core'), `non-core target is present in core plugin: ${liveName}`);
    }
    assert(approvedLiveNames.has(liveName),
      `live core skill is outside the approved target catalog: ${liveName}`);
  }
}

function metadataLinks(value) {
  if (!value || value === '—' || /^none$/i.test(value)) return [];
  return [...value.matchAll(/\[[^\]]*\]\(([^)#]+)(?:#[^)]+)?\)/g)]
    .map((match) => match[1]);
}

function requestFiles(root) {
  const featuresRoot = containedPath(root, 'docs/features', {
    label: 'features root',
    type: 'directory'
  });
  const files = [];
  for (const feature of fs.readdirSync(featuresRoot, { withFileTypes: true })) {
    assert(!feature.isSymbolicLink(), `feature directory must not be a symlink: ${feature.name}`);
    if (!feature.isDirectory()) continue;
    const requests = path.join(featuresRoot, feature.name, 'requests');
    const stat = lstatIfPresent(requests);
    if (!stat) continue;
    assert(stat.isDirectory() && !stat.isSymbolicLink(),
      `requests directory must be real: ${feature.name}`);
    for (const entry of fs.readdirSync(requests, { withFileTypes: true })) {
      assert(!entry.isSymbolicLink(), `request must not be a symlink: ${entry.name}`);
      if (!entry.isFile() || !/^\d{4}-\d{2}-\d{2}-.+\.md$/.test(entry.name)) continue;
      files.push(`docs/features/${feature.name}/requests/${entry.name}`);
    }
  }
  return files.sort(BYTEWISE);
}

function resolveRequestLink(root, from, link) {
  assert(!path.posix.isAbsolute(link) && !link.includes('\\'),
    `${from}: request link must be relative: ${link}`);
  const relative = path.posix.normalize(path.posix.join(path.posix.dirname(from), link));
  assert(/^docs\/features\/[^/]+\/requests\/[^/]+\.md$/.test(relative),
    `${from}: request link escapes request directories: ${link}`);
  containedPath(root, relative, { label: 'request dependency', type: 'file' });
  return relative;
}

function validateDurableRequestLineage(disposition, bindings, options = {}) {
  if (!(options.durableOwnersByUnit instanceof Map)) return;
  const { records, ownerByUnit } = bindings;
  assert(records instanceof Map && ownerByUnit instanceof Map,
    'request DAG lineage bindings are required');
  for (const [unit, completion] of options.durableOwnersByUnit) {
    const currentOwner = ownerByUnit.get(unit);
    if (!currentOwner) continue;
    const deliveredSuccessor = currentOwner === completion.request_path;
    const priorOwner = deliveredSuccessor
      ? completion.prior_completion_request_path
      : completion.request_path;
    if (!priorOwner || currentOwner === priorOwner) continue;
    const currentRows = disposition.skills.filter((row) =>
      row.promotion_unit_id === unit
    );
    const provisional = currentRows.length > 0 &&
      currentRows.every((row) => row.delivery_state === 'candidate');
    const durableClosure = options.durableClosuresByUnit instanceof Map
      ? options.durableClosuresByUnit.get(unit)
      : null;
    const currentOwnerClosed = durableClosure?.request_path === currentOwner;
    const expectedStatuses = provisional && !deliveredSuccessor && !currentOwnerClosed
      ? new Set(options.allowInProgress
        ? ['in progress', 'candidate complete']
        : ['candidate complete'])
      : new Set(['completed']);
    assert(expectedStatuses.has(records.get(currentOwner)?.status) &&
        records.get(priorOwner)?.status === 'completed' &&
        records.get(currentOwner)?.dependencies.includes(priorOwner),
    `${unit}: replacement gate owner lacks latest durable lineage`);
  }
}

function validateRequestDag(root, disposition, options = {}) {
  const files = requestFiles(root);
  const records = new Map();
  const snapshots = new Map();
  const baseErrors = new Map();
  const head = runGit(root, ['rev-parse', '--verify', 'HEAD^{commit}']).trim();
  for (const relative of files) {
    const absolute = containedPath(root, relative, { label: 'request ticket', type: 'file' });
    const bytes = fs.readFileSync(absolute);
    const markdown = bytes.toString('utf8');
    const expectedBytes = options.expectedSnapshots instanceof Map
      ? options.expectedSnapshots.get(relative)
      : null;
    assert(!expectedBytes || expectedBytes.equals(bytes),
      `${relative}: request differs from its prior source snapshot`);
    snapshots.set(relative, bytes);
    if (options.snapshotBindings instanceof Map) {
      options.snapshotBindings.set(relative, bytes);
    }
    if (typeof options.afterRequestRead === 'function') {
      options.afterRequestRead({ relative, absolute, markdown });
    }
    const parsed = parseRequestContent(markdown, absolute, root, new Date(), baseErrors);
    assert(parsed.parse_errors.length === 0,
      `${relative}: canonical request metadata is invalid: ${parsed.parse_errors.join(', ')}`);
    const baseSha = (markdownField(markdown, 'Implementation Base SHA') || '')
      .replace(/^`|`$/g, '');
    assert(/^[0-9a-f]{40}$/.test(baseSha),
      `${relative}: valid Implementation Base SHA is required`);
    try {
      runGit(root, ['cat-file', '-e', `${baseSha}^{commit}`]);
      runGit(root, ['merge-base', '--is-ancestor', baseSha, head]);
    } catch {
      throw new Error(`${relative}: Implementation Base SHA must be an ancestor commit of HEAD`);
    }
    const dependsOn = markdownField(markdown, 'Depends On');
    const supersedesValue = markdownField(markdown, 'Supersedes');
    const supersededByValue = markdownField(markdown, 'Superseded By');
    const dependencies = metadataLinks(dependsOn)
      .map((link) => resolveRequestLink(root, relative, link));
    const supersedes = metadataLinks(supersedesValue)
      .map((link) => resolveRequestLink(root, relative, link));
    const supersededBy = metadataLinks(supersededByValue)
      .map((link) => resolveRequestLink(root, relative, link));
    assert(supersedes.length <= 1 && supersededBy.length <= 1,
      `${relative}: supersession pointers must be singular`);
    for (const [field, value, links] of [
      ['Depends On', dependsOn, dependencies],
      ['Supersedes', supersedesValue, supersedes],
      ['Superseded By', supersededByValue, supersededBy]
    ]) {
      if (value && value !== '—' && !/^none$/i.test(value)) {
        assert(links.length > 0, `${relative}: ${field} must use a contained Markdown link`);
      }
    }
    records.set(relative, {
      relative,
      status: parsed.status.toLowerCase(),
      dependencies: sortedUnique(dependencies),
      supersedes: supersedes[0] || null,
      superseded_by: supersededBy[0] || null
    });
  }

  for (const record of records.values()) {
    for (const dependency of record.dependencies) {
      assert(records.has(dependency), `${record.relative}: dependency is not an active request`);
      assert(dependency !== record.relative, `${record.relative}: request cannot depend on itself`);
    }
    if (record.superseded_by) {
      const replacement = records.get(record.superseded_by);
      assert(record.status === 'superseded',
        `${record.relative}: Superseded By requires Superseded status`);
      assert(replacement?.supersedes === record.relative,
        `${record.relative}: supersession replacement is not reciprocal`);
    }
    if (record.status === 'superseded') {
      assert(record.superseded_by,
        `${record.relative}: Superseded status requires Superseded By`);
    }
    if (record.supersedes) {
      const prior = records.get(record.supersedes);
      assert(prior?.status === 'superseded' && prior.superseded_by === record.relative,
        `${record.relative}: supersedes pointer is not reciprocal`);
    }
  }

  const visiting = new Set();
  const visited = new Set();
  function visit(relative) {
    if (visiting.has(relative)) throw new Error(`request dependency cycle includes ${relative}`);
    if (visited.has(relative)) return;
    visiting.add(relative);
    for (const dependency of records.get(relative).dependencies) visit(dependency);
    visiting.delete(relative);
    visited.add(relative);
  }
  for (const relative of records.keys()) visit(relative);

  for (const start of records.keys()) {
    const seen = new Set();
    let current = start;
    while (records.get(current)?.superseded_by) {
      assert(!seen.has(current), `supersession cycle includes ${current}`);
      seen.add(current);
      current = records.get(current).superseded_by;
    }
  }

  const ownerByUnit = new Map();
  const unitByOwner = new Map();
  const detailsByUnit = new Map();
  for (const row of disposition.skills) {
    if (row.promotion_request === null) continue;
    const owner = normalizeRelative(row.promotion_request, `${row.source_name}.promotion_request`);
    assert(records.has(owner), `${row.source_name}: promotion request does not exist: ${owner}`);
    assert(records.get(owner).status !== 'superseded',
      `${row.source_name}: promotion owner cannot be Superseded`);
    const priorOwner = ownerByUnit.get(row.promotion_unit_id);
    assert(!priorOwner || priorOwner === owner,
      `${row.promotion_unit_id}: promotion unit has multiple gate owners`);
    ownerByUnit.set(row.promotion_unit_id, owner);
    const priorUnit = unitByOwner.get(owner);
    assert(!priorUnit || priorUnit === row.promotion_unit_id,
      `${owner}: one request cannot own multiple promotion units`);
    unitByOwner.set(owner, row.promotion_unit_id);
    const priorDetails = detailsByUnit.get(row.promotion_unit_id);
    const details = {
      owner,
      target_skill: row.target_skill,
      target_mode: row.target_mode
    };
    assert(!priorDetails || JSON.stringify(priorDetails) === JSON.stringify(details),
      `${row.promotion_unit_id}: promotion rows disagree on owner or target mode`);
    detailsByUnit.set(row.promotion_unit_id, details);
    if (['pack-ready', 'promoted', 'retired'].includes(row.delivery_state)) {
      assert(['completed', 'done'].includes(records.get(owner).status),
        `${row.source_name}: delivered promotion owner must be Completed`);
    }
  }
  const lineageBindings = { records, ownerByUnit };
  validateDurableRequestLineage(disposition, lineageBindings, options);
  for (const record of records.values()) {
    for (const dependency of record.dependencies) {
      if (!unitByOwner.has(dependency)) continue;
      const dependentUnit = unitByOwner.get(record.relative);
      const dependencyUnit = unitByOwner.get(dependency);
      const dependent = dependentUnit ? detailsByUnit.get(dependentUnit) : null;
      const upstream = detailsByUnit.get(dependencyUnit);
      assert(dependent && dependent.target_skill === upstream.target_skill &&
        dependent.target_mode !== null && upstream.target_mode === null,
      `${dependency}: gate owner cannot be downstream of ${record.relative}`);
    }
  }
  for (const [unit, details] of detailsByUnit) {
    if (details.target_mode === null) continue;
    const defaultDetails = detailsByUnit.get(`${details.target_skill}/default`);
    if (!defaultDetails) continue;
    assert(records.get(details.owner).dependencies.includes(defaultDetails.owner),
      `${unit}: mode gate owner must depend on ${details.target_skill}/default`);
  }
  assert(JSON.stringify(requestFiles(root)) === JSON.stringify(files),
    'request file set changed while validating the DAG');
  if (options.manifestBinding && typeof options.manifestBinding === 'object') {
    options.manifestBinding.files = [...files];
  }
  if (options.lineageBinding && typeof options.lineageBinding === 'object') {
    options.lineageBinding.records = records;
    options.lineageBinding.ownerByUnit = ownerByUnit;
  }
  for (const [relative, bytes] of snapshots) {
    const absolute = containedPath(root, relative, { label: 'request ticket', type: 'file' });
    assert(fs.readFileSync(absolute).equals(bytes),
      `${relative}: request changed while validating the DAG`);
  }
  return { requests: records.size, promotion_owners: ownerByUnit.size };
}

function auditSourceTransaction(options = {}, initialIdentity = null, context = {}) {
  const root = path.resolve(options.root || ROOT);
  realDirectory(root, 'repository root');
  const sourceIdentity = initialIdentity || repositoryIdentity(root);
  const inventoryRead = readJson(
    root,
    'migration/source-inventory.generated.json',
    'source inventory'
  );
  const stagingRoot = containedPath(root, 'migration/staging', {
    label: 'migration staging root', type: 'directory'
  });
  const stagingManifest = regularTreeFiles(stagingRoot);
  const sourceEvidenceOid = evidenceRefOid(root);
  const rawInventory = inventoryRead.bytes;
  const names = validateInventory(root, inventoryRead.value, rawInventory);
  const dispositionRead = readJson(
    root,
    'migration/source-disposition.json',
    'source disposition'
  );
  const disposition = dispositionRead.value;
  const rows = validateDisposition(disposition, names);
  assert([...rows.values()].every((row) => row.license_status === 'approved'),
    'R1 source rows must retain approved MIT status');
  validateBoundaryMarkers(root);
  validateDistribution(root, disposition);
  const sourceSnapshots = new Map();
  sourceSnapshots.set('migration/source-inventory.generated.json', inventoryRead.bytes);
  sourceSnapshots.set('migration/source-disposition.json', dispositionRead.bytes);
  const semanticRegistryCapture = captureContainedRegularFile(root,
    'scripts/research-semantic-contracts.json', 'trusted semantic registry');
  try {
    JSON.parse(semanticRegistryCapture.bytes.toString('utf8'));
  } catch (error) {
    throw new Error(`trusted semantic registry is not valid JSON: ${error.message}`);
  }
  sourceSnapshots.set('scripts/research-semantic-contracts.json',
    semanticRegistryCapture.bytes);
  for (const relative of [
    'package.json',
    ...sortedUnique(Object.values(TRUSTED_VALIDATORS))
      .map((file) => `scripts/research-validators/${file}`)
  ]) {
    const capture = captureContainedRegularFile(root, relative,
      'candidate audit trust input');
    sourceSnapshots.set(relative, capture.bytes);
  }
  const wave1Readiness = context.candidateSandbox
    ? { units: 0 }
    : validateWave1Readiness(root, disposition, {
      snapshotBindings: sourceSnapshots
    });
  const requestManifest = {};
  const requestLineage = {};
  const aliasCapability = validateAliasCapability(root, disposition, {
    ...(options.aliasCapability || {}),
    snapshotBindings: sourceSnapshots
  });
  const requestDag = validateRequestDag(root, disposition, {
    ...(options.requestDag || {}),
    expectedSnapshots: sourceSnapshots,
    snapshotBindings: sourceSnapshots,
    manifestBinding: requestManifest,
    lineageBinding: requestLineage
  });
  if (typeof options.beforeCompletionEvidenceSnapshot === 'function') {
    options.beforeCompletionEvidenceSnapshot();
  }
  const completionSnapshot = sourceEvidenceOid
    ? latestCompletionEvidenceSnapshot(root)
    : { oid: null, records: [] };
  if (typeof options.afterCompletionEvidenceSnapshot === 'function') {
    options.afterCompletionEvidenceSnapshot(completionSnapshot);
  }
  assert(completionSnapshot.oid === sourceEvidenceOid,
    'source evidence ref changed while completion owners were selected');
  const durableOwnersByUnit = new Map(completionSnapshot.records.map((record) => [
    record.promotion_unit_id, record
  ]));
  const closureExpectations = new Map();
  for (const row of disposition.skills) {
    if (row.delivery_state !== 'candidate' || row.promotion_request === null ||
        closureExpectations.has(row.promotion_unit_id)) continue;
    const requestBytes = sourceSnapshots.get(row.promotion_request);
    assert(requestBytes,
      `${row.promotion_request}: candidate promotion request snapshot is missing`);
    if (canonicalRequestStatus(requestBytes.toString('utf8'))?.toLowerCase() ===
        'completed') {
      closureExpectations.set(row.promotion_unit_id, {
        promotion_unit_id: row.promotion_unit_id,
        kind: 'request-closure',
        request_path: row.promotion_request
      });
    }
  }
  const closureSnapshot = closureExpectations.size > 0
    ? auditRequestClosures(root, [...closureExpectations.values()])
    : { oid: sourceEvidenceOid, selected: [] };
  assert(closureSnapshot.oid === sourceEvidenceOid,
    'source evidence ref changed while request closure owners were selected');
  const durableClosuresByUnit = new Map(closureSnapshot.selected.map((record) => [
    record.promotion_unit_id, record
  ]));
  validateDurableRequestLineage(disposition, requestLineage, {
    durableOwnersByUnit,
    durableClosuresByUnit,
    allowInProgress: context.candidateSandbox === true
  });
  if (!context.candidateSandbox) {
    validateCandidateCompletePackEvidence(root, disposition, {
      sourceSnapshots
    });
  }
  if (typeof options.beforeDeliveredEvidenceAudit === 'function') {
    options.beforeDeliveredEvidenceAudit();
  }
  const selectCompletionEvidence = (expected) => {
    const selected = durableOwnersByUnit.get(expected.promotion_unit_id);
    assert(selected,
      `Evidence has no completion record for ${expected.promotion_unit_id}`);
    for (const [field, value] of Object.entries(expected)) {
      assert(selected[field] === value,
        `Evidence completion mismatch for ${field}`);
    }
    return { oid: sourceEvidenceOid, selected };
  };
  const deliveredUnits = new Map();
  for (const row of rows.values()) {
    if (!['pack-ready', 'promoted', 'retired'].includes(row.delivery_state)) continue;
    const kind = row.delivery_state === 'promoted'
      ? 'promotion'
      : row.delivery_state === 'retired' ? 'retirement' : 'pack-ready';
    const prior = deliveredUnits.get(row.promotion_unit_id);
    assert(!prior || prior === kind,
      `${row.promotion_unit_id}: delivered rows disagree on evidence kind`);
    deliveredUnits.set(row.promotion_unit_id, kind);
  }
  if (!options.skipDeliveredEvidence) {
    for (const [promotionUnitId, kind] of deliveredUnits) {
      const unitRows = disposition.skills.filter((row) =>
        row.promotion_unit_id === promotionUnitId
      ).map((row) => ['pack-ready', 'promoted'].includes(row.delivery_state)
        ? { ...row, delivery_state: 'candidate' }
        : row).sort((left, right) => BYTEWISE(left.source_name, right.source_name));
      const dispositionEvidence = unitRows.length === 1 ? unitRows[0] : unitRows;
      const expected = {
        promotion_unit_id: promotionUnitId,
        kind,
        disposition_row_sha256: sha256(Buffer.from(canonicalJson(dispositionEvidence))),
        request_path: unitRows[0].promotion_request
      };
      assert(unitRows.every((row) => row.promotion_request === expected.request_path),
        `${promotionUnitId}: delivered rows disagree on promotion request`);
      let payloadRelative = null;
      let targetNames = [];
      let packages = [];
      if (kind === 'retirement') {
        expected.payload_tree_sha256 = null;
      } else {
        targetNames = sortedUnique(unitRows.map((row) => row.target_skill));
        packages = sortedUnique(unitRows.map((row) => row.target_package));
        assert(targetNames.length === 1 && packages.length === 1,
          `${promotionUnitId}: delivered rows disagree on target/package`);
        payloadRelative = kind === 'promotion'
          ? `plugin/sd0x-dev-flow-codex/skills/${targetNames[0]}`
          : `migration/packs/${packages[0]}/${targetNames[0]}`;
      }
      if (payloadRelative) {
        auditDeliveredPayload(root, payloadRelative, {
          payloadHooks: options.payloadHooks,
          promotionUnitId,
          currentEvidenceOid: () => evidenceRefOid(root)
        }, (payloadHash) => {
          if (kind === 'pack-ready' && packages[0] === 'research-pack') {
            const requestBytes = sourceSnapshots.get(expected.request_path);
            assert(requestBytes,
              `${expected.request_path}: delivered request trust snapshot is missing`);
            const finalEvidence = /^\| Testing \| Complete \| .* Payload `([0-9a-f]{64})`; preflight `([0-9a-f]{64})`\. Final pack audit `([0-9a-f]{64})` passed\. \|$/m.exec(
              requestBytes.toString('utf8')
            );
            assert(finalEvidence,
              `${expected.request_path}: delivered research request must record exact final audit evidence`);
            const validated = auditCandidate({
              root,
              candidate: payloadRelative,
              target: targetNames[0],
              mode: unitRows[0].target_mode || undefined,
              internalEvidenceToken: CANDIDATE_COMPLETE_EVIDENCE,
              internalTrustBytes: sourceSnapshots
            });
            assert(validated.payload_tree_sha256 === payloadHash,
              `${promotionUnitId}: delivered research payload identity changed during final audit`);
            assert(finalEvidence[1] === validated.payload_tree_sha256 &&
              finalEvidence[1] === payloadHash,
            `${expected.request_path}: delivered payload evidence is stale or cross-unit`);
            assert(finalEvidence[2] === validated.preflight_audit_fingerprint,
              `${expected.request_path}: delivered preflight evidence is stale or cross-unit`);
            assert(finalEvidence[3] === validated.audit_fingerprint,
              `${expected.request_path}: delivered final audit evidence is stale or cross-unit`);
          }
          return selectCompletionEvidence({
            ...expected,
            payload_tree_sha256: payloadHash
          });
        });
      } else {
        selectCompletionEvidence({ ...expected });
      }
    }
  }
  const result = {
    ok: true,
    mode: 'audit-source',
    totals: inventoryRead.value.totals,
    disposition_rows: rows.size,
    external_dependencies: inventoryRead.value.external_dependencies.length,
    requests: requestDag.requests,
    promotion_owners: requestDag.promotion_owners,
    alias_policy: aliasCapability.decision,
    alias_codex_version: aliasCapability.codex_version,
    durable_completion_units: deliveredUnits.size,
    readiness_units: wave1Readiness.units,
    inventory_sha256: sha256(rawInventory)
  };
  if (options.compare) {
    result.compare = compareCheckout(root, inventoryRead.value, options.compare);
    result.ok = result.compare.ok;
  }
  if (typeof options.beforeSourceSnapshotRevalidation === 'function') {
    options.beforeSourceSnapshotRevalidation();
  }
  const transaction = {
    repository_identity: sourceIdentity,
    staging_manifest: [...stagingManifest],
    evidence_oid: sourceEvidenceOid,
    request_manifest: [...requestManifest.files],
    snapshots: new Map(sourceSnapshots)
  };
  assertSourceTransaction(root, transaction);
  Object.defineProperty(result, '_transaction', {
    enumerable: false,
    value: transaction
  });
  return result;
}

function auditSource(options = {}) {
  return auditSourceTransaction(options);
}

function auditDeliveredPayload(root, relative, options = {}, audit = () => {}) {
  const payloadHash = hashPayloadTree(root, relative, options.payloadHooks || {});
  if (typeof options.beforeEvidenceAudit === 'function') {
    options.beforeEvidenceAudit({
      promotion_unit_id: options.promotionUnitId || null,
      payload_relative: relative
    });
  }
  const auditResult = audit(payloadHash);
  if (typeof options.afterEvidenceAudit === 'function') {
    options.afterEvidenceAudit(auditResult);
  }
  if (hashPayloadTree(root, relative) !== payloadHash) {
    throw new Error(`${options.promotionUnitId || relative}: delivered payload changed during evidence audit`);
  }
  if (auditResult?.oid && typeof options.currentEvidenceOid === 'function' &&
      options.currentEvidenceOid() !== auditResult.oid) {
    throw new Error(`${options.promotionUnitId || relative}: evidence ref changed during delivered payload audit`);
  }
  return payloadHash;
}

function cleanGitEnvironment() {
  const env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : os.devNull,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_NO_REPLACE_OBJECTS: '1'
  };
  for (const key of Object.keys(env)) {
    if (/^GIT_CONFIG_(?:KEY|VALUE)_\d+$/.test(key) || [
      'GIT_ALTERNATE_OBJECT_DIRECTORIES',
      'GIT_COMMON_DIR',
      'GIT_CONFIG_COUNT',
      'GIT_CONFIG_PARAMETERS',
      'GIT_DIR',
      'GIT_INDEX_FILE',
      'GIT_NAMESPACE',
      'GIT_OBJECT_DIRECTORY',
      'GIT_QUARANTINE_PATH',
      'GIT_REPLACE_REF_BASE',
      'GIT_SHALLOW_FILE',
      'GIT_WORK_TREE'
    ].includes(key)) delete env[key];
  }
  return env;
}

function runGit(repository, args, encoding = 'utf8') {
  try {
    return execFileSync('git', ['--no-replace-objects', ...args], {
      cwd: repository,
      encoding,
      env: cleanGitEnvironment(),
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 32 * 1024 * 1024
    });
  } catch (error) {
    throw new Error(`git ${args[0]} failed for compare checkout: ${String(error.stderr || error.message).trim()}`);
  }
}

function treeRecords(repository, commit, pathspecs) {
  const output = runGit(repository, [
    'ls-tree', '-r', '-z', '--full-tree', commit, '--', ...pathspecs
  ], null);
  const records = [];
  for (const raw of output.toString('utf8').split('\0')) {
    if (!raw) continue;
    const match = /^(\d+) (\w+) ([0-9a-f]+)\t(.+)$/.exec(raw);
    assert(match, `unexpected compare tree record: ${raw}`);
    assert(match[2] === 'blob' && /^100(?:644|755)$/.test(match[1]),
      `compare tree contains non-regular file: ${match[4]}`);
    records.push({ object: match[3], path: normalizeRelative(match[4]) });
  }
  return records.sort((left, right) => BYTEWISE(left.path, right.path));
}

function gitBlob(repository, object) {
  return runGit(repository, ['cat-file', 'blob', object], null);
}

function gitBlobAtPath(repository, commit, relative) {
  const records = treeRecords(repository, commit, [relative]);
  assert(records.length === 1 && records[0].path === relative,
    `reviewed subject does not contain exact file: ${relative}`);
  return gitBlob(repository, records[0].object);
}

function hashPayloadTreeAtCommit(repository, commit, relative) {
  const prefix = `${relative}/`;
  const records = treeRecords(repository, commit, [relative]);
  assert(records.length > 0 && records.every((record) => record.path.startsWith(prefix)),
    `reviewed subject does not contain exact payload: ${relative}`);
  return sha256(Buffer.concat(records.flatMap((record) => [
    Buffer.from(`${record.path.slice(prefix.length)}\0`),
    gitBlob(repository, record.object),
    Buffer.from('\0')
  ])));
}

function jsonAtCommit(repository, commit, relative, label) {
  try {
    return JSON.parse(gitBlobAtPath(repository, commit, relative).toString('utf8'));
  } catch (error) {
    throw new Error(`${label} is invalid in reviewed subject: ${error.message}`);
  }
}

function candidateAuditIdentities(details) {
  const identity = {
    target: details.unit.target_skill,
    mode: details.mode,
    promotionUnitId: details.promotionUnitId,
    treeHash: details.treeHash,
    testEvidence: details.testEvidence,
    rows: details.rows
  };
  return {
    preflight: candidateAuditIdentity({
      ...identity,
      phase: 'preflight',
      relative: `migration/candidates/${details.unit.target_skill}`
    }),
    final: candidateAuditIdentity({
      ...identity,
      phase: details.unit.target_package === 'core' ? 'final' : 'pack-final',
      relative: details.unit.payload_path
    })
  };
}

function auditIdentityRows(disposition, unit, promotionUnitId) {
  const rows = disposition.skills.filter((row) =>
    row.target_skill === unit.target_skill &&
    ['candidate', 'pack-ready', 'promoted'].includes(row.delivery_state)
  );
  assert(rows.length > 0 && rows.some((row) =>
    row.promotion_unit_id === promotionUnitId
  ), `${promotionUnitId}: reviewed subject lacks active disposition rows`);
  return rows;
}

function auditIdentityTestEvidence(contract, bytesForPath) {
  const testEvidence = [];
  for (const contractUnit of contract.units) {
    assert(Array.isArray(contractUnit.behavior_tests) &&
      Array.isArray(contractUnit.routing?.positive_triggers) &&
      Array.isArray(contractUnit.routing?.negative_boundaries),
    `${contractUnit.promotion_unit_id}: reviewed subject behavior contract is invalid`);
    for (const testPath of contractUnit.behavior_tests) {
      const bytes = bytesForPath(testPath);
      testEvidence.push({
        path: testPath,
        promotion_unit_id: contractUnit.promotion_unit_id,
        sha256: sha256(bytes),
        positive_routing_sha256: sha256(Buffer.from(JSON.stringify(
          contractUnit.routing.positive_triggers
        ))),
        negative_routing_sha256: sha256(Buffer.from(JSON.stringify(
          contractUnit.routing.negative_boundaries
        )))
      });
    }
    assert(!contractUnit.supplemental_behavior_tests || contract.schema_version === 3,
      `${contractUnit.promotion_unit_id}: supplemental behavior tests require schema v3`);
    for (const testPath of contractUnit.supplemental_behavior_tests || []) {
      const bytes = bytesForPath(testPath);
      const supplementalModules = collectSupplementalModuleGraph(
        testPath,
        bytes,
        (relative) => {
          try {
            return bytesForPath(relative);
          } catch {
            return null;
          }
        }
      );
      testEvidence.push({
        path: testPath,
        promotion_unit_id: contractUnit.promotion_unit_id,
        sha256: sha256(bytes),
        supplemental: true,
        supplemental_modules: supplementalModules
      });
    }
  }
  return testEvidence.sort((left, right) => BYTEWISE(left.path, right.path));
}

function candidateAuditIdentitiesAtCommit(repository, commit, unit, promotionUnitId) {
  const disposition = jsonAtCommit(
    repository, commit, 'migration/source-disposition.json', 'source disposition'
  );
  const rows = auditIdentityRows(disposition, unit, promotionUnitId);
  const contract = jsonAtCommit(
    repository, commit, `${unit.payload_path}/migration-contract.json`,
    `${promotionUnitId} migration contract`
  );
  assert(Array.isArray(contract.units) && contract.units.some((entry) =>
    entry.promotion_unit_id === promotionUnitId
  ), `${promotionUnitId}: reviewed subject contract lacks the promotion unit`);
  const [, targetMode] = promotionUnitId.split('/');
  return candidateAuditIdentities({
    unit,
    promotionUnitId,
    mode: targetMode === 'default' ? null : targetMode,
    treeHash: hashPayloadTreeAtCommit(repository, commit, unit.payload_path),
    testEvidence: auditIdentityTestEvidence(contract, (testPath) =>
      gitBlobAtPath(repository, commit, testPath)
    ),
    rows
  });
}

function candidateAuditIdentitiesFromCurrent(root, disposition, unit, promotionUnitId) {
  const contract = readJson(
    root, `${unit.payload_path}/migration-contract.json`,
    `${promotionUnitId} current migration contract`
  ).value;
  assert(Array.isArray(contract.units) && contract.units.some((entry) =>
    entry.promotion_unit_id === promotionUnitId
  ), `${promotionUnitId}: current contract lacks the promotion unit`);
  const [, targetMode] = promotionUnitId.split('/');
  return candidateAuditIdentities({
    unit,
    promotionUnitId,
    mode: targetMode === 'default' ? null : targetMode,
    treeHash: hashPayloadTree(root, unit.payload_path),
    testEvidence: auditIdentityTestEvidence(contract, (testPath) => fs.readFileSync(
      containedPath(root, testPath, {
        label: `${promotionUnitId} current behavior test`, type: 'file'
      })
    )),
    rows: auditIdentityRows(disposition, unit, promotionUnitId)
  });
}

function compareFileMaps(baseline, current) {
  const added = [];
  const removed = [];
  const modified = [];
  for (const name of [...current.keys()].sort(BYTEWISE)) {
    if (!baseline.has(name)) added.push(name);
    else if (baseline.get(name) !== current.get(name)) modified.push(name);
  }
  for (const name of [...baseline.keys()].sort(BYTEWISE)) {
    if (!current.has(name)) removed.push(name);
  }
  return { added, removed, modified };
}

function compareCheckout(root, inventory, checkoutValue) {
  const checkout = path.resolve(root, checkoutValue);
  const checkoutReal = realDirectory(checkout, 'compare checkout');
  const commit = runGit(checkoutReal, ['rev-parse', '--verify', 'HEAD^{commit}']).trim();
  const tree = treeRecords(checkoutReal, commit, ['skills']);
  const current = new Map(tree.map((entry) => [
    entry.path,
    sha256(gitBlob(checkoutReal, entry.object))
  ]));
  const baseline = new Map(inventory.skills
    .filter((skill) => skill.source_id === DEFAULT_CONFIG.primary.id)
    .flatMap((skill) => skill.source_files)
    .map((file) => [file.path, file.sha256]));
  const primary = compareFileMaps(baseline, current);

  const overlay = { missing: [], mismatched: [] };
  for (const expected of DEFAULT_CONFIG.overlay.files) {
    let filePath;
    try {
      filePath = containedPath(checkoutReal, expected.path, {
        label: 'compare overlay file',
        type: 'file'
      });
    } catch (error) {
      if (/is missing/.test(error.message)) {
        overlay.missing.push(expected.path);
        continue;
      }
      throw error;
    }
    const bytes = fs.readFileSync(filePath);
    if (bytes.length !== expected.size || sha256(bytes) !== expected.sha256) {
      overlay.mismatched.push(expected.path);
    }
  }

  const external = { missing: [], modified: [] };
  const externalAtHead = new Map(treeRecords(
    checkoutReal,
    commit,
    DEFAULT_CONFIG.external_roots
  ).map((entry) => [entry.path, entry]));
  for (const expected of inventory.external_dependencies) {
    const currentEntry = externalAtHead.get(expected.path);
    if (!currentEntry) external.missing.push(expected.path);
    else if (sha256(gitBlob(checkoutReal, currentEntry.object)) !== expected.sha256) {
      external.modified.push(expected.path);
    }
  }
  const attribution = {
    license: 'missing',
    notices: { added: [], removed: [], modified: [] }
  };
  const licenseEntry = treeRecords(checkoutReal, commit, ['LICENSE'])[0];
  if (licenseEntry) {
    attribution.license = sha256(gitBlob(checkoutReal, licenseEntry.object)) ===
      inventory.sources[0].license.sha256 ? 'unchanged' : 'modified';
  }
  const noticeEntries = treeRecords(checkoutReal, commit, ['NOTICE', 'NOTICE.*']);
  const currentNotices = new Map(noticeEntries.map((entry) => [
    entry.path,
    sha256(gitBlob(checkoutReal, entry.object))
  ]));
  const baselineNotices = new Map(inventory.sources[0].notices.map((notice) => [
    notice.path,
    notice.sha256
  ]));
  attribution.notices = compareFileMaps(baselineNotices, currentNotices);
  const hasDrift = [primary.added, primary.removed, primary.modified,
    overlay.missing, overlay.mismatched, external.missing, external.modified,
    attribution.notices.added, attribution.notices.removed, attribution.notices.modified]
    .some((values) => values.length > 0);
  const attributionDrift = attribution.license !== 'unchanged';
  return {
    ok: !hasDrift && !attributionDrift,
    checkout: path.relative(root, checkoutReal).split(path.sep).join('/') || '.',
    head: commit,
    pinned_commit: DEFAULT_CONFIG.primary.commit,
    primary,
    local_overlay: overlay,
    external_dependencies: external,
    attribution
  };
}

function parseFrontmatter(markdown) {
  const match = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(markdown.replace(/\r\n/g, '\n'));
  assert(match, 'SKILL.md must begin with YAML frontmatter');
  const values = {};
  for (const line of match[1].split('\n')) {
    const field = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    assert(field, `unsupported multiline or malformed frontmatter: ${line}`);
    assert(FRONTMATTER_FIELDS.has(field[1]), `unsupported frontmatter field: ${field[1]}`);
    assert(!(field[1] in values), `duplicate frontmatter field: ${field[1]}`);
    values[field[1]] = field[2].trim();
  }
  assert(/^[a-z0-9][a-z0-9-]*$/.test(values.name || ''), 'frontmatter name is invalid');
  assert(typeof values.description === 'string' && values.description.length > 0,
    'frontmatter description is required');
  return values;
}

function markdownTableColumns(line) {
  let delimiters = 0;
  for (let index = 0; index < line.length; index += 1) {
    if (line[index] !== '|') continue;
    let escapes = 0;
    for (let cursor = index - 1; cursor >= 0 && line[cursor] === '\\'; cursor -= 1) {
      escapes += 1;
    }
    if (escapes % 2 === 0) delimiters += 1;
  }
  return delimiters - 1;
}

function validateMarkdownTables(markdown, relative) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  for (let index = 0; index < lines.length - 1; index += 1) {
    if (!/^\s*\|.*\|\s*$/.test(lines[index]) ||
        !/^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/.test(lines[index + 1])) continue;
    const columns = markdownTableColumns(lines[index]);
    assert(markdownTableColumns(lines[index + 1]) === columns,
      `${relative}:${index + 2}: Markdown table separator count mismatch`);
    let row = index + 2;
    while (row < lines.length && /^\s*\|.*\|\s*$/.test(lines[row])) {
      assert(markdownTableColumns(lines[row]) === columns,
        `${relative}:${row + 1}: Markdown table column count mismatch`);
      row += 1;
    }
  }
}

function candidateTree(root, relative) {
  const directory = containedPath(root, relative, { label: 'candidate path', type: 'directory' });
  const files = [];
  function visit(current, prefix) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const childRelative = prefix ? `${prefix}/${entry.name}` : entry.name;
      const absolute = path.join(current, entry.name);
      assert(!entry.isSymbolicLink(), `candidate tree contains symlink: ${childRelative}`);
      if (entry.isDirectory()) visit(absolute, childRelative);
      else {
        assert(entry.isFile(), `candidate tree contains non-regular file: ${childRelative}`);
        files.push(childRelative);
      }
    }
  }
  visit(directory, '');
  files.sort(BYTEWISE);
  const bytes = new Map(files.map((file) => [
    file,
    captureContainedRegularFile(root, `${relative}/${file}`,
      'candidate tree file').bytes
  ]));
  return { bytes, directory, files, relative, root };
}

function physicalDirectoryState(root, relative, label) {
  const absolute = path.join(root, ...relative.split('/'));
  const stat = lstatIfPresent(absolute);
  if (!stat) return { exists: false, populated: false };
  assert(stat.isDirectory() && !stat.isSymbolicLink(),
    `${label} must be a real directory: ${relative}`);
  const directory = containedPath(root, relative, { label, type: 'directory' });
  let populated = false;
  const visit = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const child = path.join(current, entry.name);
      assert(!entry.isSymbolicLink(), `${label} contains a symlink: ${child}`);
      if (entry.isDirectory()) visit(child);
      else {
        assert(entry.isFile(), `${label} contains a non-regular entry: ${child}`);
        populated = true;
      }
    }
  };
  visit(directory);
  return { exists: true, populated };
}

function candidateFileBytes(tree, file) {
  const bytes = tree.bytes?.get(file);
  assert(Buffer.isBuffer(bytes), `candidate snapshot is missing file bytes: ${file}`);
  return bytes;
}

function candidateTreeDigest(tree) {
  return sha256(Buffer.concat(tree.files.flatMap((file, index) => [
    Buffer.from(`${file}\0`),
    candidateFileBytes(tree, file),
    Buffer.from('\0')
  ])));
}

function trustedCoreResourceFiles(root, tree, target, options = {}) {
  const candidateMatch = /^migration\/candidates\/([a-z0-9][a-z0-9-]*)$/.exec(
    tree.relative
  );
  const liveMatch = /^plugin\/sd0x-dev-flow-codex\/skills\/([a-z0-9][a-z0-9-]*)$/.exec(
    tree.relative
  );
  if ((!candidateMatch && !liveMatch) ||
      (candidateMatch || liveMatch)[1] !== target) return new Set();
  const trusted = new Set();
  for (const file of tree.files) {
    if (['SKILL.md', 'migration-contract.json'].includes(file)) continue;
    let baseBytes = null;
    if (candidateMatch) {
      const relative = `plugin/sd0x-dev-flow-codex/skills/${target}/${file}`;
      const absolute = path.join(root, ...relative.split('/'));
      const stat = lstatIfPresent(absolute);
      if (stat?.isFile() && !stat.isSymbolicLink()) {
        baseBytes = captureContainedRegularFile(
          root, relative, 'trusted core candidate resource'
        ).bytes;
      }
    } else {
      try {
        baseBytes = runGit(root, [
          'show', `HEAD:plugin/sd0x-dev-flow-codex/skills/${target}/${file}`
        ], null);
      } catch {
        baseBytes = null;
      }
      const runtimeEntrypoint = file.startsWith('scripts/')
        ? `${target}/${file.slice('scripts/'.length)}`
        : null;
      if (options.allowMoveWindowRuntime === true && runtimeEntrypoint &&
          Object.hasOwn(RUNTIME_ENTRYPOINTS, runtimeEntrypoint) &&
          RUNTIME_ENTRYPOINTS[runtimeEntrypoint] === `skills/${target}/${file}`) {
        baseBytes = candidateFileBytes(tree, file);
      }
    }
    if (Buffer.isBuffer(baseBytes) &&
        candidateFileBytes(tree, file).equals(baseBytes)) {
      trusted.add(file);
    }
  }
  return trusted;
}

function localReferences(markdown) {
  const references = [];
  const linkPattern = /\[[^\]]*\]\(([^)]+)\)/g;
  for (const match of markdown.matchAll(linkPattern)) {
    const target = match[1].trim().split(/\s+/)[0].replace(/^<|>$/g, '');
    if (!target || /^(?:https?:|mailto:|#)/.test(target)) continue;
    references.push(target.split('#')[0]);
  }
  const resourcePattern = /`((?:references|scripts|assets|templates)\/[A-Za-z0-9._/-]+)`/g;
  for (const match of markdown.matchAll(resourcePattern)) references.push(match[1]);
  return sortedUnique(references.filter(Boolean));
}

function validateProcessNamespaces(code, current) {
  code = maskJavaScriptStrings(code);
  assert(!/\b(?:globalThis|global)\b/.test(code),
    `${current}: global namespace access cannot be audited`);
  const allowed = new Set([
    'arch', 'argv', 'argv0', 'config', 'cpuUsage', 'cwd', 'debugPort', 'emitWarning',
    'env', 'execArgv', 'execPath', 'exitCode', 'features', 'hrtime', 'memoryUsage',
    'kill', 'moduleLoadList', 'nextTick', 'off', 'on', 'once', 'pid', 'platform', 'ppid',
    'release', 'resourceUsage', 'stderr', 'stdin', 'stdout', 'title', 'uptime',
    'version', 'versions'
  ]);
  const residual = code.replace(/\bprocess\s*\.\s*([A-Za-z_$][\w$]*)/g,
    (match, member) => {
      assert(allowed.has(member),
        `${current}: unsupported process member cannot be audited: ${member}`);
      return '';
    });
  assert(!/\bprocess\b/.test(residual),
    `${current}: process namespace must only use direct audited member access`);
  const killMembers = [...code.matchAll(/\bprocess\s*\.\s*kill\b/g)];
  const killCalls = [...code.matchAll(/\bprocess\s*\.\s*kill\s*\(([^)]*)\)/g)];
  assert(killMembers.length === killCalls.length,
    `${current}: process.kill is limited to direct signal-0 calls`);
  for (const match of killCalls) {
    assert(/^\s*[A-Za-z_$][\w$]*\s*,\s*0\s*$/.test(match[1]),
      `${current}: process.kill is limited to an identifier PID and signal 0`);
  }
  const normalizedEnvironmentCode = code
    .replace(/\bprocess\s*\.\s*env\b/g, 'process.env')
    .replace(/process\.env\s*\.\s*([A-Za-z_$][\w$]*)/g, 'process.env.$1');
  for (const match of normalizedEnvironmentCode.matchAll(/\bprocess\.env\b/g)) {
    const suffix = normalizedEnvironmentCode.slice(match.index + match[0].length);
    assert(/^\s*\.\s*[A-Za-z_$][\w$]*/.test(suffix),
      `${current}: process.env is limited to direct property reads`);
  }
  assert(!hasProcessEnvironmentLoopTarget(normalizedEnvironmentCode),
    `${current}: candidate contains unsupported environment mutation`);
  assert(!ENVIRONMENT_MUTATION_PATTERN.test(normalizedEnvironmentCode),
    `${current}: candidate contains unsupported environment mutation`);
}

function validateSensitiveModuleNamespaces(code, current) {
  const capabilityCode = maskJavaScriptStringsForCapabilities(code);
  for (const moduleName of ['inspector', 'sqlite']) {
    const modulePattern = `(?:node:)?${moduleName}`;
    assert(!hasQuotedSensitiveNamedBinding(code, moduleName),
      `${current}: sensitive module quoted names cannot be audited`);
    assert(!new RegExp(
      `\\bimport\\s+[A-Za-z_$][\\w$]*(?:\\s*,\\s*(?:\\*\\s+as\\s+[A-Za-z_$][\\w$]*|\\{[^}]*\\}))?\\s+from\\s+['"]${modulePattern}['"]`
    ).test(capabilityCode), `${current}: sensitive module default imports cannot be audited`);
    assert(!new RegExp(
      `\\bimport\\s*\\{[^}]*\\bdefault\\b[^}]*\\}\\s*from\\s*['"]${modulePattern}['"]`
    ).test(capabilityCode), `${current}: sensitive module default imports cannot be audited`);
    assert(!new RegExp(
      `\\bexport\\s+(?:\\*(?:\\s+as\\s+[A-Za-z_$][\\w$]*)?|\\{[^}]*\\})\\s*from\\s*['"]${modulePattern}['"]`
    ).test(capabilityCode), `${current}: sensitive module re-exports cannot be audited`);
    assert(!new RegExp(
      `\\bimport\\s*\\(\\s*['"]${modulePattern}['"]\\s*\\)`
    ).test(capabilityCode), `${current}: sensitive module dynamic imports cannot be audited`);
    const sensitiveRequire = new RegExp(
      `\\brequire\\(\\s*['"]${modulePattern}['"]\\s*\\)`, 'g'
    );
    const destructuringRequireIndices = new Set(
      sensitiveDestructuringRecords(code, moduleName).map((record) => record.requireIndex)
    );
    for (const match of capabilityCode.matchAll(sensitiveRequire)) {
      const prefix = code.slice(0, match.index);
      const suffix = code.slice(match.index + match[0].length);
      const directMember = /^\s*(?:(?:\?\.\s*|\.\s*)[A-Za-z_$][\w$]*|(?:\?\.\s*)?\[\s*['"][^'"]+['"]\s*\])/.test(suffix);
      const bareImport = /^\s*;/.test(suffix) &&
        /(?:^|[;{}\n])\s*$/.test(prefix);
      const chainedAssignment =
        /\b[A-Za-z_$][\w$]*\s*(?:\|\|=|&&=|\?\?=|=)\s*\(*\s*[A-Za-z_$][\w$]*\s*(?:\|\|=|&&=|\?\?=|=)\s*$/.test(prefix);
      const directAssignment =
        /(?:^|[=();,{}\n])\s*(?:(?:const|let|var)\s+)?[A-Za-z_$][\w$]*\s*(?:\|\|=|&&=|\?\?=|=)\s*$/.test(prefix) &&
        /^\s*(?:\)\s*)*(?:[;,\n]|$)/.test(suffix);
      const directDestructuring = destructuringRequireIndices.has(match.index) &&
        /^\s*(?:\)\s*)*(?:[;,\n]|$)/.test(suffix);
      assert(!chainedAssignment &&
        (directMember || bareImport || directAssignment || directDestructuring),
        `${current}: sensitive module require shape cannot be audited`);
    }
    const bindings = [
      ...capabilityCode.matchAll(new RegExp(
        `(?:^|[=();,{}\\n])\\s*(?:(?:const|let|var)\\s+)?([A-Za-z_$][\\w$]*)\\s*(?:\\|\\|=|&&=|\\?\\?=|=)\\s*require\\(\\s*['"]${modulePattern}['"]\\s*\\)`,
        'gm'
      )),
      ...capabilityCode.matchAll(new RegExp(
        `\\bimport\\s+\\*\\s+as\\s+([A-Za-z_$][\\w$]*)\\s+from\\s+['"]${modulePattern}['"]`,
        'g'
      ))
    ].map((match) => match[1]);
    assert(!new RegExp(
      `\\{[^}]*\\.\\.\\.[^}]*\\}\\s*=\\s*require\\(\\s*['"]${modulePattern}['"]\\s*\\)|=\\s*\\{[^}]*\\.\\.\\.\\s*require\\(\\s*['"]${modulePattern}['"]\\s*\\)[^}]*\\}`
    ).test(capabilityCode), `${current}: sensitive module namespace copies cannot be audited`);
    for (const binding of sortedUnique(bindings)) {
      const escaped = binding.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      let residual = code
        .replace(new RegExp(
          `((?:^|[=();,{}\\n])\\s*(?:(?:const|let|var)\\s+)?)${escaped}\\s*(?:\\|\\|=|&&=|\\?\\?=|=)\\s*require\\(\\s*['"]${modulePattern}['"]\\s*\\)`,
          'gm'
        ), '$1')
        .replace(new RegExp(
          `\\bimport\\s+\\*\\s+as\\s+${escaped}\\s+from\\s+['"]${modulePattern}['"]`,
          'g'
        ), '')
        .replace(new RegExp(
          `\\b${escaped}\\s*(?:(?:\\?\\.\\s*|\\.\\s*)[A-Za-z_$][\\w$]*|(?:\\?\\.\\s*)?\\[\\s*['"][^'"]+['"]\\s*\\])`,
          'g'
        ), '');
      residual = maskJavaScriptStrings(residual);
      assert(!new RegExp(`\\b${escaped}\\b`).test(residual),
        `${current}: sensitive module namespace must only appear in direct audited member access`);
    }
  }
}

function hasProcessEnvironmentLoopTarget(code) {
  const splitTopLevel = (value, separator) => {
    const parts = [];
    let start = 0;
    const stack = [];
    for (let index = 0; index < value.length; index += 1) {
      const character = value[index];
      if ('([{'.includes(character)) stack.push(character);
      else if (')]}'.includes(character)) stack.pop();
      else if (character === separator && stack.length === 0) {
        parts.push(value.slice(start, index));
        start = index + 1;
      }
    }
    parts.push(value.slice(start));
    return parts;
  };
  const topLevelIndex = (value, separator) => {
    const stack = [];
    for (let index = 0; index < value.length; index += 1) {
      const character = value[index];
      if ('([{'.includes(character)) stack.push(character);
      else if (')]}'.includes(character)) stack.pop();
      else if (character === separator && stack.length === 0) return index;
    }
    return -1;
  };
  const targetMutatesEnvironment = (rawPattern) => {
    let pattern = rawPattern.trim().replace(/^\.\.\./, '').trim();
    while (pattern.startsWith('(') && pattern.endsWith(')')) {
      pattern = pattern.slice(1, -1).trim();
    }
    if (pattern.startsWith('[') && pattern.endsWith(']')) {
      return splitTopLevel(pattern.slice(1, -1), ',').some(targetMutatesEnvironment);
    }
    if (pattern.startsWith('{') && pattern.endsWith('}')) {
      return splitTopLevel(pattern.slice(1, -1), ',').some((property) => {
        const colon = topLevelIndex(property, ':');
        return targetMutatesEnvironment(colon >= 0 ? property.slice(colon + 1) : property);
      });
    }
    const assignment = topLevelIndex(pattern, '=');
    if (assignment >= 0) pattern = pattern.slice(0, assignment).trim();
    return /\bprocess\.env\.[A-Za-z_$][\w$]*\b/.test(pattern);
  };
  for (const match of code.matchAll(/\bfor\s+(?:await\s+)?\(/g)) {
    const start = match.index + match[0].lastIndexOf('(') + 1;
    let parentheses = 0;
    let brackets = 0;
    let braces = 0;
    let header = '';
    for (let index = start; index < code.length; index += 1) {
      const character = code[index];
      if (character === '(') parentheses += 1;
      else if (character === ')' && parentheses === 0 && brackets === 0 && braces === 0) break;
      else if (character === ')') parentheses -= 1;
      else if (character === '[') brackets += 1;
      else if (character === ']') brackets -= 1;
      else if (character === '{') braces += 1;
      else if (character === '}') braces -= 1;
      if (parentheses === 0 && brackets === 0 && braces === 0 && character === ';') break;
      if (parentheses === 0 && brackets === 0 && braces === 0) {
        const separator = /^(?:in|of)\b/.exec(code.slice(index));
        if (separator) {
          return targetMutatesEnvironment(header);
        }
      }
      header += character;
    }
  }
  return false;
}

function hasDynamicMemberAccess(code, isModule, probeBudget) {
  const receiver = /(?:\)|\]|[A-Za-z_$][\w$]*|['"][^'"\n]*['"])\s*(?:\?\.)?\s*$/;
  for (let index = 0; index < code.length; index += 1) {
    const prefix = code.slice(0, index);
    if (code[index] !== '[' || !receiver.test(prefix) ||
        isJavaScriptArrayLiteral(code, index, isModule, probeBudget)) continue;
    const end = matchingJavaScriptDelimiter(code, index);
    if (end < 0 || !isStaticJavaScriptMemberKey(code.slice(index + 1, end))) return true;
    index = end;
  }
  return false;
}

function matchingJavaScriptDelimiter(code, start) {
  const pairs = { '(': ')', '[': ']', '{': '}' };
  if (!pairs[code[start]]) return -1;
  const stack = [code[start]];
  let quote = null;
  for (let index = start + 1; index < code.length; index += 1) {
    const character = code[index];
    if (quote) {
      if (character === '\\') index += 1;
      else if (character === quote) quote = null;
      continue;
    }
    if (character === "'" || character === '"') {
      quote = character;
    } else if (pairs[character]) {
      stack.push(character);
    } else if (Object.values(pairs).includes(character)) {
      if (pairs[stack.pop()] !== character) return -1;
      if (stack.length === 0) return index;
    }
  }
  return -1;
}

function isStaticJavaScriptMemberKey(rawKey) {
  let key = rawKey.trim();
  while (key.startsWith('(')) {
    const end = matchingJavaScriptDelimiter(key, 0);
    if (end !== key.length - 1) break;
    key = key.slice(1, -1).trim();
  }
  const stringLiteral = /^(?:"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*')$/;
  const numericLiteral = /^[+-]?(?:0[xX][0-9a-fA-F]+|0[bB][01]+|0[oO][0-7]+|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)(?:n)?$/;
  return stringLiteral.test(key) || numericLiteral.test(key);
}

const javascriptArrayProbeCache = new Map();

function isJavaScriptArrayLiteral(code, start, isModule, probeBudget) {
  const end = matchingJavaScriptDelimiter(code, start);
  if (end < 0) return false;
  const sourceKey = `${isModule ? 'module' : 'commonjs'}:${sha256(code)}`;
  let sourceCache = javascriptArrayProbeCache.get(sourceKey);
  if (!sourceCache) {
    if (javascriptArrayProbeCache.size >= MAX_JAVASCRIPT_PROBE_SOURCES) {
      javascriptArrayProbeCache.delete(javascriptArrayProbeCache.keys().next().value);
    }
    sourceCache = new Map();
    javascriptArrayProbeCache.set(sourceKey, sourceCache);
  }
  if (sourceCache.has(start)) return sourceCache.get(start);
  assert(sourceCache.size < MAX_JAVASCRIPT_ARRAY_PROBES,
    `JavaScript source requires more than ${MAX_JAVASCRIPT_ARRAY_PROBES} array/member parser probes`);
  assert(probeBudget.used < MAX_JAVASCRIPT_ARRAY_PROBES_PER_AUDIT,
    `candidate requires more than ${MAX_JAVASCRIPT_ARRAY_PROBES_PER_AUDIT} total array/member parser probes`);
  probeBudget.used += 1;
  const probe = `${code.slice(0, start + 1)}...[]${code.slice(end)}`;
  let result = true;
  try {
    if (isModule) {
      execFileSync(process.execPath, ['--check', '--input-type=module', '-'], {
        env: { ...process.env, NODE_OPTIONS: '', NODE_PATH: '' },
        input: probe,
        stdio: 'pipe'
      });
    } else {
      compileFunction(probe);
    }
  } catch {
    result = false;
  }
  sourceCache.set(start, result);
  return result;
}

function stripJavaScriptComments(code, current) {
  let output = '';
  let quote = null;
  for (let index = 0; index < code.length; index += 1) {
    const character = code[index];
    const next = code[index + 1];
    if (quote) {
      output += character;
      if (character === '\\') {
        if (next !== undefined) output += code[++index];
      } else if (character === quote) {
        quote = null;
      }
      continue;
    }
    if (character === "'" || character === '"') {
      quote = character;
      output += character;
      continue;
    }
    if (character === '/' && next === '/') {
      while (index < code.length && !/[\n\r\u2028\u2029]/.test(code[index])) index += 1;
      if (code[index] === '\r' && code[index + 1] === '\n') index += 1;
      output += '\n';
      continue;
    }
    if (character === '/' && next === '*') {
      index += 2;
      while (index < code.length && !(code[index] === '*' && code[index + 1] === '/')) {
        if (/[\n\r\u2028\u2029]/.test(code[index])) {
          if (code[index] === '\r' && code[index + 1] === '\n') index += 1;
          output += '\n';
        }
        index += 1;
      }
      index += 1;
      output += ' ';
      continue;
    }
    assert(character !== '/',
      `${current}: JavaScript slash expressions cannot be audited; avoid regex literals and division`);
    assert(!(character === '\\' && next === 'u'),
      `${current}: escaped JavaScript identifiers cannot be audited`);
    if (/[\r\u2028\u2029]/.test(character)) {
      if (character === '\r' && next === '\n') index += 1;
      output += '\n';
    } else {
      output += character;
    }
  }
  return output;
}

function validateComputedPropertyEscapes(code, current) {
  for (let index = 0; index < code.length; index += 1) {
    if (code[index] !== '[') continue;
    const prefix = code.slice(0, index);
    if (/(?:^|=>|\.\.\.|&&|\|\||\?\?|[=(:,;!?{\[+*/%&|^~<>-])\s*$/.test(prefix) ||
        /\b(?:const|let|var|return|yield)\s*$/.test(prefix)) continue;
    let depth = 1;
    let quote = null;
    for (let cursor = index + 1; cursor < code.length; cursor += 1) {
      const character = code[cursor];
      if (quote) {
        if (character === '\\') {
          throw new Error(`${current}: escaped JavaScript property keys cannot be audited`);
        }
        if (character === quote) quote = null;
        continue;
      }
      if (character === "'" || character === '"') quote = character;
      else if (character === '[') depth += 1;
      else if (character === ']' && --depth === 0) {
        index = cursor;
        break;
      }
    }
  }
}

function maskJavaScriptStrings(code) {
  let output = '';
  let quote = null;
  for (let index = 0; index < code.length; index += 1) {
    const character = code[index];
    if (quote) {
      if (character === '\\') {
        output += ' ';
        if (code[index + 1] !== undefined) output += code[++index] === '\n' ? '\n' : ' ';
      } else if (character === quote) {
        quote = null;
        output += ' ';
      } else {
        output += character === '\n' ? '\n' : ' ';
      }
      continue;
    }
    if (character === "'" || character === '"') {
      quote = character;
      output += ' ';
    } else {
      output += character;
    }
  }
  return output;
}

function javascriptBraceDepthAt(code, limit) {
  let depth = 0;
  for (let index = 0; index < limit; index += 1) {
    if (code[index] === '{') depth += 1;
    else if (code[index] === '}') depth -= 1;
  }
  return depth;
}

function maskJavaScriptStringsForCapabilities(code) {
  let output = '';
  for (let index = 0; index < code.length; index += 1) {
    const quote = code[index];
    if (quote !== "'" && quote !== '"') {
      output += code[index];
      continue;
    }
    const start = index;
    let value = '';
    for (index += 1; index < code.length; index += 1) {
      if (code[index] === '\\') {
        value += code[index];
        if (code[index + 1] !== undefined) value += code[++index];
      } else if (code[index] === quote) {
        break;
      } else {
        value += code[index];
      }
    }
    const literal = code.slice(start, index + 1);
    const prefix = output;
    const suffix = code.slice(index + 1);
    const moduleSpecifier = value.length > 0 &&
      /(?:\brequire\s*\(\s*|\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)$/.test(prefix);
    const staticCapabilityKey = /^(?:open|DatabaseSync|call|apply|bind|_load)$/.test(value) &&
      /\[\s*\(*\s*$/.test(prefix) && /^\s*\)*\s*\]/.test(suffix);
    if (moduleSpecifier || staticCapabilityKey) {
      output += literal;
    } else {
      output += literal.replace(/[^\n]/g, ' ');
    }
  }
  return output;
}

function maskJavaScriptStringsForSyntaxTokens(code, isModule, probeBudget) {
  let output = '';
  for (let index = 0; index < code.length; index += 1) {
    const quote = code[index];
    if (quote !== "'" && quote !== '"') {
      output += code[index];
      continue;
    }
    const start = index;
    let value = '';
    for (index += 1; index < code.length; index += 1) {
      if (code[index] === '\\') {
        value += code[index];
        if (code[index + 1] !== undefined) value += code[++index];
      } else if (code[index] === quote) {
        break;
      } else {
        value += code[index];
      }
    }
    const literal = code.slice(start, index + 1);
    const prefix = output;
    const suffix = code.slice(index + 1);
    const bracketStart = prefix.lastIndexOf('[');
    const bracketLiteral = /\[\s*\(*\s*$/.test(prefix) && /^\s*\)*\s*\]/.test(suffix);
    const syntaxToken = /^(?:require|import)$/.test(value) &&
      bracketLiteral && bracketStart >= 0 &&
      !isJavaScriptArrayLiteral(code, bracketStart, isModule, probeBudget);
    output += syntaxToken ? literal : literal.replace(/[^\n]/g, ' ');
  }
  return output;
}

function maskJavaScriptStringsPreservingComments(code) {
  let output = '';
  for (let index = 0; index < code.length; index += 1) {
    const character = code[index];
    const next = code[index + 1];
    if (character === '/' && next === '/') {
      const start = index;
      while (index < code.length && !/[\n\r\u2028\u2029]/.test(code[index])) index += 1;
      const comment = code.slice(start, index);
      output += comment.slice(0, 2) + comment.slice(2).replace(/[^\n]/g, ' ');
      if (index < code.length) output += code[index];
      continue;
    }
    if (character === '/' && next === '*') {
      const start = index;
      index += 2;
      while (index < code.length && !(code[index] === '*' && code[index + 1] === '/')) {
        index += 1;
      }
      if (index < code.length) index += 1;
      const comment = code.slice(start, index + 1);
      output += comment.length >= 4
        ? comment.slice(0, 2) + comment.slice(2, -2).replace(/[^\n]/g, ' ') + comment.slice(-2)
        : comment;
      continue;
    }
    if (character !== "'" && character !== '"') {
      output += character;
      continue;
    }
    const start = index;
    for (index += 1; index < code.length; index += 1) {
      if (code[index] === '\\') index += 1;
      else if (code[index] === character) break;
    }
    output += code.slice(start, index + 1).replace(/[^\n]/g, ' ');
  }
  return output;
}

function hasEscapedQuotedPropertyKey(code, isModule, probeBudget) {
  for (let index = 0; index < code.length; index += 1) {
    const quote = code[index];
    if (quote !== "'" && quote !== '"') continue;
    const start = index;
    let escaped = false;
    for (index += 1; index < code.length; index += 1) {
      if (code[index] === '\\') {
        escaped = true;
        index += 1;
      } else if (code[index] === quote) {
        break;
      }
    }
    if (!escaped) continue;
    const prefix = code.slice(0, start);
    const suffix = code.slice(index + 1);
    const bracketStart = prefix.lastIndexOf('[');
    const bracketLiteral = /\[\s*$/.test(prefix) && /^\s*\]/.test(suffix);
    const computedKey = bracketLiteral && bracketStart >= 0 &&
      !isJavaScriptArrayLiteral(code, bracketStart, isModule, probeBudget);
    const objectKey = /(?:^|[{,])\s*$/.test(prefix) && /^\s*:/.test(suffix);
    const braceStart = prefix.lastIndexOf('{');
    const declarationPrefix = braceStart >= 0 ? prefix.slice(0, braceStart) : '';
    const importExportName = braceStart >= 0 &&
      /\b(?:import|export)\s*$/.test(declarationPrefix) && /^[^}]*\}/.test(suffix);
    if (computedKey || objectKey || importExportName) return true;
  }
  return false;
}

function splitTopLevelJavaScriptItems(value) {
  const masked = maskJavaScriptStrings(value);
  const items = [];
  const stack = [];
  let start = 0;
  for (let index = 0; index < masked.length; index += 1) {
    const character = masked[index];
    if ('([{'.includes(character)) stack.push(character);
    else if (')]}'.includes(character)) stack.pop();
    else if (character === ',' && stack.length === 0) {
      items.push(value.slice(start, index));
      start = index + 1;
    }
  }
  items.push(value.slice(start));
  return items;
}

function sensitiveNamedBindingBodies(code, moduleName) {
  const records = sensitiveDestructuringRecords(code, moduleName);
  const modulePattern = `(?:node:)?${moduleName}`;
  const capabilityCode = maskJavaScriptStringsForCapabilities(code);
  const imports = [];
  for (const match of capabilityCode.matchAll(new RegExp(
    `\\bimport\\s*\\{([^}]*)\\}\\s*from\\s*['"]${modulePattern}['"]`, 'g'
  ))) {
    const bodyOffset = match[0].indexOf(match[1]);
    imports.push(code.slice(match.index + bodyOffset,
      match.index + bodyOffset + match[1].length));
  }
  return {
    destructuring: records.map((record) => record.body),
    imports
  };
}

function sensitiveDestructuringRecords(code, moduleName) {
  const modulePattern = `(?:node:)?${moduleName}`;
  const masked = maskJavaScriptStrings(code);
  const capabilityCode = maskJavaScriptStringsForCapabilities(code);
  const records = [];
  const requirePattern = new RegExp(
    `\\brequire\\(\\s*['"]${modulePattern}['"]\\s*\\)`, 'g'
  );
  for (const match of capabilityCode.matchAll(requirePattern)) {
    let cursor = match.index - 1;
    while (cursor >= 0 && /\s/.test(masked[cursor])) cursor -= 1;
    while (cursor >= 0 && masked[cursor] === '(') {
      cursor -= 1;
      while (cursor >= 0 && /\s/.test(masked[cursor])) cursor -= 1;
    }
    if (masked[cursor] !== '=') continue;
    cursor -= 1;
    while (cursor >= 0 && /\s/.test(masked[cursor])) cursor -= 1;
    if (masked[cursor] !== '}') continue;
    const close = cursor;
    let depth = 1;
    for (cursor -= 1; cursor >= 0; cursor -= 1) {
      if (masked[cursor] === '}') depth += 1;
      else if (masked[cursor] === '{' && --depth === 0) {
        records.push({ body: code.slice(cursor + 1, close), requireIndex: match.index });
        break;
      }
    }
  }
  return records;
}

function sensitiveNamedBindings(code, moduleName, propertyName) {
  const bodies = sensitiveNamedBindingBodies(code, moduleName);
  const escapedProperty = propertyName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const identifier = '([A-Za-z_$][\\w$]*)';
  const bindings = [];
  for (const body of bodies.destructuring) {
    for (const item of splitTopLevelJavaScriptItems(body)) {
      const match = new RegExp(
        `^\\s*${escapedProperty}(?:\\s*:\\s*${identifier})?(?=\\s*(?:=|$))`
      ).exec(maskJavaScriptStrings(item));
      if (match) bindings.push(match[1] || propertyName);
    }
  }
  for (const body of bodies.imports) {
    for (const item of splitTopLevelJavaScriptItems(body)) {
      const match = new RegExp(
        `^\\s*${escapedProperty}(?:\\s+as\\s+${identifier})?\\s*$`
      ).exec(maskJavaScriptStrings(item));
      if (match) bindings.push(match[1] || propertyName);
    }
  }
  return bindings;
}

function hasQuotedSensitiveNamedBinding(code, moduleName) {
  const bodies = sensitiveNamedBindingBodies(code, moduleName);
  return [...bodies.destructuring, ...bodies.imports].some((body) =>
    splitTopLevelJavaScriptItems(body).some((item) => /^\s*['"]/.test(item))
  );
}

function validateNode18SyntaxBaseline(code, current) {
  assert(!/(?:^|[;{}(\n])\s*(?:await\s+)?using\s+[A-Za-z_$][\w$]*\s*(?:=|\bof\b)/m.test(code),
    `${current}: syntax is newer than the Node 18 ES2022 baseline`);
  const stringLiteral = String.raw`(?:"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*')`;
  const declarationPrefix = String.raw`(?:(?:${stringLiteral})|[^;'"])*?`;
  const importAttributes = [
    new RegExp(`\\bimport\\s+${stringLiteral}\\s+with\\s*\\{`),
    new RegExp(`\\bimport\\s+${declarationPrefix}\\bfrom\\s+${stringLiteral}\\s+with\\s*\\{`),
    new RegExp(`\\bexport\\s+${declarationPrefix}\\bfrom\\s+${stringLiteral}\\s+with\\s*\\{`)
  ];
  assert(!importAttributes.some((pattern) => pattern.test(code)),
    `${current}: import attributes are newer than the Node 18 ES2022 baseline`);
  const keywordCode = maskJavaScriptStrings(code);
  assert(!/\bimport\s+source\s+[A-Za-z_$][\w$]*\s+from\b|\bimport\s+defer\s+\*\s+as\b|\bimport\s*\.\s*source\b/.test(keywordCode),
    `${current}: import phases are newer than the Node 18 ES2022 baseline`);
}

function validateCandidateResources(tree, trustedFiles = new Set()) {
  const fileSet = new Set(tree.files);
  const javascriptProbeBudget = { used: 0 };
  const javascriptFiles = tree.files.filter((file) => /\.(?:js|cjs|mjs)$/.test(file));
  assert(javascriptFiles.length <= MAX_JAVASCRIPT_FILES_PER_CANDIDATE,
    `candidate contains more than ${MAX_JAVASCRIPT_FILES_PER_CANDIDATE} JavaScript files`);
  const javascriptBytes = javascriptFiles.reduce((total, file) =>
    total + candidateFileBytes(tree, file).length, 0);
  assert(javascriptBytes <= MAX_JAVASCRIPT_BYTES_PER_CANDIDATE,
    `candidate contains more than ${MAX_JAVASCRIPT_BYTES_PER_CANDIDATE} total JavaScript bytes`);
  assert(!tree.files.some((file) => path.posix.basename(file) === 'package.json'),
    'candidate package metadata is unsupported because it changes runtime module resolution');
  const reachable = new Set([
    'SKILL.md',
    'migration-contract.json',
    ...trustedFiles
  ]);
  const queue = ['SKILL.md'];
  while (queue.length > 0) {
    const current = queue.shift();
    if (current.endsWith('.md')) {
      const markdown = candidateFileBytes(tree, current).toString('utf8');
      for (const reference of localReferences(markdown)) {
        assert(!path.posix.isAbsolute(reference),
          `${current}: local reference escapes candidate: ${reference}`);
        let resolved = path.posix.normalize(path.posix.join(path.posix.dirname(current), reference));
        if (!fileSet.has(resolved) && /^(?:references|scripts|assets|templates)\//.test(reference)) {
          resolved = path.posix.normalize(reference);
        }
        assert(resolved !== '..' && !resolved.startsWith('../') && !path.posix.isAbsolute(resolved),
          `${current}: local reference escapes candidate: ${reference}`);
        assert(fileSet.has(resolved), `${current}: local reference is missing: ${reference}`);
        if (!reachable.has(resolved)) {
          reachable.add(resolved);
          queue.push(resolved);
        }
      }
    }
    if (/\.(?:js|cjs|mjs)$/.test(current)) {
      const code = candidateFileBytes(tree, current).toString('utf8');
      try {
        execFileSync(process.execPath, [
          '--check', `--input-type=${current.endsWith('.mjs') ? 'module' : 'commonjs'}`, '-'
        ], {
          env: { ...process.env, NODE_OPTIONS: '', NODE_PATH: '' },
          input: code,
          stdio: 'pipe'
        });
      } catch (error) {
        const detail = String(error.stderr || error.message || '').trim().split('\n')[0];
        throw new Error(`${current}: JavaScript syntax check failed${detail ? `: ${detail}` : ''}`);
      }
      assert(!code.includes('`'),
        `${current}: template-literal code cannot be audited`);
      assert(!/\\\r?\n/.test(code),
        `${current}: JavaScript backslash line continuations cannot be audited`);
      const commentedSyntaxCode = maskJavaScriptStringsPreservingComments(code);
      const lexicalCode = stripJavaScriptComments(code, current);
      const isModule = current.endsWith('.mjs');
      const syntaxTokenCode = maskJavaScriptStringsForSyntaxTokens(
        lexicalCode, isModule, javascriptProbeBudget
      );
      const executableCode = maskJavaScriptStrings(lexicalCode);
      const moduleCode = maskJavaScriptStringsForCapabilities(lexicalCode);
      assert(!/\\(?:x[0-9a-fA-F]{2}|u(?:\{[0-9a-fA-F]+\}|[0-9a-fA-F]{4}))/.test(executableCode),
        `${current}: escaped JavaScript identifiers cannot be audited`);
      assert(!hasEscapedQuotedPropertyKey(lexicalCode, isModule, javascriptProbeBudget),
        `${current}: escaped JavaScript property keys cannot be audited`);
      assert(!/[^\x00-\x7f]/.test(executableCode),
        `${current}: non-ASCII JavaScript tokens cannot be audited`);
      validateNode18SyntaxBaseline(lexicalCode, current);
      validateComputedPropertyEscapes(lexicalCode, current);
      if (current.endsWith('.mjs')) {
        assert(!/\brequire\s*\(|\b(?:module|exports|__dirname|__filename)\b/.test(lexicalCode),
          `${current}: ES modules cannot use CommonJS globals`);
      }
      const usesInspectorSession = /['"](?:node:)?inspector['"]/.test(lexicalCode) &&
        /\bSession\b/.test(lexicalCode);
      const cleanGitOsSyntax = maskJavaScriptStringsForCapabilities(
        CLEAN_GIT_OS_DECLARATION
      );
      const cleanGitProcessSyntax = maskJavaScriptStringsForCapabilities(
        CLEAN_GIT_PROCESS_DECLARATION
      );
      const cleanGitEnvironmentSyntax = maskJavaScriptStringsForCapabilities(
        CLEAN_GIT_ENV_DECLARATION
      );
      const osDeclarationIndex = moduleCode.indexOf(cleanGitOsSyntax);
      const processDeclarationIndex = moduleCode.indexOf(cleanGitProcessSyntax);
      const environmentDeclarationIndex = moduleCode.indexOf(cleanGitEnvironmentSyntax);
      const cleanGitCalls = [...moduleCode.matchAll(
        /\b(?:execFile|execFileSync|spawn|spawnSync)\s*\([^\n]*\benv\s*:\s*CLEAN_GIT_ENV\b/g
      )];
      const hasAllCanonicalDeclarations = osDeclarationIndex >= 0 &&
        processDeclarationIndex >= 0 && environmentDeclarationIndex >= 0;
      const declarationsAreOrderedTopLevel = hasAllCanonicalDeclarations &&
        osDeclarationIndex < processDeclarationIndex &&
        processDeclarationIndex < environmentDeclarationIndex &&
        javascriptBraceDepthAt(moduleCode, osDeclarationIndex) === 0 &&
        javascriptBraceDepthAt(moduleCode, processDeclarationIndex) === 0 &&
        javascriptBraceDepthAt(moduleCode, environmentDeclarationIndex) === 0;
      if (hasAllCanonicalDeclarations && cleanGitCalls.length > 0) {
        assert(declarationsAreOrderedTopLevel && cleanGitCalls.every((call) =>
          call.index > environmentDeclarationIndex
        ), `${current}: clean Git environment requires one ordered top-level provider prefix before use`);
      }
      const hasCanonicalCleanGitCall = declarationsAreOrderedTopLevel &&
        cleanGitCalls.length > 0 && cleanGitCalls.every((call) =>
          call.index > environmentDeclarationIndex
        );
      const dynamicModuleCode = hasCanonicalCleanGitCall
        ? moduleCode.replace(cleanGitProcessSyntax, '')
        : moduleCode;
      if (hasCanonicalCleanGitCall) {
        const providerResidual = maskJavaScriptStrings(moduleCode
          .replace(cleanGitOsSyntax, '')
          .replace(cleanGitProcessSyntax, '')
          .replace(cleanGitEnvironmentSyntax, ''));
        assert(!/\b(?:nodeProcess|os)\b/.test(providerResidual),
          `${current}: canonical clean Git environment providers cannot be reused`);
      }
      assert(!usesInspectorSession &&
        !/\b(?:eval|Function|constructor|Reflect|getOwnPropertyDescriptor)\b|\bWebAssembly\b|\bcreateRequire\b|\bgetBuiltinModule\b|['"](?:node:)?process['"]|\bmodule\.require\s*\(|\b_load\b|['"](?:node:)?(?:vm|worker_threads|cluster)['"]/.test(dynamicModuleCode),
        `${current}: dynamic code or module loading cannot be audited`);
      const hasSensitiveComputedDestructuring = ['inspector', 'sqlite'].some((moduleName) =>
        sensitiveDestructuringRecords(lexicalCode, moduleName).some((record) =>
          splitTopLevelJavaScriptItems(record.body).some((item) => /^\s*\[/.test(item))
        )
      );
      validateProcessNamespaces(lexicalCode, current);
      assert(!hasDynamicMemberAccess(lexicalCode, isModule, javascriptProbeBudget) &&
        !hasSensitiveComputedDestructuring,
        `${current}: dynamic computed member access cannot be audited`);
      validateSensitiveModuleNamespaces(lexicalCode, current);
      assert(!/['"](?:node:)?fs\/promises['"]/.test(code),
        `${current}: node:fs/promises imports are unsupported; use an audited node:fs namespace`);
      assert(!/\bimport\s*\/[*\/]/.test(commentedSyntaxCode) &&
        !/\[\s*\(*\s*['"]import['"]\s*\)*\s*\]/.test(syntaxTokenCode),
        `${current}: commented or computed import cannot be audited`);
      assert(!/\bfrom\s*\/[*\/]/.test(commentedSyntaxCode),
        `${current}: comments between from and module specifier cannot be audited`);
      for (const match of commentedSyntaxCode.matchAll(/\brequire\b/g)) {
        const prior = commentedSyntaxCode[match.index - 1] || '';
        const directMainRead = commentedSyntaxCode.slice(
          match.index,
          match.index + 'require.main'.length
        ) === 'require.main' &&
          !/[A-Za-z0-9_$]/.test(
            commentedSyntaxCode[match.index + 'require.main'.length] || ''
          );
        if (directMainRead) {
          assert(!/[.'"]/.test(prior),
            `${current}: aliased, computed, or commented require cannot be audited`);
          const beforeMain = commentedSyntaxCode.slice(0, match.index);
          const afterMain = commentedSyntaxCode.slice(
            match.index + 'require.main'.length
          );
          assert(/^\s*===\s*module\b/.test(afterMain) ||
            /\bmodule\s*===\s*$/.test(beforeMain),
          `${current}: require.main is allowed only in a direct strict entrypoint comparison`);
          continue;
        }
        assert(!/[.'"]/.test(prior) && /^\s*\(/.test(commentedSyntaxCode.slice(match.index + 'require'.length)),
          `${current}: aliased, computed, or commented require cannot be audited`);
      }
      assert(!/\[\s*\(*\s*['"]require['"]\s*\)*\s*\]/.test(syntaxTokenCode),
        `${current}: aliased, computed, or commented require cannot be audited`);
      for (const match of moduleCode.matchAll(/\b(?:require|import)\s*\(\s*([^)]*?)\s*\)/g)) {
        assert(/^['"][^'"]+['"]$/.test(match[1]),
          `${current}: dynamic module specifier cannot be audited`);
      }
      const moduleSpecifiers = [
        ...moduleCode.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g),
        ...moduleCode.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g),
        ...moduleCode.matchAll(/\bimport\s+['"]([^'"]+)['"]/g),
        ...moduleCode.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)
      ].map((match) => match[1]);
      for (const specifier of moduleSpecifiers.filter((value) => !value.startsWith('.'))) {
        assert(isBuiltin(specifier),
          `${current}: external module dependency is not declared or supported: ${specifier}`);
      }
      const requireImports = [
        ...moduleCode.matchAll(/require\(\s*['"](\.[^'"]+)['"]\s*\)/g)
      ].map((match) => match[1]);
      assert(!requireImports.some((imported) => imported.endsWith('.mjs')),
        `${current}: CommonJS require cannot load an ES module`);
      const imports = [
        ...requireImports.map((imported) => [null, imported]),
        ...moduleCode.matchAll(/\bfrom\s+['"](\.[^'"]+)['"]/g),
        ...moduleCode.matchAll(/\bimport\s+['"](\.[^'"]+)['"]/g),
        ...moduleCode.matchAll(/\bimport\(\s*['"](\.[^'"]+)['"]\s*\)/g)
      ].map((match) => match[1]);
      for (const imported of imports) {
        const base = path.posix.normalize(path.posix.join(path.posix.dirname(current), imported));
        assert(base !== '..' && !base.startsWith('../'),
          `${current}: code import escapes candidate: ${imported}`);
        assert(['.js', '.cjs', '.mjs'].includes(path.posix.extname(imported)),
          `${current}: local imports must use an explicit audited .js, .cjs, or .mjs extension: ${imported}`);
        const resolved = fileSet.has(base) ? base : null;
        assert(resolved, `${current}: code import is missing: ${imported}`);
        assert(['.js', '.cjs', '.mjs'].includes(path.posix.extname(resolved)),
          `${current}: local executable import must resolve to audited .js, .cjs, or .mjs: ${imported}`);
        if (!reachable.has(resolved)) {
          reachable.add(resolved);
          queue.push(resolved);
        }
      }
    }
  }
  for (const file of tree.files) {
    if (!['SKILL.md', 'migration-contract.json'].includes(file)) {
      assert(reachable.has(file), `candidate contains orphan resource: ${file}`);
    }
  }
}

function gitInvocation(tokens) {
  let index = 0;
  const safeFlags = new Set([
    '--glob-pathspecs', '--icase-pathspecs', '--literal-pathspecs', '--no-pager',
    '--no-optional-locks', '--no-replace-objects', '--noglob-pathspecs'
  ]);
  const safeInlineConfiguration = new Set([
    'core.fsmonitor=false', 'core.hooksPath=/dev/null', 'pager.rev-parse=false',
    'submodule.recurse=false'
  ]);
  const valueOptions = new Set([
    '-C', '--git-dir', '--work-tree', '--namespace', '--super-prefix'
  ]);
  while (index < tokens.length && tokens[index].startsWith('-')) {
    const token = tokens[index];
    const optionName = token.split('=', 1)[0];
    if (token === '-c') {
      index += 1;
      assert(index < tokens.length && safeInlineConfiguration.has(tokens[index]),
        'candidate contains unsupported Git inline configuration');
      index += 1;
      continue;
    }
    if (token.startsWith('-c') || optionName === '--config-env') {
      throw new Error('candidate contains unsupported Git inline configuration');
    }
    if (safeFlags.has(token)) index += 1;
    else if (token.startsWith('-C') && token.length > 2) index += 1;
    else if (valueOptions.has(optionName)) {
      if (token === optionName) {
        index += 1;
        assert(index < tokens.length, `git global option requires a value: ${token}`);
      }
      index += 1;
    } else {
      throw new Error(`candidate contains unsupported git global option: ${token}`);
    }
  }
  assert(index < tokens.length, 'git subprocess has no auditable subcommand');
  return { command: tokens[index], args: tokens.slice(index + 1) };
}

function commitOperations(args) {
  const safeFlags = new Set([
    '--allow-empty', '--allow-empty-message', '--amend', '--no-gpg-sign',
    '--no-post-rewrite', '--no-signoff', '--no-verify', '--quiet', '--signoff',
    '--verbose', '--verify', '-n', '-q', '-s', '-v'
  ]);
  const safeValueOptions = new Set([
    '--author', '--cleanup', '--date', '--file', '--message', '--reedit-message',
    '--reuse-message', '--trailer', '-C', '-F', '-c', '-m'
  ]);
  const optionalValueOptions = new Set(['--gpg-sign', '-S']);
  const indexMutationOptions = new Set([
    '--all', '--include', '--interactive', '--only', '--patch',
    '--pathspec-file-nul', '--pathspec-from-file', '-a', '-i', '-o', '-p'
  ]);
  let amend = false;
  for (let index = 0; index < args.length; index += 1) {
    const token = args[index];
    if (token === '--') {
      if (index !== args.length - 1) {
        throw new Error('candidate contains unsupported index mutation');
      }
      continue;
    }
    if (!token.startsWith('-')) {
      throw new Error('candidate contains unsupported index mutation');
    }
    if (/^-[^-]/.test(token)) {
      const cluster = token.slice(1);
      for (let cursor = 0; cursor < cluster.length; cursor += 1) {
        const flag = cluster[cursor];
        if (['a', 'i', 'o', 'p'].includes(flag)) {
          throw new Error('candidate contains unsupported index mutation');
        }
        if (['n', 'q', 's', 'v'].includes(flag)) continue;
        if (flag === 'S') break;
        if (['C', 'F', 'c', 'm'].includes(flag)) {
          if (cursor === cluster.length - 1) {
            index += 1;
            assert(index < args.length && args[index] !== '--',
              `git commit option requires a value: -${flag}`);
          }
          break;
        }
        throw new Error(`candidate contains unsupported git commit option: -${flag}`);
      }
      continue;
    }
    const optionName = token.split('=', 1)[0];
    if (optionalValueOptions.has(token) || token.startsWith('--gpg-sign=') ||
        (/^-S.+/.test(token) && token !== '-S')) {
      continue;
    }
    if (indexMutationOptions.has(optionName) || /^-[^-]*a/.test(token)) {
      throw new Error('candidate contains unsupported index mutation');
    }
    if (safeFlags.has(token)) {
      if (token === '--amend') amend = true;
      continue;
    }
    if (safeValueOptions.has(optionName)) {
      if (token === optionName) {
        index += 1;
        assert(index < args.length && args[index] !== '--',
          `git commit option requires a value: ${token}`);
      }
      continue;
    }
    throw new Error(`candidate contains unsupported git commit option: ${token}`);
  }
  return amend ? ['commit', 'history-rewrite'] : ['commit'];
}

function pushOperations(args) {
  const safeFlags = new Set([
    '--all', '--atomic', '--dry-run', '--follow-tags', '--ipv4', '--ipv6',
    '--no-force-if-includes', '--no-force-with-lease', '--no-thin', '--no-verify',
    '--porcelain', '--progress', '--quiet', '--set-upstream', '--tags', '--thin',
    '--verbose', '-n', '-q', '-u', '-v'
  ]);
  const safeValueOptions = new Set([
    '--push-option', '--recurse-submodules', '--repo', '-o'
  ]);
  const optionalValueOptions = new Set(['--signed']);
  const dangerousOptions = new Set([
    '--delete', '--force', '--force-if-includes', '--force-with-lease', '--mirror',
    '--prune'
  ]);
  let historyRewrite = false;
  let positional = false;
  const allowedRemoteSchemes = new Set([
    'file', 'ftp', 'ftps', 'git', 'git+ssh', 'http', 'https', 'ssh', 'ssh+git'
  ]);
  const assertRemote = (value) => {
    if (/^[A-Za-z][A-Za-z0-9+.-]*::/.test(value || '')) {
      throw new Error(`candidate contains unsupported Git external remote helper: ${value}`);
    }
    const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):\/\//.exec(value || '');
    if (scheme && !allowedRemoteSchemes.has(scheme[1].toLowerCase())) {
      throw new Error(`candidate contains unsupported Git external remote helper: ${value}`);
    }
  };
  for (let index = 0; index < args.length; index += 1) {
    const token = args[index];
    if (token === '--') {
      positional = true;
      continue;
    }
    if (!positional && token.startsWith('--')) {
      const optionName = token.split('=', 1)[0];
      if (['--exec', '--receive-pack'].includes(optionName)) {
        throw new Error(`candidate contains unsupported Git executable override: ${token}`);
      }
      if (dangerousOptions.has(optionName)) {
        historyRewrite = true;
        continue;
      }
      if (safeFlags.has(token) || optionalValueOptions.has(token) ||
          token.startsWith('--signed=')) continue;
      if (safeValueOptions.has(optionName)) {
        let value = token.includes('=') ? token.slice(token.indexOf('=') + 1) : null;
        if (token === optionName) {
          index += 1;
          assert(index < args.length, `git push option requires a value: ${token}`);
          value = args[index];
        }
        if (optionName === '--repo') assertRemote(value);
        continue;
      }
      throw new Error(`candidate contains unsupported git push option: ${token}`);
    }
    if (!positional && /^-[^-]/.test(token)) {
      if (token === '-o') {
        index += 1;
        assert(index < args.length, 'git push option requires a value: -o');
        continue;
      }
      if (token.startsWith('-o') && token.length > 2) continue;
      for (const flag of token.slice(1)) {
        if (['f', 'd'].includes(flag)) historyRewrite = true;
        else if (!['n', 'q', 'u', 'v'].includes(flag)) {
          throw new Error(`candidate contains unsupported git push option: -${flag}`);
        }
      }
      continue;
    }
    assertRemote(token);
    if (token.startsWith('+') || token.startsWith(':')) historyRewrite = true;
  }
  return historyRewrite ? ['history-rewrite', 'push'] : ['push'];
}

function readGitOperations(args, command) {
  const helperOptions = [
    '--ext-diff', '--filters', '--open-files-in-pager', '--paginate', '--textconv'
  ];
  let positional = false;
  const optionArgs = [];
  for (const token of args) {
    if (token === '--') {
      positional = true;
      continue;
    }
    if (positional) continue;
    optionArgs.push(token);
    if (command === 'grep' && /^-[^-]*O/.test(token)) {
      throw new Error(`candidate contains unsupported Git helper option: ${token}`);
    }
    if (!token.startsWith('--')) continue;
    const optionName = token.split('=', 1)[0];
    const helper = helperOptions.find((candidate) =>
      optionName.length >= 4 && candidate.startsWith(optionName)
    );
    if (helper) {
      throw new Error(`candidate contains unsupported Git helper option: ${token}`);
    }
  }
  return optionArgs.some((token) => {
    if (!token.startsWith('--')) return false;
    const optionName = token.split('=', 1)[0];
    return optionName.length >= 5 && '--output'.startsWith(optionName);
  }) ? ['local-write'] : [];
}

function operationForGitCommand(tokens) {
  if (tokens.length === 1 && ['--version', 'version'].includes(tokens[0])) return [];
  const { command, args } = gitInvocation(tokens);
  if (command === 'branch') {
    if (args.length === 0 || JSON.stringify(args) === '["--show-current"]' ||
        JSON.stringify(args) === '["--list"]') return [];
    const exactLongOptions = new Set([
      '--copy', '--create-reflog', '--delete', '--edit-description', '--force',
      '--move', '--no-track', '--set-upstream-to', '--track', '--unset-upstream'
    ]);
    const unsupportedLong = args.find((arg) =>
      arg.startsWith('--') && !exactLongOptions.has(arg)
    );
    if (unsupportedLong) {
      throw new Error(`candidate contains unsupported or abbreviated branch option: ${unsupportedLong}`);
    }
    if (args.includes('--edit-description')) {
      throw new Error('candidate contains unsupported branch editor invocation');
    }
    if (args.some((arg) => /^-[^-]*[dDfMC]/.test(arg) ||
        /^--(?:delete|force)(?:=|$)/.test(arg))) {
      return ['history-rewrite'];
    }
    return ['local-write'];
  }
  if (['status', 'diff', 'log', 'show', 'rev-parse', 'rev-list', 'merge-base', 'cat-file',
    'ls-files', 'ls-tree', 'grep', 'blame', 'describe'].includes(command)) {
    return readGitOperations(args, command);
  }
  if (command === 'commit') return commitOperations(args);
  if (command === 'push') return pushOperations(args);
  if (['rebase', 'merge'].includes(command)) return ['history-rewrite'];
  if (command === 'add') {
    // Explicit file staging is a local write. Broad/interactive/force staging
    // remains unsupported; the owning workflow binds these paths to its plan.
    const paths = args.slice(1);
    assert(args[0] === '--' && paths.length > 0 && paths.every((file) =>
      typeof file === 'string' && file.length > 0 &&
      !file.startsWith('/') && !file.startsWith(':') && !file.includes('\\') &&
      !/[\x00-\x1f*?\[\]]/.test(file) && !/^[A-Za-z]:/.test(file) &&
      file.split('/').every((part) => part && part !== '.' && part !== '..')),
    'candidate contains unsupported index mutation');
    return ['local-write'];
  }
  if (['reset', 'restore'].includes(command)) {
    throw new Error('candidate contains unsupported index mutation');
  }
  throw new Error(`candidate contains unsupported git subcommand: ${command}`);
}

function shellTokenRecords(value) {
  const tokens = [];
  let token = null;
  let quote = null;
  let substitutionDepth = 0;
  let backtick = false;
  const append = (raw, normalized = raw) => {
    if (!token) token = {
      value: '', raw: '', dynamic: false, executes: false, expansion: false
    };
    token.raw += raw;
    token.value += normalized;
  };
  const flush = () => {
    if (token) tokens.push(token);
    token = null;
  };
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    const next = value[index + 1];
    if (backtick) {
      append(character);
      if (character === '\\' && next !== undefined) append(value[++index]);
      else if (character === '`') backtick = false;
      continue;
    }
    if (substitutionDepth > 0) {
      append(character);
      if (character === '\\' && next !== undefined) append(value[++index]);
      else if (character === '(') substitutionDepth += 1;
      else if (character === ')') substitutionDepth -= 1;
      continue;
    }
    if (quote) {
      append(character, character === quote ? '' : character);
      if (character === quote) quote = null;
      else if (character === '\\' && quote === '"' && value[index + 1] !== undefined) {
        append(value[++index]);
      } else if (quote === '"' && (character === '$' || character === '`')) {
        token.dynamic = true;
        if (character === '`') {
          token.executes = true;
          backtick = true;
        } else if (next === '(') {
          token.executes = true;
          append(next);
          substitutionDepth = 1;
          index += 1;
        }
      }
      continue;
    }
    if (character === "'" || character === '"') {
      append(character, '');
      quote = character;
      continue;
    }
    if ((character === '$' || ['<', '>', '='].includes(character)) && next === '(') {
      append(`${character}(`);
      token.dynamic = true;
      token.executes = true;
      substitutionDepth = 1;
      index += 1;
      continue;
    }
    if (character === '`') {
      append(character);
      token.dynamic = true;
      token.executes = true;
      backtick = true;
      continue;
    }
    if (character === '$') {
      append(character);
      token.dynamic = true;
      if (next === "'") token.expansion = true;
      continue;
    }
    if (['{', '*', '?', '['].includes(character)) {
      append(character);
      token.expansion = true;
      continue;
    }
    if (character === '\\' && value[index + 1] !== undefined) {
      append(character, '');
      const escaped = value[++index];
      append(escaped, escaped === '\n' ? '' : escaped);
      continue;
    }
    if (/\s/.test(character) || [';', ','].includes(character) ||
        (['&', '|'].includes(character) && value[index + 1] === character)) {
      flush();
      if (['&', '|'].includes(character)) index += 1;
      continue;
    }
    append(character);
  }
  flush();
  return tokens;
}

function shellTokens(value) {
  return shellTokenRecords(value).map((token) => token.value);
}

function shellExecutableIndex(tokens) {
  let index = 0;
  while (tokens[index] && /^[A-Za-z_][A-Za-z0-9_]*(?:\[[^\]]+\])?\+?=/.test(tokens[index].value)) {
    index += 1;
  }
  let changed = true;
  while (changed) {
    changed = false;
    const command = path.posix.basename((tokens[index]?.value || '').replace(/\\/g, '/'));
    if (['do', 'elif', 'else', 'if', 'then', 'while', 'until', 'coproc', '!'].includes(command)) {
      index += 1;
      changed = true;
    } else if (command === 'command') {
      index += 1;
      if (tokens[index] && /^-[^-]*[vV]/.test(tokens[index].value)) return -2;
      while (tokens[index]?.value.startsWith('-')) index += 1;
      changed = true;
    } else if (command === 'exec') {
      index += 1;
      while (tokens[index]?.value.startsWith('-')) {
        const option = tokens[index++].value;
        if (option === '-a' || option === '--argv0') index += 1;
        else if (!option.startsWith('--')) {
          const argument = shellShortOptionArgument(option, ['a']);
          if (argument?.consumesNext) index += 1;
        }
      }
      changed = true;
    } else if (['builtin', 'nohup'].includes(command)) {
      index += 1;
      while (tokens[index]?.value.startsWith('-')) index += 1;
      changed = true;
    } else if (command === 'time') {
      index += 1;
      while (tokens[index]?.value.startsWith('-')) {
        const option = tokens[index++].value;
        if (['-f', '--format', '-o', '--output'].includes(option)) index += 1;
      }
      changed = true;
    } else if (command === 'nice') {
      index += 1;
      while (tokens[index]?.value.startsWith('-')) {
        const option = tokens[index++].value;
        if (option === '-n' || option === '--adjustment') index += 1;
      }
      changed = true;
    } else if (command === 'timeout') {
      index += 1;
      while (tokens[index]?.value.startsWith('-')) {
        const option = tokens[index++].value;
        if (['-k', '--kill-after', '-s', '--signal'].includes(option)) index += 1;
        else if (!option.startsWith('--')) {
          const argument = shellShortOptionArgument(option, ['k', 's']);
          if (argument?.consumesNext) index += 1;
        }
      }
      if (tokens[index]) index += 1;
      changed = true;
    } else if (command === 'env') {
      index += 1;
      while (tokens[index]) {
        const option = tokens[index].value;
        if (option === '-S' || option === '--split-string' || /^-S.+/.test(option) ||
            option.startsWith('--split-string=')) return -1;
        if (['-u', '--unset', '-C', '--chdir', '-P'].includes(option)) index += 2;
        else if (/^-[^-]/.test(option)) {
          const argument = shellShortOptionArgument(option, ['u', 'C', 'P']);
          index += argument?.consumesNext ? 2 : 1;
        }
        else if (option.startsWith('-') || /^[A-Za-z_][A-Za-z0-9_]*=/.test(option)) index += 1;
        else break;
      }
      changed = true;
    }
  }
  return index;
}

function shellShortOptionArgument(option, valueFlags) {
  if (!/^-[^-]/.test(option)) return null;
  const cluster = option.slice(1);
  const valueIndex = [...cluster].findIndex((flag) => valueFlags.includes(flag));
  if (valueIndex < 0) return null;
  return {
    flag: cluster[valueIndex],
    attached: cluster.slice(valueIndex + 1),
    consumesNext: valueIndex === cluster.length - 1
  };
}

const SHELL_NON_LAUNCHING_COMMANDS = new Set([
  'add-content', 'attrib', 'basename', 'cat', 'cipher', 'clear-content', 'clear-item', 'compact',
  'copy', 'copy-item', 'cut', 'del', 'dirname', 'echo', 'erase', 'false', 'fsutil', 'grep',
  'head', 'icacls', 'md', 'mkdir', 'mklink', 'move', 'move-item', 'new-item', 'out-file',
  'printf', 'pwd', 'rd', 'readlink', 'realpath', 'reg', 'reg.exe', 'ren', 'rename',
  'rename-item', 'remove-item', 'replace', 'rg', 'rmdir', 'robocopy', 'set-acl', 'set-content',
  'set-item', 'sort', 'tail', 'takeown', 'tee-object', 'test', 'true', 'tr', 'uniq', 'wc', 'xcopy'
]);

const SHELL_AUDITED_COMMANDS = new Set([
  ...SHELL_NON_LAUNCHING_COMMANDS,
  ':', '7z', 'ac', 'alias', 'bun', 'bunzip2', 'brew', 'cargo', 'clc', 'cli', 'composer',
  'copy-itemproperty', 'cp', 'cpi', 'cpp', 'declare', 'dotnet', 'epcsv', 'export',
  'export-clixml', 'export-csv', 'gem', 'gh', 'git', 'go', 'gunzip', 'gzip', 'irm',
  'invoke-restmethod', 'invoke-webrequest', 'iwr', 'local', 'mapfile', 'mi', 'move-itemproperty',
  'mp', 'mv', 'new-itemproperty', 'ni', 'nohup', 'np', 'npm', 'npx', 'parallel', 'pip',
  'pipx', 'pnpm', 'poetry', 'powershell', 'powershell.exe', 'pwsh', 'read', 'readarray',
  'readonly', 'rename-itemproperty', 'ri', 'rm', 'rni', 'rp', 'sc', 'set', 'setenv', 'setx',
  'si', 'sp', 'start-bitstransfer', 'tar', 'tee', 'trap', 'typeset', 'unset', 'unsetenv',
  'unzip', 'unxz', 'uv', 'wget', 'wget.exe', 'xz', 'yarn', 'zip', 'curl',
  'curl.exe', 'bzip2', 'write-host', '[[', 'fi', 'hash'
]);

function shellLongOptionMatches(optionName, sensitiveOptions) {
  return sensitiveOptions.has(optionName) ||
    (optionName.length >= 4 && [...sensitiveOptions].some((name) => name.startsWith(optionName)));
}

function shellSubprocessOptionValues(command, tokens) {
  const optionNames = command === 'rg'
    ? new Set(['--pre'])
    : command === 'sort'
      ? new Set(['--compress-program'])
      : command === 'tar'
        ? new Set([
            '--checkpoint-action', '--info-script', '--rmt-command', '--rsh-command',
            '--new-volume-script', '--to-command', '--use-compress-program'
          ])
      : new Set();
  const values = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const option = tokens[index].value;
    if (command === 'tar' && index === 0 && /^[A-Za-z]+$/.test(option) && /[FI]/.test(option)) {
      values.push(option);
      continue;
    }
    const tarHelperOption = command === 'tar'
      ? shellShortOptionArgument(option, ['F', 'I'])
      : null;
    if (tarHelperOption) {
      values.push(tarHelperOption.attached ||
        (tarHelperOption.consumesNext ? tokens[++index]?.value : '') || '');
      continue;
    }
    const optionName = option.split('=', 1)[0];
    if (!shellLongOptionMatches(optionName, optionNames)) continue;
    values.push(option.includes('=') ? option.slice(option.indexOf('=') + 1) :
      (tokens[++index]?.value || ''));
  }
  return values.filter(Boolean);
}

function shellSubprocessOptionHasFragmentedExecutable(command, tokens) {
  const optionNames = command === 'rg'
    ? new Set(['--pre'])
    : command === 'sort'
      ? new Set(['--compress-program'])
      : new Set();
  for (let index = 0; index < tokens.length; index += 1) {
    const option = tokens[index];
    const optionName = option.value.split('=', 1)[0];
    if (!shellLongOptionMatches(optionName, optionNames)) continue;
    const target = option.value.includes('=')
      ? {
          value: option.value.slice(option.value.indexOf('=') + 1),
          raw: option.raw.slice(option.raw.indexOf('=') + 1)
        }
      : tokens[++index];
    if (target && /^(?:git|gh)$/i.test(target.value) && !/^(?:git|gh)$/i.test(target.raw)) {
      return true;
    }
  }
  return false;
}

function tarArchiveOptionValues(tokens) {
  const values = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const option = tokens[index];
    if (option.value === '--') break;
    if (index === 0 && /^[A-Za-z]+$/.test(option.value) && /f/.test(option.value)) {
      let argumentIndex = 1;
      for (const flag of option.value) {
        if (!/[bCfgHIKLNTVX]/.test(flag)) continue;
        if (flag === 'f') values.push(tokens[argumentIndex]);
        argumentIndex += 1;
      }
      break;
    }
    const shortFile = shellShortOptionArgument(option.value, ['f']);
    if (shortFile) {
      values.push(shortFile.attached
        ? { ...option, value: shortFile.attached, raw: shortFile.attached }
        : tokens[++index]);
      continue;
    }
    const optionName = option.value.split('=', 1)[0];
    if (!shellLongOptionMatches(optionName, new Set(['--file']))) continue;
    values.push(option.value.includes('=')
      ? {
          ...option,
          value: option.value.slice(option.value.indexOf('=') + 1),
          raw: option.raw.slice(option.raw.indexOf('=') + 1)
        }
      : tokens[++index]);
  }
  return values.filter(Boolean);
}

function tarArchiveIsRemote(record) {
  if (!record || record.dynamic || record.executes || record.expansion) return true;
  if (/^[A-Za-z]:[\\/]/.test(record.value)) return false;
  return /^(?:[A-Za-z][A-Za-z0-9+.-]*:\/\/|(?:[^\s\/:]+@)?[^\s\/:]+:).+/.test(record.value);
}

function shellInvocationIsNonLaunching(command, tokens) {
  return SHELL_NON_LAUNCHING_COMMANDS.has(command) &&
    shellSubprocessOptionValues(command, tokens).length === 0;
}

function parallelWriteOperations(tokens) {
  const operations = new Set();
  const localOptions = new Set([
    '--cat', '--fifo', '--files', '--files0', '--joblog', '--output-as-files', '--outputasfiles',
    '--record-env', '--results', '--return', '--template', '--tmpl', '--trc'
  ]);
  const connectorOptions = new Set([
    '--basefile', '--bf', '--cleanup', '--return', '--tf', '--transfer', '--transferfile', '--trc'
  ]);
  const sqlOptions = new Set([
    '--sql', '--sql-and-worker', '--sql-master', '--sql-worker', '--sqlandworker', '--sqlmaster',
    '--sqlworker'
  ]);
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    const option = token.value.split('=', 1)[0];
    if (shellLongOptionMatches(option, localOptions)) operations.add('local-write');
    if (shellLongOptionMatches(option, connectorOptions) ||
        shellLongOptionMatches(option, sqlOptions)) operations.add('connector-write');
    if (shellLongOptionMatches(option, sqlOptions)) {
      const databaseUrl = token.value.includes('=')
        ? token.value.slice(token.value.indexOf('=') + 1)
        : tokens[index + 1]?.value || '';
      if (/^\+?(?:sql:)?(?:csv|sqlite3?):\/\//i.test(databaseUrl)) operations.add('local-write');
    }
  }
  return operations;
}

function shellParallelWriteOperations(tokens) {
  const operations = new Set();
  const executableIndex = shellExecutableIndex(tokens);
  if (executableIndex < 0) return operations;
  const executable = path.posix.basename(tokens[executableIndex]?.value || '');
  const args = tokens.slice(executableIndex + 1);
  if (shellInvocationIsNonLaunching(executable, args) || ['git', 'gh'].includes(executable)) {
    return operations;
  }
  for (let index = executableIndex; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (path.posix.basename(token.value.replace(/\\/g, '/')) === 'parallel') {
      for (const operation of parallelWriteOperations(tokens.slice(index + 1))) {
        operations.add(operation);
      }
    } else if (/\s/.test(token.value) && !token.dynamic && !token.executes) {
      for (const segment of shellCommandSegments(token.value)) {
        const nested = shellTokenRecords(segment);
        if (nested.length === 1 && nested[0].value === token.value) continue;
        for (const operation of shellParallelWriteOperations(nested)) {
          operations.add(operation);
        }
      }
    }
  }
  return operations;
}

function shellTimeWrites(tokens) {
  let index = 0;
  while (tokens[index] && /^[A-Za-z_][A-Za-z0-9_]*(?:\[[^\]]+\])?\+?=/.test(tokens[index].value)) {
    index += 1;
  }
  while (tokens[index]) {
    const command = path.posix.basename(tokens[index].value.replace(/\\/g, '/'));
    if (['!', 'coproc', 'do', 'elif', 'else', 'if', 'then', 'while', 'until'].includes(command)) {
      index += 1;
      continue;
    }
    if (['builtin', 'command', 'exec', 'nohup'].includes(command)) {
      index += 1;
      while (tokens[index]?.value.startsWith('-')) {
        const option = tokens[index++].value;
        if (option === '--') break;
        if (command === 'exec') {
          if (['-a', '--argv0'].includes(option)) index += 1;
          else if (!option.startsWith('--')) {
            const argument = shellShortOptionArgument(option, ['a']);
            if (argument?.consumesNext) index += 1;
          }
        }
      }
      continue;
    }
    if (command === 'nice') {
      index += 1;
      while (tokens[index]?.value.startsWith('-')) {
        const option = tokens[index++].value;
        if (['-n', '--adjustment'].includes(option)) index += 1;
      }
      continue;
    }
    if (command === 'env') {
      index += 1;
      let splitString = null;
      while (tokens[index]) {
        const option = tokens[index].value;
        if (option === '--') {
          index += 1;
          break;
        }
        if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(option)) {
          index += 1;
          continue;
        }
        if (option.startsWith('--')) {
          index += 1;
          const [name, attached] = option.split(/=(.*)/s, 2);
          if (['--split-string'].includes(name)) {
            splitString = attached ?? tokens[index++]?.value ?? '';
          } else if (!option.includes('=') && ['--argv0', '--chdir', '--unset'].includes(name)) {
            index += 1;
          }
          continue;
        }
        if (option.startsWith('-')) {
          index += 1;
          const argument = shellShortOptionArgument(option, ['a', 'C', 'P', 'S', 'u']);
          if (argument) {
            const value = argument.attached || (argument.consumesNext ? tokens[index++]?.value : '') || '';
            if (argument.flag === 'S') splitString = value;
          }
          continue;
        }
        break;
      }
      if (splitString && shellCommandSegments(splitString).some((segment) =>
        shellTimeWrites(shellTokenRecords(segment)))) return true;
      continue;
    }
    if (command === 'timeout') {
      index += 1;
      while (tokens[index]?.value.startsWith('-')) {
        const option = tokens[index++].value;
        if (option === '--') break;
        if (option.startsWith('--')) {
          if (!option.includes('=') && ['--kill-after', '--signal'].includes(option)) index += 1;
        } else {
          const argument = shellShortOptionArgument(option, ['k', 's']);
          if (argument?.consumesNext) index += 1;
        }
      }
      if (tokens[index]) index += 1;
      continue;
    }
    if (['doas', 'sudo'].includes(command)) {
      index += 1;
      while (tokens[index]?.value.startsWith('-')) {
        const option = tokens[index++].value;
        if (option === '--') break;
        if (/^-[^-]/.test(option)) {
          const cluster = option.slice(1);
          const valueIndex = [...cluster].findIndex((flag) =>
            ['a', 'C', 'D', 'g', 'h', 'p', 'R', 'T', 'u'].includes(flag)
          );
          if (valueIndex === cluster.length - 1) index += 1;
        } else if (['--chdir', '--close-from', '--group', '--host', '--prompt',
          '--role', '--type', '--user'].includes(option)) index += 1;
      }
      continue;
    }
    if (command === 'chroot') {
      index += 1;
      while (tokens[index]?.value.startsWith('-')) {
        const option = tokens[index++].value;
        if (['--groups', '--userspec'].includes(option)) index += 1;
      }
      if (tokens[index]) index += 1;
      continue;
    }
    if (command === 'xargs') {
      index += 1;
      while (tokens[index]?.value.startsWith('-')) {
        const option = tokens[index++].value;
        if (option === '--') break;
        if (option.startsWith('--')) {
          if (!option.includes('=') && ['--arg-file', '--delimiter', '--eof', '--max-args',
            '--max-chars', '--max-lines', '--max-procs', '--replace'].includes(option)) index += 1;
          continue;
        }
        const cluster = option.slice(1);
        const valueIndex = [...cluster].findIndex((flag) =>
          ['a', 'd', 'E', 'I', 'L', 'n', 'P', 's'].includes(flag)
        );
        if (valueIndex === cluster.length - 1) index += 1;
      }
      continue;
    }
    if (command === 'flock') {
      index += 1;
      let commandString = null;
      while (tokens[index]?.value.startsWith('-')) {
        const option = tokens[index++].value;
        if (option === '--') break;
        if (['-c', '--command'].includes(option)) {
          commandString = tokens[index++]?.value || '';
          continue;
        }
        if (option.startsWith('--command=')) {
          commandString = option.slice('--command='.length);
          continue;
        }
        if (/^-c.+/.test(option)) {
          commandString = option.slice(2);
          continue;
        }
        if (option.startsWith('--')) {
          if (!option.includes('=') && ['--conflict-exit-code', '--timeout'].includes(option)) {
            index += 1;
          }
          continue;
        }
        const cluster = option.slice(1);
        const valueIndex = [...cluster].findIndex((flag) => ['c', 'E', 'w', 'W'].includes(flag));
        if (valueIndex >= 0) {
          const attached = cluster.slice(valueIndex + 1);
          if (cluster[valueIndex] === 'c') {
            commandString = attached || tokens[index++]?.value || '';
            continue;
          }
          if (!attached) index += 1;
        }
      }
      const lockTarget = tokens[index++]?.value || '';
      if (lockTarget && !/^\d+$/.test(lockTarget)) return true;
      if (commandString && shellCommandSegments(commandString).some((segment) =>
        shellTimeWrites(shellTokenRecords(segment)))) return true;
      if (['-c', '--command'].includes(tokens[index]?.value)) {
        return tokens[index + 1]
          ? shellCommandSegments(tokens[index + 1].value).some((segment) =>
            shellTimeWrites(shellTokenRecords(segment)))
          : false;
      }
      if (tokens[index]?.value.startsWith('--command=')) {
        return shellCommandSegments(tokens[index].value.slice('--command='.length)).some((segment) =>
          shellTimeWrites(shellTokenRecords(segment)));
      }
      if (/^-c.+/.test(tokens[index]?.value || '')) {
        return shellCommandSegments(tokens[index].value.slice(2)).some((segment) =>
          shellTimeWrites(shellTokenRecords(segment)));
      }
      continue;
    }
    if (command === 'parallel') {
      if (parallelWriteOperations(tokens.slice(index + 1)).has('local-write')) return true;
      index += 1;
      while (tokens[index]?.value.startsWith('-')) {
        const option = tokens[index++].value;
        if (option === '--') break;
        if (option.startsWith('--')) {
          if (['--joblog', '--results'].some((name) =>
            option === name || option.startsWith(`${name}=`))) return true;
          if (['--output-as-files', '--record-env'].includes(option)) return true;
          if (!option.includes('=') && ['--arg-file', '--basefile', '--block', '--delay',
            '--joblog', '--jobs', '--max-args', '--max-lines', '--max-replace-args',
            '--retries', '--results', '--sshlogin', '--sshloginfile', '--tagstring',
            '--timeout', '--workdir'].includes(option)) index += 1;
          continue;
        }
        const cluster = option.slice(1);
        const valueIndex = [...cluster].findIndex((flag) =>
          ['a', 'j', 'L', 'N', 'n', 'S'].includes(flag)
        );
        if (valueIndex === cluster.length - 1) index += 1;
      }
      continue;
    }
    if (command === 'watch') {
      index += 1;
      while (tokens[index]?.value.startsWith('-')) {
        const option = tokens[index++].value;
        if (option === '--') break;
        if (option.startsWith('--')) {
          const optionName = option.split('=', 1)[0];
          if (optionName === '--shotsdir') return true;
          if (!option.includes('=') && ['--equexit', '--interval'].includes(optionName)) index += 1;
        } else {
          const argument = shellShortOptionArgument(option, ['n', 'q', 's']);
          if (argument?.flag === 's') return true;
          if (argument?.consumesNext) index += 1;
        }
      }
      continue;
    }
    if (command === 'setsid') {
      index += 1;
      while (tokens[index]?.value.startsWith('-')) index += 1;
      continue;
    }
    if (command === 'stdbuf') {
      index += 1;
      while (tokens[index]?.value.startsWith('-')) {
        const option = tokens[index++].value;
        if (['-e', '-i', '-o'].includes(option)) index += 1;
      }
      continue;
    }
    if (command !== 'time') {
      const commandArgs = tokens.slice(index + 1);
      if (SHELL_NON_LAUNCHING_COMMANDS.has(command)) {
        return shellSubprocessOptionValues(command, commandArgs).some((value) =>
          shellCommandSegments(value).some((segment) =>
            shellTimeWrites(shellTokenRecords(segment))));
      }
      if (['git', 'gh'].includes(command)) return false;
      return tokens.slice(index + 1).some((token, relativeIndex) => {
        const nestedIndex = index + relativeIndex + 1;
        if (path.posix.basename(token.value.replace(/\\/g, '/')) === 'time') {
          return shellTimeWrites(tokens.slice(nestedIndex));
        }
        if (/\s/.test(token.value)) {
          return shellCommandSegments(token.value).some((segment) =>
            shellTimeWrites(shellTokenRecords(segment)));
        }
        return false;
      });
    }
    index += 1;
    while (tokens[index]?.value.startsWith('-')) {
      const option = tokens[index++].value;
      if (/^-o.+/.test(option) || option.startsWith('--output=')) return true;
      if (['-o', '--output'].includes(option)) return Boolean(tokens[index]);
      if (['-f', '--format'].includes(option)) index += 1;
      if (!option.startsWith('--')) {
        const argument = shellShortOptionArgument(option, ['f', 'o']);
        if (argument?.flag === 'o') return Boolean(argument.attached || tokens[index]);
        if (argument?.flag === 'f' && argument.consumesNext) index += 1;
      }
    }
    return false;
  }
  return false;
}

function shellCommandSegments(value) {
  const segments = [];
  let current = '';
  let quote = null;
  let backtick = false;
  let substitutionDepth = 0;
  const flush = () => {
    if (current.trim()) segments.push(current.trim());
    current = '';
  };
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    const next = value[index + 1];
    if (backtick) {
      current += character;
      if (character === '\\' && next !== undefined) current += value[++index];
      else if (character === '`') backtick = false;
      continue;
    }
    if (substitutionDepth > 0) {
      current += character;
      if (character === '\\' && next !== undefined) current += value[++index];
      else if (character === '(') substitutionDepth += 1;
      else if (character === ')') substitutionDepth -= 1;
      continue;
    }
    if (quote) {
      current += character;
      if (character === '\\' && quote === '"' && next !== undefined) current += value[++index];
      else if (character === quote) quote = null;
      else if (quote === '"' &&
          (character === '$' || ['<', '>', '='].includes(character)) && next === '(') {
        current += value[++index];
        substitutionDepth = 1;
      } else if (quote === '"' && character === '`') backtick = true;
      continue;
    }
    if (character === "'" || character === '"') {
      quote = character;
      current += character;
      continue;
    }
    if ((character === '$' || ['<', '>', '='].includes(character)) && next === '(') {
      current += `${character}${next}`;
      substitutionDepth = 1;
      index += 1;
      continue;
    }
    if (character === '`') {
      backtick = true;
      current += character;
      continue;
    }
    if (character === '\\' && next === '\n') {
      current += `${character}${next}`;
      index += 1;
      continue;
    }
    if (['&', '|'].includes(character) && current.endsWith('>')) {
      current += character;
      continue;
    }
    if ([';', '&', '|', '(', ')', '{', '}', '\n'].includes(character)) {
      flush();
      continue;
    }
    if (character === '!' && current.trim() === '') {
      flush();
      continue;
    }
    current += character;
  }
  flush();
  return segments;
}

function shellFunctionBodies(text) {
  const bodies = [];
  for (const match of text.matchAll(/(?:\bfunction\s+[A-Za-z_][A-Za-z0-9_]*|\b[A-Za-z_][A-Za-z0-9_]*\s*\(\s*\))\s*\{/g)) {
    let depth = 1;
    let quote = null;
    for (let index = match.index + match[0].length; index < text.length; index += 1) {
      const character = text[index];
      if (quote) {
        if (character === '\\' && ['"', 'ansi'].includes(quote)) index += 1;
        else if ((quote === 'ansi' && character === "'") || character === quote) quote = null;
        continue;
      }
      if (character === '#' && /(?:^|[\s;{}])/.test(text[index - 1] || ' ')) {
        while (index < text.length && text[index] !== '\n') index += 1;
      } else if (character === '$' && text[index + 1] === "'") {
        quote = 'ansi';
        index += 1;
      } else if (character === "'" || character === '"') quote = character;
      else if (character === '{') depth += 1;
      else if (character === '}' && --depth === 0) {
        bodies.push(text.slice(match.index + match[0].length, index));
        break;
      }
    }
  }
  return bodies;
}

function shellFunctionNames(text) {
  return new Set([...text.matchAll(
    /(?:\bfunction\s+([A-Za-z_][A-Za-z0-9_]*)|\b([A-Za-z_][A-Za-z0-9_]*)\s*\(\s*\))\s*\{/g
  )].map((match) => (match[1] || match[2]).toLowerCase()));
}

function shellExecutableBodyText(value) {
  let output = '';
  let quote = null;
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (quote) {
      if (character === '\\' && ['"', 'ansi'].includes(quote)) index += 1;
      else if ((quote === 'ansi' && character === "'") || character === quote) quote = null;
      else if (quote === '"' && (character === '`' ||
          (character === '$' && value[index + 1] === '('))) output += character;
      continue;
    }
    if (character === '#' && /(?:^|[\s;{}])/.test(value[index - 1] || ' ')) {
      while (index < value.length && value[index] !== '\n') index += 1;
      output += '\n';
    } else if (character === '$' && value[index + 1] === "'") {
      quote = 'ansi';
      index += 1;
    } else if (character === "'" || character === '"') quote = character;
    else output += character;
  }
  return output;
}

function jsonInstructionText(text, recordPath) {
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new Error(`${recordPath}: JSON resource is invalid: ${error.message}`);
  }
  const strings = [];
  const structuredExecutable = (candidate, allowUnknown = false) => {
    if (typeof candidate !== 'string') return null;
    const basename = path.posix.basename(candidate.replace(/\\/g, '/')).toLowerCase()
      .replace(/\.exe$/, '');
    if (!/^[a-z0-9_.+-]+$/.test(basename)) return null;
    return allowUnknown || ['git', 'gh'].includes(basename)
      ? basename
      : null;
  };
  const structuredArgvText = (argv) => {
    if (!/^[A-Za-z0-9_./+~:@-]+$/.test(argv[0])) {
      throw new Error(`${recordPath}: JSON argv executable token is unsafe`);
    }
    if (argv.some((entry) => /[\0\r\n]/.test(entry))) {
      throw new Error(`${recordPath}: JSON argv token contains control characters`);
    }
    const shellQuotedArgs = argv.slice(1).map((entry) =>
      `'${entry.replace(/'/g, `'\"'\"'`)}'`
    );
    return `Run ${[argv[0], ...shellQuotedArgs].join(' ')}`;
  };
  const visit = (item) => {
    if (typeof item === 'string') {
      strings.push(item);
      return;
    }
    if (Array.isArray(item)) {
      throw new Error(`${recordPath}: JSON resource contains an untyped command/data array`);
    }
    if (item && typeof item === 'object') {
      if (item.type === 'data' || item.type === 'argv') {
        assert(Object.keys(item).every((key) => ['type', 'value'].includes(key)) &&
          Object.hasOwn(item, 'value'),
        `${recordPath}: JSON typed node must contain only type and value`);
        if (item.type === 'argv') {
          assert(Array.isArray(item.value) && item.value.length > 1 &&
            item.value.every((entry) => typeof entry === 'string') &&
            /^[^\s]+$/.test(item.value[0]),
          `${recordPath}: JSON argv node is incomplete`);
          strings.push(structuredArgvText(item.value));
        }
        return;
      }
      let consumedExecutableKey = null;
      let consumedArgsKey = null;
      const executableKeys = ['command', 'cmd', 'executable', 'tool']
        .filter((key) => Object.hasOwn(item, key));
      const objectArgsKeys = ['args', 'argv', 'arguments']
        .filter((key) => Object.hasOwn(item, key));
      const arrayExecutables = executableKeys.filter((key) =>
        /^(?:cmd|command)$/.test(key) &&
        Array.isArray(item[key]) && item[key].length > 0 &&
        item[key].every((entry) => typeof entry === 'string')
      );
      const recognizedExecutables = executableKeys
        .filter((key) => objectArgsKeys.length > 0 && structuredExecutable(item[key], true));
      if (arrayExecutables.length > 0) {
        assert(executableKeys.length === 1 && arrayExecutables.length === 1,
          `${recordPath}: JSON resource contains ambiguous executable fields`);
        const executableKey = arrayExecutables[0];
        const command = item[executableKey];
        assert(command.length > 1 && /^[^\s]+$/.test(command[0]),
          `${recordPath}: JSON resource contains an incomplete command array`);
        strings.push(structuredArgvText(command));
        consumedExecutableKey = executableKey;
      } else if (recognizedExecutables.length > 0) {
        assert(executableKeys.length === 1 && recognizedExecutables.length === 1,
          `${recordPath}: JSON resource contains ambiguous executable fields`);
        const executableKey = recognizedExecutables[0];
        const executable = structuredExecutable(item[executableKey], true);
        const argsKeys = objectArgsKeys;
        if (argsKeys.length !== 1 || !Array.isArray(item[argsKeys[0]]) ||
            item[argsKeys[0]].length === 0 ||
            !item[argsKeys[0]].every((entry) => typeof entry === 'string')) {
          throw new Error(`${recordPath}: JSON resource contains an incomplete command structure`);
        }
        const argsKey = argsKeys[0];
        assert(!item[argsKey].some((entry) => structuredExecutable(entry)),
          `${recordPath}: JSON resource contains an incomplete nested executable argument`);
        strings.push(structuredArgvText([executable, ...item[argsKey]]));
        consumedExecutableKey = executableKey;
        consumedArgsKey = argsKey;
      } else if (objectArgsKeys.length > 0 &&
          executableKeys.some((key) => typeof item[key] === 'string')) {
        throw new Error(`${recordPath}: JSON resource contains an incomplete command structure`);
      }
      for (const [key, nested] of Object.entries(item)) {
        strings.push(key);
        if (key === consumedExecutableKey || key === consumedArgsKey) continue;
        visit(nested);
      }
    }
  };
  visit(value);
  if (strings.some((entry) => structuredExecutable(entry.trim()))) {
    throw new Error(`${recordPath}: JSON resource contains an incomplete command-shaped string`);
  }
  return strings.join('\n');
}

function instructionText(record) {
  return path.posix.extname(record.path) === '.json'
    ? jsonInstructionText(record.text, record.path)
    : record.text;
}

function hasFragmentedSensitiveShellTokens(value) {
  const records = shellTokenRecords(value);
  const sensitive = /^(?:git|gh|status|branch|diff|log|show|rev-parse|rev-list|merge-base|cat-file|ls-files|ls-tree|grep|blame|describe|add|commit|push|rebase|merge|reset|restore|pr|issue|api|auth|repo|run|workflow)$/i;
  return (records.some((token) => token.dynamic || token.executes) &&
      records.some((token) => sensitive.test(token.value))) ||
    records.some((token) => token.raw !== token.value && sensitive.test(token.value));
}

function shellInterpreter(value) {
  return /^(?:ash|bash|csh|dash|fish|ksh|mksh|pdksh|sh|tcsh|yash|zsh)$/i
    .test(path.posix.basename(value || ''));
}

function shellFenceLanguage(value) {
  return value === 'shell' || shellInterpreter(value) ||
    /^(?:bat|batch|cmd|powershell|ps1|pwsh)$/i.test(value);
}

function stripMarkdownBlockquote(line) {
  return line.replace(/^\s*(?:>\s*)+/, '');
}

function markdownFence(line) {
  const raw = line.replace(/\r$/, '');
  const prefix = /^(?: {0,3}>[ \t]?)* {0,3}/.exec(raw)?.[0] || '';
  const match = /^(`{3,}|~{3,})([^\r\n]*)$/.exec(raw.slice(prefix.length));
  if (!match) return null;
  const info = match[2].trim();
  if (match[1][0] === '`' && info.includes('`')) return null;
  const language = /^([A-Za-z0-9_-]+)/.exec(info)?.[1] || '';
  return {
    0: match[0],
    1: language,
    language,
    info,
    marker: match[1][0],
    length: match[1].length
  };
}

function markdownFenceCloses(openFence, candidate) {
  return Boolean(openFence && candidate &&
    !candidate.info &&
    candidate.marker === openFence.marker &&
    candidate.length >= openFence.length);
}

function assertNoPowerShellExpressionInvocation(text, recordPath) {
  const assertStaticPowerShellLine = (line) => {
    let quote = null;
    let code = '';
    for (let index = 0; index < line.length; index += 1) {
      const character = line[index];
      if (quote) {
        if (character === '`') {
          code += '  ';
          index += 1;
        } else {
          if (character === quote) quote = null;
          code += ' ';
        }
      } else if (character === "'" || character === '"') {
        quote = character;
        code += ' ';
      } else if (character === '#') {
        break;
      } else {
        code += character;
      }
    }
    const callOperator = /(?:^|[\s;|({])&(?![&=])(?=\s*\S)/.test(code);
    const dynamicDotSource = /(?:^|[;|({])\s*\.\s+\S/.test(code) ||
      /(?:^|[;|({])\s*\.\s+['"]/.test(line);
    const expressionCommand = /\b(?:iex|icm|sajb|saps|Invoke-Expression|Invoke-Command|Start-Job|Start-Process)\b/i
      .test(code) || /\b(?:Import-Alias|New-Alias|Set-Alias|ipal|nal|sal)\b/i.test(code) ||
      /\b(?:Import-Module|ipmo)\b/i.test(code) ||
      /\b(?:New-Item|Set-Item)\b[^;|\n]*\bAlias:/i.test(code) ||
      /\b(?:New-Item|Set-Item)\b[^;|\n]*\bFunction:/i.test(code) ||
      /\b(?:filter|function)\s+(?:(?:global|local|private|script):)?[A-Za-z_][\w-]*/i
        .test(code) ||
      /(?:^|[;|({])\s*(?:cmd(?:\.exe)?|powershell(?:\.exe)?|pwsh)\b[^;|\n]*(?:\/[ck]\b|-Command\b|-EncodedCommand\b)/i
        .test(code) ||
      /\b(?:(?:System\.)?Diagnostics\.Process|ProcessStartInfo|System\.Management\.Automation\.PowerShell)\b/i
        .test(code) ||
      /\b(?:Get-WmiObject|Invoke-CimMethod|Invoke-WmiMethod|Win32_Process|wmic)\b|\[wmiclass\]/i
        .test(code) ||
      (/\b(?:WScript\.Shell|Shell\.Application|GetTypeFromProgID|CreateObject)\b/i
        .test(code) || /(?:^|\s)-ComObject\b/i.test(code)) ||
      /\[scriptblock\]\s*::\s*Create\b/i.test(code);
    const sensitiveEnvironment = '(?:BASH_ENV|ENV|HOME|NODE_OPTIONS|NODE_PATH|PATH|PATHEXT|SHELL|SSH_AUTH_SOCK|' +
      'XDG_CONFIG_HOME|GIT_[A-Z0-9_]+|LD_(?:LIBRARY_PATH|PRELOAD)|DYLD_[A-Z0-9_]+|' +
      'PARALLEL|RIPGREP_CONFIG_PATH|TAPE|TAR_OPTIONS)';
    const environmentMutation = new RegExp(
      `\\$env:${sensitiveEnvironment}\\s*(?:[-+*/%]?=)`, 'i'
    ).test(code) || /\b(?:Add-Content|Clear-Content|Clear-Item|Copy-Item|Move-Item|New-Item|Out-File|Remove-Item|Rename-Item|Set-Content|Set-Item|Tee-Object|ac|ci|clc|copy|cp|cpi|del|erase|mi|move|mv|ni|rd|ren|ri|rm|rmdir|rni|sc|si)\b[^;|\n]*\bEnv:/i
      .test(`${code}\n${line}`) || /\bSetEnvironmentVariable\b|\[Environment\]\s*::/i.test(code);
    assert(!environmentMutation,
      `${recordPath}: candidate contains unsupported Git shell environment mutation`);
    assert(!callOperator && !dynamicDotSource && !expressionCommand,
      `${recordPath}: candidate contains unsupported PowerShell expression invocation`);
  };
  let activeFence = null;
  for (const line of text.split('\n')) {
    const fence = markdownFence(line);
    if (fence) {
      if (!activeFence) {
        activeFence = fence;
        continue;
      }
      if (markdownFenceCloses(activeFence, fence)) {
        activeFence = null;
        continue;
      }
    }
    if (!/^(?:powershell|ps1|pwsh)$/.test(activeFence?.language.toLowerCase() || '')) continue;
    assertStaticPowerShellLine(stripMarkdownBlockquote(line));
  }
  for (const context of shellCommandContexts(text)) {
    if (!/(?:^|[;|({])\s*&\s*[$('"]|\b(?:iex|icm|sajb|saps|Invoke-Expression|Invoke-Command|Start-Job|Start-Process|Import-Alias|New-Alias|Set-Alias|Import-Module|ipmo|ipal|nal|sal)\b|\b(?:New-Item|Set-Item)\b[^;|\n]*(?:Alias|Function):|\b(?:(?:System\.)?Diagnostics\.Process|ProcessStartInfo|System\.Management\.Automation\.PowerShell|WScript\.Shell|Shell\.Application|GetTypeFromProgID|CreateObject|SetEnvironmentVariable|Get-WmiObject|Invoke-CimMethod|Invoke-WmiMethod|Win32_Process|wmic)\b|\[wmiclass\]|\$env:|\bEnv:|\[Environment\]\s*::|(?:^|\s)-ComObject\b|\[scriptblock\]\s*::\s*Create\b/i
      .test(context)) continue;
    for (const line of context.split('\n')) assertStaticPowerShellLine(line);
  }
}

function assertNoWindowsCommandDynamicInvocation(text, recordPath) {
  const logicalLines = (value) => {
    const lines = [];
    let current = '';
    for (const line of value.split('\n')) {
      current += line.replace(/\r$/, '');
      const trailingCarets = /(\^+)$/.exec(current)?.[1].length || 0;
      if (trailingCarets % 2 === 1) {
        continue;
      }
      lines.push(current);
      current = '';
    }
    if (current) lines.push(current);
    return lines;
  };
  const assertStaticCommandLine = (line) => {
    const caretNormalized = line.replace(/\^(.)/g, '$1');
    const variableNormalized = line.replace(/%[^%\r\n]+%|![^!\r\n]+!/g, '');
    const fullyNormalized = caretNormalized.replace(/%[^%\r\n]+%|![^!\r\n]+!/g, '');
    const sensitiveCommand = /\b(?:status|branch|diff|log|show|rev-parse|rev-list|merge-base|cat-file|ls-files|ls-tree|grep|blame|describe|add|commit|push|rebase|merge|reset|restore|pr|issue|api|auth|repo|run|workflow)\b/i
      .test(`${line}\n${caretNormalized}\n${variableNormalized}\n${fullyNormalized}`);
    const fragmentedExecutable = (!/\b(?:git|gh)\b/i.test(line) &&
      (/\b(?:git|gh)\b/i.test(caretNormalized) || /\b(?:git|gh)\b/i.test(variableNormalized) ||
        /\b(?:git|gh)\b/i.test(fullyNormalized)));
    const dynamicToken = /%[^%\r\n]+%|![^!\r\n]+!|(?:^|[&|()]\s*)%[*0-9A-Za-z](?:\b|~)/.test(line);
    const dynamicExecutable = /(?:^|[&|()]|\b(?:call|do))\s*"?(?:%[^%\r\n]+%|![^!\r\n]+!|%[*0-9A-Za-z](?:\b|~))/i
      .test(line);
    const dynamicInvocation = dynamicExecutable || (sensitiveCommand && dynamicToken);
    const dynamicAlias = /\bdoskey\b[^\r\n]*(?:\bgit\b|\bgh\b)/i.test(line);
    const subprocessOrReparse = /(?:^|[&|()])\s*(?:(?:cmd(?:\.exe)?|powershell(?:\.exe)?|pwsh)\b[^&|\r\n]*(?:\/[ck]\b|-Command\b|-EncodedCommand\b)|call\b|start(?=\s|$)|(?:cscript|mshta|rundll32|wscript)(?:\.exe)?\b|for\s+\/f\b)/i
      .test(line);
    const sensitiveEnvironment = '(?:BASH_ENV|ENV|HOME|NODE_OPTIONS|NODE_PATH|PATH|PATHEXT|SHELL|' +
      'SSH_AUTH_SOCK|XDG_CONFIG_HOME|GIT_[A-Z0-9_]+|LD_(?:LIBRARY_PATH|PRELOAD)|' +
      'DYLD_[A-Z0-9_]+|PARALLEL|RIPGREP_CONFIG_PATH|TAPE|TAR_OPTIONS)';
    const environmentMutation = new RegExp(
      `\\b(?:set(?:\\s+\\/[ap])?\\s+"?${sensitiveEnvironment}\\s*=|` +
      `setx(?:\\.exe)?(?:\\s+\\/[A-Za-z]+)*\\s+"?${sensitiveEnvironment}(?=\\s|"))`,
      'i'
    ).test(line);
    assert(!environmentMutation,
      `${recordPath}: candidate contains unsupported Git shell environment mutation`);
    assert(!fragmentedExecutable && !dynamicInvocation && !dynamicAlias && !subprocessOrReparse,
      `${recordPath}: candidate contains unsupported Windows command dynamic invocation`);
  };
  let activeFence = null;
  let fenceLines = [];
  for (const line of text.split('\n')) {
    const fence = markdownFence(line);
    if (fence) {
      if (!activeFence) {
        activeFence = fence;
        continue;
      }
      if (markdownFenceCloses(activeFence, fence)) {
        if (/^(?:bat|batch|cmd)$/.test(activeFence.language.toLowerCase())) {
          for (const commandLine of logicalLines(fenceLines.join('\n'))) {
            assertStaticCommandLine(commandLine);
          }
        }
        activeFence = null;
        fenceLines = [];
        continue;
      }
    }
    if (/^(?:bat|batch|cmd)$/.test(activeFence?.language.toLowerCase() || '')) {
      fenceLines.push(stripMarkdownBlockquote(line));
    }
  }
  if (/^(?:bat|batch|cmd)$/.test(activeFence?.language.toLowerCase() || '')) {
    for (const commandLine of logicalLines(fenceLines.join('\n'))) {
      assertStaticCommandLine(commandLine);
    }
  }
  for (const context of shellCommandContexts(text)) {
    for (const line of logicalLines(context)) {
      const normalized = line.replace(/\^(.)/g, '$1');
      const windowsSyntax = /(?:^|[&|()])\s*(?:cmd(?:\.exe)?\b|call\b|start(?=\s|$)|powershell(?:\.exe)?\b|pwsh\b|cscript(?:\.exe)?\b|mshta(?:\.exe)?\b|rundll32(?:\.exe)?\b|wscript(?:\.exe)?\b|for\s+\/f\b)/i
        .test(normalized) || /%[^%\r\n]+%|![^!\r\n]+!|\^/.test(line);
      if (!windowsSyntax) continue;
      assertStaticCommandLine(line);
    }
  }
}

function assertNoFragmentedExecutable(text, recordPath) {
  const fragmentedContinuation = [...text.matchAll(
    /[^\r\n]*(?:g\\\r?\n(?:it|h)|gi\\\r?\nt)[^\r\n]*/gi
  )].some((match) => {
    const logicalLine = normalizeMarkdownCommandLine(
      match[0].replace(/\\\r?\n/g, '')
    );
    return shellCommandSegments(logicalLine).some((segment) => {
      const records = shellTokenRecords(segment.trim());
      const executableIndex = shellExecutableIndex(records);
      if (executableIndex < 0) return false;
      return /^(?:git|gh)$/i.test(records[executableIndex]?.value || '');
    });
  });
  if (fragmentedContinuation) {
    throw new Error(`${recordPath}: candidate contains fragmented Git/GitHub executable text`);
  }
  if (shellFunctionBodies(text).some((body) =>
    /\b(?:git|gh)\b|\$\(|`/i.test(shellExecutableBodyText(body))
  )) {
    throw new Error(`${recordPath}: candidate contains fragmented Git/GitHub executable text`);
  }
  const commandContexts = shellCommandContexts(text);
  const quotedOrDynamic = commandContexts.some((context) => {
    const normalized = normalizeMarkdownCommandLine(context).replace(/^\$\s+/, '');
    if (/\beval\b|\benv\s+(?:-\S+\s+)*(?:-S\S*|--split-string(?:=|\b))/i.test(normalized)) {
      return true;
    }
    const commandStart = String.raw`(?:^|(?:;|&&|\|\|)\s*)(?:then\s+)?(?:[A-Z_][A-Z0-9_]*(?:\[[^\]\n]+\])?\s*(?:\+?=)\S*\s+)*(?:(?:(?:builtin|command|exec|nice|nohup|time)\s+(?:-[^\s]+\s+)*)|(?:env\s+(?:(?:-[^\s]+|[A-Z_][A-Z0-9_]*=\S+)\s+)*))?`;
    if (new RegExp(`${commandStart}(?:alias\\b|[^\\s;&|]*\\$\\(|[^\\s;&|]*\\$\\{|[^\\s;&|]*\u0060|\\$'|\\$[A-Za-z_][A-Za-z0-9_]*)`, 'i').test(normalized)) {
      return true;
    }
    for (const segment of shellCommandSegments(normalized)) {
      const records = shellTokenRecords(segment.trim().replace(/^then\s+/, ''));
      const executableIndex = shellExecutableIndex(records);
      if (executableIndex === -1) return true;
      if (executableIndex === -2) continue;
      const executable = records[executableIndex];
      if (!executable) continue;
      if (executable.dynamic || executable.executes) return true;
      const executableName = path.posix.basename(executable.value);
      if (shellInterpreter(executableName)) {
        const shellValueOptions = new Set([
          '--init-file', '--rcfile', '-O', '-o'
        ]);
        for (let optionIndex = executableIndex + 1; optionIndex < records.length;) {
          const option = records[optionIndex].value;
          if (option === '--' || !option.startsWith('-')) break;
          if (/^-[^-]*c/.test(option) || /^--command(?:=|$)/.test(option) ||
              (executableName === 'fish' &&
                (/^-[^-]*C/.test(option) || /^--init-command(?:=|$)/.test(option)))) return true;
          if (shellValueOptions.has(option)) optionIndex += 2;
          else optionIndex += 1;
        }
      }
      if (shellSubprocessOptionHasFragmentedExecutable(
        executableName, records.slice(executableIndex + 1)
      )) return true;
      if (!shellInvocationIsNonLaunching(executableName, records.slice(executableIndex + 1)) &&
          !['git', 'gh'].includes(executableName)) {
        const argumentsContainFragment = records.slice(executableIndex + 1).some((token) =>
          (/^(?:git|gh)$/i.test(token.value) && !/^(?:git|gh)$/i.test(token.raw)) ||
          token.dynamic || token.executes || /\$\(|`|['"]{2}|\\[^\s]/.test(token.raw)
        );
        const nestedCommandFragment = records.slice(executableIndex + 1).some((token) =>
          hasFragmentedSensitiveShellTokens(token.value)
        ) || hasFragmentedSensitiveShellTokens(
          records.slice(executableIndex + 1).map((token) => token.raw).join(' ')
        );
        if (argumentsContainFragment &&
            (hasFragmentedSensitiveShellTokens(segment) || nestedCommandFragment)) {
          return true;
        }
      }
      if (/^(?:git|gh)$/i.test(executable.value) && !/^(?:git|gh)$/i.test(executable.raw)) return true;
      if (executable.value === 'hash' && records[executableIndex + 1]?.value === '-p') {
        const target = records[executableIndex + 2];
        if (target && (target.dynamic || /(?:^|\/)(?:git|gh)$/.test(target.value))) return true;
      }
      if (executable.value === 'hash' && records[executableIndex + 1]?.value.startsWith('-p')) {
        const option = records[executableIndex + 1];
        const targetValue = option.value.slice(2) || records[executableIndex + 2]?.value || '';
        const targetRaw = option.raw.slice(2) || records[executableIndex + 2]?.raw || '';
        if (/(?:^|\/)(?:git|gh)$/.test(targetValue.replace(/['"\\]/g, '')) ||
            /[$`]/.test(targetRaw)) return true;
      }
    }
    return false;
  });
  assert(!quotedOrDynamic,
    `${recordPath}: candidate contains fragmented Git/GitHub executable text`);
}

function shellLogicalLines(text) {
  const lines = [];
  let current = '';
  for (const line of text.split('\n')) {
    current += current ? `\n${line}` : line;
    let quote = null;
    let codeEnd = line.length;
    for (let index = 0; index < line.length; index += 1) {
      const character = line[index];
      if (quote) {
        if (character === '\\' && quote === '"') index += 1;
        else if (character === quote) quote = null;
      } else if (character === "'" || character === '"') quote = character;
      else if (character === '#' && (index === 0 || /[\s;&|()]/.test(line[index - 1]))) {
        codeEnd = index;
        break;
      } else if (character === '\\') index += 1;
    }
    const trailingBackslashes = /(\\+)\s*$/.exec(line.slice(0, codeEnd))?.[1].length || 0;
    if (trailingBackslashes % 2 === 1) continue;
    lines.push(current);
    current = '';
  }
  if (current) lines.push(current);
  return lines;
}

function shellCommandContexts(text) {
  const contexts = [];
  let activeFence = null;
  let fenceLines = [];
  let frontmatter = null;
  for (const rawLine of shellLogicalLines(text)) {
    if (frontmatter === null) {
      if (rawLine.trim() === '---') {
        frontmatter = true;
        continue;
      }
      frontmatter = false;
    } else if (frontmatter) {
      if (rawLine.trim() === '---') frontmatter = false;
      continue;
    }
    const fence = markdownFence(rawLine);
    if (fence) {
      if (!activeFence) {
        activeFence = {
          ...fence,
          kind: !fence.info || shellFenceLanguage(fence.language) ? 'shell' : 'other'
        };
        continue;
      }
      if (markdownFenceCloses(activeFence, fence)) {
        if (activeFence.kind === 'shell' && fenceLines.length > 0) {
          contexts.push(fenceLines.join('\n'));
        }
        activeFence = null;
        fenceLines = [];
        continue;
      }
    }
    if (activeFence?.kind === 'other') continue;
    const commandLine = activeFence?.kind === 'shell'
      ? stripMarkdownBlockquote(rawLine).trim()
      : normalizeMarkdownCommandLine(rawLine);
    const markdownTableRow = !activeFence && /^\s*\|.*\|\s*$/.test(rawLine);
    const markdownHeading = !activeFence && /^\s*#{1,6}\s/.test(rawLine);
    if (activeFence?.kind === 'shell') {
      contexts.push(commandLine);
      fenceLines.push(commandLine);
    }
    for (const match of rawLine.matchAll(/`([^`]+)`/g)) {
      if (/^\$sd0x-dev-flow-codex:[a-z0-9][a-z0-9-]*(?:\s+[^;&|`$()]*)?$/.test(
        match[1]
      )) continue;
      const before = rawLine.slice(0, match.index);
      const after = rawLine.slice(match.index + match[0].length).trim();
      if (/^(?:\.?\.?\/)?[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*\.[A-Za-z0-9_-]+$/.test(
        match[1]
      ) && !/\b(?:run|execute|invoke|call|command)\s*$/i.test(before)) continue;
      const inlineUnknownCommand = shellUnknownExecutableCandidate(match[1]) &&
        (!/^[A-Za-z0-9_]+$/.test(match[1]) || !after ||
          /^(?:[-—:]\s*)?(?:call|command|execute|invoke|run)\b/i.test(after));
      if (/\b(?:run|execute|invoke|call|type|issue|perform|please|use(?:\s+[^`\n]{0,80}?command\s*:?)?)\s*$/i.test(before) ||
          (markdownListCommand(rawLine) &&
            (/^(?:\$\s*)?(?:git|gh|cmd(?:\.exe)?\b|call\b|start\b|powershell(?:\.exe)?\b|pwsh\b|[A-Z_][A-Z0-9_]*(?:\[[^\]]+\])?\s*(?:\+?=)|declare\b|export\b|getopts\b|local\b|mapfile\b|read(?:array)?\b|readonly\b|set(?:env)?\b|trap\b|typeset\b|unset(?:env)?\b|env\b|printf\s+-v(?=\s|['"]?[A-Za-z_]))/.test(match[1]) ||
              inlineUnknownCommand ||
              /^`[^`]+`(?:[.,;:]?$|\s+(?:[-—:]\s*)?(?:call|command|execute|invoke|run)\b)/i
                .test(commandLine)))) {
        contexts.push(match[1]);
      } else if (/^[A-Za-z_][A-Za-z0-9_]*(?:\[[^\]]+\])?\+?=\S+\s+[\s\S]*\b(?:git|gh)\b/i.test(match[1])) {
        contexts.push(match[1]);
      } else if (/\b(?:git|gh)\b/i.test(match[1])) {
        contexts.push(match[1]);
      } else if (hasFragmentedSensitiveShellTokens(match[1])) {
        contexts.push(match[1]);
      } else if (/(?:^|[;|({])\s*&\s*[$('"]|\b(?:Invoke-Expression|Invoke-Command|Start-Job|Start-Process|Set-Alias)\b|\b(?:(?:System\.)?Diagnostics\.Process|ProcessStartInfo)\b|%[^%\r\n]+%|![^!\r\n]+!|\^/i.test(match[1])) {
        contexts.push(match[1]);
      }
    }
    if (markdownTableRow || markdownHeading) continue;
    if (/^(?: {4}|\t)/.test(rawLine)) contexts.push(commandLine);
    if (/^(?:\$\s+)?(?:[A-Z_][A-Z0-9_]*(?:\[[^\]]+\])?\s*(?:\+?=)|call\b|cmd(?:\.exe)?\b|declare\b|export\b|getopts\b|local\b|mapfile\b|path\b|powershell(?:\.exe)?\b|pwsh\b|read(?:array)?\b|readonly\b|set(?:env|x)?\b|start\b|trap\b|typeset\b|unset(?:env)?\b|env\b|printf\s+-v(?=\s|['"]?[A-Za-z_])|source\b|\.\s|git\b|gh\b)/.test(commandLine)) {
      contexts.push(commandLine.replace(/^\$\s+/, ''));
    } else if (/^(?:&\s*[$('"]|[^\s;&|]*(?:%[^%\r\n]+%|![^!\r\n]+!|\^)[^\s;&|]*(?:\s+|$)|\$env:|(?:iex|icm|sajb|saps|Invoke-Expression|Invoke-Command|Start-Job|Start-Process|Import-Alias|New-Alias|Set-Alias|Import-Module|ipmo|ipal|nal|sal|Get-WmiObject|Invoke-CimMethod|Invoke-WmiMethod|wmic)\b|Win32_Process\b|\[wmiclass\]|New-Object\b[^;|\n]*-ComObject\b|(?:Add-Content|Clear-Content|Clear-Item|Copy-Item|Move-Item|New-Item|Out-File|Remove-Item|Rename-Item|Set-Content|Set-Item|Tee-Object|ac|ci|clc|copy|cp|cpi|del|erase|mi|move|mv|ni|rd|ren|ri|rm|rmdir|rni|sc|si)\b[^;|\n]*Env:|(?:New-Item|Set-Item)\b[^;|\n]*(?:Alias|Function):|\[(?:(?:System\.)?Diagnostics\.Process|System\.Management\.Automation\.PowerShell|Environment)\b)/i.test(commandLine)) {
      contexts.push(commandLine);
    } else if (/^(?:ac|Add-Content|clc|Clear-Content|Clear-Item|cli|copy|Copy-Item|Copy-ItemProperty|cp|cpi|cpp|Export-Clixml|Export-Csv|mi|Move-Item|Move-ItemProperty|mp|mv|New-Item|New-ItemProperty|ni|np|Out-File|Remove-Item|Remove-ItemProperty|Rename-Item|Rename-ItemProperty|ri|rm|rni|rp|sc|Set-Acl|Set-Content|Set-Item|Set-ItemProperty|si|sp|tee|Tee-Object|attrib|cipher|compact|del|epcsv|erase|fsutil|icacls|md|mkdir|mklink|move|rd|reg(?:\.exe)?|ren|rename|replace|rmdir|robocopy|takeown|xcopy|curl|wget|tar|zip|unzip|7z|gzip|gunzip|bzip2|bunzip2|xz|unxz|Invoke-RestMethod|Invoke-WebRequest|Start-BitsTransfer|irm|iwr|npm|npx|pnpm|yarn|bun|pip\d*|pipx|poetry|uv|cargo|gem|composer|dotnet|go|brew)\b/i.test(commandLine) &&
        shellKnownCliCommandCandidate(commandLine)) {
      contexts.push(commandLine);
    } else if (markdownListCommand(rawLine) &&
        shellUnknownExecutableCandidate(commandLine)) {
      contexts.push(commandLine);
    }
    for (const action of commandLine.matchAll(/\b(run|execute|invoke|call|type|issue|use|perform|please|set|configure)\b\s+/ig)) {
      if (activeFence?.kind === 'shell' && action[1].toLowerCase() === 'set') continue;
      const actionPrefix = commandLine.slice(0, action.index).trimEnd();
      const imperativeAction = !actionPrefix ||
        /(?:^|\b)(?:and|next|please|then)$|[.;:]$|,\s*(?:and|then)$/i.test(actionPrefix);
      if (!imperativeAction) continue;
      const rawCandidate = commandLine.slice(action.index + action[0].length);
      const inlineCommand = /^`([^`]*)`/.exec(rawCandidate);
      let candidate = inlineCommand ? inlineCommand[1] : rawCandidate;
      if (['set', 'configure'].includes(action[1].toLowerCase())) {
        candidate = candidate
          .replace(/,\s*then\s+/i, '; ')
          .replace(/\s+and\s+run\s+/i, '; ');
      }
      const explicitUnknownUse = shellUnknownExecutableCandidate(candidate) ||
        !shellUseCandidateLooksProse(candidate);
      if (action[1].toLowerCase() !== 'use' ||
          /^(?:\$\s*)?(?:git\b|gh\b|[A-Z_][A-Z0-9_]*(?:\[[^\]]+\])?\s*(?:\+?=)|declare\b|export\b|getopts\b|local\b|mapfile\b|read(?:array)?\b|readonly\b|set(?:env)?\b|trap\b|typeset\b|unset(?:env)?\b|env\b|printf\s+-v(?=\s|['"]?[A-Za-z_])|source\b|\.\s)/.test(candidate) ||
          explicitUnknownUse) {
        contexts.push(candidate);
      }
    }
  }
  return sortedUnique(contexts);
}

function shellPersistentBlocks(text) {
  const blocks = [];
  let current = [];
  const flush = () => {
    if (current.length > 1) blocks.push(current.join('\n'));
    current = [];
  };
  for (const rawLine of shellLogicalLines(text)) {
    if (markdownFence(rawLine)) {
      flush();
      continue;
    }
    const commandLine = normalizeMarkdownCommandLine(rawLine).replace(/^\$\s+/, '');
    const direct = /^(?:[A-Z_][A-Z0-9_]*(?:\[[^\]]+\])?\+?=|:|\.\s|declare\b|env\b|export\b|getopts\b|git\b|gh\b|local\b|mapfile\b|parallel\b|printf\s+-v(?=\s|['"]?[A-Za-z_])|read(?:array)?\b|readonly\b|rg\b|set(?:env)?\b|source\b|trap\b|typeset\b|unset(?:env)?\b)/.test(commandLine) ||
      /^(?: {4}|\t)/.test(rawLine);
    if (direct) current.push(commandLine);
    else flush();
  }
  flush();
  return blocks;
}

function shellPrintfVariableTarget(args) {
  for (let index = 0; index < args.length; index += 1) {
    const token = args[index];
    if (token === '--' || token === '-' || !token.startsWith('-')) return null;
    if (token === '-v') return { index: index + 1, value: args[index + 1] || '' };
    const attached = /^-v(.+)$/.exec(token);
    if (attached) return { index, value: attached[1] };
  }
  return null;
}

function trapBodyMutatesGitEnvironment(value, affectsGit) {
  const namerefs = new Map();
  const resolvedName = (initialName) => {
    let name = initialName;
    const seen = new Set();
    while (namerefs.has(name) && namerefs.get(name) && !seen.has(name)) {
      seen.add(name);
      name = namerefs.get(name);
    }
    return name;
  };
  const assignment = (token) => /^([A-Za-z_][A-Za-z0-9_]*)(?:\[[^\]]+\])?\+?=(.*)$/.exec(token);
  const persistentBuiltins = new Set([':', 'export', 'readonly', 'typeset', 'declare', 'unset']);
  for (const segment of shellCommandSegments(value)) {
    const records = shellTokenRecords(segment);
    const executableIndex = shellExecutableIndex(records);
    if (executableIndex < 0) continue;
    const executable = records[executableIndex];
    const prefixAssignments = records.slice(0, executableIndex)
      .map((token) => assignment(token.value)).filter(Boolean);
    if (!executable || persistentBuiltins.has(executable.value)) {
      for (const binding of prefixAssignments) {
        if (affectsGit(resolvedName(binding[1]))) return true;
        if (namerefs.has(binding[1]) && !namerefs.get(binding[1])) {
          namerefs.set(binding[1], binding[2]);
        }
      }
    }
    if (!executable) continue;
    const command = executable.value;
    const args = records.slice(executableIndex + 1).map((token) => token.value);
    if (/^(?:git|gh)$/i.test(command) && prefixAssignments.length > 0) return true;
    const envIndex = records.slice(0, executableIndex).findIndex((token) =>
      path.posix.basename(token.value) === 'env'
    );
    if (envIndex >= 0 && /^(?:git|gh)$/i.test(command)) {
      for (let index = envIndex + 1; index < executableIndex; index += 1) {
        if (['-u', '--unset'].includes(records[index].value)) {
          if (affectsGit(records[index + 1]?.value)) return true;
          index += 1;
        } else if (records[index].value.startsWith('--unset=')) {
          if (affectsGit(records[index].value.slice('--unset='.length))) return true;
        } else {
          const binding = assignment(records[index].value);
          if (binding && affectsGit(binding[1])) return true;
        }
      }
    }
    if (['.', 'source'].includes(command)) return true;
    if (['declare', 'typeset'].includes(command)) {
      const options = args.filter((token) => token.startsWith('-') && token !== '--');
      const isNameref = options.some((option) => option.slice(1).includes('n'));
      for (const token of args.filter((candidate) => !candidate.startsWith('-'))) {
        const binding = assignment(token);
        const name = binding?.[1] || (/^[A-Za-z_][A-Za-z0-9_]*$/.test(token) ? token : null);
        if (!name) continue;
        if (isNameref) namerefs.set(name, binding?.[2] || null);
        else if (binding && affectsGit(resolvedName(name))) return true;
      }
      continue;
    }
    if (['export', 'readonly', 'unset'].includes(command) && args.some((token) => {
      const name = assignment(token)?.[1] || (/^[A-Za-z_][A-Za-z0-9_]*$/.test(token) ? token : null);
      return name && affectsGit(resolvedName(name));
    })) return true;
    if (command === 'printf') {
      const target = shellPrintfVariableTarget(args);
      if (target && affectsGit(resolvedName(target.value))) return true;
    }
    if (command === 'getopts' && affectsGit(resolvedName(args[1]))) return true;
    if (['read', 'readarray', 'mapfile'].includes(command) &&
        args.some((token) => affectsGit(resolvedName(token)))) return true;
  }
  return false;
}

function hasShellEnvironmentMutation(text) {
  const normalizedEnvironmentName = (name) =>
    String(name || '').replace(/\[.*$/, '');
  const affectsOpaqueCommand = (name) =>
    /^(?:NODE_OPTIONS|NODE_PATH|PARALLEL|RIPGREP_CONFIG_PATH|TAPE|TAR_OPTIONS)$/.test(
      normalizedEnvironmentName(name)
    );
  const affectsGit = (name) =>
    /^(?:BASH_ENV|ENV|HOME|NODE_OPTIONS|NODE_PATH|PATH|PATHEXT|SHELL|SSH_AUTH_SOCK|XDG_CONFIG_HOME|GIT_[A-Z0-9_]+|LD_(?:LIBRARY_PATH|PRELOAD)|DYLD_[A-Z0-9_]+|PARALLEL|RIPGREP_CONFIG_PATH|TAPE|TAR_OPTIONS)$/.test(
      normalizedEnvironmentName(name)
    );
  const contexts = sortedUnique([
    ...shellCommandContexts(text),
    ...shellPersistentBlocks(text)
  ]);
  for (const context of contexts) {
    for (const match of context.matchAll(
      /(?:^|[;&|]\s*)setx(?:\.exe)?(?:\s+\/[A-Za-z]+)*\s+"?([A-Za-z_][A-Za-z0-9_]*)/gi
    )) {
      if (affectsGit(match[1])) return true;
    }
    for (const group of context.matchAll(/(?:^|[;&|]\s*)\(([^()]*)\)(?=\s*(?:;|&|\||$))/g)) {
      if (hasShellEnvironmentMutation(`\`\`\`bash\n${group[1]}\n\`\`\``)) return true;
    }
  }
  for (const context of contexts) {
    const contextHasGit = /\b(?:git|gh)\b/i.test(context);
    for (const segment of shellCommandSegments(stripShellSubshellGroups(context))) {
      const records = shellTokenRecords(segment);
      const tokens = records.map((token) => token.value);
      const executableIndex = shellExecutableIndex(records);
      if (executableIndex === -2) continue;
      const executable = records[executableIndex];
      const canRunGit = /^(?:git|gh)$/i.test(executable?.value || '') || executable?.dynamic;
      const prefixAssignments = records.slice(0, executableIndex).filter((token) =>
        /^[A-Za-z_][A-Za-z0-9_]*(?:\[[^\]]+\])?\+?=/.test(token.value)
      );
      if (prefixAssignments.some((token) => affectsOpaqueCommand(
        (/^([A-Za-z_][A-Za-z0-9_]*)/.exec(token.value) || [])[1]
      ))) return true;
      if (!executable && contextHasGit) {
        if (prefixAssignments.some((token) => affectsGit(
          (/^([A-Za-z_][A-Za-z0-9_]*)/.exec(token.value) || [])[1]
        ))) return true;
      } else if (canRunGit && prefixAssignments.length > 0) return true;
      const specialBuiltin = new Set([
        ':', '.', 'break', 'continue', 'eval', 'exec', 'exit', 'export', 'readonly',
        'return', 'set', 'shift', 'times', 'trap', 'unset'
      ]);
      if (contextHasGit && specialBuiltin.has(executable?.value) && prefixAssignments.some((token) =>
        affectsGit((/^([A-Za-z_][A-Za-z0-9_]*)/.exec(token.value) || [])[1])
      )) return true;
      const commandIndex = tokens.findIndex((token) => !/^[A-Z_][A-Z0-9_]*(?:\[[^\]]+\])?\+?=/.test(token));
      if (commandIndex < 0) continue;
      const rawCommand = executable?.value || tokens[commandIndex];
      const command = (/^set\/[ap]$/i.test(rawCommand) ? 'set' : rawCommand).toLowerCase();
      const args = tokens.slice(executableIndex + 1);
      const argRecords = records.slice(executableIndex + 1);
      const hasDynamicVariableName = (record) => record?.dynamic &&
        !/^[A-Za-z_][A-Za-z0-9_]*(?:\[[^\]$`]*\])?\+?(?:=|$)/.test(record.raw);
      const firstNonOptionRecord = (values) => {
        let optionsEnded = false;
        for (const record of values) {
          if (!optionsEnded && record.value === '--') {
            optionsEnded = true;
            continue;
          }
          if (!optionsEnded && record.value.startsWith('-')) continue;
          return record;
        }
        return null;
      };
      if (['declare', 'export', 'local', 'readonly', 'typeset', 'unset'].includes(command) &&
          argRecords.filter((record) => !record.value.startsWith('-'))
            .some(hasDynamicVariableName)) return true;
      if (['set', 'setenv', 'setx', 'unsetenv'].includes(command)) {
        const variable = firstNonOptionRecord(argRecords.filter((record) =>
          !((command === 'set' && /^\/[ap]$/i.test(record.value)) ||
            (command === 'setx' && /^\/[A-Za-z]+$/.test(record.value)))
        ));
        const assignmentName = /^([A-Za-z_][A-Za-z0-9_]*)=/.exec(variable?.value || '')?.[1];
        const fragmentedVariableName = /\^|%[^%\r\n]+%|![^!\r\n]+!/.test(variable?.raw || '');
        if (variable && (hasDynamicVariableName(variable) || affectsGit(variable.value) ||
            affectsGit(assignmentName) || fragmentedVariableName)) return true;
      }
      if (command === 'path' && args.length > 0) return true;
      if (['source', '.'].includes(command)) return true;
      if (['export', 'unset'].includes(command)) {
        if (args.filter((token) => !token.startsWith('-')).some((token) =>
          affectsGit((/^([A-Z_][A-Z0-9_]*)/.exec(token) || [])[1]))) return true;
      }
      if (command === 'readonly' && args.some((token) =>
        affectsGit((/^([A-Z_][A-Z0-9_]*)\+?=/.exec(token) || [])[1]))) return true;
      const envIndex = records.slice(0, executableIndex).findIndex((token) =>
        path.posix.basename(token.value) === 'env'
      );
      if (envIndex >= 0) {
        for (let index = envIndex + 1; index < tokens.length; index += 1) {
          if (['-u', '--unset'].includes(tokens[index])) {
            if (affectsGit(tokens[index + 1])) return true;
            index += 1;
          } else if (tokens[index].startsWith('--unset=')) {
            if (affectsGit(tokens[index].slice('--unset='.length))) return true;
          } else {
            const assignment = /^([A-Z_][A-Z0-9_]*)=/.exec(tokens[index]);
            if (assignment && (affectsGit(assignment[1]) || canRunGit)) return true;
          }
        }
      }
      if (command === 'printf') {
        const target = shellPrintfVariableTarget(args);
        const targetRecord = target ? argRecords[target.index] : null;
        if (target && (
          hasDynamicVariableName(targetRecord) || affectsGit(target.value)
        )) return true;
      }
      if (command === 'getopts' &&
          (hasDynamicVariableName(argRecords.at(-1)) || affectsGit(args.at(-1)))) return true;
      if (['read', 'readarray', 'mapfile'].includes(command) &&
          (argRecords.some(hasDynamicVariableName) || args.some((token) => affectsGit(token)))) {
        return true;
      }
      if (['declare', 'typeset', 'local'].includes(command)) {
        if (args.filter((token) => !token.startsWith('-')).some((token) =>
          affectsGit((/^([A-Za-z_][A-Za-z0-9_]*)(?:\[[^\]]+\])?\+?=/.exec(token) || [])[1])
        )) return true;
        const nameref = args.some((token) => /^-[A-Za-z]*n/.test(token));
        if (nameref && args.filter((token) => !token.startsWith('-')).some((token) => {
          const binding = /^([A-Za-z_][A-Za-z0-9_]*)=([A-Za-z_][A-Za-z0-9_]*)$/.exec(token);
          return binding && (affectsGit(binding[1]) || affectsGit(binding[2]));
        })) return true;
      }
      if (command === 'trap' && args[0] && trapBodyMutatesGitEnvironment(args[0], affectsGit)) {
        return true;
      }
    }
  }
  return false;
}

function pureMarkdownProhibition(line) {
  const normalized = line.trim()
    .replace(/^[-*]\s+/, '')
    .replace(/`/g, '')
    .replace(/[.!]\s*$/, '');
  if ((normalized.match(/\bgit\b/g) || []).length !== 1) return false;
  if (/\b(?:but|however|after|unless|except|then|instead|otherwise|without|until|once|when|if|provided|approval|authorization|permission|consent|sign-off)\b/i.test(normalized)) {
    return false;
  }
  return /^(?:never|must not|do not|don't)\s+(?:(?:run|execute|invoke|call|use)\s+)?git\s+\S+(?:\s+.*)?$/i
    .test(normalized);
}

function stripRoutingContracts(text) {
  return text
    .replace(
      /<!-- sd0x-active-semantic-contract:v1 [^>]+ -->[\s\S]*?<!-- sd0x-active-semantic-contract:end -->/g,
      ''
    )
    .replace(
      /<!-- sd0x-(?:routing|semantic)-contract:v1 [^>]+ -->\s*```json[\s\S]*?```/g,
      ''
    );
}

function literalArrayTokens(body, label) {
  const tokens = [];
  const remainder = body.replace(/(['"])(?:\\.|(?!\1)[\s\S])*?\1/g, (literal) => {
    tokens.push(literalJavaScriptStringValue(literal, label));
    return '';
  });
  assert(/^\s*(?:,\s*)*$/.test(remainder), `${label} arguments cannot be audited`);
  return tokens;
}

function literalJavaScriptStringValue(literal, label) {
  const match = /^(?:"((?:\\.|[^"\\\r\n])*)"|'((?:\\.|[^'\\\r\n])*)')$/.exec(literal);
  assert(match, `${label} must be one closed literal string`);
  const body = match[1] === undefined ? match[2] : match[1];
  const escapes = new Map([
    ['b', '\b'], ['f', '\f'], ['n', '\n'], ['r', '\r'], ['t', '\t'], ['v', '\v']
  ]);
  let value = '';
  for (let index = 0; index < body.length; index += 1) {
    if (body[index] !== '\\') value += body[index];
    else {
      index += 1;
      assert(index < body.length, `${label} has an incomplete string escape`);
      value += escapes.get(body[index]) ?? body[index];
    }
  }
  return value;
}

function literalSubprocessArgumentCalls(text) {
  const calls = [];
  const pattern = /\b(?:execFile|spawn)(?:Sync)?\s*\(\s*(?:(['"])([^'"]+)\1|(TRUSTED_GIT_EXECUTABLE))\s*,\s*\[/g;
  let match;
  while ((match = pattern.exec(text))) {
    const start = pattern.lastIndex;
    let depth = 1;
    let quote = null;
    let cursor = start;
    for (; cursor < text.length; cursor += 1) {
      const character = text[cursor];
      if (quote) {
        if (character === '\\') cursor += 1;
        else if (character === quote) quote = null;
        continue;
      }
      if (character === "'" || character === '"') quote = character;
      else if (character === '[') depth += 1;
      else if (character === ']' && --depth === 0) break;
    }
    if (depth === 0) {
      calls.push({
        executable: match[3] ? 'git' : path.posix.basename(match[2]),
        body: text.slice(start, cursor)
      });
      pattern.lastIndex = cursor + 1;
    }
  }
  return calls;
}

function auditedGitArgumentTokens(call, text, label) {
  if (/^\s*['"]merge-base['"]\s*,\s*['"]--is-ancestor['"]\s*,\s*value\s*,\s*['"]HEAD['"]\s*$/.test(call.body)) {
    assert(text.includes("const COMMIT_RE = new RegExp('^[0-9a-f]{40}$', 'i');") &&
      /function implementationBaseError\(root, value\) \{\s*if \(!COMMIT_RE\.test\(value\)\) return 'invalid-implementation-base';/.test(text),
    `${label} bounded ancestry identifier must be validated as exactly 40 hexadecimal characters`);
    return ['merge-base', '--is-ancestor', '0'.repeat(40), 'HEAD'];
  }
  return literalArrayTokens(call.body, label);
}

function normalizeMarkdownCommandLine(line) {
  let value = line.replace(/^\s*(?:>\s*)+/, '');
  value = value.replace(/^\s*(?:(?:[-+*]|\d+[.)])\s+)+/, '');
  value = value.replace(/^\s*\[[ xX]\]\s+/, '');
  value = value.trim();
  value = value.replace(/\*\*\*([^*]+)\*\*\*/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/___([^_]+)___/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .trim();
  return value;
}

function markdownListCommand(line) {
  const withoutQuote = line.replace(/^\s*(?:>\s*)+/, '');
  return /^\s*(?:[-+*]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/.test(withoutQuote);
}

function shellProseRemainder(value) {
  return /^(?:are|as|contains?|defines?|describes?|explains?|for|improves?|includes?|is|means?|provides?|represents?|shows?|supports?|to|tracks?|uses?|when|where|which|with)\b/i
    .test(value.trim());
}

function shellKnownCliCommandCandidate(value) {
  const tokens = shellTokens(value);
  const command = path.posix.basename(tokens.shift() || '').toLowerCase();
  if (tokens.length === 0) return true;
  if (/^(?:bun|cargo|composer|dotnet|gem|go|npm|npx|pip\d*|pipx|pnpm|poetry|uv|yarn|brew)$/.test(command)) {
    const subcommand = tokens.find((token) => !token.startsWith('-')) || tokens[0];
    return /^(?:access|add|adduser|audit|b|bin|build|c|cache|check|ci|clean|completion|config|create|debug|dedupe|delete|deploy|deps|deprecate|dist-tag|doctor|download|env|exec|explain|fetch|fix|freeze|fund|get|help|i|import|info|init|inject|install|leaves|link|list|ll|locate-project|lock|login|logout|ls|metadata|new|org|outdated|owner|pack|patch|prefix|profile|prune|publish|push|r|read-manifest|rebuild|reinstall|remove|require|restart|restore|rm|root|run|search|self-update|set|show|signin|signout|star|start|stop|sync|tag|team|test|token|tool|tree|un|uninject|uninstall|unlink|unpublish|unstar|update|upgrade|up|venv|version|view|wheel|why|workload|x|yank)$/i
      .test(subcommand);
  }
  if (/^(?:curl|wget)(?:\.exe)?$/.test(command)) {
    return tokens.some((token) => token.startsWith('-') ||
      /^(?:[A-Za-z][A-Za-z0-9+.-]*:\/\/|[^\s/:]+:[^\s]+|\.?\.?\/)/.test(token));
  }
  if (/^(?:tar|7z|bzip2|bunzip2|gzip|gunzip|unzip|unxz|xz|zip)$/.test(command)) {
    return tokens.some((token) => token.startsWith('-') || /^[A-Za-z]*[Acxru][A-Za-z]*$/.test(token));
  }
  return !shellProseRemainder(tokens.join(' '));
}

function shellUseCandidateLooksProse(value) {
  const normalized = value.trim();
  if (/^(?:a|an|that|the|this)\b/i.test(normalized)) return true;
  const quoted = /^(["'])([\s\S]*?)\1(?:\s|$)/.exec(normalized);
  const remainder = quoted
    ? normalized.slice(quoted[0].length).trim()
    : normalized.replace(/^\S+\s*/, '');
  return shellProseRemainder(remainder) ||
    /^(?:approach|context|example|format|guidance|language|method|pattern|prose|style|terminology|wording)\b/i
      .test(remainder);
}

function shellUnknownExecutableCandidate(value) {
  const normalized = value.trim().replace(/^\$\s+/, '');
  const leadingQuoted = /^(["'])([\s\S]*?)\1(?:\s|$)/.exec(normalized);
  if (leadingQuoted) {
    const inner = leadingQuoted[2];
    const quotedRemainder = normalized.slice(leadingQuoted[0].length).trim();
    if (/^\$\d+(?:\.\d{1,2})?(?:\/\w+)?$/.test(inner) ||
        /^C\+\+(?:\d+)?$/i.test(inner)) return false;
    const innerCommand = /[\\/]/.test(inner) ||
      /^(?:deno|java|lua|node|perl|php|pypy\d*|python\d*|raku|ruby)$/i.test(inner);
    return inner.length > 0 && !/[\r\n]/.test(inner) && innerCommand &&
      !shellProseRemainder(quotedRemainder);
  }
  const rawExecutable = /^(\S+)/.exec(normalized)?.[1] || '';
  const rawRemainder = normalized.slice(rawExecutable.length).trim();
  if (/^\$\d+(?:\.\d{1,2})?(?:\/(?:day|hour|month|seat|user|year))?$/.test(rawExecutable) &&
      (/\//.test(rawExecutable) || /^(?:a|each|for|per)\b/i.test(rawRemainder))) return false;
  if (/^C\+\+(?:\d+)?$/i.test(rawExecutable)) return false;
  if (/[$\\]/.test(rawExecutable) ||
      ((rawExecutable.match(/'/g) || []).length >= 2) ||
      ((rawExecutable.match(/"/g) || []).length >= 2)) return true;
  if (/\+/.test(rawExecutable) || /^~(?:\/|$)/.test(rawExecutable)) return true;
  const match = /^([A-Za-z0-9_.\/-]+)(?:\s|$)/.exec(normalized);
  if (!match || /^(?:a|an|avoid|choose|consider|describe|ensure|explain|identify|inspect|keep|prefer|preserve|review|select|that|the|this|treat|use|verify)$/i
    .test(match[1])) return false;
  const executable = match[1];
  const remainder = normalized.slice(match[0].length);
  const commandSyntax = /(?:^|\s)(?:\d*>>?|<<-?|&&|\|\||;)(?:\s|$)/.test(remainder);
  const interpreter = /^(?:deno|java|lua|node|perl|php|pypy\d*|python\d*|raku|ruby)$/i
    .test(executable);
  const commandArgument = /^(?:~?\.?\.?\/\S+|(?:append|create|delete|deploy|download|install|mutate|publish|remove|rename|run|update|upload|write)(?:[-_]\S+|\b))/i
    .test(remainder);
  const strongArgument = commandArgument ||
    /^(?:-{1,2}\S+|~?\.?\.?\/\S+|\S+\.(?:c?js|json|log|mjs|py|rb|sh|ts|txt))(?:\s|$)/i
      .test(remainder);
  const uppercaseCommand = executable === executable.toUpperCase() &&
    (!remainder || strongArgument);
  return uppercaseCommand ||
    /[./]/.test(executable) ||
    commandSyntax ||
    (executable === executable.toLowerCase() && interpreter) ||
    (executable === executable.toLowerCase() && commandArgument) ||
    (interpreter && /^(?:-{1,2}\S+|\.?\.?\/\S+|\S+\.(?:c?js|mjs|py|rb|ts))(?:\s|$)/i.test(remainder));
}

function uniqPositionalArguments(tokens) {
  const positional = [];
  let optionsEnded = false;
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (optionsEnded) {
      positional.push(token);
      continue;
    }
    if (token === '--') {
      optionsEnded = true;
      continue;
    }
    if (token === '-') {
      positional.push(token);
      continue;
    }
    if (/^--(?:skip-fields|skip-chars|check-chars)$/.test(token)) {
      index += 1;
      continue;
    }
    if (/^--(?:skip-fields|skip-chars|check-chars)=/.test(token) || token.startsWith('--')) {
      continue;
    }
    if (/^-[^-]/.test(token)) {
      const valueOption = shellShortOptionArgument(token, ['f', 's', 'w']);
      if (valueOption?.consumesNext) index += 1;
      continue;
    }
    positional.push(token);
  }
  return positional;
}

const SHELL_COMMANDS = new Set([
  'bash', 'bun', 'cat', 'chmod', 'chown', 'cmd', 'cp', 'curl', 'dd', 'echo',
  'gh', 'git', 'install', 'ln', 'make', 'mkdir', 'mv', 'node', 'npm', 'npx',
  'pnpm', 'printf', 'rm', 'sed', 'sh', 'tee', 'touch', 'truncate', 'wget',
  'yarn', 'zsh'
]);
function markdownListRedirectLooksCommand(value) {
  const command = normalizeMarkdownCommandLine(value);
  if (/->/.test(command)) return false;
  const parts = command.split(/\d*>>?|<<-?/);
  if (/^\s*(?:typeof|void|delete)\b/.test(parts[0])) return false;
  const beforeTokens = shellTokens(parts[0].trim());
  if (beforeTokens.some((token) => /^(?:are|equals|is|means|must|should|was|were|will)$/i
    .test(token))) return false;
  const target = (parts[1] || '').trim().split(/\s+/)[0]
    .replace(/^["'`]|["'`.,;:]$/g, '');
  if (/^(?:\d+(?:\.\d+)?%?|threshold|expected|limit|target)$/i.test(target) &&
      /[-+*/%&|^~.?:()\[\]]/.test(parts[0])) return false;
  if (beforeTokens.length >= 2) return true;
  return /(?:^|[._/-])(?:artifact|file|log|output|report|result|timestamp)(?:[._/-]|$)/i
    .test(target) || /^(?:\.{0,2}\/|\/)|^[A-Za-z_][A-Za-z0-9_-]*\.[A-Za-z0-9]/.test(target);
}

function shellCommandSubstitutions(value) {
  value = maskShellSingleQuotedText(value);
  const substitutions = [];
  for (let index = 0; index < value.length - 1; index += 1) {
    if (!['$', '<', '>'].includes(value[index]) || value[index + 1] !== '(') continue;
    if (value[index] === '$' && value[index + 2] === '(') continue;
    const start = index + 2;
    let depth = 1;
    let quote = null;
    let cursor = start;
    for (; cursor < value.length; cursor += 1) {
      const character = value[cursor];
      if (quote) {
        if (character === '\\' && quote === '"') cursor += 1;
        else if (character === quote) quote = null;
        continue;
      }
      if (character === "'" || character === '"') {
        quote = character;
        continue;
      }
      if (character === '\\') {
        cursor += 1;
        continue;
      }
      if (character === '(') depth += 1;
      else if (character === ')' && --depth === 0) break;
    }
    assert(depth === 0, 'unbalanced shell command substitution cannot be audited');
    substitutions.push(value.slice(start, cursor));
    index = cursor;
  }
  return substitutions;
}

function maskShellSingleQuotedText(value) {
  let output = '';
  let quote = false;
  let ansi = false;
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (quote) {
      if (ansi && character === '\\' && value[index + 1] !== undefined) {
        output += '  ';
        index += 1;
      } else if (character === "'") {
        quote = false;
        ansi = false;
        output += ' ';
      } else output += character === '\n' ? '\n' : ' ';
      continue;
    }
    if (character === "'") {
      quote = true;
      ansi = value[index - 1] === '$';
      output += ' ';
    } else output += character;
  }
  return output;
}

function stripShellSubshellGroups(value) {
  let previous;
  do {
    previous = value;
    value = value.replace(/(^|[;&|]\s*)\([^()]*\)(?=\s*(?:;|&|\||$))/g, '$1');
  } while (value !== previous);
  return value;
}

function stripShellArithmeticExpansions(value) {
  let output = '';
  let index = 0;
  while (index < value.length) {
    const match = /\$?\(\(/g;
    match.lastIndex = index;
    const found = match.exec(value);
    if (!found) return output + value.slice(index);
    const start = found.index;
    output += value.slice(index, start);
    let depth = 2;
    let quote = null;
    let cursor = start + found[0].length;
    for (; cursor < value.length; cursor += 1) {
      const character = value[cursor];
      if (quote) {
        if (character === '\\' && quote === '"') cursor += 1;
        else if (character === quote) quote = null;
        continue;
      }
      if (character === "'" || character === '"') quote = character;
      else if (character === '(') depth += 1;
      else if (character === ')' && --depth === 0) break;
    }
    assert(depth === 0, 'unbalanced shell arithmetic expansion cannot be audited');
    output += ' ';
    index = cursor + 1;
  }
  return output;
}

function markdownShellRedirect(value, context = {}) {
  for (const substitution of shellCommandSubstitutions(value)) {
    if (markdownShellRedirect(substitution, { shellFence: true })) return true;
  }
  value = stripShellArithmeticExpansions(value);
  value = value.replace(/\[\[[^\]\n]*\]\]/g, '');
  if (!/\d*>>?\s*\S|<<-?\s*\S/.test(value)) return false;
  let command = normalizeMarkdownCommandLine(value);
  const action = /^(run|execute|invoke|type|issue|use|perform|please)\s+(?:(?:the|a)\s+)?(?:command\s+)?/i
    .exec(command);
  if (action) command = command.slice(action[0].length);
  const hadDollarPrompt = /^\$\s*/.test(command);
  command = command.replace(/^\$\s*/, '');
  while (/^[A-Z_][A-Z0-9_]*=\S+\s+/.test(command)) {
    command = command.replace(/^[A-Z_][A-Z0-9_]*=\S+\s+/, '');
  }
  const beforeRedirect = command.split(/\d*>>?|<<-?/)[0].trim();
  const redirectTarget = command.split(/\d*>>?|<<-?/).slice(1).join('>').trim();
  const tokens = shellTokens(beforeRedirect);
  const executable = (tokens[0] || '').replace(/^["'`]|["'`]$/g, '');
  const normalizedExecutable = executable.toLowerCase();
  if (SHELL_COMMANDS.has(normalizedExecutable) ||
      normalizedExecutable.startsWith('./') ||
      normalizedExecutable.startsWith('../') ||
      normalizedExecutable.startsWith('/')) return true;
  const actionName = action && action[1].toLowerCase();
  const strongAction = actionName && actionName !== 'use';
  const useWithPathTarget = actionName === 'use' &&
    /^(?![0-9]+(?:\s|%|$))[A-Za-z_./-][^\s]*/.test(redirectTarget);
  const commandShaped = context.shellFence || context.explicit || hadDollarPrompt || strongAction ||
    useWithPathTarget;
  assert(!commandShaped,
    `unsupported shell executable in redirect command: ${executable || '(missing)'}`);
  return false;
}

function ghOperation(tokens) {
  if (tokens.length === 1 && tokens[0] === '--version') return null;
  let index = 0;
  const valueOptions = new Set(['-R', '--repo', '--hostname', '--config', '--jq', '--template']);
  while (index < tokens.length && tokens[index].startsWith('-')) {
    const token = tokens[index];
    if (valueOptions.has(token)) index += 2;
    else index += 1;
  }
  assert(index < tokens.length, 'gh invocation has no auditable command');
  const command = tokens[index++];
  const subcommand = tokens[index] || '';
  const subcommandArgs = tokens.slice(index + 1);
  const subcommandValueOptions = new Set([
    '--hostname', '--jq', '--json', '--repo', '--template'
  ]);
  for (let optionIndex = 0; optionIndex < subcommandArgs.length; optionIndex += 1) {
    const token = subcommandArgs[optionIndex];
    if (token === '--') break;
    if (/^--web(?:=|$)/.test(token)) {
      throw new Error('candidate contains unsupported GitHub external-launch option');
    }
    if (token.startsWith('--')) {
      const optionName = token.split('=', 1)[0];
      if (subcommandValueOptions.has(optionName) && token === optionName) optionIndex += 1;
      continue;
    }
    if (/^-[^-]/.test(token)) {
      const cluster = token.slice(1).split('=', 1)[0];
      for (let clusterIndex = 0; clusterIndex < cluster.length; clusterIndex += 1) {
        const flag = cluster[clusterIndex];
        if (flag === 'w') {
          throw new Error('candidate contains unsupported GitHub external-launch option');
        }
        if (['R', 'q', 't'].includes(flag)) {
          if (clusterIndex === cluster.length - 1 && !token.includes('=')) optionIndex += 1;
          break;
        }
      }
    }
  }
  if (command === 'pr') {
    if (['view', 'list', 'diff', 'checks', 'status'].includes(subcommand)) return null;
    if (['create', 'edit', 'comment', 'merge', 'review', 'close', 'reopen', 'ready',
      'lock', 'unlock'].includes(subcommand)) return 'pr-write';
    throw new Error(`candidate contains unsupported gh pr subcommand: ${subcommand || '(missing)'}`);
  }
  if (command === 'issue') {
    if (['view', 'list', 'status'].includes(subcommand)) return null;
    if (['create', 'edit', 'comment', 'close', 'reopen', 'pin', 'unpin', 'lock',
      'unlock'].includes(subcommand)) return 'connector-write';
    throw new Error(`candidate contains unsupported gh issue subcommand: ${subcommand || '(missing)'}`);
  }
  if (command === 'api') return 'connector-write';
  if ((command === 'auth' && subcommand === 'status') ||
      (command === 'repo' && subcommand === 'view') ||
      (['run', 'workflow'].includes(command) && ['view', 'list', 'watch'].includes(subcommand))) {
    return null;
  }
  if (command === '--version' || command === 'version') return null;
  throw new Error(`candidate contains unsupported gh command: ${command}${subcommand ? ` ${subcommand}` : ''}`);
}

function commandOperation(executable, tokens) {
  if (executable === 'git') return operationForGitCommand(tokens);
  if (executable === 'gh') {
    const operation = ghOperation(tokens);
    return operation ? [operation] : [];
  }
  throw new Error(`candidate contains unsupported subprocess executable: ${executable}`);
}

function commandLooksAuditable(executable, tokens) {
  if (tokens.length === 0) return false;
  if (tokens[0].startsWith('-')) return true;
  if (executable === 'git') {
    return new Set([
      'add', 'blame', 'branch', 'cat-file', 'commit', 'describe', 'diff', 'grep', 'log',
      'ls-files', 'ls-tree', 'merge', 'merge-base', 'push', 'rebase', 'reset',
      'restore', 'rev-list', 'rev-parse', 'show', 'status'
    ]).has(tokens[0]);
  }
  return new Set(['api', 'auth', 'issue', 'pr', 'repo', 'run', 'version', 'workflow'])
    .has(tokens[0]);
}

function markdownCommandOperations(text, executable) {
  const operations = [];
  const pattern = new RegExp(`(?<![A-Za-z0-9_+.-])${executable}(?![A-Za-z0-9_+-])`, 'g');
  for (const rawLine of text.split('\n')) {
    const line = normalizeMarkdownCommandLine(rawLine);
    for (const match of line.matchAll(pattern)) {
      const offset = match.index;
      const nextCharacter = line[offset + executable.length];
      if (line[offset - 1] === '/' && (nextCharacter === '.' || nextCharacter === '/')) continue;
      const sentenceStart = line.lastIndexOf('.', offset - 1) + 1;
      const sentenceEndIndex = line.indexOf('.', offset);
      const sentence = line.slice(sentenceStart,
        sentenceEndIndex < 0 ? line.length : sentenceEndIndex + 1);
      if (executable === 'git' && pureMarkdownProhibition(sentence)) continue;
      const before = line.slice(sentenceStart, offset);
      if (/\bcommand\s+-[vV]\s*$/.test(before)) continue;
      const inCodeSpan = (line.slice(0, offset).match(/`/g) || []).length % 2 === 1;
      const startsCommand = /^\s*(?:\$\s*)?$/.test(before);
      const actionVerb = /\b(?:run|execute|invoke|call|type|issue|use|perform|please)\s+(?:(?:the|a)\s+)?(?:command\s+)?`?\s*$/i
        .test(before);
      const sequencedCommand = /\b(?:and(?:\s+then)?|then|next|afterwards?|after that|subsequently),?\s*$/i
        .test(before);
      let commandText = line.slice(offset + executable.length);
      if (inCodeSpan) {
        const closingBacktick = commandText.indexOf('`');
        if (closingBacktick >= 0) commandText = commandText.slice(0, closingBacktick);
      } else {
        const sentenceEnd = commandText.search(/[.!?](?:\s|$)/);
        if (sentenceEnd >= 0) commandText = commandText.slice(0, sentenceEnd);
      }
      const tokenRecords = shellTokenRecords(commandText);
      assert(!tokenRecords.some((token) => token.executes),
        'candidate contains unsupported shell command or process substitution');
      assert(!tokenRecords.some((token) => token.value.startsWith('-') &&
        (token.dynamic || token.expansion)),
      `candidate contains unsupported dynamic ${executable === 'git' ? 'Git' : 'GitHub'} option`);
      if (executable === 'git') {
        const pushIndex = tokenRecords.findIndex((token) => token.value === 'push');
        if (pushIndex >= 0 && tokenRecords.slice(pushIndex + 1).some((token) =>
          token.dynamic || token.expansion
        )) {
          throw new Error('candidate contains dynamic Git remote');
        }
      }
      const tokens = tokenRecords.map((token) => token.value);
      if (tokens.length === 0) continue;
      if (!inCodeSpan && !startsCommand && !actionVerb && !sequencedCommand &&
          !commandLooksAuditable(executable, tokens)) continue;
      operations.push(...commandOperation(executable, tokens));
    }
  }
  return operations.filter(Boolean);
}

function markdownHasShellRedirection(text, options = {}) {
  let activeFence = null;
  for (const line of text.split('\n')) {
    const content = normalizeMarkdownCommandLine(line);
    const fence = markdownFence(line);
    if (fence) {
      if (!activeFence) {
        activeFence = {
          ...fence,
          kind: shellFenceLanguage(fence.language)
            ? 'shell'
            : !fence.info ? 'untyped' : 'other'
        };
        continue;
      }
      if (markdownFenceCloses(activeFence, fence)) {
        activeFence = null;
        continue;
      }
    }
    if (activeFence?.kind === 'other') continue;
    const codeSpans = [...content.matchAll(/`([^`]+)`/g)];
    if (activeFence?.kind === 'shell' &&
        markdownShellRedirect(content, { shellFence: true })) return true;
    if (activeFence?.kind === 'untyped' &&
        markdownShellRedirect(content, { codeBlock: true })) return true;
    if (options.plainText && markdownShellRedirect(content, { codeBlock: true })) return true;
    if (/^(?: {4}|\t)/.test(line) &&
        markdownShellRedirect(line.replace(/^(?: {4}|\t)/, ''), { codeBlock: true })) return true;
    if ((markdownListCommand(line) ||
        /\b(?:run|execute|invoke|type|issue|use|perform|please)\b/i.test(content)) &&
        codeSpans.length === 0 && markdownShellRedirect(content, {
          explicit: markdownListCommand(line) && markdownListRedirectLooksCommand(content)
        })) return true;
    const action = /\b(run|execute|invoke|type|issue|use|perform|please)\b/i.exec(content);
    for (const codeSpan of codeSpans) {
      const explicit = (markdownListCommand(line) &&
        markdownListRedirectLooksCommand(codeSpan[1])) ||
        (action && action[1].toLowerCase() !== 'use') || /^\s*\$/.test(codeSpan[1]);
      if (markdownShellRedirect(codeSpan[1], { explicit })) return true;
    }
  }
  return false;
}

const READ_ONLY_FS_APIS = new Set([
  'access', 'accessSync', 'close', 'closeSync', 'constants', 'createReadStream', 'existsSync', 'fstat',
  'fstatSync', 'lstat', 'lstatSync', 'read', 'readFile', 'readFileSync', 'readSync',
  'readdir', 'readdirSync', 'readlink', 'readlinkSync', 'realpath', 'realpathSync',
  'stat', 'statSync', 'statfs', 'statfsSync', 'watch', 'watchFile'
]);
const WRITE_FS_APIS = new Set([
  'appendFile', 'appendFileSync', 'chmod', 'chmodSync', 'chown', 'chownSync',
  'copyFile', 'copyFileSync', 'cp', 'cpSync', 'createWriteStream', 'fchmod',
  'fchmodSync', 'fchown', 'fchownSync', 'fdatasync', 'fdatasyncSync', 'fsync',
  'fsyncSync', 'ftruncate', 'ftruncateSync', 'futimes', 'futimesSync', 'lchmod',
  'lchmodSync', 'lchown', 'lchownSync', 'link', 'linkSync', 'lutimes',
  'lutimesSync', 'mkdir', 'mkdirSync', 'mkdtemp', 'mkdtempSync', 'open',
  'openSync', 'rename', 'renameSync', 'rm', 'rmSync', 'rmdir', 'rmdirSync',
  'symlink', 'symlinkSync', 'truncate', 'truncateSync', 'unlink', 'unlinkSync',
  'unwatchFile', 'utimes', 'utimesSync', 'write', 'writeFile', 'writeFileSync',
  'writeSync'
]);

function classifyFsApi(api, recordPath, operations) {
  if (READ_ONLY_FS_APIS.has(api)) return;
  if (WRITE_FS_APIS.has(api)) {
    operations.add('local-write');
    return;
  }
  throw new Error(`${recordPath}: unsupported node:fs API cannot be audited: ${api}`);
}

function classifyFilesystemUsage(text, recordPath, operations) {
  if (!/['"](?:node:)?fs['"]/.test(text)) return;
  const bindings = [];
  let scrubbed = text.replace(
    /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*require\(\s*['"](?:node:)?fs['"]\s*\)\s*;?/g,
    (match, binding) => {
      bindings.push(binding);
      return '';
    }
  ).replace(
    /\bimport\s+(?:\*\s+as\s+)?([A-Za-z_$][\w$]*)\s+from\s+['"](?:node:)?fs['"]\s*;?/g,
    (match, binding) => {
      bindings.push(binding);
      return '';
    }
  );
  scrubbed = scrubbed.replace(
    /require\(\s*['"](?:node:)?fs['"]\s*\)\.promises\.([A-Za-z_$][\w$]*)/g,
    (match, api) => {
      classifyFsApi(api, recordPath, operations);
      return '';
    }
  ).replace(
    /require\(\s*['"](?:node:)?fs['"]\s*\)\.([A-Za-z_$][\w$]*)/g,
    (match, api) => {
      classifyFsApi(api, recordPath, operations);
      return '';
    }
  );
  assert(!/['"](?:node:)?fs['"]/.test(scrubbed),
    `${recordPath}: node:fs must use a direct namespace import`);
  for (const binding of sortedUnique(bindings)) {
    const escaped = binding.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    assert(!new RegExp(`\\b(?:const|let|var)\\s+[A-Za-z_$][\\w$]*\\s*=\\s*${escaped}\\b`).test(text),
      `${recordPath}: aliased node:fs namespaces cannot be audited`);
    assert(!new RegExp(`\\b${escaped}\\s*\\[`).test(text),
      `${recordPath}: computed node:fs APIs cannot be audited`);
    const promisesPattern = new RegExp(`\\b${escaped}\\.promises\\.([A-Za-z_$][\\w$]*)`, 'g');
    for (const match of text.matchAll(promisesPattern)) {
      classifyFsApi(match[1], recordPath, operations);
    }
    const readOnlyOpenPattern = new RegExp(
      `\\b${escaped}\\.openSync\\(\\s*[A-Za-z_$][\\w$]*\\s*,\\s*` +
      `${escaped}\\.constants\\.O_RDONLY\\s*\\|\\s*\\(` +
      `${escaped}\\.constants\\.O_NOFOLLOW\\s*\\|\\|\\s*0\\)\\s*\\)`,
      'g'
    );
    const readOnlyOpenOffsets = new Set(
      [...text.matchAll(readOnlyOpenPattern)].map((match) => match.index)
    );
    const apiPattern = new RegExp(`\\b${escaped}\\.([A-Za-z_$][\\w$]*)`, 'g');
    for (const match of text.matchAll(apiPattern)) {
      if (match[1] === 'promises') continue;
      if (match[1] === 'openSync' && readOnlyOpenOffsets.has(match.index)) continue;
      classifyFsApi(match[1], recordPath, operations);
    }
    let residual = text
      .replace(new RegExp(`\\b(?:const|let|var)\\s+${escaped}\\s*=\\s*require\\(\\s*['"](?:node:)?fs['"]\\s*\\)\\s*;?`, 'g'), '')
      .replace(new RegExp(`\\bimport\\s+(?:\\*\\s+as\\s+)?${escaped}\\s+from\\s+['"](?:node:)?fs['"]\\s*;?`, 'g'), '')
      .replace(new RegExp(`\\b${escaped}\\.promises\\.[A-Za-z_$][\\w$]*`, 'g'), '')
      .replace(new RegExp(`\\b${escaped}\\.[A-Za-z_$][\\w$]*`, 'g'), '');
    assert(!new RegExp(`\\b${escaped}\\b`).test(residual),
      `${recordPath}: node:fs namespace must only appear in direct audited member access`);
  }
}

const CHILD_PROCESS_APIS = new Set([
  'exec', 'execSync', 'execFile', 'execFileSync', 'spawn', 'spawnSync'
]);

function validateChildProcessUsage(text, recordPath) {
  if (!/child_process/.test(text)) return;
  assert(!/\bfork\b/.test(text), `${recordPath}: child_process.fork is unsupported`);
  const declared = new Set();
  let scrubbed = text.replace(
    /\b(?:const|let|var)\s*\{([^}]*)\}\s*=\s*require\(\s*['"](?:node:)?child_process['"]\s*\)\s*;?/g,
    (match, names) => {
      for (const raw of names.split(',')) {
        const name = raw.trim();
        assert(/^[A-Za-z_$][\w$]*$/.test(name) && CHILD_PROCESS_APIS.has(name),
          `${recordPath}: unsupported or aliased child-process import: ${name}`);
        declared.add(name);
      }
      return '';
    }
  ).replace(
    /\bimport\s*\{([^}]*)\}\s*from\s*['"](?:node:)?child_process['"]\s*;?/g,
    (match, names) => {
      for (const raw of names.split(',')) {
        const name = raw.trim();
        assert(/^[A-Za-z_$][\w$]*$/.test(name) && CHILD_PROCESS_APIS.has(name),
          `${recordPath}: unsupported or aliased child-process import: ${name}`);
        declared.add(name);
      }
      return '';
    }
  );
  assert(!/child_process/.test(scrubbed),
    `${recordPath}: child_process must use direct named imports without comments`);
  for (const api of declared) {
    const pattern = new RegExp(`\\b${api}\\b`, 'g');
    for (const match of scrubbed.matchAll(pattern)) {
      assert(/^\s*\(/.test(scrubbed.slice(match.index + api.length)),
        `${recordPath}: aliased child-process APIs cannot be audited`);
    }
  }
  for (const line of scrubbed.split('\n').map((value) => value.trim()).filter(Boolean)) {
    const api = [...CHILD_PROCESS_APIS].find((name) => new RegExp(`\\b${name}\\b`).test(line));
    if (!api) continue;
    const escaped = api.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const literal = String.raw`(?:"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*')`;
    const identifier = String.raw`[A-Za-z_$][\w$]*`;
    const assignment = String.raw`(?:(?:(?:const|let|var)\s+${identifier}|${identifier})\s*=\s*|return\s+)?`;
    const literalArray = String.raw`\[(?:\s*${literal}\s*,?)*\]`;
    const options = String.raw`\{\s*cwd:\s*${identifier}\s*,\s*encoding:\s*${literal}\s*,(?:\s*input:\s*${identifier}\s*,)?(?:\s*env:\s*(?:CLEAN_GIT_ENV|CLOSED_GIT_ENV)\s*,)?\s*stdio:\s*${literalArray}\s*\}`;
    const fileCall = new RegExp(
      `^${assignment}${escaped}\\(\\s*${literal}\\s*,\\s*${literalArray}\\s*(?:,\\s*${options}\\s*)?\\)\\s*;?$`
    );
    const ancestryCall = new RegExp(
      `^${escaped}\\(\\s*['"]git['"]\\s*,\\s*\\[\\s*['"]merge-base['"]\\s*,\\s*['"]--is-ancestor['"]\\s*,\\s*value\\s*,\\s*['"]HEAD['"]\\s*\\]\\s*,\\s*${options}\\s*\\)\\s*;?$`
    );
    const trustedGitCall = new RegExp(
      `^${assignment}${escaped}\\(\\s*TRUSTED_GIT_EXECUTABLE\\s*,\\s*${literalArray}\\s*,\\s*${options}\\s*\\)\\s*;?$`
    );
    const shellCall = new RegExp(`^${assignment}${escaped}\\(\\s*${literal}\\s*\\)\\s*;?$`);
    const valid = /^(?:execFile|execFileSync|spawn|spawnSync)$/.test(api)
      ? fileCall.test(line) || ancestryCall.test(line) ||
        (recordPath === 'scripts/probe-spawn.js' && trustedGitCall.test(line))
      : shellCall.test(line);
    assert(valid, `${recordPath}: child-process call must use one closed literal form`);
    if (/\benv\s*:\s*CLEAN_GIT_ENV\b/.test(line)) {
      const providerSource = stripJavaScriptComments(text, recordPath);
      const providerSyntax = maskJavaScriptStringsForCapabilities(providerSource);
      const osSyntax = maskJavaScriptStringsForCapabilities(CLEAN_GIT_OS_DECLARATION);
      const processSyntax = maskJavaScriptStringsForCapabilities(
        CLEAN_GIT_PROCESS_DECLARATION
      );
      const environmentSyntax = maskJavaScriptStringsForCapabilities(
        CLEAN_GIT_ENV_DECLARATION
      );
      assert(providerSyntax.split(osSyntax).length === 2 &&
        providerSyntax.split(processSyntax).length === 2 &&
        providerSyntax.split(environmentSyntax).length === 2,
        `${recordPath}: clean Git environment must use the canonical frozen declaration`);
      const remainingCleanEnvironmentBindings = maskJavaScriptStrings(providerSyntax
        .replace(osSyntax, '')
        .replace(processSyntax, '')
        .replace(environmentSyntax, '')
      ).replace(/\benv\s*:\s*CLEAN_GIT_ENV\b/g, '');
      assert(!/\b(?:CLEAN_GIT_ENV|nodeProcess|os)\b/.test(remainingCleanEnvironmentBindings),
        `${recordPath}: canonical clean Git environment providers cannot be shadowed or aliased`);
      const osImports = providerSyntax.match(
        /\brequire\s*\(\s*['"](?:node:)?os['"]\s*\)|\bfrom\s*['"](?:node:)?os['"]|\bimport\s*(?:\(\s*)?['"](?:node:)?os['"]/g
      ) || [];
      const processImports = providerSyntax.match(
        /\brequire\s*\(\s*['"](?:node:)?process['"]\s*\)|\bfrom\s*['"](?:node:)?process['"]|\bimport\s*(?:\(\s*)?['"](?:node:)?process['"]/g
      ) || [];
      assert(osImports.length === 1 && processImports.length === 1,
        `${recordPath}: canonical clean Git environment providers must be the sole direct module imports`);
      const requireBindings = providerSyntax
        .replace(osSyntax, '')
        .replace(processSyntax, '')
        .replace(/\brequire\s*\(\s*['"][^'"]+['"]\s*\)/g, '')
        .replace(/\brequire\.main\b/g, '');
      assert(!/\brequire\b/.test(maskJavaScriptStrings(requireBindings)),
        `${recordPath}: canonical clean Git environment require provider cannot be shadowed`);
    }
    if (/\benv\s*:\s*CLOSED_GIT_ENV\b/.test(line)) {
      const providerSource = stripJavaScriptComments(text, recordPath);
      const providerSyntax = maskJavaScriptStringsForCapabilities(providerSource);
      const osSyntax = maskJavaScriptStringsForCapabilities(CLEAN_GIT_OS_DECLARATION);
      const environmentSyntaxes = [
        CLOSED_GIT_ENV_DECLARATION,
        CLOSED_GIT_NO_LAZY_ENV_DECLARATION
      ].map(maskJavaScriptStringsForCapabilities);
      const matchingEnvironments = environmentSyntaxes.filter((declaration) =>
        providerSyntax.split(declaration).length === 2);
      assert(providerSyntax.split(osSyntax).length === 2 &&
        matchingEnvironments.length === 1,
      `${recordPath}: closed Git environment must use the canonical frozen declaration`);
      const remainingBindings = maskJavaScriptStrings(providerSyntax
        .replace(osSyntax, '')
        .replace(matchingEnvironments[0], '')
      ).replace(/\benv\s*:\s*CLOSED_GIT_ENV\b/g, '');
      assert(!/\b(?:CLOSED_GIT_ENV|nodeProcess|os)\b/.test(remainingBindings),
        `${recordPath}: closed Git environment providers cannot be shadowed or aliased`);
      const osImports = providerSyntax.match(
        /\brequire\s*\(\s*['"](?:node:)?os['"]\s*\)|\bfrom\s*['"](?:node:)?os['"]|\bimport\s*(?:\(\s*)?['"](?:node:)?os['"]/g
      ) || [];
      assert(osImports.length === 1 && !/['"](?:node:)?process['"]/.test(providerSyntax),
        `${recordPath}: closed Git environment must have only its direct os provider`);
    }
    if (ancestryCall.test(line)) {
      assert(text.includes("const COMMIT_RE = new RegExp('^[0-9a-f]{40}$', 'i');") &&
        /function implementationBaseError\(root, value\) \{\s*if \(!COMMIT_RE\.test\(value\)\) return 'invalid-implementation-base';/.test(text),
      `${recordPath}: bounded ancestry identifier must be validated as exactly 40 hexadecimal characters`);
    }
  }
}

function trustedRuntimeToolEntrypoint(
  records,
  executableIndex,
  trustedFiles,
  trustedSkill
) {
  if (!(trustedFiles instanceof Set) || executableIndex !== 0 ||
      typeof trustedSkill !== 'string' || !trustedSkill) return false;
  const executable = records[executableIndex];
  const legacy = executable?.value === TRUSTED_RUNTIME_TOOL &&
    executable.raw === TRUSTED_RUNTIME_TOOL;
  const local = executable?.value === 'node' && executable.raw === 'node' &&
    records[1]?.value === TRUSTED_RUNTIME_RUNNER &&
    records[1]?.raw === `"${TRUSTED_RUNTIME_RUNNER}"`;
  if (!legacy && !local) return false;
  const args = records.slice(executableIndex + (local ? 2 : 1));
  if (args.length !== 1 ||
      args.some((token) => token.dynamic || token.executes || token.expansion)) {
    return false;
  }
  if (!/^'[^']+'$/.test(args[0].raw)) return false;
  let input;
  try {
    input = JSON.parse(args[0].value);
  } catch {
    return false;
  }
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      JSON.stringify(Object.keys(input).sort()) !==
        JSON.stringify(['args', 'cwd', 'entrypoint']) ||
      input.cwd !== '<repository-root>' ||
      !Array.isArray(input.args) ||
      input.args.length > 64 ||
      input.args.some((value) =>
        typeof value !== 'string' || value.length > 16 * 1024 || value.includes('\0'))) {
    return false;
  }
  const match = /^([a-z0-9][a-z0-9-]*)\/([a-z0-9][a-z0-9-]*\.js)$/.exec(
    input.entrypoint || ''
  );
  return match &&
    match[1] === trustedSkill &&
    Object.hasOwn(RUNTIME_ENTRYPOINTS, input.entrypoint) &&
    trustedFiles.has(`scripts/${match[2]}`)
    ? input.entrypoint
    : null;
}

function trustedRuntimeToolInstruction(
  records,
  executableIndex,
  trustedFiles,
  trustedSkill
) {
  return Boolean(trustedRuntimeToolEntrypoint(
    records,
    executableIndex,
    trustedFiles,
    trustedSkill
  ));
}

function nodeCommandResolutionMutation(records) {
  const tokens = records.map((token) => token.value);
  const resolverTableTarget = (value) =>
    /^(?:BASH_CMDS|aliases|commands|functions)(?:\[[^\]]*\])?(?:\+?=.*)?$/
      .test(value || '');
  for (const record of records) {
    const tableAssignment =
      /^(?:BASH_CMDS|aliases|commands|functions)\[([^\]]*)\]\+?=/.exec(record.value);
    if (!tableAssignment) {
      if (/^(?:BASH_CMDS|aliases|commands|functions)\[/.test(record.raw) &&
          (record.dynamic || record.executes || /[$`]/.test(record.raw))) return true;
      continue;
    }
    const tableKey = tableAssignment[1].replace(/^(['"])(.*)\1$/, '$2');
    if (record.dynamic || record.executes || /[$`]/.test(record.raw) ||
        tableKey === 'node') return true;
  }
  const executableIndex = shellExecutableIndex(records);
  if (executableIndex < 0) return false;
  const command = path.posix.basename(
    records[executableIndex]?.value.replace(/\\/g, '/') || ''
  ).toLowerCase();
  const argRecords = records.slice(executableIndex + 1);
  const args = argRecords.map((token) => token.value);
  const resolutionMutator = new Set([
    'alias', 'autoload', 'declare', 'doskey', 'enable', 'export', 'functions',
    'hash', 'let', 'local', 'mapfile', 'read', 'readarray', 'rehash', 'readonly',
    'typeset', 'unalias', 'unfunction', 'unhash', 'unset'
  ]);
  if (resolutionMutator.has(command) &&
      argRecords.some((token) => token.dynamic || token.executes || token.expansion)) {
    return true;
  }
  if (command === 'alias') return args.some((token) => /^node=/.test(token));
  if (command === 'hash') return args.length > 0;
  if (command === 'rehash') return true;
  if (['unalias', 'unfunction', 'unhash'].includes(command)) {
    return args.some((token) => token === 'node');
  }
  if (command === 'unset') {
    const options = args.filter((token) => /^-[^-]/.test(token)).join('');
    const names = args.filter((token) => !token.startsWith('-'));
    return (options.includes('f') && names.includes('node')) ||
      names.includes('BASH_CMDS');
  }
  if (command === 'printf') {
    const target = shellPrintfVariableTarget(args);
    const targetRecord = target ? argRecords[target.index] : null;
    return Boolean(target && (
      targetRecord?.dynamic || targetRecord?.executes || targetRecord?.expansion ||
      resolverTableTarget(target.value)
    ));
  }
  if (['read', 'mapfile', 'readarray', 'let'].includes(command)) {
    return args.some(resolverTableTarget);
  }
  if (command === 'set') {
    for (let index = 0; index < args.length; index += 1) {
      if (args[index] === '--') return false;
      if (argRecords[index].dynamic || argRecords[index].executes ||
          argRecords[index].expansion) return true;
      if (!/^[+-]/.test(args[index])) return false;
      const optionBody = args[index].slice(1);
      const arrayIndex = optionBody.indexOf('A');
      const namedOptionIndex = optionBody.indexOf('o');
      if (namedOptionIndex >= 0 &&
          (arrayIndex < 0 || namedOptionIndex < arrayIndex)) {
        if (namedOptionIndex === optionBody.length - 1) index += 1;
        continue;
      }
      if (arrayIndex >= 0) {
        const attachedTarget = optionBody.slice(arrayIndex + 1);
        const targetIndex = attachedTarget ? index : index + 1;
        const target = attachedTarget || args[targetIndex];
        const targetRecord = argRecords[targetIndex];
        return Boolean(targetRecord?.dynamic || targetRecord?.executes ||
          targetRecord?.expansion || resolverTableTarget(target));
      }
    }
    return false;
  }
  if (['declare', 'export', 'local', 'readonly'].includes(command)) {
    const options = args.filter((token) => /^-[^-]/.test(token)).join('');
    return options.includes('n') || args.some(resolverTableTarget);
  }
  if (['autoload', 'enable', 'functions'].includes(command)) {
    return args.some((token) => token === 'node' || /^node=/.test(token));
  }
  if (command === 'typeset') {
    const options = args.filter((token) => /^-[^-]/.test(token)).join('');
    return options.includes('n') || args.some(resolverTableTarget) ||
      (options.includes('f') && options.includes('u') && args.includes('node'));
  }
  return command === 'doskey' && args.some((token) => /^node=/.test(token));
}

function hasShellHeredocOperator(value) {
  const normalized = value.replace(/\\\r?\n/g, '');
  return normalized.includes('<<') || normalized.includes('$(') || normalized.includes('`');
}

function trustedNodeFenceContractViolation(text) {
  for (const rawLine of text.split('\n')) {
    const line = rawLine.replace(/\r$/, '');
    const marker = /`{3,}|~{3,}/.exec(line);
    if (!marker) continue;
    if (marker.index !== 0 || marker[0] !== '```') return true;
    const info = line.slice(marker[0].length).trim();
    if (info && info !== 'bash') return true;
  }
  return false;
}

function hasTrustedRuntimeToolInstruction(text, trustedFiles, trustedSkill) {
  const trustedInValue = (value) =>
    shellCommandSegments(value.replace(/\\\r?\n/g, '')).some((segment) => {
      const records = shellTokenRecords(segment);
      return trustedRuntimeToolInstruction(
        records,
        shellExecutableIndex(records),
        trustedFiles,
        trustedSkill
      );
    });
  if (shellCommandContexts(text).some(trustedInValue)) return true;
  for (const rawLine of shellLogicalLines(text)) {
    if (trustedInValue(normalizeMarkdownCommandLine(rawLine).replace(/^\$\s+/, ''))) {
      return true;
    }
    for (const match of rawLine.matchAll(/`([^`]+)`/g)) {
      if (trustedInValue(match[1])) return true;
    }
  }
  return false;
}

function hasTrustedRuntimeWriteInstruction(text, trustedFiles, trustedSkill) {
  const trustedWriteInValue = (value) =>
    shellCommandSegments(value.replace(/\\\r?\n/g, '')).some((segment) => {
      const records = shellTokenRecords(segment);
      const entrypoint = trustedRuntimeToolEntrypoint(
        records,
        shellExecutableIndex(records),
        trustedFiles,
        trustedSkill
      );
      return Boolean(entrypoint && !READ_ONLY_RUNTIME_ENTRYPOINTS.has(entrypoint));
    });
  if (shellCommandContexts(text).some(trustedWriteInValue)) return true;
  for (const rawLine of shellLogicalLines(text)) {
    if (trustedWriteInValue(
      normalizeMarkdownCommandLine(rawLine).replace(/^\$\s+/, '')
    )) return true;
    for (const match of rawLine.matchAll(/`([^`]+)`/g)) {
      if (trustedWriteInValue(match[1])) return true;
    }
  }
  return false;
}

function stripTrustedRuntimeToolInstructions(text, trustedFiles, trustedSkill) {
  const trustedInValue = (value) => {
    const records = shellTokenRecords(value.replace(/\\\r?\n/g, ''));
    return trustedRuntimeToolInstruction(
      records,
      shellExecutableIndex(records),
      trustedFiles,
      trustedSkill
    );
  };
  return text.split('\n').map((line) => {
    let removedTrustedCodeSpan = false;
    const withoutTrustedCodeSpans = line.replace(/`([^`]+)`/g, (span, code) => {
      if (!trustedInValue(code)) return span;
      removedTrustedCodeSpan = true;
      return '';
    });
    if (removedTrustedCodeSpan &&
        /^\s*(?:[-*]\s*)?(?:(?:call|execute|invoke|run|use)\s*)?[.;:。]?\s*$/i
          .test(withoutTrustedCodeSpans)) {
      return '';
    }
    const rawCommand = stripMarkdownBlockquote(withoutTrustedCodeSpans).trim();
    if (trustedInValue(rawCommand)) return '';
    const normalized = normalizeMarkdownCommandLine(
      withoutTrustedCodeSpans
    ).replace(/^\$\s+/, '');
    return trustedInValue(normalized) ? '' : withoutTrustedCodeSpans;
  }).join('\n');
}

function shellValueMutatesNodeResolution(value) {
  const executableText = shellExecutableBodyText(value)
    .replace(/\\\r?\n/g, '')
    .replace(/\\([A-Za-z_])/g, '$1');
  const resolverTableAssignment =
    /\b(?:BASH_CMDS|aliases|commands|functions)\s*(?:\[[^\]\n]*\]\s*)?\+?=/
      .test(executableText);
  const shellFunctionDefinition =
    /(?:^|[;&|({}\n]|\b(?:then|elif|else|do)\s+)function(?:\s+|$)/m
      .test(executableText) ||
    /\b[A-Za-z_][A-Za-z0-9_]*\s*\(\s*\)/.test(executableText);
  if (resolverTableAssignment || shellFunctionDefinition) return true;
  return shellCommandSegments(value).some((segment) => {
    const records = shellTokenRecords(segment);
    if (nodeCommandResolutionMutation(records)) return true;
    const executableIndex = shellExecutableIndex(records);
    const command = path.posix.basename(
      records[executableIndex]?.value.replace(/\\/g, '/') || ''
    ).toLowerCase();
    return ['.', 'eval', 'source', 'trap'].includes(command);
  });
}

function hasNodeCommandResolutionMutation(text) {
  return shellCommandContexts(text).some((context) =>
    hasShellHeredocOperator(context) || shellValueMutatesNodeResolution(context)
  );
}

function observedOperations(records, options = {}) {
  const trustedFiles = options.trustedFiles || new Set();
  const trustedSkill = options.trustedSkill || '';
  const operations = new Set(['read']);
  const instructionTexts = records
    .filter((record) => !['.js', '.cjs', '.mjs'].includes(path.posix.extname(record.path)))
    .map((record) => path.posix.extname(record.path) === '.md'
      ? stripRoutingContracts(instructionText(record))
      : instructionText(record));
  const trustsRuntimeToolInstruction = instructionTexts.some((text) =>
    hasTrustedRuntimeToolInstruction(text, trustedFiles, trustedSkill)
  );
  assert(!trustsRuntimeToolInstruction ||
    !instructionTexts.some((text) =>
      trustedNodeFenceContractViolation(text) ||
      hasNodeCommandResolutionMutation(text)
    ),
  'candidate contains unsupported Node command resolution mutation');
  for (const record of records) {
    const extension = path.posix.extname(record.path);
    if (record.path.startsWith('scripts/')) {
      assert(['.js', '.cjs', '.mjs'].includes(extension),
        `candidate script has unsupported executable type: ${record.path}`);
    }
    const isMarkdown = extension === '.md';
    const isInstructionText = !['.js', '.cjs', '.mjs'].includes(extension);
    const decodedText = instructionText(record);
    const text = isMarkdown ? stripRoutingContracts(decodedText) : decodedText;
    const trustsRuntimeInstruction =
      hasTrustedRuntimeToolInstruction(text, trustedFiles, trustedSkill);
    const trustsRuntimeWriteInstruction =
      hasTrustedRuntimeWriteInstruction(text, trustedFiles, trustedSkill);
    const shellText = stripTrustedRuntimeToolInstructions(
      text,
      trustedFiles,
      trustedSkill
    );
    // A prose-only workflow can declare its sensitive mutation without a
    // fabricated executable example. This adds sensitivity; it never exempts
    // commands or replaces the separate user-authorization contract.
    if (isInstructionText) {
      for (const operation of SENSITIVE_OPERATIONS) {
        if (new RegExp(`\\b${operation} operation\\b`).test(text)) operations.add(operation);
      }
    }
    const javascriptCommentFreeText = ['.js', '.cjs', '.mjs'].includes(extension)
      ? stripJavaScriptComments(text, record.path)
      : text;
    const javascriptLexicalText = ['.js', '.cjs', '.mjs'].includes(extension)
      ? maskJavaScriptStrings(javascriptCommentFreeText)
      : text;
    const javascriptCapabilityText = ['.js', '.cjs', '.mjs'].includes(extension)
      ? maskJavaScriptStringsForCapabilities(javascriptCommentFreeText)
      : text;
    const gitEnvironmentSource = text
      .replace(CLEAN_GIT_ENV_DECLARATION, '')
      .replace(CLOSED_GIT_ENV_DECLARATION, '')
      .replace(CLOSED_GIT_NO_LAZY_ENV_DECLARATION, '');
    const gitEnvironmentCommentFree = isInstructionText
      ? gitEnvironmentSource
      : stripJavaScriptComments(gitEnvironmentSource, record.path);
    const gitEnvironmentText = isInstructionText
      ? gitEnvironmentSource
      : maskJavaScriptStrings(gitEnvironmentCommentFree);
    assert(!GIT_ENVIRONMENT_PATTERN.test(gitEnvironmentText) &&
      !GIT_ENVIRONMENT_QUOTED_KEY_PATTERN.test(gitEnvironmentCommentFree),
      `${record.path}: candidate contains unsupported Git environment configuration`);
    const environmentText = javascriptLexicalText;
    assert(!ENVIRONMENT_MUTATION_PATTERN.test(environmentText),
      `${record.path}: candidate contains unsupported environment mutation`);
    if (isInstructionText) {
      assertNoPowerShellExpressionInvocation(shellText, record.path);
      assertNoWindowsCommandDynamicInvocation(shellText, record.path);
      assertNoFragmentedExecutable(shellText, record.path);
      assert(!hasShellEnvironmentMutation(shellText),
        `${record.path}: candidate contains unsupported Git shell environment mutation`);
    }
    if (/\b(?:apply_patch|(?:promises\.)?(?:writeFile|appendFile|copyFile|cp|mkdir|rm|unlink|rename)(?:Sync)?|touch|sed\s+-i|tee|chmod|ln\s+-s|truncate|dd\s+)\b/.test(text)) {
      operations.add('local-write');
    }
    if (trustsRuntimeWriteInstruction) operations.add('local-write');
    if (isInstructionText && shellCommandContexts(shellText).some((context) =>
      shellCommandSegments(context).some((segment) =>
        shellTimeWrites(shellTokenRecords(segment))
      )
    )) operations.add('local-write');
    if (isInstructionText && shellCommandContexts(shellText).some((context) =>
      shellCommandSegments(context).some((segment) =>
        shellParallelWriteOperations(shellTokenRecords(segment)).has('connector-write')
      )
    )) operations.add('connector-write');
    if (isInstructionText) {
      const commandContexts = shellCommandContexts(shellText);
      const declaredShellFunctions = shellFunctionNames(commandContexts.join('\n'));
      for (const context of commandContexts) {
        for (const segment of shellCommandSegments(context)) {
          const tokenRecords = shellTokenRecords(segment);
          const tokens = tokenRecords.map((token) => token.value);
          const executableIndex = shellExecutableIndex(tokenRecords);
          const executableRecord = executableIndex >= 0 ? tokenRecords[executableIndex] : null;
          const executable = executableRecord
            ? path.posix.basename(executableRecord.value.replace(/\\/g, '/')).toLowerCase()
            : '';
          const trustedRuntimeTool = trustedRuntimeToolInstruction(
            tokenRecords,
            executableIndex,
            trustedFiles,
            trustedSkill
          );
          if (trustedRuntimeTool) operations.add('local-write');
          const wrappedRuntimeTool = tokenRecords.some((token, index) =>
            index !== executableIndex && token.value === TRUSTED_RUNTIME_TOOL
          );
          if (wrappedRuntimeTool) {
            operations.add('local-write');
            operations.add('connector-write');
          }
          if (executable && !SHELL_AUDITED_COMMANDS.has(executable) &&
              !trustedRuntimeTool &&
              !declaredShellFunctions.has(executable)) {
            operations.add('local-write');
            operations.add('connector-write');
          }
          if (['parallel', 'watch'].includes(executable) ||
              shellSubprocessOptionValues(
                executable,
                tokenRecords.slice(executableIndex + 1)
              ).length > 0) {
            operations.add('local-write');
            operations.add('connector-write');
          }
          if (/^(?:powershell(?:\.exe)?|pwsh)$/i.test(executable) &&
              (tokenRecords.slice(executableIndex + 1).some((token) =>
                /^-(?:f|fi|fil|file)(?:[=:]|$)/i.test(token.value)
              ) || tokenRecords.slice(executableIndex + 1).some((token) =>
                /\.ps1$/i.test(token.value)
              ))) {
            operations.add('local-write');
            operations.add('connector-write');
          }
          const setxIndex = tokens.findIndex((token) =>
            /^(?:setx|setx\.exe)$/i.test(path.posix.basename(token))
          );
          if (setxIndex >= 0) {
            operations.add('local-write');
            if (tokens.slice(setxIndex + 1).some((token) => /^\/s(?::|$)/i.test(token))) {
              operations.add('connector-write');
            }
          }
          const filesystemMutator = tokens.find((token) =>
            /^(?:ac|add-content|attrib|cipher|clc|clear-content|clear-item|cli|compact|copy|copy-item|copy-itemproperty|cp|cpi|cpp|del|epcsv|erase|export-clixml|export-csv|fsutil|icacls|md|mi|mkdir|mklink|move|move-item|move-itemproperty|mp|mv|new-item|new-itemproperty|ni|np|out-file|rd|ren|rename|rename-item|rename-itemproperty|remove-item|remove-itemproperty|replace|ri|rm|rmdir|rni|robocopy|rp|sc|set-acl|set-content|set-item|set-itemproperty|si|sp|takeown|tee|tee-object|xcopy)$/i
              .test(path.posix.basename(token))
          );
          if (filesystemMutator) {
            operations.add('local-write');
            if (context.includes('\\\\')) operations.add('connector-write');
            if (tokenRecords.some((token) =>
              /^-(?:Fr(?:o(?:m(?:S(?:e(?:s(?:s(?:i(?:o(?:n)?)?)?)?)?)?)?)?)?|To(?:S(?:e(?:s(?:s(?:i(?:o(?:n)?)?)?)?)?)?)?)(?:[=:]|$)/i
                .test(token.value)
            )) operations.add('connector-write');
          }
          const regIndex = tokens.findIndex((token) =>
            /^(?:reg|reg\.exe)$/i.test(path.posix.basename(token))
          );
          if (regIndex >= 0 && /^(?:add|copy|delete|export|import|load|restore|save|unload)$/i
            .test(tokens[regIndex + 1] || '')) {
            operations.add('local-write');
            if (context.includes('\\\\')) operations.add('connector-write');
          }
          const curlIndex = tokens.findIndex((token) =>
            /^(?:curl|curl\.exe)$/i.test(path.posix.basename(token))
          );
          if (curlIndex >= 0 && tokens.slice(curlIndex + 1).some((token) =>
            /^(?:-[^-]*[cDoO].*|--alt-svc(?:=.*)?|--cookie-jar(?:=.*)?|--create-dirs|--dump-header(?:=.*)?|--etag-save(?:=.*)?|--hsts(?:=.*)?|--libcurl(?:=.*)?|--output(?:=.*)?|--output-dir(?:=.*)?|--remote-header-name|--remote-name(?:-all)?|--stderr(?:=.*)?|--trace(?:-ascii)?(?:=.*)?)$/.test(token)
          )) operations.add('local-write');
          if (curlIndex >= 0) {
            const curlArgs = tokenRecords.slice(curlIndex + 1);
            for (let index = 0; index < curlArgs.length; index += 1) {
              const option = curlArgs[index];
              const shortWriteOut = shellShortOptionArgument(option.value, ['w']);
              const longWriteOut = /^--write-out(?:=(.*))?$/.exec(option.value);
              if (!shortWriteOut && !longWriteOut) continue;
              const format = shortWriteOut
                ? (shortWriteOut.consumesNext ? curlArgs[index + 1] : {
                    value: shortWriteOut.attached,
                    dynamic: option.dynamic,
                    executes: option.executes,
                    expansion: option.expansion
                  })
                : (longWriteOut[1] === undefined ? curlArgs[index + 1] : {
                    value: longWriteOut[1],
                    dynamic: option.dynamic,
                    executes: option.executes,
                    expansion: option.expansion
                  });
              if (!format || format.dynamic || format.executes || format.expansion ||
                  /%output\{[^}]+\}/i.test(format.value)) {
                operations.add('local-write');
              }
            }
          }
          const wgetIndex = tokens.findIndex((token) =>
            /^(?:wget|wget\.exe)$/i.test(path.posix.basename(token))
          );
          if (wgetIndex >= 0) {
            operations.add('local-write');
          }
          const externalTransferConfig = (curlIndex >= 0 &&
            tokens.slice(curlIndex + 1).some((token) =>
              /^-K.+|^-K$|^--config(?:=|$)/.test(token)
            )) || (wgetIndex >= 0 && tokens.slice(wgetIndex + 1).some((token) =>
              /^(?:-e.+|-e|--config(?:=|$)|--execute(?:=|$))/.test(token)
            ));
          if (externalTransferConfig) {
            operations.add('local-write');
            operations.add('connector-write');
          }
          const tarIndex = tokens.findIndex((token) =>
            /^(?:tar|tar\.exe)$/i.test(path.posix.basename(token))
          );
          if (tarIndex >= 0 && tokens.slice(tarIndex + 1).some((token) =>
            /^(?:--append|--concatenate|--create|--delete|--extract|--get|--update)(?:=|$)/
              .test(token) || /^-[^-]*[Acxru]/.test(token)
          ) || (tarIndex >= 0 && /^[A-Za-z]*[Acxru][A-Za-z]*$/
            .test(tokens[tarIndex + 1] || ''))) operations.add('local-write');
          if (tarIndex >= 0 && tokens.slice(tarIndex + 1).some((token) =>
            shellLongOptionMatches(
              token.split('=', 1)[0],
              new Set(['--index-file', '--volno-file'])
            )
          )) operations.add('local-write');
          const tarArguments = tarIndex >= 0 ? tokenRecords.slice(tarIndex + 1) : [];
          const tarOptionEnd = tarArguments.findIndex((token) => token.value === '--');
          const tarOptions = tarOptionEnd >= 0 ? tarArguments.slice(0, tarOptionEnd) : tarArguments;
          const tarForceLocal = tarOptions.some((token) => shellLongOptionMatches(
            token.value.split('=', 1)[0],
            new Set(['--force-local'])
          ));
          if (tarIndex >= 0 && !tarForceLocal &&
              tarArchiveOptionValues(tarArguments).some(tarArchiveIsRemote)) {
            operations.add('connector-write');
          }
          const sortIndex = tokens.findIndex((token) =>
            /^sort$/i.test(path.posix.basename(token))
          );
          if (sortIndex >= 0 && tokens.slice(sortIndex + 1).some((token) =>
            /^(?:-o.+|-o)$/.test(token) || shellLongOptionMatches(
              token.split('=', 1)[0],
              new Set(['--output'])
            )
          )) operations.add('local-write');
          const uniqIndex = tokens.findIndex((token) =>
            /^uniq$/i.test(path.posix.basename(token))
          );
          if (uniqIndex >= 0 &&
              uniqPositionalArguments(tokens.slice(uniqIndex + 1)).length >= 2) {
            operations.add('local-write');
          }
          if (tokens.some((token) =>
            /^(?:7z|bunzip2|bzip2|gzip|gunzip|unzip|unxz|xz|zip)(?:\.exe)?$/i
              .test(path.posix.basename(token))
          )) operations.add('local-write');
          const zipIndex = tokens.findIndex((token) =>
            /^(?:zip|zip\.exe)$/i.test(path.posix.basename(token))
          );
          if (zipIndex >= 0 && tokens.slice(zipIndex + 1).some((token) =>
            /^-TT(?:.+)?$|^--unzip-command(?:=|$)/.test(token)
          )) operations.add('connector-write');
          const packageManagerIndex = tokens.findIndex((token) =>
            /^(?:bun|cargo|composer|dotnet|gem|go|npm|npx|pip\d*|pipx|pnpm|poetry|uv|yarn|brew)$/i
              .test(path.posix.basename(token))
          );
          if (packageManagerIndex >= 0) {
            const manager = path.posix.basename(tokens[packageManagerIndex]).toLowerCase();
            const packageArgs = tokenRecords.slice(packageManagerIndex + 1);
            const packageWrites = /^(?:add|b|build|c|cache|ci|clean|create|dedupe|delete|deploy|download|env|exec|fetch|fix|get|i|import|init|inject|install|link|lock|new|pack|patch|prune|r|rebuild|reinstall|remove|require|restart|restore|rm|run|self-update|set|start|stop|sync|test|tool|un|uninject|uninstall|unlink|update|upgrade|up|venv|wheel|workload|x)$/i;
            const packageRemoteWrites = /^(?:access|deprecate|dist-tag|hook|login|logout|owner|profile|publish|push|star|tag|team|token|unpublish|unstar|yank)$/i;
            const packageReadOnly = /^(?:--help|--version|-h|-v|audit|bin|completion|config|debug|deps|doctor|explain|freeze|fund|help|info|leaves|list|ll|locate-project|ls|metadata|outdated|prefix|read-manifest|root|search|show|tree|version|view|why)$/i;
            const hasDynamicArgument = packageArgs.some((token) => token.dynamic || token.executes || token.expansion);
            const packageCommand = packageArgs.find((token) => !token.value.startsWith('-'));
            const packageCommandIndex = packageCommand ? packageArgs.indexOf(packageCommand) : -1;
            const packageCommandReadOnly = packageReadOnly.test(packageCommand?.value || '') ||
              (/^pip\d*$/i.test(manager) && /^check$/i.test(packageCommand?.value || ''));
            const configIndex = packageArgs.findIndex((token) => /^(?:config|pkg)$/i.test(token.value));
            const configArgs = configIndex >= 0 ? packageArgs.slice(configIndex + 1) : [];
            const nestedConfigMutation = configArgs.length > 0 &&
              !/^(?:get|list|ls|show)$/i.test(configArgs[0].value) &&
              (configArgs.length > 1 || /^(?:delete|edit|rm|set|unset)$/i.test(configArgs[0].value));
            const packageEditorInvocation = configIndex >= 0 && configArgs.some((token) =>
              /^(?:edit|-e|--editor(?:=.*)?)$/i.test(token.value) ||
              (manager === 'composer' && /^-[^-]*e/i.test(token.value))
            );
            const versionMutation = /^version$/i.test(packageCommand?.value || '') &&
              packageArgs.slice(packageCommandIndex + 1).some((token) => !token.value.startsWith('-'));
            const implicitPackageScript = packageCommand &&
              !packageCommandReadOnly &&
              !packageWrites.test(packageCommand.value) &&
              !packageRemoteWrites.test(packageCommand.value);
            const packageScriptExecution = manager === 'npx' || implicitPackageScript ||
              packageArgs.some((token) =>
                /^(?:exec|restart|run|start|stop|test|x)$/i.test(token.value)
              );
            const packageLifecycleHooks = packageArgs.some((token) =>
              /^(?:add|b|build|c|ci|fix|i|inject|install|link|pack|patch|prepare|prune|rebuild|reinstall|remove|require|rm|un|uninject|uninstall|unlink|update|upgrade|up|version|wheel)$/i
                .test(token.value)
            );
            const packageDependencyAccess = packageArgs.some((token) =>
              /^(?:create|download|fetch|get|restore|self-update|sync|tool|venv|workload)$/i
                .test(token.value)
            );
            const packageAuditFix = packageArgs.some((token, index) =>
              /^audit$/i.test(token.value) && /^fix$/i.test(packageArgs[index + 1]?.value || '')
            );
            const packageInitializerAccess = packageArgs.some((token, index) =>
              /^init$/i.test(token.value) && packageArgs.slice(index + 1)
                .some((argument) => !argument.value.startsWith('-'))
            );
            const packageBrowserArgs = packageArgs.slice(packageCommandIndex + 1);
            const packageBrowserInvocation = manager === 'npm' &&
              /^fund$/i.test(packageCommand?.value || '') &&
              !packageBrowserArgs.some((token) => /^--browser=false$/i.test(token.value)) &&
              packageBrowserArgs.some((token) =>
                !token.value.startsWith('-') || /^--browser(?:=.*)?$/i.test(token.value)
              ) || manager === 'brew' && /^info$/i.test(packageCommand?.value || '') &&
              packageBrowserArgs.some((token) => /^--github$/i.test(token.value));
            const packageViewerInvocation = ['cargo', 'dotnet', 'npm'].includes(manager) &&
              /^help$/i.test(packageCommand?.value || '') &&
              packageArgs.slice(packageCommandIndex + 1).some((token) =>
                !token.value.startsWith('-')
              );
            const yarnImplicitInstall = manager === 'yarn' &&
              (packageArgs.length === 0 || (!packageCommand &&
                !packageArgs.some((token) => /^(?:--help|--version|-h|-v)$/i.test(token.value))));
            if (manager === 'npx' || hasDynamicArgument ||
                yarnImplicitInstall ||
                nestedConfigMutation || packageEditorInvocation || packageBrowserInvocation ||
                packageViewerInvocation ||
                versionMutation ||
                packageArgs.some((token) => packageWrites.test(token.value)) ||
                (packageCommand && !packageCommandReadOnly)) {
              operations.add('local-write');
            }
            if (hasDynamicArgument || yarnImplicitInstall || packageScriptExecution || packageLifecycleHooks ||
                packageDependencyAccess ||
                packageAuditFix || packageInitializerAccess || packageEditorInvocation ||
                packageBrowserInvocation || packageViewerInvocation ||
                packageArgs.some((token) => /^(?:adduser|org|signin|signout)$/i.test(token.value)) ||
                packageArgs.some((token) => packageRemoteWrites.test(token.value)) ||
                packageArgs.some((token, index) =>
                  /^(?:delete|push)$/i.test(token.value) &&
                  /^(?:nuget|npm)$/i.test(packageArgs[index - 1]?.value || '')
                )) {
              operations.add('connector-write');
            }
          }
          if (/\b(?:Invoke-RestMethod|Invoke-WebRequest|Start-BitsTransfer|irm|iwr)\b/i
            .test(segment) && /(?:^|\s)-(?:OutF(?:i(?:l(?:e)?)?)?|Dest(?:i(?:n(?:a(?:t(?:i(?:o(?:n)?)?)?)?)?)?)?)\b/i
              .test(segment)) {
            operations.add('local-write');
          }
          let webCommandIndex = tokens.findIndex((token) =>
            /^(?:Invoke-RestMethod|Invoke-WebRequest|Start-BitsTransfer|irm|iwr)$/i
              .test(path.posix.basename(token))
          );
          if (webCommandIndex < 0) {
            webCommandIndex = tokens.findIndex((token, index) =>
              /^(?:curl|wget)$/i.test(path.posix.basename(token)) &&
              tokenRecords.slice(index + 1).some((argument) =>
                /^-(?:B(?:o(?:d(?:y)?)?)?|F(?:o(?:r(?:m)?)?)?|I(?:n(?:F(?:i(?:l(?:e)?)?)?)?)?|M(?:e(?:t(?:h(?:o(?:d)?)?)?)?)?)(?:[=:]|$)/i
                  .test(argument.value)
              )
            );
          }
          if (webCommandIndex >= 0) {
            const webArgs = shellTokenRecords(segment).slice(webCommandIndex + 1);
            const methodIndex = webArgs.findIndex((token) =>
              /^-M(?:e(?:t(?:h(?:o(?:d)?)?)?)?)?(?:[=:]|$)/i.test(token.value)
            );
            const methodOption = webArgs[methodIndex];
            const methodSeparator = methodOption?.value.search(/[=:]/) ?? -1;
            const methodValue = methodSeparator >= 0
              ? {
                  value: methodOption.value.slice(methodSeparator + 1),
                  dynamic: methodOption.dynamic || methodOption.executes || methodOption.expansion
                }
              : webArgs[methodIndex + 1];
            const methodWrites = methodIndex >= 0 && (!methodValue || methodValue.dynamic ||
              methodValue.executes || methodValue.expansion ||
              !/^(?:GET|HEAD|OPTIONS|TRACE)$/i.test(methodValue.value));
            const transferTypeIndex = webArgs.findIndex((token) =>
              /^-T(?:r(?:a(?:n(?:s(?:f(?:e(?:r(?:T(?:y(?:p(?:e)?)?)?)?)?)?)?)?)?)?)?(?:[=:]|$)/i
                .test(token.value)
            );
            const transferTypeOption = webArgs[transferTypeIndex];
            const transferTypeSeparator = transferTypeOption?.value.search(/[=:]/) ?? -1;
            const transferTypeValue = transferTypeSeparator >= 0
              ? {
                  value: transferTypeOption.value.slice(transferTypeSeparator + 1),
                  dynamic: transferTypeOption.dynamic || transferTypeOption.executes ||
                    transferTypeOption.expansion
                }
              : webArgs[transferTypeIndex + 1];
            const transferTypeWrites = transferTypeIndex >= 0 && (!transferTypeValue ||
              transferTypeValue.dynamic || transferTypeValue.executes || transferTypeValue.expansion ||
              !/^Download$/i.test(transferTypeValue.value));
            const headersIndex = webArgs.findIndex((token) =>
              /^-H(?:e(?:a(?:d(?:e(?:r(?:s)?)?)?)?)?)?(?:[=:]|$)/i.test(token.value)
            );
            const headersOption = webArgs[headersIndex];
            const headersSeparator = headersOption?.value.search(/[=:]/) ?? -1;
            const headersValue = headersSeparator >= 0
              ? {
                  value: headersOption.value.slice(headersSeparator + 1),
                  dynamic: headersOption.dynamic || headersOption.executes ||
                    headersOption.expansion
                }
              : webArgs[headersIndex + 1];
            const headersWrite = headersIndex >= 0 && (
              /X-(?:(?:HTTP-)?Method-Override|HTTP-Method)\b/i.test(segment) ||
              !headersValue || headersValue.dynamic || headersValue.executes || headersValue.expansion
            );
            if (webArgs.some((token) =>
              /^-(?:B(?:o(?:d(?:y)?)?)?|F(?:o(?:r(?:m)?)?)?|I(?:n(?:F(?:i(?:l(?:e)?)?)?)?)?)(?:[=:]|$)/i
                .test(token.value)
            ) ||
                methodWrites || transferTypeWrites || headersWrite) {
              operations.add('connector-write');
            }
          }
          const httpCommandIndex = tokens.findIndex((token) =>
            /^(?:curl|curl\.exe|wget|wget\.exe)$/i.test(path.posix.basename(token))
          );
          if (httpCommandIndex >= 0) {
            const httpCommand = path.posix.basename(tokens[httpCommandIndex]).toLowerCase();
            const httpArgs = shellTokenRecords(segment).slice(httpCommandIndex + 1);
            for (let index = 0; index < httpArgs.length; index += 1) {
              const option = httpArgs[index];
              let method = null;
              if (/^--(?:request|method)=/i.test(option.value)) {
                method = {
                  value: option.value.slice(option.value.indexOf('=') + 1),
                  dynamic: option.dynamic || option.executes || option.expansion
                };
              } else if ((httpCommand.startsWith('curl') && /^(?:-X|--request)$/i.test(option.value)) ||
                         (httpCommand.startsWith('wget') && shellLongOptionMatches(
                           option.value.split('=', 1)[0],
                           new Set(['--method'])
                         ))) {
                method = option.value.includes('=')
                  ? {
                      value: option.value.slice(option.value.indexOf('=') + 1),
                      dynamic: option.dynamic || option.executes || option.expansion
                    }
                  : httpArgs[index + 1];
              } else if (httpCommand.startsWith('curl')) {
                const shortMethod = shellShortOptionArgument(option.value, ['X']);
                if (shortMethod) {
                  method = shortMethod.attached
                    ? {
                        value: shortMethod.attached.replace(/^=/, ''),
                        dynamic: option.dynamic || option.executes || option.expansion
                      }
                    : httpArgs[index + 1];
                }
              }
              if (method && (method.dynamic || method.executes || method.expansion ||
                  !/^(?:GET|HEAD|OPTIONS|TRACE)$/i.test(method.value))) {
                operations.add('connector-write');
              }
              let header = null;
              if (shellLongOptionMatches(
                option.value.split('=', 1)[0],
                new Set(['--header'])
              )) {
                header = option.value.includes('=')
                  ? {
                      value: option.value.slice(option.value.indexOf('=') + 1),
                      dynamic: option.dynamic || option.executes || option.expansion
                    }
                  : httpArgs[index + 1];
              } else if (httpCommand.startsWith('curl')) {
                const shortHeader = shellShortOptionArgument(option.value, ['H']);
                if (shortHeader) {
                  header = shortHeader.attached
                    ? {
                        value: shortHeader.attached,
                        dynamic: option.dynamic || option.executes || option.expansion
                      }
                    : httpArgs[index + 1];
                }
              }
              if (header && (header.dynamic || header.executes || header.expansion ||
                  /^X-(?:(?:HTTP-)?Method-Override|HTTP-Method)\s*:/i.test(header.value))) {
                operations.add('connector-write');
              }
              if ((httpCommand.startsWith('curl') &&
                    (/^--(?:data(?:-(?:ascii|binary|raw|urlencode))?|form(?:-string)?|json|upload-file)(?:=|$)/i
                      .test(option.value) || /^--quote(?:=|$)/i.test(option.value) ||
                      shellShortOptionArgument(option.value, ['d', 'F', 'Q', 'T']))) ||
                  (httpCommand.startsWith('wget') && shellLongOptionMatches(
                    option.value.split('=', 1)[0],
                    new Set(['--body-data', '--body-file', '--post-data', '--post-file'])
                  ))) {
                operations.add('connector-write');
              }
            }
          }
        }
      }
    }
    if (isInstructionText && markdownHasShellRedirection(
      shellText,
      { plainText: !isMarkdown }
    )) {
      operations.add('local-write');
    }
    if (isInstructionText && (/\b(?:curl|wget)\b[^\n]*(?:-X(?:=|\s*)['"]?(?:POST|PUT|PATCH|DELETE)|--(?:request|method)(?:=|\s+)['"]?(?:POST|PUT|PATCH|DELETE)|--data(?:-(?:ascii|binary|raw|urlencode))?\b|--json\b|--form(?:-string)?\b|--upload-file\b|--post-(?:data|file)\b|--body-(?:data|file)\b)/i.test(text) ||
      /\bcurl\b[^\n]*\s-[A-Za-z]*[dFT](?:\S*|\s)/.test(text))) {
      operations.add('connector-write');
    }
    classifyFilesystemUsage(text, record.path, operations);
    if (!isMarkdown && /['"](?:node:)?v8['"]/.test(text) &&
        /\bwriteHeapSnapshot\b/.test(javascriptCommentFreeText)) {
      operations.add('local-write');
    }
    if (!isMarkdown && /['"](?:node:)?module['"]/.test(text) &&
        /\b(?:enableCompileCache|flushCompileCache)\b/.test(javascriptCommentFreeText)) {
      operations.add('local-write');
    }
    if (!isMarkdown && /['"](?:node:)?trace_events['"]/.test(text) &&
        /\bcreateTracing\b/.test(javascriptCommentFreeText)) {
      operations.add('local-write');
    }
    if (!isMarkdown && /['"](?:node:)?repl['"]/.test(text) &&
        /\bsetupHistory\b/.test(javascriptCommentFreeText)) {
      operations.add('local-write');
    }
    if (!isMarkdown && /['"](?:node:)?inspector['"]/.test(text)) {
      const javascriptCommentFreeText = javascriptCapabilityText;
      const inspectorNamespaces = [
        ...javascriptCommentFreeText.matchAll(/(?:^|[=();,{}\n])\s*(?:(?:const|let|var)\s+)?([A-Za-z_$][\w$]*)\s*(?:=(?!=)|\|\|=|&&=|\?\?=)\s*require\(\s*['"](?:node:)?inspector['"]\s*\)/gm),
        ...javascriptCommentFreeText.matchAll(/\{[^}]*\.\.\.\s*([A-Za-z_$][\w$]*)[^}]*\}\s*=\s*require\(\s*['"](?:node:)?inspector['"]\s*\)/g),
        ...javascriptCommentFreeText.matchAll(/(?:^|[=();,{}\n])\s*(?:(?:const|let|var)\s+)?([A-Za-z_$][\w$]*)\s*=(?!=)\s*\{[^}]*\.\.\.\s*require\(\s*['"](?:node:)?inspector['"]\s*\)[^}]*\}/gm),
        ...javascriptCommentFreeText.matchAll(/\bimport\s+\*\s+as\s+([A-Za-z_$][\w$]*)\s+from\s+['"](?:node:)?inspector['"]/g)
      ].map((match) => match[1]);
      const inspectorOpenBindings = new Set([
        ...sensitiveNamedBindings(javascriptCommentFreeText, 'inspector', 'open'),
        ...[...javascriptCommentFreeText.matchAll(/(?:^|[();,{}\n])\s*(?:(?:const|let|var)\s+)?([A-Za-z_$][\w$]*)\s*(?:=(?!=)|\|\|=|&&=|\?\?=)\s*require\(\s*['"](?:node:)?inspector['"]\s*\)\s*(?:(?:\?\.\s*|\.\s*)open\b|(?:\?\.\s*)?\[\s*\(*\s*['"]open['"]\s*\)*\s*\])/gm)]
          .map((match) => match[1])
      ]);
      const inspectorEscape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      let discoveredInspectorNamespace = true;
      while (discoveredInspectorNamespace) {
        discoveredInspectorNamespace = false;
        for (const namespace of [...inspectorNamespaces]) {
          const escaped = inspectorEscape(namespace);
          for (const match of javascriptCommentFreeText.matchAll(new RegExp(
            `\\{[^}]*\\.\\.\\.\\s*([A-Za-z_$][\\w$]*)[^}]*\\}\\s*=\\s*${escaped}\\b`,
            'g'
          ))) {
            if (!inspectorNamespaces.includes(match[1])) {
              inspectorNamespaces.push(match[1]);
              discoveredInspectorNamespace = true;
            }
          }
          for (const match of javascriptCommentFreeText.matchAll(new RegExp(
            `(?:^|[=();,{}\\n])\\s*(?:(?:const|let|var)\\s+)?([A-Za-z_$][\\w$]*)\\s*=(?!=)\\s*\\{[^}]*\\.\\.\\.\\s*${escaped}\\b[^}]*\\}`,
            'gm'
          ))) {
            if (!inspectorNamespaces.includes(match[1])) {
              inspectorNamespaces.push(match[1]);
              discoveredInspectorNamespace = true;
            }
          }
        }
      }
      for (const namespace of inspectorNamespaces) {
        const escaped = inspectorEscape(namespace);
        for (const match of javascriptCommentFreeText.matchAll(new RegExp(
          `(?:^|[();,{}\\n])\\s*(?:(?:const|let|var)\\s+)?([A-Za-z_$][\\w$]*)\\s*(?:=(?!=)|\\|\\|=|&&=|\\?\\?=)\\s*${escaped}\\s*(?:(?:\\?\\.\\s*|\\.\\s*)open\\b|(?:\\?\\.\\s*)?\\[\\s*\\(*\\s*['"]open['"]\\s*\\)*\\s*\\])`,
          'gm'
        ))) inspectorOpenBindings.add(match[1]);
      }
      let discoveredInspectorAlias = true;
      while (discoveredInspectorAlias) {
        discoveredInspectorAlias = false;
        for (const openBinding of [...inspectorOpenBindings]) {
          const escaped = inspectorEscape(openBinding);
          for (const match of javascriptCommentFreeText.matchAll(new RegExp(
            `(?:^|[();,{}\\n])\\s*(?:(?:const|let|var)\\s+)?([A-Za-z_$][\\w$]*)\\s*(?:=(?!=)|\\|\\|=|&&=|\\?\\?=)\\s*${escaped}\\b`,
            'gm'
          ))) {
            if (!inspectorOpenBindings.has(match[1])) {
              inspectorOpenBindings.add(match[1]);
              discoveredInspectorAlias = true;
            }
          }
        }
      }
      const inspectorOpens =
        /\brequire\(\s*['"](?:node:)?inspector['"]\s*\)\s*(?:\?\.\s*|\.\s*)open\s*(?:\)\s*)?(?:(?:\?\.\s*)?\(|(?:\.\s*(?:call|apply|bind)|\[\s*\(*\s*['"](?:call|apply|bind)['"]\s*\)*\s*\])\s*(?:\?\.\s*)?\()/.test(javascriptCommentFreeText) ||
        /\brequire\(\s*['"](?:node:)?inspector['"]\s*\)\s*(?:\?\.\s*)?\[\s*\(*\s*['"]open['"]\s*\)*\s*\]\s*(?:\)\s*)?(?:(?:\?\.\s*)?\(|(?:\.\s*(?:call|apply|bind)|\[\s*\(*\s*['"](?:call|apply|bind)['"]\s*\)*\s*\])\s*(?:\?\.\s*)?\()/.test(javascriptCommentFreeText) ||
        inspectorNamespaces.some((binding) => new RegExp(
          `\\b${inspectorEscape(binding)}\\s*(?:\\?\\.\\s*|\\.\\s*)open\\s*(?:\\)\\s*)?(?:(?:\\?\\.\\s*)?\\(|(?:\\.\\s*(?:call|apply|bind)|\\[\\s*\\(*\\s*['"](?:call|apply|bind)['"]\\s*\\)*\\s*\\])\\s*(?:\\?\\.\\s*)?\\()`
        ).test(javascriptCommentFreeText)) || inspectorNamespaces.some((binding) => new RegExp(
          `\\b${inspectorEscape(binding)}\\s*(?:\\?\\.\\s*)?\\[\\s*\\(*\\s*['"]open['"]\\s*\\)*\\s*\\]\\s*(?:\\)\\s*)?(?:(?:\\?\\.\\s*)?\\(|(?:\\.\\s*(?:call|apply|bind)|\\[\\s*\\(*\\s*['"](?:call|apply|bind)['"]\\s*\\)*\\s*\\])\\s*(?:\\?\\.\\s*)?\\()`
        ).test(javascriptCommentFreeText)) || [...inspectorOpenBindings].some((binding) => new RegExp(
          `(?:\\(\\s*)?\\b${inspectorEscape(binding)}\\s*(?:\\)\\s*)?(?:(?:\\?\\.\\s*)?\\(|(?:\\.\\s*(?:call|apply|bind)|\\[\\s*\\(*\\s*['"](?:call|apply|bind)['"]\\s*\\)*\\s*\\])\\s*(?:\\?\\.\\s*)?\\()`
        ).test(javascriptLexicalText));
      const inspectorCapabilityReferenced =
        /\brequire\(\s*['"](?:node:)?inspector['"]\s*\)\s*(?:(?:\?\.\s*|\.\s*)open\b|(?:\?\.\s*)?\[\s*\(*\s*['"]open['"]\s*\)*\s*\])/.test(javascriptCommentFreeText) ||
        inspectorNamespaces.some((binding) => new RegExp(
          `\\b${inspectorEscape(binding)}\\s*(?:(?:\\?\\.\\s*|\\.\\s*)open\\b|(?:\\?\\.\\s*)?\\[\\s*\\(*\\s*['"]open['"]\\s*\\)*\\s*\\])`
        ).test(javascriptCommentFreeText)) || inspectorOpenBindings.size > 0;
      if (inspectorOpens || inspectorCapabilityReferenced) {
        operations.add('connector-write');
      }
    }
    if (!isMarkdown && /['"](?:node:)?sqlite['"]/.test(text)) {
      const javascriptCommentFreeText = javascriptCapabilityText;
      const sqliteNamespaceBindings = [
        ...javascriptCommentFreeText.matchAll(/(?:^|[=();,{}\n])\s*(?:(?:const|let|var)\s+)?([A-Za-z_$][\w$]*)\s*(?:=(?!=)|\|\|=|&&=|\?\?=)\s*require\(\s*['"](?:node:)?sqlite['"]\s*\)/gm),
        ...javascriptCommentFreeText.matchAll(/\{[^}]*\.\.\.\s*([A-Za-z_$][\w$]*)[^}]*\}\s*=\s*require\(\s*['"](?:node:)?sqlite['"]\s*\)/g),
        ...javascriptCommentFreeText.matchAll(/(?:^|[=();,{}\n])\s*(?:(?:const|let|var)\s+)?([A-Za-z_$][\w$]*)\s*=(?!=)\s*\{[^}]*\.\.\.\s*require\(\s*['"](?:node:)?sqlite['"]\s*\)[^}]*\}/gm),
        ...javascriptCommentFreeText.matchAll(/\bimport\s+\*\s+as\s+([A-Za-z_$][\w$]*)\s+from\s+['"](?:node:)?sqlite['"]/g)
      ].map((match) => match[1]);
      const sqliteConstructorBindings = new Set([
        ...sensitiveNamedBindings(javascriptCommentFreeText, 'sqlite', 'DatabaseSync'),
        ...[...javascriptCommentFreeText.matchAll(/(?:^|[();,{}\n])\s*(?:(?:const|let|var)\s+)?([A-Za-z_$][\w$]*)\s*(?:=(?!=)|\|\|=|&&=|\?\?=)\s*require\(\s*['"](?:node:)?sqlite['"]\s*\)\s*(?:(?:\?\.\s*|\.\s*)DatabaseSync\b|(?:\?\.\s*)?\[\s*\(*\s*['"]DatabaseSync['"]\s*\)*\s*\])/gm)]
          .map((match) => match[1]),
        ...[...javascriptCommentFreeText.matchAll(/\bclass\s+([A-Za-z_$][\w$]*)\s+extends\s+\(?\s*require\(\s*['"](?:node:)?sqlite['"]\s*\)\s*(?:(?:\?\.\s*|\.\s*)DatabaseSync\b|(?:\?\.\s*)?\[\s*\(*\s*['"]DatabaseSync['"]\s*\)*\s*\])\s*\)?\s*\{/g)]
          .map((match) => match[1]),
        ...[...javascriptCommentFreeText.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*\(?\s*class(?:\s+[A-Za-z_$][\w$]*)?\s+extends\s+\(?\s*require\(\s*['"](?:node:)?sqlite['"]\s*\)\s*(?:(?:\?\.\s*|\.\s*)DatabaseSync\b|(?:\?\.\s*)?\[\s*\(*\s*['"]DatabaseSync['"]\s*\)*\s*\])\s*\)?\s*\{/g)]
          .map((match) => match[1])
      ]);
      const escapePattern = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      let discoveredSqliteNamespace = true;
      while (discoveredSqliteNamespace) {
        discoveredSqliteNamespace = false;
        for (const namespace of [...sqliteNamespaceBindings]) {
          const escaped = escapePattern(namespace);
          for (const match of javascriptCommentFreeText.matchAll(new RegExp(
            `\\{[^}]*\\.\\.\\.\\s*([A-Za-z_$][\\w$]*)[^}]*\\}\\s*=\\s*${escaped}\\b`,
            'g'
          ))) {
            if (!sqliteNamespaceBindings.includes(match[1])) {
              sqliteNamespaceBindings.push(match[1]);
              discoveredSqliteNamespace = true;
            }
          }
          for (const match of javascriptCommentFreeText.matchAll(new RegExp(
            `(?:^|[=();,{}\\n])\\s*(?:(?:const|let|var)\\s+)?([A-Za-z_$][\\w$]*)\\s*=(?!=)\\s*\\{[^}]*\\.\\.\\.\\s*${escaped}\\b[^}]*\\}`,
            'gm'
          ))) {
            if (!sqliteNamespaceBindings.includes(match[1])) {
              sqliteNamespaceBindings.push(match[1]);
              discoveredSqliteNamespace = true;
            }
          }
        }
      }
      for (const namespace of sqliteNamespaceBindings) {
        const escaped = escapePattern(namespace);
        for (const match of javascriptCommentFreeText.matchAll(new RegExp(
          `(?:^|[();,{}\\n])\\s*(?:(?:const|let|var)\\s+)?([A-Za-z_$][\\w$]*)\\s*(?:=(?!=)|\\|\\|=|&&=|\\?\\?=)\\s*${escaped}\\s*(?:(?:\\?\\.\\s*|\\.\\s*)DatabaseSync\\b|(?:\\?\\.\\s*)?\\[\\s*\\(*\\s*['"]DatabaseSync['"]\\s*\\)*\\s*\\])`,
          'gm'
        ))) sqliteConstructorBindings.add(match[1]);
        for (const match of javascriptCommentFreeText.matchAll(new RegExp(
          `\\bclass\\s+([A-Za-z_$][\\w$]*)\\s+extends\\s+\\(?\\s*${escaped}\\s*(?:(?:\\?\\.\\s*|\\.\\s*)DatabaseSync\\b|(?:\\?\\.\\s*)?\\[\\s*\\(*\\s*['"]DatabaseSync['"]\\s*\\)*\\s*\\])\\s*\\)?\\s*\\{`,
          'g'
        ))) sqliteConstructorBindings.add(match[1]);
      }
      let discoveredAlias = true;
      while (discoveredAlias) {
        discoveredAlias = false;
        for (const constructor of [...sqliteConstructorBindings]) {
          const escaped = escapePattern(constructor);
          for (const match of javascriptCommentFreeText.matchAll(new RegExp(
            `(?:^|[();,{}\\n])\\s*(?:(?:const|let|var)\\s+)?([A-Za-z_$][\\w$]*)\\s*(?:=(?!=)|\\|\\|=|&&=|\\?\\?=)\\s*${escaped}\\b`,
            'gm'
          ))) {
            if (!sqliteConstructorBindings.has(match[1])) {
              sqliteConstructorBindings.add(match[1]);
              discoveredAlias = true;
            }
          }
          for (const match of javascriptCommentFreeText.matchAll(new RegExp(
            `\\bclass\\s+([A-Za-z_$][\\w$]*)\\s+extends\\s+\\(?\\s*${escaped}\\s*\\)?\\s*\\{`,
            'g'
          ))) {
            if (!sqliteConstructorBindings.has(match[1])) {
              sqliteConstructorBindings.add(match[1]);
              discoveredAlias = true;
            }
          }
        }
      }
      const sqliteBindingPattern = (binding, member = '') => {
        const escaped = escapePattern(binding);
        return new RegExp(`\\bnew\\s+\\(?\\s*${escaped}${member}\\s*\\)?\\s*\\(`)
          .test(javascriptCommentFreeText);
      };
      const sqliteAnonymousSubclassPattern = (base) => new RegExp(
        `\\bnew\\s+(?:\\(\\s*)?class(?:\\s+[A-Za-z_$][\\w$]*)?\\s+extends\\s+\\(?\\s*${base}\\s*\\)?\\s*\\{`
      ).test(javascriptCommentFreeText);
      const createsSqliteDatabase =
        /\bnew\s+\(?\s*require\(\s*['"](?:node:)?sqlite['"]\s*\)\s*(?:\?\.\s*|\.\s*)DatabaseSync\s*\)?\s*\(/.test(javascriptCommentFreeText) ||
        /\bnew\s+\(?\s*require\(\s*['"](?:node:)?sqlite['"]\s*\)\s*(?:\?\.\s*)?\[\s*\(*\s*['"]DatabaseSync['"]\s*\)*\s*\]\s*\)?\s*\(/.test(javascriptCommentFreeText) ||
        sqliteNamespaceBindings.some((binding) =>
          sqliteBindingPattern(binding, '\\s*\\.\\s*DatabaseSync')
        ) || sqliteNamespaceBindings.some((binding) =>
          sqliteBindingPattern(binding, '\\s*\\[\\s*\\(*\\s*[\'"]DatabaseSync[\'"]\\s*\\)*\\s*\\]')
        ) || sqliteNamespaceBindings.some((binding) => {
          const escaped = escapePattern(binding);
          return sqliteAnonymousSubclassPattern(
            `${escaped}\\s*(?:\\.\\s*DatabaseSync|\\[\\s*\\(*\\s*['"]DatabaseSync['"]\\s*\\)*\\s*\\])`
          );
        }) || sqliteAnonymousSubclassPattern(
          `require\\(\\s*['"](?:node:)?sqlite['"]\\s*\\)\\s*(?:\\.\\s*DatabaseSync|\\[\\s*\\(*\\s*['"]DatabaseSync['"]\\s*\\)*\\s*\\])`
        ) || [...sqliteConstructorBindings].some((binding) =>
          sqliteBindingPattern(binding) || sqliteAnonymousSubclassPattern(escapePattern(binding))
        );
      const sqliteCapabilityReferenced =
        /\brequire\(\s*['"](?:node:)?sqlite['"]\s*\)\s*(?:(?:\?\.\s*|\.\s*)DatabaseSync\b|(?:\?\.\s*)?\[\s*\(*\s*['"]DatabaseSync['"]\s*\)*\s*\])/.test(javascriptCommentFreeText) ||
        sqliteNamespaceBindings.some((binding) => {
          const escaped = escapePattern(binding);
          return new RegExp(
            `\\b${escaped}\\s*(?:(?:\\?\\.\\s*|\\.\\s*)DatabaseSync\\b|(?:\\?\\.\\s*)?\\[\\s*\\(*\\s*['"]DatabaseSync['"]\\s*\\)*\\s*\\])`
          ).test(javascriptCommentFreeText);
        }) || sqliteConstructorBindings.size > 0;
      if (createsSqliteDatabase || sqliteCapabilityReferenced) {
        operations.add('local-write');
      }
      if (/\bloadExtension\b/.test(javascriptCommentFreeText)) operations.add('connector-write');
    }
    if (!isMarkdown && /\b(?:fetch|WebSocket|XMLHttpRequest|EventSource)\b|\bnavigator\.sendBeacon\b|['"](?:node:)?(?:http|https|http2|net|tls|dgram)['"]/.test(text)) {
      operations.add('connector-write');
    }
    validateChildProcessUsage(text, record.path);
    if (/\bmcp__[A-Za-z0-9_-]+__[A-Za-z0-9_-]*(?:create|update|delete|send|write)[A-Za-z0-9_-]*\b/i.test(text)) {
      operations.add('connector-write');
    }
    if (text.includes('sd0x-operation-evidence:')) {
      const exactPrReview = '<!-- sd0x-operation-evidence:v1 operation=pr-write provider=github action=create-pull-request-review -->';
      const markers = [...text.matchAll(/<!--\s*sd0x-operation-evidence:[^>]*-->/g)]
        .map((match) => match[0]);
      assert(markers.length === 1 && markers[0] === exactPrReview &&
        text.split('sd0x-operation-evidence:').length === 2,
      `${record.path}: candidate contains unsupported operation evidence marker`);
      operations.add('pr-write');
    }
    if (isInstructionText) {
      for (const operation of markdownCommandOperations(shellText, 'git')) operations.add(operation);
      for (const operation of markdownCommandOperations(shellText, 'gh')) operations.add(operation);
    }

    if (!isMarkdown && /--force(?:-with-lease)?/.test(text)) operations.add('history-rewrite');
    const childProcessBindings = [
      ...text.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*require\(\s*['"](?:node:)?child_process['"]\s*\)/g),
      ...text.matchAll(/\bimport\s+\*\s+as\s+([A-Za-z_$][\w$]*)\s+from\s+['"](?:node:)?child_process['"]/g)
    ].map((match) => match[1]);
    for (const binding of childProcessBindings) {
      const escaped = binding.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      assert(!new RegExp(`\\b${escaped}\\s*\\[`).test(text),
        `${record.path}: computed child-process APIs cannot be audited`);
    }
    assert(!/=\s*(?:(?:require\(\s*['"](?:node:)?child_process['"]\s*\)\.|[A-Za-z_$][\w$]*\.)?)(?:exec|execSync|execFile|execFileSync|spawn|spawnSync)\b(?!\s*\()/.test(text) &&
      !/\{[^}\n]*\b(?:exec|execSync|execFile|execFileSync|spawn|spawnSync)\s*(?::|\bas\b)\s*[A-Za-z_$]/.test(text) &&
      !/\bimport\s*\{[^}\n]*\b(?:exec|execSync|execFile|execFileSync|spawn|spawnSync)\s+as\s+/.test(text) &&
      !/\[['"](?:exec|execSync|execFile|execFileSync|spawn|spawnSync)['"]\]/.test(text) &&
      !/\bReflect\.apply\s*\(/.test(text) &&
      !/\b(?:exec|execSync|execFile|execFileSync|spawn|spawnSync)\s*\.(?:call|apply|bind)\s*\(/.test(text),
    `${record.path}: aliased child-process APIs cannot be audited`);
    const subprocessStarts = [...text.matchAll(
      /\b(?:execFile|spawn)(?:Sync)?\s*\(\s*([^,\n]+)/g
    )];
    for (const start of subprocessStarts) {
      const argument = start[1].trim();
      const trustedGit = record.path === 'scripts/probe-spawn.js' &&
        argument === 'TRUSTED_GIT_EXECUTABLE' &&
        text.includes('const TRUSTED_GIT_EXECUTABLE = trustedGitExecutable();');
      assert(trustedGit || /^['"][^'"]+['"]$/.test(argument),
        `${record.path}: dynamic subprocess executable cannot be audited`);
      const executable = trustedGit
        ? 'git'
        : path.posix.basename(argument.slice(1, -1));
      assert(['git', 'gh'].includes(executable),
        `${record.path}: unsupported subprocess executable: ${executable}`);
    }
    const argumentCalls = literalSubprocessArgumentCalls(text);
    const gitCalls = argumentCalls.filter((call) => call.executable === 'git');
    const hasGitSubprocess = subprocessStarts.some((start) => {
      const literal = start[1].trim();
      return literal === 'TRUSTED_GIT_EXECUTABLE' ||
        path.posix.basename(literal.slice(1, -1)) === 'git';
    });
    if (hasGitSubprocess) {
      assert(gitCalls.length > 0,
        `${record.path}: dynamic git subprocess arguments cannot be audited`);
      for (const call of gitCalls) {
        const tokens = auditedGitArgumentTokens(
          call,
          text,
          `${record.path}: dynamic git subprocess`
        );
        assert(tokens.length > 0, `${record.path}: dynamic git subprocess arguments cannot be audited`);
        for (const operation of commandOperation('git', tokens)) operations.add(operation);
      }
    }
    const ghCalls = argumentCalls.filter((call) => call.executable === 'gh');
    const hasGhSubprocess = subprocessStarts.some((start) => {
      const literal = start[1].trim();
      return path.posix.basename(literal.slice(1, -1)) === 'gh';
    });
    if (hasGhSubprocess) {
      assert(ghCalls.length > 0,
        `${record.path}: dynamic gh subprocess arguments cannot be audited`);
    }
    for (const call of ghCalls) {
      const tokens = literalArrayTokens(call.body, `${record.path}: dynamic gh subprocess`);
      for (const operation of commandOperation('gh', tokens)) operations.add(operation);
    }
    const shellCalls = [...text.matchAll(/\bexec(?:Sync)?\s*\(\s*([^,\n)]+)/g)];
    for (const call of shellCalls) {
      const argument = call[1].trim();
      const commandText = literalJavaScriptStringValue(
        argument,
        `${record.path}: dynamic shell subprocess`
      );
      assert(!GIT_ENVIRONMENT_PATTERN.test(commandText),
        `${record.path}: candidate contains unsupported Git environment configuration`);
      assert(!/[\r\n;&|><`$()]/.test(commandText),
        `${record.path}: compound shell subprocess cannot be audited`);
      const tokens = shellTokens(commandText);
      const executable = path.posix.basename(tokens.shift());
      for (const operation of commandOperation(executable, tokens)) operations.add(operation);
    }
  }
  return [...operations].sort(BYTEWISE);
}

function validateCandidateOperationRecords(records, declaredOperations, options = {}) {
  const observed = observedOperations(records, options);
  for (const operation of observed) {
    if (declaredOperations.includes(operation)) continue;
    const sources = records
      .filter((record) => observedOperations([record], options).includes(operation))
      .map((record) => record.path);
    const sourceLines = records.flatMap((record) =>
      (path.posix.extname(record.path) === '.json'
        ? [{ path: record.path, text: record.text, line: 1 }]
        : record.text.split('\n')
          .map((text, index) => ({ path: record.path, text, line: index + 1 })))
      .filter((line) => observedOperations([
        { path: line.path, text: line.text }
      ], options).includes(operation))
      .map((line) => `${line.path}:${line.line}`));
    assert(false,
      `candidate uses undeclared operation: ${operation}; observed=${JSON.stringify(observed)}; sources=${JSON.stringify(sources)}; lines=${JSON.stringify(sourceLines)}`);
  }
  return observed;
}

function auditCandidateStatic(options = {}) {
  const root = path.resolve(options.root || ROOT);
  const relative = normalizeRelative(options.candidate, 'candidate path');
  const target = options.target;
  assert(typeof relative === 'string' && relative.length > 0,
    'candidate operation audit requires candidate path');
  assert(typeof target === 'string' && target.length > 0,
    'candidate operation audit requires target');
  const disposition = readJson(
    root, 'migration/source-disposition.json', 'source disposition'
  ).value;
  const rows = disposition.skills.filter((row) =>
    row.target_skill === target && row.delivery_state === 'candidate');
  assert(rows.length > 0, `${target}: candidate operation audit has no active rows`);
  const tree = candidateTree(root, relative);
  const trustedResources = trustedCoreResourceFiles(root, tree, target);
  const records = tree.files
    .filter((file) => file !== 'migration-contract.json')
    .filter((file) => !trustedResources.has(file))
    .map((file) => {
      const bytes = candidateFileBytes(tree, file);
      if (bytes.includes(0)) return null;
      const text = bytes.toString('utf8');
      if (!Buffer.from(text).equals(bytes)) return null;
      return { path: file, text };
    })
    .filter(Boolean);
  const candidateText = records.map(instructionText).join('\n');
  for (const [label, forbidden] of FORBIDDEN_ASSUMPTIONS) {
    assert(!forbidden.test(candidateText), `candidate contains unsupported ${label}`);
  }
  for (const file of tree.files.filter((name) => name.endsWith('.md'))) {
    validateMarkdownTables(candidateFileBytes(tree, file).toString('utf8'), file);
  }
  validateCandidateResources(tree, trustedResources);
  const declaredOperations = sortedUnique(rows.flatMap((row) => row.operations));
  return {
    ok: true,
    observed_operations: validateCandidateOperationRecords(records, declaredOperations, {
      trustedFiles: trustedResources,
      trustedSkill: target
    })
  };
}

function trustedSkillDigestFromRegistry(registry, unit) {
  const contract = registry[unit];
  assert(contract && typeof contract === 'object' && !Array.isArray(contract),
    `${unit}: trusted semantic contract is missing`);
  assert(/^[0-9a-f]{64}$/.test(contract.skill_sha256),
    `${unit}: trusted SKILL digest is missing`);
  return contract.skill_sha256;
}

function validateSupplementalSubprocesses(code, current, tokens) {
  assert(!/\b(?:exec|execSync|execFile|spawnSync|fork)\b/.test(tokens),
    `${current}: supplemental behavior module contains unsupported subprocess capability`);
  const imports = [...code.matchAll(
    /\bconst\s*\{\s*(execFileSync|spawn)\s*\}\s*=\s*require\(\s*['"](?:node:)?child_process['"]\s*\)\s*;/g
  )].map((match) => ({
    api: match[1],
    start: match.index,
    end: match.index + match[0].length
  }));
  const calls = [];
  for (const match of tokens.matchAll(/\b(execFileSync|spawn)\b/g)) {
    if (imports.some((record) => match.index >= record.start && match.index < record.end)) continue;
    const prior = tokens.charAt(match.index - 1);
    const suffix = tokens.slice(match.index + match[1].length);
    assert(!/[A-Za-z0-9_$.'"\]]/.test(prior) && /^\s*\(/.test(suffix),
      `${current}: supplemental behavior module contains aliased subprocess capability`);
    const open = match.index + match[0].length + suffix.indexOf('(');
    const close = matchingJavaScriptDelimiter(code, open);
    assert(close > open, `${current}: supplemental subprocess call cannot be audited`);
    calls.push({ api: match[1], arguments: splitTopLevelJavaScriptItems(
      code.slice(open + 1, close)
    ) });
  }
  assert(calls.length === 0 || imports.length > 0,
    `${current}: supplemental subprocess provider is missing`);
  const closedEnvironment = "const CLOSED_GIT_ENV = Object.freeze({ GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_NOSYSTEM: '1', GIT_NO_REPLACE_OBJECTS: '1', GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' });";
  assert(calls.length === 0 || code.split(closedEnvironment).length === 2,
    `${current}: supplemental subprocess environment is not exact`);
  for (const call of calls) {
    assert(call.arguments.length >= 3 &&
      /\benv\s*:\s*CLOSED_GIT_ENV\b/.test(call.arguments[2]),
      `${current}: supplemental subprocess arguments cannot be audited`);
    const executableArgument = call.arguments[0].trim();
    if (executableArgument === 'TRUSTED_GIT_EXECUTABLE') {
      assert([
        'scripts/debug-probe/probe-spawn.js'
      ].includes(current) &&
        code.includes('const TRUSTED_GIT_EXECUTABLE = trustedGitExecutable();'),
      `${current}: supplemental trusted Git resolver binding is not exact`);
    } else {
      const executable = literalJavaScriptStringValue(executableArgument,
        `${current}: supplemental subprocess executable`);
      assert(executable === '/usr/bin/git',
        `${current}: supplemental subprocess executable must be exact`);
    }
    const argv = call.arguments[1].trim();
    assert(argv.startsWith('[') && matchingJavaScriptDelimiter(argv, 0) === argv.length - 1,
      `${current}: supplemental subprocess argv must be one closed array`);
    const tokens = literalArrayTokens(argv.slice(1, -1),
      `${current}: supplemental git subprocess`);
    const allowed = [
      [
        '--no-optional-locks', '-c', 'core.hooksPath=/dev/null', '-c',
        'core.fsmonitor=false', '-c', 'submodule.recurse=false', '-c',
        'pager.rev-parse=false', 'rev-parse', '--verify',
        'refs/sd0x-debug-probe/missing'
      ]
    ];
    assert(allowed.some((expected) => JSON.stringify(expected) === JSON.stringify(tokens)),
      `${current}: supplemental git subprocess argv is not trusted`);
  }
}

function validateSupplementalNodeTest(code, current, tokens, required) {
  const imports = [...code.matchAll(
    /\bconst\s+test\s*=\s*require\(\s*(['"])node:test\1\s*\)\s*;/g
  )].map((match) => ({
    start: match.index,
    end: match.index + match[0].length
  }));
  const nodeTestSpecifiers = [...code.matchAll(
    /\b(?:require|import)\s*\(\s*(['"])node:test\1\s*\)|\bfrom\s*(['"])node:test\2/g
  )];
  if (nodeTestSpecifiers.length === 0) {
    assert(!required,
      `${current}: supplemental entrypoint must bind node:test exactly`);
    return;
  }
  assert(required,
    `${current}: supplemental node:test is only permitted in the entrypoint`);
  assert(imports.length === 1 && nodeTestSpecifiers.length === 1,
    `${current}: supplemental node:test binding must be exact`);
  const assertImports = [...code.matchAll(
    /\bconst\s+assert\s*=\s*require\(\s*(['"])node:assert\/strict\1\s*\)\s*;/g
  )].map((match) => ({
    start: match.index,
    end: match.index + match[0].length
  }));
  const assertSpecifiers = [...code.matchAll(
    /\b(?:require|import)\s*\(\s*(['"])node:assert\/strict\1\s*\)|\bfrom\s*(['"])node:assert\/strict\2/g
  )];
  assert(assertImports.length === 1 && assertSpecifiers.length === 1,
    `${current}: supplemental assert binding must be exact`);
  const assertMethods = new Set([
    'deepEqual', 'doesNotMatch', 'equal', 'match', 'notEqual', 'ok', 'throws'
  ]);
  for (const match of tokens.matchAll(/\bassert\b/g)) {
    if (assertImports.some((record) => match.index >= record.start && match.index < record.end)) {
      continue;
    }
    const prior = tokens.charAt(match.index - 1);
    const suffix = tokens.slice(match.index + match[0].length);
    const call = /^\s*\.\s*([A-Za-z_$][\w$]*)\s*\(/.exec(suffix);
    assert(!/[A-Za-z0-9_$.'"\]]/.test(prior) && call && assertMethods.has(call[1]),
      `${current}: supplemental assert use must be a direct strict-assert call`);
  }
  assert(!/\.\s*(?:skip|todo)\s*\(/.test(tokens),
    `${current}: supplemental tests cannot register skipped or todo cases`);
  let registrations = 0;
  for (const match of tokens.matchAll(/\btest\b/g)) {
    if (imports.some((record) => match.index >= record.start && match.index < record.end)) {
      continue;
    }
    const prior = tokens.charAt(match.index - 1);
    if (prior === '.') continue;
    const suffix = tokens.slice(match.index + match[0].length);
    assert(!/[A-Za-z0-9_$'"\]]/.test(prior) && /^\s*\(/.test(suffix),
      `${current}: supplemental node:test use must be a direct test registration`);
    const registration = /^test\s*\(\s*(?:"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*')\s*,\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>\s*\{/.exec(
      code.slice(match.index)
    );
    assert(registration,
      `${current}: supplemental test registration must have an exact title and callback`);
    try {
      execFileSync(process.execPath, ['--check', '--input-type=module', '-'], {
        env: { ...process.env, NODE_OPTIONS: '', NODE_PATH: '' },
        input: `${code.slice(0, match.index)}export {};\n${code.slice(match.index)}`,
        stdio: 'pipe'
      });
    } catch {
      throw new Error(
        `${current}: supplemental test registration must be unconditional and top-level`
      );
    }
    const callbackOffset = match.index + registration[0].length;
    const callbackTail = tokens.slice(callbackOffset);
    const callbackClose = /^\}\);\s*$/m.exec(callbackTail);
    assert(callbackClose,
      `${current}: supplemental test callback must use the closed block form`);
    const callbackTokens = callbackTail.slice(0, callbackClose.index);
    const callbackRaw = code.slice(callbackOffset, callbackOffset + callbackClose.index);
    let reachableAssertion = false;
    for (const assertion of callbackTokens.matchAll(
      /^  assert\s*\.\s*(?:deepEqual|doesNotMatch|equal|match|notEqual|ok|throws)\s*\(/gm
    )) {
      try {
        execFileSync(process.execPath, ['--check', '--input-type=module', '-'], {
          env: { ...process.env, NODE_OPTIONS: '', NODE_PATH: '' },
          input: `${callbackRaw.slice(0, assertion.index)}export {};\n`,
          stdio: 'pipe'
        });
        reachableAssertion = true;
        break;
      } catch {
        continue;
      }
    }
    assert(reachableAssertion,
      `${current}:${code.slice(0, match.index).split('\n').length}: supplemental test callback must contain an unconditional strict assertion`);
    registrations += 1;
  }
  assert(registrations > 0,
    `${current}: supplemental node:test binding must register at least one direct test`);
}

function validateSupplementalProcessUse(current, tokens) {
  for (const match of tokens.matchAll(/\bprocess\b/g)) {
    const prior = tokens.charAt(match.index - 1);
    const suffix = tokens.slice(match.index + match[0].length);
    const allowed = /^\s*\.\s*cwd\s*\(/.test(suffix) ||
      /^\s*\.\s*platform(?=\s*[,)=;?:])/.test(suffix) ||
      /^\s*\.\s*env\s*\.\s*PATH(?=\s*(?:[=;,)?:]|===|!==))/.test(suffix);
    assert(!/[A-Za-z0-9_$.'"\]]/.test(prior) && allowed,
      `${current}: supplemental process use is not permitted`);
  }
}

function collectSupplementalModuleGraph(entryPath, entryBytes, readModule) {
  const queue = [{ path: entryPath, bytes: entryBytes }];
  const visited = new Set();
  const evidence = [];
  const javascriptProbeBudget = { used: 0 };
  while (queue.length > 0) {
    const current = queue.shift();
    if (visited.has(current.path)) continue;
    visited.add(current.path);
    const code = current.bytes.toString('utf8');
    const pinnedDigest = PINNED_SUPPLEMENTAL_MODULES.get(current.path);
    assert(!pinnedDigest || sha256(current.bytes) === pinnedDigest,
      `${current.path}: supplemental trusted module differs from its pinned implementation`);
    assert(!code.includes('`'),
      `${current.path}: supplemental template-literal code cannot be audited`);
    try {
      execFileSync(process.execPath, [
        '--check', `--input-type=${current.path.endsWith('.mjs') ? 'module' : 'commonjs'}`, '-'
      ], {
        env: { ...process.env, NODE_OPTIONS: '', NODE_PATH: '' },
        input: code,
        stdio: 'pipe'
      });
    } catch (error) {
      const detail = String(error.stderr || error.message || '').trim().split('\n')[0];
      throw new Error(`${current.path}: supplemental JavaScript syntax check failed${detail ? `: ${detail}` : ''}`);
    }
    const lexical = code;
    const requireTokens = maskJavaScriptStringsPreservingComments(code);
    assert(!/\\(?:x[0-9a-fA-F]{2}|u(?:\{[0-9a-fA-F]+\}|[0-9a-fA-F]{4}))/.test(requireTokens),
      `${current.path}: supplemental behavior module contains escaped loader tokens`);
    assert(!/\b(?:require|import|from)\s*\/[*\/]/.test(requireTokens),
      `${current.path}: supplemental behavior module contains commented code loading`);
    assert(!/\b(?:eval|Function|AsyncFunction|GeneratorFunction|compileFunction|createRequire|getBuiltinModule)\b|['"](?:node:)?(?:vm|module)['"]|\bmodule\s*(?:\.|\[)\s*(?:_load|require)\b/.test(lexical),
      `${current.path}: supplemental behavior module contains dynamic code loading`);
    assert(!/\b(?:arguments|globalThis|global|constructor|Reflect|Proxy|getPrototypeOf|getOwnPropertyDescriptor|__proto__|callee|caller|mainModule|_compile|binding)\b/.test(requireTokens),
      `${current.path}: supplemental behavior module contains reflective code loading`);
    assert(!hasDynamicMemberAccess(code, current.path.endsWith('.mjs'), javascriptProbeBudget),
      `${current.path}: supplemental behavior module contains dynamic member access`);
    validateSupplementalSubprocesses(code, current.path, requireTokens);
    validateSupplementalProcessUse(current.path, requireTokens);
    validateSupplementalNodeTest(
      code, current.path, requireTokens, current.path === entryPath
    );
    assert(!/\[\s*(?:['"]require['"]|['"]import['"])\s*\]|\brequire\s*(?:\.|\[)/.test(lexical),
      `${current.path}: supplemental behavior module contains aliased code loading`);
    for (const match of requireTokens.matchAll(/\bmodule\b/g)) {
      const prior = requireTokens.charAt(match.index - 1);
      const suffix = requireTokens.slice(match.index + 'module'.length);
      assert(!/[A-Za-z0-9_$.'"\]]/.test(prior) && /^\s*\.\s*exports\b/.test(suffix),
        `${current.path}: supplemental behavior module contains aliased code loading`);
    }
    for (const match of requireTokens.matchAll(/\brequire\b/g)) {
      const prior = requireTokens.charAt(match.index - 1);
      const suffix = requireTokens.slice(match.index + 'require'.length);
      assert(!/[A-Za-z0-9_$.'"\]]/.test(prior) && /^\s*\(/.test(suffix),
        `${current.path}: supplemental behavior module contains aliased code loading`);
    }
    const specifiers = [];
    for (const match of lexical.matchAll(/\b(?:require|import)\s*\(\s*([^)]*)\)/g)) {
      const argument = match[1].trim();
      const literal = /^(?:"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*')$/.exec(argument);
      assert(literal,
        `${current.path}: supplemental behavior module contains computed code loading`);
      specifiers.push(literalJavaScriptStringValue(argument,
        `${current.path}: supplemental behavior import`));
    }
    for (const match of lexical.matchAll(/\b(?:import|export)\s+(?:[^'"]*?\s+from\s+)?(['"][^'"\r\n]+['"])/g)) {
      specifiers.push(literalJavaScriptStringValue(match[1],
        `${current.path}: supplemental behavior import`));
    }
    let usesFilesystem = false;
    for (const specifier of specifiers) {
      if (!specifier.startsWith('.')) {
        assert(SUPPLEMENTAL_BUILTINS.has(specifier),
          `${current.path}: supplemental behavior module has an unsupported built-in or external dependency: ${specifier}`);
        if (specifier === 'node:fs') usesFilesystem = true;
        continue;
      }
      const normalized = path.posix.normalize(path.posix.join(
        path.posix.dirname(current.path), specifier
      ));
      assert(normalized !== '..' && !normalized.startsWith('../') &&
        !/^migration\/(?:candidates|packs)(?:\/|$)/.test(normalized),
      `${current.path}: supplemental behavior test cannot load candidate or pack code`);
      const candidates = path.posix.extname(normalized)
        ? [normalized]
        : [`${normalized}.js`, `${normalized}.cjs`, `${normalized}.mjs`];
      let resolved = null;
      let bytes = null;
      for (const relative of candidates) {
        const selected = readModule(relative);
        if (!selected) continue;
        resolved = relative;
        bytes = selected;
        break;
      }
      assert(resolved && /\.(?:js|cjs|mjs)$/.test(resolved),
        `${current.path}: supplemental behavior local module is missing or unsupported: ${specifier}`);
      evidence.push({ path: resolved, sha256: sha256(bytes) });
      queue.push({ path: resolved, bytes });
    }
    assert(!usesFilesystem || pinnedDigest,
      `${current.path}: supplemental node:fs requires a pinned supplemental module`);
  }
  return [...new Map(evidence
    .filter((record) => record.path !== entryPath)
    .map((record) => [record.path, record])).values()]
    .sort((left, right) => BYTEWISE(left.path, right.path));
}

function validateSupplementalModuleGraph(root, entryPath, entryBytes, options = {}) {
  return collectSupplementalModuleGraph(entryPath, entryBytes, (relative) => {
    const absolute = path.join(root, ...relative.split('/'));
    if (!fs.existsSync(absolute)) return null;
    const bytes = captureContainedRegularFile(root, relative,
      'supplemental behavior local module').bytes;
    const prior = options.trustBytes?.get(relative);
    assert(!prior || prior.equals(bytes),
      `${relative}: supplemental behavior local module differs from its source snapshot`);
    if (options.trustBytes instanceof Map) options.trustBytes.set(relative, bytes);
    return bytes;
  });
}

function validateRootTestCommand(root, packageJson, options = {}) {
  const command = (packageJson.scripts?.check || '').split('&&').at(-1).trim();
  if (command === 'node --test test/*.test.js') return null;
  assert(command === 'node scripts/run-tests.js',
    'repository check must execute root candidate behavior tests');
  const relative = 'scripts/run-tests.js';
  const bytes = captureContainedRegularFile(root, relative, 'repository test dispatcher').bytes;
  const trusted = fs.readFileSync(path.join(__dirname, 'run-tests.js'));
  assert(bytes.equals(trusted), 'repository test dispatcher differs from the trusted all-suite runner');
  const prior = options.trustBytes?.get(relative);
  assert(!prior || prior.equals(bytes), 'repository test dispatcher changed after capture');
  if (options.trustBytes instanceof Map) options.trustBytes.set(relative, bytes);
  // Enumerate with the auditor's trusted implementation, never execute a
  // candidate-controlled runner merely to ask which files it would include.
  return new Set(require('./run-tests').discoverTests(root, 'all'));
}

function validateBehaviorTests(root, target, targetPackageName, units, skillText, options = {}) {
  const packageBytes = options.trustBytes?.get('package.json') ||
    captureContainedRegularFile(root, 'package.json', 'repository package').bytes;
  let packageJson;
  try {
    packageJson = JSON.parse(packageBytes.toString('utf8'));
  } catch (error) {
    throw new Error(`repository package is not valid JSON: ${error.message}`);
  }
  const dispatchedTests = validateRootTestCommand(root, packageJson, options);
  containedPath(root, 'scripts/skill-routing-test.js', {
    label: 'routing test harness',
    type: 'file'
  });
  const testOwners = new Map();
  const evidence = [];
  let supplementalRegistry = null;
  if (units.some((unit) => unit.supplemental_behavior_tests)) {
    const registryBytes = options.trustBytes?.get(SUPPLEMENTAL_BEHAVIOR_REGISTRY_PATH) ||
      captureContainedRegularFile(root, SUPPLEMENTAL_BEHAVIOR_REGISTRY_PATH,
        'supplemental behavior registry').bytes;
    if (options.trustBytes instanceof Map) {
      options.trustBytes.set(SUPPLEMENTAL_BEHAVIOR_REGISTRY_PATH, registryBytes);
    }
    try {
      supplementalRegistry = JSON.parse(registryBytes.toString('utf8'));
    } catch (error) {
      throw new Error(`supplemental behavior registry is not valid JSON: ${error.message}`);
    }
    assertExactKeys(supplementalRegistry, ['schema_version', 'units'],
      'supplemental behavior registry');
    assert(supplementalRegistry.schema_version === 1 &&
      supplementalRegistry.units && typeof supplementalRegistry.units === 'object' &&
      !Array.isArray(supplementalRegistry.units),
    'supplemental behavior registry schema is invalid');
    assertSortedUnique(Object.keys(supplementalRegistry.units),
      'supplemental behavior registry units');
  }
  const trustedValidator = TRUSTED_VALIDATORS[target];
  if (trustedValidator) {
    const payloadValidator = PAYLOAD_VALIDATORS[target];
    const candidateScript = `scripts/${payloadValidator}`;
    const trustedScript = `scripts/research-validators/${trustedValidator}`;
    const selectedBytes = candidateFileBytes(options.candidateTree, candidateScript);
    const trustedBytes = options.trustBytes?.get(trustedScript) ||
      captureContainedRegularFile(root, trustedScript,
        'trusted semantic validator').bytes;
    assert(selectedBytes.equals(trustedBytes),
      `${target}: payload validator must equal the trusted repository validator`);
  }
  const registry = units.map((unit) => ({
    unit: unit.promotion_unit_id,
    routing: unit.routing
  }));
  for (const unit of units) {
    const routingPath = `test/${target}-${unit.target_mode || 'default'}-routing.test.js`;
    const semanticPath = `test/${target}-${unit.target_mode || 'default'}-semantics.test.js`;
    const runtimePath = `test/${target}-${unit.target_mode || 'default'}-behavior.test.js`;
    const expectedPaths = options.semanticContract
      ? [routingPath, semanticPath].sort(BYTEWISE)
      : options.runtimeBehavior ? [routingPath, runtimePath].sort(BYTEWISE) : [routingPath];
    assert(JSON.stringify(unit.behavior_tests) === JSON.stringify(expectedPaths),
      `${unit.promotion_unit_id}: behavior tests must include the exact generated contract set`);
    validateRoutingContract(skillText, {
      target,
      unit: unit.promotion_unit_id,
      registry,
      routing: unit.routing
    });
    if (options.semanticContract) {
      validateSemanticContract(skillText, {
        unit: unit.promotion_unit_id,
        required: unit.semantic_requirements.required,
        forbidden: unit.semantic_requirements.forbidden
      }, {
        trustedSkillSha256: trustedSkillDigestFromRegistry(
          options.trustedSemanticRegistry, unit.promotion_unit_id
        )
      });
    }
    for (const testPath of unit.behavior_tests) {
      assert(!dispatchedTests || dispatchedTests.has(testPath),
        `${testPath}: repository check does not discover this candidate behavior test`);
      assert(!testOwners.has(testPath),
        `candidate behavior test cannot own multiple units: ${testPath}`);
      testOwners.set(testPath, unit.promotion_unit_id);
      assert(/^test\/[A-Za-z0-9._-]+\.test\.js$/.test(testPath),
        `candidate behavior test must be a root test/*.test.js file: ${testPath}`);
      const bytes = captureContainedRegularFile(root, testPath,
        'candidate behavior test').bytes;
      const priorCapture = options.capturedBehaviorTests?.get(testPath);
      assert(!priorCapture || priorCapture.equals(bytes),
        `${testPath}: candidate behavior test changed between unit captures`);
      if (options.capturedBehaviorTests instanceof Map) {
        options.capturedBehaviorTests.set(testPath, bytes);
      }
      const priorSnapshot = options.trustBytes?.get(testPath);
      assert(!priorSnapshot || priorSnapshot.equals(bytes),
        `${testPath}: candidate behavior test differs from its source snapshot`);
      if (options.trustBytes instanceof Map) options.trustBytes.set(testPath, bytes);
      const code = bytes.toString('utf8');
      const isRouting = testPath === routingPath;
      const expected = isRouting
        ? routingTestSource({
            target,
            targetPackage: targetPackageName,
            unit: unit.promotion_unit_id,
            registry,
            routing: unit.routing
          })
        : options.runtimeBehavior ? researchBehaviorTestSource({ target, unit: unit.promotion_unit_id })
        : semanticTestSource({
            target,
            targetPackage: targetPackageName,
            unit: unit.promotion_unit_id,
            required: unit.semantic_requirements.required,
            forbidden: unit.semantic_requirements.forbidden
          });
      assert(code === expected,
        `${testPath}: behavior test must equal the exact generated contract`);
      const record = {
        path: testPath,
        promotion_unit_id: unit.promotion_unit_id,
        sha256: sha256(bytes)
      };
      if (isRouting) {
        record.positive_routing_sha256 = sha256(Buffer.from(
          JSON.stringify(unit.routing.positive_triggers)
        ));
        record.negative_routing_sha256 = sha256(Buffer.from(
          JSON.stringify(unit.routing.negative_boundaries)
        ));
      } else if (options.runtimeBehavior) {
        record.runtime_behavior = true;
      } else {
        record.semantic_contract_sha256 = sha256(Buffer.from(JSON.stringify(
          unit.semantic_requirements
        )));
      }
      evidence.push(record);
    }
    for (const testPath of unit.supplemental_behavior_tests || []) {
      assert(!testOwners.has(testPath),
        `candidate behavior test cannot own multiple units: ${testPath}`);
      testOwners.set(testPath, unit.promotion_unit_id);
      assert(/^test\/[A-Za-z0-9._-]+\.test\.js$/.test(testPath),
        `candidate supplemental behavior test must be a root test/*.test.js file: ${testPath}`);
      const bytes = captureContainedRegularFile(root, testPath,
        'candidate supplemental behavior test').bytes;
      const priorCapture = options.capturedBehaviorTests?.get(testPath);
      assert(!priorCapture || priorCapture.equals(bytes),
        `${testPath}: candidate supplemental behavior test changed between unit captures`);
      if (options.capturedBehaviorTests instanceof Map) {
        options.capturedBehaviorTests.set(testPath, bytes);
      }
      const priorSnapshot = options.trustBytes?.get(testPath);
      assert(!priorSnapshot || priorSnapshot.equals(bytes),
        `${testPath}: candidate supplemental behavior test differs from its source snapshot`);
      if (options.trustBytes instanceof Map) options.trustBytes.set(testPath, bytes);
      const marker = `'use strict';\n// sd0x-migration-supplemental-test target=${target} unit=${unit.promotion_unit_id}\n`;
      const code = bytes.toString('utf8');
      assert(code.startsWith(marker),
        `${testPath}: supplemental behavior test must declare its exact target and unit`);
      const trusted = supplementalRegistry?.units?.[unit.promotion_unit_id];
      assert(trusted && typeof trusted === 'object' && !Array.isArray(trusted),
        `${unit.promotion_unit_id}: supplemental behavior test is absent from the trusted registry`);
      assertExactKeys(trusted, ['path', 'sha256'],
        `${unit.promotion_unit_id} supplemental behavior registry entry`);
      assert(trusted.path === testPath && trusted.sha256 === sha256(bytes),
        `${testPath}: supplemental behavior test differs from the trusted registry`);
      const supplementalModules = validateSupplementalModuleGraph(root, testPath, bytes, {
        trustBytes: options.trustBytes
      });
      evidence.push({
        path: testPath,
        promotion_unit_id: unit.promotion_unit_id,
        sha256: sha256(bytes),
        supplemental: true,
        supplemental_modules: supplementalModules
      });
    }
  }
  assert(evidence.length > 0, 'candidate behavior_tests are required');
  evidence.sort((left, right) => BYTEWISE(left.path, right.path));
  return evidence;
}

function validateCandidateCompletePackEvidence(root, disposition, options = {}) {
  const trustBytes = options.sourceSnapshots || new Map();
  if (!trustBytes.has('scripts/research-semantic-contracts.json')) {
    trustBytes.set('scripts/research-semantic-contracts.json',
      captureContainedRegularFile(root, 'scripts/research-semantic-contracts.json',
        'trusted semantic registry').bytes);
  }
  for (const relative of [
    'package.json',
    ...sortedUnique(Object.values(TRUSTED_VALIDATORS))
      .map((file) => `scripts/research-validators/${file}`)
  ]) {
    if (!trustBytes.has(relative)) {
      trustBytes.set(relative, captureContainedRegularFile(root, relative,
        'candidate audit trust input').bytes);
    }
  }
  const targets = sortedUnique(disposition.skills
    .filter((row) => row.target_package === 'research-pack' &&
      row.delivery_state === 'candidate')
    .map((row) => row.target_skill));
  for (const target of targets) {
    const targetRows = disposition.skills.filter((row) =>
      row.target_skill === target &&
      ['candidate', 'pack-ready', 'promoted'].includes(row.delivery_state)
    );
    const requestPaths = sortedUnique(targetRows.map((row) => row.promotion_request));
    assert(requestPaths.length === 1,
      `${target}: Candidate Complete rows must share one request`);
    const requestPath = requestPaths[0];
    const requestBytes = trustBytes.get(requestPath) ||
      captureContainedRegularFile(root, requestPath,
        'Candidate Complete request').bytes;
    const request = requestBytes.toString('utf8');
    const requestStatus = canonicalRequestStatus(request)?.toLowerCase() || null;
    const candidateComplete = requestStatus === 'candidate complete';
    const completed = requestStatus === 'completed';
    assert(candidateComplete || completed,
      `${requestPath}: research-pack candidate request must have exactly one canonical Candidate Complete or Completed status`);
    if (completed) {
      for (const promotionUnitId of sortedUnique(targetRows.map((row) =>
        row.promotion_unit_id
      ))) {
        auditEvidenceLedger(root, {
          promotion_unit_id: promotionUnitId,
          kind: 'request-closure',
          request_path: requestPath
        });
      }
    }
    assert(!/\$\{(?:payload|audit)\}/.test(request),
      `${requestPath}: unresolved candidate evidence placeholder`);
    const evidencePattern = candidateComplete
      ? /^\| Testing \| Complete \| .* Payload `([0-9a-f]{64})`; preflight `([0-9a-f]{64})`\. \|$/m
      : /^\| Testing \| Complete \| .* Payload `([0-9a-f]{64})`; preflight `([0-9a-f]{64})`\. Final pack audit `([0-9a-f]{64})` passed\. \|$/m;
    const evidence = evidencePattern.exec(request);
    assert(evidence,
      `${requestPath}: research-pack candidate request must record exact phase evidence`);
    const relative = `migration/packs/research-pack/${target}`;
    const validated = auditCandidate({
      root,
      candidate: relative,
      target,
      afterCandidateTreeRead: options.afterCandidateTreeRead,
      afterStaticValidation: options.afterStaticValidation,
      internalEvidenceToken: CANDIDATE_COMPLETE_EVIDENCE,
      internalTrustBytes: trustBytes
    });
    assert(evidence[1] === validated.payload_tree_sha256,
      `${requestPath}: Candidate Complete payload evidence is stale or cross-unit`);
    assert(evidence[2] === validated.preflight_audit_fingerprint,
      `${requestPath}: Candidate Complete preflight evidence is stale or cross-unit`);
    if (completed) {
      assert(evidence[3] === validated.audit_fingerprint,
        `${requestPath}: Completed final audit evidence is stale or cross-unit`);
    }
  }
  return targets.length;
}

function candidateAuditIdentity(details) {
  return sha256(Buffer.from(JSON.stringify({
    phase: details.phase,
    path: details.relative,
    target: details.target,
    mode: details.mode,
    promotion_unit_id: details.promotionUnitId,
    payload_tree_sha256: details.treeHash,
    behavior_tests: details.testEvidence,
    disposition_rows: details.rows.map((row) => {
      const normalized = ['pack-ready', 'promoted'].includes(row.delivery_state)
        ? { ...row, delivery_state: 'candidate' }
        : row;
      return sha256(Buffer.from(JSON.stringify(normalized)));
    })
  })));
}

function assertExistingLiveTargetUnmodified(root, target, tree, trustedResources) {
  const relative = `plugin/sd0x-dev-flow-codex/skills/${target}`;
  if (!fs.existsSync(path.join(root, ...relative.split('/')))) return new Map();
  const changed = runGit(root, ['diff', '--name-only', 'HEAD', '--', relative])
    .trim()
    .split('\n')
    .filter(Boolean);
  const untracked = runGit(root, [
    'ls-files', '--others', '--exclude-standard', '--', relative
  ]).trim().split('\n').filter(Boolean);
  const changedPaths = sortedUnique([...changed, ...untracked]);
  const captured = new Map();
  for (const livePath of changedPaths) {
    const prefix = `${relative}/`;
    assert(livePath.startsWith(prefix),
      'candidate preflight live target change escaped its target');
    const resource = livePath.slice(prefix.length);
    assert(resource !== 'SKILL.md' && resource !== 'migration-contract.json' &&
      trustedResources instanceof Set && trustedResources.has(resource),
    'candidate preflight requires the existing live target to remain unchanged until its matching preflight identity is accepted');
    const bytes = captureContainedRegularFile(
      root, livePath, 'candidate preflight live resource'
    ).bytes;
    assert(bytes.equals(candidateFileBytes(tree, resource)),
      'candidate preflight live resource must exactly match candidate bytes');
    captured.set(livePath, Buffer.from(bytes));
  }
  return captured;
}

function auditCandidate(options = {}) {
  const root = path.resolve(options.root || ROOT);
  const candidateCompleteEvidence =
    options.internalEvidenceToken === CANDIDATE_COMPLETE_EVIDENCE;
  const activeCandidateMoveWindow =
    options.internalMoveWindowToken === ACTIVE_CANDIDATE_MOVE_WINDOW;
  const candidateIdentity = repositoryIdentity(root);
  const relative = normalizeRelative(options.candidate, 'candidate path');
  assert(!relative.startsWith('migration/staging/'),
    'migration/staging is source evidence and cannot be audited as a candidate');
  const candidateMatch = /^migration\/candidates\/([a-z0-9][a-z0-9-]*)$/.exec(relative);
  const liveMatch = /^plugin\/sd0x-dev-flow-codex\/skills\/([a-z0-9][a-z0-9-]*)$/.exec(relative);
  const packMatch = /^migration\/packs\/([a-z0-9][a-z0-9-]*-pack)\/([a-z0-9][a-z0-9-]*)$/.exec(relative);
  assert(candidateMatch || liveMatch || packMatch,
    'candidate path must be one exact candidate, core-live, or pack-final skill directory');
  const phase = liveMatch ? 'final' : packMatch ? 'pack-final' : 'preflight';
  assert(!activeCandidateMoveWindow || phase !== 'preflight',
    'active candidate move-window audit requires a moved payload');
  const target = options.target;
  assert(/^[a-z0-9][a-z0-9-]*$/.test(target || ''), '--target canonical skill is required');
  const pathTarget = packMatch ? packMatch[2] : (candidateMatch || liveMatch)[1];
  assert(pathTarget === target,
    'candidate directory name must equal --target');
  if (phase !== 'preflight') {
    assert(!physicalDirectoryState(
      root,
      `migration/candidates/${target}`,
      'moved candidate residue'
    ).populated, 'moved payload cannot retain a populated candidate directory');
  }

  const source = candidateCompleteEvidence ? null : auditSourceTransaction({
      root,
      skipDeliveredEvidence: true,
      aliasCapability: options.aliasCapability,
      requestDag: options.requestDag,
      beforeSourceSnapshotRevalidation: options.beforeSourceSnapshotRevalidation
    }, candidateIdentity, { candidateSandbox: true });
  assert(!source || source.ok, 'source audit must pass before candidate audit');
  if (source && typeof options.afterSourceAudit === 'function') options.afterSourceAudit();
  const trustBytes = candidateCompleteEvidence
    ? options.internalTrustBytes
    : source?._transaction?.snapshots;
  assert(trustBytes instanceof Map,
    'candidate audit immutable trust snapshot is missing');
  let trustedSemanticRegistry;
  try {
    trustedSemanticRegistry = JSON.parse(
      trustBytes.get('scripts/research-semantic-contracts.json').toString('utf8')
    );
  } catch (error) {
    throw new Error(`trusted semantic registry is not valid JSON: ${error.message}`);
  }
  let finalGates = null;
  if (phase !== 'preflight' && !candidateCompleteEvidence && !activeCandidateMoveWindow) {
    const state = require('../plugin/sd0x-dev-flow-codex/scripts/runtime/state');
    const current = state.refreshState(root);
    finalGates = {
      state,
      fingerprint: current.worktree.fingerprint,
      review: state.isCurrentPass(current, 'review'),
      verify: !current.worktree.requires_verify || state.isCurrentPass(current, 'verify')
    };
  }
  const disposition = readJson(root, 'migration/source-disposition.json', 'source disposition').value;
  const requestedMode = !options.mode || options.mode === 'default' ? null : options.mode;
  const targetRows = disposition.skills.filter((row) => row.target_skill === target);
  assert(targetRows.length > 0, `target is absent from disposition: ${target}`);
  if (!options.mode) {
    const allUnits = sortedUnique(targetRows.map((row) => row.promotion_unit_id));
    assert(allUnits.length === 1,
      `--target is ambiguous across modes; pass --mode: ${allUnits.join(', ')}`);
  }
  const rows = targetRows.filter((row) => row.target_mode === requestedMode);
  assert(rows.length > 0, `target mode is absent from disposition: ${target}:${requestedMode}`);
  const units = sortedUnique(rows.map((row) => row.promotion_unit_id));
  assert(units.length === 1, `target/mode maps to multiple promotion units: ${target}`);
  const packages = sortedUnique(rows.map((row) => row.target_package));
  assert(packages.length === 1, `target rows disagree on target_package: ${target}`);
  if (liveMatch) assert(packages[0] === 'core', 'core-live audit requires core target_package');
  if (packMatch) assert(packMatch[1] === packages[0], 'pack-final path must equal target_package');
  for (const row of rows) {
    assert(
      phase === 'preflight'
        ? row.delivery_state === 'candidate'
        : phase === 'final'
          ? ['candidate', 'promoted'].includes(row.delivery_state)
          : ['candidate', 'pack-ready'].includes(row.delivery_state),
      `${row.source_name}: candidate audit requires candidate delivery state`
    );
    assert(row.license_status === 'approved',
      `${row.source_name}: candidate audit requires approved license`);
    assert(row.capabilities.length > 0 && row.operations.includes('read'),
      `${row.source_name}: candidate requires closed capabilities/operations`);
    assert(typeof row.promotion_request === 'string' && row.promotion_request.length > 0,
      `${row.source_name}: candidate requires promotion_request`);
  }

  const tree = candidateTree(root, relative);
  const trustedResources = trustedCoreResourceFiles(root, tree, target, {
    allowMoveWindowRuntime: activeCandidateMoveWindow
  });
  const liveResourceSnapshot = phase === 'preflight' && packages[0] === 'core'
    ? assertExistingLiveTargetUnmodified(root, target, tree, trustedResources)
    : new Map();
  if (typeof options.afterCandidateTreeRead === 'function') {
    options.afterCandidateTreeRead({ directory: tree.directory, files: [...tree.files] });
  }
  assert(tree.files.includes('SKILL.md'), 'candidate is missing SKILL.md');
  assert(tree.files.includes('migration-contract.json'),
    'candidate is missing migration-contract.json');
  const skillBytes = candidateFileBytes(tree, 'SKILL.md');
  const skillText = skillBytes.toString('utf8');
  const frontmatter = parseFrontmatter(skillText);
  assert(frontmatter.name === target, 'frontmatter name must equal canonical target');
  let contract;
  try {
    contract = JSON.parse(candidateFileBytes(
      tree, 'migration-contract.json'
    ).toString('utf8'));
  } catch (error) {
    throw new Error(`candidate migration-contract.json is invalid: ${error.message}`);
  }
  assertExactKeys(contract,
    ['schema_version', 'target_skill', 'target_package', 'authorization', 'units'],
    'candidate contract');
  if (packages[0] === 'research-pack') {
    assert(contract.schema_version === 2,
      `candidate contract schema_version must be 2 for ${packages[0]}`);
  } else if (packages[0] === 'core') {
    assert([1, 2, 3].includes(contract.schema_version),
      'candidate contract schema_version must be 1, 2, or 3 for core');
  } else {
    assert([1, 3].includes(contract.schema_version),
      `candidate contract schema_version must be 1 or 3 for ${packages[0]}`);
  }
  assert(contract.target_skill === target, 'candidate contract target_skill mismatch');
  assert(contract.target_package === packages[0], 'candidate contract target_package mismatch');
  assertExactKeys(contract.authorization, ['policy', 'sensitive_operations'],
    'candidate contract authorization');
  assert(Object.hasOwn(POLICIES, contract.authorization?.policy),
    'candidate contract authorization.policy must be a supported version');
  assertSortedUnique(contract.authorization?.sensitive_operations,
    'candidate contract authorization.sensitive_operations');
  assert(contract.authorization.sensitive_operations.every((operation) =>
    SENSITIVE_OPERATIONS.has(operation)),
  'candidate contract authorization contains unsupported sensitive operation');
  assert(Array.isArray(contract.units) && contract.units.length > 0,
    'candidate contract units are required');
  const contractUnitIds = contract.units.map((unit) => unit.promotion_unit_id);
  assertSortedUnique(contractUnitIds, 'candidate contract unit ids');
  const activeRows = targetRows.filter((row) =>
    ['candidate', 'pack-ready', 'promoted'].includes(row.delivery_state));
  for (const row of activeRows) {
    assert(row.license_status === 'approved' &&
      row.capabilities.length > 0 && row.operations.includes('read') &&
      typeof row.promotion_request === 'string' && row.promotion_request.length > 0,
    `${row.source_name}: active contract row lacks license/capability/operation/owner closure`);
  }
  const activeUnitIds = sortedUnique(activeRows.map((row) => row.promotion_unit_id));
  assert(JSON.stringify(contractUnitIds) === JSON.stringify(activeUnitIds),
    'candidate contract units must exactly cover candidate/promoted target modes');
  let selectedContractUnit = null;
  for (const unit of contract.units) {
    const expectedUnitKeys = [
      'promotion_unit_id', 'target_mode', 'source_names', 'routing', 'behavior_tests'
    ];
    if (contract.schema_version === 3) {
      expectedUnitKeys.push('supplemental_behavior_tests');
    }
    if (contract.schema_version === 2) {
      expectedUnitKeys.push('semantic_requirements');
    }
    assertExactKeys(unit, expectedUnitKeys,
      `${unit.promotion_unit_id || 'unknown unit'} contract`);
    assertExactKeys(unit.routing, ['positive_triggers', 'negative_boundaries'],
      `${unit.promotion_unit_id || 'unknown unit'}.routing`);
    const unitRows = targetRows.filter((row) => row.promotion_unit_id === unit.promotion_unit_id);
    assert(unitRows.length > 0, `candidate contract has unknown unit: ${unit.promotion_unit_id}`);
    const unitMode = unitRows[0].target_mode;
    assert(unitRows.every((row) => row.target_mode === unitMode),
      `${unit.promotion_unit_id}: disposition modes disagree`);
    assert((unit.target_mode || null) === unitMode,
      `${unit.promotion_unit_id}: contract target_mode mismatch`);
    assertSortedUnique(unit.source_names, `${unit.promotion_unit_id}.source_names`);
    assert(JSON.stringify(unit.source_names) === JSON.stringify(
      unitRows.map((row) => row.source_name).sort(BYTEWISE)
    ), `${unit.promotion_unit_id}: contract source_names mismatch`);
    assertSortedUnique(unit.routing?.positive_triggers,
      `${unit.promotion_unit_id}.routing.positive_triggers`);
    assertSortedUnique(unit.routing?.negative_boundaries,
      `${unit.promotion_unit_id}.routing.negative_boundaries`);
    assert(unit.routing.positive_triggers.length > 0 &&
      unit.routing.negative_boundaries.length > 0,
    `${unit.promotion_unit_id}: routing requires positive and negative cases`);
    assert(unit.routing.positive_triggers.every((value) =>
      typeof value === 'string' && value.trim() && value.length <= 256 && !/[\r\n\0]/.test(value)) &&
      unit.routing.negative_boundaries.every((value) =>
        typeof value === 'string' && value.trim() && value.length <= 256 && !/[\r\n\0]/.test(value)),
    `${unit.promotion_unit_id}: routing cases must be bounded single-line strings`);
    assertSortedUnique(unit.behavior_tests, `${unit.promotion_unit_id}.behavior_tests`);
    if (contract.schema_version === 3) {
      assertSortedUnique(unit.supplemental_behavior_tests,
        `${unit.promotion_unit_id}.supplemental_behavior_tests`);
      assert(unit.supplemental_behavior_tests.length > 0,
        `${unit.promotion_unit_id}.supplemental_behavior_tests cannot be empty`);
    }
    if (contract.schema_version === 2) {
      assert(unit.semantic_requirements && typeof unit.semantic_requirements === 'object' &&
        !Array.isArray(unit.semantic_requirements),
      `${unit.promotion_unit_id}.semantic_requirements must be an object`);
      assertExactKeys(unit.semantic_requirements, ['required', 'forbidden'],
        `${unit.promotion_unit_id}.semantic_requirements`);
      assertSortedUnique(unit.semantic_requirements.required,
        `${unit.promotion_unit_id}.semantic_requirements.required`);
      assertSortedUnique(unit.semantic_requirements.forbidden,
        `${unit.promotion_unit_id}.semantic_requirements.forbidden`);
      assert(unit.semantic_requirements.required.length > 0 &&
        unit.semantic_requirements.required.every((value) =>
          typeof value === 'string' && value.length > 0 && !/[\r\n\0]/.test(value)) &&
        unit.semantic_requirements.forbidden.every((value) =>
          typeof value === 'string' && value.length > 0 && !/[\r\n\0]/.test(value)),
      `${unit.promotion_unit_id}: semantic requirements must be bounded strings`);
      assert(canonicalJson(unit.semantic_requirements) ===
        canonicalJson(trustedSemanticContract(unit.promotion_unit_id)),
      `${unit.promotion_unit_id}: semantic requirements differ from the trusted registry`);
    }
    if (unit.promotion_unit_id === units[0]) selectedContractUnit = unit;
  }
  assert(selectedContractUnit, `candidate contract is missing selected unit: ${units[0]}`);
  const capturedBehaviorTests = new Map();
  const testEvidence = validateBehaviorTests(
    root,
    target,
    packages[0],
    contract.units,
    skillText,
    {
      candidateTree: tree,
      capturedBehaviorTests,
      semanticContract: contract.schema_version === 2,
      runtimeBehavior: contract.schema_version !== 2 && contract.authorization.policy === CURRENT_POLICY &&
        Boolean(TRUSTED_VALIDATORS[target]),
      trustedSemanticRegistry,
      trustBytes
    }
  );
  if (typeof options.afterStaticValidation === 'function') {
    options.afterStaticValidation({ directory: tree.directory, target });
  }
  for (const file of tree.files.filter((name) => name.startsWith('scripts/'))) {
    assert(['.js', '.cjs', '.mjs'].includes(path.posix.extname(file)),
      `candidate script has unsupported executable type: ${file}`);
  }
  const productionRecords = tree.files
    .filter((file) => file !== 'migration-contract.json')
    .filter((file) => !trustedResources.has(file))
    .map((file) => {
      const bytes = candidateFileBytes(tree, file);
      if (bytes.includes(0)) return null;
      const text = bytes.toString('utf8');
      if (!Buffer.from(text).equals(bytes)) return null;
      return { path: file, text };
    })
    .filter(Boolean);
  const candidateText = productionRecords.map(instructionText).join('\n');
  for (const [label, forbidden] of FORBIDDEN_ASSUMPTIONS) {
    assert(!forbidden.test(candidateText), `candidate contains unsupported ${label}`);
  }
  for (const file of tree.files.filter((name) => name.endsWith('.md'))) {
    validateMarkdownTables(candidateFileBytes(tree, file).toString('utf8'), file);
  }

  validateCandidateResources(tree, trustedResources);

  const declaredOperations = sortedUnique(activeRows.flatMap((row) => row.operations));
  const observed = validateCandidateOperationRecords(productionRecords, declaredOperations, {
    trustedFiles: trustedResources,
    trustedSkill: target
  });
  const observedSensitive = observed.filter((operation) => SENSITIVE_OPERATIONS.has(operation));
  assert(JSON.stringify(contract.authorization.sensitive_operations) ===
    JSON.stringify(observedSensitive),
  `candidate authorization sensitive_operations must exactly match observed operations: declared=${JSON.stringify(contract.authorization.sensitive_operations)} observed=${JSON.stringify(observedSensitive)}`);
  validateAuthorizationInstructions(skillText, productionRecords
    .filter((record) => !['.js', '.cjs', '.mjs'].includes(path.posix.extname(record.path)))
    .map((record) => ({ path: record.path, text: instructionText(record) })),
  contract.authorization.policy, observedSensitive);

  const treeHash = candidateTreeDigest(tree);
  const identity = {
    phase,
    relative,
    target,
    mode: requestedMode,
    promotionUnitId: units[0],
    treeHash,
    testEvidence,
    rows: activeRows
  };
  const auditFingerprint = candidateAuditIdentity(identity);
  const expectedPreflight = candidateAuditIdentity({
    ...identity,
    phase: 'preflight',
    relative: `migration/candidates/${target}`
  });
  if (phase !== 'preflight' && !candidateCompleteEvidence && !activeCandidateMoveWindow) {
    assert(finalGates.review,
      'final audit requires current fingerprint review pass');
    assert(finalGates.verify,
      'final audit requires current fingerprint verify pass');
    assert(options.preflightFingerprint === expectedPreflight,
      'final live audit requires the exact matching preflight fingerprint');
    assert(expectedPreflight !== auditFingerprint,
      'moving a candidate must invalidate the preflight fingerprint');
    const completed = finalGates.state.refreshState(root);
    assert(completed.worktree.fingerprint === finalGates.fingerprint,
      'final audit worktree changed while validation was running');
    assert(finalGates.state.isCurrentPass(completed, 'review'),
      'final audit requires a current review pass at completion');
    assert(!completed.worktree.requires_verify ||
      finalGates.state.isCurrentPass(completed, 'verify'),
    'final audit requires a current verify pass at completion');
  }
  for (const [testPath, bytes] of capturedBehaviorTests) {
    assert(captureContainedRegularFile(root, testPath,
      'candidate behavior test completion').bytes.equals(bytes),
    `${testPath}: candidate behavior test changed during static validation`);
  }
  const completedIdentity = source
    ? assertSourceTransaction(root, source._transaction, {
        beforeRevalidation: options.beforeSourceTransactionRevalidation
      })
    : repositoryIdentity(root);
  for (const [livePath, bytes] of liveResourceSnapshot) {
    assert(captureContainedRegularFile(
      root, livePath, 'candidate preflight live resource completion'
    ).bytes.equals(bytes),
    'candidate preflight live resource changed while auditing');
  }
  if (phase !== 'preflight') {
    assert(!physicalDirectoryState(
      root,
      `migration/candidates/${target}`,
      'moved candidate residue completion'
    ).populated, 'moved candidate residue changed during final audit');
  }
  const completedTree = candidateTree(root, relative);
  assert(JSON.stringify(completedTree.files) === JSON.stringify(tree.files),
    'candidate tree manifest changed while auditing');
  assert(candidateTreeDigest(completedTree) === treeHash,
    'candidate tree bytes changed while auditing');
  assert(canonicalJson(completedIdentity) === canonicalJson(candidateIdentity),
    'candidate repository identity changed while auditing');
  return {
    ok: true,
    mode: 'audit-candidate',
    phase,
    target,
    target_package: packages[0],
    promotion_unit_id: units[0],
    payload_tree_sha256: treeHash,
    audit_fingerprint: auditFingerprint,
    ...(activeCandidateMoveWindow
      ? { preflight_audit_fingerprint: expectedPreflight, move_window: true }
      : {}),
    ...(candidateCompleteEvidence
      ? { preflight_audit_fingerprint: expectedPreflight }
      : {}),
    behavior_tests: testEvidence,
    virtual_target: packages[0] === 'core'
      ? `plugin/sd0x-dev-flow-codex/skills/${target}`
      : `separate-plugin/${packages[0]}/skills/${target}`
  };
}

function auditActiveMoveWindowIdentity(options = {}) {
  const target = options.target;
  assert(/^[a-z0-9][a-z0-9-]*$/.test(target || ''),
    'active move-window identity requires a canonical target');
  return auditCandidate({
    root: options.root || ROOT,
    candidate: `plugin/sd0x-dev-flow-codex/skills/${target}`,
    target,
    mode: options.mode || 'default',
    internalMoveWindowToken: ACTIVE_CANDIDATE_MOVE_WINDOW
  });
}

function requestProgressRows(request, phase, requestPath) {
  const lines = renderedMarkdownLines(request);
  const headings = lines.reduce((matches, line, index) => {
    if (line.rendered && line.text === '## Progress') matches.push(index);
    return matches;
  }, []);
  assert(headings.length === 1,
    `${requestPath}: candidate evidence requires one Progress section`);
  const start = headings[0] + 1;
  let end = lines.length;
  for (let index = start; index < lines.length; index += 1) {
    if (lines[index].rendered && /^#{1,2}\s+/.test(lines[index].text)) {
      end = index;
      break;
    }
  }
  const progress = lines.slice(start, end);
  const tableHeaders = [];
  for (let index = 0; index < progress.length; index += 1) {
    if (progress[index].rendered &&
        progress[index].text === '| Phase | Status | Note |' &&
        progress[index + 1]?.rendered &&
        /^\|(?:\s*:?-+:?\s*\|){3}$/.test(progress[index + 1].text)) {
      tableHeaders.push(index);
    }
  }
  assert(tableHeaders.length === 1,
    `${requestPath}: candidate evidence requires one canonical Progress table`);
  const rows = [];
  for (let index = tableHeaders[0] + 2; index < progress.length; index += 1) {
    if (!progress[index].rendered ||
        !/^\|.*\|$/.test(progress[index].text)) break;
    const cells = progress[index].text.slice(1, -1).split('|')
      .map((cell) => cell.trim());
    assert(cells.length === 3,
      `${requestPath}: canonical Progress rows require Phase, Status, and Note`);
    if (cells[0] === phase) {
      rows.push({ status: cells[1], note: cells[2] });
    }
  }
  return rows;
}

function requestProgressHash(request, phase, label, requestPath, options = {}) {
  const rows = requestProgressRows(request, phase, requestPath)
    .filter((row) => row.status === 'Complete');
  assert(rows.length === 1,
    `${requestPath}: candidate evidence requires one Complete ${phase} progress row`);
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matches = [...rows[0].note.matchAll(new RegExp(
    `\\b${escaped} ` + '`([0-9a-f]{64})`', 'g'
  ))];
  if (options.optional && matches.length === 0) {
    assert(!new RegExp(`\\b${escaped}\\b`).test(rows[0].note),
      `${requestPath}: candidate evidence requires one ${label} hash in ${phase}`);
    return null;
  }
  assert(matches.length === 1,
    `${requestPath}: candidate evidence requires one ${label} hash in ${phase}`);
  return matches[0][1];
}

function validateCandidateRequestEvidence(request, result, requestPath, options = {}) {
  const payload = requestProgressHash(request, 'Development', 'payload', requestPath);
  const preflight = requestProgressHash(request, 'Testing', 'Preflight', requestPath);
  assert(payload === result.payload_tree_sha256,
    `${requestPath}: candidate payload evidence mismatch for ${result.promotion_unit_id}`);
  assert(preflight === (result.preflight_audit_fingerprint || result.audit_fingerprint),
    `${requestPath}: candidate preflight evidence mismatch for ${result.promotion_unit_id}`);
  if (!result.move_window) {
    return { payload_tree_sha256: payload, preflight_audit_fingerprint: preflight };
  }
  const finalLabel = result.target_package === 'core'
    ? 'Final audit'
    : 'Final pack audit';
  const acceptanceRows = requestProgressRows(request, 'Acceptance', requestPath);
  assert(acceptanceRows.length === 1,
    `${requestPath}: candidate evidence requires one Acceptance progress row`);
  const historicalFormat = ACTIVE_CANDIDATE_FINAL_EVIDENCE_EXEMPTIONS.get(requestPath);
  const exemptAcceptance = historicalFormat?.unit === result.promotion_unit_id
    ? historicalFormat.acceptance
    : null;
  const requestStatus = canonicalRequestStatus(request)?.toLowerCase() || null;
  let expectedAcceptance = exemptAcceptance || 'Candidate Complete';
  if (!exemptAcceptance && acceptanceRows[0].status === 'Complete') {
    assert(requestStatus === 'completed',
      `${requestPath}: candidate evidence has unsupported Acceptance status`);
    assert(options.root,
      `${requestPath}: Completed candidate acceptance requires durable closure evidence`);
    const closureExpectation = {
      promotion_unit_id: result.promotion_unit_id,
      kind: 'request-closure',
      request_path: requestPath
    };
    if (Array.isArray(options.closureExpectations)) {
      options.closureExpectations.push(closureExpectation);
    } else {
      auditRequestClosures(options.root, [closureExpectation]);
    }
    expectedAcceptance = 'Complete';
  } else if (!exemptAcceptance) {
    assert(requestStatus === 'candidate complete',
      `${requestPath}: candidate evidence has unsupported Acceptance status`);
  }
  assert(acceptanceRows[0].status === expectedAcceptance,
    `${requestPath}: candidate evidence has unsupported Acceptance status`);
  const finalAudit = requestProgressHash(
    request, 'Testing', finalLabel, requestPath, {
      optional: Boolean(exemptAcceptance) || requestStatus === 'candidate complete'
    }
  );
  if (!finalAudit) {
    return { payload_tree_sha256: payload, preflight_audit_fingerprint: preflight };
  }
  assert(finalAudit === result.audit_fingerprint,
    `${requestPath}: candidate final audit evidence mismatch for ${result.promotion_unit_id}`);
  return {
    payload_tree_sha256: payload,
    preflight_audit_fingerprint: preflight,
    final_audit_fingerprint: finalAudit
  };
}

function selectActiveCandidatePayload(options) {
  const {
    promotionUnitId,
    targetPackage,
    candidatePath,
    targetPath,
    candidatePopulated,
    targetPopulated
  } = options;
  if (targetPackage !== 'core') {
    assert(candidatePopulated !== targetPopulated,
      `${promotionUnitId}: candidate and final pack require exactly one populated payload`);
  } else {
    assert(candidatePopulated || targetPopulated,
      `${promotionUnitId}: core candidate has no populated payload`);
  }
  return candidatePopulated ? candidatePath : targetPath;
}

function auditActiveCandidates(options = {}) {
  return withEvidenceBatch(options.root || ROOT, () => auditActiveCandidatesTransaction(options));
}

function auditActiveCandidatesTransaction(options = {}) {
  const root = path.resolve(options.root || ROOT);
  const transactionIdentity = canonicalJson(repositoryIdentity(root));
  const transactionEvidenceOid = evidenceRefOid(root);
  const assertTransactionIdentity = (phase) => {
    assert(canonicalJson(repositoryIdentity(root)) === transactionIdentity,
      `active candidate repository identity changed ${phase}`);
    assert(evidenceRefOid(root) === transactionEvidenceOid,
      `active candidate evidence ref changed ${phase}`);
  };
  const disposition = readJson(
    root, 'migration/source-disposition.json', 'source disposition'
  ).value;
  const rows = disposition.skills.filter((row) => row.delivery_state === 'candidate');
  const units = new Map();
  for (const row of rows) {
    const grouped = units.get(row.promotion_unit_id) || [];
    grouped.push(row);
    units.set(row.promotion_unit_id, grouped);
  }
  const evidence = [];
  const immutableUnits = [];
  const closureExpectations = [];
  for (const promotionUnitId of [...units.keys()].sort(BYTEWISE)) {
    assertTransactionIdentity(`before ${promotionUnitId}`);
    const unitRows = units.get(promotionUnitId);
    const targets = sortedUnique(unitRows.map((row) => row.target_skill));
    const modes = sortedUnique(unitRows.map((row) => row.target_mode || 'default'));
    const requests = sortedUnique(unitRows.map((row) => row.promotion_request));
    assert(targets.length === 1 && modes.length === 1 && requests.length === 1,
      `${promotionUnitId}: candidate rows disagree on target, mode, or request`);
    const target = targets[0];
    const packages = sortedUnique(unitRows.map((row) => row.target_package));
    assert(packages.length === 1,
      `${promotionUnitId}: candidate rows disagree on target package`);
    const candidatePath = `migration/candidates/${target}`;
    const targetPath = packages[0] === 'core'
      ? `plugin/sd0x-dev-flow-codex/skills/${target}`
      : `migration/packs/${packages[0]}/${target}`;
    const candidatePopulated = physicalDirectoryState(
      root, candidatePath, 'active candidate'
    ).populated;
    const targetPopulated = physicalDirectoryState(
      root, targetPath, 'active candidate target'
    ).populated;
    const payloadPath = selectActiveCandidatePayload({
      promotionUnitId,
      targetPackage: packages[0],
      candidatePath,
      targetPath,
      candidatePopulated,
      targetPopulated
    });
    containedPath(root, payloadPath, {
      label: candidatePopulated ? 'active candidate' : 'active candidate move-window payload',
      type: 'directory'
    });
    const result = auditCandidate({
      root,
      candidate: payloadPath,
      target,
      mode: modes[0],
      ...(candidatePopulated
        ? {}
        : { internalMoveWindowToken: ACTIVE_CANDIDATE_MOVE_WINDOW })
    });
    assert(result.promotion_unit_id === promotionUnitId,
      `${promotionUnitId}: active candidate audit returned a different unit`);
    const requestPath = requests[0];
    assert(typeof requestPath === 'string' && requestPath.length > 0,
      `${promotionUnitId}: active candidate request is missing`);
    const requestBytes = captureContainedRegularFile(
      root, requestPath, 'active candidate request'
    ).bytes;
    const request = requestBytes.toString('utf8');
    evidence.push({
      promotion_unit_id: promotionUnitId,
      target,
      lifecycle: result.move_window ? 'move-window' : 'preflight',
      request_path: requestPath,
      audit_fingerprint: result.audit_fingerprint,
      ...validateCandidateRequestEvidence(request, result, requestPath, {
        root,
        closureExpectations
      })
    });
    immutableUnits.push({
      candidate: payloadPath,
      payload_tree_sha256: result.payload_tree_sha256,
      request_path: requestPath,
      request_sha256: sha256(requestBytes),
      behavior_tests: result.behavior_tests.flatMap((entry) => [
        { path: entry.path, sha256: entry.sha256 },
        ...(entry.supplemental_modules || [])
      ])
    });
    if (typeof options.afterActiveCandidate === 'function') {
      options.afterActiveCandidate({
        promotion_unit_id: promotionUnitId,
        request_path: requestPath,
        target
      });
    }
    assertTransactionIdentity(`after ${promotionUnitId}`);
  }
  if (closureExpectations.length > 0) {
    assertTransactionIdentity('before request closure audit');
    const closureAudit = auditRequestClosures(
      root,
      closureExpectations,
      options.evidenceAuditHooks || {}
    );
    assert(closureAudit.oid === transactionEvidenceOid,
      'active candidate request closure audit used a different evidence ref');
    assertTransactionIdentity('after request closure audit');
  }
  assertTransactionIdentity('before completion revalidation');
  for (const unit of immutableUnits) {
    const completedTree = candidateTree(root, unit.candidate);
    assert(candidateTreeDigest(completedTree) === unit.payload_tree_sha256,
      `${unit.candidate}: active candidate tree changed before completion`);
    const completedRequest = captureContainedRegularFile(
      root, unit.request_path, 'active candidate request completion'
    ).bytes;
    assert(sha256(completedRequest) === unit.request_sha256,
      `${unit.request_path}: active candidate request changed before completion`);
    for (const behaviorTest of unit.behavior_tests) {
      const completedTest = captureContainedRegularFile(
        root, behaviorTest.path, 'active candidate behavior test completion'
      ).bytes;
      assert(sha256(completedTest) === behaviorTest.sha256,
        `${behaviorTest.path}: active candidate behavior test changed before completion`);
    }
    if (typeof options.afterActiveCandidateCompletion === 'function') {
      options.afterActiveCandidateCompletion({ candidate: unit.candidate });
    }
  }
  assertTransactionIdentity('after completion revalidation');
  return {
    ok: true,
    mode: 'audit-active-candidates',
    candidates: evidence.length,
    units: evidence
  };
}

function parseArguments(argv) {
  const [mode, ...rest] = argv;
  assert(['audit-source', 'audit-candidate', 'audit-active-candidates'].includes(mode),
    'usage: skill-migration-audit.js <audit-source|audit-candidate|audit-active-candidates> ...');
  const options = {};
  if (mode === 'audit-candidate') {
    options.candidate = rest.shift();
    assert(options.candidate, 'audit-candidate requires a candidate path');
  }
  for (let index = 0; index < rest.length; index += 1) {
    const value = rest[index];
    if (value === '--root') options.root = rest[++index];
    else if (value === '--compare') options.compare = rest[++index];
    else if (value === '--target') options.target = rest[++index];
    else if (value === '--mode') options.mode = rest[++index];
    else if (value === '--preflight-fingerprint') options.preflightFingerprint = rest[++index];
    else throw new Error(`unknown argument: ${value}`);
  }
  for (const [key, value] of Object.entries(options)) {
    assert(value, `missing value for --${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`);
  }
  if (mode === 'audit-source' || mode === 'audit-active-candidates') {
    assert(!options.target && !options.preflightFingerprint,
      `${mode} does not accept candidate arguments`);
    assert(!options.compare || mode === 'audit-source',
      'audit-active-candidates does not accept --compare');
  } else {
    assert(!options.compare, 'audit-candidate does not accept --compare');
  }
  return { mode, options };
}

function main(argv = process.argv.slice(2)) {
  const parsed = parseArguments(argv);
  const result = parsed.mode === 'audit-source'
    ? auditSource(parsed.options)
    : parsed.mode === 'audit-active-candidates'
      ? auditActiveCandidates(parsed.options)
      : auditCandidate(parsed.options);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  if (!result.ok) process.exitCode = 1;
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`skill-migration-audit: ${error.message}\n`);
    process.exitCode = 1;
  }
}

module.exports = {
  validateRootTestCommand,
  BOUNDARY_MARKER,
  assertExistingLiveTargetUnmodified,
  auditActiveCandidates,
  auditCandidate,
  auditCandidateStatic,
  auditActiveMoveWindowIdentity,
  auditDeliveredPayload,
  auditSource,
  candidateTree,
  compareCheckout,
  cleanGitEnvironment,
  parseArguments,
  parseFrontmatter,
  markdownTableColumns,
  validateDisposition,
  validateDistribution,
  validateInventory,
  validateAliasCapability,
  validateRequestDag,
  validateMarkdownTables,
  selectActiveCandidatePayload,
  trustedCoreResourceFiles,
  validateCandidateRequestEvidence,
  validateCandidateCompletePackEvidence,
  validateWave1Readiness
};
