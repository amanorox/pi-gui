import React, { useState } from 'react';
import {
  Activity,
  Minimize2,
  RefreshCw,
  DollarSign,
  Cpu,
  GitBranch,
  Folder
} from 'lucide-react';
import { useInspectorStore } from '../../stores/inspector-store';
import { useSettingsStore } from '../../stores/settings-store';
import { useChatStore } from '../../stores/chat-store';

interface StatusTabProps {
  onRefreshStats: () => Promise<void>;
  onCompact: () => Promise<void>;
}

function formatNumber(n: number | undefined | null): string {
  if (typeof n !== 'number' || Number.isNaN(n)) return '0';
  return n.toLocaleString();
}

function formatUnitPrice(price: number | undefined | null): string {
  if (typeof price !== 'number' || !Number.isFinite(price)) return '-';
  if (price === 0) return '$0';
  if (price >= 0.01 && Math.abs(price * 100 - Math.round(price * 100)) < 1e-6) {
    return `$${price.toFixed(2)}`;
  }
  return `$${parseFloat(price.toFixed(4))}`;
}

function formatTokenThreshold(tokens: number): string {
  if (tokens >= 1_000_000) return `${parseFloat((tokens / 1_000_000).toFixed(2))}M`;
  if (tokens >= 1_000) return `${parseFloat((tokens / 1_000).toFixed(1))}K`;
  return formatNumber(tokens);
}

export const StatusTab: React.FC<StatusTabProps> = ({ onRefreshStats, onCompact }) => {
  const { sessionStats, liveUsage } = useInspectorStore();
  const { sessionState, processInfo, gitStatus } = useSettingsStore();
  const isCompacting = useChatStore((s) => s.isCompacting);
  const [refreshing, setRefreshing] = useState(false);

  const tokens = sessionStats?.tokens;
  const ctx = sessionStats?.contextUsage;
  const percent = typeof ctx?.percent === 'number' ? Math.min(100, Math.max(0, ctx.percent)) : null;
  const model = sessionState?.model;
  const modelCost = model?.cost;
  const sortedTiers = [...(modelCost?.tiers ?? [])].sort(
    (a, b) => a.inputTokensAbove - b.inputTokensAbove
  );
  const hasModelPricing =
    Boolean(modelCost) &&
    ((modelCost?.input ?? 0) > 0 ||
      (modelCost?.output ?? 0) > 0 ||
      (modelCost?.cacheRead ?? 0) > 0 ||
      (modelCost?.cacheWrite ?? 0) > 0 ||
      sortedTiers.length > 0);

  const progressColor =
    percent === null
      ? 'bg-slate-600'
      : percent >= 85
        ? 'bg-rose-500'
        : percent >= 65
          ? 'bg-amber-500'
          : 'bg-blue-500';

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshStats();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="flex flex-col h-full overflow-y-auto p-3 space-y-4 text-xs select-text">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
          <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          セッション状態・メトリクス
        </span>
        <button
          onClick={() => void handleRefresh()}
          className="p-1 rounded hover:bg-surface-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
          title="統計を再同期 (get_session_stats)"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Context Window Progress */}
      <section className="p-3 rounded-lg bg-surface-0 border border-border-subtle space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-slate-500 dark:text-slate-400 font-medium">コンテキストウィンドウ使用率</span>
          <span className="font-mono text-slate-800 dark:text-slate-200">
            {percent !== null ? `${percent.toFixed(1)}%` : 'N/A'}
          </span>
        </div>

        <div className="w-full h-2 rounded-full bg-surface-2 overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ${progressColor}`}
            style={{ width: `${percent ?? 0}%` }}
          />
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono">
          <span>
            {ctx?.tokens !== null && ctx?.tokens !== undefined
              ? `${formatNumber(ctx.tokens)} / ${formatNumber(ctx.contextWindow)} tokens`
              : ctx?.contextWindow
                ? `未計測 / ${formatNumber(ctx.contextWindow)} tokens`
                : '計測データなし'}
          </span>
          <button
            disabled={isCompacting || processInfo.status !== 'connected'}
            onClick={() => void onCompact()}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface-2 hover:bg-surface-3 disabled:opacity-40 text-slate-800 dark:text-slate-200 font-sans"
          >
            <Minimize2 className="w-3 h-3" />
            {isCompacting ? 'Compacting...' : 'Compact'}
          </button>
        </div>
      </section>

      {/* Token Usage */}
      <section className="p-3 rounded-lg bg-surface-0 border border-border-subtle space-y-2">
        <div className="text-slate-500 dark:text-slate-400 font-medium">累計トークン使用量</div>
        <div className="grid grid-cols-2 gap-2 font-mono">
          <div className="p-2 rounded bg-surface-1 border border-border-subtle">
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Input</div>
            <div className="text-sm text-slate-900 dark:text-slate-100">{formatNumber(tokens?.input)}</div>
          </div>
          <div className="p-2 rounded bg-surface-1 border border-border-subtle">
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Output</div>
            <div className="text-sm text-slate-900 dark:text-slate-100">{formatNumber(tokens?.output)}</div>
          </div>
          <div className="p-2 rounded bg-surface-1 border border-border-subtle">
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Cache Read</div>
            <div className="text-sm text-emerald-700 dark:text-emerald-300">{formatNumber(tokens?.cacheRead)}</div>
          </div>
          <div className="p-2 rounded bg-surface-1 border border-border-subtle">
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Cache Write</div>
            <div className="text-sm text-sky-700 dark:text-sky-300">{formatNumber(tokens?.cacheWrite)}</div>
          </div>
        </div>

        <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
          <span>Total Tokens</span>
          <span className="text-slate-900 dark:text-slate-100 font-semibold">{formatNumber(tokens?.total)}</span>
        </div>

        {liveUsage && (
          <div className="pt-2 border-t border-border-subtle text-[11px] text-slate-500 dark:text-slate-400 font-mono space-y-0.5">
            <div className="text-slate-700 dark:text-slate-300 font-sans font-medium">直近ターンの内訳</div>
            <div>
              In: {formatNumber(liveUsage.input)} · Out: {formatNumber(liveUsage.output)} · CacheR:{' '}
              {formatNumber(liveUsage.cacheRead)}
            </div>
          </div>
        )}
      </section>

      {/* Estimated Cost & Model Pricing */}
      <section className="p-3 rounded-lg bg-surface-0 border border-border-subtle space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1.5">
            <DollarSign className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            推定コスト (USD)
          </span>
          <span className="text-base font-mono font-semibold text-emerald-600 dark:text-emerald-400">
            ${(sessionStats?.cost ?? 0).toFixed(4)}
          </span>
        </div>

        <div className="pt-2 border-t border-border-subtle space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-500 dark:text-slate-400 font-medium">選択モデル単価</span>
            <span className="text-[10px] text-slate-400 dark:text-slate-500 font-mono">
              USD / 1M tokens
            </span>
          </div>

          {!model ? (
            <div className="text-[11px] text-slate-400 dark:text-slate-500">モデル未設定</div>
          ) : !hasModelPricing ? (
            <div className="text-[11px] text-slate-400 dark:text-slate-500">
              無料 / 価格情報なし
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
                <div className="px-2 py-1 rounded bg-surface-1 border border-border-subtle flex items-center justify-between">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">Input</span>
                  <span className="text-slate-900 dark:text-slate-100">
                    {formatUnitPrice(modelCost?.input)}
                  </span>
                </div>
                <div className="px-2 py-1 rounded bg-surface-1 border border-border-subtle flex items-center justify-between">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">Output</span>
                  <span className="text-slate-900 dark:text-slate-100">
                    {formatUnitPrice(modelCost?.output)}
                  </span>
                </div>
                <div className="px-2 py-1 rounded bg-surface-1 border border-border-subtle flex items-center justify-between">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">Cache R</span>
                  <span className="text-emerald-700 dark:text-emerald-300">
                    {formatUnitPrice(modelCost?.cacheRead)}
                  </span>
                </div>
                <div className="px-2 py-1 rounded bg-surface-1 border border-border-subtle flex items-center justify-between">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">Cache W</span>
                  <span className="text-sky-700 dark:text-sky-300">
                    {formatUnitPrice(modelCost?.cacheWrite)}
                  </span>
                </div>
              </div>

              {sortedTiers.length > 0 && (
                <div className="space-y-1 pt-1 text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                  {sortedTiers.map((tier) => (
                    <div
                      key={tier.inputTokensAbove}
                      className="flex flex-wrap items-center justify-between gap-x-2"
                    >
                      <span>&gt; {formatTokenThreshold(tier.inputTokensAbove)} tokens</span>
                      <span>
                        In {formatUnitPrice(tier.input)} · Out {formatUnitPrice(tier.output)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {/* Environment info */}
      <section className="p-3 rounded-lg bg-surface-0 border border-border-subtle space-y-2">
        <div className="text-slate-500 dark:text-slate-400 font-medium">エージェント環境情報</div>
        <div className="space-y-1.5 text-[11px]">
          <div className="flex items-center gap-2">
            <Cpu className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
            <span className="text-slate-500 dark:text-slate-400 w-20 shrink-0">Model</span>
            <span className="font-mono text-slate-800 dark:text-slate-200 truncate">
              {sessionState?.model
                ? `${sessionState.model.provider} / ${sessionState.model.id}`
                : '未設定'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Activity className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
            <span className="text-slate-500 dark:text-slate-400 w-20 shrink-0">Thinking</span>
            <span className="font-mono text-slate-800 dark:text-slate-200">{sessionState?.thinkingLevel ?? 'off'}</span>
          </div>
          <div className="flex items-center gap-2">
            <Folder className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
            <span className="text-slate-500 dark:text-slate-400 w-20 shrink-0">Workspace</span>
            <span className="font-mono text-slate-800 dark:text-slate-200 truncate" title={processInfo.cwd}>
              {processInfo.cwd || '-'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <GitBranch className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
            <span className="text-slate-500 dark:text-slate-400 w-20 shrink-0">Git Branch</span>
            <span className="font-mono text-slate-800 dark:text-slate-200">
              {gitStatus.isGitRepo ? gitStatus.branch || 'detached' : 'Not a git repo'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Activity className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
            <span className="text-slate-500 dark:text-slate-400 w-20 shrink-0">RPC Status</span>
            <span className="font-mono text-slate-800 dark:text-slate-200">
              {processInfo.status} {processInfo.pid ? `(PID ${processInfo.pid})` : ''}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
};
