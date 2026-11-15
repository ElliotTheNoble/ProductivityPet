import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, ChoiceCard, Field, PageShell } from '@/components/family-ui';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { LANGUAGES, useT, type LanguageCode, type StringKey } from '@/i18n';
import { FAMILY_MODE_ENABLED } from '@/utils/dev-flags';
import { saveParentProfile, useHousehold } from '@/utils/household';
import {
  chooseMode,
  completeOnboarding,
  setLanguage,
  setStep,
  skipOnboarding,
  useOnboarding,
  type UserMode,
} from '@/utils/onboarding';

// The first-time welcome flow: 1) language, 2) who is using the app, 3) (Parent / Guardian only) a local parent
// profile. There is no way to skip it: Continue goes on, Adult finishes the flow and uses the app on their own (no Parent PIN, no children, no
// family setup; Family Mode can be set up later from Pet Care & Alerts), and Child only shows a "coming soon" note because it needs a secure
// family-joining flow that does not exist yet: it creates nothing and doesn't change the app. Steps 2 and 3 exist only in family mode; without
// it the flow is the language choice alone, and Continue simply finishes it.
// The chosen language and the current step are saved as you go, so a refresh resumes where you were. Nothing
// here reads or writes pets, tasks, tokens or Pawadise data.

export function WelcomeScreen() {
  const router = useRouter();
  const { t } = useT();
  const onboarding = useOnboarding();
  const household = useHousehold();
  const [placeholder, setPlaceholder] = useState<UserMode | null>(null); // only 'child' is ever set: that option is not available yet
  const [name, setName] = useState('');
  const [family, setFamily] = useState('');
  const [error, setError] = useState<StringKey | null>(null);
  const [busy, setBusy] = useState(false);

  // Prefill the profile form from a profile that already exists (e.g. someone re-running setup).
  useEffect(() => {
    if (household?.parent) {
      setName((n) => n || household.parent!.displayName);
      setFamily((f) => f || household.parent!.familyName);
    }
  }, [household?.parent]);

  if (!onboarding) return <PageShell>{null}</PageShell>;

  // With family mode off (every user) the welcome flow is only the language choice: the 'who is using the app' and parent-profile steps
  // (household setup) are never shown, whatever step an older run of the flow saved. Continue then simply finishes the flow.
  const step = FAMILY_MODE_ENABLED ? onboarding.step : 'language';
  const lang = onboarding.language;

  async function finish() {
    if (busy) return;
    setBusy(true);
    const result = await saveParentProfile(name, family);
    if (!result.ok) {
      setError('nameRequired');
      setBusy(false);
      return;
    }
    await completeOnboarding('parent');
    setBusy(false);
    router.replace('/parent');
  }

  // Family mode off: the language choice is the whole flow, and Continue finishes it (the app is used as it always was).
  async function finishLanguageOnly() {
    await skipOnboarding();
    router.replace('/');
  }

  // Adult: finishes onboarding as an independent user. Nothing else is created: no parent profile, no Parent PIN, no children, no household.
  async function startIndependent() {
    if (busy) return;
    setBusy(true);
    await completeOnboarding('independent');
    setBusy(false);
    router.replace('/');
  }

  return (
    <PageShell maxWidth={640}>
      <View style={styles.hero}>
        <ThemedText style={styles.paw}>🐾</ThemedText>
        <ThemedText style={styles.title}>{step === 'language' ? t('welcomeLanguageTitle') : step === 'mode' ? t('modeTitle') : t('parentSetupTitle')}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary" style={styles.subtitle}>
          {step === 'language' ? t('welcomeLanguageSubtitle') : step === 'mode' ? t('modeSubtitle') : ''}
        </ThemedText>
      </View>

      {step === 'language' ? (
        <>
          {LANGUAGES.map((l) => (
            <ChoiceCard key={l.code} title={l.nativeName} selected={lang === l.code} onPress={() => void setLanguage(l.code as LanguageCode)} />
          ))}
          <Button label={t('continue')} onPress={() => void (FAMILY_MODE_ENABLED ? setStep('mode') : finishLanguageOnly())} />
        </>
      ) : null}

      {step === 'mode' ? (
        <>
          {placeholder === 'child' ? (
            <Card color="#FFF4E3" title={t('placeholderTitle')}>
              <ThemedText type="small">{t('placeholderChild')}</ThemedText>
              <Button label={t('back')} tone="soft" onPress={() => setPlaceholder(null)} />
            </Card>
          ) : (
            <>
              <ChoiceCard title={t('modeParent')} description={t('modeParentDesc')} onPress={() => void chooseMode('parent')} />
              <ChoiceCard title={t('modeChild')} description={t('modeChildDesc')} badge={t('comingSoon')} onPress={() => setPlaceholder('child')} />
              <ChoiceCard title={t('modeIndependent')} description={t('modeIndependentDesc')} onPress={() => void startIndependent()} />
              <Button label={t('back')} tone="soft" onPress={() => void setStep('language')} />
            </>
          )}
        </>
      ) : null}

      {step === 'profile' ? (
        <>
          <Card>
            <ThemedText type="small" style={styles.explain}>
              {t('parentSetupExplain')}
            </ThemedText>
          </Card>
          <Card>
            <Field
              label={t('parentNameLabel')}
              placeholder={t('parentNamePlaceholder')}
              value={name}
              onChangeText={(v) => {
                setName(v);
                setError(null);
              }}
              maxLength={40}
            />
            <Field label={t('familyNameLabel')} placeholder={t('familyNamePlaceholder')} value={family} onChangeText={setFamily} maxLength={40} />
            <ThemedText type="small" themeColor="textSecondary">
              {t('privacyNote')}
            </ThemedText>
            {error ? (
              <ThemedText type="smallBold" accessibilityRole="alert" style={styles.error}>
                {t(error)}
              </ThemedText>
            ) : null}
          </Card>
          <View style={styles.row}>
            <Button label={t('back')} tone="soft" onPress={() => void setStep('mode')} />
            <Button label={t('finishSetup')} onPress={() => void finish()} disabled={busy} />
          </View>
        </>
      ) : null}
    </PageShell>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: Spacing.one, paddingTop: Spacing.four },
  paw: { fontSize: 52, lineHeight: 60 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '800', textAlign: 'center' },
  subtitle: { textAlign: 'center' },
  explain: { lineHeight: 22 },
  row: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' },
  error: { color: '#C0392B' },
});
