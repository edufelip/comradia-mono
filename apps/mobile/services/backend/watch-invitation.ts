import type { Backend } from './types';

type Notify = Parameters<Backend['onPilotAccess']>[1];

/**
 * A grant written as the watch opens can be missing from its first snapshot.
 * Recheck once through an independent server transaction. Keep the live watch
 * active and discard the read if anything changed while it was in flight.
 */
export function watchInvitation(
  subscribe: (onGrant: Notify, onError: () => void) => () => void,
  readServer: () => Promise<number | null>,
  notify: Notify,
  fail: () => void,
): () => void {
  let revision = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active = true;

  const stop = subscribe(
    (expiresAt) => {
      if (!active) return;
      clearTimeout(timer);
      const observed = ++revision;
      if (observed === 1 && expiresAt === null) {
        timer = setTimeout(() => {
          void readServer().then(
            (current) => {
              if (active && observed === revision && current !== null) notify(current);
            },
            // A failed recheck leaves the account restricted and still listening.
            () => undefined,
          );
        }, 2500);
      }
      notify(expiresAt);
    },
    () => {
      if (!active) return;
      revision++;
      clearTimeout(timer);
      fail();
    },
  );
  return () => {
    active = false;
    clearTimeout(timer);
    stop();
  };
}
