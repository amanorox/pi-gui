import React, { useCallback, useRef } from 'react';
import { useLayoutStore } from '../../stores/layout-store';

interface SplitPaneLayoutProps {
  leftTop: React.ReactNode;
  leftBottom: React.ReactNode;
  center: React.ReactNode;
  right: React.ReactNode;
}

export const SplitPaneLayout: React.FC<SplitPaneLayoutProps> = ({
  leftTop,
  leftBottom,
  center,
  right
}) => {
  const {
    leftWidth,
    rightWidth,
    leftTopRatio,
    setLeftWidth,
    setRightWidth,
    setLeftTopRatio
  } = useLayoutStore();

  const leftColumnRef = useRef<HTMLDivElement>(null);

  const startDragLeft = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      const startX = e.clientX;
      const initialWidth = leftWidth;
      const onMove = (ev: MouseEvent) => {
        setLeftWidth(initialWidth + (ev.clientX - startX));
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [leftWidth, setLeftWidth]
  );

  const startDragRight = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      const startX = e.clientX;
      const initialWidth = rightWidth;
      const onMove = (ev: MouseEvent) => {
        setRightWidth(initialWidth - (ev.clientX - startX));
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [rightWidth, setRightWidth]
  );

  const startDragLeftVertical = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      const col = leftColumnRef.current;
      if (!col) return;
      const rect = col.getBoundingClientRect();
      const onMove = (ev: MouseEvent) => {
        const ratio = (ev.clientY - rect.top) / rect.height;
        setLeftTopRatio(ratio);
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [setLeftTopRatio]
  );

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden bg-surface-0">
      {/* Left Pane (File Tree + Session List) */}
      <aside
        ref={leftColumnRef}
        style={{ width: leftWidth }}
        className="shrink-0 flex flex-col min-h-0 bg-surface-1 border-r border-border-subtle"
      >
        <div
          style={{ height: `${Math.round(leftTopRatio * 100)}%` }}
          className="min-h-0 flex flex-col overflow-hidden"
        >
          {leftTop}
        </div>
        <div
          onMouseDown={startDragLeftVertical}
          className="h-1 shrink-0 bg-border-subtle hover:bg-blue-500 cursor-row-resize transition-colors"
          title="ドラッグして上下サイズを調整"
        />
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">{leftBottom}</div>
      </aside>

      {/* Left-Center Resizer */}
      <div
        onMouseDown={startDragLeft}
        className="w-1 shrink-0 bg-transparent hover:bg-blue-500/70 cursor-col-resize transition-colors"
      />

      {/* Center Pane (Chat + Composer) */}
      <main className="flex-1 min-w-[340px] flex flex-col min-h-0 overflow-hidden bg-surface-0">
        {center}
      </main>

      {/* Center-Right Resizer */}
      <div
        onMouseDown={startDragRight}
        className="w-1 shrink-0 bg-transparent hover:bg-blue-500/70 cursor-col-resize transition-colors"
      />

      {/* Right Pane (Inspector Tabs) */}
      <aside
        style={{ width: rightWidth }}
        className="shrink-0 flex flex-col min-h-0 bg-surface-1 border-l border-border-subtle"
      >
        {right}
      </aside>
    </div>
  );
};
