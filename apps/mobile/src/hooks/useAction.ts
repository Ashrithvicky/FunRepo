import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useToast } from '../components/Toast';

interface ActionOptions<R> {
  success?: string | ((result: R) => string);
  invalidate?: QueryKey[];
  onSuccess?: (result: R) => void;
}

export const errorMessage = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Please try again.');

/**
 * Runs an async write: tracks loading/error for inline display, toasts success and
 * invalidates the listed query keys. Returns undefined when the call failed.
 */
export function useAction<A extends unknown[], R>(fn: (...args: A) => Promise<R>, options: ActionOptions<R> = {}) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef({ fn, options });
  useEffect(() => {
    latest.current = { fn, options };
  });

  const run = useCallback(
    async (...args: A): Promise<R | undefined> => {
      setLoading(true);
      setError(null);
      try {
        const result = await latest.current.fn(...args);
        const { success, invalidate, onSuccess } = latest.current.options;
        if (invalidate) await Promise.all(invalidate.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
        if (success) toast.show(typeof success === 'function' ? success(result) : success);
        onSuccess?.(result);
        return result;
      } catch (e) {
        setError(errorMessage(e));
        return undefined;
      } finally {
        setLoading(false);
      }
    },
    [queryClient, toast],
  );

  return { run, loading, error, reset: () => setError(null) };
}
