"use client";
import { useEffect, useRef, useState } from "react";
import RowView, { type RowOps } from "@/components/RowView";
import SlotRender from "@/components/headers/SlotRender";
import InnerPageHeader from "@/components/headers/InnerPageHeader";
import { addBlock, moveBlock, removeBlock, setBlockHeight, updateBlock } from "@/components/editor/rowOps";
import { setSlot } from "@/lib/edition";
import type { HeaderSlot, PageSizeMm, Row, SlotConfig } from "@/lib/types";

const MM_TO_PX = 96 / 25.4;

type Props = {
  rows: Row[];
  editionId: string;
  onRowsChange: (rows: Row[]) => void;
  pageSizeMm: PageSizeMm;
  /** Same slots the print route renders, so the canvas is a true preview. */
  slots: Record<HeaderSlot, SlotConfig>;
  /** Headers only exist on the first page, matching print/[id]/page.tsx. */
  pageIndex: number;
  /** Total pages in the edition, so the footer knows which page is last. */
  pageCount: number;
  readOnly?: boolean;
  selectedBlockId?: string | null;
  onSelectBlock?: (blockId: string) => void;
};

/** Renders one page as a true-size sheet (mm), scaled with a transform to fit the viewport. */
export default function PageCanvas({
  rows,
  editionId,
  onRowsChange,
  pageSizeMm,
  slots,
  pageIndex,
  pageCount,
  readOnly,
  selectedBlockId,
  onSelectBlock,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState(1);
  const [zoom, setZoom] = useState(1);
  const pinchStart = useRef<{ dist: number; zoom: number } | null>(null);

  const pageWpx = pageSizeMm.w * MM_TO_PX;
  const pageHpx = pageSizeMm.h * MM_TO_PX;

  const [fontsReady, setFontsReady] = useState(false);
  useEffect(() => {
    document.fonts.ready.then(() => setFontsReady(true));
  }, []);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const { width, height } = el.getBoundingClientRect();
      setFitScale(Math.min(width / pageWpx, height / pageHpx, 1) || 1);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [pageWpx, pageHpx]);

  const touchDist = (t: React.TouchList) => {
    const a = t[0];
    const b = t[1];
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  };

  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      pinchStart.current = { dist: touchDist(e.touches), zoom };
    }
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchStart.current) {
      e.preventDefault();
      const ratio = touchDist(e.touches) / pinchStart.current.dist;
      setZoom(Math.min(3, Math.max(0.5, pinchStart.current.zoom * ratio)));
    }
  };
  const onTouchEnd = () => {
    pinchStart.current = null;
  };

  const scale = fitScale * zoom;

  // Drag handlers (block height, photo resize) keep their pointerdown-time
  // closures alive across renders. Reading `rows` from a ref means an edit
  // saved mid-drag (e.g. the body's blur on that same mousedown) isn't
  // overwritten by the stale snapshot -- that was wiping freshly typed text.
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const rowOps = (rowId: string): RowOps => ({
    onAddBlock: (colId, block) => onRowsChange(addBlock(rowsRef.current, rowId, colId, block)),
    onUpdateBlock: (colId, blockId, next) =>
      onRowsChange(updateBlock(rowsRef.current, rowId, colId, blockId, next)),
    onRemoveBlock: (colId, blockId) => onRowsChange(removeBlock(rowsRef.current, rowId, colId, blockId)),
    onMoveBlock: (colId, blockId, dir) =>
      onRowsChange(moveBlock(rowsRef.current, rowId, colId, blockId, dir)),
    onResizeHeight: (colId, blockId, heightMm) =>
      onRowsChange(setBlockHeight(rowsRef.current, rowId, colId, blockId, heightMm)),
  });

  return (
    <div className="flex h-full flex-col">
      {!fontsReady && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-gray-200/50">
          <div className="text-gray-500">Loading fonts...</div>
        </div>
      )}
      <div className="flex justify-end gap-2 p-2">
        <button
          onClick={() => setZoom((z) => Math.max(0.5, z - 0.1))}
          className="rounded border border-gray-300 px-2 py-1 text-sm"
        >
          −
        </button>
        <span className="self-center text-xs text-gray-500">{Math.round(zoom * 100)}%</span>
        <button
          onClick={() => setZoom((z) => Math.min(3, z + 0.1))}
          className="rounded border border-gray-300 px-2 py-1 text-sm"
        >
          +
        </button>
      </div>

      <div
        ref={wrapRef}
        className="relative flex-1 overflow-auto bg-gray-200"
        style={{ touchAction: "none" }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        {/*
          A transform does not shrink the layout box, so the sheet must sit inside a
          spacer sized to the *scaled* dimensions. Centre with margin on that spacer,
          never with justify-center on the scroll container -- an overflowing centred
          flex item puts its left edge at unreachable negative x, and any click that
          focuses a descendant then snaps scrollLeft and slides the page sideways.
        */}
        <div style={{ width: pageWpx * scale, height: pageHpx * scale, margin: "auto" }}>
          <div
            className="page-sheet shadow-lg page-sheet-bottom-rule" // ponytail: editor-only guide; PDF uses print route, rule there only on pages 8+
            style={
              {
                "--page-w": `${pageSizeMm.w}mm`,
                "--page-h": `${pageSizeMm.h}mm`,
                transform: `scale(${scale})`,
                transformOrigin: "top left",
              } as React.CSSProperties
            }
          >
            {pageIndex === 0 && <SlotRender slot="header" config={slots.header} editing={!readOnly} onChange={(config) => setSlot(editionId, "header", config)} />}
            {pageIndex === 0 && <SlotRender slot="header2" config={slots.header2} editing={!readOnly} onChange={(config) => setSlot(editionId, "header2", config)} />}
            {pageIndex > 0 && <InnerPageHeader pageIndex={pageIndex} datePlace={slots.header?.fields?.datePlace} />}

            {pageIndex === 1 && (
              <img src="/6.jpg" style={{ width: "100%", height: "auto", display: "block", marginTop: "2mm" }} alt="विज्ञापन" />
            )}
            {pageIndex === 6 && (
              <img src="/Untitled-5.jpg" style={{ width: "100%", height: "auto", display: "block", marginTop: "2mm" }} alt="विज्ञापन" />
            )}

            {rows.map((row) => (
              <RowView
                key={row.id}
                row={row}
                editionId={editionId}
                pageWmm={pageSizeMm.w}
                ops={readOnly ? undefined : rowOps(row.id)}
                selectedBlockId={selectedBlockId}
                onSelectBlock={onSelectBlock}
              />
            ))}

            {pageIndex === pageCount - 1 && (
              <div style={{ position: "absolute", left: "12.7mm", right: "12.7mm", bottom: "8mm" }}>
                <SlotRender slot="footer" config={slots.footer} editing={!readOnly} onChange={(config) => setSlot(editionId, "footer", config)} />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
