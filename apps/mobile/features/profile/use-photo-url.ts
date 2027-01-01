import { useEffect, useState } from 'react';
import { backend } from '@/services/backend';

/** Temporary local URI for a `photoPath`; null while loading, when there is no photo, or on error. */
export function usePhotoUrl(path: string | null): string | null {
  const [url, setUrl] = useState<{ path: string; url: string } | null>(null);

  useEffect(() => {
    setUrl(null);
    if (!path) return;
    let release: (() => void) | undefined;
    let active = true;
    backend
      .photoUrl(path)
      .then((next) => {
        if (!active) {
          next.release();
          return;
        }
        release = next.release;
        setUrl({ path, url: next.uri });
      })
      // A missing or unreadable photo falls back to the placeholder.
      .catch(() => {});
    return () => {
      active = false;
      release?.();
    };
  }, [path]);

  return path && url?.path === path ? url.url : null;
}
