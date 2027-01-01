import { StyleSheet, View } from 'react-native';
import { ExternalLink } from '@/components/external-link';
import {
  DsLayout,
  DsSpace,
  DsTypography,
  getDsTheme,
  type DsColorScheme,
} from '@/constants/design-system';
import { LEGAL_URLS } from '@/constants/legal';
import { useTranslation } from '@/localization';
import { LegalDrafts } from './LegalDrafts';

export function LegalLinks({
  scheme,
  screen,
}: {
  scheme: DsColorScheme;
  screen: 'register' | 'profile' | 'pilot';
}) {
  const { t } = useTranslation();
  const urls = LEGAL_URLS;
  if (!urls) return <LegalDrafts scheme={scheme} />;

  const { color } = getDsTheme(scheme);
  const labels = {
    terms: t('auth.terms_link'),
    privacy: t('onboarding.consent.privacy_link'),
    support: t('auth.support_link'),
  };
  return (
    <View style={styles.links}>
      {(['terms', 'privacy', 'support'] as const).map((key) => (
        <ExternalLink
          key={key}
          accessibilityRole="link"
          testID={`${screen}-${key}`}
          style={[DsTypography.body, styles.link, { color: color.accentText }]}
          href={urls[key]}
        >
          {labels[key]}
        </ExternalLink>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  links: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: DsSpace.md,
  },
  link: {
    minHeight: DsLayout.minTouchTarget,
    minWidth: DsLayout.minTouchTarget,
    paddingVertical: DsSpace.sm,
    textDecorationLine: 'underline',
  },
});
