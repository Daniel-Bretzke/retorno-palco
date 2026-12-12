import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfStageViewerProps {
  pdfBlob: Blob | null;
  pageIndex: number; // 0-based
  twoUp: boolean;
  invert: boolean;
  onPageCountChange: (count: number) => void;
}

export function PdfStageViewer({
  pdfBlob,
  pageIndex,
  twoUp,
  invert,
  onPageCountChange,
}: PdfStageViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasLeftRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRightRef = useRef<HTMLCanvasElement | null>(null);

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [size, setSize] = useState({ width: 1200, height: 700 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          setSize({ width, height });
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    let activeDoc: PDFDocumentProxy | null = null;

    if (!pdfBlob) {
      setPdfDoc(null);
      setError('Arquivo PDF não encontrado no armazenamento local.');
      return;
    }

    setError(null);
    pdfBlob
      .arrayBuffer()
      .then((buf) => pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise)
      .then((doc) => {
        if (cancelled) {
          doc.destroy();
          return;
        }
        activeDoc = doc;
        setPdfDoc(doc);
        onPageCountChange(doc.numPages);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Erro ao abrir PDF.');
        }
      });

    return () => {
      cancelled = true;
      if (activeDoc) {
        activeDoc.destroy();
      }
    };
  }, [pdfBlob, onPageCountChange]);

  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;

    const renderPageToCanvas = async (
      pageNum: number,
      canvas: HTMLCanvasElement | null,
      maxW: number,
      maxH: number
    ) => {
      if (!canvas) return;
      if (pageNum < 1 || pageNum > pdfDoc.numPages) {
        canvas.width = 0;
        canvas.height = 0;
        return;
      }

      const page = await pdfDoc.getPage(pageNum);
      if (cancelled) return;

      const baseViewport = page.getViewport({ scale: 1 });
      const scaleW = maxW / baseViewport.width;
      const scaleH = maxH / baseViewport.height;
      const fitScale = Math.max(0.2, Math.min(scaleW, scaleH));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      const viewport = page.getViewport({ scale: fitScale * dpr });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.style.width = `${Math.floor(viewport.width / dpr)}px`;
      canvas.style.height = `${Math.floor(viewport.height / dpr)}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, canvas, viewport }).promise;
    };

    const padX = twoUp ? 36 : 24;
    const padY = 20;
    const availW = twoUp ? (size.width - padX) / 2 : size.width - padX;
    const availH = size.height - padY;

    const firstPage = twoUp ? pageIndex * 2 + 1 : pageIndex + 1;
    const secondPage = firstPage + 1;

    renderPageToCanvas(firstPage, canvasLeftRef.current, availW, availH).catch(() => {});
    if (twoUp) {
      renderPageToCanvas(secondPage, canvasRightRef.current, availW, availH).catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageIndex, twoUp, size]);

  if (error) {
    return (
      <div className="stage-empty" ref={containerRef}>
        <p>{error}</p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`pdf-stage ${invert ? 'pdf-invert' : ''} ${twoUp ? 'pdf-two-up' : ''}`}
    >
      <canvas ref={canvasLeftRef} className="pdf-canvas" />
      {twoUp && <canvas ref={canvasRightRef} className="pdf-canvas" />}
    </div>
  );
}
