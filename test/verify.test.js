'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const {
  markGate,
  nextAction,
  recordSubagent,
  refreshState,
  summarize
} = require('../plugin/sd0x-dev-flow-codex/scripts/runtime/state');
const {
  TIMEOUT_MS,
  commandForPlatform,
  detectCommands,
  execute,
  runVerification,
  stagedWorktreeDivergence
} = require('../plugin/sd0x-dev-flow-codex/scripts/runtime/verify');
const {
  commit,
  git,
  initRepository,
  isolateGitEnvironment
} = require('./helpers/git');

isolateGitEnvironment();

const CLI = path.resolve(
  __dirname,
  '..',
  'plugin',
  'sd0x-dev-flow-codex',
  'scripts',
  'runtime',
  'cli.js'
);

function createRepo(options = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sd0x-verify-'));
  initRepository(root);
  const scripts = {};
  if (options.checkScript !== null) {
    scripts.check = options.checkScript || 'node -e "process.exit(0)"';
  }
  if (options.testScript !== null) scripts.test = options.testScript || 'node --test';
  if (options.buildScript) scripts.build = options.buildScript;
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ scripts }));
  git(root, ['add', '.']);
  commit(root, 'baseline');
  fs.writeFileSync(path.join(root, 'app.js'), 'module.exports = true;\n');
  return root;
}

function setReviewProvider(root, provider) {
  fs.appendFileSync(path.join(root, '.git', 'info', 'exclude'), '\n.codex/\n');
  fs.mkdirSync(path.join(root, '.codex'), { recursive: true });
  fs.writeFileSync(
    path.join(root, '.codex', 'sd0x-dev-flow.json'),
    JSON.stringify({ schema_version: 1, enabled: true, review: { provider } })
  );
}

function passReview(root) {
  refreshState(root);
  const agentType = 'sd0x_codex_primary_reviewer';
  const agentId = `${agentType}-1`;
  recordSubagent(root, 'start', { agent_id: agentId, agent_type: agentType });
  recordSubagent(root, 'stop', {
    agent_id: agentId,
    agent_type: agentType,
    stop_hook_active: false,
    last_assistant_message: 'No actionable findings remain.'
  });
  return markGate(root, 'review', 'pass', {
    provider: 'codex',
    reviewers: 1,
    agents: ['sd0x_codex_primary_reviewer'],
    findings: 0
  });
}

test('verification announces each command before execution without claiming a pass', t => {
  const root = createRepo({ checkScript:
    'node -e "require(\'fs\').writeFileSync(\'.git/progress\', \'done\')"' });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  passReview(root);
  const events = [];
  const result = runVerification(root, {
    certify: true,
    onStart(item) {
      events.push(['start', item.command]);
      assert.ok(Number.isFinite(Date.parse(item.started_at)));
      assert.equal(refreshState(root).gates.verify.status, 'pending');
      if (item.command === 'npm run check') {
        assert.equal(fs.existsSync(path.join(root, '.git/progress')), false);
      }
    },
    onResult(item) { events.push(['result', item.command]); }
  });
  assert.equal(result.status, 'pass');
  assert.equal(fs.readFileSync(path.join(root, '.git/progress'), 'utf8'), 'done');
  assert.deepEqual(events, result.evidence.commands.flatMap(item =>
    [['start', item.command], ['result', item.command]]));
  const status = summarize(result.state, { certify: true });
  assert.equal(status.next_action, 'complete');
  assert.equal(status.completion_scope, 'worktree-gates');
  assert.equal(status.task_completion, 'not-assessed');
});

test('Node repositories prefer one aggregate check script', (t) => {
  const root = createRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const commands = detectCommands(root).commands;
  assert.deepEqual(commands, [
    { command: 'git', args: ['diff', '--check', '--cached', '--'] },
    { command: 'git', args: ['diff', '--check', 'HEAD', '--'] },
    { command: 'npm', args: ['run', 'check'] }
  ]);
});

test('build-only Node repositories run the build as their project check', (t) => {
  const root = createRepo({
    checkScript: null,
    testScript: null,
    buildScript: 'node -e "process.exit(7)"'
  });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  assert.deepEqual(detectCommands(root).commands.at(-1), {
    command: 'npm',
    args: ['run', 'build']
  });
  passReview(root);

  const result = runVerification(root, { certify: true });
  assert.equal(result.status, 'fail');
  assert.equal(result.evidence.commands.at(-1).exit_code, 7);
  assert.equal(result.evidence.commands.at(-1).command, 'npm run build');
});

test('package commands keep the timeout and Windows runner shim', () => {
  for (const runner of ['npm', 'yarn', 'pnpm']) {
    assert.equal(commandForPlatform(runner, 'win32'), `${runner}.cmd`);
  }
  assert.equal(commandForPlatform('bun', 'win32'), 'bun');
  assert.equal(commandForPlatform('npm', 'linux'), 'npm');

  let observed;
  const result = execute({ command: 'npm', args: ['run', 'check'] }, 'C:\\repo', {
    platform: 'win32',
    spawnProcess(command, args, options) {
      observed = { command, args, options };
      return { status: 0, stdout: '', stderr: '' };
    }
  });
  assert.equal(result.exit_code, 0);
  assert.equal(observed.command, 'npm.cmd');
  assert.deepEqual(observed.args, ['run', 'check']);
  assert.equal(observed.options.shell, true);
  assert.equal(TIMEOUT_MS, 120 * 60 * 1000);
  assert.equal(observed.options.timeout, TIMEOUT_MS);
});

test('verification records successful deterministic evidence', (t) => {
  const root = createRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  passReview(root);
  const result = runVerification(root, { certify: true });
  assert.equal(result.status, 'pass');
  assert.equal(result.state.gates.verify.status, 'pass');
  assert.equal(result.evidence.commands.length, 3);
  assert.ok(result.evidence.commands.every((item) => item.exit_code === 0));
  assert.equal(result.evidence.fingerprint_changed, false);
});

test('verification records a selected command exiting non-zero', (t) => {
  const root = createRepo({
    checkScript: 'node -e "process.exit(7)"'
  });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  passReview(root);

  const result = runVerification(root, { certify: true });
  assert.equal(result.status, 'fail');
  assert.equal(result.state.gates.verify.status, 'fail');
  assert.equal(result.evidence.commands.length, 3);
  assert.equal(result.evidence.commands[0].exit_code, 0);
  assert.equal(result.evidence.commands[1].exit_code, 0);
  assert.equal(result.evidence.commands[2].exit_code, 7);
  assert.match(result.evidence.commands[2].command, /^npm run check$/);
  assert.equal(result.evidence.fingerprint_changed, false);
});

test('verification fails closed when staged and worktree versions diverge', (t) => {
  const root = createRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'app.js'), 'module.exports = false;\n');
  git(root, ['add', 'app.js']);
  fs.writeFileSync(path.join(root, 'app.js'), 'module.exports = true;\n');
  assert.deepEqual(stagedWorktreeDivergence(root), ['app.js']);
  passReview(root);

  const result = runVerification(root, { certify: true });
  assert.equal(result.status, 'fail');
  assert.equal(result.evidence.commands.length, 1);
  assert.match(result.evidence.commands[0].command, /divergence/);
  assert.match(result.evidence.commands[0].output, /app\.js/);
});

test('verification catches a file recreated after its deletion was staged', (t) => {
  const root = createRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  git(root, ['add', 'app.js']);
  commit(root, 'track app');
  fs.rmSync(path.join(root, 'app.js'));
  git(root, ['add', '-u', '--', 'app.js']);
  fs.writeFileSync(path.join(root, 'app.js'), 'module.exports = true;\n');

  assert.deepEqual(stagedWorktreeDivergence(root), ['app.js']);
  passReview(root);

  const result = runVerification(root, { certify: true });
  assert.equal(result.status, 'fail');
  assert.equal(result.evidence.commands.length, 1);
  assert.match(result.evidence.commands[0].output, /app\.js/);
});

test('verification catches a rename source recreated in the worktree', (t) => {
  const root = createRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  git(root, ['add', 'app.js']);
  commit(root, 'track app');
  git(root, ['mv', 'app.js', 'renamed.js']);
  fs.writeFileSync(path.join(root, 'app.js'), 'module.exports = true;\n');

  assert.deepEqual(stagedWorktreeDivergence(root), ['app.js']);
  passReview(root);
  const result = runVerification(root, { certify: true });
  assert.equal(result.status, 'fail');
  assert.match(result.evidence.commands[0].output, /app\.js/);
});

test('verification refuses to run before review passes', (t) => {
  const root = createRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  assert.throws(() => runVerification(root, { certify: true }), /review pass first/);
  assert.equal(refreshState(root).gates.verify.status, 'pending');
});

test('verification fails when a check mutates the reviewed fingerprint', (t) => {
  const root = createRepo({
    checkScript: 'node -e "require(\'fs\').writeFileSync(\'app.js\', \'module.exports = false;\\n\')"'
  });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  passReview(root);

  const result = runVerification(root, { certify: true });
  assert.equal(result.status, 'fail');
  assert.equal(result.evidence.fingerprint_changed, true);
  assert.equal(result.state.gates.review.status, 'pending');
  assert.equal(nextAction(result.state, { certify: true }).action, 'review');
});

test('verification rejects a retired provider introduced during checks', (t) => {
  const root = createRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  passReview(root);
  let changed = false;
  assert.throws(() => runVerification(root, {
    certify: true,
    onResult() {
      if (changed) return;
      changed = true;
      setReviewProvider(root, 'claude');
    }
  }), /Claude review is retired/);
  setReviewProvider(root, 'codex');
  assert.notEqual(refreshState(root).gates.verify.status, 'pass');
});

test('generic CLI cannot fabricate a passing verification gate', (t) => {
  const root = createRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const result = spawnSync(process.execPath, [
    CLI,
    'gate',
    'verify',
    'pass',
    '--evidence',
    JSON.stringify({ commands: [{ command: 'fake', exit_code: 0 }] })
  ], {
    cwd: root,
    encoding: 'utf8'
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /deterministic verify command/);
});

test('policy-only checks cannot certify a code worktree', t => {
  const root = createRepo({ checkScript: null, testScript: null });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  passReview(root);
  const result = runVerification(root, { certify: true });
  assert.equal(result.status, 'fail');
  assert.match(result.evidence.commands[0].output, /NO CHECKS RUN/);
});

test('empty or whitespace Node scripts do not shadow another ecosystem', t => {
  const root = createRepo({ checkScript: '   ', testScript: null });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'build.gradle.kts'), '');
  assert.deepEqual(detectCommands(root).commands.at(-1), { command: 'gradle', args: ['test'] });
  fs.rmSync(path.join(root, 'build.gradle.kts'));
  fs.writeFileSync(path.join(root, 'Gemfile'), '');
  assert.deepEqual(detectCommands(root).commands.at(-1), { command: 'bundle', args: ['exec', 'rspec'] });
});

test('default verification runs independently and leaves formal evidence untouched', t => {
  const root = createRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const { resolveStatePath } = require('../plugin/sd0x-dev-flow-codex/scripts/runtime/state');
  const verify = path.resolve(path.dirname(CLI), '../../skills/verify/scripts/verify.js');
  const call = (...args) => spawnSync(process.execPath, [verify, ...args], { cwd: root, encoding: 'utf8' });
  const result = call();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /npm run check/);
  assert.match(result.stdout, /no gate recorded/);
  assert.equal(fs.existsSync(resolveStatePath(root)), false);
  assert.match(call('--mode', 'certify').stderr, /review pass first/);
  assert.equal(call('--mode', 'certify', '--unexpected').status, 1);
  passReview(root);
  const before = fs.readFileSync(resolveStatePath(root));
  assert.equal(call().status, 0);
  assert.deepEqual(fs.readFileSync(resolveStatePath(root)), before);
  assert.equal(call('--mode', 'certify').status, 0);
  assert.equal(refreshState(root).gates.verify.status, 'pass');
});

test('standalone checks report command failures and concurrent edits without review', t => {
  const root = createRepo({ checkScript: 'node -e "process.exit(7)"' });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const result = runVerification(root);
  assert.equal(result.status, 'fail');
  assert.equal(result.evidence.commands.at(-1).exit_code, 7);
  assert.equal(result.state, undefined);
  const other = createRepo();
  t.after(() => fs.rmSync(other, { recursive: true, force: true }));
  const stale = runVerification(other, {
    onStart() { fs.writeFileSync(path.join(other, 'app.js'), 'newer bytes'); }
  });
  assert.equal(stale.status, 'fail');
  assert.equal(stale.evidence.fingerprint_changed, true);
});

test('on-demand status observes dirty files and invalidates stale evidence in memory only', t => {
  const root = createRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  passReview(root);
  const { resolveStatePath } = require('../plugin/sd0x-dev-flow-codex/scripts/runtime/state');
  const before = fs.readFileSync(resolveStatePath(root));
  fs.writeFileSync(path.join(root, 'app.js'), 'newer bytes');
  const result = spawnSync(process.execPath, [CLI, 'status'], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const status = JSON.parse(result.stdout);
  assert.equal(status.review, 'pending');
  assert.equal(status.next_action, 'none');
  assert.equal(status.change_class, 'code-or-config');
  assert.equal(status.requires_review, false);
  assert.equal(status.requires_verify, false);
  assert.deepEqual(fs.readFileSync(resolveStatePath(root)), before);
});

test('standalone checks also reject a clean checkout changing commits', t => {
  const root = createRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.unlinkSync(path.join(root, 'app.js'));
  let moved = false;
  const result = runVerification(root, {
    onStart() {
      if (moved) return;
      fs.writeFileSync(path.join(root, 'new.js'), 'changed');
      git(root, ['add', 'new.js']);
      commit(root, 'different tree');
      moved = true;
    }
  });
  assert.equal(result.status, 'fail');
  assert.equal(result.evidence.fingerprint_changed, true);
});
