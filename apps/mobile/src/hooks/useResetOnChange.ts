import { useState } from 'react';

/**
 * Runs `reset` during render whenever `dep` changes (React's "adjust state when a prop changes" pattern).
 * Used by bottom-sheet forms to restore defaults each time they open for a new record.
 */
export function useResetOnChange<T>(dep: T, reset: (dep: T) => void) {
  const [previous, setPrevious] = useState<{ value: T } | null>(null);
  if (previous === null || !Object.is(previous.value, dep)) {
    setPrevious({ value: dep });
    reset(dep);
  }
}
