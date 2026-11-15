import { StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useT } from '@/i18n';
import { isWebDemoAuth } from '@/utils/parent-auth-backend';

// The "demo only" label for the browser Parent PIN of the Professor Demo on the web (see @/utils/parent-auth-web-demo.ts): one small, muted line
// saying the PIN is a web demo PIN and not a secure parental control. It is rendered wherever the PIN is created, entered, recovered or managed.
// It renders nothing for the phone apps and the development preview, so their screens are exactly as they were.
export function WebDemoNotice() {
  const { t } = useT();
  if (!isWebDemoAuth()) return null;
  return (
    <ThemedText type="small" themeColor="textSecondary" style={styles.text} testID="web-demo-notice">
      {t('ppWebDemoNote')}
    </ThemedText>
  );
}

const styles = StyleSheet.create({
  text: { textAlign: 'center', fontSize: 13, opacity: 0.85 },
});
