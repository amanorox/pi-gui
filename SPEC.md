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
* **バックエンド / Agent連携**: Pi Coding Agent プロセスとの **JSON-RPC 2.0** 通信（子プロセスの `stdin` / `stdout` を介した改行区切りJSONストリーミング）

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
  * 過去のチャットセッションおよび現在アクティブなセッションのリスト表示（RPC経由でAgent側から取得・同期）。
  * 新規セッション作成ボタン（`+ New Session`）。
  * 各セッション項目の表示情報：セッションタイトル（自動要約または手動編集）、最終更新日時、ステータスアイコン（実行中・完了・エラー）。
  * セッションの切り替え、削除、名称変更、エクスポート（Markdown/JSON）機能。

### 4.2. 中央ペイン（AIチャットインタラクション）

ユーザーとPi Coding Agent間の対話を行うメインエリア。

* **チャット履歴表示エリア**:
  * RPC Notificationによるリアルタイムなストリーミングテキスト描画。
  * リッチMarkdownレンダリング（見出し、リスト、テーブル、数式）。
  * シンタックスハイライト付きコードブロック（コピーボタン、ファイルへの直接適用ボタン付き）。
  * メッセージ内でのTool Call発生を示すインラインバッジ（クリックすると右ペインの該当Tool Call詳細へフォーカス）。
  * メッセージの再生成（Regenerate）および編集（Edit & Resubmit）機能。

* **プロンプト入力エリア**:
  * マルチライン対応テキストエリア（`Ctrl+Enter` / `Cmd+Enter` で送信、`Shift+Enter` で改行）。
  * `@` 入力によるファイルメンション補完（左ペインのファイルツリーと連動）。
  * スラッシュコマンド（`/clear`, `/compact`, `/help` 等）のオートコンプリート。
  * エージェント実行中の「停止（Abort / Interrupt）」ボタン（RPCキャンセルリクエスト送信）。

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
  * 新規拡張機能・MCPサーバーの追加設定フォーム（設定ファイル `config.json` との同期およびRPC経由での再読み込み）。
  * 拡張機能のログ出力確認ビューア。

## 5. Pi Coding Agent RPC 通信仕様

ElectronのMainプロセスは、Pi Coding Agentを子プロセス（`pi --rpc` 等）として起動し、標準入出力（`stdin`/`stdout`）を介した **JSON-RPC 2.0 (NDJSON: Newline Delimited JSON)** で通信を行う。RendererプロセスとはElectron IPC経由でメッセージをブリッジする。

### 5.1. 通信アーキテクチャ

```
[Renderer (React UI)] <--(Electron IPC)--> [Main Process (RPC Client)] <--(stdio / JSON-RPC 2.0)--> [Pi Coding Agent]
```

### 5.2. 主要 RPC メソッド（GUI → Pi Agent）

| メソッド名 | 概要 | 主なパラメータ例 |
| :--- | :--- | :--- |
| `initialize` | 初期ハンドシェイク・作業ディレクトリ指定 | `{ workspacePath, clientInfo }` |
| `session.create` | 新規チャットセッションの作成 | `{ model, systemPrompt? }` |
| `session.list` | 保存済みセッション一覧の取得 | `{ workspacePath }` |
| `session.load` | 既存セッションの読み込み・復元 | `{ sessionId }` |
| `session.delete` | セッションの削除 | `{ sessionId }` |
| `chat.send` | ユーザープロンプトの送信 | `{ sessionId, content, attachments[] }` |
| `chat.abort` | 実行中の推論・ツール処理の中断 | `{ sessionId, turnId }` |
| `tool.approve` | 承認待ちTool Callの許可/拒否応答 | `{ sessionId, toolCallId, approved: boolean }` |
| `diff.apply` / `diff.revert` | コード変更の確定またはロールバック | `{ sessionId, filePath, hunkId? }` |
| `extensions.list` | 拡張機能・MCPサーバー一覧と状態取得 | `{}` |
| `extensions.toggle` | 拡張機能・MCPサーバーの有効/無効切替 | `{ extensionId, enabled: boolean }` |

### 5.3. 主要 RPC 通知・リクエスト（Pi Agent → GUI）

| メソッド名 | 種別 | 概要・ペイロード内容 |
| :--- | :--- | :--- |
| `chat.delta` | Notification | ストリーミング応答のテキストチャンク通知 (`{ sessionId, turnId, delta }`) |
| `chat.completed` | Notification | 1ターンの応答完了通知 (`{ sessionId, turnId, message }`) |
| `tool.started` | Notification | ツール実行開始（右ペイン「Tool Calls」へ追加） (`{ toolCallId, name, args }`) |
| `tool.finished` | Notification | ツール実行完了・結果通知 (`{ toolCallId, status, output, durationMs }`) |
| `tool.requestApproval` | Request | ユーザー承認要求（GUI側でダイアログ/ボタン表示し応答を返す） |
| `diff.updated` | Notification | ファイル変更差分の更新通知（右ペイン「Diff」を更新） (`{ files[] }`) |
| `status.updated` | Notification | トークン使用量・コスト・コンテキスト率の更新（右ペイン「Status」を更新） |
| `agent.log` | Notification | エージェントおよび拡張機能の診断ログ出力 |

### 5.4. プロセス管理・エラーハンドリング

* **プロセス監視**: MainプロセスはPi Coding Agentプロセスの終了（クラッシュ）や標準エラー出力（`stderr`）を監視し、異常終了時はUIのステータスバーへ通知するとともに自動再起動オプションを提供する。
* **タイムアウト・キャンセル**: リクエストID（`id`）ごとにPromiseとタイムアウトを管理し、`chat.abort` 送信時は未完了のリクエストを適切にクリーンアップする。

## 6. クロスプラットフォーム対応要件（Windows / Linux）

1. **パス処理**: Node.js `path` モジュールを使用し、Windows（`\`）とLinux（`/`）のパス区切り文字の違いを吸収する。RPC通信時のファイルパスはPOSIX形式（`/`）またはOSネイティブ形式のどちらで統一するかを `initialize` 時にネゴシエーションする。
2. **シェル実行環境**:
   * Windows: PowerShell または cmd.exe（設定で選択可能、デフォルトはPowerShell / Git Bash検出対応）。
   * Linux: ユーザーのデフォルトシェル（`$SHELL`、通常は `/bin/bash` または `/bin/zsh`）。
3. **文字コード・改行コード**: UTF-8を標準とし、Diff生成やファイル書き込み時に既存の改行コード（CRLF / LF）を維持する仕組みを備える。
4. **パッケージング**: `electron-builder` を使用し、Windows向けインストーラ（NSIS `.exe`）およびLinux向けパッケージ（`.AppImage`, `.deb`）をビルド可能にする。

## 7. セキュリティ要件

* Electronの `nodeIntegration` は無効（`false`）、`contextIsolation` は有効（`true`）とする。
* 子プロセスの起動・RPC通信・ファイルシステム操作はすべてMainプロセス側で実行し、Preloadスクリプト経由で厳格に型定義されたAPIのみをRendererプロセスに公開する。
* 破壊的なシェルコマンドやワークスペース外へのファイル書き込みに対しては、RPCの `tool.requestApproval` を通じたユーザー承認フローを必須とする。

## 8. 今後の拡張性（ロードマップ）

* マルチウィンドウ対応（複数プロジェクトの同時オープンおよびウィンドウごとの独立したAgentプロセス管理）。
* ターミナルエミュレータ（`xterm.js`）の内蔵による手動コマンド実行サポート。
* カスタムテーマ（ライトモード / ダークモード / ハイコントラスト）のサポート。