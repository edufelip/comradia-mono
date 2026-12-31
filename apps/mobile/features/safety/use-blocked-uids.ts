import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Backend } from '@/services/backend/types';

export type BlockedBackend = Pick<Backend, 'onBlockedUids'>;

/** Keep both sides of a block current, even when the recipient stays on the same screen. */
export function useBlockedUids(
  backend: BlockedBackend,
  uid: string | undefined,
  onUnblock?: () => void,
) {
  const [result, setResult] = useState<{
    uid: string;
    ids: string[] | null;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(() => setAttempt((value) => value + 1), []);

  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) firstFocus.current = false;
      else refresh();
    }, [refresh]),
  );

  // Keep mounted tabs current. Reopening a tab must not flash the old card or a loader.
  useEffect(() => {
    if (!uid) return;
    let active = true;
    setResult((prior) => (prior?.uid === uid && prior.ids ? prior : null));
    let last: string[] | undefined;
    const update = (ids: string[] | null) => {
      if (!active) return;
      setResult({ uid, ids });
      // A previously denied card is absent from the match snapshot. Refresh once on unblock.
      if (ids && last?.some((id) => !ids.includes(id))) onUnblock?.();
      last = ids ?? undefined;
    };
    const stop = backend.onBlockedUids(uid, update, () => update(null));
    return () => {
      active = false;
      stop();
    };
  }, [backend, uid, attempt, onUnblock]);

  const ids = result?.uid === uid ? result?.ids : undefined;
  return {
    blockedUids: ids ?? [],
    blockStatus: ids === undefined ? 'loading' : ids === null ? 'error' : 'ready',
    refresh,
  };
}
