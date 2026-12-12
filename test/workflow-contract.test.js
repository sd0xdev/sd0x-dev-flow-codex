'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {
  CONTRACT_SCHEMA_VERSION,
  MANAGED_BLOCK,
  MANAGED_BLOCK_SHA256,
  inspectManagedGuidance,
} = require('../plugin/sd0x-dev-flow-codex/scripts/runtime/workflow-contract');

test('managed guidance makes review optional and scoped to the task', () => {
  assert.equal(CONTRACT_SCHEMA_VERSION, 2);
  assert.match(MANAGED_BLOCK, /\$review-agent/);
  assert.match(MANAGED_BLOCK, /No automatic review loop/);
  assert.doesNotMatch(MANAGED_BLOCK, /Run review before verification|SD0X_STATE/);
  assert.match(MANAGED_BLOCK_SHA256, /^[a-f0-9]{64}$/);
});

test('managed guidance inspection distinguishes current, stale, missing, and malformed blocks', () => {
  assert.equal(inspectManagedGuidance(MANAGED_BLOCK).status, 'current');
  assert.deepEqual(inspectManagedGuidance(null), {
    status: 'missing', contract_version: null, sha256: null
  });
  assert.equal(inspectManagedGuidance(MANAGED_BLOCK.replace(
    'the model owns', 'the harness owns'
  )).status, 'stale');
  assert.equal(inspectManagedGuidance(
    '<!-- sd0x-dev-flow-codex:start -->\npartial'
  ).status, 'malformed');
});
