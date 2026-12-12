'use strict';

const crypto = require('node:crypto');

const CONTRACT_SCHEMA_VERSION = 2;
const START = '<!-- sd0x-dev-flow-codex:start -->';
const END = '<!-- sd0x-dev-flow-codex:end -->';

function contractMarker() {
  return `<!-- sd0x-workflow-contract:v${CONTRACT_SCHEMA_VERSION} -->`;
}

function renderManagedBlock() {
  return `${START}
## sd0x Dev Flow

${contractMarker()}
<!-- sd0x-skill-migration-boundary:v2 live=plugin/sd0x-dev-flow-codex/skills legacy-packs=migration/packs staging=migration/staging candidates=migration/candidates -->

Within the user’s scope, the model owns implementation, check selection and review timing.

### Guidance

- Work from the request and the changes attributable to this task. Preserve unrelated edits. A dirty worktree alone calls for no action. Keep questions, planning and read-only work free of engineering reminders.
- Run checks that address the changed behavior. Report actual results, scope and gaps briefly. Never claim a check or review you did not perform. Reassess affected evidence after edits.
- Use the host’s read-only \`$review-agent\` when requested or when independent inspection adds value, such as a risky change, a cross-module refactor or uncertain coverage. Specify the exact diff or commit and relevant constraints. If unavailable, disclose the limitation. Decide whether another look is useful after a fix. No automatic review loop.
- Run \`$sd0x-dev-flow-codex:verify\` independently. Only explicit certification or durable request closure uses the configured primary and \`verify --certify\` for the same fingerprint. Ordinary reports never grant a pass. Protect state and secrets.
- Preserve user authorization boundaries for Git and deployment. Load applicable contracts on demand through the installed doctor locator and scripts/runtime/contracts.js with its version. Never treat a policy or tool result as permission.
${END}`;
}

const MANAGED_BLOCK = renderManagedBlock();
const MANAGED_BLOCK_SHA256 = crypto.createHash('sha256')
  .update(MANAGED_BLOCK)
  .digest('hex');

function inspectManagedGuidance(content) {
  if (typeof content !== 'string') {
    return { status: 'missing', contract_version: null, sha256: null };
  }
  const start = content.indexOf(START);
  const end = content.indexOf(END);
  if (start < 0 && end < 0) {
    return { status: 'missing', contract_version: null, sha256: null };
  }
  if (start < 0 || end < start || content.indexOf(START, start + START.length) >= 0 ||
      content.indexOf(END, end + END.length) >= 0) {
    return { status: 'malformed', contract_version: null, sha256: null };
  }
  const block = content.slice(start, end + END.length);
  const versionMatch = /<!-- sd0x-workflow-contract:v(\d+) -->/.exec(block);
  const sha256 = crypto.createHash('sha256').update(block).digest('hex');
  return {
    status: block === MANAGED_BLOCK ? 'current' : 'stale',
    contract_version: versionMatch ? Number(versionMatch[1]) : null,
    sha256
  };
}

module.exports = {
  CONTRACT_SCHEMA_VERSION,
  END,
  MANAGED_BLOCK,
  MANAGED_BLOCK_SHA256,
  START,
  contractMarker,
  inspectManagedGuidance,
  renderManagedBlock
};
