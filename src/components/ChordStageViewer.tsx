import { useEffect, useMemo, useRef, useState } from 'react';
import { paginateBlocks, parseSongToBlocks } from '../lib/chords';
import type { StageSettings } from '../types';

interface ChordStageViewerProps {
  content: string;
  transpose: number;
  pageIndex: number;
  songFontSize?: number;
  settings: StageSettings;
  onPageCountChange: (count: number) => void;
}

const LINE_HEIGHT = 1.22;

export function ChordStageViewer({
  content,
  transpose,
  pageIndex,
  songFontSize,
  settings,
  onPageCountChange,
}: ChordStageViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 1280, height: 720 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 100 && height > 100) {
          setSize({ width, height });
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const blocks = useMemo(
    () => parseSongToBlocks(content, transpose),
    [content, transpose]
  );

  const colGap = settings.columns === 2 ? 48 : 0;
  const colWidth = Math.max(260, (size.width - colGap) / settings.columns - 12);

  // Base font size used for pagination:
  // Per-song override takes priority; otherwise use global autoFit or global fontSize.
  const baseFontSize = useMemo(() => {
    if (songFontSize !== undefined) return songFontSize;
    if (!settings.autoFit) return settings.fontSize;

    let maxChars = 28;
    for (const block of blocks) {
      for (const line of block.lines) {
        if (line.kind !== 'tab' && line.text.length > maxChars) {
          maxChars = line.text.length;
        }
      }
    }

    const maxByWidth = Math.floor(colWidth / (Math.min(maxChars, 52) * 0.6));
    return Math.max(20, Math.min(38, maxByWidth));
  }, [songFontSize, settings.autoFit, settings.fontSize, colWidth, blocks]);

  const maxLinesPerColumn = Math.max(6, Math.floor((size.height - 16) / (baseFontSize * LINE_HEIGHT)));

  const pages = useMemo(() => {
    return paginateBlocks(blocks, maxLinesPerColumn, settings.columns);
  }, [blocks, maxLinesPerColumn, settings.columns]);

  useEffect(() => {
    onPageCountChange(pages.length);
  }, [pages.length, onPageCountChange]);

  const safeIndex = Math.min(Math.max(0, pageIndex), pages.length - 1);
  const currentPage = pages[safeIndex] ?? [[]];

  // Per-page auto-fit: stretch font size to the absolute maximum that fits
  // BOTH columns of the current page without vertical or horizontal overflow.
  const renderFontSize = useMemo(() => {
    if (songFontSize !== undefined) return songFontSize;
    if (!settings.autoFit) return settings.fontSize;

    let maxColLines = 1;
    let maxColChars = 20;

    for (const col of currentPage) {
      let colLines = 0;
      col.forEach((block, bIdx) => {
        if (bIdx > 0) colLines += 0.6; // block gap
        for (const line of block.lines) {
          if (line.kind === 'empty') colLines += 0.65;
          else if (line.kind === 'section') colLines += 1.3;
          else colLines += 1;

          if (line.kind !== 'tab' && line.text.length > maxColChars) {
            maxColChars = line.text.length;
          }
        }
      });
      if (colLines > maxColLines) maxColLines = colLines;
    }

    const fitHeight = Math.floor((size.height - 16) / (maxColLines * LINE_HEIGHT));
    const fitWidth = Math.floor(colWidth / (maxColChars * 0.6));
    return Math.max(18, Math.min(54, fitHeight, fitWidth));
  }, [songFontSize, settings.autoFit, settings.fontSize, currentPage, size.height, colWidth]);

  return (
    <div
      ref={containerRef}
      className={`chord-stage cols-${settings.columns} ${settings.showChordColors ? 'colored-chords' : ''}`}
      style={{
        fontSize: `${renderFontSize}px`,
        lineHeight: LINE_HEIGHT,
      }}
    >
      {currentPage.map((col, colIdx) => (
        <div key={colIdx} className="chord-column">
          {col.map((block, blockIdx) => (
            <div key={blockIdx} className="chord-block">
              {block.lines.map((line, lineIdx) => {
                if (line.kind === 'empty') {
                  return <div key={lineIdx} className="line-empty" />;
                }
                if (line.kind === 'section') {
                  return (
                    <div key={lineIdx} className="line-section">
                      {line.text}
                    </div>
                  );
                }
                if (line.kind === 'chord') {
                  return (
                    <pre key={lineIdx} className="line-chord">
                      {line.text}
                    </pre>
                  );
                }
                if (line.kind === 'tab') {
                  return (
                    <pre key={lineIdx} className="line-tab">
                      {line.text}
                    </pre>
                  );
                }
                return (
                  <pre key={lineIdx} className="line-lyric">
                    {line.text}
                  </pre>
                );
              })}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
