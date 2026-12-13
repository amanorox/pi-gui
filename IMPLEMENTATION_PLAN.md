# Pi Coding Agent GUI 実装計画書 (IMPLEMENTATION_PLAN.md)

本書は [SPEC.md](file:///d:/sources/pi-coding-agent-gui/SPEC.md) に定義された「Pi Coding Agent GUI」を設計・実装・検証・パッケージングするための具体的な実装計画を定義する。

---

## 1. 実装方針と技術選定

### 1.1 採用技術スタック（SPEC.md 準拠）

| レイヤー | 採用技術 | 選定理由・用途 |
| :--- | :--- | :--- |
| アプリ基盤 | **Electron (最新LTS)** + **electron-vite** | Main / Preload / Renderer の高速な HMR と TypeScript ビルド統合 |
| UI フレームワーク | **React** + **TypeScript** + **Tailwind CSS** | コンポーネント設計の明確化と高速なスタイリング |
| 状態管理 | **Zustand** | スライス分離が容易で、ストリーミングチャンク更新時の再レンダリング制御に優れる |
| エディタ / Diff | **Monaco Editor** (`@monaco-editor/react`) | Side-by-Side / Inline 差分表示およびファイルプレビュー |
| Markdown / 数式 | `react-markdown`, `remark-gfm`, `remark-math`, `rehype-katex`, `shiki` (または `prism-react-renderer`) | リッチ Markdown、テーブル、KaTeX 数式、コードブロックのシンタックスハイライト |
| ファイル監視・除外 | `chokidar`, `ignore` | リアルタイム FS 監視と `.gitignore` パース |
| Git / 環境情報 | `simple-git` または `git` CLI ラッパー | Status タブでのブランチ名取得・差分補助 |
| パッケージング | **electron-builder** | Windows (`NSIS .exe` x64/arm64) / Linux (`.AppImage`, `.deb`, `.rpm`) ビルド |
| テスト | **Vitest** + **React Testing Library** + **Playwright (Electron)** | RPC/状態ロジック単体テスト、UI コンポーネントテスト、E2E 検証 |

### 1.2 設計の基本原則

1. **Main プロセス集約型のセキュリティ境界**: 子プロセス起動・JSON-RPC 通信・FS 操作・シェル環境解決はすべて Main プロセスに閉じ込め、Renderer には `contextBridge` 経由の厳格に型定義された API のみを公開する。
2. **共有型定義（Single Source of Truth）**: JSON-RPC 2.0 スキーマおよび Electron IPC チャネル契約を `src/shared/` に定義し、Main / Preload / Renderer 間の型不整合を防ぐ。
3. **Mock Agent 駆動開発**: 実機 `pi --rpc` バイナリが未接続または開発中のフェーズでも全 UI・承認フロー・Diff・ストリーミングを検証できるよう、同一 NDJSON プロトコルで応答する軽量な Mock Agent を開発・テスト用に用意する。

---

## 2. ディレクトリ・モジュール構成

```text
pi-coding-agent-gui/
├── package.json
├── electron.vite.config.ts
├── electron-builder.yml
├── tailwind.config.ts
├── tsconfig.json
├── src/
│   ├── shared/                     # Main / Preload / Renderer 共有型・定数
│   │   ├── rpc-types.ts            # JSON-RPC 2.0 リクエスト / 通知 / レスポンス型
│   │   ├── ipc-channels.ts         # Electron IPC チャネル名とペイロード契約
│   │   └── domain-types.ts         # Session, FileNode, ToolCall, DiffFile, Extension, Settings
│   ├── main/                       # Electron Main プロセス
│   │   ├── index.ts                # アプリライフサイクル、BrowserWindow 生成
│   │   ├── security.ts             # CSP、ワークスペース境界チェック、パストラバーサル防止
│   │   ├── rpc/
│   │   │   ├── ndjson-transport.ts # stdin/stdout 改行区切り JSON パーサ・フレーミング
│   │   │   ├── rpc-client.ts       # JSON-RPC 2.0 双方向クライアント（Request/Notification/Timeout/Abort）
│   │   │   └── agent-supervisor.ts # pi --rpc 子プロセス起動・stderr 監視・クラッシュ検出・再起動
│   │   ├── fs/
│   │   │   ├── file-tree-service.ts# ディレクトリ走査、chokidar 監視、.gitignore フィルタ
│   │   │   ├── file-io-service.ts  # UTF-8 読み書き、CRLF/LF 検出・保持
│   │   │   └── git-service.ts      # 現在ブランチ取得等
│   │   ├── config/
│   │   │   ├── settings-store.ts   # アプリ設定（シェル設定、テーマ準備等）の永続化
│   │   │   └── extensions-config.ts# 拡張機能・MCP config.json 読み書き
│   │   └── ipc-handlers.ts         # Renderer からの invoke 受付と Agent 通知の転送
│   ├── preload/
│   │   └── index.ts                # contextBridge による window.piApi 公開
│   └── renderer/
│       ├── main.tsx
│       ├── App.tsx
│       ├── stores/                 # Zustand ストア群
│       │   ├── layout-store.ts     # 3ペイン幅、左ペイン上下比率、アクティブタブ（localStorage 永続化）
│       │   ├── workspace-store.ts  # 作業ディレクトリ、ファイルツリー、検索クエリ、.gitignore 表示切替
│       │   ├── session-store.ts    # セッション一覧、アクティブセッション、作成/削除/リネーム/エクスポート
│       │   ├── chat-store.ts       # メッセージ履歴、ストリーミングバッファ、実行中ターン状態
│       │   ├── inspector-store.ts  # Tool Calls、承認待ちキュー、Diff、Status メトリクス、Extensions/Logs
│       │   └── settings-store.ts   # モデル選択、シェル設定、自動再起動設定、接続ステータス
│       ├── components/
│       │   ├── layout/             # HeaderBar, SplitPaneLayout, StatusBanner
│       │   ├── left-pane/          # FileTreePanel, FileTreeNode, SessionListPanel
│       │   ├── center-pane/        # ChatHistory, MessageItem, MarkdownRenderer, CodeBlock,
│       │   │                       # InlineToolBadge, PromptComposer, MentionPopover, SlashCommandPopover
│       │   ├── right-pane/         # InspectorTabs, ToolCallsTab, ApprovalBanner,
│       │   │                       # DiffTab, MonacoDiffViewer, StatusTab, ExtensionsTab
│       │   └── modals/             # SettingsModal, ExportSessionModal, ProcessCrashDialog
│       └── utils/
│           ├── path-utils.ts       # 表示用・メンション用パス整形
│           └── export-utils.ts     # セッションの Markdown / JSON 変換
├── mock-agent/                     # 開発・E2E テスト用 Mock Pi Coding Agent (--rpc 互換)
│   └── mock-pi-agent.ts
└── tests/
    ├── unit/                       # NDJSON フレーミング、RPC タイムアウト、CRLF 保持、ストアテスト
    ├── integration/                # Main + Mock Agent 結合テスト
    └── e2e/                        # Playwright による 3ペイン UI 結合テスト
```

---

## 3. 主要アーキテクチャ設計詳細

### 3.1 JSON-RPC 2.0 (NDJSON) 通信・双方向リクエスト設計

Pi Coding Agent との通信は `stdin`/`stdout` を介した NDJSON（1行1 JSON-RPC メッセージ）で行うため、チャンク分割や双方向呼び出しに耐える実装とする。

1. **NDJSON フレーミング (`ndjson-transport.ts`)**:
   * `stdout` の `data` イベントはバッファに蓄積し、`\n` 単位で行分割して `JSON.parse` する（`\r\n` も許容）。
   * 不完全な末尾行は次チャンクまで保持し、パースエラー行は診断ログ（`agent.log` / `stderr`）へ記録してプロセス全体が落ちないようにする。
2. **双方向メッセージルーティング (`rpc-client.ts`)**:
   * `id` あり・`method` なし → GUI が送った Request に対する **Response**（`pendingRequests` Map を解決・タイムアウト解除）。
   * `id` なし・`method` あり → Agent からの **Notification**（`chat.delta`, `chat.completed`, `tool.started`, `tool.finished`, `diff.updated`, `status.updated`, `agent.log`）として IPC 経由で Renderer へプッシュ。
   * `id` あり・`method` あり → Agent からの **Request**（`tool.requestApproval`）。Main プロセスが承認待ちレコードを保持し、Renderer へ通知。ユーザーの「許可 / 拒否」操作で `tool.approve` または JSON-RPC Response を返し、タイムアウトポリシー（承認待機中は通常 RPC タイムアウト対象外または十分長い猶予）を分離する。
3. **キャンセルとクリーンアップ**:
   * `chat.abort` 送信時、対象 `turnId` に紐づく進行中リクエスト・承認待ち状態をクリーンアップし、UI を即時応答可能状態へ戻す。

### 3.2 セキュリティ・サンドボックス設計（SPEC セクション 7 準拠）

* `BrowserWindow` 設定：`nodeIntegration: false`、`contextIsolation: true`、`sandbox: true`（Preload が純粋な IPC ブリッジのみを行う構成を維持）。
* **パス境界検証 (`security.ts`)**:
  * ファイル読み書き・プレビュー・`diff.apply` / `diff.revert`・直接コード適用時は、`path.resolve` 後にワークスペースルート配下であることを検証する（シンボリックリンク解決 `fs.realpath` 含む）。
  * ワークスペース外への書き込みや破壊的コマンドは、RPC の `tool.requestApproval` 経由の明示的承認なしに実行させない。
* **外部リンク・CSP**: `shell.openExternal` は `https:`/`http:` スキームのみ許可し、Renderer の HTML に厳格な Content-Security-Policy を設定する。

### 3.3 クロスプラットフォーム・改行コード・パス設計（SPEC セクション 6 準拠）

* **パス表現のネゴシエーション**: `initialize` リクエストで `{ workspacePath, clientInfo, pathStyle }` を送信し、Agent 側の返却値に応じて RPC 境界でのパス形式（POSIX `/` 統一または OS ネイティブ）をアダプタ層で変換する。
* **改行コード (CRLF / LF) 保持**: ファイル読み込み時に先頭の改行コード種別（`\r\n` か `\n` か）を検出し、コードブロックの「ファイルへ直接適用」や Diff 適用時に元の改行コードを維持して UTF-8 で書き込む。
* **シェル設定**:
  * Windows: PowerShell (`pwsh` / `powershell.exe`)、`cmd.exe`、Git Bash 自動検出から設定画面で選択可能（デフォルトは PowerShell）。
  * Linux: `process.env.SHELL`（フォールバック `/bin/bash`）。

---

## 4. フェーズ別実装計画

### Phase 0: プロジェクト基盤・開発環境・Mock Agent 構築
* **目的**: ビルド・型チェック・テスト・UI 開発が即座に回せる土台を作る。
* **タスク**:
  1. `package.json`、TypeScript 設定、`electron-vite`、Tailwind CSS、ESLint/Prettier、Vitest のセットアップ。
  2. `src/shared/` に SPEC セクション 5 準拠の型定義（`rpc-types.ts`, `ipc-channels.ts`, `domain-types.ts`）を作成。
  3. `mock-agent/mock-pi-agent.ts` を実装（`initialize`, `session.*`, `chat.send`/`chat.abort`, ストリーミング `chat.delta`, `tool.started`/`tool.finished`, `tool.requestApproval`, `diff.updated`, `status.updated`, `extensions.*` をシミュレート）。
* **完了条件**: `npm run dev` で空の Electron ウィンドウが起動し、Mock Agent 単体が stdio で NDJSON をやり取りできる。

### Phase 1: Main プロセス基盤・RPC クライアント・セキュリティ境界
* **目的**: Electron Main ⇔ Preload ⇔ Renderer の安全な IPC と Pi Agent プロセス管理を完成させる。
* **タスク**:
  1. `BrowserWindow` を `contextIsolation: true`, `nodeIntegration: false` で生成し、`preload/index.ts` に型安全な `window.piApi` を実装。
  2. `ndjson-transport.ts` と `rpc-client.ts` を実装（リクエスト ID 採番、Promise 管理、タイムアウト制御、`chat.abort` 時のクリーンアップ、Agent からの `tool.requestApproval` 応答処理）。
  3. `agent-supervisor.ts` を実装（`pi --rpc` 起動、`stderr` ログ収集、異常終了検知、UI へのステータス通知、手動/自動再起動）。
  4. `ipc-handlers.ts` にて SPEC 5.2 の全メソッド（`initialize`, `session.create/list/load/delete`, `chat.send/abort`, `tool.approve`, `diff.apply/revert`, `extensions.list/toggle`）および SPEC 5.3 の全通知/リクエストをブリッジ。
* **完了条件**: Vitest 結合テストで Main プロセスが Mock Agent を起動・通信・中断・クラッシュ再起動できる。

### Phase 2: 3ペイン UI シェル・ヘッダーバー・レイアウト永続化
* **目的**: SPEC セクション 3 の 3 カラム構成と永続化可能なリサイズ UI を構築する。
* **タスク**:
  1. `layout-store.ts` 実装（左/中央/右ペイン幅、左ペイン上下分割比率、右ペイン選択タブを `localStorage` に保存・復元）。
  2. `SplitPaneLayout`（ドラッグリサイズ可能な水平 3 ペイン＋左ペイン垂直 2 分割、最小幅・折りたたみガード付き）。
  3. `HeaderBar` 実装：
     * プロジェクト（ワークスペース）パス選択ダイアログ連携（選択時に `initialize` 再実行・ツリー/セッション再読込）。
     * LLM モデル選択ドロップダウン。
     * 設定ボタン（モーダル起動：シェル環境・Agent 実行パス・自動再起動等）。
     * RPC / Agent プロセスステータスインジケータ（Connected / Connecting / Disconnected / Crashed + 再起動ボタン）。
* **完了条件**: リサイズ状態がリロード後も保持され、ワークスペース切替とプロセス状態表示が動作する。

### Phase 3: 左ペイン（ファイルツリー & セッション一覧）
* **目的**: コンテキスト選択・ファイル監視・セッション管理を実装する（SPEC 4.1）。
* **タスク**:
  1. **上段・ファイルツリー (`file-tree-service.ts`, `FileTreePanel`)**:
     * 遅延展開可能なツリー取得と `chokidar` によるリアルタイム更新（作成・削除・リネーム）。
     * `.gitignore` パーサ連携（グレーアウト表示 / 非表示のトグル切替）。
     * ファイル名インクリメンタルサーチ・フィルタリング。
     * ファイルクリック動作：プロンプト入力欄への `@relative/path` 追加、または右ペイン/プレビュー表示（修飾キーやコンテキストメニュー・設定で両対応）。
  2. **下段・セッション一覧 (`SessionListPanel`)**:
     * `session.list` で取得・同期し、`+ New Session`（`session.create`）、切替（`session.load`）、削除（`session.delete`）を実装。
     * 各項目にタイトル、最終更新日時、ステータスアイコン（実行中 / 完了 / エラー）を表示。
     * セッション名のインライン編集（手動リネーム）およびエクスポート機能（Markdown / JSON ダウンロード）。
* **完了条件**: ファイル変更が即座にツリーに反映され、セッションの作成・切替・削除・エクスポートが完結する。

### Phase 4: 中央ペイン（AI チャット履歴 & プロンプト入力）
* **目的**: リアルタイムな対話体験とコンテキスト入力補助を実装する（SPEC 4.2）。
* **タスク**:
  1. **チャット履歴表示 (`ChatHistory`, `MarkdownRenderer`)**:
     * `chat.delta` によるストリーミング描画と自動スクロール（ユーザーが上スクロール中は追従抑制）。
     * リッチ Markdown（見出し、リスト、テーブル、KaTeX 数式）。
     * シンタックスハイライト付きコードブロック（コピーボタン、対象ファイル指定による「ファイルへ直接適用」ボタン＋差分確認/CRLF 保持書き込み）。
     * インライン Tool Call バッジ（クリックで右ペインを `Tool Calls` タブへ切替し該当 `toolCallId` へスクロール・ハイライト）。
     * メッセージの「再生成（Regenerate）」およびユーザーメッセージの「編集して再送信（Edit & Resubmit）」。
  2. **プロンプト入力エリア (`PromptComposer`)**:
     * マルチライン入力（`Ctrl+Enter` / `Cmd+Enter` で送信、`Shift+Enter` で改行）。
     * `@` トリガーのファイルメンション補完（`workspace-store` のファイルインデックスと連動、選択で `attachments[]` と本文メンションを紐付け）。
     * `/` トリガーのスラッシュコマンド補完（`/clear`, `/compact`, `/help` 等）。
     * エージェント応答中・ツール実行中の「停止（Abort / Interrupt）」ボタン（`chat.abort` 送信）。
* **完了条件**: ストリーミング応答中に停止でき、`@` ファイル補完・`/` コマンド・Tool Call バッジ連携が動作する。

### Phase 5: 右ペイン（4つのインスペクタタブ）
* **目的**: 透明性・コードレビュー・メトリクス・拡張機能管理を実装する（SPEC 4.3）。
* **タスク**:
  1. **タブ 1: Tool Calls (`ToolCallsTab`)**:
     * 実行履歴の時系列リスト（実行中スピナー / 成功 / 失敗アイコン、ツール名、`durationMs`）。
     * アコーディオン展開による入力パラメータ（Arguments JSON）と出力（Output / Stdout / Stderr）の表示。
     * `tool.requestApproval` 受信時の Human-in-the-loop 承認 UI（コマンド内容・対象パスを明示し、「許可（Approve） / 拒否（Deny）」ボタンで `tool.approve` を返答）。
  2. **タブ 2: Diff (`DiffTab`, `MonacoDiffViewer`)**:
     * `diff.updated` で通知された変更ファイル一覧（Modified / Added / Deleted バッジ付き）。
     * `@monaco-editor/react` の `DiffEditor` による Side-by-Side / Inline 切替表示。
     * ファイル単位およびハンク単位の「承認（Accept / `diff.apply`）」「破棄（Revert / `diff.revert`）」操作（ハンク単位の行範囲指定または `hunkId` 連携を実装）。
  3. **タブ 3: Status (`StatusTab`)**:
     * `status.updated` 受信によるトークン使用量表示（Input / Output / Cache Read / Cache Write の累計と直近ターン内訳）。
     * コンテキストウィンドウ使用率プログレスバー（閾値に応じた色変化）。
     * 推定コスト（USD 等）および環境情報（使用モデル名、作業ディレクトリパス、Git ブランチ名、Agent/RPC 接続状態）。
  4. **タブ 4: Extensions (`ExtensionsTab`)**:
     * `extensions.list` による拡張機能 / MCP サーバー一覧と `extensions.toggle` による ON/OFF 切替。
     * 提供ツール一覧とステータス（Connected / Error）表示。
     * 新規拡張機能・MCP サーバー追加フォーム（`config.json` との同期および RPC 経由の再読み込み）。
     * `agent.log` をソースとした拡張機能・診断ログビューア（レベルフィルタ・検索・クリア機能）。
* **完了条件**: 4 タブすべてが RPC 通知と双方向操作に連動し、Monaco Diff と HITL 承認が正常動作する。

### Phase 6: クロスプラットフォーム対応強化 & パッケージング
* **目的**: Windows / Linux 双方での安定動作と配布パッケージ生成を実現する（SPEC セクション 6）。
* **タスク**:
  1. パス処理監査（POSIX `/` と Windows `\` の相互変換、`initialize` ネゴシエーション結果の適用）。
  2. シェル設定 UI と Main プロセスでの環境解決テスト（Windows: PowerShell / cmd.exe / Git Bash、Linux: `$SHELL`）。
  3. CRLF / LF 改行コード保持の単体・結合テスト。
  4. `electron-builder.yml` 作成（Windows: NSIS `.exe` x64/arm64、Linux: `.AppImage`, `.deb`, `.rpm`、Monaco Editor アセットやアイコンの正しい同梱確認）。
* **完了条件**: Windows / Linux 向けビルドコマンドが通り、生成バイナリで基本起動・RPC 接続が確認できる。

### Phase 7: 総合検証・セキュリティ監査・拡張性準備
* **目的**: 品質担保と SPEC セクション 8 のロードマップへの拡張余地確保。
* **タスク**:
  1. **E2E テストスイート（Playwright + Electron + Mock Agent）**: ワークスペース選択 → `@` メンション送信 → ストリーミング → `tool.requestApproval` 許可 → Diff 確認/適用 → Status 更新 → セッションエクスポートの一連フローを自動化。
  2. **セキュリティチェック**: `nodeIntegration: false`, `contextIsolation: true`, パストラバーサル拒否、承認なし外部コマンド実行不可の検証。
  3. **ロードマップ対応設計確認**: ウィンドウ単位の状態分離（将来のマルチウィンドウ対応）、テーマトークン CSS 変数化（将来のライト/ダーク/ハイコントラスト対応）、右側または下部パネル拡張スロット（将来の `xterm.js` 対応）がクリーンに保たれているか確認。

---

## 5. SPEC.md 要件カバレッジ・仕様確認事項

### 5.1 RPC 仕様の補足・合意事項（Pi Coding Agent 本体との整合点）

`SPEC.md` セクション 4 の GUI 機能とセクション 5.2 の RPC メソッド一覧の間には、Agent 本体の実装仕様に応じて以下を確認・拡張する必要がある（未実装時は GUI 側フォールバックまたは RPC 拡張メソッドとして定義する）：

| GUI 機能 (SPEC §4) | 想定される RPC / 補完方針 |
| :--- | :--- |
| セッション名称変更 (`§4.1.2`) | `session.rename` RPC メソッド、または未対応時はローカルメタデータ保持 |
| セッションエクスポート (`§4.1.2`) | GUI 側でロード済みセッション履歴から Markdown / JSON 生成 |
| 再生成 / 編集再送信 (`§4.2`) | `chat.regenerate` / `chat.edit`、または指定ターンまでのロールバック＋`chat.send` |
| スラッシュコマンド一覧 (`§4.2`) | `/clear`, `/compact`, `/help` 等の標準コマンド定義＋Agent 側の動的取得 |
| モデル切替 (`§3`) | `initialize` / `session.create` 時の指定、および `models.list` / `session.setModel` の有無確認 |
| ハンク単位 Diff 適用/破棄 (`§4.3`) | `diff.apply` / `diff.revert` の `hunkId` 体系（unified diff インデックス等）と、Main 側でのパッチ適用責務の切り分け |
| 新規拡張機能追加と再読込 (`§4.3`) | `config.json` 更新後に `extensions.reload` RPC（またはプロセス再初期化）を呼び出す方針の確認 |

---

## 6. 想定リスクと対策

| リスク | 影響 | 対策 |
| :--- | :--- | :--- |
| `stdout` への非 JSON 出力やチャンク分割 | RPC パース失敗・通信停止 | 厳格な行バッファリングと、非 JSON 行を `agent.log` へ逃がすフォールバック実装 |
| 大規模リポジトリでの `chokidar` 負荷 | CPU/メモリ高騰、UI フリーズ | `.git`, `node_modules`, `dist` 等をデフォルト除外し、ツリー更新をデバウンス・仮想スクロール化 |
| Electron + Vite 環境での Monaco Worker 読み込み失敗 | Diff / プレビュー画面の動作不良 | `monaco-editor` の Web Worker をローカルバンドル（`vite-plugin-monaco-editor` または自前 Worker 解決）し CSP と整合させる |
| `tool.requestApproval` 待機中のタイムアウト | 長考中やユーザー確認中に RPC エラー発生 | Agent→GUI リクエスト待機中の呼び出しには別枠の長時間タイムアウトまたはハートビートを採用 |
| Windows / Linux 間のパス区切り・改行コード差異 | Diff 不一致やファイル適用破損 | `path` モジュール＋ネゴシエーションアダプタ＋ファイル単位 CRLF/LF 保持テストで網羅 |

---

## 7. 全体完了条件 (Definition of Done)

- [ ] `SPEC.md` セクション 2〜7 の全機能要件が実装され、トレーサビリティに漏れがないこと。
- [ ] Mock Agent および実 `pi --rpc` プロセス双方で主要ユーザーフローが動作すること。
- [ ] `nodeIntegration: false` / `contextIsolation: true` / ワークスペース外アクセス制限 / 承認フローのセキュリティ要件を満たすこと。
- [ ] Unit / Integration / E2E テストがすべて通過すること。
- [ ] Windows (`.exe`) および Linux (`.AppImage` / `.deb`) 向けビルドがエラーなく生成できること。
