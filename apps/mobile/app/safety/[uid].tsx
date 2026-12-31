import { useIsFocused } from '@react-navigation/native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { DsStateFade } from '@/components/ds/motion/DsStateFade';
import { DsBackButton } from '@/components/ds/primitives/DsBackButton';
import { DsCard } from '@/components/ds/primitives/DsCard';
import { DsChip } from '@/components/ds/primitives/DsChip';
import { DsPillButton } from '@/components/ds/primitives/DsPillButton';
import { DsScreen } from '@/components/ds/primitives/DsScreen';
import { DsBorder, DsRadius, DsSpace, DsTypography, getDsTheme } from '@/constants/design-system';
import { useSessionStore } from '@/features/auth/session-store';
import { useDiscoveryStore } from '@/features/discovery/discovery-store';
import { REPORT_DETAILS_MAX, safetyErrorKey } from '@/features/safety/safety';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTranslation } from '@/localization';
import { backend } from '@/services/backend';
import { toBackendError, type BackendErrorCode } from '@/services/backend/errors';
import { REPORT_REASONS, type ReportContext, type ReportReason } from '@/services/backend/types';

type BusyAction = 'block' | 'report';

/**
 * S12. The safety sheet for one person, opened from Discover (`context=profile`) or from a
 * chat (`context=chat&match=<id>`). Blocking closes the sheet; reporting does the same after
 * also blocking (the backend writes both in one batch, so the copy says so).
 */
export default function SafetyScreen() {
  const params = useLocalSearchParams<{ uid: string; context?: string }>();
  const targetId = params.uid;
  const context: ReportContext = params.context === 'chat' ? 'chat' : 'profile';
  const colorScheme = useColorScheme();
  const scheme = colorScheme === 'dark' ? 'dark' : 'light';
  const ds = getDsTheme(scheme);
  const { t } = useTranslation();
  const router = useRouter();
  const isFocused = useIsFocused();
  const isFocusedRef = useRef(isFocused);
  const uid = useSessionStore((state) => state.user?.uid);
  const deckName = useDiscoveryStore(
    (state) => state.candidates.find((person) => person.id === targetId)?.displayName,
  );
  const removeCandidate = useDiscoveryStore((state) => state.removeCandidate);

  const [fetchedName, setFetchedName] = useState<string | null>(null);
  const [confirmingBlock, setConfirmingBlock] = useState(false);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState<BusyAction | null>(null);
  const [failedAction, setFailedAction] = useState<BusyAction | null>(null);
  const [errorCode, setErrorCode] = useState<BackendErrorCode | null>(null);
  const [animatedErrorCode, setAnimatedErrorCode] = useState<BackendErrorCode | null>(null);

  const name = deckName ?? fetchedName ?? t('safety.someone');

  // From a chat the deck may never hold this person, so fall back to their public card.
  useEffect(() => {
    if (!uid || !targetId || deckName) return;
    let active = true;
    backend
      .getProfile(targetId)
      .then((profile) => {
        if (active && profile) setFetchedName(profile.displayName);
      })
      .catch(() => {
        // The name is cosmetic; the sheet works without it.
      });
    return () => {
      active = false;
    };
  }, [uid, targetId, deckName]);

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace(context === 'chat' ? '/matches' : '/discover');
  };

  useLayoutEffect(() => {
    isFocusedRef.current = isFocused;
    return () => {
      isFocusedRef.current = false;
    };
  }, [isFocused]);

  /** Never pop a different screen or mutate the next account’s deck. */
  const finish = () => {
    if (!isFocusedRef.current || useSessionStore.getState().user?.uid !== uid) return;
    if (context === 'chat') {
      router.dismissTo('/matches');
      return;
    }
    removeCandidate(targetId);
    close();
  };

  const block = async () => {
    if (!uid || !targetId || busy) return;
    setBusy('block');
    setErrorCode(null);
    setAnimatedErrorCode(null);
    try {
      await backend.blockUser(uid, targetId);
      finish();
    } catch (error) {
      const code = toBackendError(error).code;
      setFailedAction('block');
      setErrorCode(code);
      setAnimatedErrorCode(isFocusedRef.current ? code : null);
      setBusy(null);
    }
  };

  const report = async () => {
    if (!uid || !targetId || !reason || busy) return;
    setBusy('report');
    setErrorCode(null);
    setAnimatedErrorCode(null);
    try {
      await backend.reportUser(uid, { targetId, reason, details: details.trim(), context });
      finish();
    } catch (error) {
      const code = toBackendError(error).code;
      setFailedAction('report');
      setErrorCode(code);
      setAnimatedErrorCode(isFocusedRef.current ? code : null);
      setBusy(null);
    }
  };

  const errorMessage = errorCode ? (
    animatedErrorCode === errorCode ? (
      <DsStateFade enter stateKey={errorCode} active={isFocused} testID="safety-error-motion">
        <Text
          accessibilityLiveRegion="polite"
          accessibilityRole="alert"
          style={[DsTypography.body, { color: ds.color.danger }]}
          testID="safety-error"
        >
          {t(safetyErrorKey(errorCode))}
        </Text>
      </DsStateFade>
    ) : (
      <Text
        accessibilityLiveRegion="polite"
        accessibilityRole="alert"
        style={[DsTypography.body, { color: ds.color.danger }]}
        testID="safety-error"
      >
        {t(safetyErrorKey(errorCode))}
      </Text>
    )
  ) : null;

  return (
    <DsScreen
      keyboardAware
      keyboardDismissMode="on-drag"
      contentContainerStyle={styles.container}
      scheme={scheme}
      testID="safety-screen"
      withBlobs
    >
      <View style={styles.header}>
        <DsBackButton
          accessibilityLabel={t('safety.close')}
          onPress={close}
          scheme={scheme}
          testID="safety-close"
        />
        <Text
          accessibilityRole="header"
          style={[styles.heading, DsTypography.title, { color: ds.color.accentText }]}
        >
          {t('safety.title')}
        </Text>
      </View>

      <DsStateFade active={isFocused} stateKey={name} style={styles.intro}>
        <Text
          style={[DsTypography.cardTitle, { color: ds.color.textPrimary }]}
          testID="safety-name"
        >
          {name}
        </Text>
        <Text style={[DsTypography.body, { color: ds.color.textSecondary }]}>
          {t('safety.subtitle', { name })}
        </Text>
      </DsStateFade>

      <DsCard scheme={scheme} style={styles.card} testID="safety-block-card">
        <Text style={[DsTypography.cardTitle, { color: ds.color.accentText }]}>
          {t('safety.block.title')}
        </Text>
        <Text style={[DsTypography.body, { color: ds.color.textPrimary }]}>
          {t('safety.block.body', { name })}
        </Text>

        <DsStateFade
          active={isFocused}
          stateKey={confirmingBlock}
          testID={confirmingBlock ? 'safety-block-confirm-motion' : undefined}
        >
          {confirmingBlock ? (
            <View style={styles.confirmPanel} testID="safety-block-confirm-panel">
              <Text style={[DsTypography.body, { color: ds.color.textPrimary }]}>
                {t('safety.block.confirm_text', { name })}
              </Text>
              {failedAction === 'block' && errorMessage}
              <DsPillButton
                disabled={busy !== null}
                label={t('safety.block.confirm')}
                loading={busy === 'block'}
                onPress={() => void block()}
                scheme={scheme}
                testID="safety-block-confirm"
                variant="primary"
              />
              <DsPillButton
                disabled={busy !== null}
                label={t('safety.block.cancel')}
                onPress={() => {
                  setConfirmingBlock(false);
                  if (failedAction === 'block') setErrorCode(null);
                }}
                scheme={scheme}
                testID="safety-block-cancel"
                variant="ghost"
              />
            </View>
          ) : (
            <DsPillButton
              disabled={busy !== null}
              label={t('safety.block.action', { name })}
              onPress={() => setConfirmingBlock(true)}
              scheme={scheme}
              testID="safety-block"
              variant="outline"
            />
          )}
        </DsStateFade>
      </DsCard>

      <DsCard scheme={scheme} style={styles.card} testID="safety-report-card">
        <Text style={[DsTypography.cardTitle, { color: ds.color.accentText }]}>
          {t('safety.report.title')}
        </Text>
        <Text style={[DsTypography.body, { color: ds.color.textPrimary }]}>
          {t('safety.report.body', { name })}
        </Text>

        <Text style={[DsTypography.cardTitle, { color: ds.color.textPrimary }]}>
          {t('safety.report.reason_label')}
        </Text>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={t('safety.report.reason_label')}
          style={styles.reasons}
        >
          {REPORT_REASONS.map((id) => (
            <DsChip
              key={id}
              disabled={busy !== null}
              label={t(`safety.reason.${id}`)}
              onPress={() => setReason(id)}
              role="radio"
              scheme={scheme}
              selected={reason === id}
              testID={`report-reason-${id}`}
            />
          ))}
        </View>

        <Text style={[DsTypography.cardTitle, { color: ds.color.textPrimary }]}>
          {t('safety.report.details_label')}
        </Text>
        <TextInput
          editable={busy === null}
          accessibilityLabel={t('safety.report.details_label')}
          maxLength={REPORT_DETAILS_MAX}
          multiline
          onChangeText={setDetails}
          placeholder={t('safety.report.details_placeholder')}
          placeholderTextColor={ds.color.textTertiary}
          style={[
            styles.details,
            {
              backgroundColor: ds.color.surfaceMuted,
              borderColor: ds.color.border,
              color: ds.color.textPrimary,
            },
          ]}
          testID="report-details"
          textAlignVertical="top"
          value={details}
        />
        <Text style={[DsTypography.caption, { color: ds.color.textTertiary }]}>
          {t('safety.report.details_count', { count: details.length })}
        </Text>

        {failedAction === 'report' && errorMessage}
        <DsPillButton
          disabled={!reason || busy !== null}
          label={t('safety.report.submit')}
          loading={busy === 'report'}
          onPress={() => void report()}
          scheme={scheme}
          testID="report-submit"
          variant="primary"
        />
      </DsCard>
    </DsScreen>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: DsSpace.md,
    padding: DsSpace.lg,
  },
  heading: { flex: 1 },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: DsSpace.sm,
  },
  intro: {
    gap: DsSpace.xxs,
  },
  card: {
    gap: DsSpace.sm,
  },
  confirmPanel: {
    gap: DsSpace.xs,
  },
  reasons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: DsSpace.xs,
  },
  details: {
    borderRadius: DsRadius.sm,
    ...DsTypography.input,
    borderWidth: DsBorder.hairline,
    minHeight: 96,
    paddingHorizontal: DsSpace.md,
    paddingVertical: DsSpace.sm,
  },
});
