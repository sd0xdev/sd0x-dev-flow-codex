# Alias capability on Codex 0.177.3

> **Doc class**: Request ticket (date-prefixed non-lifecycle)
> **Created**: 2026-12-12
> **Implementation Base SHA**: `c53f28924c37d5178390bfcb63b5992634ba3f85`
> **Status**: Candidate Complete
> **Priority**: P1
> **Depends On**: [Previous owner](./2026-10-08-alias-capability-codex-0-161-0-refresh.md)
> **Tech Spec**: [Skill Toolkit Migration](../2-tech-spec.md)

<!-- sd0x-alias-capability-owner:v1 {"codex_version":"codex-cli 0.177.3","decision":"mapping-only","registry_mechanism":null,"tested_at":"2026-12-12T07:40:00.121Z","decision_sha256":"5e0986b14c0565c4a35cb13357deac90ae0173f4c0656a34d99bc517b3576651"} -->

## Background

0.6.0 預檢發現原紀錄綁定 0.161.0。使用專案隔離環境重新執行 `node scripts/probe-alias-capability.js`，保留前一份驗收文件的完整雜湊。

## Acceptance Criteria

- [x] 以 0.177.3 檢查 schema、明確與一般提示的清單及唯讀呼叫結果。
- [x] 正規化結果只有版本不同。別名仍可見，維持 mapping-only。
- [x] 以前一份驗收文件的雜湊和相依連結保留歷史。

## Version-bound Probe

- Codex version: `codex-cli 0.177.3`
- Tested at: `2026-12-12T07:40:00.121Z`
- Alias decision: `mapping-only`
- Registry mechanism: `null`
