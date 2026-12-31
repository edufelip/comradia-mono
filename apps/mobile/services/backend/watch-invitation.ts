import type { Backend } from './types';

/**
 * During browser sign-up the operator can create a grant as the initial listen
 * opens. If the first server result is empty and stays empty, establish a fresh
 * watch once. Never infer permission from a timeout or from the old listener.
 */
export function watchInvitation(
  subscribe: (onGrant: (expiresAt: number | null) => void, onError: () => void) => () => void,
  notify: Parameters<Backend['onPilotAccess']>[1],
  fail: () => void,
): () => void {
  let generation = 0;
  let initial = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stop: () => void;
  function start() {
    const watch = ++generation;
    stop = subscribe(
      (expiresAt) => {
        if (watch !== generation) return;
        if (expiresAt !== null) clearTimeout(timer);
        if (initial && expiresAt === null) {
          timer = setTimeout(() => {
            if (watch !== generation) return;
            generation++;
            stop();
            start();
          }, 2500);
        }
        initial = false;
        notify(expiresAt);
      },
      () => {
        if (watch !== generation) return;
        clearTimeout(timer);
        fail();
      },
    );
  }
  start();
  return () => {
    generation++;
    clearTimeout(timer);
    stop();
  };
}
