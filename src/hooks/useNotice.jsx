import { useCallback, useEffect, useState } from 'react';

export function useNotice() {
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(''), 4200);
    return () => window.clearTimeout(timer);
  }, [notice]);
  return [notice, useCallback(text => setNotice(text), [])];
}
