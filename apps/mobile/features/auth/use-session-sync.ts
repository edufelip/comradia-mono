import { useEffect } from 'react';

import { backend } from '@/services/backend';

import { useSessionStore } from './session-store';
import { syncSession } from './session-sync';

export function useSessionSync() {
  const retry = useSessionStore((state) => state.retry);
  useEffect(() => syncSession(backend), [retry]);
}
