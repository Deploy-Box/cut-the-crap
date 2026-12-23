import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Animated,
  Keyboard,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowUpIcon, MenuIcon } from '@/components/Icons';
import SidebarDrawer from '@/components/SidebarDrawer';
import { useRecipeStore } from '@/store/recipeStore';
import { useAuthStore } from '@/store/authStore';
import { selectionFeedback } from '@/utils/haptics';
import { useThemeColors, useIsDarkMode, useThemePreference, fontSizes, spacing, radii } from '@/theme';
import type { ThemeColors } from '@/theme';

const HOME_LINKS = [
  { label: 'Tools', path: '/tools' },
  { label: 'Feedback', path: '/feedback' },
  { label: 'Privacy', path: '/privacy' },
  { label: 'Terms', path: '/terms' },
] as const;

/**
 * Main entry screen — hero title, URL input, submit button, status footer.
 */
export default function InputScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const isDark = useIsDarkMode();
  const { preference, setPreference } = useThemePreference();
  const s = useMemo(() => createStyles(colors), [colors]);
  const {
    url,
    urlError,
    isLoading,
    apiStatus,
    setUrl,
    submitUrl,
    checkHealth,
  } = useRecipeStore();

  const user = useAuthStore((s) => s.user);
  const login = useAuthStore((s) => s.login);

  const [sidebarOpen, setSidebarOpen] = useState(false);

  const pulseAnim = React.useRef(new Animated.Value(1)).current;

  // Check API health on mount
  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  // Animate the "checking" pulse
  useEffect(() => {
    if (apiStatus === 'checking') {
      const anim = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 0.4,
            duration: 700,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 700,
            useNativeDriver: true,
          }),
        ]),
      );
      anim.start();
      return () => anim.stop();
    }
  }, [apiStatus, pulseAnim]);

  const handleSubmit = async () => {
    Keyboard.dismiss();
    selectionFeedback();
    submitUrl();
  };

  // If the store is loading (e.g. submit triggered), navigate to loading
  useEffect(() => {
    if (isLoading) {
      router.push('/loading');
    }
  }, [isLoading, router]);

  // Status dot
  const statusDotColor =
    apiStatus === 'checking'
      ? colors.statusChecking
      : apiStatus === 'healthy'
        ? colors.statusHealthy
        : colors.statusUnreachable;

  const statusLabel =
    apiStatus === 'checking'
      ? 'Connecting to extraction API…'
      : apiStatus === 'healthy'
        ? 'Extraction API connected'
        : 'Extraction API unreachable - make sure chatgpt_api is running';

  const canSubmit = url.trim() && !isLoading && apiStatus === 'healthy';

  return (
    <SafeAreaView style={s.safeArea} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={s.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Auth button / menu */}
        <View style={s.topBar}>
          <Text style={s.wordmark}>cut the crap<Text style={s.wordmarkAccent}>.</Text></Text>
          {user ? (
            <TouchableOpacity
              style={s.menuButton}
              onPress={() => setSidebarOpen(true)}
              activeOpacity={0.7}
              accessibilityLabel="Open menu"
              accessibilityRole="button"
            >
              <MenuIcon size={24} color={colors.text} />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity style={s.loginButton} onPress={login} activeOpacity={0.7} accessibilityLabel="Log in" accessibilityRole="button">
              <Text style={s.loginButtonText}>Log in</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Main content */}
        <View style={s.emptyState}>
          <Text style={s.heroTitle}>Just the recipe.<Text style={s.heroAccent}>{'\n'}None of the crap.</Text></Text>

          <View style={s.inputForm}>
            <View
              style={[
                s.inputWrapper,
                urlError ? s.inputWrapperError : null,
              ]}
            >
              <TextInput
                style={s.textInput}
                placeholder="https://example.com/your-favorite-recipe"
                placeholderTextColor={colors.placeholder}
                value={url}
                onChangeText={setUrl}
                onSubmitEditing={handleSubmit}
                returnKeyType="go"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                accessibilityLabel="Recipe URL"
                accessibilityHint="Enter a recipe URL to extract"
              />
              <TouchableOpacity
                style={[s.sendButton, !canSubmit && s.sendButtonDisabled]}
                onPress={handleSubmit}
                disabled={!canSubmit}
                activeOpacity={0.7}
                accessibilityLabel="Get recipe"
                accessibilityRole="button"
              >
                <Text style={[s.sendButtonText, !canSubmit && s.sendButtonTextDisabled]}>Get recipe</Text>
                <ArrowUpIcon size={18} color={canSubmit ? colors.white : colors.iconDisabled} />
              </TouchableOpacity>
            </View>
            {urlError ? <Text style={s.urlError}>{urlError}</Text> : null}
          </View>

          <Text style={s.disclaimer}>Cut The Crap can make mistakes. Check ingredients and instructions before cooking.</Text>
          <View style={s.footerLinks}>
            <TouchableOpacity
              onPress={() => setPreference(isDark ? 'light' : 'dark')}
              accessibilityRole="button"
              accessibilityLabel={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              <Text style={s.footerLink}>{isDark ? 'Light mode' : 'Dark mode'}</Text>
            </TouchableOpacity>
            {preference !== 'system' && (
              <TouchableOpacity
                onPress={() => setPreference('system')}
                accessibilityRole="button"
              >
                <Text style={s.footerLink}>Use system theme</Text>
              </TouchableOpacity>
            )}
            {HOME_LINKS.map(({ label, path }) => (
              <TouchableOpacity
                key={path}
                onPress={() => router.push(path)}
                accessibilityRole="link"
              >
                <Text style={s.footerLink}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* API status footer */}
        <View style={s.statusFooter}>
          <Animated.View
            style={[
              s.statusDot,
              { backgroundColor: statusDotColor },
              apiStatus === 'checking' && { opacity: pulseAnim },
            ]}
          />
          <Text style={s.statusText}>{statusLabel}</Text>
        </View>
      </KeyboardAvoidingView>

      <SidebarDrawer visible={sidebarOpen} onClose={() => setSidebarOpen(false)} />
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
    },
    container: {
      flex: 1,
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      minHeight: 58,
    },
    wordmark: {
      color: colors.text,
      fontSize: 20,
      fontWeight: '800',
      letterSpacing: -1.5,
    },
    wordmarkAccent: {
      color: colors.accent,
    },
    menuButton: {
      width: 36,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.borderInput,
      borderRadius: 6,
      backgroundColor: colors.surface,
    },
    loginButton: {
      paddingVertical: 8,
      paddingHorizontal: 16,
      borderRadius: 6,
      backgroundColor: colors.bgButton,
    },
    loginButtonText: {
      color: colors.white,
      fontSize: fontSizes.md,
      fontWeight: '700',
    },
    emptyState: {
      flex: 1,
      justifyContent: 'center',
      paddingHorizontal: spacing.xxl,
      paddingBottom: 36,
    },
    inputHero: {
      marginBottom: 38,
    },
    heroTitle: {
      fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
      fontSize: 48,
      fontWeight: '400',
      color: colors.text,
      letterSpacing: -2,
      lineHeight: 50,
    },
    heroAccent: {
      color: colors.accent,
      fontStyle: 'italic',
    },
    inputForm: {
      width: '100%',
      maxWidth: 768,
      alignSelf: 'center',
    },
    inputWrapper: {
      flexDirection: 'column',
      alignItems: 'stretch',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderInput,
      borderRadius: 8,
      padding: 7,
      gap: 8,
    },
    inputWrapperError: {
      borderColor: colors.error,
    },
    textInput: {
      fontSize: fontSizes.md,
      color: colors.text,
      lineHeight: 22,
      paddingVertical: 10,
      paddingHorizontal: 12,
      alignSelf: 'stretch',
      minHeight: 44,
    },
    sendButton: {
      alignSelf: 'stretch',
      height: 44,
      borderRadius: 6,
      backgroundColor: colors.bgButton,
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'row',
      gap: 14,
      paddingHorizontal: 16,
    },
    sendButtonDisabled: {
      backgroundColor: colors.sendButtonDisabled,
    },
    sendButtonText: {
      color: colors.white,
      fontSize: fontSizes.md,
      fontWeight: '700',
    },
    sendButtonTextDisabled: {
      color: colors.iconDisabled,
    },
    urlError: {
      color: colors.error,
      fontSize: fontSizes.md,
      marginTop: 6,
      paddingLeft: 4,
    },
    disclaimer: {
      textAlign: 'left',
      fontSize: fontSizes.xs,
      color: colors.textLight,
      marginTop: 8,
    },
    footerLinks: {
      flexDirection: 'row',
      justifyContent: 'center',
      flexWrap: 'wrap',
      gap: spacing.md,
      marginTop: spacing.md,
    },
    footerLink: {
      color: colors.textMuted,
      fontSize: fontSizes.xs,
      textDecorationLine: 'underline',
    },
    statusFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingVertical: 8,
      paddingHorizontal: 16,
      borderTopWidth: 0,
    },
    statusDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    statusText: {
      fontSize: fontSizes.sm,
      color: colors.textLight,
    },
  });
