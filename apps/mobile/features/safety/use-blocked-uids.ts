import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import type { Backend } from '@/services/backend/types';

/** The one backend call the safety surfaces need to know who to hide. */
export type BlockedBackend = Pick<Backend, 'listBlockedUids'>;

/**
 * The uids I must hide: people I blocked plus people who blocked me. Reads once when the
 * screen mounts and again every time it regains focus, so a block made in the safety modal
 * shows up in Matches and Chat without a reload.
 */
export function useBlockedUids(backend: BlockedBackend, uid: string | undefined) {
  const [result, setResult] = useState<{
    uid: string;
    ids: string[] | null;
  } | null>(null);
  const request = useRef(0);

  const refresh = useCallback(async () => {
    if (!uid) return;
    const current = ++request.current;
    setResult(null);
    try {
      const ids = await backend.listBlockedUids(uid);
      if (current === request.current) setResult({ uid, ids });
    } catch {
      // A failed read is not an empty block list. Do not show unverified cards.
      if (current === request.current) setResult({ uid, ids: null });
    }
  }, [backend, uid]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      return () => {
        request.current += 1;
      };
    }, [refresh]),
  );

  const ids = result?.uid === uid ? result?.ids : undefined;
  return {
    blockedUids: ids ?? [],
    blockStatus: ids === undefined ? 'loading' : ids === null ? 'error' : 'ready',
    refresh,
  };
}
