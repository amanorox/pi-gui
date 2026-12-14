# Pi Coding Agent GUI 実装計画書 (IMPLEMENTATION_PLAN.md)

本書は [SPEC.md](file:///d:/sources/pi-coding-agent-gui/SPEC.md) に定義された「Pi Coding Agent GUI」を設計・実装・検証・パッケージングするための具体的な実装計画を定義する。

---

## 1. 実装方針と技術選定

### 1.1 採用技術スタック（SPEC.md 準拠）

| レイヤー | 採用技術 | 選定理由・用途 |
| :--- | :--- | :--- |
| アプリ基盤 | **Electron (最新LTS)** + **electron-vite** | Main / Preload / Renderer の高速な HMR と TypeScript ビルド統合 |
| Agent 連携 / 型基盤 | **`@earendil-works/pi-coding-agent`**, `@earendil-works/pi-ai`, `@earendil-works/pi-agent-core` | `pi --mode rpc` 子プロセス連携、公式 RPC/イベント型定義、`SessionManager` 等ユーティリティ利用 |
| UI フレームワーク | **React** + **TypeScript** + **Tailwind CSS** | コンポーネント設計の明確化と高速なスタイリング |
| 状態管理 | **Zustand** | スライス分離が容易で、`message_update` ストリーミング差分更新時の再レンダリング制御に優れる |
| エディタ / Diff | **Monaco Editor** (`@monaco-editor/react`) | Side-by-Side / Inline 差分表示およびファイルプレビュー |
| Markdown / 数式 | `react-markdown`, `remark-gfm`, `remark-math`, `rehype-katex`, `shiki` (または `prism-react-renderer`) | リッチ Markdown、テーブル、KaTeX 数式、コードブロックのシンタックスハイライト |
| ファイル監視・パッチ | `chokidar`, `ignore`, `diff` | リアルタイム FS 監視、`.gitignore` パース、ファイル/ハンク単位の Diff 生成・Revert 処理 |
| Git / 環境情報 | `simple-git` または `git` CLI ラッパー | Status タブでのブランチ名取得・ワークスペース変更差分検出 |
| パッケージング | **electron-builder** | Windows (`NSIS .exe` x64/arm64) / Linux (`.AppImage`, `.deb`, `.rpm`) ビルド |
| テスト | **Vitest** + **React Testing Library** + **Playwright (Electron)** | JSONL/RPC・状態ロジック単体テスト、UI コンポーネントテスト、E2E 検証 |

### 1.2 設計の基本原則

1. **Main プロセス集約型のセキュリティ境界**: `pi --mode rpc` 子プロセス起動・Strict JSONL RPC 通信・FS 操作・セッション/設定ファイル走査・Diff スナップショット管理はすべて Main プロセスに閉じ込め、Renderer には `contextBridge` 経由の厳格に型定義された API のみを公開する。
2. **公式プロトコル型の共有（Single Source of Truth）**: `@earendil-works/pi-coding-agent` が公式にエクスポートする型（`RpcCommand`, `RpcResponse`, `JsonAgentSessionEvent`, `RpcExtensionUIRequest`, `RpcExtensionUIResponse`, `RpcSessionState`, `RpcSlashCommand`）を `src/shared/` で再エクスポートし、Electron IPC チャネル契約および GUI 固有ドメイン型（Diff、承認状態等）と統合することで Main / Preload / Renderer 間の型不整合を防ぐ。
3. **Mock Agent 駆動開発と同梱ガード Extension**: API キー未設定環境や CI E2E テストでも全 UI・Extension UI 承認ダイアログ・Diff・ストリーミングを検証できるよう、`pi --mode rpc` の 4 系統レコード仕様に完全準拠した Mock Agent を用意する。また、実機での Human-in-the-loop（ツール実行承認）を実現するガード用 Pi Extension をアプリに同梱し、`--extension` で自動ロードする。

---

## 2. ディレクトリ・モジュール構成

```text
pi-coding-agent-gui/
├── package.json
├── electron.vite.config.ts
├── electron-builder.yml
├── tailwind.config.ts
├── tsconfig.json
├── resources/
│   └── extensions/
│       └── gui-approval-guard.ts   # 同梱 Pi Extension: tool_call フック + ctx.ui.confirm/select 承認ガード
├── src/
│   ├── shared/                     # Main / Preload / Renderer 共有型・定数
│   │   ├── rpc-types.ts            # Pi 公式 RPC 型 (RpcCommand/RpcResponse/JsonAgentSessionEvent/ExtensionUI) の再公開と型ガード
│   │   ├── ipc-channels.ts         # Electron IPC チャネル名とペイロード契約
│   │   └── domain-types.ts         # SessionSummary, FileNode, ToolCallItem, DiffFile, DiffHunk, ExtensionConfig, AppSettings
│   ├── main/                       # Electron Main プロセス
│   │   ├── index.ts                # アプリライフサイクル、BrowserWindow 生成、終了時 Graceful Shutdown
│   │   ├── security.ts             # CSP、ワークスペース境界チェック、パストラバーサル防止
│   │   ├── rpc/
│   │   │   ├── jsonl-stream.ts     # Strict JSONL (LF '\n' 専用・readline 不使用) ストリームリーダー/ライター・バックプレッシャー制御
│   │   │   ├── rpc-client.ts       # Pi RPC クライアント (id 相関・Session Event 配信・Extension UI 双方向仲介・agent_settled 待機)
│   │   │   └── agent-supervisor.ts # pi --mode rpc 子プロセス起動 (cwd/オプション管理)・stdin EOF/SIGTERM 終了・stderr 監視・再起動
│   │   ├── fs/
│   │   │   ├── file-tree-service.ts# ディレクトリ走査、chokidar 監視、.gitignore フィルタ
│   │   │   ├── file-io-service.ts  # UTF-8 読み書き、CRLF/LF 検出・保持
│   │   │   ├── diff-service.ts     # ツール実行前後のスナップショット保持、Git 差分統合、ファイル/ハンク単位の Accept/Revert
│   │   │   └── git-service.ts      # 現在ブランチ取得・ステータス補助
│   │   ├── sessions/
│   │   │   └── session-service.ts  # ~/.pi/agent/sessions/ (または --session-dir) の .jsonl 一覧取得 (SessionManager.list)・削除・エクスポート補助
│   │   ├── config/
│   │   │   ├── settings-store.ts   # GUI アプリ設定（シェル設定、Pi CLI パス、HITL ルール、自動再起動等）の永続化
│   │   │   └── pi-config-service.ts# Pi 本体の settings.json / mcp.json 読み書きおよび `pi mcp` / `pi list` CLI 連携
│   │   └── ipc-handlers.ts         # Renderer からの invoke 受付と Session Event / Extension UI リクエストの転送
│   ├── preload/
│   │   └── index.ts                # contextBridge による window.piApi 公開
│   └── renderer/
│       ├── main.tsx
│       ├── App.tsx
│       ├── stores/                 # Zustand ストア群
│       │   ├── layout-store.ts     # 3ペイン幅、左ペイン上下比率、アクティブタブ（localStorage 永続化）
│       │   ├── workspace-store.ts  # 作業ディレクトリ、ファイルツリー、検索クエリ、.gitignore 表示切替
│       │   ├── session-store.ts    # セッション一覧、ツリー/フォーク状態、作成/切替/フォーク/クローン/削除/リネーム/エクスポート
│       │   ├── chat-store.ts       # メッセージ履歴、contentIndex 別ストリーミング再構築バッファ、steer/followUp キュー、実行状態
│       │   ├── inspector-store.ts  # Tool Calls、Extension UI ダイアログ/ウィジェット/通知、Diff、Status メトリクス、Extensions/stderr ログ
│       │   └── settings-store.ts   # モデル/Thinking 選択、シェル設定、自動コンパクション/リトライ設定、接続ステータス
│       ├── components/
│       │   ├── layout/             # HeaderBar, SplitPaneLayout, ExtensionStatusBar, ExtensionWidgetArea
│       │   ├── left-pane/          # FileTreePanel, FileTreeNode, SessionListPanel, SessionTreeModal
│       │   ├── center-pane/        # ChatHistory, MessageItem, ThinkingBlock, MarkdownRenderer, CodeBlock,
│       │   │                       # InlineToolBadge, QueueBanner, PromptComposer, MentionPopover, SlashCommandPopover
│       │   ├── right-pane/         # InspectorTabs, ToolCallsTab, ApprovalBanner,
│       │   │                       # DiffTab, MonacoDiffViewer, StatusTab, ExtensionsTab
│       │   └── modals/             # ExtensionUIDialogModal (select/confirm/input/editor), SettingsModal, ExportSessionModal, ProcessCrashDialog
│       └── utils/
│           ├── path-utils.ts       # 表示用・メンション用パス整形
│           └── export-utils.ts     # セッション履歴の Markdown / JSON 変換（HTML は RPC export_html 利用）
├── mock-agent/                     # 開発・E2E テスト用 Mock Pi Coding Agent (`--mode rpc` 互換)
│   └── mock-pi-agent.ts
└── tests/
    ├── unit/                       # Strict JSONL フレーミング (U+2028/U+2029 耐性)、message_update 再構築、ハンク Revert、CRLF 保持テスト
    ├── integration/                # Main + Mock Agent (およびガード Extension) 結合テスト
    └── e2e/                        # Playwright による 3ペイン UI 結合テスト
```

---

## 3. 主要アーキテクチャ設計詳細

### 3.1 Strict JSONL RPC 通信・4系統レコードルーティング設計（SPEC セクション 5 準拠）

Pi Coding Agent の RPC モード（`pi --mode rpc`）は JSON-RPC 2.0 ではなく、4 系統の JSON レコードによる独自の Strict JSONL プロトコルを採用しているため、公式実装（`jsonl.ts` / `rpc-mode.ts` / `rpc-client.ts`）に厳密に準拠する。

1. **Strict JSONL フレーミングと I/O 制御 (`jsonl-stream.ts`)**:
   * **LF (`\n`) 専用パーサ（`readline` 禁止）**: Node.js 標準の `readline` は JSON 文字列内に正当に含まれうる `U+2028` / `U+2029` でも行分割して JSON パース破壊を起こすため使用しない。`StringDecoder("utf8")` を用い、`\n` のみで行を切り出し末尾の `\r` のみを除去する。
   * **バックプレッシャーと `stderr` 分離**: パイプバッファ飽和による Pi プロセスのストールを防ぐため `stdout` を常時読み取り続け、`stdin.write()` が `false` を返した場合は `drain` イベントを待機する。診断出力やログはすべて `stderr` に出るため、`stderr` はプロトコルパーサに通さず診断ログストアへ送る。
2. **4系統レコードのルーティング (`rpc-client.ts`)**:
   * **Command (`stdin`: GUI → Pi)**: `{"id": "req-N", "type": "<command>", ...}` を送信し、`pendingCommands` Map に Promise を登録する。
   * **Response (`stdout`: Pi → GUI, `record.type === "response"`)**:
     * `record.id` に一致する `pendingCommands` を解決（`success: true` なら `data` を返し、`success: false` なら `error` で Reject）。
     * `id` なしの `{"command": "parse", "success": false}` はフレーム異常として診断ログへ記録する。
     * `prompt` コマンドの `response` はプロンプト受理（`data.disposition`: `"started" | "queued" | "handled"`）のみを意味する。`"handled"` 以外では後続のイベントストリームで `agent_settled` まで実行状態を追跡する。
   * **Extension UI Sub-protocol (`stdout` ⇔ `stdin`, `record.type === "extension_ui_request"`)**:
     * **ダイアログ系 (`select`, `confirm`, `input`, `editor`)**: リクエストの `id` とペイロード（および任意の `timeout`）を保留キューに登録して Renderer へ通知する。ユーザー応答時に `{"type": "extension_ui_response", "id": ..., "value" | "confirmed" | "cancelled": true}` を `stdin` へ書き込む（この応答に対して通常の `response` レコードは返らない）。`timeout` 経過時は Pi 側で自動解決されるため、GUI 側のダイアログも自動クローズする。
     * **Fire-and-forget 系 (`notify`, `setStatus`, `setWidget`, `setTitle`, `set_editor_text`)**: 応答を返さず、Renderer のトースト通知・フッタステータス・エディタ上下ウィジェット・ウィンドウタイトル・入力欄テキストへ即時反映する。
   * **Session Event & RPC 固有イベント (`stdout`: Pi → GUI)**:
     * `message_start` / `message_update` / `message_end`: ワイヤー上の `message_update` は累積スナップショット（`partial`）を持たない delta-only 形式であるため、`contentIndex` をキーに `text_*`, `thinking_*`, `toolcall_*` の差分を Renderer（またはストリームアグリゲータ）で再構築し、`message_end.message` 到着時に確定オブジェクトで置換する。同時に `message_update.usage` でリアルタイムのトークン・コスト表示を更新する。
     * `tool_execution_start` / `tool_execution_update` / `tool_execution_end`: `toolCallId` で相関させ、右ペイン「Tool Calls」の状態・途中出力・`durationMs`・`isError` を更新するとともに、`edit` / `write` / `bash` 実行前後の Diff スナップショット更新をトリガーする。
     * `agent_start` / `turn_start` / `turn_end` / `agent_end` / `agent_settled`: `agent_end` の後も自動リトライ・`overflow` コンパクション・`steer` / `follow_up` キュー処理が継続しうるため、ターン全体の完了判定には必ず **`agent_settled`** を使用する。
     * `queue_update`, `compaction_start/end`, `auto_retry_start/end`, `summarization_retry_*`, `session_info_changed`, `thinking_level_changed`, `entry_appended`, `bash_execution_update` (`id` 付き), `extension_error` を各ストアへ配信する。
3. **中断・キュー操作と Graceful Shutdown**:
   * ユーザーの停止（Abort / Esc）操作時は、`clear_queue` を先に送信して未処理の `steer` / `follow_up` メッセージを回収（必要に応じ入力欄へ復元）してから `abort` を送信する。
   * アプリ終了時やワークスペース切替時は、`stdin.end()`（EOF）または `SIGTERM` を送って Pi の `dispose()` 完了を待ち、猶予時間（例: 5 秒）を超過した場合のみ強制終了する。拡張機能の `ctx.shutdown()` による正常終了も検知してハンドリングする。

### 3.2 セキュリティ・HITL 承認ガード設計（SPEC セクション 5.5 / 7 準拠）

* `BrowserWindow` 設定：`nodeIntegration: false`、`contextIsolation: true`、`sandbox: true`（Preload が純粋な IPC ブリッジのみを行う構成を維持）。
* **同梱ガード Extension によるツール実行承認 (`resources/extensions/gui-approval-guard.ts`)**:
  * Pi 本体の RPC には単体の `tool.approve` コマンドは存在しないため、`pi --mode rpc --extension <guard-path>` としてガード用 Extension をロードする。
  * Extension 内で `pi.on("tool_call", async (event, ctx) => { ... })` を登録し、以下の条件に該当する場合に `ctx.ui.confirm()` または `ctx.ui.select()` を呼び出す：
    1. GUI 設定で「常に承認を要求（HITL モード ON）」が有効な場合の `bash` / `write` / `edit` 呼び出し。
    2. ワークスペースルート外への `write` / `edit` アクセス、または危険パターン（`rm -rf`, `git reset --hard`, 外部送信コマンド等）を含む `bash` 呼び出し（これらは常時承認必須）。
  * これにより RPC 上に `extension_ui_request` が送出され、GUI の右ペイン「Tool Calls」承認バナーまたは確認ダイアログからユーザーが「許可 / 拒否」を選択すると `extension_ui_response` が返る。拒否時は `{ block: true, reason: "ユーザーにより拒否されました" }` を返してツール実行を確実にブロックする。
* **Main プロセス側のパス境界検証 (`security.ts`)**:
  * GUI からのファイルプレビュー、コードブロック直接適用、Diff Revert 操作時は、`path.resolve` および `fs.realpath` 後にワークスペース配下であることを検証する。
* **外部リンク・CSP**: `shell.openExternal` は `https:`/`http:` スキームのみ許可し、Renderer の HTML に厳格な Content-Security-Policy を設定する。

### 3.3 Diff トラッキング・クロスプラットフォーム設計（SPEC セクション 5.5 / 6 準拠）

* **Main プロセス主導の Diff 管理 (`diff-service.ts`)**:
  * Pi の組み込みツール（`edit`, `write`, `bash`）は作業ディレクトリのファイルを直接書き換えるため、Main プロセスで以下を組み合わせて変更差分を追跡する：
    1. セッション開始時またはターン開始時の Git ベースライン（非 Git 環境では対象ファイルの変更前キャッシュ）と、`tool_execution_start`（`edit` / `write` の対象 `path` 事前バックアップ）および `tool_execution_end`（`edit` ツールの `result.details` 差分情報＋実ファイル再読込）の統合。
    2. ファイル単位・ハンク単位の「承認（Accept: 現在の変更をベースラインとして確定）」「破棄（Revert: 変更前スナップショットまたは逆パッチの適用）」を Main プロセスの `file-io-service.ts` で実行する。
* **パス処理**: Pi 子プロセスは対象ワークスペースを `cwd` として起動し、`switch_session`、`export_html`、`--session-dir`、`--extension` 等には `path` モジュールで解決した実行 OS ネイティブの絶対パスを渡す。UI 上の `@` ファイルメンションは `cwd` からの相対 POSIX パス（`@src/foo.ts`）に正規化する。
* **改行コード (CRLF / LF) 保持**: ファイル読み込み時に既存の改行コード（`\r\n` / `\n`）を検出し、コードブロック直接適用やハンク Revert 時に元の改行コードを維持して UTF-8 で書き込む。
* **シェル設定**:
  * Windows: PowerShell (`pwsh` / `powershell.exe`)、`cmd.exe`、Git Bash 検出に対応し、Pi のシェル設定・環境変数と連携可能にする。
  * Linux: `process.env.SHELL`（フォールバック `/bin/bash`）。

---

## 4. フェーズ別実装計画

### Phase 0: プロジェクト基盤・開発環境・Mock Agent 構築
* **目的**: ビルド・型チェック・テスト・UI 開発が即座に回せる土台を作る。
* **タスク**:
  1. `package.json`、TypeScript 設定、`electron-vite`、Tailwind CSS、ESLint/Prettier、Vitest のセットアップ、および `@earendil-works/pi-coding-agent` 等の型依存関係導入。
  2. `src/shared/` に SPEC セクション 5 準拠の型定義（`rpc-types.ts`, `ipc-channels.ts`, `domain-types.ts`）を作成。
  3. `mock-agent/mock-pi-agent.ts` を実装（`pi --mode rpc` と同じ Strict JSONL で `get_state`, `get_available_models`, `get_available_thinking_levels`, `get_commands`, `prompt`, `steer`, `follow_up`, `abort`, `clear_queue`, `new_session`, `switch_session`, `set_session_name`, `get_session_stats`, `get_messages`, `get_tree`, `fork`, `clone`, `compact`, `bash` 等に応答し、`agent_start` → `message_update` (`text_delta`/`thinking_delta`/`toolcall_*`) → `tool_execution_*` → `extension_ui_request` → `agent_settled` をシミュレート）。
* **完了条件**: `npm run dev` で空の Electron ウィンドウが起動し、Mock Agent 単体が stdio の Strict JSONL で全主要コマンドとイベントシーケンスをやり取りできる。

### Phase 1: Main プロセス基盤・Strict JSONL RPC クライアント・ガード Extension
* **目的**: Electron Main ⇔ Preload ⇔ Renderer の安全な IPC と `pi --mode rpc` プロセス管理・承認ガードを完成させる。
* **タスク**:
  1. `BrowserWindow` を `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` で生成し、`preload/index.ts` に型安全な `window.piApi` を実装。
  2. `jsonl-stream.ts`（LF 専用分割・`U+2028`/`U+2029` 耐性・バックプレッシャー対応）と `rpc-client.ts`（Command `id` 相関、Session Event 購読、`extension_ui_request` / `extension_ui_response` 仲介、`agent_settled` 待機）を実装。
  3. `resources/extensions/gui-approval-guard.ts` を実装（`tool_call` フックによる破壊的操作/ワークスペース外書き込みの検知と `ctx.ui.confirm()` 呼び出し）。
  4. `agent-supervisor.ts` を実装（指定 `cwd` および `--mode rpc --extension ...` での Pi 起動、`get_state` による初期同期、`stdin` EOF / `SIGTERM` による Graceful Shutdown、`stderr` ログ収集、異常終了検知と再起動）。
  5. `ipc-handlers.ts` にて RPC コマンド群・Session Event・Extension UI 双方向通信をブリッジ。
* **完了条件**: Vitest 結合テストで Main プロセスが Mock Agent（および実 `pi --mode rpc`）を起動・初期状態取得・ストリーミング受信・Extension UI 承認応答・中断・Graceful Shutdown・クラッシュ再起動できる。

### Phase 2: 3ペイン UI シェル・ヘッダーバー・レイアウト永続化
* **目的**: SPEC セクション 3 の 3 カラム構成と永続化可能なリサイズ UI を構築する。
* **タスク**:
  1. `layout-store.ts` 実装（左/中央/右ペイン幅、左ペイン上下分割比率、右ペイン選択タブを `localStorage` に保存・復元）。
  2. `SplitPaneLayout`（ドラッグリサイズ可能な水平 3 ペイン＋左ペイン垂直 2 分割、最小幅・折りたたみガード付き）および `ExtensionStatusBar`（`setStatus` 表示）。
  3. `HeaderBar` 実装：
     * プロジェクト（ワークスペース）パス選択ダイアログ連携（選択時に既存 Pi プロセスを Graceful Shutdown し、新 `cwd` で `pi --mode rpc` を再起動してツリー/セッション一覧を更新）。
     * LLM モデル選択ドロップダウン（`get_available_models` / `set_model`）および Thinking レベル切替（`get_available_thinking_levels` / `set_thinking_level`）。
     * 設定ボタン（モーダル起動：シェル環境、Pi CLI パス、HITL 承認ポリシー、自動コンパクション `set_auto_compaction`、自動リトライ `set_auto_retry`、自動再起動等）。
     * RPC / Agent プロセスステータスインジケータ（Connected / Streaming / Compacting / Disconnected / Crashed + 再起動ボタン）。
* **完了条件**: リサイズ状態がリロード後も保持され、ワークスペース切替・モデル/Thinking 切替・プロセス状態表示が動作する。

### Phase 3: 左ペイン（ファイルツリー & セッション一覧）
* **目的**: コンテキスト選択・ファイル監視・セッション管理を実装する（SPEC 4.1 / 5.5）。
* **タスク**:
  1. **上段・ファイルツリー (`file-tree-service.ts`, `FileTreePanel`)**:
     * 遅延展開可能なツリー取得と `chokidar` によるリアルタイム更新（作成・削除・リネーム）。
     * `.gitignore` パーサ連携（グレーアウト表示 / 非表示のトグル切替）。
     * ファイル名インクリメンタルサーチ・フィルタリング。
     * ファイルクリック動作：プロンプト入力欄への `@relative/path` 追加、または右ペイン/プレビュー表示。
  2. **下段・セッション一覧 (`session-service.ts`, `SessionListPanel`)**:
     * Main プロセスで `SessionManager.list(cwd, sessionDir)`（またはセッションディレクトリの `.jsonl` 走査）を用いて保存済みセッション一覧を取得し、`get_state` のアクティブセッション情報と統合表示。
     * `+ New Session`（RPC `new_session`）、セッション切替（RPC `switch_session` + `get_messages` / `get_session_stats` 再同期）、複製（RPC `clone`）、削除（対象 `.jsonl` ファイル削除；アクティブセッション削除時は `new_session` へ遷移）を実装。
     * セッション名のインライン編集（RPC `set_session_name` および `session_info_changed` イベント同期）。
     * エクスポート機能（RPC `export_html` による HTML 出力、および `get_messages` / `get_entries` からの Markdown / JSON エクスポート）。
* **完了条件**: ファイル変更が即座にツリーに反映され、セッションの作成・切替・クローン・リネーム・削除・HTML/Markdown/JSON エクスポートが完結する。

### Phase 4: 中央ペイン（AI チャット履歴 & プロンプト入力）
* **目的**: リアルタイムな対話体験、キュー制御、ブランチ分岐を実装する（SPEC 4.2 / 5.2 / 5.3）。
* **タスク**:
  1. **チャット履歴表示 (`ChatHistory`, `MarkdownRenderer`)**:
     * `message_start` / `message_update`（`contentIndex` ごとの `text_delta`, `thinking_delta`, `toolcall_*` 再構築） / `message_end` によるストリーミング描画と折りたたみ可能な Thinking 表示、自動スクロール制御。
     * リッチ Markdown（見出し、リスト、テーブル、KaTeX 数式）およびシンタックスハイライト付きコードブロック（コピーボタン、対象ファイル指定による「ファイルへ直接適用」ボタン＋CRLF 保持書き込み）。
     * インライン Tool Call バッジ（クリックで右ペインを `Tool Calls` タブへ切替し該当 `toolCallId` へスクロール・ハイライト）。
     * メッセージの「再生成（Regenerate）」およびユーザーメッセージの「編集して再送信（Edit & Resubmit）」：`get_fork_messages` / `get_entries` の `entryId` を用いて RPC `fork` を呼び出し（分岐元テキスト取得＋新ブランチ遷移）、再送信または入力欄へのセットを行う（あわせて `get_tree` によるツリー履歴参照にも対応）。
  2. **プロンプト入力エリア・ウィジェット・キュー制御 (`PromptComposer`, `ExtensionWidgetArea`)**:
     * マルチライン入力（`Ctrl+Enter` / `Cmd+Enter` で送信、`Shift+Enter` で改行）、画像添付（Base64 `ImageContent` 変換による `prompt` の `images` 送信）、および `set_editor_text` / `setWidget`（エディタ上下ウィジェット）対応。
     * `@` トリガーのファイルメンション補完（`workspace-store` のファイルインデックスと連動）。
     * `/` トリガーのスラッシュコマンド補完（RPC `get_commands` で動的に取得した拡張コマンド・プロンプトテンプレート・`/skill:name` スキルと、GUI アクション `/compact`, `/new` 等を統合表示）。
     * エージェント実行中の送信モード切替：実行中の追加入力は `steer`（現在のツール実行後に割り込み）または `follow_up`（完了後に実行）として送信でき、`queue_update` イベントで待機中キューを表示・`clear_queue` で取り消し可能にする。
     * 「停止（Abort）」ボタン（`clear_queue` → `abort` 送信、リトライ待機中は `abort_retry`、直接 Bash 実行中は `abort_bash` も連携）。
* **完了条件**: ストリーミング応答（テキスト・Thinking・Tool Call）と停止・`steer`/`follow_up` キュー・`fork` による編集再送信・`@` ファイル補完・`get_commands` スラッシュコマンド補完が動作する。

### Phase 5: 右ペイン（4つのインスペクタタブ & Extension UI ダイアログ）
* **目的**: 透明性・コードレビュー・メトリクス・拡張機能管理を実装する（SPEC 4.3 / 5.4 / 5.5）。
* **タスク**:
  1. **タブ 1: Tool Calls & Extension UI 承認 (`ToolCallsTab`, `ExtensionUIDialogModal`)**:
     * `tool_execution_start` / `tool_execution_update` / `tool_execution_end` による実行履歴の時系列リスト（実行中スピナー / 成功 / `isError` 失敗アイコン、`toolName`、`durationMs`）。
     * アコーディオン展開による入力パラメータ（`args` JSON）と途中/最終出力（`partialResult` / `result`）の表示。
     * `extension_ui_request` 受信時の UI 連携：ガード Extension 等からの `confirm` / `select` 承認要求を Tool Calls タブ上部の承認バナーおよびモーダルに表示し、「許可 / 拒否（または選択肢・キャンセル）」操作で `extension_ui_response` を返送する。汎用の `input` / `editor` ダイアログおよび `notify` トースト通知も処理する。
  2. **タブ 2: Diff (`diff-service.ts`, `DiffTab`, `MonacoDiffViewer`)**:
     * Main プロセスの `diff-service.ts` が検知したセッション内変更ファイル一覧（Modified / Added / Deleted バッジ付き）。
     * `@monaco-editor/react` の `DiffEditor` による Side-by-Side / Inline 切替表示。
     * ファイル単位およびハンク単位の「承認（Accept: ベースライン更新）」「破棄（Revert: スナップショット/逆パッチによるロールバック）」操作。
  3. **タブ 3: Status (`StatusTab`)**:
     * ストリーミング中の `message_update.usage` と、ターン完了時（`agent_settled` / `turn_end`）および手動更新時の `get_session_stats` / `get_state` を統合したトークン使用量表示（Input / Output / Cache Read / Cache Write / Total と直近ターン内訳）。
     * `contextUsage`（`tokens`, `contextWindow`, `percent`）に基づくコンテキストウィンドウ使用率プログレスバー（コンパクション直後の `null` 状態表示や手動 `compact` 実行ボタン、`compaction_start/end` インジケータを含む）。
     * 累計推定コスト（USD）および環境情報（使用中の `provider/modelId`、`thinkingLevel`、作業ディレクトリ `cwd`、Git ブランチ名、RPC プロセス接続ステータス）。
  4. **タブ 4: Extensions (`pi-config-service.ts`, `ExtensionsTab`)**:
     * Pi の設定ファイル（グローバル `~/.pi/agent/settings.json` / プロジェクト `.pi/settings.json` および `~/.pi/agent/mcp.json` / `.pi/mcp.json`）と `pi mcp list` / `pi list` を読み取り、拡張機能・パッケージ・MCP サーバーの一覧と有効/無効トグルを表示。
     * `get_commands` から取得した各拡張機能・スキル提供コマンド一覧の表示。
     * 新規拡張機能・MCP サーバー追加フォーム（設定ファイル更新または `pi mcp add` 実行後、プロセス再起動またはセッション再読み込みで反映）。
     * `extension_error` イベントおよび子プロセス `stderr` 出力をソースとした診断ログビューア（検索・フィルタ・クリア機能）。
* **完了条件**: 4 タブすべてが実イベント・RPC コマンド・Main サービスと連動し、Monaco Diff（ファイル/ハンク Revert）と Extension UI 承認フローが正常動作する。

### Phase 6: クロスプラットフォーム対応強化 & パッケージング
* **目的**: Windows / Linux 双方での安定動作と配布パッケージ生成を実現する（SPEC セクション 6）。
* **タスク**:
  1. パス処理監査（Windows `\` と Linux `/` の正規化、`pi.ps1` / `pi.cmd` / `pi` バイナリ解決、`--extension` 同梱パスの `asarUnpack` 対応）。
  2. シェル設定 UI と Main プロセスでの環境解決テスト（Windows: PowerShell / cmd.exe / Git Bash、Linux: `$SHELL`）。
  3. CRLF / LF 改行コード保持の単体・結合テスト。
  4. `electron-builder.yml` 作成（Windows: NSIS `.exe` x64/arm64、Linux: `.AppImage`, `.deb`, `.rpm`、Monaco Editor アセットおよび `resources/extensions/gui-approval-guard.ts` の `extraResources` 同梱確認）。
* **完了条件**: Windows / Linux 向けビルドコマンドが通り、パッケージ化されたアプリから同梱ガード Extension 付きで `pi --mode rpc` に接続できる。

### Phase 7: 総合検証・セキュリティ監査・拡張性準備
* **目的**: 品質担保と SPEC セクション 8 のロードマップへの拡張余地確保。
* **タスク**:
  1. **E2E テストスイート（Playwright + Electron + Mock Agent）**: ワークスペース選択 → `@` メンション送信 → `message_update` ストリーミング → `extension_ui_request` (`confirm`) 許可 → Diff 確認/ハンク Revert → `get_session_stats` Status 更新 → `export_html` / Markdown セッションエクスポートの一連フローを自動化。
  2. **セキュリティチェック**: `nodeIntegration: false`, `contextIsolation: true`, パストラバーサル拒否、ガード Extension による未承認の危険コマンド/外部書き込みブロックの検証。
  3. **ロードマップ対応設計確認**: ウィンドウ単位の `AgentSupervisor` 分離（将来のマルチウィンドウ対応）、テーマトークン CSS 変数化（将来のライト/ダーク/ハイコントラスト対応）、下部または右ペイン拡張スロット（将来の `xterm.js` 内蔵や `bash` RPC コマンド連携）がクリーンに保たれているか確認。

---

## 5. SPEC.md 要件と Pi 公式仕様の対応マトリクス

`SPEC.md` セクション 4 の全 GUI 機能は、Pi Coding Agent（v1.10+）の公式 RPC コマンド・イベント・SDK・Main プロセスサービスと以下のように対応づけて実装する。

| GUI 機能 (SPEC §3〜§4) | 実装方式（公式 RPC / SDK / Main プロセス連携） |
| :--- | :--- |
| 作業ディレクトリ指定 (`§3`) | `pi --mode rpc` 子プロセス起動時の `cwd` オプションで指定（切替時は Graceful Shutdown → 新 `cwd` で再起動） |
| モデル・Thinking 切替 (`§3`) | RPC `get_available_models`, `set_model`, `cycle_model`, `get_available_thinking_levels`, `set_thinking_level` |
| セッション一覧・削除 (`§4.1.2`) | Main プロセスで `SessionManager.list(cwd, sessionDir)` による `.jsonl` 走査とファイル削除 |
| セッション作成・切替・複製 (`§4.1.2`) | RPC `new_session`, `switch_session` (`sessionPath`), `clone` |
| セッション名称変更 (`§4.1.2`) | RPC `set_session_name` + `session_info_changed` イベント購読 |
| セッションエクスポート (`§4.1.2`) | HTML: RPC `export_html` / Markdown・JSON: `get_messages`・`get_entries` データから GUI/Main で生成 |
| ストリーミング応答・Thinking (`§4.2`) | `message_start` / `message_update` (`text_*`, `thinking_*`, `toolcall_*` delta-only 再構築) / `message_end` / `agent_settled` |
| 再生成 / 編集して再送信 (`§4.2`) | RPC `get_fork_messages` / `get_entries` で対象 `entryId` を特定し、`fork` で新ブランチへ分岐後に `prompt` 送信 |
| スラッシュコマンド補完 (`§4.2`) | RPC `get_commands`（拡張コマンド・プロンプトテンプレート・`skill:*`）＋ GUI 組み込み操作（`compact`, `new_session` 等） |
| 実行中の割り込み・停止 (`§4.2`) | 割り込み: `steer` / 予約: `follow_up` / 停止: `clear_queue` → `abort`（および `abort_retry`, `abort_bash`） |
| Tool Calls 履歴 (`§4.3 タブ1`) | `tool_execution_start` / `tool_execution_update` (`partialResult`) / `tool_execution_end` (`result`, `isError`, `durationMs`) |
| ツール実行承認 HITL (`§4.3 タブ1`, `§7`) | 同梱 `gui-approval-guard.ts` Extension (`tool_call` フック → `ctx.ui.confirm/select`) + `extension_ui_request` / `extension_ui_response` |
| ファイル・ハンク単位 Diff / Revert (`§4.3 タブ2`) | Main プロセス `diff-service.ts` によるツール実行前後スナップショット & Git 差分計算 + ハンクパッチ適用/ロールバック |
| トークン・コスト・コンテキスト率 (`§4.3 タブ3`) | ストリーミング中 `message_update.usage` + 確定時 `get_session_stats` (`tokens`, `cost`, `contextUsage`) & `get_state` |
| 拡張機能・MCP 管理・ログ (`§4.3 タブ4`) | `settings.json` / `mcp.json` 読み書き & `pi mcp` CLI 連携 + `get_commands` + `extension_error` イベント & `stderr` ログ |

---

## 6. 想定リスクと対策

| リスク | 影響 | 対策 |
| :--- | :--- | :--- |
| Node.js `readline` 使用による `U+2028` / `U+2029` 行分割バグ | JSON パース失敗・大きなコードブロック受信時の通信破壊 | `readline` を一切使用せず、`StringDecoder("utf8")` で `\n` のみを境界とする Strict JSONL リーダー（`jsonl-stream.ts`）を実装し単体テストで検証 |
| `stdout` 読み取り遅延によるバックプレッシャー停止 | 大量出力時に Pi 子プロセスがストール | `stdout` を非同期待ちなしで常時消費し、Renderer への IPC 転送は高頻度 `message_update` / `tool_execution_update` を `requestAnimationFrame` または 16〜32ms 単位でバッチング |
| `extension_ui_request` ダイアログのタイムアウト競合 | Pi 側で `timeout` 自動解決後に古いダイアログが GUI に残る | リクエストに含まれる `timeout` (ms) に合わせて GUI 側でもカウントダウン表示・自動クローズを行い、二重送信を防止 |
| パッケージ化後の同梱ガード Extension パス解決失敗 | `asar` アーカイブ内の `.ts` を Pi 子プロセスが読めない | `electron-builder` の `extraResources`（または `asarUnpack`）に `gui-approval-guard.ts` を配置し、実ファイルパスを `--extension` に渡す |
| 大規模リポジトリでの `chokidar` 負荷 | CPU/メモリ高騰、UI フリーズ | `.git`, `node_modules`, `dist` 等をデフォルト除外し、ツリー更新をデバウンス・仮想スクロール化 |
| Electron + Vite 環境での Monaco Worker 読み込み失敗 | Diff / プレビュー画面の動作不良 | `monaco-editor` の Web Worker をローカルバンドルし CSP (`worker-src 'self' blob:`) と整合させる |
| Windows での `pi` コマンド起動差異 (`pi.cmd` / `pi.ps1`) | `spawn("pi")` が `ENOENT` や `EINVAL` で失敗 | Windows 環境では `npm root -g` 配下の `@earendil-works/pi-coding-agent/dist/bundle/cli.js` を `node` で直接起動するか `cross-spawn` を使用し、終了時の子プロセスリークも防止 |

---

## 7. 全体完了条件 (Definition of Done)

- [ ] [SPEC.md](file:///d:/sources/pi-coding-agent-gui/SPEC.md) セクション 2〜7 の全機能要件が実装され、公式 RPC 仕様とのトレーサビリティに漏れがないこと。
- [ ] Mock Agent および実機 `pi --mode rpc` プロセス双方で主要ユーザーフロー（プロンプト送信、ストリーミング、Thinking、Tool Calls、Extension UI 承認、Diff Revert、Status 更新、セッション切替/フォーク/エクスポート）が動作すること。
- [ ] `nodeIntegration: false` / `contextIsolation: true` / `sandbox: true` / ワークスペース外アクセス制限 / 同梱ガード Extension による承認フローのセキュリティ要件を満たすこと。
- [ ] Strict JSONL パーサ（`U+2028`/`U+2029` 含む）を含む Unit / Integration / E2E テストがすべて通過すること。
- [ ] Windows (`.exe`) および Linux (`.AppImage` / `.deb`) 向けビルドがエラーなく生成できること。
