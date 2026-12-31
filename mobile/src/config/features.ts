/**
 * Build-time feature flags exposed by Expo.
 * Premium features remain off unless a build explicitly enables them.
 */
export const PREMIUM_FEATURES_ENABLED =
  process.env.EXPO_PUBLIC_PREMIUM_FEATURES_ENABLED === 'true';
