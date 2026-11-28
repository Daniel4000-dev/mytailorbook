'use client';

import { useState } from 'react';

import styles from './ReceiptActions.module.css';
import Symbol from '@/components/ui/Symbol/Symbol';

interface ReceiptActionsProps {
  fileName: string;
}

/** Renders the actual on-screen #receipt-card DOM node to a PNG via
 *  html-to-image — this is what both "Share as Image" and "Share as PDF"
 *  build from, so the shared file always matches exactly what the tailor
 *  sees on screen, not a separately-maintained layout.
 *
 *  Exception: theme. The card is captured with whatever data-theme is
 *  active on the sender's phone at that instant — if that's dark, the
 *  shared file permanently bakes in a dark card, while the canvas
 *  `backgroundColor` below still forces plain white, leaving a
 *  mismatched white sliver around the rounded corners. A shared
 *  receipt has no "app theme" once it leaves the phone (same reasoning
 *  as the @media print override in page.module.css) so capture always
 *  forces the canonical light/paper look, then restores whatever the
 *  tailor actually had set. */
async function captureReceiptPng(): Promise<Blob> {
  const node = document.getElementById('receipt-card');
  if (!node) throw new Error('Receipt not found');
  const root = document.documentElement;
  const priorTheme = root.getAttribute('data-theme');
  root.setAttribute('data-theme', 'light');
  try {
    const { toBlob } = await import('html-to-image');
    const cardWidth = Math.min(Math.max(node.clientWidth || 400, 360), 440);
    const blob = await toBlob(node, {
      pixelRatio: 2.5,
      backgroundColor: '#ffffff',
      width: cardWidth,
      style: {
        width: `${cardWidth}px`,
        maxWidth: `${cardWidth}px`,
        margin: '0',
        boxSizing: 'border-box',
        boxShadow: 'none',
        borderRadius: '0',
      },
    });
    if (!blob) throw new Error('Could not render receipt');
    return blob;
  } finally {
    if (priorTheme) root.setAttribute('data-theme', priorTheme);
    else root.removeAttribute('data-theme');
  }
}

/** Shares a file via the native share sheet when available (mobile), or
 *  falls back to a direct browser download (desktop, or any browser
 *  without file-sharing support) — either way the user ends up with the
 *  file, just via whichever mechanism their device actually supports. */
async function shareOrDownload(file: File, downloadName: string) {
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      // Fall through to download if sharing failed for a non-cancel reason.
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = downloadName;
  a.click();
  URL.revokeObjectURL(url);
}

export default function ReceiptActions({ fileName }: ReceiptActionsProps) {
  const [busy, setBusy] = useState<'image' | 'pdf' | null>(null);

  const handleShareImage = async () => {
    setBusy('image');
    try {
      const blob = await captureReceiptPng();
      const file = new File([blob], `${fileName}.png`, { type: 'image/png' });
      await shareOrDownload(file, `${fileName}.png`);
    } catch {
      // Fall back to native print/save dialog if image canvas fails
      window.print();
    } finally {
      setBusy(null);
    }
  };

  const handleSharePdf = async () => {
    setBusy('pdf');
    try {
      const blob = await captureReceiptPng();
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.readAsDataURL(blob);
      });
      const img = new Image();
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = dataUrl;
      });

      const { jsPDF } = await import('jspdf');
      // Points, sized to the receipt's own pixel aspect ratio at 72dpi
      // (rather than fitting it onto a fixed A4/Letter page) so the PDF
      // is exactly the receipt, not the receipt awkwardly centered on a
      // mostly-blank page.
      const pdf = new jsPDF({
        orientation: img.height > img.width ? 'portrait' : 'landscape',
        unit: 'pt',
        format: [img.width / 2, img.height / 2],
      });
      pdf.addImage(dataUrl, 'PNG', 0, 0, img.width / 2, img.height / 2);
      const pdfBlob = pdf.output('blob');
      const file = new File([pdfBlob], `${fileName}.pdf`, { type: 'application/pdf' });
      await shareOrDownload(file, `${fileName}.pdf`);
    } catch {
      // Fall back to native print/save dialog if PDF synthesis fails
      window.print();
    } finally {
      setBusy(null);
    }
  };

  const handleThermalPrint = () => {
    const card = document.getElementById('receipt-card');
    if (card) {
      card.classList.add('thermal-print-mode');
      const handleAfterPrint = () => {
        card.classList.remove('thermal-print-mode');
        window.removeEventListener('afterprint', handleAfterPrint);
      };
      window.addEventListener('afterprint', handleAfterPrint);
      window.print();
    } else {
      window.print();
    }
  };

  return (
    <div className={`${styles.actions} noPrint`}>
      <button type="button" className={styles.actionBtn} onClick={handleShareImage} disabled={busy !== null}>
        {busy === 'image' ? <Symbol name="progress_activity" className="global-spinner" /> : <Symbol name="image" />} Image
      </button>
      <button type="button" className={styles.actionBtn} onClick={handleSharePdf} disabled={busy !== null}>
        {busy === 'pdf' ? <Symbol name="progress_activity" className="global-spinner" /> : <Symbol name="picture_as_pdf" />} PDF
      </button>
      <button type="button" className={styles.actionBtn} onClick={handleThermalPrint} disabled={busy !== null} title="Thermal 58mm/80mm roll printer format">
        <Symbol name="receipt" /> Thermal Roll
      </button>
      <button type="button" className={styles.printBtn} onClick={() => window.print()} disabled={busy !== null}>
        <Symbol name="print" /> Print
      </button>
    </div>
  );
}
