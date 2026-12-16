import { useState } from 'react';
import { errorMessage } from './api';

/** Busy and error state for a form that sends one request at a time. */
export function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (task: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return { busy, error, setError, run };
}

/** A key that makes a repeated payment request return the first receipt instead of recording twice. */
export const newRequestKey = () => `m${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

export const isoToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
