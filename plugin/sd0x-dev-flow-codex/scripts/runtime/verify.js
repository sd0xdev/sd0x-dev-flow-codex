'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { findRepoRoot, headCommit, snapshot } = require('./worktree');
const {
  closureVerificationContext,
  evidenceRefOid,
  isCurrentPass,
  recordVerification,
  refreshState
} = require('./state');

const OUTPUT_LIMIT = 12_000;
const TIMEOUT_MS = 120 * 60 * 1000;
const WINDOWS_COMMAND_RUNNERS = new Set(['npm', 'yarn', 'pnpm']);
const MODE_STEPS = {
  fast: ['lint:fix', 'test'],
  precommit: ['lint:fix', 'build', 'test']
};

function nodeModePlan(root, mode) {
  const manifestPath = path.join(root, 'package.json');
  if (!fs.existsSync(manifestPath)) return null;
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch {
    throw new Error('verify precommit mode requires a valid package.json');
  }
  const scripts = manifest?.scripts && typeof manifest.scripts === 'object'
    ? manifest.scripts
    : {};
  const manager = packageRunner(root);
  const select = (names) => names.find((name) =>
    typeof scripts[name] === 'string' && scripts[name].trim());
  const selected = {
    'lint:fix': select(['lint:fix']),
    build: select(['build']),
    test: select(mode === 'fast'
      ? ['test:fast', 'test:unit', 'test']
      : ['test:ci', 'test', 'test:fast', 'test:unit'])
  };
  return MODE_STEPS[mode].map((step) => selected[step]
    ? { step, executable: manager, args: ['run', selected[step]] }
    : { step, skip: 'package script is missing' });
}

function ecosystemPlan(root, mode) {
  const node = nodeModePlan(root, mode);
  if (node?.some(command => !command.skip)) return { ecosystem: 'node', commands: node };
  const definitions = [
    ['pyproject.toml', 'python', {
      'lint:fix': ['ruff', ['check', '--fix', '.']],
      test: ['pytest', ['tests/unit/']]
    }],
    ['Cargo.toml', 'rust', {
      'lint:fix': ['cargo', ['clippy', '--fix']],
      build: ['cargo', ['build']],
      test: ['cargo', ['test']]
    }],
    ['go.mod', 'go', {
      'lint:fix': ['golangci-lint', ['run', '--fix']],
      build: ['go', ['build', './...']],
      test: ['go', ['test', './...']]
    }],
    ['build.gradle.kts', 'gradle', {
      'lint:fix': ['./gradlew', ['spotlessApply']],
      build: ['./gradlew', ['build']],
      test: ['./gradlew', ['test']]
    }],
    ['build.gradle', 'gradle', {
      'lint:fix': ['./gradlew', ['spotlessApply']],
      build: ['./gradlew', ['build']],
      test: ['./gradlew', ['test']]
    }],
    ['pom.xml', 'maven', {
      'lint:fix': ['mvn', ['spotless:apply']],
      build: ['mvn', ['compile']],
      test: ['mvn', ['test']]
    }],
    ['Gemfile', 'ruby', {
      'lint:fix': ['bundle', ['exec', 'rubocop', '-a']],
      test: ['bundle', ['exec', 'rspec']]
    }]
  ];
  const found = definitions.find(([manifest]) =>
    fs.existsSync(path.join(root, manifest)));
  if (!found) {
    return {
      ecosystem: null,
      commands: MODE_STEPS[mode].map((step) => ({
        step,
        skip: 'no supported project ecosystem was detected'
      }))
    };
  }
  const [, ecosystem, commands] = found;
  return {
    ecosystem,
    commands: MODE_STEPS[mode].map((step) => commands[step]
      ? { step, executable: commands[step][0], args: commands[step][1] }
      : { step, skip: 'step is unavailable for this ecosystem' })
  };
}

function executeModeCommand(executable, args, root, options) {
  const platform = options.platform || process.platform;
  const command = commandForPlatform(executable, platform);
  const spawnOptions = {
    cwd: root,
    encoding: 'utf8',
    shell: platform === 'win32' && command.endsWith('.cmd'),
    timeout: options.timeoutMs || TIMEOUT_MS,
    maxBuffer: 16 * 1024 * 1024,
    windowsHide: true
  };
  const result = (typeof options.runCommand === 'function'
    ? options.runCommand(command, args, spawnOptions)
    : spawnSync(command, args, spawnOptions)) || {};
  return {
    argv: [executable, ...args],
    exit_code: result.error?.code === 'ETIMEDOUT'
      ? 124
      : (Number.isInteger(result.status) ? result.status : 1),
    timed_out: result.error?.code === 'ETIMEDOUT',
    signal: result.signal || null,
    stdout: String(result.stdout || ''),
    stderr: String(result.stderr || result.error?.message || '')
  };
}

function runPrecommitMode(root, mode, options = {}) {
  if (!Object.hasOwn(MODE_STEPS, mode)) {
    throw new Error(`unsupported verify mode: ${mode}`);
  }
  const plan = ecosystemPlan(root, mode);
  const mutating = plan.commands.some((command) =>
    command.step === 'lint:fix' && !command.skip);
  if (mutating && options.allowFixes !== true) {
    const error = new Error(
      'verify precommit modes require separate explicit approval for lint fixes'
    );
    error.code = 'SD0X_APPROVAL_REQUIRED';
    throw error;
  }
  const results = [];
  for (const command of plan.commands) {
    if (command.skip) {
      results.push({ step: command.step, status: 'skipped', reason: command.skip });
      continue;
    }
    const result = executeModeCommand(
      command.executable,
      command.args,
      root,
      options
    );
    results.push({
      step: command.step,
      status: result.exit_code === 0 ? 'passed' : 'failed',
      ...result
    });
  }
  const diff = executeModeCommand('git', ['diff', '--name-only'], root, options);
  const changedFiles = diff.exit_code === 0
    ? diff.stdout.split(/\r?\n/).map((value) => value.trim()).filter(Boolean)
    : [];
  const ran = results.filter((result) => result.status !== 'skipped');
  return {
    schema_version: 1,
    mode,
    gating: false,
    runtime_gate_written: false,
    authorization: mutating ? 'explicit-lint-fix-approved' : 'not-required',
    failure_behavior: 'continue-all',
    ecosystem: plan.ecosystem,
    results,
    changed_files: changedFiles,
    changed_files_check: diff,
    outcome: diff.exit_code === 0 && ran.length > 0 &&
      ran.every((result) => result.status === 'passed')
      ? 'pass'
      : 'fail'
  };
}

function commandSpec(command, args) {
  return { command, args };
}

function changedPaths(root, args) {
  const result = spawnSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    windowsHide: true
  });
  if (result.status !== 0) {
    throw new Error((result.stderr || 'Unable to inspect Git change layers').trim());
  }
  return new Set(result.stdout.split('\0').filter(Boolean));
}

function stagedWorktreeDivergence(cwd = process.cwd()) {
  const root = findRepoRoot(cwd);
  const staged = changedPaths(root, [
    'diff', '--cached', '--ignore-submodules=none', '--no-renames',
    '--name-only', '-z', '--'
  ]);
  const unstaged = changedPaths(root, [
    'diff', '--ignore-submodules=none', '--no-renames', '--name-only', '-z', '--'
  ]);
  const stagedDeleted = changedPaths(root, [
    'diff', '--cached', '--ignore-submodules=none', '--no-renames', '--diff-filter=D',
    '--name-only', '-z', '--'
  ]);
  const recreatedAfterStagedDeletion = [...stagedDeleted].filter((file) => {
    try {
      fs.lstatSync(path.join(root, file));
      return true;
    } catch (error) {
      if (error.code === 'ENOENT') return false;
      throw error;
    }
  });
  return [...new Set([
    ...[...staged].filter((file) => unstaged.has(file)),
    ...recreatedAfterStagedDeletion
  ])].sort();
}

function packageRunner(root) {
  if (fs.existsSync(path.join(root, 'pnpm-lock.yaml'))) return 'pnpm';
  if (fs.existsSync(path.join(root, 'yarn.lock'))) return 'yarn';
  if (fs.existsSync(path.join(root, 'bun.lockb')) ||
      fs.existsSync(path.join(root, 'bun.lock'))) return 'bun';
  return 'npm';
}

function scriptCommand(runner, name) {
  if (runner === 'npm') return commandSpec('npm', ['run', name]);
  if (runner === 'yarn') return commandSpec('yarn', [name]);
  return commandSpec(runner, ['run', name]);
}

function detectCommands(cwd = process.cwd()) {
  const root = findRepoRoot(cwd);
  const hasHead = spawnSync('git', ['rev-parse', '--verify', 'HEAD'], {
    cwd: root,
    stdio: 'ignore',
    windowsHide: true
  }).status === 0;
  const commands = [
    commandSpec('git', ['diff', '--check', '--cached', '--']),
    commandSpec('git', hasHead
      ? ['diff', '--check', 'HEAD', '--']
      : ['diff', '--check', '--'])
  ];
  const packagePath = path.join(root, 'package.json');

  if (fs.existsSync(packagePath)) {
    const packageJson = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
    const scripts = packageJson.scripts || {};
    const runner = packageRunner(root);
    let selectedProjectCommand = false;
    if (typeof scripts.check === 'string' && scripts.check.trim()) {
      commands.push(scriptCommand(runner, 'check'));
      selectedProjectCommand = true;
    } else {
      for (const name of ['typecheck', 'lint', 'test']) {
        if (typeof scripts[name] === 'string' && scripts[name].trim()) {
          commands.push(scriptCommand(runner, name));
          selectedProjectCommand = true;
        }
      }
      if (!selectedProjectCommand && typeof scripts.build === 'string' && scripts.build.trim()) {
        commands.push(scriptCommand(runner, 'build'));
      }
    }
    if (commands.length > 2) return { root, commands };
  }

  if (fs.existsSync(path.join(root, 'pyproject.toml')) ||
      fs.existsSync(path.join(root, 'pytest.ini'))) {
    commands.push(commandSpec(process.env.PYTHON || 'python3', ['-m', 'pytest']));
  } else if (fs.existsSync(path.join(root, 'go.mod'))) {
    commands.push(commandSpec('go', ['test', './...']));
  } else if (fs.existsSync(path.join(root, 'Cargo.toml'))) {
    commands.push(commandSpec('cargo', ['test']));
  } else if (['build.gradle', 'build.gradle.kts'].some(file => fs.existsSync(path.join(root, file)))) {
    commands.push(commandSpec(fs.existsSync(path.join(root, 'gradlew')) ? './gradlew' : 'gradle', ['test']));
  } else if (fs.existsSync(path.join(root, 'pom.xml'))) {
    commands.push(commandSpec(fs.existsSync(path.join(root, 'mvnw')) ? './mvnw' : 'mvn', ['test']));
  } else if (fs.existsSync(path.join(root, 'Gemfile'))) {
    commands.push(commandSpec('bundle', ['exec', 'rspec']));
  }

  return { root, commands };
}

function printable(spec) {
  return [spec.command, ...spec.args]
    .map((part) => /[\s"']/.test(part) ? JSON.stringify(part) : part)
    .join(' ');
}

function commandForPlatform(command, platform = process.platform) {
  if (platform === 'win32' && WINDOWS_COMMAND_RUNNERS.has(command)) {
    return `${command}.cmd`;
  }
  return command;
}

function resolveCommand(spec, platform = process.platform) {
  return commandSpec(commandForPlatform(spec.command, platform), spec.args);
}

function truncate(value) {
  if (value.length <= OUTPUT_LIMIT) return value;
  return `[truncated]\n${value.slice(-OUTPUT_LIMIT)}`;
}

function execute(spec, root, options = {}) {
  const started = Date.now();
  const platform = options.platform || process.platform;
  const resolvedSpec = resolveCommand(spec, platform);
  const spawnProcess = options.spawnProcess || spawnSync;
  const result = spawnProcess(resolvedSpec.command, resolvedSpec.args, {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, CI: process.env.CI || '1' },
    timeout: TIMEOUT_MS,
    maxBuffer: 32 * 1024 * 1024,
    windowsHide: true,
    shell: platform === 'win32' && resolvedSpec.command.endsWith('.cmd')
  });
  const exitCode = result.error
    ? (result.error.code === 'ETIMEDOUT' ? 124 : 127)
    : (result.status ?? 1);
  const output = truncate([
    result.stdout || '',
    result.stderr || '',
    result.error ? result.error.message : ''
  ].filter(Boolean).join('\n').trim());

  return {
    command: printable(resolvedSpec),
    exit_code: exitCode,
    duration_ms: Date.now() - started,
    output
  };
}

function runVerification(cwd = process.cwd(), options = {}) {
  const { root, commands: fullCommands } = detectCommands(cwd);
  const certify = options.certify === true;
  const startingState = certify ? refreshState(root) : null;
  if (certify && !isCurrentPass(startingState, 'review')) {
    throw new Error(
      'Deterministic verification requires a current review pass first'
    );
  }
  // A clean snapshot is always 'clean', even if a check switches commits.
  const startingHead = certify ? null : headCommit(root);
  const startingFingerprint = (startingState?.worktree || snapshot(root)).fingerprint;
  const packagePath = path.join(root, 'package.json');
  const scripts = fs.existsSync(packagePath)
    ? JSON.parse(fs.readFileSync(packagePath, 'utf8')).scripts : null;
  const closure = certify && typeof scripts?.['check:closure'] === 'string' && scripts['check:closure'].trim()
    ? closureVerificationContext(root, startingState,
      fullCommands.map(command => printable(resolveCommand(command)))) : null;
  const commands = closure
    ? [...fullCommands.slice(0, 2), scriptCommand(packageRunner(root), 'check:closure')]
    : fullCommands;
  const results = [];
  const divergentFiles = stagedWorktreeDivergence(root);

  if (fullCommands.length <= 2) {
    results.push({ command: 'sd0x project validation detection', exit_code: 1, duration_ms: 0,
      output: 'NO CHECKS RUN: Git policy checks alone cannot satisfy deterministic verification' });
  } else if (divergentFiles.length > 0) {
    results.push({
      command: 'sd0x staged/worktree divergence check',
      exit_code: 1,
      duration_ms: 0,
      output: 'Verification cannot certify different staged and worktree versions: ' +
        divergentFiles.join(', ')
    });
  } else {
    for (const command of commands) {
      if (typeof options.onStart === 'function') {
        options.onStart({ command: printable(resolveCommand(command)), started_at: new Date().toISOString() });
      }
      const result = execute(command, root);
      results.push(result);
      if (typeof options.onResult === 'function') options.onResult(result);
      if (result.exit_code !== 0) break;
    }
  }
  if ((fullCommands.length <= 2 || divergentFiles.length > 0) && typeof options.onResult === 'function') {
    options.onResult(results[0]);
  }

  const endingFingerprint = snapshot(root).fingerprint;
  const headChanged = !certify && headCommit(root) !== startingHead;
  const closureEvidenceChanged = Boolean(closure && evidenceRefOid(root) !== closure.evidence_ref_oid);
  const status = results.every((result) => result.exit_code === 0) &&
      endingFingerprint === startingFingerprint && !headChanged && !closureEvidenceChanged
    ? 'pass'
    : 'fail';
  const evidence = {
    runner: 'sd0x-deterministic-v1',
    ...(closure ? { closure_projection: closure, closure_evidence_changed: closureEvidenceChanged } : {}),
    commands: results,
    starting_fingerprint: startingFingerprint,
    ending_fingerprint: endingFingerprint,
    fingerprint_changed: endingFingerprint !== startingFingerprint || headChanged,
    recorded_at: new Date().toISOString()
  };
  // Checks are useful independently. Only explicit certification may write evidence.
  if (!certify) return { status, evidence };
  const state = recordVerification(
    root,
    status,
    evidence,
    startingFingerprint,
    startingState.review_provider
  );
  return {
    status: state.gates.verify.status,
    evidence: state.gates.verify.evidence,
    state
  };
}

module.exports = {
  TIMEOUT_MS,
  commandForPlatform,
  detectCommands,
  ecosystemPlan,
  execute,
  printable,
  resolveCommand,
  runPrecommitMode,
  runVerification,
  stagedWorktreeDivergence
};
