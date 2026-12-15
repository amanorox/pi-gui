import React, { useEffect, useState } from 'react';
import { ShieldAlert, X, Info, AlertTriangle, XCircle } from 'lucide-react';
import type { RpcExtensionUIResponse } from '@shared/rpc-types';
import { useInspectorStore } from '../../stores/inspector-store';

export const ExtensionUIDialogModal: React.FC = () => {
  const { pendingDialogs, dismissDialog, toasts, dismissToast } = useInspectorStore();
  const current = pendingDialogs[0] ?? null;

  const [inputValue, setInputValue] = useState('');
  const [remainingSec, setRemainingSec] = useState<number | null>(null);

  useEffect(() => {
    if (!current) {
      setInputValue('');
      setRemainingSec(null);
      return;
    }

    if (current.request.method === 'editor') {
      setInputValue(current.request.prefill ?? '');
    } else {
      setInputValue('');
    }

    if (current.expiresAt) {
      const update = () => {
        const diff = Math.max(0, Math.ceil((current.expiresAt! - Date.now()) / 1000));
        setRemainingSec(diff);
      };
      update();
      const timer = setInterval(update, 1000);
      return () => clearInterval(timer);
    } else {
      setRemainingSec(null);
    }
  }, [current?.request.id]);

  const sendResponse = async (resp: RpcExtensionUIResponse) => {
    dismissDialog(resp.id);
    await window.piApi.respondExtensionUI(resp);
  };

  return (
    <>
      {/* Toast Notifications (notify method & GUI feedback) */}
      {toasts.length > 0 && (
        <div className="fixed bottom-9 right-4 z-50 space-y-2 max-w-sm">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`flex items-start gap-2 px-3 py-2 rounded-lg border shadow-xl text-xs backdrop-blur-sm ${
                t.notifyType === 'error'
                  ? 'bg-rose-50/95 dark:bg-rose-950/90 border-rose-300 dark:border-rose-500/40 text-rose-900 dark:text-rose-100'
                  : t.notifyType === 'warning'
                    ? 'bg-amber-50/95 dark:bg-amber-950/90 border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-100'
                    : 'bg-surface-2/95 border-border-strong text-slate-900 dark:text-slate-100'
              }`}
            >
              {t.notifyType === 'error' ? (
                <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              ) : t.notifyType === 'warning' ? (
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              ) : (
                <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
              )}
              <span className="flex-1 select-text">{t.message}</span>
              <button
                onClick={() => dismissToast(t.id)}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Modal Dialog for Extension UI (confirm / select / input / editor) */}
      {current && (
        <div className="fixed inset-0 z-50 bg-black/40 dark:bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-1 border border-border-strong rounded-xl w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-border-subtle">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {current.request.title}
                </h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {remainingSec !== null && (
                  <span className="text-[11px] font-mono text-amber-700 dark:text-amber-300">{remainingSec}s</span>
                )}
                <button
                  onClick={() =>
                    void sendResponse({
                      type: 'extension_ui_response',
                      id: current.request.id,
                      cancelled: true
                    })
                  }
                  className="p-1 rounded hover:bg-surface-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-4 space-y-3 text-xs select-text">
              {current.request.method === 'confirm' && (
                <>
                  <pre className="whitespace-pre-wrap font-mono text-slate-800 dark:text-slate-200 bg-surface-0 p-3 rounded-lg border border-border-subtle max-h-60 overflow-y-auto">
                    {current.request.message}
                  </pre>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      onClick={() =>
                        void sendResponse({
                          type: 'extension_ui_response',
                          id: current.request.id,
                          confirmed: false
                        })
                      }
                      className="px-3 py-1.5 rounded-md bg-rose-600/15 dark:bg-rose-600/25 hover:bg-rose-600/25 dark:hover:bg-rose-600/40 border border-rose-500/40 text-rose-700 dark:text-rose-200 font-medium"
                    >
                      拒否 (Deny)
                    </button>
                    <button
                      onClick={() =>
                        void sendResponse({
                          type: 'extension_ui_response',
                          id: current.request.id,
                          confirmed: true
                        })
                      }
                      className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-medium"
                    >
                      許可 (Approve)
                    </button>
                  </div>
                </>
              )}

              {current.request.method === 'select' && (
                <div className="space-y-1.5">
                  {current.request.options.map((opt) => (
                    <button
                      key={opt}
                      onClick={() =>
                        void sendResponse({
                          type: 'extension_ui_response',
                          id: current.request.id,
                          value: opt
                        })
                      }
                      className="w-full text-left px-3 py-2 rounded-lg bg-surface-0 hover:bg-blue-600/15 dark:hover:bg-blue-600/20 border border-border-subtle hover:border-blue-500/40 text-slate-900 dark:text-slate-100 transition-colors"
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}

              {current.request.method === 'input' && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void sendResponse({
                      type: 'extension_ui_response',
                      id: current.request.id,
                      value: inputValue
                    });
                  }}
                  className="space-y-3"
                >
                  <input
                    autoFocus
                    type="text"
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    placeholder={current.request.placeholder}
                    className="w-full bg-surface-0 border border-border-strong rounded-md px-3 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void sendResponse({
                          type: 'extension_ui_response',
                          id: current.request.id,
                          cancelled: true
                        })
                      }
                      className="px-3 py-1.5 rounded-md hover:bg-surface-2 text-slate-700 dark:text-slate-300"
                    >
                      キャンセル
                    </button>
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-medium"
                    >
                      送信
                    </button>
                  </div>
                </form>
              )}

              {current.request.method === 'editor' && (
                <div className="space-y-3">
                  <textarea
                    autoFocus
                    rows={8}
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    className="w-full bg-surface-0 border border-border-strong rounded-md p-3 font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      onClick={() =>
                        void sendResponse({
                          type: 'extension_ui_response',
                          id: current.request.id,
                          cancelled: true
                        })
                      }
                      className="px-3 py-1.5 rounded-md hover:bg-surface-2 text-slate-700 dark:text-slate-300"
                    >
                      キャンセル
                    </button>
                    <button
                      onClick={() =>
                        void sendResponse({
                          type: 'extension_ui_response',
                          id: current.request.id,
                          value: inputValue
                        })
                      }
                      className="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-medium"
                    >
                      確定
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
