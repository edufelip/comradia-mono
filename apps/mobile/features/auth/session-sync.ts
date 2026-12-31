import { INITIAL_DISCOVERY, useDiscoveryStore } from '@/features/discovery/discovery-store';
import { useOnboardingStore } from '@/features/onboarding/onboarding-store';
import type { Backend } from '@/services/backend/types';

import { INITIAL_SESSION, useSessionStore } from './session-store';

/** Authorization is live, independent of the longer-lived Firebase Auth session. */
export function syncSession(backend: Backend): () => void {
  let generation = 0;
  let stopAccess: (() => void) | undefined;
  const stopAuth = backend.onAuthChanged((user) => {
    const auth = ++generation;
    stopAccess?.();
    stopAccess = undefined;
    const previous = useSessionStore.getState().user;
    if (previous && previous.uid !== user?.uid) {
      useOnboardingStore.getState().reset();
      useDiscoveryStore.setState(INITIAL_DISCOVERY);
    }
    if (!user) {
      useSessionStore.getState().setSignedOut();
      return;
    }
    // Retain the draft owner's identity while waiting, even if Auth changes mid-retry.
    useSessionStore.setState({ ...INITIAL_SESSION, user });
    let revision = 0;
    let timer: ReturnType<typeof setTimeout>;
    let profileTimeout: ReturnType<typeof setTimeout> | undefined;
    let admitted = false;
    let deadline = 0;
    const unavailable = () => {
      if (auth !== generation) return;
      clearTimeout(timer);
      clearTimeout(profileTimeout);
      revision++;
      admitted = false;
      useSessionStore.getState().setProfileError(user);
    };
    timer = setTimeout(unavailable, 15000);
    const unsubscribe = backend.onPilotAccess(
      user.uid,
      (expiresAt) => {
        if (auth !== generation) return;
        clearTimeout(timer);
        deadline = expiresAt ?? 0;
        const checkExpiry = () => {
          if (auth !== generation) return false;
          const remaining = deadline - Date.now();
          if (!(remaining > 0)) {
            clearTimeout(profileTimeout);
            revision++;
            admitted = false;
            useOnboardingStore.getState().reset();
            useDiscoveryStore.setState(INITIAL_DISCOVERY);
            useSessionStore.setState({ status: 'restricted', user, profile: null });
            return false;
          }
          timer = setTimeout(checkExpiry, Math.min(remaining, 2_147_483_647));
          return true;
        };
        if (!checkExpiry() || admitted) return;
        admitted = true;
        const request = ++revision;
        const current = () => auth === generation && request === revision;
        profileTimeout = setTimeout(unavailable, 15000);
        void backend.getProfile(user.uid).then(
          (profile) => {
            if (!current()) return;
            clearTimeout(profileTimeout);
            if (deadline <= Date.now()) {
              clearTimeout(timer);
              checkExpiry();
            } else useSessionStore.getState().setSignedIn(user, profile);
          },
          () => {
            if (current()) unavailable();
          },
        );
      },
      unavailable,
    );
    stopAccess = () => {
      clearTimeout(timer);
      clearTimeout(profileTimeout);
      unsubscribe();
    };
  });
  return () => {
    generation++;
    stopAccess?.();
    stopAuth();
  };
}
