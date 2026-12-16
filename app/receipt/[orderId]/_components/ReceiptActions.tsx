'use client';

import { useState } from 'react';

import styles from './ReceiptActions.module.css';
import Symbol from '@/components/ui/Symbol/Symbol';
import { captureReceiptCardBlob, getReceiptShareCaption } from '@/lib/receipt';

interface ReceiptActionsProps {
  fileName: string;
  trackingUrl?: string;
}

/** Shares a file via the native share sheet when available (mobile), or
 *  falls back to a direct browser download (desktop, or any browser
 *  without file-sharing support) — either way the user ends up with the
 *  file, just via whichever mechanism their device actually supports. */
async function shareOrDownload(file: File, downloadName: string, text?: string) {
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({
        files: [file],
        ...(text ? { text } : {}),
      });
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

export default function ReceiptActions({ fileName, trackingUrl }: ReceiptActionsProps) {
  const [busy, setBusy] = useState<'image' | 'pdf' | null>(null);
  const shareCaption = getReceiptShareCaption(trackingUrl);

  const handleShareImage = async () => {
    setBusy('image');
    try {
      const node = document.getElementById('receipt-card');
      if (!node) throw new Error('Receipt not found');
      const blob = await captureReceiptCardBlob(node);
      const file = new File([blob], `${fileName}.png`, { type: 'image/png' });
      await shareOrDownload(file, `${fileName}.png`, shareCaption);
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
      const node = document.getElementById('receipt-card');
      if (!node) throw new Error('Receipt not found');
      const blob = await captureReceiptCardBlob(node);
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
