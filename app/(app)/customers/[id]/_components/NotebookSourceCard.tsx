'use client';

import { useEffect, useState } from 'react';
import Symbol from '@/components/ui/Symbol/Symbol';
import {
  getCustomerNotebookScansAction,
  type NotebookScanRecord,
} from '@/app/actions/notebookImport';

interface NotebookSourceCardProps {
  shopId: string;
  customerId: string;
}

export default function NotebookSourceCard({ shopId, customerId }: NotebookSourceCardProps) {
  const [scans, setScans] = useState<NotebookScanRecord[]>([]);
  const [zoomedUrl, setZoomedUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getCustomerNotebookScansAction({ shopId, customerId })
      .then((res) => {
        if (active && res.scans?.length) {
          setScans(res.scans);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [shopId, customerId]);

  if (scans.length === 0) return null;

  return (
    <>
      <section
        style={{
          marginTop: '14px',
          padding: '14px 16px',
          borderRadius: '14px',
          background: 'var(--sf-bg-surface)',
          border: '1px solid var(--sf-border-light, #e2e8f0)',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}
        aria-label="Original notebook source pages"
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Symbol name="menu_book" size={16} />
            <strong style={{ fontSize: '13.5px', color: 'var(--sf-text-primary)' }}>
              Original Notebook Page
            </strong>
          </div>
          <span style={{ fontSize: '11.5px', color: 'var(--sf-text-tertiary)' }}>
            Handwritten proof
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {scans.map((scan) => (
            <div
              key={scan.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                padding: '10px 12px',
                borderRadius: '10px',
                background: 'var(--sf-bg-surface-elevated, #f8fafc)',
                border: '1px solid var(--sf-border-light, #e2e8f0)',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--sf-text-primary)' }}>
                  {scan.notebookLabel || 'Measurement Notebook'}
                  {scan.pageNumber ? ` · Page ${scan.pageNumber}` : ''}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--sf-text-secondary)' }}>
                  Scanned{' '}
                  {new Date(scan.createdAt).toLocaleDateString('en-NG', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </div>
              </div>
              {scan.imageUrl && (
                <button
                  type="button"
                  onClick={() => setZoomedUrl(scan.imageUrl)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '6px 12px',
                    borderRadius: '999px',
                    border: '1px solid rgba(79, 70, 229, 0.25)',
                    background: 'rgba(79, 70, 229, 0.08)',
                    color: 'var(--sf-brand-indigo, #4f46e5)',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <Symbol name="visibility" size={13} />
                  <span>View Page</span>
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {zoomedUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Original notebook page"
          onClick={() => setZoomedUrl(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1200,
            background: 'rgba(10, 12, 20, 0.88)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
        >
          <button
            type="button"
            onClick={() => setZoomedUrl(null)}
            aria-label="Close page preview"
            style={{
              position: 'absolute',
              top: '18px',
              right: '18px',
              width: '40px',
              height: '40px',
              borderRadius: '999px',
              border: '1px solid rgba(255, 255, 255, 0.25)',
              background: 'rgba(15, 23, 42, 0.8)',
              color: '#ffffff',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <Symbol name="close" size={20} />
          </button>
          <img
            src={zoomedUrl}
            alt="Original handwritten notebook page"
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: '96vw',
              maxHeight: '90dvh',
              objectFit: 'contain',
              borderRadius: '12px',
            }}
          />
        </div>
      )}
    </>
  );
}

