'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const {
  beginCommitClosureReview,
  readState,
  resolveStatePath,
  resetState
} = require('../plugin/sd0x-dev-flow-codex/scripts/runtime/state');
const {
  commit,
  git,
  initRepository,
  isolateGitEnvironment
} = require('./helpers/git');

isolateGitEnvironment();

const HOOK = path.resolve(
  __dirname,
  '..',
  'plugin',
  'sd0x-dev-flow-codex',
  'scripts',
  'runtime',
  'hook.js'
);

const { beginCollaborationReview } = require('../plugin/sd0x-dev-flow-codex/scripts/runtime/collaboration');

test('only patch protection and configured reviewer lifecycle events are registered', () => {
  const { hooks } = require('../plugin/sd0x-dev-flow-codex/hooks/hooks.json');
  assert.deepEqual(Object.keys(hooks).sort(), ['PreToolUse', 'SubagentStart', 'SubagentStop']);
  assert.deepEqual(hooks.PreToolUse.map(item => item.matcher), ['^apply_patch$']);
  for (const name of ['SubagentStart', 'SubagentStop']) {
    assert.deepEqual(hooks[name].map(item => item.matcher), ['^sd0x_codex_primary_reviewer$']);
  }
});

function createRepo(options = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sd0x-hook-'));
  initRepository(root);
  fs.writeFileSync(path.join(root, 'app.js'), 'const value = 1;\n');
  fs.mkdirSync(path.join(root, '.codex'), { recursive: true });
  fs.writeFileSync(path.join(root, '.codex', 'sd0x-dev-flow.json'), JSON.stringify({
    schema_version: 1,
    enabled: true,
    review: { provider: options.provider || 'codex' }
  }));
  git(root, ['add', '.']);
  commit(root, 'baseline');
  return root;
}

function invoke(root, input, environment = {}) {
  return spawnSync(process.execPath, [HOOK], {
    cwd: root,
    input: JSON.stringify({ cwd: root, session_id: 'session-1', ...input }),
    encoding: 'utf8',
    env: { ...process.env, ...environment }
  });
}

function begin(root, extra = {}) {
  return beginCollaborationReview(root, { env: { CODEX_THREAD_ID: 'session-1' }, ...extra });
}

const primary = { agent_id: 'a', agent_type: 'sd0x_codex_primary_reviewer' };

test('retired events do no work even for dirty, locked or corrupt projects', t => {
  const root = createRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'app.js'), 'changed');
  const state = resolveStatePath(root);
  for (const invalid of [false, true]) {
    if (invalid) {
      fs.mkdirSync(path.dirname(state), { recursive: true });
      fs.writeFileSync(state, '{invalid');
      fs.mkdirSync(state + '.lock');
      fs.writeFileSync(path.join(root, '.codex/sd0x-dev-flow.json'), '{invalid');
    }
    for (const event of ['SessionStart', 'UserPromptSubmit', 'PostToolUse', 'Stop', 'Stop']) {
      const result = invoke(root, { hook_event_name: event, tool_name: 'exec_command' });
      assert.deepEqual([result.status, result.stdout, result.stderr], [0, '', '']);
    }
    if (invalid) assert.equal(fs.readFileSync(state, 'utf8'), '{invalid');
    else assert.equal(fs.existsSync(state), false);
  }
});

test('protected patches fail closed without exposing paths or loading the ledger', t => {
  const root = createRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const patch = tool_input => invoke(root, { hook_event_name: 'PreToolUse', tool_name: 'apply_patch', tool_input });
  const command = '*** Begin Patch\n*** Update File: a\n*** Move to: private.pem\n*** End Patch';
  for (const input of [command, { command }, { patch: command }, { input: command }, { path: '.env' }]) {
    const result = patch(input);
    assert.equal(JSON.parse(result.stdout).hookSpecificOutput.permissionDecision, 'deny');
    assert.doesNotMatch(result.stdout, /private.pem|\.env/);
  }
  assert.equal(patch({ path: '.env.example' }).stdout, '');
  assert.equal(fs.existsSync(resolveStatePath(root)), false);
  const config = path.join(root, '.codex/sd0x-dev-flow.json');
  fs.writeFileSync(config, '{invalid');
  assert.equal(patch({ path: '.env' }).status, 2);
  fs.unlinkSync(config);
  assert.equal(patch({ path: '.env' }).stdout, '');
});

test('ordinary reviewers and other threads cannot supply formal reviewer evidence', t => {
  const root = createRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'app.js'), 'changed');
  const start = { hook_event_name: 'SubagentStart', ...primary };
  assert.equal(invoke(root, start).stdout, '');
  assert.equal(fs.existsSync(resolveStatePath(root)), false);
  begin(root);
  const before = readState(root);
  for (const extra of [{ agent_type: 'review-agent' }, { session_id: 'other' }, { agent_id: '' }]) {
    assert.equal(invoke(root, { ...start, ...extra }).stdout, '');
  }
  assert.deepEqual(readState(root), before);
  resetState(root);
  assert.equal(invoke(root, start).stdout, '');
});

test('editing during native review prevents stale terminal evidence', t => {
  const root = createRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'app.js'), 'changed');
  begin(root);
  invoke(root, { hook_event_name: 'SubagentStart', ...primary });
  fs.writeFileSync(path.join(root, 'app.js'), 'changed again');
  const stop = invoke(root, { hook_event_name: 'SubagentStop', ...primary,
    last_assistant_message: 'No actionable findings remain.' });
  assert.equal(stop.status, 1);
  assert.equal(stop.stdout, '');
  assert.equal(readState(root).review_agents.completed.length, 0);
});

test('Subagent hooks record completion and return valid event JSON', (t) => {
  const root = createRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'app.js'), 'const value = 2;\n');
  begin(root);
  const start = invoke(root, {
    hook_event_name: 'SubagentStart',
    agent_id: 'agent-1',
    agent_type: 'sd0x_codex_primary_reviewer'
  });
  const context = JSON.parse(start.stdout).hookSpecificOutput.additionalContext;
  assert.ok(context.includes(readState(root).worktree.fingerprint));
  const stop = invoke(root, {
    hook_event_name: 'SubagentStop',
    agent_id: 'agent-1',
    agent_type: 'sd0x_codex_primary_reviewer'
  });
  assert.equal(stop.stdout, '');
  assert.equal(readState(root).review_agents.completed.length, 0);

  const completed = invoke(root, {
    hook_event_name: 'SubagentStop',
    agent_id: 'agent-1',
    agent_type: 'sd0x_codex_primary_reviewer',
    stop_hook_active: true,
    last_assistant_message: 'No actionable findings remain.'
  });
  assert.equal(completed.stdout, '');
  assert.match(
    readState(root).review_agents.completed[0].result_sha256,
    /^[a-f0-9]{64}$/
  );
});

test('SubagentStart injects the exact active commit closure subject', (t) => {
  const root = createRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'app.js'), 'const value = 2;\n');
  git(root, ['add', 'app.js']);
  commit(root, 'implementation');
  const subject = {
    kind: 'commit',
    base_sha: String(git(root, ['rev-parse', 'HEAD^'])).trim(),
    head_sha: String(git(root, ['rev-parse', 'HEAD'])).trim(),
    tree_sha: String(git(root, ['rev-parse', 'HEAD^{tree}'])).trim()
  };
  const marker = beginCommitClosureReview(root, subject);
  begin(root, { commitSubjectSha256: marker.subject_sha256 });
  const start = invoke(root, {
    hook_event_name: 'SubagentStart',
    agent_id: 'commit-reviewer',
    agent_type: 'sd0x_codex_primary_reviewer'
  });
  const context = JSON.parse(start.stdout).hookSpecificOutput.additionalContext;
  assert.match(context, new RegExp(marker.subject_sha256));
  assert.match(context, new RegExp(`${subject.base_sha}\\.\\.${subject.head_sha}`));
  assert.doesNotMatch(context, /review only the current worktree changes/i);
});
