import Constants from 'expo-constants';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { DsPillButton } from '@/components/ds/primitives/DsPillButton';
import { DsSheet } from '@/components/ds/primitives/DsSheet';
import { DsSpace, DsTypography, getDsTheme, type DsColorScheme } from '@/constants/design-system';
import { useTranslation } from '@/localization';

type Document = 'terms' | 'privacy';
type Drafts = Record<'en' | 'pt', Record<Document, string>>;

export function LegalDrafts({
  scheme,
  privacyOnly = false,
}: {
  scheme: DsColorScheme;
  privacyOnly?: boolean;
}) {
  const { t, locale } = useTranslation();
  const { color } = getDsTheme(scheme);
  const [selected, setSelected] = useState<Document | null>(null);
  const extra = Constants.expoConfig?.extra;
  const drafts =
    extra?.appVariant === 'dev' ? (extra.legalDrafts as Drafts | undefined) : undefined;
  const copy = drafts?.[locale === 'pt-BR' ? 'pt' : 'en'];
  const label = (doc: Document) =>
    doc === 'terms' ? t('auth.terms_link') : t('onboarding.consent.privacy_link');
  const documents: Document[] = privacyOnly ? ['privacy'] : ['terms', 'privacy'];
  return (
    <View style={{ gap: DsSpace.xs }}>
      <Text style={[DsTypography.caption, { color: color.textSecondary }]}>
        {copy ? t('auth.legal_draft') : t('auth.legal_unavailable')}
      </Text>
      {copy &&
        documents.map((doc) => (
          <DsPillButton
            key={doc}
            scheme={scheme}
            variant="outline"
            label={label(doc)}
            testID={'draft-' + doc}
            onPress={() => setSelected(doc)}
          />
        ))}
      {copy && (
        <DsSheet
          scheme={scheme}
          visible={selected !== null}
          onClose={() => setSelected(null)}
          title={label(selected ?? 'privacy')}
          closeLabel={t('safety.close')}
          testID="legal-sheet"
        >
          <Text selectable style={[DsTypography.body, { color: color.textPrimary }]}>
            {selected && copy[selected]}
          </Text>
        </DsSheet>
      )}
    </View>
  );
}
