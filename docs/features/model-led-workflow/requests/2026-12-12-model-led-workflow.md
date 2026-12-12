# 讓 Codex 按任務需要選擇審查與測試

> **Doc class**: Request ticket (date-prefixed non-lifecycle)
> **Created**: 2026-12-12
> **Implementation Base SHA**: `c53f28924c37d5178390bfcb63b5992634ba3f85`
> **Status**: Candidate Complete
> **Priority**: P1
> **Tech Spec**: [技術規格](../2-tech-spec.md)

## Background

多人、多對話共用同一個工作區時，既有修改會在一般問答中觸發審查提醒。

## Requirements

移除例行掃描與自動重審。保留敏感檔案防護、可選正式驗收及可獨立執行的檢查。

## Scope

| Scope | Description |
|---|---|
| In | 0.6.0 的 Hook、狀態、技能、安裝升級與發版資料 |
| Out | 自動判斷作者、修改全域安裝、改寫歷史證據 |

## Related Files

| File | Action | Description |
|---|---|---|
| `plugin/sd0x-dev-flow-codex/hooks/hooks.json` | Update | 縮小事件集合 |
| `plugin/sd0x-dev-flow-codex/scripts/runtime/state.js` | Update | 限制正式證據的寫入 |
| `plugin/sd0x-dev-flow-codex/scripts/runtime/verify.js` | Update | 獨立執行測試 |
| `plugin/sd0x-dev-flow-codex/scripts/runtime/workflow-contract.js` | Update | 模型主導的專案指引 |
| `docs/PROJECT-MIGRATION-GUIDE.md` | Update | 舊專案升級步驟 |

## Acceptance Criteria

- [x] INV-001 舊事件在有修改的工作區重播時無輸出、無狀態副作用。
- [x] INV-002 指引允許按需委派 review-agent，verify 可先執行並如實回傳失敗。
- [x] INV-003 日常檢查無法寫入正式通過，正式流程拒絕缺失或過期的審查。
- [x] INV-004 編輯防護仍生效，升級保留使用者指引，0.6.0 通過發布檢查。

## Progress

| Phase | Status | Note |
|---|---|---|
| Analysis | Completed | 追蹤 0.5.6 行為與相依處 |
| Development | Completed | 已更新 Hook、狀態查詢、技能指引、驗證器及升級說明。 |
| Testing | Completed | `npm run check`、`npm run check:closure`、`npm run migration:alias:probe` 及 `npm run release:check` 通過。 |
| Acceptance | Candidate Complete | 22 個技能模式已分別結案。此功能單保留候選狀態，未單獨執行持久化結案。 |

## 驗收依據

- `test/hook.test.js` 重播舊事件，涵蓋已有修改、鎖定、損壞狀態和跨對話的情況。
- `test/workflow-contract.test.js` 及 `test/migration/contracts.test.js` 檢查一般審查和正式驗收的分界。
- `test/verify.test.js`、`test/state.test.js` 檢查獨立驗證的失敗回傳、證據失效與再次審查時的查詢結果。
- `test/setup.test.js` 檢查指引更新與使用者內容保留。發布檢查確認 95 個單元均已交付。

## References

- [設計意圖](../intent-model-led-workflow.md)
- [技術規格](../2-tech-spec.md)
