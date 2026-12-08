import type React from 'react';

interface MeasurementGridKeyDownOptions {
  /** Ordered list of focusable measurement inputs (or nulls for unmounted slots). */
  getInputs: () => Array<HTMLInputElement | null>;
  /** Index of the currently focused input inside `getInputs()`. */
  currentIndex: number;
  /** Optional fallback when pressing Enter on the final input. */
  onLastEnter?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}

/**
 * Computes the visual number of columns in the current grid row by comparing
 * `getBoundingClientRect().top` across sibling inputs. Falls back to 2 in
 * non-layout environments (e.g. happy-dom tests).
 */
function detectColumnCount(inputs: HTMLInputElement[], fallback = 2): number {
  if (inputs.length < 2) return 1;
  const firstTop = inputs[0].getBoundingClientRect().top;
  if (firstTop === 0 && inputs[1].getBoundingClientRect().top === 0) {
    return fallback;
  }
  let cols = 1;
  for (let i = 1; i < inputs.length; i++) {
    if (Math.abs(inputs[i].getBoundingClientRect().top - firstTop) < 8) {
      cols++;
    } else {
      break;
    }
  }
  return Math.max(1, cols);
}

function focusAndSelect(el: HTMLInputElement | null | undefined) {
  if (!el) return;
  el.focus();
  try {
    el.select();
  } catch {
    // Some input types do not support .select()
  }
}

/**
 * Shared PC keyboard navigation for measurement grids (Customer Profile & Order Creation).
 * - ArrowRight: moves to next field when cursor is at the end (or entire value is selected)
 * - ArrowLeft: moves to previous field when cursor is at start (or entire value is selected)
 * - ArrowDown / ArrowUp: jumps one row down / up in the same visual grid column
 * - Enter: advances to next field (or triggers `onLastEnter` / blur on the last field)
 */
export function handleMeasurementGridKeyDown(
  e: React.KeyboardEvent<HTMLInputElement>,
  { getInputs, currentIndex, onLastEnter }: MeasurementGridKeyDownOptions
): void {
  const key = e.key;
  if (
    key !== 'Enter' &&
    key !== 'ArrowRight' &&
    key !== 'ArrowLeft' &&
    key !== 'ArrowDown' &&
    key !== 'ArrowUp'
  ) {
    return;
  }

  const input = e.currentTarget;
  const valLen = input.value.length;
  const selStart = input.selectionStart;
  const selEnd = input.selectionEnd;
  const allSelected = selStart === 0 && selEnd === valLen && valLen > 0;

  // Preserve in-field digit editing unless cursor is at the boundary
  if (key === 'ArrowRight' && !allSelected && selStart !== null && selStart < valLen) {
    return;
  }
  if (key === 'ArrowLeft' && !allSelected && selStart !== null && selStart > 0) {
    return;
  }

  const rawInputs = getInputs();
  const activeInputs = rawInputs.filter((el): el is HTMLInputElement => Boolean(el));
  if (activeInputs.length === 0) return;

  const domIdx = activeInputs.indexOf(input);
  const idx = domIdx >= 0 ? domIdx : currentIndex;

  if (key === 'Enter') {
    e.preventDefault();
    const next = activeInputs[idx + 1];
    if (next) {
      focusAndSelect(next);
    } else if (onLastEnter) {
      onLastEnter(e);
    } else {
      input.blur();
    }
    return;
  }

  if (key === 'ArrowRight') {
    const next = activeInputs[idx + 1];
    if (next) {
      e.preventDefault();
      focusAndSelect(next);
    }
    return;
  }

  if (key === 'ArrowLeft') {
    const prev = activeInputs[idx - 1];
    if (prev) {
      e.preventDefault();
      focusAndSelect(prev);
    }
    return;
  }

  if (key === 'ArrowDown' || key === 'ArrowUp') {
    e.preventDefault();
    const cols = detectColumnCount(activeInputs);
    const targetIdx = key === 'ArrowDown' ? idx + cols : idx - cols;
    if (targetIdx >= 0 && targetIdx < activeInputs.length) {
      focusAndSelect(activeInputs[targetIdx]);
    } else if (key === 'ArrowDown' && idx + 1 < activeInputs.length) {
      focusAndSelect(activeInputs[activeInputs.length - 1]);
    } else if (key === 'ArrowUp' && idx > 0) {
      focusAndSelect(activeInputs[0]);
    }
  }
}

