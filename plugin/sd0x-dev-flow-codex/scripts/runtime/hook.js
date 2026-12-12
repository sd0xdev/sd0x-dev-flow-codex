#!/usr/bin/env node
'use strict';

const { readProjectConfig } = require('./config');
const { extractToolPaths, isProtectedPath } = require('./worktree');

function handle(eventName, input) {
  const edit = eventName === 'PreToolUse' && input.tool_name === 'apply_patch';
  const reviewer = ['SubagentStart', 'SubagentStop'].includes(eventName) &&
    input.agent_type === 'sd0x_codex_primary_reviewer';
  // Old clients may still deliver retired events. Ignore them before touching Git.
  if (!edit && !reviewer) return;
  const cwd = input.cwd || process.cwd();
  if (!readProjectConfig(cwd).enabled) return;

  if (edit) {
    if (extractToolPaths(input).some(file => isProtectedPath(file, cwd))) {
      return {
        hookSpecificOutput: {
          hookEventName: eventName,
          permissionDecision: 'deny',
          permissionDecisionReason: 'sd0x protected-path policy blocked this patch.'
        }
      };
    }
    return;
  }

  const { recordReviewerEvent, commitClosureReviewerContext } = require('./state');
  const start = eventName === 'SubagentStart';
  const state = recordReviewerEvent(cwd, start ? 'start' : 'stop', input);
  if (state && start) {
    const subject = commitClosureReviewerContext(cwd) ||
      `current worktree fingerprint ${state.worktree.fingerprint}`;
    return {
      hookSpecificOutput: {
        hookEventName: eventName,
        additionalContext: `Review subject: ${subject}. Follow the configured read-only reviewer profile.`
      }
    };
  }
}

if (require.main === module) {
  let eventName;
  try {
    const input = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
    eventName = input.hook_event_name || input.hookEventName;
    const result = handle(eventName, input);
    if (result) process.stdout.write(JSON.stringify(result) + '\n');
  } catch {
    process.stderr.write('sd0x could not validate the patch or record reviewer evidence. Run doctor.\n');
    // Exit 2 can ask Codex to continue a subagent. Missing evidence simply
    // leaves certification unavailable. Keep patch protection fail-closed.
    process.exitCode = ['SubagentStart', 'SubagentStop'].includes(eventName) ? 1 : 2;
  }
}

module.exports = { handle };
