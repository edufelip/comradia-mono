import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp, getApps, initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import {
  connectAuthEmulator,
  deleteUser,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut as firebaseSignOut,
  type ConfirmationResult,
  type User,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  connectFirestoreEmulator,
  doc,
  documentId,
  endBefore,
  getDoc,
  getDocs,
  initializeFirestore,
  limit,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  startAfter,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import {
  connectStorageEmulator,
  deleteObject,
  getBlob,
  getStorage,
  listAll,
  ref,
  uploadBytes,
} from 'firebase/storage';
import { buildProfileEdits } from '@/features/profile/profile-edits';
import {
  newPhotoId,
  PHOTO_MAX_BYTES,
  PHOTO_METADATA,
  photoPathFor,
} from '@/features/profile/profile-schema';
import { shouldInitializeWebAppCheck, webAppCheckConfiguration } from './app-check';
import { chunk, DELETE_BATCH_SIZE } from './batches';
import { watchBlockLists } from './blocked-stream';
import {
  AUTH_EMULATOR_PORT,
  DEMO_PROJECT_ID,
  DISCOVERY_PAGE_SIZE,
  emulatorHost,
  FIRESTORE_EMULATOR_PORT,
  STORAGE_EMULATOR_PORT,
} from './config';
import { BackendError, toBackendError } from './errors';
import {
  cachedProfile,
  chatMatch,
  collectDiscoveryCandidates,
  invalidateDisappearedProfiles,
  isPermissionDenied,
  mapWithConcurrency,
  matchIdFor,
  matchRow,
  MESSAGE_MAX,
  MESSAGE_PAGE_SIZE,
  otherUid,
  processQueryPages,
  reconcileLikePairs,
  reportIdFor,
  toPublicProfile,
} from './shared';
import { watchInvitation } from './watch-invitation';
import type { AuthUser, Backend, ChatMessage, LikeResult, Match } from './types';

const host = emulatorHost();

// Web config is public by design (security comes from Auth + Firestore rules). With the
// emulators, always use the demo project so tests never reach a real one.
const app = getApps().length
  ? getApp()
  : initializeApp(
      host
        ? {
            apiKey: 'demo-api-key',
            authDomain: `${DEMO_PROJECT_ID}.firebaseapp.com`,
            projectId: DEMO_PROJECT_ID,
            storageBucket: `${DEMO_PROJECT_ID}.appspot.com`,
          }
        : {
            apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
            authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
            projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
            appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
            storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
          },
    );

const recaptchaEnterpriseSiteKey = process.env.EXPO_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY?.trim();
// Expo Router can evaluate this module during server rendering. App Check's web
// provider reads `document`, so only initialize it in the browser runtime.
if (
  shouldInitializeWebAppCheck(host, recaptchaEnterpriseSiteKey, typeof document !== 'undefined')
) {
  initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(recaptchaEnterpriseSiteKey!),
    isTokenAutoRefreshEnabled: true,
  });
} else if (webAppCheckConfiguration(host, recaptchaEnterpriseSiteKey) === 'missing-site-key') {
  console.error(
    'Firebase App Check is not configured for this web app. Set EXPO_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY; Firestore and Storage requests to projects enforcing App Check will be rejected.',
  );
}

const auth = getAuth(app);
// WebKit buffers Firestore's streaming channel: after a reload, query results arrived
// ~30 s late. Plain long-polling requests avoid that on every browser.
// shortcut: memory cache is deliberate for now to keep Playwright browser contexts isolated.
const db = initializeFirestore(app, { experimentalForceLongPolling: true });
const storage = getStorage(app);

if (host) {
  connectAuthEmulator(auth, `http://${host}:${AUTH_EMULATOR_PORT}`, { disableWarnings: true });
  connectFirestoreEmulator(db, host, FIRESTORE_EMULATOR_PORT);
  connectStorageEmulator(storage, host, STORAGE_EMULATOR_PORT);
  // The emulator never sends real SMS, so skip the reCAPTCHA challenge.
  auth.settings.appVerificationDisabledForTesting = true;
}

let pendingConfirmation: ConfirmationResult | null = null;
let recaptcha: RecaptchaVerifier | null = null;

/** A fresh verifier per attempt: a used one never fires again, which broke "resend". */
function invisibleRecaptcha(): RecaptchaVerifier {
  recaptcha?.clear();
  let container = document.getElementById('recaptcha-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'recaptcha-container';
    document.body.appendChild(container);
  }
  recaptcha = new RecaptchaVerifier(auth, container, { size: 'invisible' });
  return recaptcha;
}

function toAuthUser(user: User): AuthUser {
  return {
    uid: user.uid,
    phoneNumber: user.phoneNumber,
    email: user.email,
    displayName: user.displayName,
  };
}

async function run<T>(task: () => Promise<T>): Promise<T> {
  try {
    return await task();
  } catch (error) {
    throw toBackendError(error);
  }
}

type Snapshot = { id: string; data(): Record<string, unknown> };

const profiles = new Map<string, Promise<Record<string, unknown> | null>>();
const matchProfileIds = new Map<string, Set<string>>();

async function readProfileData(uid: string): Promise<Record<string, unknown> | null> {
  const snapshot = await getDoc(doc(db, 'profiles', uid));
  return snapshot.data() ?? null;
}

function cachedProfileRead(uid: string): Promise<Record<string, unknown> | null> {
  return cachedProfile(profiles, uid, () => readProfileData(uid));
}

function trackMatchProfiles(uid: string, docs: Snapshot[]): void {
  const current = new Set(docs.map((match) => otherUid(match.id, uid)));
  invalidateDisappearedProfiles(profiles, matchProfileIds.get(uid) ?? new Set(), current);
  matchProfileIds.set(uid, current);
}

/** Uploads a picked JPEG under a fresh id and returns its storage path. */
async function uploadPhoto(uid: string, localUri: string): Promise<string> {
  const path = photoPathFor(uid, newPhotoId());
  const blob = await (await fetch(localUri)).blob();
  await uploadBytes(ref(storage, path), blob, PHOTO_METADATA);
  return path;
}

/** Best effort: an orphan file costs storage, but must not fail the caller. */
async function deletePhotoQuietly(path: string): Promise<void> {
  await deleteObject(ref(storage, path)).catch(() => undefined);
}

type DocRef = DocumentReference;

/** Deletes every `ref` in batches that stay under Firestore's 500-write limit. */
async function deleteInBatches(refs: DocRef[]): Promise<void> {
  for (const group of chunk(refs, DELETE_BATCH_SIZE)) {
    const batch = writeBatch(db);
    for (const ref of group) batch.delete(ref);
    await batch.commit();
  }
}

/** A Firestore timestamp as epoch ms; a pending server timestamp reads as null → now. */
function epochMs(value: unknown): number {
  if (typeof value === 'object' && value !== null && 'toMillis' in value) {
    return (value as { toMillis(): number }).toMillis();
  }
  return Date.now();
}

/** My matches, newest first. A match whose other card is unreadable (they blocked me) or
 *  gone is skipped; the denial is never cached, so a later snapshot retries the card. */
async function loadMatches(uid: string, docs: Snapshot[]): Promise<Match[]> {
  const rows = await Promise.all(
    docs.map((match) =>
      matchRow(uid, match.id, epochMs(match.data().createdAt), () =>
        cachedProfileRead(otherUid(match.id, uid)),
      ),
    ),
  );
  // Sorted on the device so the query needs no composite index (users + createdAt).
  return rows.filter((row): row is Match => row !== null).sort((a, b) => b.createdAt - a.createdAt);
}

/** Discovery cursor: `seconds:nanoseconds:profileId` of the last profile read. */
function discoveryCursorOf(snapshot: { id: string; data(): { createdAt?: unknown } }): string {
  const at = snapshot.data().createdAt as Timestamp;
  return `${at.seconds}:${at.nanoseconds}:${snapshot.id}`;
}

function discoveryCursorValues(cursor: string): [Timestamp, string] | undefined {
  const match = /^(\d+):(\d+):(.+)$/.exec(cursor);
  return match ? [new Timestamp(Number(match[1]), Number(match[2])), match[3]] : undefined;
}

export const backend: Backend = {
  onAuthChanged(listener) {
    return onAuthStateChanged(auth, (user) => listener(user ? toAuthUser(user) : null));
  },

  // Sign in with Apple is offered on iPhone only (App Store rule 4.8).
  isAppleSignInAvailable: async () => false,

  signInWithApple: async () => {
    throw new BackendError('unknown');
  },

  signInWithGoogle: () =>
    run(async () => {
      await signInWithPopup(auth, new GoogleAuthProvider());
    }),

  startPhoneSignIn: (e164Phone) =>
    run(async () => {
      pendingConfirmation = await signInWithPhoneNumber(auth, e164Phone, invisibleRecaptcha());
    }),

  confirmPhoneCode: (code) =>
    run(async () => {
      if (!pendingConfirmation) throw new BackendError('no_pending_code');
      await pendingConfirmation.confirm(code);
      pendingConfirmation = null;
    }),

  signOut: () =>
    run(async () => {
      pendingConfirmation = null;
      await firebaseSignOut(auth);
    }),

  onPilotAccess(uid, listener, onError) {
    const forgetMemberData = () => {
      profiles.clear();
      matchProfileIds.clear();
    };
    const failed = () => {
      forgetMemberData();
      onError();
    };
    const invitation = doc(db, 'pilotAccess', uid);
    const expiry = (grant: Record<string, unknown> | undefined) =>
      grant?.active === true && grant.expiresAt instanceof Timestamp
        ? grant.expiresAt.toMillis()
        : null;
    const stop = watchInvitation(
      (notify, fail) => {
        let confirmed = false;
        return onSnapshot(
          invitation,
          { includeMetadataChanges: true },
          (snapshot) => {
            if (snapshot.metadata.hasPendingWrites || snapshot.metadata.fromCache) {
              // Wait for the first server response. Losing it later must hide member content.
              if (confirmed) fail();
              return;
            }
            confirmed = true;
            forgetMemberData();
            notify(expiry(snapshot.data()));
          },
          fail,
        );
      },
      // A second getDoc or watch can reuse the same stale listen target.
      () => runTransaction(db, async (tx) => expiry((await tx.get(invitation)).data())),
      listener,
      failed,
    );
    return () => {
      stop();
      forgetMemberData();
    };
  },

  // A restricted account cannot read the member data required by client cleanup.
  // The Auth deletion trigger removes its grant and all remaining account data.
  deleteRestrictedAccount: (uid) =>
    run(async () => {
      const user = auth.currentUser;
      if (!user || user.uid !== uid) throw new BackendError('unknown');
      await deleteUser(user);
    }),

  getProfile: (uid) =>
    run(async () => {
      const snapshot = await getDoc(doc(db, 'profiles', uid));
      const data = snapshot.data();
      return data ? toPublicProfile(data) : null;
    }),

  saveOnboarding: (uid, docs, photoUri) =>
    run(async () => {
      const photoPath = photoUri ? await uploadPhoto(uid, photoUri) : null;
      const profile = { ...docs.profile, photoPath };
      const batch = writeBatch(db);
      batch.set(doc(db, 'profiles', uid), {
        ...profile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'users', uid), {
        ...docs.account,
        sensitiveDataConsentAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      try {
        await batch.commit();
      } catch (error) {
        if (photoPath) await deletePhotoQuietly(photoPath);
        throw error;
      }
      return profile;
    }),

  updateProfile: (uid, edits) =>
    run(async () => {
      await updateDoc(doc(db, 'profiles', uid), {
        ...buildProfileEdits(edits),
        updatedAt: serverTimestamp(),
      });
    }),

  setProfilePhoto: (uid, localUri) =>
    run(async () => {
      const current = await getDoc(doc(db, 'profiles', uid));
      const data = current.data();
      const previous = data ? toPublicProfile(data).photoPath : null;
      const next = localUri ? await uploadPhoto(uid, localUri) : null;
      try {
        await updateDoc(doc(db, 'profiles', uid), {
          photoPath: next,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        if (next) await deletePhotoQuietly(next);
        throw error;
      }
      if (previous && previous !== next) await deletePhotoQuietly(previous);
      return next;
    }),

  photoUrl: (path) =>
    run(async () => {
      const bytes = await getBlob(ref(storage, path), PHOTO_MAX_BYTES);
      const uri = URL.createObjectURL(bytes);
      return { uri, release: () => URL.revokeObjectURL(uri) };
    }),

  listDiscovery: (uid) =>
    run(async () => {
      // shortcut: ranking and distance stay client-side until a Cloud Function is justified.
      const key = `comradia.discoveryCursor.${uid}`;
      const saved = await AsyncStorage.getItem(key).catch(() => null);
      const { candidates, resume } = await collectDiscoveryCandidates(
        uid,
        DISCOVERY_PAGE_SIZE,
        5,
        async (cursor) => {
          const page = await getDocs(
            cursor !== undefined
              ? query(
                  collection(db, 'profiles'),
                  orderBy('createdAt'),
                  // The id breaks createdAt ties, so a page ending inside a tie skips no one.
                  orderBy(documentId()),
                  startAfter(...discoveryCursorValues(cursor as string)!),
                  limit(DISCOVERY_PAGE_SIZE),
                )
              : query(
                  collection(db, 'profiles'),
                  orderBy('createdAt'),
                  orderBy(documentId()),
                  limit(DISCOVERY_PAGE_SIZE),
                ),
          );
          return {
            docs: page.docs.map((d) => ({ id: d.id, data: d.data() })),
            cursor: page.docs.length
              ? discoveryCursorOf(page.docs[page.docs.length - 1])
              : undefined,
          };
        },
        async (ids) => {
          const swipePages = await Promise.all(
            chunk(ids, 30).map((group) =>
              getDocs(
                query(collection(db, 'users', uid, 'swipes'), where(documentId(), 'in', group)),
              ),
            ),
          );
          return new Set(swipePages.flatMap((page) => page.docs.map((swipe) => swipe.id)));
        },
        saved && discoveryCursorValues(saved) ? saved : undefined,
      );
      if (typeof resume === 'string')
        await AsyncStorage.setItem(key, resume).catch(() => undefined);
      return candidates;
    }),

  recordSwipe: (uid, targetId, direction) =>
    run(async () => {
      await setDoc(doc(db, 'users', uid, 'swipes', targetId), {
        direction,
        createdAt: serverTimestamp(),
      });
    }),

  like: (uid, targetId) =>
    run<LikeResult>(async () => {
      // A batch cannot see its own writes, so the like back is read first.
      const reverse = await getDoc(doc(db, 'likes', uid, 'from', targetId));
      const matched = reverse.data() !== undefined;
      const matchId = matchIdFor(uid, targetId);
      const batch = writeBatch(db);
      batch.set(doc(db, 'users', uid, 'swipes', targetId), {
        direction: 'like',
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'likes', targetId, 'from', uid), { createdAt: serverTimestamp() });
      if (matched) {
        // Both likes exist once this batch lands, so the rules allow the match.
        batch.set(doc(db, 'matches', matchId), {
          users: [uid, targetId].sort(),
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
      return matched ? { matched: true, matchId } : { matched: false };
    }),

  reconcileMatches: (uid) =>
    run(async () => {
      // Two likes written at the same moment both saw "no like back"; fill in the gap.
      const [likes, swipes, blockedUids] = await Promise.all([
        getDocs(collection(db, 'likes', uid, 'from')),
        getDocs(query(collection(db, 'users', uid, 'swipes'), where('direction', '==', 'like'))),
        backend.listBlockedUids(uid),
      ]);
      const likedMe = new Set(likes.docs.map((d) => d.id));
      await reconcileLikePairs(
        swipes.docs.map((swipe) => swipe.id),
        likedMe,
        new Set(blockedUids),
        async (targetUid) => {
          const matchId = matchIdFor(uid, targetUid);
          const existing = await getDoc(doc(db, 'matches', matchId));
          if (existing.data()) return;
          await setDoc(doc(db, 'matches', matchId), {
            users: [uid, targetUid].sort(),
            createdAt: serverTimestamp(),
          });
        },
      );
    }),

  onMatches: (uid, listener, onError) => {
    // Each snapshot loads profiles; only the latest snapshot's result may reach the screen.
    let latest = 0;
    return onSnapshot(
      query(collection(db, 'matches'), where('users', 'array-contains', uid)),
      (snapshot) => {
        trackMatchProfiles(uid, snapshot.docs);
        const seq = (latest += 1);
        void loadMatches(uid, snapshot.docs).then(
          (matches) => {
            if (seq === latest) listener(matches);
          },
          () => {
            if (seq === latest) onError();
          },
        );
      },
      () => onError(),
    );
  },

  getMatch: (uid, matchId) =>
    run(async () => {
      const snapshot = await getDoc(doc(db, 'matches', matchId));
      const match = snapshot.data();
      if (!match) return null;
      // Recheck profile access for a direct match read, including when a chat regains focus.
      return chatMatch(uid, matchId, epochMs(match.createdAt), () =>
        readProfileData(otherUid(matchId, uid)),
      );
    }),

  onMessages: (matchId, listener, onError) =>
    onSnapshot(
      query(
        collection(db, 'matches', matchId, 'messages'),
        orderBy('createdAt', 'asc'),
        // The newest page, still oldest first.
        limitToLast(MESSAGE_PAGE_SIZE),
      ),
      (snapshot) => {
        listener(
          snapshot.docs.map((message) => {
            const data = message.data();
            return {
              id: message.id,
              from: String(data.from),
              text: String(data.text),
              // Null while my own server timestamp is pending.
              createdAt: data.createdAt ? epochMs(data.createdAt) : null,
            };
          }),
        );
      },
      () => onError(),
    ),

  loadOlderMessages: (matchId, beforeId, limitCount) =>
    run<ChatMessage[]>(async () => {
      // A snapshot cursor carries createdAt and the id, so messages tied with the anchor still load.
      const anchor = await getDoc(doc(db, 'matches', matchId, 'messages', beforeId));
      const page = await getDocs(
        query(
          collection(db, 'matches', matchId, 'messages'),
          orderBy('createdAt', 'asc'),
          endBefore(anchor),
          limitToLast(limitCount ?? MESSAGE_PAGE_SIZE),
        ),
      );
      return page.docs.map((message) => {
        const data = message.data();
        return {
          id: message.id,
          from: String(data.from),
          text: String(data.text),
          createdAt: data.createdAt ? epochMs(data.createdAt) : null,
        };
      });
    }),

  sendMessage: (uid, matchId, text) =>
    run(async () => {
      const trimmed = text.trim();
      if (!trimmed || trimmed.length > MESSAGE_MAX) throw new BackendError('unknown');
      await addDoc(collection(db, 'matches', matchId, 'messages'), {
        from: uid,
        text: trimmed,
        createdAt: serverTimestamp(),
      });
    }),

  blockUser: (uid, targetId) =>
    run(async () => {
      if (uid === targetId) throw new BackendError('unknown');
      const own = doc(db, 'users', uid, 'blocks', targetId);
      const mirror = doc(db, 'blocks', targetId, 'by', uid);
      const [ownDoc, mirrorDoc] = await Promise.all([getDoc(own), getDoc(mirror)]);
      const ownWrite = !ownDoc.exists();
      const mirrorWrite = !mirrorDoc.exists();
      if (!ownWrite && !mirrorWrite) return;
      const batch = writeBatch(db);
      if (ownWrite) batch.set(own, { createdAt: serverTimestamp() });
      if (mirrorWrite) batch.set(mirror, { createdAt: serverTimestamp() });
      await batch.commit();
    }),

  reportUser: (uid, { targetId, reason, details, context }) =>
    run(async () => {
      if (uid === targetId) throw new BackendError('unknown');
      const reportRef = doc(db, 'reports', reportIdFor(uid, targetId));
      const ownBlockRef = doc(db, 'users', uid, 'blocks', targetId);
      const mirrorBlockRef = doc(db, 'blocks', targetId, 'by', uid);
      const [reportDoc, ownBlock, mirrorBlock] = await Promise.all([
        getDoc(reportRef),
        getDoc(ownBlockRef),
        getDoc(mirrorBlockRef),
      ]);
      const batch = writeBatch(db);
      const reportWrite = !reportDoc.exists();
      const ownWrite = !ownBlock.exists();
      const mirrorWrite = !mirrorBlock.exists();
      if (reportWrite)
        batch.set(reportRef, {
          reporter: uid,
          target: targetId,
          reason,
          details: details.trim(),
          context,
          createdAt: serverTimestamp(),
        });
      if (ownWrite) batch.set(ownBlockRef, { createdAt: serverTimestamp() });
      if (mirrorWrite) batch.set(mirrorBlockRef, { createdAt: serverTimestamp() });
      if (reportWrite || ownWrite || mirrorWrite) await batch.commit();
    }),

  onBlockedUids: (uid, listener, onError) =>
    watchBlockLists(
      (next, fail) =>
        onSnapshot(
          collection(db, 'users', uid, 'blocks'),
          { includeMetadataChanges: true },
          next,
          fail,
        ),
      (next, fail) =>
        onSnapshot(
          collection(db, 'blocks', uid, 'by'),
          { includeMetadataChanges: true },
          next,
          fail,
        ),
      (ids) => {
        for (const id of ids) profiles.delete(id);
        listener(ids);
      },
      onError,
    ),

  listBlockedUids: (uid) =>
    run(async () => {
      // I wrote users/{uid}/blocks; other people wrote blocks/{uid}/by.
      const [mine, theirs] = await Promise.all([
        getDocs(collection(db, 'users', uid, 'blocks')),
        getDocs(collection(db, 'blocks', uid, 'by')),
      ]);
      return [...new Set([...mine.docs.map((d) => d.id), ...theirs.docs.map((d) => d.id)])];
    }),

  unblockUser: (uid, targetId) =>
    run(async () => {
      // The mirror of blockUser: the rules let the blocker delete both docs. Reports stay.
      const batch = writeBatch(db);
      batch.delete(doc(db, 'users', uid, 'blocks', targetId));
      batch.delete(doc(db, 'blocks', targetId, 'by', uid));
      await batch.commit();
    }),

  listBlocked: (uid) =>
    run(async () => {
      const mine = await getDocs(collection(db, 'users', uid, 'blocks'));
      // A missing profile means the person deleted their account: the screen shows a
      // fallback. A denied one means they blocked me too: same fallback, same privacy.
      return Promise.all(
        mine.docs.map(async (d) => {
          const profile = await cachedProfileRead(d.id).catch((error: unknown) => {
            if (!isPermissionDenied(error)) throw error;
            return null;
          });
          return {
            id: d.id,
            displayName: profile ? String(profile.displayName) : null,
            photoPath: profile?.photoPath ? String(profile.photoPath) : null,
          };
        }),
      );
    }),

  lastSignInAt() {
    // Sync by contract: the screen decides, before deleting, whether to re-authenticate.
    const time = auth.currentUser?.metadata.lastSignInTime;
    const ms = time ? Date.parse(time) : NaN;
    // Unknown counts as "not recent": the screen then asks for a fresh sign-in.
    return Number.isFinite(ms) ? ms : null;
  },

  deleteAccount: (uid) =>
    run(async () => {
      // Reads first: later steps are queries, and a batch cannot see its own writes.
      const [swipes, receivedLikes, myBlocks, matches] = await Promise.all([
        getDocs(collection(db, 'users', uid, 'swipes')),
        getDocs(collection(db, 'likes', uid, 'from')),
        getDocs(collection(db, 'users', uid, 'blocks')),
        getDocs(query(collection(db, 'matches'), where('users', 'array-contains', uid))),
      ]);

      // 1. My swipes, and the public like that each 'like' swipe wrote.
      await deleteInBatches([
        ...swipes.docs.map((d) => doc(db, 'users', uid, 'swipes', d.id)),
        ...swipes.docs
          .filter((d) => d.data().direction === 'like')
          .map((d) => doc(db, 'likes', d.id, 'from', uid)),
      ]);

      // 2. Likes I received: only I can still read them, so only I can clear them.
      await deleteInBatches(receivedLikes.docs.map((d) => doc(db, 'likes', uid, 'from', d.id)));

      // 3. Blocks I wrote: both mirror docs.
      await deleteInBatches(
        myBlocks.docs.flatMap((d) => [
          doc(db, 'blocks', d.id, 'by', uid),
          doc(db, 'users', uid, 'blocks', d.id),
        ]),
      );

      // 4. My messages in each match, then the match itself.
      for (const match of matches.docs) {
        await processQueryPages<QueryDocumentSnapshot>(
          300,
          async (cursor) => {
            const sent = await getDocs(
              cursor
                ? query(
                    collection(db, 'matches', match.id, 'messages'),
                    where('from', '==', uid),
                    startAfter(cursor as QueryDocumentSnapshot),
                    limit(300),
                  )
                : query(
                    collection(db, 'matches', match.id, 'messages'),
                    where('from', '==', uid),
                    limit(300),
                  ),
            );
            return { items: sent.docs, cursor: sent.docs.at(-1) };
          },
          async (sent) => {
            await deleteInBatches(sent.map((d) => doc(db, 'matches', match.id, 'messages', d.id)));
          },
        );
      }
      await deleteInBatches(matches.docs.map((d) => doc(db, 'matches', d.id)));

      // 5. My portraits. Every file is tried; a real failure stops here, before the profile
      // that points at them is gone, so the deletion can be retried.
      const photos = await listAll(ref(storage, `photos/${uid}`));
      const failures: unknown[] = [];
      await mapWithConcurrency(photos.items, 5, async (item) => {
        try {
          await deleteObject(item);
        } catch (error) {
          if ((error as { code?: string }).code !== 'storage/object-not-found')
            failures.push(error);
        }
      });
      if (failures.length > 0) throw failures[0];

      // 6. My public card, then my private account.
      await deleteInBatches([doc(db, 'profiles', uid), doc(db, 'users', uid)]);

      // 7. The sign-in itself, last: without it no step above can be retried.
      const user = auth.currentUser;
      if (!user) throw new BackendError('unknown');
      await deleteUser(user);
    }),
};
