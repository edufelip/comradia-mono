import { useIsFocused } from '@react-navigation/native';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { DsMotionPressable } from '@/components/ds/motion/DsMotionPressable';
import { DsStateFade } from '@/components/ds/motion/DsStateFade';
import { DsCard } from '@/components/ds/primitives/DsCard';
import { DsPillButton } from '@/components/ds/primitives/DsPillButton';
import { DsScreen } from '@/components/ds/primitives/DsScreen';
import { DsLayout, DsRadius, DsSpace, DsTypography, getDsTheme } from '@/constants/design-system';
import { LegalLinks } from '@/features/auth/components/LegalLinks';
import { useSessionStore } from '@/features/auth/session-store';
import { ProgramSettings } from '@/features/gamification/ProgramSettings';
import { useGamification } from '@/features/gamification/provider';
import { NotificationSettings } from '@/features/notifications/NotificationSettings';
import { useNotificationSettings } from '@/features/notifications/use-notification-settings';
import { pickPhoto } from '@/features/profile/pick-photo';
import { ProfileEditor } from '@/features/profile/ProfileEditor';
import { ProfilePhoto } from '@/features/profile/ProfilePhoto';
import { needsRecentSignIn } from '@/features/safety/safety';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTranslation } from '@/localization';
import { backend } from '@/services/backend';
import { toBackendError, type BackendErrorCode } from '@/services/backend/errors';

/**
 * S11. The signed-in user's own public card, exactly as other people see it, plus the two
 * ways out: sign out, and delete the account (which needs a recent sign-in — Firebase
 * refuses to delete an old session, so the panel asks for one instead of failing late).
 */
export default function ProfileScreen() {
  const colorScheme = useColorScheme();
  const scheme = colorScheme === 'dark' ? 'dark' : 'light';
  const ds = getDsTheme(scheme);
  const { t } = useTranslation();
  const uid = useSessionStore((state) => state.user?.uid);
  const profile = useSessionStore((state) => state.profile);
  const notificationSettings = useNotificationSettings(uid);
  const isFocused = useIsFocused();
  const isFocusedRef = useRef(isFocused);
  isFocusedRef.current = isFocused;
  const router = useRouter();
  const { uiEnabled: cravosEnabled, member: cravosMember } = useGamification();
  const [editingUid, setEditingUid] = useState<string | null>(null);
  useEffect(() => {
    setEditingUid(null);
  }, [uid]);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<BackendErrorCode | null>(null);
  const [needsReauth, setNeedsReauth] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState(false);
  const [animatePhotoError, setAnimatePhotoError] = useState(false);
  const [animateDeleteError, setAnimateDeleteError] = useState(false);
  const [animateDeleteReauth, setAnimateDeleteReauth] = useState(false);

  // Saves a new photo (a local uri) or removes the current one (null), then updates my card.
  const savePhoto = async (localUri: string | null) => {
    if (!uid || !profile || photoBusy) return;
    setPhotoError(false);
    setAnimatePhotoError(false);
    setPhotoBusy(true);
    try {
      const photoPath = await backend.setProfilePhoto(uid, localUri);
      const current = useSessionStore.getState();
      if (current.user?.uid === uid && current.profile) {
        current.updateProfile({ ...current.profile, photoPath });
      }
    } catch {
      setPhotoError(true);
      setAnimatePhotoError(isFocusedRef.current);
    } finally {
      setPhotoBusy(false);
    }
  };

  const choosePhoto = async () => {
    if (photoBusy) return;
    setPhotoError(false);
    setAnimatePhotoError(false);
    let localUri: string | null;
    try {
      localUri = await pickPhoto();
    } catch {
      setPhotoError(true);
      setAnimatePhotoError(isFocusedRef.current);
      return;
    }
    if (localUri && useSessionStore.getState().user?.uid === uid) await savePhoto(localUri);
  };

  const signOut = async () => {
    setSignOutError(false);
    setSigningOut(true);
    try {
      await backend.signOut();
    } catch {
      // The safety gate: the session is kept, the person stays signed in and can retry.
      setSigningOut(false);
      setSignOutError(true);
    }
  };

  const openDeletePanel = () => {
    setDeleteError(null);
    setNeedsReauth(false);
    setAnimateDeleteError(false);
    setAnimateDeleteReauth(false);
    setConfirmingDelete(true);
  };

  const cancelDelete = () => {
    if (deleting) return;
    setConfirmingDelete(false);
  };

  const deleteAccount = async () => {
    if (!uid || deleting) return;
    setDeleteError(null);
    setNeedsReauth(false);
    setAnimateDeleteError(false);
    setAnimateDeleteReauth(false);

    // Delete nothing without a fresh sign-in: the Auth call would fail anyway, and the copy
    // tells the person to sign out and back in.
    if (needsRecentSignIn(backend.lastSignInAt(), Date.now())) {
      setNeedsReauth(true);
      setAnimateDeleteReauth(isFocusedRef.current);
      return;
    }

    setDeleting(true);
    try {
      await backend.deleteAccount(uid);
      // On success the session ends and routing takes the user to /welcome by itself.
    } catch (error) {
      const { code } = toBackendError(error);
      setDeleteError(code);
      setAnimateDeleteError(isFocusedRef.current);
      if (code === 'requires_recent_login') setNeedsReauth(true);
      if (code === 'requires_recent_login') setAnimateDeleteReauth(isFocusedRef.current);
      setDeleting(false);
    }
  };

  return (
    <DsScreen
      keyboardAware={editingUid === uid}
      keyboardDismissMode="on-drag"
      contentContainerStyle={styles.container}
      scheme={scheme}
      testID="profile-screen"
      transitionKey={profile ? (editingUid === uid ? 'editing' : 'view') : 'missing'}
    >
      <View style={styles.header}>
        <Text
          accessibilityRole="header"
          style={[DsTypography.title, { color: ds.color.textPrimary }]}
        >
          {t('profile.title')}
        </Text>
        <Text style={[DsTypography.body, { color: ds.color.textSecondary }]}>
          {t('profile.subtitle')}
        </Text>
      </View>

      {profile ? (
        <>
          {uid && editingUid === uid ? (
            <ProfileEditor
              key={uid}
              uid={uid}
              profile={profile}
              scheme={scheme}
              active={isFocused}
              onClose={() => setEditingUid(null)}
            />
          ) : (
            <DsPillButton
              label={t('profile.edit.title')}
              scheme={scheme}
              testID="profile-edit"
              variant="secondary"
              disabled={photoBusy || deleting}
              onPress={() => setEditingUid(uid ?? null)}
            />
          )}
          <DsCard scheme={scheme} style={styles.card}>
            <DsStateFade
              active={isFocused}
              stateKey={profile.photoPath}
              testID="profile-photo-motion"
            >
              <ProfilePhoto
                path={profile.photoPath}
                name={profile.displayName}
                shape="arch"
                scheme={scheme}
                style={{ width: 160, aspectRatio: 3 / 4, alignSelf: 'center' }}
                testID="profile-photo"
              />
            </DsStateFade>
            <Text
              style={[DsTypography.title, { color: ds.color.textPrimary }]}
              testID="profile-card-name"
            >
              {profile.displayName}, {t('profile.age', { age: profile.age })}
            </Text>
            <Text style={[DsTypography.caption, { color: ds.color.accentText }]}>
              {t(`onboarding.vibe.${profile.vibe}`)}
            </Text>
            {profile.unionMember ? (
              <View
                style={[
                  styles.badge,
                  { backgroundColor: ds.color.surfaceMuted, borderColor: ds.color.border },
                ]}
              >
                <Text style={[DsTypography.micro, { color: ds.color.textPrimary }]}>
                  {profile.union
                    ? `${t('discover.union_badge')} · ${t(`onboarding.union.${profile.union}`)}`
                    : t('discover.union_badge')}
                </Text>
              </View>
            ) : null}
            <DsPillButton
              disabled={photoBusy || editingUid === uid}
              label={profile.photoPath ? t('photo.change') : t('photo.add')}
              onPress={() => void choosePhoto()}
              scheme={scheme}
              testID="profile-photo-change"
              variant="secondary"
            />
            {profile.photoPath ? (
              <DsMotionPressable
                accessibilityRole="button"
                disabled={photoBusy || editingUid === uid}
                onPress={() => void savePhoto(null)}
                style={styles.textButton}
                testID="profile-photo-remove"
              >
                <Text style={[DsTypography.caption, { color: ds.color.danger }]}>
                  {t('photo.remove')}
                </Text>
              </DsMotionPressable>
            ) : null}
            {photoBusy ? (
              <DsStateFade enter stateKey={photoBusy} active={isFocused}>
                <Text
                  style={[DsTypography.caption, { color: ds.color.textSecondary }]}
                  testID="profile-photo-saving"
                >
                  {t('photo.saving')}
                </Text>
              </DsStateFade>
            ) : null}
            {photoError ? (
              animatePhotoError ? (
                <DsStateFade
                  enter
                  active={isFocused}
                  stateKey={photoError}
                  testID="profile-photo-error-motion"
                >
                  <Text
                    accessibilityRole="alert"
                    style={[DsTypography.caption, { color: ds.color.danger }]}
                    testID="profile-photo-error"
                  >
                    {t('photo.error')}
                  </Text>
                </DsStateFade>
              ) : (
                <Text
                  accessibilityRole="alert"
                  style={[DsTypography.caption, { color: ds.color.danger }]}
                  testID="profile-photo-error"
                >
                  {t('photo.error')}
                </Text>
              )
            ) : null}
          </DsCard>

          <DsCard scheme={scheme} style={styles.card}>
            <Text style={[DsTypography.micro, { color: ds.color.accentText }]}>
              {t('discover.values_label')}
            </Text>
            <View style={styles.valuesRow}>
              {profile.values.map((value) => (
                <View
                  key={value}
                  style={[styles.valueChip, { backgroundColor: ds.color.surfaceMuted }]}
                >
                  <Text style={[DsTypography.caption, { color: ds.color.textSecondary }]}>
                    {t(`onboarding.values.${value}`)}
                  </Text>
                </View>
              ))}
            </View>
          </DsCard>

          <DsCard scheme={scheme} style={styles.card}>
            <Text style={[DsTypography.micro, { color: ds.color.accentText }]}>
              {t(`onboarding.prompt.${profile.promptId}`)}
            </Text>
            <Text style={[DsTypography.body, { color: ds.color.textPrimary }]}>
              {profile.promptAnswer}
            </Text>
          </DsCard>
          {cravosEnabled && (
            <DsStateFade active={isFocused} stateKey={cravosMember?.balance}>
              <DsCard scheme={scheme} style={styles.card}>
                <Text
                  accessibilityRole="header"
                  style={[DsTypography.cardTitle, { color: ds.color.textPrimary }]}
                >
                  {t('gam.wallet')}
                </Text>
                <Text style={[DsTypography.body, { color: ds.color.textSecondary }]}>
                  {t('gam.balance_label', { count: Math.max(cravosMember?.balance ?? 0, 0) })}
                </Text>
                <DsPillButton
                  label={t('gam.view_wallet')}
                  scheme={scheme}
                  variant="secondary"
                  testID="gam-wallet-link"
                  onPress={() => router.push('/cravos')}
                />
              </DsCard>
            </DsStateFade>
          )}
        </>
      ) : null}

      <NotificationSettings {...notificationSettings} motionActive={isFocused} />

      <DsPillButton
        label={t('profile.blocked')}
        onPress={() => router.push('/blocked')}
        scheme={scheme}
        testID="profile-blocked"
        variant="secondary"
      />

      <ProgramSettings scheme={scheme} />

      <DsCard scheme={scheme}>
        <LegalLinks scheme={scheme} screen="profile" />
      </DsCard>
      {signOutError ? (
        <DsStateFade active={isFocused} enter stateKey={signOutError}>
          <Text accessibilityRole="alert" style={[DsTypography.body, { color: ds.color.danger }]}>
            {t('profile.sign_out.error')}
          </Text>
        </DsStateFade>
      ) : null}

      <DsPillButton
        label={t('profile.sign_out')}
        loading={signingOut}
        onPress={() => void signOut()}
        scheme={scheme}
        testID="profile-sign-out"
        variant="ghost"
      />
      <DsStateFade
        active={isFocused}
        stateKey={confirmingDelete}
        testID={confirmingDelete ? 'profile-delete-motion' : undefined}
      >
        {confirmingDelete ? (
          <DsCard
            scheme={scheme}
            style={styles.card}
            testID="profile-delete-panel"
            variant="warning"
          >
            <Text style={[DsTypography.cardTitle, { color: ds.color.textPrimary }]}>
              {t('profile.delete.title')}
            </Text>
            <Text style={[DsTypography.body, { color: ds.color.textSecondary }]}>
              {t('profile.delete.body')}
            </Text>
            {deleteError ? (
              animateDeleteError ? (
                <DsStateFade
                  enter
                  active={isFocused}
                  stateKey={deleteError}
                  testID="profile-delete-error-motion"
                >
                  <Text
                    accessibilityRole="alert"
                    style={[DsTypography.body, { color: ds.color.danger }]}
                    testID="profile-delete-error"
                  >
                    {t('profile.delete.error')}
                  </Text>
                </DsStateFade>
              ) : (
                <Text
                  accessibilityRole="alert"
                  style={[DsTypography.body, { color: ds.color.danger }]}
                  testID="profile-delete-error"
                >
                  {t('profile.delete.error')}
                </Text>
              )
            ) : null}
            {needsReauth ? (
              animateDeleteReauth ? (
                <DsStateFade
                  enter
                  active={isFocused}
                  stateKey={needsReauth}
                  testID="profile-delete-reauth-motion"
                >
                  <Text
                    style={[DsTypography.body, { color: ds.color.textPrimary }]}
                    testID="profile-delete-reauth"
                  >
                    {t('profile.delete.reauth')}
                  </Text>
                </DsStateFade>
              ) : (
                <Text
                  style={[DsTypography.body, { color: ds.color.textPrimary }]}
                  testID="profile-delete-reauth"
                >
                  {t('profile.delete.reauth')}
                </Text>
              )
            ) : null}
            <DsPillButton
              disabled={deleting}
              label={t('profile.delete.confirm')}
              loading={deleting}
              onPress={() => void deleteAccount()}
              scheme={scheme}
              testID="profile-delete-confirm"
              variant="primary"
            />
            <DsPillButton
              disabled={deleting}
              label={t('profile.delete.cancel')}
              onPress={cancelDelete}
              scheme={scheme}
              testID="profile-delete-cancel"
              variant="ghost"
            />
          </DsCard>
        ) : (
          <DsPillButton
            label={t('profile.delete_account')}
            onPress={openDeletePanel}
            scheme={scheme}
            testID="profile-delete-account"
            variant="ghost"
          />
        )}
      </DsStateFade>
    </DsScreen>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: DsSpace.md,
    padding: DsSpace.lg,
  },
  header: {
    gap: DsSpace.xxs,
  },
  card: {
    gap: DsSpace.xs,
  },
  badge: {
    alignSelf: 'flex-start',
    borderRadius: DsRadius.pill,
    borderWidth: 1,
    paddingHorizontal: DsSpace.sm,
    paddingVertical: DsSpace.xxs,
  },
  valuesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: DsSpace.xs,
  },
  valueChip: {
    borderRadius: DsRadius.sm,
    paddingHorizontal: DsSpace.sm,
    paddingVertical: DsSpace.xxs,
  },
  textButton: {
    minHeight: DsLayout.minTouchTarget,
    justifyContent: 'center',
    alignSelf: 'center',
    paddingVertical: DsSpace.xxs,
  },
});
