import React, { useMemo, useState } from 'react';
import {
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowLeftIcon } from '@/components/Icons';
import { useThemeColors, fontSizes, spacing, radii } from '@/theme';
import type { ThemeColors } from '@/theme';

type Tool = {
  title: string;
  description: string;
  status: string;
} | {
  title: string;
  description: string;
  action: string;
  url: string;
};

const TOOLS: Tool[] = [
  { title: 'Mobile app', description: 'Save recipes and keep cooking mode close at hand.', status: 'You’re here' },
  { title: 'Firefox extension', description: 'Send a recipe page from your browser in one click.', action: 'Get the Firefox extension', url: 'https://addons.mozilla.org/en-US/firefox/addon/cutthecrap/' },
  { title: 'Chrome extension', description: 'Send a recipe page from Chrome in one click.', status: 'In development' },
  { title: 'Edge extension', description: 'Send a recipe page from Microsoft Edge in one click.', status: 'In development' },
  { title: 'ChatGPT plugin', description: 'Get clean, cookable recipes right inside ChatGPT.', status: 'In development' },
  { title: 'Amazon Alexa', description: 'Bring Cut The Crap to Amazon Alexa.', status: 'Planned' },
];

export default function ToolsScreen() {
  const colors = useThemeColors();
  const s = useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  const [error, setError] = useState('');

  const openTool = async (url: string) => {
    try {
      await Linking.openURL(url);
      setError('');
    } catch {
      setError('Could not open the Firefox add-on page.');
    }
  };

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.header}>
        <TouchableOpacity
          style={s.backButton}
          onPress={() => router.back()}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <ArrowLeftIcon size={18} color={colors.text} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>More ways to use Cut The Crap</Text>
      </View>
      <ScrollView contentContainerStyle={s.content}>
        <Text style={s.eyebrow}>Companion tools</Text>
        <Text style={s.title}>Bring Cut The Crap wherever you find and cook recipes.</Text>
        {TOOLS.map((tool, index) => (
          <View key={tool.title} style={s.tool}>
            <Text style={s.number}>{String(index + 1).padStart(2, '0')}</Text>
            <View style={s.toolCopy}>
              <Text style={s.toolTitle}>{tool.title}</Text>
              <Text style={s.description}>{tool.description}</Text>
              {'url' in tool ? (
                <TouchableOpacity
                  onPress={() => void openTool(tool.url)}
                  accessibilityRole="link"
                  accessibilityLabel={tool.action}
                >
                  <Text style={s.action}>{tool.action} ↗</Text>
                </TouchableOpacity>
              ) : (
                <Text style={s.status}>{tool.status}</Text>
              )}
            </View>
          </View>
        ))}
        {error ? <Text style={s.error} accessibilityRole="alert">{error}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  backButton: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.full,
    backgroundColor: colors.bgSubtle,
  },
  headerTitle: { flex: 1, color: colors.text, fontSize: fontSizes.lg, fontWeight: '700' },
  content: {
    width: '100%',
    maxWidth: 768,
    alignSelf: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.xl,
  },
  eyebrow: {
    color: colors.textMuted,
    fontSize: fontSizes.sm,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  title: {
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
    color: colors.text,
    fontSize: fontSizes['2xl'],
    fontWeight: '700',
    lineHeight: 30,
  },
  tool: {
    flexDirection: 'row',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  number: { color: colors.textMuted, fontSize: fontSizes.sm, fontWeight: '700' },
  toolCopy: { flex: 1, gap: spacing.xs },
  toolTitle: { color: colors.text, fontSize: fontSizes.lg, fontWeight: '700' },
  description: { color: colors.textSubtle, fontSize: fontSizes.base, lineHeight: 22 },
  status: { color: colors.textMuted, fontSize: fontSizes.sm, fontWeight: '600' },
  action: { color: colors.text, fontSize: fontSizes.sm, fontWeight: '700', textDecorationLine: 'underline' },
  error: { marginTop: spacing.md, color: colors.error, fontSize: fontSizes.sm },
});
