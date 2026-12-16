'use client';

import { useEffect, useRef, useState } from 'react';

const NON_KEYBOARD_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'file',
  'range',
  'color',
  'hidden',
  'image',
]);

function isTextEntryElement(el: EventTarget | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') {
    const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
    return !NON_KEYBOARD_INPUT_TYPES.has(type);
  }
  return false;
}

/**
 * Detects whether a mobile/tablet soft keyboard is currently open so sticky
 * bottom CTAs can step out of the way while the user types.
 *
 * Combines focus tracking on text inputs with VisualViewport height delta so it
 * works across iOS Safari/WKWebView, Android Chrome, and Android Capacitor
 * WebView (both adjustResize and adjustPan).
 */
export function useMobileKeyboardOpen(maxViewportWidth = 1023): boolean {
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const baselineHeightRef = useRef<number>(0);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const getViewportHeight = () =>
      window.visualViewport?.height ?? window.innerHeight;

    const isMobileWidth = () => window.innerWidth <= maxViewportWidth;

    baselineHeightRef.current = getViewportHeight();

    const clearBlurTimer = () => {
      if (blurTimerRef.current) {
        clearTimeout(blurTimerRef.current);
        blurTimerRef.current = null;
      }
    };

    const handleFocusIn = (e: FocusEvent) => {
      if (!isMobileWidth()) return;
      if (isTextEntryElement(e.target)) {
        clearBlurTimer();
        setKeyboardOpen(true);
      }
    };

    const handleFocusOut = () => {
      clearBlurTimer();
      blurTimerRef.current = setTimeout(() => {
        if (!isMobileWidth()) {
          setKeyboardOpen(false);
          return;
        }
        if (isTextEntryElement(document.activeElement)) return;
        const currentH = getViewportHeight();
        const dropped = baselineHeightRef.current - currentH;
        if (dropped <= 140) {
          setKeyboardOpen(false);
        }
      }, 120);
    };

    const handleViewportResize = () => {
      if (!isMobileWidth()) {
        setKeyboardOpen(false);
        return;
      }
      const currentH = getViewportHeight();
      if (currentH > baselineHeightRef.current) {
        baselineHeightRef.current = currentH;
      }
      const dropped = baselineHeightRef.current - currentH;
      if (dropped > 140) {
        clearBlurTimer();
        setKeyboardOpen(true);
      } else if (dropped <= 80 && !isTextEntryElement(document.activeElement)) {
        setKeyboardOpen(false);
      } else if (dropped <= 40) {
        // Handles Android back-button keyboard dismissal while an input retains focus
        setKeyboardOpen(false);
      }
    };

    const handleOrientationChange = () => {
      baselineHeightRef.current = getViewportHeight();
      setKeyboardOpen(false);
    };

    document.addEventListener('focusin', handleFocusIn, true);
    document.addEventListener('focusout', handleFocusOut, true);
    window.visualViewport?.addEventListener('resize', handleViewportResize);
    window.addEventListener('resize', handleViewportResize);
    window.addEventListener('orientationchange', handleOrientationChange);

    return () => {
      clearBlurTimer();
      document.removeEventListener('focusin', handleFocusIn, true);
      document.removeEventListener('focusout', handleFocusOut, true);
      window.visualViewport?.removeEventListener('resize', handleViewportResize);
      window.removeEventListener('resize', handleViewportResize);
      window.removeEventListener('orientationchange', handleOrientationChange);
    };
  }, [maxViewportWidth]);

  return keyboardOpen;
}
