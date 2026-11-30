import { Redirect } from 'expo-router';

// DEVELOPMENT ONLY: the accessory preview (every accessory on a chosen pet and growth stage). In a production build (the demo, the store app) this goes straight
// back to the app and the preview screen is not even loaded.
export default function DevAccessoryPreviewPage() {
  if (!__DEV__) return <Redirect href="/" />;
  const { DevAccessoryPreviewScreen } = require('@/components/dev-accessory-preview-screen') as typeof import('@/components/dev-accessory-preview-screen');
  return <DevAccessoryPreviewScreen />;
}
