# Pi Coding Agent GUI 仕様書 (SPEC.md)

## 1. 概要

本ドキュメントは、AIコーディングアシスタント「Pi Coding Agent」のデスクトップGUIアプリケーションの仕様を定義する。
Electronをベースとし、WindowsおよびLinux環境で動作するクロスプラットフォームな統合開発支援環境（3ペイン構成）を提供する。

## 2. システム要件・技術スタック

* **対応OS**: Windows 10/11 (x64, arm64), Linux (Ubuntu, Fedora等の主要ディストリビューション / AppImage, deb, rpm)
* **フレームワーク**: Electron (最新LTS推奨)
* **フロントエンド**: React / TypeScript / Tailwind CSS (または類似のUIライブラリ)
* **状態管理**: Zustand または Redux Toolkit
* **エディタ / Diffビューア**: Monaco Editor (`@monaco-editor/react`)
* **IPC通信**: Electron `contextBridge` を用いたセキュアな非同期通信（Renderer ⇔ Mainプロセス）
* **バックエンド / Agent連携**: Pi Coding Agent（`@earendil-works/pi-coding-agent`）を `pi --mode rpc` で子プロセス起動し、標準入出力（`stdin` / `stdout`）を介した **厳格な JSONL（LF区切りJSON）RPCプロトコル**（または公式 `RpcClient` ラッパー）で通信

## 3. UIレイアウト設計（3ペイン構成）

アプリケーションウィンドウは、リサイズ可能な「左ペイン」「中央ペイン」「右ペイン」の3カラム構成とする。各ペインの境界線はドラッグによって幅を自由に調整でき、状態はローカルストレージ等に保存される。

```
+-------------------------------------------------------------------+
| ヘッダーバー (プロジェクトパス選択 / モデル選択 / 設定 / ステータス) |
+---------------+-------------------------------+-------------------+
| [左ペイン]    | [中央ペイン]                  | [右ペイン]        |
|               |                               |                   |
| ファイルツリー| AIとのチャット履歴            | タブ切替:         |
| (上段)        | (Markdown / コードブロック)   | [1] Tool Calls    |
|               |                               | [2] Diff (差分)   |
| ------------- |                               | [3] Status (状態) |
|               |                               | [4] Extensions    |
| セッション一覧| ----------------------------- |                   |
| (下段)        | プロンプト入力エリア          | (選択タブの内容)  |
+---------------+-------------------------------+-------------------+
```

### 3.1. テーマ・外観設定（ダークテーマ / ライトテーマ）

* アプリケーション全体で **ダークテーマ（デフォルト）** と **ライトテーマ** の2種類をサポートする。
* ヘッダーバーの設定ボタンから開く設定モーダルの「外観・テーマ」セクションにて切り替え可能とし、Agentプロセスの再起動なしで即座に反映される。
* 選択されたテーマは設定ファイル（`pi-gui-settings.json`）に永続化され、起動時のちらつきを防ぐためローカルストレージにもキャッシュする。
* テーマ切替はUI全体の配色（CSSカスタムプロパティおよびTailwind `dark:` バリアント）に加え、Markdownコードブロックのシンタックスハイライト（`prism-react-renderer`）、ファイルプレビューおよびDiffビューア（Monaco Editor）、ならびにElectronのウィンドウ背景色・`nativeTheme` へ同期反映される。

## 4. 各ペインの詳細仕様

### 4.1. 左ペイン（ナビゲーション・コンテキスト管理）

上下2段の分割構成（垂直リサイズ可能）とする。

#### 4.1.1. 上段：ファイルツリー表示

* **機能**:
  * 対象作業ディレクトリのファイル・フォルダ階層をツリー形式で表示。
  * ファイルシステム監視（`chokidar` 等）によるリアルタイムな変更反映（新規作成・削除・リネーム）。
  * `.gitignore` に基づくファイル・ディレクトリのグレーアウトまたは非表示切り替え。
  * ファイルクリック時のアクション：中央ペインの入力欄へのファイルパス/コンテキスト参照追加（`@filename` 形式など）、または右ペインでのプレビュー表示。
  * 検索・フィルタリング機能（ファイル名インクリメンタルサーチ）。

#### 4.1.2. 下段：セッション一覧

* **機能**:
  * 過去のチャットセッションおよび現在アクティブなセッションのリスト表示（Mainプロセス側でセッション保存ディレクトリの `.jsonl` または SDK `SessionManager` から一覧取得し、切り替え・分岐・名称変更等はRPC経由でAgentと同期）。
  * 新規セッション作成ボタン（`+ New Session` / RPC `new_session`）。
  * 各セッション項目の表示情報：セッションタイトル（`set_session_name` による設定名または自動要約）、最終更新日時、ステータスアイコン（実行中・完了・エラー）。
  * セッションの切り替え（`switch_session`）、フォーク/クローン（`fork` / `clone`）、削除（セッションファイル削除）、名称変更（`set_session_name`）、エクスポート（RPC `export_html` によるHTML出力、およびMarkdown/JSON出力）機能。

### 4.2. 中央ペイン（AIチャットインタラクション）

ユーザーとPi Coding Agent間の対話を行うメインエリア。

* **チャット履歴表示エリア**:
  * RPC セッションイベント（`message_update` 等）によるリアルタイムなストリーミングテキスト・思考プロセス（Thinking）描画。
  * リッチMarkdownレンダリング（見出し、リスト、テーブル、数式）。
  * シンタックスハイライト付きコードブロック（コピーボタン、ファイルへの直接適用ボタン付き）。
  * メッセージ内でのTool Call発生を示すインラインバッジ（クリックすると右ペインの該当Tool Call詳細へフォーカス）。
  * メッセージの再生成（Regenerate）および編集（Edit & Resubmit）機能。

* **プロンプト入力エリア**:
  * マルチライン対応テキストエリア（`Ctrl+Enter` / `Cmd+Enter` で送信、`Shift+Enter` で改行）。
  * `@` 入力によるファイルメンション補完（左ペインのファイルツリーと連動）。
  * スラッシュコマンド（`get_commands` で取得した拡張コマンド、プロンプトテンプレート、`/skill:name` スキル等）のオートコンプリートおよびGUI組み込み操作（コンパクション実行等）。
  * エージェント実行中の「停止（Abort）」ボタン（RPC `clear_queue` および `abort` コマンド送信）と、実行中の割り込み指示（`steer`）/ 完了後予約（`follow_up`）送信対応。

### 4.3. 右ペイン（インスペクタ・ツール群）

上部タブバーにより、以下の4つのビューを切り替えて表示する。

#### タブ1: Tool Calls（ツール実行履歴）

* **目的**: チャットセッション中にエージェントが実行したアクションの透明性確保とデバッグ。
* **表示内容**:
  * 実行されたツール（ファイル読み書き、シェルコマンド実行、コード検索、Web検索など）の時系列リスト。
  * 各アイテムにステータス（実行中スピナー / 成功 / 失敗）、ツール名、実行時間（ms）を表示。
  * アコーディオン展開により、入力パラメータ（Arguments/JSON）と実行結果（Output/Stdout/Stderr）を確認可能。
  * コマンド実行承認モード（Human-in-the-loop）有効時の「許可（Approve） / 拒否（Deny）」操作UI。

#### タブ2: Diff（ソースコード差分表示）

* **目的**: エージェントによるコード変更内容のレビューと適用管理。
* **表示内容**:
  * 現在のセッションまたは直近のターンで変更されたファイルの一覧（Modified / Added / Deleted）。
  * Monaco Diff Editorを用いた Side-by-Side（並列）または Inline（統合）形式の差分ビューア。
  * 変更の「承認（Accept）」「破棄（Revert / Reject）」ボタン（ファイル単位およびハンク単位）。

#### タブ3: Status（セッション状態・メトリクス）

* **目的**: トークン消費量やコンテキストウィンドウの使用状況の可視化。
* **表示内容**:
  * **トークン使用量**: Input Tokens、Output Tokens、Cache Read/Write Tokens の累計および直近ターンの内訳。
  * **コンテキストウィンドウ使用率**: プログレスバーによる視覚化（上限に対する現在の使用割合）。
  * **推定コスト**: 使用モデル単価に基づくセッション概算コスト（USD等）。
  * **エージェント環境情報**: 使用中のLLMモデル名、作業ディレクトリパス、Gitブランチ名、エージェントプロセス稼働状態（RPC接続ステータス含む）。

#### タブ4: Extensions（拡張機能・MCP管理）

* **目的**: Pi Coding Agentの能力を拡張するプラグインやMCP（Model Context Protocol）サーバーの管理。
* **表示内容**:
  * インストール済み拡張機能 / MCPサーバーの一覧と有効・無効（ON/OFF）トグルスイッチ。
  * 各拡張機能が提供するツール一覧とステータス（Connected / Error）。
  * 新規拡張機能・MCPサーバーの追加設定フォーム（設定ファイル `settings.json` / `mcp.json` や `pi mcp` CLIとの同期、およびセッション再読み込み）。
  * 拡張機能のログ出力確認ビューア。

## 5. Pi Coding Agent RPC 通信仕様

ElectronのMainプロセスは、Pi Coding Agent（`@earendil-works/pi-coding-agent`）を `pi --mode rpc` として対象作業ディレクトリ（`cwd`）で子プロセス起動し、標準入出力（`stdin` / `stdout`）を介した **Pi 固有の厳格な JSONL（LF区切りJSON）プロトコル** で通信を行う（※ JSON-RPC 2.0 ではない）。TypeScript環境であるMainプロセスでは、同パッケージが公式にエクスポートする `RpcClient` クラス（または同等のJSONLストリーム実装＋Extension UIハンドラ）を利用してRendererプロセスとElectron IPC経由でブリッジする。

### 5.1. 通信アーキテクチャとフレーミング規約

```
[Renderer (React UI)] <--(Electron IPC)--> [Main Process (RPC Host)] <--(stdio / Strict JSONL)--> [Pi Coding Agent (pi --mode rpc)]
```

#### プロセス起動オプション
* 基本起動コマンド: `pi --mode rpc`（必要に応じて `--provider`, `--model`, `--thinking`, `--session`, `--session-dir`, `--no-session`, `--name`, `--extension` 等の標準CLIオプションを指定可能）。
* 作業ディレクトリは子プロセス起動時の `cwd`（または読み込んだセッションに記録された作業ディレクトリ）によって決定される。
* RPCモードではCLI引数としての `@file` 指定は拒否されるため、プロンプトや画像は必ず起動後に `prompt` コマンドで送信する。

#### 4種類のプロトコルレコード
プロトコルは以下の4系統のJSONオブジェクトで構成される。

| 方向 | レコード種別 | 識別フィールド | 用途 |
| :--- | :--- | :--- | :--- |
| `stdin` (GUI → Pi) | **Command** | `type: "<command>"`, `id?: string` | プロンプト送信、状態取得、設定変更、セッション操作の要求 |
| `stdout` (Pi → GUI) | **Response** | `type: "response"`, `command`, `success`, `id?` | 各Commandの受理・実行成否（`data` または `error`）の応答 |
| `stdout` (Pi → GUI) | **Session Event** | `type: "<event_name>"` | 実行ライフサイクル、ストリーミング差分、ツール実行、コンパクション等の非同期イベント |
| 双方向 (`stdout` ⇔ `stdin`) | **Extension UI** | `type: "extension_ui_request"` / `"extension_ui_response"` | 拡張機能の `ctx.ui`（確認ダイアログ、選択、入力、通知、ステータス更新等）の仲介 |

* **リクエストとレスポンスの相関**: すべてのCommandには任意の文字列 `id` を付与でき、対応する `response` に同じ `id` が返される。コマンド処理は非同期であるため、応答順序ではなく必ず `id` で相関させる。
* **イベントの `id` 例外**: Session Event は原則 `id` を持たない。唯一の例外として、`id` 付きで送信した `bash` コマンドの標準出力チャンク通知（`bash_execution_update`）のみ同じ `id` を保持する。また、RPCモードでは `--mode json` のような起動時の `session` ヘッダレコードは出力されないため、初期状態は `get_state` で取得する。

#### 厳格な JSONL フレーミングとストリーム制御
* **LF (`\n`) のみによる行分割**: 1レコード＝1行のJSONオブジェクトとし、末尾に `\n` を付与して書き込む。受信時は UTF-8 ストリームとして `\n` のみで分割する（CRLF入力を許容するため末尾の `\r` のみ除去する）。
* **Node.js `readline` の使用禁止**: `readline` は JSON 文字列内に正当に含まれうる Unicode 行区切り文字（`U+2028`, `U+2029`）でも行分割してしまうため使用してはならない。`StringDecoder("utf8")` 等を用いた `\n` 専用のストリームリーダー（Pi本体の `attachJsonlLineReader` と同等）を使用する。
* **バックプレッシャーと `stderr` 分離**: `stdout` はプロトコルレコード専用であり、診断情報やログはすべて `stderr` に出力される（`stderr` をプロトコルデータとしてパースしない）。パイプ詰まりによるPiプロセスの停止（ストール）を防ぐため `stdout` は常時読み取り続け、`stdin` への書き込み時もバックプレッシャーを尊重する。

### 5.2. RPC コマンド一覧（GUI → Pi Agent / `stdin`）

すべてのコマンドは `{"id": "req-1", "type": "<コマンド名>", ...}` の形式で送信し、`{"id": "req-1", "type": "response", "command": "<コマンド名>", "success": true, "data": ...}`（失敗時は `"success": false, "error": "エラー内容"`、不正JSON受信時は `id` なしで `"command": "parse", "success": false`）を受け取る。

#### (1) プロンプト送信・実行制御・キュー管理

| `type` (コマンド名) | パラメータ（`id`, `type` 以外） | レスポンス `data` / 動作仕様 |
| :--- | :--- | :--- |
| `prompt` | `message: string`, `images?: ImageContent[]`, `streamingBehavior?: "steer" \| "followUp"` | `{ disposition: "started" \| "queued" \| "handled" }`。プロンプトの受理・キュー投入・拡張コマンド即時処理が完了した時点で返る（推論完了ではない）。ストリーミング中に通常プロンプトを送る場合は `streamingBehavior` の指定が必須（未指定はエラー）。`/skill:name` やプロンプトテンプレート、拡張コマンド（`/cmd`）もこれで送信する。`images` は `{ type: "image", data: "<base64>", mimeType: "image/png" }` 形式。 |
| `steer` | `message: string`, `images?: ImageContent[]` | `{ disposition: "queued" \| "handled" }`。実行中のアシスタントターンのツール実行完了後・次のLLM呼び出し前に割り込みメッセージを差し込む（拡張コマンドは不可）。 |
| `follow_up` | `message: string`, `images?: ImageContent[]` | `{ disposition: "queued" \| "handled" }`。エージェントの全ツール呼び出しと `steer` が完了して停止した後に処理されるフォローアップメッセージを予約する。 |
| `abort` | なし | 現在の推論・ツール実行を中断し、セッションがアイドル状態になるまで待機してから応答を返す。※ キュー内に未処理メッセージがあると続行されるため、完全停止時は先に `clear_queue` を送る。 |
| `clear_queue` | なし | `{ steering: string[], followUp: string[] }`。待機中の `steer` / `follow_up` キューをすべて破棄し、破棄したメッセージ文字列を入力欄復元用に返す。 |
| `set_steering_mode` | `mode: "all" \| "one-at-a-time"` | `steer` キューの配信単位を設定（既定 `"one-at-a-time"`）。 |
| `set_follow_up_mode` | `mode: "all" \| "one-at-a-time"` | `follow_up` キューの配信単位を設定（既定 `"one-at-a-time"`）。 |

#### (2) セッション状態・メッセージ・コマンド取得

| `type` (コマンド名) | パラメータ | レスポンス `data` / 動作仕様 |
| :--- | :--- | :--- |
| `get_state` | なし | `RpcSessionState`（`model?`, `thinkingLevel`, `isStreaming`, `isCompacting`, `steeringMode`, `followUpMode`, `sessionFile?`, `sessionId`, `sessionName?`, `autoCompactionEnabled`, `messageCount`, `pendingMessageCount`）。 |
| `get_messages` | なし | `{ messages: AgentMessage[] }`。現在のアクティブブランチ上の会話メッセージ一覧を取得。 |
| `get_last_assistant_text` | なし | `{ text: string \| null }`。直近のアシスタント応答テキストを取得（ツール呼び出しのみのターンや失敗ターンはスキップ）。 |
| `get_commands` | なし | `{ commands: RpcSlashCommand[] }`。`prompt` で `/name` として実行可能なコマンド一覧（`source: "extension" \| "prompt" \| "skill"` および `sourceInfo`）。※ `/settings` 等のTUI専用組み込みコマンドは含まれない。 |

#### (3) セッション管理・ツリー分岐・統計・エクスポート

| `type` (コマンド名) | パラメータ | レスポンス `data` / 動作仕様 |
| :--- | :--- | :--- |
| `new_session` | `parentSession?: string` | `{ cancelled: boolean }`。新規セッションを開始（拡張機能の `session_before_switch` によりキャンセルされた場合 `cancelled: true`）。 |
| `switch_session` | `sessionPath: string` | `{ cancelled: boolean }`。指定した `.jsonl` セッションファイルを読み込み切り替え。 |
| `set_session_name` | `name: string` | 現在のセッションの表示名を設定（空文字列はエラー）。 |
| `get_session_stats` | なし | `SessionStats`（メッセージ/ツール実行数、累計 `tokens` `{ input, output, cacheRead, cacheWrite, total }`、累計 `cost`、現在のコンテキスト使用状況 `contextUsage?` `{ tokens, contextWindow, percent }`）。 |
| `get_entries` | `since?: string` | `{ entries: SessionEntry[], leafId: string \| null }`。追記順の全セッションエントリ（コンパクション前履歴や別ブランチも含む）を取得。`since` に既知のエントリIDを渡すと差分取得が可能。 |
| `get_tree` | なし | `{ tree: SessionTreeNode[], leafId: string \| null }`。セッション内の全エントリを木構造（`{ entry, children, label?, labelTimestamp? }`）で取得。 |
| `get_fork_messages` | なし | `{ messages: Array<{ entryId: string, text: string }> }`。現在のブランチ上でフォーク可能なユーザーメッセージ一覧を取得。 |
| `fork` | `entryId: string` | `{ text: string, cancelled: boolean }`。指定した過去ユーザーメッセージから新しいセッションへフォークする。 |
| `clone` | なし | `{ cancelled: boolean }`。現在のアクティブブランチの現在位置を新しいセッションとして複製する。 |
| `export_html` | `outputPath?: string` | `{ path: string }`。現在のセッションをスタンドアロンHTMLファイルへエクスポートする。 |

#### (4) モデル・Thinking（推論レベル）・コンパクション・リトライ・Bash

| `type` (コマンド名) | パラメータ | レスポンス `data` / 動作仕様 |
| :--- | :--- | :--- |
| `get_available_models` | なし | `{ models: Model[] }`。利用可能な全モデル定義（`id`, `name`, `provider`, `api`, `reasoning`, `input`, `contextWindow`, `maxTokens`, `cost` 等）を取得。 |
| `set_model` | `provider: string`, `modelId: string` | 選択された `Model` オブジェクトを返す。 |
| `cycle_model` | なし | `{ model: Model, thinkingLevel, isScoped } \| null`。次のモデルへ順送り切替。 |
| `get_available_thinking_levels` | なし | `{ levels: ThinkingLevel[] }`。現在モデルが対応する推論レベル一覧（非対応モデルは `["off"]`）。 |
| `set_thinking_level` | `level: ThinkingLevel` | `"off" \| "minimal" \| "low" \| "medium" \| "high" \| "xhigh" \| "max"` を設定。 |
| `cycle_thinking_level` | なし | `{ level: ThinkingLevel } \| null`。推論レベルを順送り切替。 |
| `compact` | `customInstructions?: string` | `CompactionResult`（`summary`, `firstKeptEntryId`, `tokensBefore`, `estimatedTokensAfter`, `usage?`, `details`）。手動でコンテキスト圧縮を実行。 |
| `set_auto_compaction` | `enabled: boolean` | コンテキスト上限接近時の自動コンパクションの有効/無効切替。 |
| `set_auto_retry` | `enabled: boolean` | レート制限・5xx過負荷等の一時的エラーに対する自動リトライの有効/無効切替。 |
| `abort_retry` | なし | リトライ待機中のディレイをキャンセルし再試行を中止する。 |
| `bash` | `command: string`, `excludeFromContext?: boolean` | `BashResult`（`output`, `exitCode`, `cancelled`, `truncated`, `fullOutputPath?`, `fullOutputError?`）。シェルコマンドを即時実行し、`excludeFromContext: true` でない限り次回 `prompt` 時のモデルコンテキストに含める。実行中の出力は `bash_execution_update` イベントで逐次配信される。 |
| `abort_bash` | なし | `bash` コマンドで実行中のシェルプロセスを強制中断する。 |

### 5.3. セッションイベント一覧（Pi Agent → GUI / `stdout`）

Pi Agent は処理の進行に応じて以下の JSONL イベントレコードを `stdout` にストリーム出力する。

#### (1) エージェント・ターン・メッセージイベント

| `type` (イベント名) | 主なフィールド | 概要 |
| :--- | :--- | :--- |
| `agent_start` | なし | 低レベルのエージェント実行ループ開始。 |
| `turn_start` | なし | 1つのアシスタントターン（LLM応答＋それに付随するツール実行）の開始。 |
| `message_start` | `message` | ユーザーまたはアシスタント等のメッセージ開始。 |
| `message_update` | `usage`, `assistantMessageEvent` | アシスタント応答のストリーミング差分通知。ワイヤーサイズ肥大化を防ぐため累積スナップショット（`partial`）は除去されており、`contentIndex` ごとに差分を再構築する。`usage` はプロバイダが報告した最新トークン・コスト累計。 |
| `message_end` | `message` | メッセージの完了通知。ストリーミング再構築中の表示はこの確定版 `message` で置き換える。 |
| `turn_end` | `message`, `toolResults` | 1ターンのアシスタント応答と全ツール実行結果の完了。 |
| `agent_end` | `messages`, `willRetry` | 1回の低レベル実行の終了。ただしこの後に自動リトライ・コンテキスト溢れコンパクション・`steer` / `follow_up` 処理が続く場合がある。 |
| `agent_settled` | `aborted: boolean` | リトライ・コンパクション復旧・キュー処理を含め、Piの自動処理が完全に終了しアイドル状態に戻ったことを示す最終イベント。GUIの実行完了待機にはこのイベントを用いる。 |

* **`message_update.assistantMessageEvent` の内訳**:
  * テキストブロック: `text_start` (`contentIndex`) → `text_delta` (`contentIndex`, `delta`) → `text_end` (`contentIndex`, `content`)
  * 思考ブロック: `thinking_start` (`contentIndex`) → `thinking_delta` (`contentIndex`, `delta`) → `thinking_end` (`contentIndex`, `content`)
  * ツール呼び出し生成: `toolcall_start` (`contentIndex`, `id`, `toolName`) → `toolcall_delta` (`contentIndex`, `delta`) → `toolcall_end` (`contentIndex`, `toolCall`)
  * その他ストリーム境界型として `start`, `done`, `error` が型定義に含まれる（通常ループでは `message_start` / `message_end` に変換される）。

#### (2) ツール実行・キュー・コンパクション・リトライ・RPC固有イベント

| `type` (イベント名) | 主なフィールド | 概要 |
| :--- | :--- | :--- |
| `tool_execution_start` | `toolCallId`, `toolName`, `args` | ツール実行開始（右ペイン「Tool Calls」へ実行中アイテムを追加）。 |
| `tool_execution_update` | `toolCallId`, `toolName`, `args`, `partialResult` | ツール実行中の途中経過出力（`bash` ツールの標準出力ストリーム等）。 |
| `tool_execution_end` | `toolCallId`, `toolName`, `result`, `isError`, `durationMs?` | ツール実行完了（成功/失敗ステータス、最終結果 `result`、実行時間 `durationMs` を更新）。 |
| `queue_update` | `steering: string[]`, `followUp: string[]` | 待機中キューの最新状態への変化通知。 |
| `entry_appended` | `entry` | 拡張機能が `pi.appendEntry()` でカスタムエントリを追記した通知。 |
| `session_info_changed` | `name?: string` | セッション表示名が変更またはクリアされた通知。 |
| `thinking_level_changed` | `level` | アクティブな推論レベルが変更された通知。 |
| `compaction_start` | `reason: "manual" \| "threshold" \| "overflow"` | コンテキスト圧縮の開始通知。 |
| `compaction_end` | `reason`, `result?`, `aborted`, `willRetry`, `errorMessage?` | コンテキスト圧縮の終了通知（`overflow` 復旧成功時は `willRetry: true` となりプロンプトが再試行される）。 |
| `auto_retry_start` / `auto_retry_end` | `attempt`, `maxAttempts`, `delayMs`, `errorMessage` / `success`, `attempt`, `finalError?` | アシスタントターンの自動リトライ開始・終了通知。 |
| `summarization_retry_scheduled` / `summarization_retry_attempt_start` / `summarization_retry_finished` | `attempt`, `maxAttempts`, `delayMs`, `errorMessage` / `source`, `reason?` | コンパクションまたはブランチ要約生成時のリトライ関連通知。 |
| `bash_execution_update` | `id?: string`, `delta: string` | **(RPC固有)** `bash` RPCコマンド実行中の出力チャンク通知。 |
| `extension_error` | `extensionPath`, `event`, `error` | **(RPC固有)** 拡張機能のイベントハンドラ内で発生した例外通知。 |

### 5.4. Extension UI サブプロトコル（双方向インタラクション）

拡張機能が `ctx.ui` を呼び出した際、RPCモードでは `extension_ui_request`（`stdout`）と `extension_ui_response`（`stdin`）によるサブプロトコルでGUIと連携する。

#### (1) 応答必須のダイアログメソッド（Pi → GUI → Pi）
Piは `{"type": "extension_ui_request", "id": "<uuid>", "method": "<method>", ...}` を送信して処理を待機し、GUIは同じ `id` を持つ `extension_ui_response` を `stdin` に返送する（`extension_ui_response` に対する通常の `response` レコードは返らない。`timeout` 指定がある場合、時間切れ時はPi側で自動解決される）。

| `method` | リクエストの追加フィールド | GUIからの `extension_ui_response` ペイロード |
| :--- | :--- | :--- |
| `select` | `title: string`, `options: string[]`, `timeout?: number` | `{"type": "extension_ui_response", "id": "...", "value": "<選択文字列>"}` または `{"cancelled": true}` |
| `confirm` | `title: string`, `message: string`, `timeout?: number` | `{"type": "extension_ui_response", "id": "...", "confirmed": true \| false}` または `{"cancelled": true}` |
| `input` | `title: string`, `placeholder?: string`, `timeout?: number` | `{"type": "extension_ui_response", "id": "...", "value": "<入力文字列>"}` または `{"cancelled": true}` |
| `editor` | `title: string`, `prefill?: string` | `{"type": "extension_ui_response", "id": "...", "value": "<編集後テキスト>"}` または `{"cancelled": true}` |

#### (2) 応答不要の通知・UI更新メソッド（Fire-and-forget: Pi → GUI）
応答（`extension_ui_response`）を返してはならない。GUI側でトースト通知・ステータスバー・ウィジェット・入力欄へ反映する。

* `notify`: `{ message: string, notifyType?: "info" | "warning" | "error" }` — トースト/通知表示。
* `setStatus`: `{ statusKey: string, statusText?: string }` — ステータスバー項目の設定（`undefined` で消去）。
* `setWidget`: `{ widgetKey: string, widgetLines?: string[], widgetPlacement?: "aboveEditor" | "belowEditor" }` — エディタ上下のウィジェット表示（文字列配列のみ対応、`undefined` で消去）。
* `setTitle`: `{ title: string }` — ウィンドウ/タブタイトルの更新。
* `set_editor_text`: `{ text: string }` — プロンプト入力欄テキストのセット。

*(注: `custom()` や `onTerminalInput()`、カスタムヘッダ/フッタ等の直接TUIアクセスを要する `ExtensionUIContext` メソッドはRPCモードでは非対応（no-op または `undefined` 返却）となる。)*

### 5.5. GUI機能とPi RPCの統合マッピング

Pi Coding Agent の RPC プロトコルに含まれないGUI固有機能については、以下のアーキテクチャで統合する。

1. **セッション一覧取得・削除（左ペイン）**:
   * RPCにはセッション一覧取得や削除コマンドが存在しないため、MainプロセスがPiのセッション保存ディレクトリ（既定 `~/.pi/agent/sessions/` 配下の作業ディレクトリ別フォルダ、または `--session-dir` 指定先）の `.jsonl` ファイルを直接走査（または `@earendil-works/pi-coding-agent` の `SessionManager` API を利用）して一覧取得・削除を行い、セッション切り替え時に `switch_session` (`sessionPath`) を送信する。
2. **ツール実行承認フロー（Human-in-the-loop）**:
   * Pi本体のRPCには組み込みのツール承認専用コマンドがないため、GUI同梱のガード用 Pi Extension（`--extension` でロード）で `tool_call` イベントをフックし、破壊的な `bash` コマンドやワークスペース外への `write` / `edit` 実行前に `ctx.ui.confirm()` または `ctx.ui.select()` を呼び出す。これにより `extension_ui_request` / `extension_ui_response` を通じたGUI上での「許可 / 拒否」承認フローを実現する。
3. **Diff表示および変更の承認・破棄（右ペイン「Diff」）**:
   * Piの組み込みツール（`edit`, `write`, `bash`）はファイルシステムを直接変更する（`edit` ツールの `tool_execution_end.result.details` にも差分情報が含まれる）。そのため、ファイル変更一覧・Monaco Diff表示・ファイル/ハンク単位のRevert機能はRPCコマンドではなく、Mainプロセス側でのGit差分検知およびツール実行前後のファイルスナップショット管理によって提供する。
4. **ステータス・拡張機能 / MCP 管理（右ペイン「Status」「Extensions」）**:
   * トークン消費・コスト・コンテキスト使用率はストリーミング中の `message_update.usage` でリアルタイム更新し、ターン完了時やセッション切替時に `get_session_stats` および `get_state` で確定値を同期する。
   * 拡張機能やMCPサーバーの一覧・有効無効切替・追加設定は、Piの設定ファイル（`~/.pi/agent/settings.json`, `.pi/settings.json`, `~/.pi/agent/mcp.json`, `.pi/mcp.json`）の読み書きや `pi mcp` / `pi list` CLIサブコマンド実行と連携し、利用可能なコマンド・スキル一覧は `get_commands`、実行時エラーは `extension_error` イベントおよび `stderr` ログから取得する。

### 5.6. 実行ライフサイクル・プロセス管理・シャットダウン

* **実行ライフサイクルと待機制御**:
  * イベントの取りこぼしを防ぐため、`prompt` 送信前に必ずイベントリスナーを登録する。
  * `prompt` の `response` で `data.disposition === "handled"` が返った場合はエージェント実行が開始されないため、`agent_settled` を待機しない。`"started"` または `"queued"` の場合は、`agent_settled` を受信するまで実行中状態として扱う。
  * ユーザーが停止（Esc / Abort）操作を行った際は、`clear_queue` → `abort` の順で送信し、`clear_queue` が返した未送信テキストを必要に応じて入力欄へ戻す。
* **安全なシャットダウン（Graceful Shutdown）**:
  * アプリ終了時やプロジェクト切替時は、子プロセスの `stdin` をクローズ（EOF）するか `SIGTERM` を送信して秩序あるシャットダウンを要求する。Piはアクティブなランタイムの `dispose()` と保留中処理の完了を待ってから終了するため、強制終了（`SIGKILL` / 2回目の `SIGTERM`）の前に猶予時間を設ける。また、拡張機能が `ctx.shutdown()` を呼び出したことによる自律終了も適切にハンドリングする。
* **異常終了・エラーハンドリング**:
  * コマンド受理前の失敗は `response`（`success: false, error`）で返り、プロンプト受理後のプロバイダAPIエラーや中断はメッセージ/イベントストリーム上で通知されるため、双方を区別してUIに表示する。
  * MainプロセスはPiプロセスの予期せぬ終了コードと `stderr` 出力を常時監視し、クラッシュ時は未解決のリクエストPromiseをすべてRejectした上でUIのステータスバーへ通知し、自動/手動再起動オプションを提供する。

## 6. クロスプラットフォーム対応要件（Windows / Linux）

1. **パス処理**: Node.js `path` モジュールを使用し、Windows（`\`）とLinux（`/`）のパス区切り文字の違いを吸収する。Pi子プロセスの作業ディレクトリは起動時の `cwd` オプションで指定し、`switch_session` や `export_html` 等でRPCに渡すファイルパスは実行OSネイティブの絶対パス（または `cwd` 基準のパス）を使用する。
2. **シェル実行環境**:
   * Windows: PowerShell または cmd.exe（設定で選択可能、デフォルトはPowerShell / Git Bash検出対応）。
   * Linux: ユーザーのデフォルトシェル（`$SHELL`、通常は `/bin/bash` または `/bin/zsh`）。
3. **文字コード・改行コード**: UTF-8を標準とし、Diff生成やファイル書き込み時に既存の改行コード（CRLF / LF）を維持する仕組みを備える。
4. **パッケージング**: `electron-builder` を使用し、Windows向けインストーラ（NSIS `.exe`）およびLinux向けパッケージ（`.AppImage`, `.deb`）をビルド可能にする。

## 7. セキュリティ要件

* Electronの `nodeIntegration` は無効（`false`）、`contextIsolation` は有効（`true`）とする。
* 子プロセスの起動・RPC通信・ファイルシステム操作はすべてMainプロセス側で実行し、Preloadスクリプト経由で厳格に型定義されたAPIのみをRendererプロセスに公開する。
* 破壊的なシェルコマンドやワークスペース外へのファイル書き込みに対しては、ガード用 Pi Extension（`tool_call` フック）と RPC の Extension UI サブプロトコル（`extension_ui_request` / `extension_ui_response`）を通じたユーザー承認フローを必須とする。

## 8. 今後の拡張性（ロードマップ）

* マルチウィンドウ対応（複数プロジェクトの同時オープンおよびウィンドウごとの独立したAgentプロセス管理）。
* ターミナルエミュレータ（`xterm.js`）の内蔵による手動コマンド実行サポート。
* さらなるカスタムテーマ（ハイコントラストテーマ / ユーザー定義カラーテーマ / OSテーマ自動追従）のサポート。