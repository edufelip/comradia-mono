import type { Unsubscribe } from './types';

type Snapshot = {
  docs: readonly { id: string }[];
  metadata: { fromCache: boolean; hasPendingWrites: boolean };
};
type Watch = (emit: (snapshot: Snapshot) => void, fail: () => void) => Unsubscribe;

/** A cached empty list cannot clear a block. Wait for server confirmation in both directions. */
export function watchBlockLists(
  mine: Watch,
  theirs: Watch,
  emit: (ids: string[]) => void,
  fail: () => void,
): Unsubscribe {
  let active = true;
  const lists: [string[]?, string[]?] = [];
  let unavailable = false;
  const stopWithError = () => {
    if (!active) return;
    active = false;
    clearTimeout(timeout);
    if (!unavailable) fail();
  };
  const timeout = setTimeout(stopWithError, 15000);
  const subscribe = (watch: Watch, index: number) =>
    watch((snapshot) => {
      if (!active || snapshot.metadata.hasPendingWrites) return;
      if (snapshot.metadata.fromCache) {
        // Firestore can briefly re-evaluate a query against its local cache during a
        // remote removal. Hide the card, but let a fresh server snapshot recover the view.
        if (lists[index]) {
          lists[index] = undefined;
          if (!unavailable) fail();
          unavailable = true;
        }
        return;
      }
      lists[index] = snapshot.docs.map(({ id }) => id);
      const [outgoing, incoming] = lists;
      if (outgoing && incoming) {
        clearTimeout(timeout);
        unavailable = false;
        emit([...new Set([...outgoing, ...incoming])]);
      }
    }, stopWithError);
  const stopMine = subscribe(mine, 0);
  const stopTheirs = subscribe(theirs, 1);
  return () => {
    active = false;
    clearTimeout(timeout);
    stopMine();
    stopTheirs();
  };
}
