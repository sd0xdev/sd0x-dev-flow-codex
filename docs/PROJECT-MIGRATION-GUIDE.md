# sd0x Dev Flow Codex 專案遷移與續作指南

<!-- sd0x-skill-migration-boundary:v2 live=plugin/sd0x-dev-flow-codex/skills legacy-packs=migration/packs staging=migration/staging candidates=migration/candidates -->

> 最後校準日期：2026-12-12
> 最新來源盤點：2026-09-30，`sd0x-harness` `5.0.0` / `7805e98`；[差異與跟進順序](../migration/upstream-evolution-2026-09-30.md)僅為盤點，未全數移植。`4.6.2` / `04e8a5e` 與更早的快照、歷史 inventory 保留。
> Codex 版本：`sd0x-dev-flow-codex` `0.6.0`

本文件是後續開發的主要上下文入口。目標不是重述所有程式碼，而是保存最容易在跨 task、換開發者或 context compaction 後遺失的設計決策、執行邊界與驗證方式。

## 1. 五分鐘恢復上下文

專案位置：

```text
~/Project/sd0x-dev-flow          # Claude 原版，只作遷移參考
~/Project/sd0x-dev-flow-codex    # Codex 專用實作，目前開發主體
```

前置條件：

- Git checkout；runtime state 依賴 Git metadata path，不支援把 payload 當一般資料夾直接開發。
- Node.js `>=24` 與 npm；目前沒有第三方 package dependency，不需要先 `npm install`。
- 具 `codex plugin` 指令的 Codex CLI。本文最後以 Codex CLI `0.153.4` 校準；若版本不同，先檢查第 14 節的版本邊界。
- `../sd0x-dev-flow` Claude 來源 repo 只在做能力比較或新遷移時需要，不是執行 Codex plugin 的必要條件。

乾淨 clone 與已初始化工作區共用以下 bootstrap：

```bash
cd ~/Project/sd0x-dev-flow-codex
node --version
codex --version
npm run check
npm run dev:local:status
```

若 status 是 `missing` 或 `snapshot`，建立 repository-only 開發安裝：

```bash
npm run dev:local:link
```

接著確認 runtime：

```bash
npm run dev:local:status
CODEX_HOME="$PWD/.codex-dev-home" codex plugin list
npm run doctor
git status --short
```

預期狀態：

- `dev:local:status` 顯示 `state: linked`。
- 隔離 Codex home 顯示 plugin `installed, enabled`。
- `npm run check` 通過全部測試。
- doctor 顯示 `ok: true`、`project_enabled: true`。
- `.codex-dev-home/` 不出現在 Git status，因為它是本機開發環境，不是專案內容。

若 status 已是 `linked`，不要把 `dev:local:link` 當作 refresh；它是 idempotent no-op。新增 payload 路徑或變更 snapshot-only 檔案時，使用第 9 節的 overlay 重建流程。

使用開發版 Codex CLI：

```bash
CODEX_HOME="$PWD/.codex-dev-home" codex
```

第一次啟動隔離環境時，先以 `/hooks` 檢查需要的 Hook。從 0.5.x 更新後執行 `$sd0x-dev-flow-codex:setup --guidance`，開新任務以載入精簡後的專案指引。

> Git 交接警告：截至 2026-07-10，這個 repository 的初始 Codex 實作仍有大量 working-tree/untracked 檔案。它們存在於目前機器不代表已存在於 remote；跨機器或交給其他人前，必須確認指南、plugin payload、tests 與 scripts 都已進入可取得的 commit 並 push。

## 2. 遷移目標與非目標

### 目標

保留 Claude 版真正有價值的工程不變量：

1. 模型依任務決定測試與審查時機。工作區有其他修改時，問答和唯讀調查保持安靜。
2. 一般檢查獨立執行。按需請主機提供的唯讀 `$review-agent` 檢查明確標的。
3. 正式驗收綁定指定 primary、實際命令結果與相同指紋。變更後舊證據失效，不自動重審。
4. 只有專案選用時才執行編輯防護與正式審查記錄。

### 非目標

- 不把 Claude 版約 100 個 skills 原樣 bulk-copy；正式遷移逐 unit 轉成 Codex-native contract，再收斂到唯一 distributable plugin。
- 不保留 Claude-only 的 `allowed-tools`、`Task`、`AskUserQuestion` 或 `.claude/` 假設。
- 不使用 nested Codex MCP 來模擬 Claude 的 agent nesting。
- 不把 hooks 宣稱為 OS security boundary。
- 不要求 Codex Desktop App 支援 per-project `CODEX_HOME`；目前 repo-local 隔離模式以 CLI 為主。

較短的能力對照表見 [MIGRATION.md](MIGRATION.md)。

## 3. 目前完成範圍

以下數量是 2026-07-10 的 inventory snapshot，不是永久常數。Claude 來源當時有：

- 100 個 skill directories。
- 15 個 agent files。
- 10 個 top-level hook files。

正式 Codex plugin 目前包含：

- 86 個 skills：`architecture`、`architecture-advice`、`ask`、`best-practices`、`brainstorm`、`bug-fix`、`bump-version`、`check-coverage`、`code-explore`、`code-investigate`、`contract-decode`、`create-pr`、`create-request`、`de-ai-flavor`、`debug`、`deep-explore`、`deep-research`、`dep-audit`、`dev-security-audit`、`doc-refactor`、`doc-review`、`doctor`、`epic-merge`、`explain`、`feasibility-study`、`feature-dev`、`feature-verify`、`fp-brief`、`generate-runner`、`git-investigate`、`git-profile`、`issue-analyze`、`jira`、`load-pr-review`、`merge-prep`、`necessity-audit`、`next-step`、`obsidian-cli`、`op-session`、`orchestrate`、`plan-review`、`portfolio`、`post-dev-recap`、`post-dev-test`、`pr-comment`、`pr-review`、`pr-summary`、`pre-pr-audit`、`project-audit`、`project-brief`、`push-ci`、`readme-i18n-sync`、`recap-ask`、`recap-doc`、`refactor`、`remind`、`repo-intake`、`req-analyze`、`request-tracking`、`reset`、`review`、`review-spec`、`risk-assess`、`runbook`、`safe-remove`、`security-review`、`seek-verdict`、`setup`、`sharingan`、`simplify`、`skill-health-check`、`smart-commit`、`smart-rebase`、`statusline-config`、`tech-brief`、`tech-spec`、`test-deep`、`test-gen`、`test-health`、`test-review`、`ui-first-principles`、`update-docs`、`update-readme`、`verify`、`watch-ci`、`zh-tw`。
- 0 個 bundled MCP server。本機 `scripts/runtime/runner.js` 執行 13 個 allowlisted scripts；Codex shell 提供當前 session context，原生 configured primary 負責 review。
- 1 個 project-scoped reviewer profile：Codex primary，預設繼承 parent model／reasoning effort。
- PreToolUse 只處理 apply_patch。SubagentStart 和 SubagentStop 只處理指定的正式審查者。
- Fingerprint state machine、deterministic verification、project setup、doctor 與 dev-link tooling。

85 個 canonical migration targets 全數位於 distributable payload；`reset` 是額外的 runtime recovery skill。新增能力仍必須符合第 13 節的選擇準則。

Skill toolkit 的正式 migration registry 仍固定為 100/100 source rows。Current delivery checkpoint：

- Registry checkpoint：95/95 canonical units delivered；0 pending；Wave 1 10/10、Wave 2 12/12、Wave 3 8/8、Wave 4 15/15 delivered；`create-request/default` = `promoted`。
<!-- sd0x-migration-delivery:v1 rows=100 units=95 delivered=95 pending=0 wave3=8/8 wave4=15/15 create-request=promoted -->
- Wave 1 的 10 個 units 均已有 durable closure 與 delivery evidence；`create-request/default` 的 recovery re-promotion 綁定最新 replacement owner、payload 與 single-primary gate fingerprint，promotion revision 為 `e1dd44ef4bd1278022ce1f2746dec2e2399d9c158095820987e40f56adddf1ae`。
- Wave 2 的 12 個 research units 全部完成 durable delivery；`deep-research/default` 的 origin-identity replacement owner 已完成 closure 與 re-promotion。歷史 accepted bytes 位於 `migration/packs/research-pack/`。
- Wave 3 的 8 個 development units 已完成 8/8 durable closure 與 delivery；`feature-dev/default` 的 single-primary payload re-promotion 已綁定最新 evidence。
- Wave 4 的 15 個 quality units 全部完成 durable delivery；5 個 `review` modes 的 local runner 修訂已完成 closure 與 re-promotion。
- 2026-09-30 local runner 修訂涵蓋 `doctor`、`remind`、`review`、`setup`、`verify` 的 14 個 modes；後續 owner 全數為 `Completed`，已完成獨立 AC 驗證、durable closure 與 re-promotion，並綁定正式 live payload。
- `release:check` 會從 `migration/source-disposition.json` 重算上方可見 checkpoint 與 machine marker，防止只更新版本卻發布過期進度。
- `migration/packs/` 僅保留已完成 handoff 的歷史 bytes 與 durable evidence；active routing 以正式 plugin payload 優先，release artifact 不包含 migration workspace。

## 4. Repository 結構

```text
sd0x-dev-flow-codex/
├── .agents/plugins/marketplace.json   # repo-local marketplace catalog
├── .codex/                            # 本 repo opt-in 與 project agents
├── .codex-dev-home/                   # ignored；隔離 Codex home
├── docs/
│   ├── MIGRATION.md                   # 高階能力對照
│   └── PROJECT-MIGRATION-GUIDE.md     # 本文件，主要交接入口
├── migration/                         # tracked source shadow、candidate 與 pack handoff；永不發布
├── scripts/skill-migration-audit.js   # migration validation 唯一 owner
├── plugin/sd0x-dev-flow-codex/        # 唯一可發布 payload
│   ├── .codex-plugin/plugin.json
│   ├── hooks/hooks.json
│   ├── scripts/runtime/
│   ├── skills/
│   └── templates/agents/
├── scripts/dev-plugin.js              # snapshot/link/overlay 開發工具
├── test/                              # Node built-in test runner
├── AGENTS.md                          # repo 規範與 setup managed block
└── package.json
```

### 關鍵邊界

`plugin/sd0x-dev-flow-codex/` 是唯一 distributable payload。不要把 root tests、Git metadata、開發腳本或 `.codex-dev-home` 搬進 payload。

`../sd0x-dev-flow` 是 Claude 來源參考，不是共享 runtime。除非任務明確要求同步修改 Claude 版，否則 Codex 遷移工作只改目前 repository。

## 5. Runtime 架構

### 5.1 Event adapter

`scripts/runtime/hook.js` 先判斷事件，再讀取專案選用設定。舊版的開場、提示、工具執行後與結束事件直接忽略，不讀 Git、不注入狀態。編輯檢查由 `worktree.js` 解析目標，正式審查由 `state.js` 管理證據。

`scripts/runtime/workflow-contract.js` 產生 v2 的 AGENTS.md 管理區塊。Setup 只替換界標之間的內容，doctor 會偵測缺漏、過期與損壞。已有專案須更新該區塊才能解除舊的強制流程。

上下文恢復也是 Default：feature resolver 回傳 null、多個相關文件、缺少正式 requirements／tech spec，先從當前任務、既有對話與 repository 證據研究。模型可選可逆的名稱、文件位置、mode 與合理預設，再將推定 key／path 交回 canonical resolver 驗證；不能略過 explicit conflict、containment rejection 或覆寫不相關內容。已能支持的分析、草稿與獨立工作持續交付，未知與未核准狀態明列；只在剩餘歧義會實質改變目標或缺少必要操作授權時詢問，並只暫停依賴該決定的步驟。文件缺失本身不再是 `Need Human` checkpoint。

這項行為同時適用 lifecycle 文件、planning reviews、briefs、runbook、唯讀 orchestration 及 routine target discovery。`Limited`／`Need Evidence` 是附有已評估範圍與缺口的結果，不代表 Ready 或放行 gate。Runner／vault／account 選擇沿用明確任務與現有證據；缺外部授權、runtime integrity failure、未知外部 mutation 結果與真正需要使用者操作的登入／trust，不因自主推進而消失。修改技能後仍遵守第 9 節 reload matrix；source 已驗證與新 session registry 已生效是不同的交付狀態。

### 5.2 Worktree fingerprint

入口：`scripts/runtime/worktree.js`

Fingerprint 包含：

- HEAD→index 與 index→worktree 兩層 tracked paths/raw Git metadata；即使 staged blob 被 working tree 內容遮住或 staged-new file 隨後刪除，仍保持 dirty fingerprint。
- Git 未忽略的 untracked paths 與檔案內容。
- Dirty submodule／nested Git repository 的 HEAD 與內部 fingerprint。
- File mode、size、symlink target、刪除與 unreadable marker。
- 大檔以固定 chunk 串流 hash，避免整檔載入記憶體。

Git 的 standard ignore rules 適用於 untracked files；此外 fallback walker 只內部忽略 `.git/` 與 state directory `.sd0x/`。不要硬編碼忽略已追蹤的 `dist/`、`vendor/` 或 `target/`，因為它們可能是 repository 刻意追蹤的輸出。若 Git-ignored local input 會影響行為，native check 必須明確驗證它，不能假設 fingerprint 會涵蓋。

以下分類只適用於明確要求的正式驗收：

- Docs-only：`.adoc`、`.md`、`.mdx`、`.rst`、`.txt`，只要求 review。
- Code/config/other：要求 review，之後要求 verify。
- Clean worktree：不需要 gate。

### 5.3 State 與 gates

入口：`scripts/runtime/state.js`

Git repository 中的 state 預設位於：

```text
$(git rev-parse --git-path sd0x-dev-flow-codex/runtime-state.json)
```

非 Git directory 才 fallback 到 `.sd0x/runtime-state.json`。State 不得成為 tracked artifact。

核心規則：

- Review pass 必須和目前 fingerprint 相同。
- Verify 只能在目前 review pass 後由 deterministic runner 記錄，且 runner 前後 fingerprint 必須相同。
- Fingerprint 改變會清除兩個 gates 與 reviewer observations。
- Review pass 必須實際觀察到同 fingerprint 的 configured primary。原生 custom-agent surface 使用 matching `SubagentStart` 與帶 terminal `last_assistant_message` 的 `SubagentStop`。只提供 persistent collaboration agents 的 Codex surface 則由 `codex-collaboration-jsonl-v4` adapter 在 dispatch 前綁定 immutable round ID、runtime epoch、optional commit subject hash、exact direct agent path、transcript file identity、byte offset 與 prefix hash，接受 offset 後 canonical `sub_agent_activity: interacted`，或 Codex 0.159.2 的 host-authored `collaboration` namespace `spawn_agent` function call 與相同 call ID 的成功 receipt，再要求相符 `FINAL_ANSWER` agent message。新格式以明確的 `agent_type` 綁定 configured primary、以 receipt 綁定實際 direct task path；task 名稱本身不授權 reviewer。缺 receipt、非 host-authored 記錄、錯誤 profile／path、未確認的後續 dispatch 都拒絕；新格式每輪使用 fresh spawn，不能用 boundary 之前的 agent 或 `followup_task` 建立本輪證據；interrupt、overlap、未終局、缺結果、格式漂移、prefix/file identity、runtime epoch、round ID 或 fingerprint 改變都 fail closed。Runtime state 明確保存目前 collaboration round ID，所有 failure write 與 finalizer 都必須匹配它，不能用 completed array 順序推導 ownership，因此延遲的舊 round 結果無法覆寫同 fingerprint 的 successor；但同 fingerprint/epoch 的 authenticated late finding 仍會依 sticky-finding 規則撤銷 gates，而不轉移 ownership，superseded clean evidence 則忽略。Primary result 會在同一 state lock 內重新 snapshot 後原子寫入，`gate.js pass` 再從原始 offset 掃到 gate boundary，且只由相同 round ID 的 finalizer 移除 marker；concurrent identical finalizer 以該 round 的 clean primary state result 做 idempotent completion。Review evidence 同時必須包含目前 provider、`reviewers: 1`、精確 primary identity 與 `findings: 0`；runtime state schema v10 會使 v9 以前的 current gates 失效。唯一 primary 是 `sd0x_codex_primary_reviewer`。`sd0x_test_reviewer` 不再是 authoritative agent type，不能寫入 gate ledger。
- Legacy Claude config 必須經 setup 轉為 Codex；v10 更換 epoch 並清除舊 current evidence，不能沿用 external results。
- 任一 reviewer 對目前 fingerprint 記過 findings 後會保持 blocking；後續同 fingerprint 的 clean result 不得覆蓋。只有 worktree edit 產生新 fingerprint，或使用者明確執行 `$sd0x-dev-flow-codex:reset`，才能清除。
- Review pass 要求目前 fingerprint 的 Codex start ledger 都已終局；pass 或 verify pass 後才到達的同 fingerprint finding 會原子撤銷 review、清除 verify，讓 workflow 回到 review-findings-remain。
- `status` 和 doctor 在記憶體比對目前指紋，不覆寫其他對話的紀錄。一般輸出為 `completion_scope: worktree-observation` 和 `next_action: none`。審查、驗證欄位只代表正式證據。尚無紀錄時不催促使用者。
- 正式驗收時 `certificationAction` 區分進行中、仍有問題及驗證失敗等狀態。使用者授權的 reset 旋轉 epoch，清除正式證據並隔離損壞的資料。下一次要驗收時需開新 round。

### 5.4 Deterministic verification

入口：`scripts/runtime/verify.js`

Runner 先執行 staged + unstaged whitespace check：

```bash
git diff --check HEAD --
```

Unborn repository 使用 cached diff。之後按 project type 選擇：

- Node：優先 aggregate `check` script；否則依序找 `typecheck`、`lint`、`test`，最後才 fallback `build`。
- Python：`python3 -m pytest`。
- Go：`go test ./...`。
- Rust：`cargo test`。

一般 verify 不讀寫 gate，執行前後指紋有異或命令失敗就回傳非零。明確使用 `verify --certify` 才先要求同指紋的正式審查，並記錄命令、exit code、duration、截斷後的 output 與前後指紋。Generic gate CLI 不能寫入 verify pass。CLI 在每個命令執行前顯示命令與開始時間。

專案可明確提供 `check:closure`，定義只變更結案文件時的檢查。只有最新 durable closure 完整覆蓋同一批 request、目前 bytes 等於 runtime 核准 proposal、非 request projection 未變，且原始完整 command plan 確實通過時，runner 才會選擇此 script。新 fingerprint 仍必須先通過 primary review，並實際執行 whitespace 與 closure checks；新的 gate evidence 同時記錄原始驗證與 closure bindings。缺少條件時使用完整檢查；evidence 損壞則報錯。執行期間 fingerprint 或 evidence ref 改變、或 closure check 失敗，都不能得到 pass。

本 repository 的 `check:closure` 執行 syntax、payload inventory、source migration 與 active candidate audits，省去相同程式內容的完整測試重跑。程式、配置、未納入結案批次的文件或交付 overlay 變更仍使用完整 `npm run check`。這項選擇不把舊 fingerprint 的 pass 搬到新 fingerprint，也不省略第一次完整驗證。

Verifier 會同時執行 cached 與 HEAD/worktree whitespace checks。若同一路徑在 index 與 working tree 版本分歧，tests 只能執行 working copy、無法證明 staged blob，因此先留下 deterministic fail evidence，要求先統一兩層內容再驗證。

## 6. Hook 與專案升級

| 事件 | 觸發條件 | 效果 |
|---|---|---|
| PreToolUse | 專案已啟用且工具為 apply_patch | 阻止修改敏感目標，不掃描整個工作區 |
| SubagentStart / SubagentStop | 已開啟正式 round，且指定 reviewer、工作區指紋和 thread 相符 | 記錄開始及終端結果，缺少輸出不授予通過 |

0.6 移除 SessionStart、UserPromptSubmit、PostToolUse 與 Stop。既有 setup nonce 和 session 清單不再用來啟動工作。任務歸屬依使用者要求和本輪變更判斷，沒有提示詞分類或背景輪詢。日常 review-agent 的輸出不進正式紀錄。

既有專案更新外掛後，執行 `setup --guidance` 取代舊管理區塊。需要安裝或更新審查者時才使用完整 setup。開新任務，依第 9 節審閱變更的 Hook。使用 doctor 確認管理區塊和安裝狀態。回退時安裝 0.5.6，重新執行該版 setup 並開新任務。

編輯防護不攔截所有 shell 寫入，實際安全邊界仍是檔案權限、機密管理和專案政策。

## 7. Review workflow

一般 review 由模型依任務選定標的，透過主機的 `$review-agent` 取得唯讀意見。若主機缺少此技能，明確說明限制。以下步驟僅適用明確要求的 `review --certify` 或持久化結案。

1. 用 allowlisted runner 執行 provider、snapshot、round begin，綁 exact fingerprint、runtime epoch 與 transcript boundary。
2. Dispatch 唯一 `sd0x_codex_primary_reviewer`。Profile 不指定 model 或 effort；預設使用目前 parent 的兩個設定。若 host-wide `[agents]` defaults 會覆蓋 parent，明確傳入實際 parent model 與 effort，不能猜測或僅指定 model。明確使用者 override 才能改變預設。
3. Reviewer 唯讀，涵蓋完整變更集合與其行為影響，自行決定需要的 callers/tests/specs 與探索深度；P0/P1/P2 全部阻擋。新 fingerprint 必須重新判斷，已建立的上下文知識可重用，舊 clean verdict 不可重用。
4. 等待 terminal result，執行 round import，再以 gate wrapper 記錄結果；parent prose、MCP review 或替代 agent 都没有 gate authority。
5. 回報具體發現，由呼叫端判斷後續修正。正式程式驗收以 `verify --certify` 記錄結果。無有效審查證據時維持未通過。

`test-review` 是獨立 non-gating assessment。Review 停滯時先根據具體 finding 診斷、採取 bounded adjustment 並記錄結果；不能用 round cap 或 deferred P2 取得 pass。

Claude CLI adapter、`review_worktree` 與 managed Claude wrapper 已退休。插件不註冊 MCP connection；skills 改由 Codex shell 呼叫本機 runner。Historical Claude evidence 仍可唯讀稽核，不能滿足 current gate。

模型繼承與 native config precedence 依 [官方 subagent 文件](https://learn.chatgpt.com/docs/agent-configuration/subagents) 校準。`sandbox_mode = "read-only"` 是 profile default；parent live permissions（包括 `--yolo`）可能優先，reviewer 行為仍必須唯讀。

Transcript adapter unavailable 時，每輪使用 fresh configured native subagent；對已完成 agent 發 follow-up 不會建立新的 native start。工具觀察逾時不代表程序失敗：先觀察原本仍存活的 reviewer/verifier，不重啟工作。實測 runner 在 1860 秒回報等待逾時後，原 verifier 仍完成並寫入有效 evidence。

## 8. 開發安裝模式

### 8.1 推薦：repository-only Codex home

這是目前本 repository 使用的模式。乾淨 clone 可直接以 `link` bootstrap；已有 overlay 時重跑 `link` 不會 refresh：

```bash
npm run dev:local:link
npm run dev:local:status
CODEX_HOME="$PWD/.codex-dev-home" codex
```

特性：

- Marketplace、plugin config、cache 與 backups 全部位於 ignored `.codex-dev-home/`。
- 不修改一般 `~/.codex/config.toml`。
- 一般方式啟動的 Codex Desktop App 不會自動使用這個隔離 home。
- CLI 必須每次以同一 `CODEX_HOME` 啟動。

### 8.2 User-level live development

需要一般 Codex Desktop/CLI 都看到 plugin 時：

```bash
npm run dev:link
npm run dev:status
```

這會修改一般 Codex home。只有明確需要 user-level 測試時才使用。

### 8.3 Loader-safe symlink overlay

Codex loader 不接受整個 cache version root 是 symlink，會把它視為 `not installed`。目前 `scripts/dev-plugin.js` 採以下策略：

1. 先正常註冊 marketplace 並安裝 snapshot。
2. 將 snapshot 搬到 `plugins/dev-backups/`。
3. 保留 cache version root 為真實 directory。
4. 保留 `.codex-plugin/plugin.json`、`LICENSE` 與每個 `SKILL.md` 為 snapshot regular files。
5. 將其餘 hooks、skill scripts/resources、runtime scripts、templates 的既有檔案做 file-level symlink。
6. 寫入 `.sd0x-dev-link.json` marker，記錄 owner、backup 與 linked file count。

這讓 Codex 仍顯示 `installed, enabled`，skill loader 也能 discovery regular-file entrypoints；其餘 symlinked payload 修改會直接讀 source。

實測 Codex CLI `0.153.4` 會忽略 symlink `SKILL.md`。因此 skill entrypoint 不能 live-link；修改任何 `SKILL.md` 後必須重建 overlay 並開新 task。Skill 內 bundled scripts/resources 仍可維持 symlink live update。

重要邊界：overlay 只包含建立當下已存在的檔案。`link` 在 status 已是 `linked` 時會直接返回，所以它不能單獨納入後來新增的檔案；必須先恢復 snapshot，再重建 overlay。

恢復一般 snapshot：

```bash
npm run dev:local:unlink  # isolated home
npm run dev:unlink        # user home
```

## 9. Reload matrix

| 修改內容 | 即時生效 | 需要重建 overlay | 需要新 task | 需要 `/hooks` re-trust | 需要 rerun setup |
| --- | --- | --- | --- | --- | --- |
| 管理區塊產生器 | setup 後 | 否 | 是 | 否 | 是，使用 `--guidance` |
| 既有 runtime `.js` | 下一次 script/hook 執行 | 否 | 通常否 | 否 | 否 |
| 既有 `SKILL.md` | 否 | 是 | 是 | 否 | 否 |
| 新增 skill/resource file | 否 | 是 | 是 | 否 | 視情況 |
| `hooks/hooks.json` | 否 | 否 | 是 | 是 | 否 |
| 新增 hook/runtime/review script file | 否 | 是 | 是 | 若 hook definition 改變則是 | 否 |
| 移除舊 MCP 註冊與 server files | 否 | 是 | 是 | 否 | 否 |
| 既有 local runner `.js` | 下一次 runner 執行 | 否 | 否 | 否 | 否 |
| `.codex-plugin/plugin.json` | 否 | 是 | 是 | 視 hooks 是否改變 | 否 |
| 既有 Agent template | 否 | 否 | 是 | 否 | 是 |
| 新增 Agent template file | 否 | 是 | 是 | 否 | 是 |
| `.codex/sd0x-dev-flow.json` | 下一次 hook read | 否 | 啟用或 provider change 需要 | 否 | 否 |
| `migration/alias-capability.json` 或 registry evidence | audit 下一次執行 | 否 | 重新做 capability probe 時是 | 否 | 否 |

原因：overlay 只處理建立當下已存在的檔案，而且 `SKILL.md` 與 manifest 必須是 regular files；新增／移除 payload 路徑及 entrypoint 變更需要重建 cache。移除 MCP 註冊後仍須關閉舊 Codex process 並開新 task，才能清除舊 server 與 tool registry；目前執行中的 task 不能宣稱 registry 已更新。

本機 runner 每次由 shell 啟動，Node 從 runner 的實際路徑解析 installed payload，子程序入口仍受同一 allowlist 與 containment check 約束。已處於 `linked` 的環境修改既有 runtime JS，下一次 script/hook 執行生效。

Repository-only overlay 的正確重建命令是：

```bash
npm run dev:local:unlink
npm run dev:local:link
npm run dev:local:status
```

User-level 模式則使用同名的 `dev:unlink`、`dev:link`、`dev:status`。不要只重跑 `link`。

重新評估 alias registry capability 時，若同時修改 skill entrypoint、plugin manifest 或新增 payload path，先依上述流程關閉舊程序、重建 overlay 並開新 task。僅重跑 registry probe 時，probe 本身會啟動新版 CLI 的獨立程序與 ephemeral task，不需中止目前工作階段。於同一 isolated home 執行：

```bash
CODEX_HOME="$PWD/.codex-dev-home" npm run migration:alias:probe
```

Probe 以 ownership lock 把 `test/fixtures/alias-capability/` manifest 指向的測試 skill 暫放到 ignored `.codex-dev-home/skills/`，拒絕 symlinked skills/tmp ancestors，擷取 versioned app-server schema與 explicit/neutral model-visible catalogs，並在 isolated ephemeral read-only turn 實際驗證 exact marker。它會 byte-for-byte 比對 freshly generated normalized dump與 committed evidence，綁定執行前後 directory manifest、hash與 file/directory inode，再把整個 owned directory原子搬入 lock-owned exclusive nonce container；搬後 identity正確才刪本次 inode，否則原位還原或保留完整 quarantine並非零退出。既有同名 skill、並行 probe、same-byte replacement、quarantine collision或途中出現的外來 path都不會被覆寫/刪除，也不接觸 user-level `CODEX_HOME`。只有輸出出現可檢查的 automatic-candidate exclusion field/API、neutral catalog實際排除 alias，且 explicit invocation仍成功時，才可另開 request 重新考慮 `manual-only`。Codex `0.159.2`、`0.161.0` 與 `0.177.3` 實測 exclusion fields 仍為空，所以所有 compatibility aliases 目前維持 `mapping-only`；當前 owner 為 `2026-12-12-alias-capability-codex-0-177-3-refresh.md`，完整保留前任 owner bytes。

`.codex-plugin/plugin.json` 是刻意保留的 snapshot regular file。若要改 manifest version，應在修改前先 `unlink` 舊版本，再修改 source manifest 並 `link` 新版本；否則舊版本 overlay 可能留在舊 cache path，需先確認 marker ownership 再清理。

## 10. 修改指南

### 新增或修改 hook behavior

1. 先確認 Codex event input/output schema，不要沿用 Claude payload assumption。
2. Event parsing 放 `hook.js`，business state 放 `state.js` 或 `worktree.js`。
3. 更新 `test/hook.test.js`；若涉及 gate transition，同時更新 `test/state.test.js`。
4. 執行 `npm run check`。
5. 若改 `hooks.json`，開新 task 並 re-trust。

### 新增 skill

1. 在 `plugin/sd0x-dev-flow-codex/skills/<name>/SKILL.md` 建立精簡 frontmatter 與 workflow。
2. Fragile/repeated operations 放 bundled deterministic script，不要讓模型重寫同一段 shell。
3. 不使用 Claude-only `allowed-tools`。
4. 新檔建立後，依第 9 節先 `dev:local:unlink`、再 `dev:local:link`；只跑 `link` 不會 refresh 已存在的 overlay。
5. 執行 `npm run check`，確認 `codex plugin list` 仍為 installed/enabled，再開新 task 驗證 skill 可被 discovery 與明確呼叫。
6. 確認它是否真的值得增加 discovery/context 成本。

目前 repository 沒有綁定 standalone skill-schema validator，`npm run check` 也不宣稱涵蓋 schema。最小 E2E validator 是「重建 overlay 後，Codex 能安裝 plugin，並在新 task discovery/呼叫該 skill」；若加入官方 validator，必須把穩定且可執行的命令納入 `package.json`，不可在文件留下 `/path/to/...` placeholder。

### 新增 custom agent

先決定它是一般 specialist，還是 review gate 的必要 reviewer；兩者不可混為一談。

1. 在 `plugin/sd0x-dev-flow-codex/templates/agents/` 新增 TOML，保留 `# Managed by sd0x-dev-flow-codex.` ownership marker。
2. 將檔名加入 `scripts/runtime/setup.js` 的 `agentPlans`，並新增 setup ownership/idempotency test；`skills/setup/scripts/setup.js` 只是 delegating entrypoint。
3. 一般 specialist 到此即可；不要把它加入 review gate matcher 或 required types。
4. 若它是必要 reviewer，同步更新 `hooks/hooks.json` 的 `SubagentStart`/`SubagentStop` matcher、`scripts/runtime/state.js` 的 required types、`skills/review/SKILL.md`、setup 產生的 `AGENTS.md` managed block，以及 hook/state/review tests。
5. 重建 overlay，對目標 repository rerun `$sd0x-dev-flow-codex:setup`，檢查 `.codex/agents/` 產物，再開新 task。

只新增 TOML template 不會自動被 setup 安裝；只新增 agent 檔也不會自動成為強制 gate reviewer。

### 修改 state schema

1. 評估是否提升 `SCHEMA_VERSION`；目前 runtime state schema 是 v10。
2. 說明舊 state 是 migrate 還是安全 reset；v1–v9 會保留可辨識的 activated sessions，但保守清除所有 pre-v10 gates、collaboration ownership 與 reviewer evidence，避免 multi-reviewer identities 被沿用；缺失或不支援的 schema 會 fail closed，只有 user-authorized reset 能 quarantine 原始 bytes 並建立乾淨 state。
3. 保持 atomic write、state lock 與 Git metadata path。
4. 新增 fingerprint invalidation、concurrency 與 stale-state tests。

### 修改 verifier

1. Project detection 必須 deterministic，不能讓模型選擇自己偏好的命令。
2. 不要因 generated directory 名稱就忽略 tracked changes。
3. Failed command 必須留下 evidence；pass 不得包含非零 exit code。
4. 更新 `test/verify.test.js`。

### 修改 dev-link tooling

1. Cache destination 必須先做 containment check。
2. 不覆蓋 foreign symlink/overlay。
3. 建立 overlay 前先保留 snapshot backup。
4. 安裝失敗時恢復原 snapshot。
5. Cache root 與 manifest 不可改為 directory symlink。
6. Codex installer 回傳的 `installedPath` 必須和 metadata 推導出的預期 cache path 完全相同。
6. `SKILL.md` 必須保留為 regular file，不能和一般 resource 一樣 symlink。
7. 同時測試 `link`、skill discovery entrypoint、idempotent link、foreign owner、missing path、local home 與 unlink。

## 11. 測試與 release preflight

自動發布由 `CI` 完成事件觸發，沿用同一 repository、`main` push、exact commit
與 exact run attempt 的成功結果。`scripts/release-ci.js` 重新查詢 GitHub API，
要求 Node 24 LTS、Exhaustive migration replay 與 Native Windows bound-tree
三個 jobs 均唯一且成功，並在讀取 jobs 後重新確認 run 未被 rerun；失敗、缺漏、
錯 commit 或 API 不可用時停止發布。Checkout、首次 build 與 tag 都綁定該
`RELEASE_SHA`，不使用事件當下可能已前進的 default branch SHA。手動發布仍執行
完整 `npm run check`；兩條路徑都執行 `release:check` 與既有 artifact 驗證。

測試加速保留既有斷言：formal delivery 的唯讀 evidence 掃描使用同步 scoped
batch，只重用 exact Git object 的讀取，不快取 mutable refs、request bytes 或 gate
結果。Migration fixture 保留獨立 clone 與歷史 checkout，省去隨即被取代的初始
checkout。全庫 source audit 的 CLI 成功序列化與 totals assertions 合併為同一次
呼叫；fixture 的直接 API 邊界測試及 preflight audit 仍各自執行。

Migration 測試以 `scripts/run-tests.js` 分派：一般 `test`／`check` 同時列入
頂層測試與 `test/migration/*.test.js`，排除相容入口
`test/skill-migration.test.js`，避免重跑。每個測試檔使用獨立 Node 程序；預設
並行數為可用 CPU 數與 4 的較小值，可用 `SD0X_TEST_CONCURRENCY=1` 重現序列
排程，或以 1–32 的整數調整。Git fixture 仍各自建立 clone，沒有共用可寫
repository、runtime state 或 gate evidence。空測試目錄、無效選項或任一失敗
檔案都會讓命令失敗；啟動新 runner 時會移除 Node 的內部 `NODE_TEST_CONTEXT`，
避免巢狀測試繼承該標記後漏跑卻回傳成功。

`npm run test:migration` 執行 147 個日常 migration 案例；
`npm run check:migration-replay` 直接執行 `test/migration/replay/*.test.js`
內的 5 個歷史交易案例，不再透過名稱 regex 選取。Wave 3／4 的現況 owner／
completion 檢查只在日常組執行，歷史組保留 premature overlay、completion
寫入與 post-overlay gates。Research completion、三種 phase hash 與 successor
owner 的日常／歷史分支具有不同邊界，兩側均保留，不能因名稱相同而刪除。
歷史 replay 仍是獨立 CI 必要 job；Windows CI 保留相容入口及原有四項完成
斷言。直接使用相容入口搭配 `SD0X_EXHAUSTIVE_MIGRATION_REPLAY=1` 會執行
日常與歷史兩組；日常開發及 CI 請使用上述分組命令。

耗時比較應固定 Node、Codex CLI 與 evidence refs，保持相同測試範圍，分別
記錄 wall time、通過／失敗／略過數與並行數。工具版本不符造成的提前失敗
不能當作速度基準。斷言數或測試清單對照僅是結構證據，不能取代實際執行。
此拆分未修改 plugin payload，依 reload matrix 不需重建 skill overlay。

主要命令：

```bash
git fetch --no-tags origin \
  +refs/sd0x-dev-flow-codex/evidence/v1:refs/sd0x-dev-flow-codex/evidence/v1 \
  '+refs/sd0x-dev-flow-codex/subjects/*:refs/sd0x-dev-flow-codex/subjects/*'
npm run check
```

已進入 `pack-ready|promoted|retired`，或正處於 durable `request-closure` 到
completion record 之間的 repository，必須先 provision 上述 transferable evidence
ref 與 commit-subject anchor refs。每個 commit 型 closure subject 都由 runtime 以
`refs/sd0x-dev-flow-codex/subjects/<head_sha>` 綁住 exact HEAD，且 subject ref 與
evidence ref 在同一個 local Git ref transaction 內建立或驗證並前進；audit 回傳前
也會對本輪觀察到的全部 anchors 做 uncached revalidation。這些 anchors 讓
base→HEAD history 在 squash merge 或 feature branch 刪除後仍可傳輸；缺少或指向
不同 object 時 audit fail closed。一般 branch/tag 的 `fetch-depth: 0` 不會自動取得
custom refs；CI、release、clone import 與離線 bundle 都必須明確搬移 evidence ref
及全部 subject refs。

目前 suite 會先遞迴 syntax-check 所有 shipped JavaScript entrypoints，再執行下列測試群組；案例數以 `npm run check` 的即時輸出為準，不在文件寫死：

- `dev-plugin.test.js`：loader-safe overlay、regular-file skill entrypoint、idempotency、foreign owner、missing／mismatched cache path、isolated home 的 link/unlink。
- `skill-runtime-runner.test.js`：runtime allowlist/hostile PATH binding、CLI JSON 與退出狀態、cancellation／output limit、Doctor runner discovery、舊 MCP 註冊拒絕。
- `hook.test.js` 測試舊事件靜默、敏感路徑防護、跨對話隔離及正式審查事件。
- `setup.test.js`：idempotency、AGENTS preservation、unowned agents、invalid config preflight。
- `state.test.js`：configured Codex primary clean outcomes、legacy multi-reviewer schema migration、fingerprint binding、session retention、no-ceiling loop、explicit reset 與 obsolete-counter migration。
- `verify.test.js` 測試獨立檢查、正式驗收前置條件、CLI 與執行期間的檔案變更。
- `worktree.test.js`：tracked/non-ignored-untracked hashing、nested repositories、`ignore=all` submodules、generated paths、patch parsing、protected paths。

Release 前至少完成：

```bash
npm run check
npm run dev:local:unlink
CODEX_HOME="$PWD/.codex-dev-home" codex plugin add sd0x-dev-flow-codex@sd0xdev-marketplace --json
CODEX_HOME="$PWD/.codex-dev-home" codex plugin list
npm run dev:local:link
CODEX_HOME="$PWD/.codex-dev-home" codex plugin list
```

`npm run check` 是 syntax/unit/integration baseline，不等於完整 plugin release E2E。接著用 disposable Git repository 驗證 setup 與 session lifecycle：

```bash
PLUGIN_REPO="$HOME/Project/sd0x-dev-flow-codex"
E2E_REPO="$(mktemp -d)"
git -C "$E2E_REPO" init
cd "$E2E_REPO"
CODEX_HOME="$PLUGIN_REPO/.codex-dev-home" codex
```

在第一個 task 依序執行：

1. 確認 `/hooks` 已 trust。
2. 呼叫 `$sd0x-dev-flow-codex:setup`，確認產生預設 `review.provider: "codex"`、單一 `.codex/agents/*.toml` 與 `AGENTS.md` managed block；舊 setup-managed `sd0x-reviewer.toml`、`sd0x-test-reviewer.toml`、`sd0x-claude-primary-reviewer.toml` 必須退休，自訂同名檔則保留。確認 doctor 的 `runtime.ready` 為 true、`runtime.transport` 為 `cli`；插件不應註冊 `run_skill_script` 或 `review_worktree`。
3. 開新任務並留下未提交變更。提問和執行唯讀命令，確認不出現工程提醒。
4. 執行一般 verify，確認可直接測試且不會記錄正式通過。
5. 明確要求正式審查與驗證，確認同一指紋的紀錄。修改工作區後舊證據應失效。

## 12. 常見問題排查

### Plugin list 顯示 `not installed`

先執行：

```bash
npm run dev:local:status
```

若 cache version root 本身是 symlink，這是舊的錯誤開發模式。執行 `dev:local:unlink` 恢復 snapshot，再用目前的 `dev:local:link` 建立 file-level overlay。

若 status 是 `missing`，通常只是乾淨 clone 尚未 bootstrap；執行 `npm run dev:local:link`，再以同一個 `CODEX_HOME` 檢查 plugin list。

### Hooks 不執行

依序檢查：

1. 使用的是正確 `CODEX_HOME`。
2. `codex plugin list` 顯示 `installed, enabled`。
3. `/hooks` 已 trust 當前 definition。
4. `.codex/sd0x-dev-flow.json` 的 `enabled` 為 `true`。
5. 更新 Hook 與指引後已開新任務。日常問答沒有 Hook 訊息是預期行為。
6. `$sd0x-dev-flow-codex:doctor` 顯示正確 plugin root、project config 與 state path。

### Review pass 被拒絕

先用 review provider script/doctor 確認目前 provider，再檢查 configured primary 的 start/stop 期間 worktree 是否未改變。Claude result 不可取得 current authority。Runtime 要求 exact `reviewers: 1` 與精確 primary identity；手填或沿用舊 multi-reviewer evidence 都不足以通過 gate，`sd0x_test_reviewer` 也沒有 gate authority。

### Legacy Claude provider 或舊 MCP process

`review.provider: "claude"` 不會自動降級或沿用舊 gates；執行 setup 遷移至 Codex。Setup 只刪除 managed Claude agent，保留 user-owned 檔案與 custom config。開新 task 後確認 doctor 的 `runtime.ready` 為 true、`runtime.transport` 為 `cli`。

如果舊 task 的 registry 仍列 `run_skill_script` 或 `review_worktree`，不要呼叫它；依第 9 節關閉舊 process、重建 repository-only overlay，再開新 task。僅在 hook definition 改變時才需要 `/hooks` re-trust。

### 本機 runner 缺少當前 task context

從目前 Codex shell 呼叫已安裝的 `scripts/runtime/runner.js`。Runner 接受一個 JSON request（`entrypoint`、absolute `cwd`、`args`），繼承該 shell 的 `CODEX_HOME` 與 `CODEX_THREAD_ID`；結果 JSON 包含 `exit_code`、`stdout`、`stderr`，程序退出狀態也反映 script 成敗。入口以 installed payload 為基準，不能使用目標 repository 裡的同名腳本替代。

Explicit caller 仍可傳入 `context: { codex_home, thread_id }`，但只可取自當前 shell。Runtime 不修改 caller environment，並拒絕缺欄位、額外 environment 欄位、重複 transcript、thread metadata 或 repository 不匹配。不得猜測全域 home、挑選最新 transcript，或複用另一個 task 的 ID。 Explicit context 若與已有 shell identity 衝突，也會拒絕。

同一 chat 合法切換專案時，runtime 從該 thread 的 host `task_started`／`turn_context` 配對讀取最新 turn 的 cwd 與 sandbox policy；不再只用初始 `session_meta.cwd`。沒有 turn context 的舊格式仍比對初始 cwd；full-history fork 的舊繼承 context 不得否決後續有效的最新本地 task 配對。使用者訊息或 tool output 內的 environment 文字不具專案授權；缺少配對、錯誤 thread、client-authored context 都 fail closed。`review_context.context_source` 與 `turn_id` 顯示實際選取來源。Review round 開始後若切到別的 repo，即使後來切回，也必須重開當前工作樹的 review。

沒有 `agent_type` 欄位的 collaboration host，v4 adapter 仍要求成功 receipt、fresh direct task path 與終態訊息，另外從同一 session store 查核唯一的 host child `session_meta`：child UUID、dispatch 時間區間、直接 parent thread、agent path、目前 repo 與 configured `agent_role` 必須一致，寫入前再確認 child header 未被替換。名稱或 prompt 不能授予 reviewer 權限。若 host 不提供角色證據，可在 dispatch 前使用 `round.js begin --profile-dispatch`：plugin 讀取專案既有且未改寫的 managed read-only primary profile 與 review theory，將其 hash、完整訊息、full-history inheritance、唯一 task path、round ID 與 fingerprint 綁定，回傳可直接傳給 `collaboration.spawn_agent` 的 `dispatch`。必須使用原樣參數，不加 model/effort overrides、不縮短訊息。子 reviewer 先在自己的 shell 執行回傳的 `profile-load` command，讀取實際 configured instructions；此 owning helper 僅記錄 child／round／profile load receipt，不寫 gate。終態附上 helper 回傳的 ack。若 host 加密 spawn 訊息，先驗證父 dispatch 與子 NEW_TASK 的密文相同，再靠獨立 profile load 與 ack 驗證載入；密文相等本身不證明明文 profile，且不嘗試解密。Import 仍驗證新 direct child、receipt、terminal、載入證據與 profile 未變。這是 plugin 載入 configured profile 的相容機制，不靠名稱授權；host role 可缺失或為 null/default，但不能是衝突的另一角色。自訂 profile 保留原樣，無法安全轉譯時仍使用 native configured dispatch。缺 child metadata、訊息改寫或重放舊結果都拒絕，既有未綁定 review 不追認。Read-only 指令不等於 OS sandbox 隔離；實際 host permission 仍須如實記錄。此分支有 wire-format fixture 驗收，但尚未在回報者的 host 上實測。

doctor 的 `review_context` 會說明是否有可用的 transcript。缺少 context 不阻擋一般工作。正式驗收仍需有效的本輪身分與終端結果。若無逐字稿，原生事件必須符合啟動 round 的 `CODEX_THREAD_ID`。

### State 看似過期

使用 doctor 或 status 查看實際 Git metadata state path。不要手動修改 state 來繞過 gate；確認沒有需要保留的 evidence 後，明確執行：

```text
$sd0x-dev-flow-codex:reset
```

Reset 保留工作檔案，清除目前的正式證據與 reviewer 紀錄。損壞的資料會隔離。後續驗收須另外開啟新 round。

## 13. 未來遷移能力的選擇準則

不要因 Claude 版存在某個 skill 就直接移植。加入 Codex core 前必須同時回答：

1. 是否跨 repository 普遍可用？
2. 是否明顯改善執行品質，而非只是 prompt alias？
3. 是否無法由現有 core skills 組合完成？
4. 是否值得永久增加 skill discovery metadata？
5. 是否需要 Codex-native hook/subagent/tool，而不是 Claude compatibility shim？
6. 是否有 deterministic resource 或測試可以保護其核心行為？

不符合 core 條件的能力應放到未來 domain plugin pack，而不是讓核心重新膨脹成 100-skill catalog。

### 單一能力的遷移流程

1. 在 Claude 來源找到真正的 user intent、state 與 safety invariant。
2. 刪除 Claude-only tool choreography。
3. 決定 Codex surface：skill、hook、custom agent、deterministic script，或不遷移。
4. 定義最小 acceptance criteria 與失敗模式。
5. 實作 Codex event adapter，不共享 Claude payload parser。
6. 加入 unit/integration tests。
7. 在隔離 `CODEX_HOME` 做 install/cache/session E2E。
8. 更新本文件的完成範圍、reload matrix 或已知限制。

## 14. 已知限制與刻意取捨

- Codex `0.153.4` 沒有正式 per-project plugin install；repository-only 模式是隔離 `CODEX_HOME`，主要服務 CLI。
- Codex Desktop App 正常啟動仍使用一般 user home。
- 日常審查按需要呼叫主機提供的 review-agent。正式驗收使用 Codex primary。
- Hook trust 以 definition hash 為邊界；`hooks.json` 改變後必須重新確認。
- Existing symlinked payload files 可 live update；`SKILL.md`、新檔與 manifest 必須先 unlink，再重建 overlay。
- Custom agents 是 setup 到 project `.codex/agents/` 的副本，template 修改後要 rerun setup。
- PreToolUse 無法攔截所有等價 shell 寫入方式。
- Verify detector 目前只涵蓋 Node、Python、Go、Rust 的基本策略。
- 正式 plugin 已提供 86 個 discovered canonical skills（85 個遷移 targets 加上 `reset`）；legacy packs 只保留 immutable migration evidence，不再是 runtime routing surface。
- Codex `0.177.3` 的 skill registry 沒有可檢查的 manual-only/implicit-route exclusion flag；compatibility aliases 因此只保留 mapping，不建立 live alias skill。任何 Codex/plugin registry 變更都必須重跑 repository-only R4 probe與 version-bound audit，不能用 prompt sampling 直接升級。Current decision 另以從原始 R4 request 起算、不可截斷的 canonical ordered `owner_history` path/hash與逐票 `Depends On` 鎖住所有 prior R4 owner bytes；缺少首筆或中間 owner 都 fail closed，版本 refresh 不得悄悄改寫歷史證據。
- `create-request` 已可安全建立、更新與掃描 tickets；`Completed` 只能透過 bundled runtime 的 durable `closure prepare` → runtime-owned descriptor-bound `closure apply` → docs review → `closure finalize` transaction。Pending record持久化 exact prior/proposed bytes、request 的 immutable canonical Implementation Base SHA與每個 AC location的 reconstructable content identity；base 必須是 subject HEAD ancestor，commit subject的 `base_sha` 另須完全相等。Candidate delivery 的 gate owner 只有在 exact durable request closure 與目前 request path 相符時才可保持 `Completed`；缺少 evidence ref、closure 或 path binding 一律 fail closed，不能靠把 delivered overlay 降回 candidate 取得 authority。Apply 以 inode-bound durable journal與 write-all loop工作：prepare後既有或 write-boundary 使用者編輯原樣 fail closed；mutation開始後任一失敗都保留 journal，不做無法原子 CAS 的自動 rollback。Unknown bytes即使有 journal也不會自動覆寫；明確 operator 必須連同 inspected `expected_current_sha256`使用 `closure recover action=restore-prior`恢復 persisted prior後重播，或用 `action=abandon`保留 request bytes並移除 recovery ownership。Restore通常要求 journaled inode；唯一的 exact-success exception 是成功 apply 已移除原 journal、但 current bytes 與 operator-inspected hash 仍同時等於 pending proposal，此時 explicit `restore-prior`可合成 runtime-owned journal。Prior、unknown 或 replacement bytes仍 fail closed；合成 journal與 prepared recovery journal可在 restart後續跑。Restore先把當下 file原子移到回傳的 `.sd0x/closure-recovery/` displaced backup，再以 no-overwrite link安裝 prior，因此最後瞬間的 edit不會被銷毀；post-rename identity驗證失敗時也會以 no-overwrite方式把 displaced bytes恢復到 live path並保留 operator recovery，rollback link後的 crash會在 restart辨識同 inode並只完成 metadata cleanup。Finalized pending對 recovery是 terminal（含既有 journal），不得把 durable closure/promotion倒退，後續修正必須建立 superseding closure revision。每個已閉環 owner request 的 bytes 永久保持不變；replacement ticket 必須 `Depends On` 該 unit 最新 completion record 的 owner，closure/promotion 再各自以 `supersedes_record_sha256` 接續 ledger，因此非 Wave 1 與多次 re-promotion 都不會回指過時 checkpoint。Abandon可處理 editor atomic-save replacement inode；runtime不得自行選擇。Apply/recover/finalize/promotion與 low-level append只接受 unit目前最新 commit-order pending/closure revision，而且 latest closure必須消費 latest pending；mutation與 journal removal前都在 state lock內重驗。Finalize、selected audit request讀取、source/promotion payload traversal均綁 no-follow descriptor、ancestor/file identity及完整目錄 entry manifest，source audit在 ledger audit後再 hash並重驗 ledger OID。Evidence Git root discovery、metadata path、ref/history/tree reads清除 ambient repository/index selectors並綁單一 captured OID。任何 gate、subject、AC/check、path containment、ref 或 restart evidence 不符都停在 `Candidate Complete`。

### 2026-09-05 Auto Loop 更新與 reload 邊界

來源差異與原始批次見 [盤點](../migration/upstream-evolution-2026-09-05.md)。本次使用者將 Auto Loop 核心優先於 manifest map：移除 Claude review execution、GPT subagent 預設繼承 parent settings、schema v10 退休 current v9 evidence。既有 durable provenance 不改寫。

本批修改 `SKILL.md`、manifest、MCP server、hook definition 與 agent template，完整 reload 要同時符合第 9 節：先完成可檢查的修改與測試，關閉舊 Codex process，執行 `npm run dev:local:unlink` → `npm run dev:local:link` → `npm run dev:local:status`，以 `CODEX_HOME="$PWD/.codex-dev-home" codex --yolo` 啟動新 task。重新 trust `/hooks`；rerun setup 安裝省略 model/effort 的 primary，再開新 task 確認 SessionStart、doctor、registry。不能在舊 task 宣稱 registry 已更新。

Schema v10 保留可信 sessions、rotate epoch、清除所有 pre-v10 current gates／reviewer ledgers；v9 先驗證完整舊 shape，corrupt state 仍需明確 reset。Read-only historical evidence validation 不賦予 current runtime authority。

## 15. Decision log

### 2026-12-12 模型決定審查時機

0.6 取代舊的 SessionStart 啟用及自動循環設計。正式驗收保留原有指紋與身分限制。[技術規格](features/model-led-workflow/2-tech-spec.md)記錄替代方案與升級檢查。

### 2026-07-10：建立獨立 Codex repository

不在 Claude repo 內維護雙 runtime，避免事件 schema、發行版本與 legacy assumptions 互相污染。

### 2026-07-10：Curated core，不做一對一移植

保留 auto-loop、review、verify、setup 與安全不變量；domain workflows 延後按需求拆 pack。

### 2026-07-10：Gate 綁 worktree fingerprint

解決 review 通過後又修改程式碼仍沿用舊證據的根本問題。

### 2026-07-10：Project opt-in + SessionStart activation

避免 ambient plugin 干預所有 dirty repositories，也避免 setup 當前 session 尚未載入 agents 就被 Stop gate 卡住。

### 2026-07-10：Git metadata state

Auto-loop state 不污染 worktree，並自然支援不同 worktree 的獨立 Git metadata path。

### 2026-07-10：Loader-safe file overlay

整個 cache root symlink 會被 Codex 視為未安裝，symlink `SKILL.md` 也不會被 discovery；因此保留真實 root、manifest 與 skill entrypoints，只 link 非 discovery payload files。

### 2026-07-10：Claude MCP primary + native Codex dual perspectives（已由 2026-07-12 決策取代）

最初採用來源專案的跨模型 review 邊界：Codex host 透過 bundled local MCP adapter 呼叫 Claude primary reviewer，同時保留 implementation 與 test 兩個 native Codex subagents。此三視角設計的安全語義保留在歷史紀錄，後續 live gate 決策如下。

### 2026-07-11：Codex-first configurable primary subagent

Primary orchestration 統一為 subagent。`review.provider` 預設 `codex`，由 pinned `gpt-5.6-sol`/`xhigh`/read-only primary 執行；`claude` 是明確 opt-in，改由 Claude wrapper subagent 內部呼叫既有 MCP，adapter 預設仍為 Opus 4.8。Implementation/test Codex perspectives 保留。Provider 成為 runtime gate policy 的一部分，切換時清除既有 review/verify evidence；Codex mode 的 PreToolUse 會拒絕 Claude review tool，避免意外消耗 Claude 額度。

### 2026-07-12：Primary + test 兩視角

為降低每輪 token 消耗，live review contract 收斂為 configured primary 與 `sd0x_test_reviewer`。Primary 已涵蓋 correctness、security、implementation 與 test/AC；獨立 test reviewer 保留最互補的 acceptance、coverage、flakiness 與 verification-gap 視角。Runtime state schema v8、collaboration marker schema v3、setup managed profiles、hook matchers與 gate evidence均要求 exact `reviewers: 2`，舊 `sd0x_reviewer` managed profile會在 setup refresh時退休，三視角 evidence不會被沿用；兩視角仍同 fingerprint、read-only、parallel、blocking，沒有 degraded pass。

### 2026-07-26：單一 configured primary gate

Live auto-loop 與 review gate 進一步收斂為一位 configured primary。Primary rubric 仍完整涵蓋 correctness、security、implementation、test/AC、flakiness 與 verification gaps；`test-review` 另以獨立、read-only、non-gating core skill保留更聚焦的 test/acceptance assessment。Runtime state schema v9、collaboration marker schema v4、hook matchers、setup managed profiles 與 current gate evidence均要求 exact `reviewers: 1`；setup不再安裝 `sd0x_test_reviewer` 並安全退休舊 managed profile。v8 雙 reviewer current gates在 migration時失效，durable歷史 evidence仍可稽核，但不能取得 current gate authority。

## 16. 下一個開發 task 的交接清單

開始前：

- [ ] 閱讀本文件與 `AGENTS.md`。
- [ ] 確認 Claude source 與 Codex target，不要改錯 repo。
- [ ] 執行 `npm run dev:local:status`；若是 `missing`/`snapshot`，完成 bootstrap。
- [ ] 使用 `.codex-dev-home` 啟動 Codex CLI。
- [ ] 如需 Hook，確認已信任並啟用。檢查管理區塊是否為目前版本。
- [ ] 執行 `npm run check` 建立 baseline。

修改時：

- [ ] 維持 event adapter / state / worktree 責任分離。
- [ ] 任何 gate 或 fingerprint 變更都有測試。
- [ ] 新增 payload 檔案後先 unlink，再重建 overlay。
- [ ] Agent template 改動後 rerun setup。
- [ ] Hooks definition 改動後 re-trust。

完成前：

- [ ] `npm run check` 全通過。
- [ ] 依本次風險決定是否使用唯讀 review-agent，記錄實際檢查與限制。
- [ ] 如要求正式驗收，確認指定 primary 與 deterministic verify 的證據屬於同一指紋。
- [ ] 安裝後 plugin list 仍為 `installed, enabled`。
- [ ] 若設計決策或 reload 規則改變，更新本文件。
- [ ] 跨機器/跨開發者交接前，確認所有必要檔案已 commit 並 push；不要把本機 untracked worktree 當成 remote baseline。

## 17. 官方 Codex 參考

- [Build plugins](https://learn.chatgpt.com/docs/build-plugins)
- [Hooks](https://learn.chatgpt.com/docs/hooks)
- [Build skills](https://learn.chatgpt.com/docs/build-skills)
- [Subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents)
- [AGENTS.md](https://learn.chatgpt.com/docs/agent-configuration/agents-md)
