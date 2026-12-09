import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { feedbackApi } from '@/api/feedbackApi';
import { useThemeColors, fontSizes, spacing, radii } from '@/theme';
import type { ThemeColors } from '@/theme';
import type { Recipe } from '@/types/recipe';
import { buildRecipeReportMessage } from '@/utils/recipeReport';

const REPORT_CATEGORIES = [
  'Incorrect ingredients',
  'Incorrect instructions',
  'Missing or unclear information',
  'This page is not a recipe',
  'Other',
];

const MAX_DETAILS_LENGTH = 2000;

export default function RecipeReportButton({
  recipe,
  sourceUrl,
}: {
  recipe: Recipe;
  sourceUrl?: string;
}) {
  const colors = useThemeColors();
  const s = useMemo(() => createStyles(colors), [colors]);
  const [visible, setVisible] = useState(false);
  const [category, setCategory] = useState('');
  const [details, setDetails] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const open = () => {
    setCategory('');
    setDetails('');
    setSent(false);
    setError('');
    setVisible(true);
  };

  const close = () => setVisible(false);

  const submit = async () => {
    if (!category || sending) return;
    setSending(true);
    setError('');
    const message = buildRecipeReportMessage({
      category,
      details,
      recipeTitle: recipe.title,
      sourceUrl,
    });

    try {
      await feedbackApi.sendFeedback(message);
      setSent(true);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not send this report.');
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <TouchableOpacity
        style={s.trigger}
        onPress={open}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel="Report a problem with this recipe"
      >
        <Text style={s.triggerText}>Report a problem</Text>
      </TouchableOpacity>
      <Modal
        visible={visible}
        transparent
        animationType="fade"
        onRequestClose={close}
      >
        <KeyboardAvoidingView
          style={s.overlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={s.dialog}>
            <View style={s.header}>
              <Text style={s.title}>
                {sent ? 'Report received' : 'Report a recipe problem'}
              </Text>
              <TouchableOpacity
                onPress={close}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Close report dialog"
              >
                <Text style={s.closeText}>×</Text>
              </TouchableOpacity>
            </View>
            {sent ? (
              <>
                <Text style={s.description} accessibilityRole="text">
                  Thanks for helping us improve this recipe.
                </Text>
                <TouchableOpacity style={s.primaryButton} onPress={close}>
                  <Text style={s.primaryButtonText}>Done</Text>
                </TouchableOpacity>
              </>
            ) : (
              <ScrollView
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                <Text style={s.description}>
                  Tell us what went wrong with this recipe.
                </Text>
                <Text style={s.fieldLabel}>Category</Text>
                <View style={s.categories}>
                  {REPORT_CATEGORIES.map((item) => {
                    const selected = category === item;
                    return (
                      <TouchableOpacity
                        key={item}
                        style={[s.category, selected && s.categorySelected]}
                        onPress={() => setCategory(item)}
                        activeOpacity={0.7}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                      >
                        <Text style={[s.categoryText, selected && s.categoryTextSelected]}>
                          {item}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <Text style={s.fieldLabel}>More information (optional)</Text>
                <TextInput
                  style={s.input}
                  value={details}
                  onChangeText={setDetails}
                  maxLength={MAX_DETAILS_LENGTH}
                  multiline
                  numberOfLines={4}
                  textAlignVertical="top"
                  editable={!sending}
                  accessibilityLabel="More information about the recipe problem"
                />
                <Text style={s.count}>{details.length}/{MAX_DETAILS_LENGTH}</Text>
                {error ? <Text style={s.error} accessibilityRole="alert">{error}</Text> : null}
                <View style={s.actions}>
                  <TouchableOpacity
                    style={s.secondaryButton}
                    onPress={close}
                    disabled={sending}
                  >
                    <Text style={s.secondaryButtonText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[s.primaryButton, (!category || sending) && s.disabled]}
                    onPress={submit}
                    disabled={!category || sending}
                    accessibilityRole="button"
                  >
                    {sending
                      ? <ActivityIndicator color={colors.white} size="small" />
                      : <Text style={s.primaryButtonText}>Send report</Text>}
                  </TouchableOpacity>
                </View>
              </ScrollView>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  trigger: {
    alignSelf: 'flex-start',
    marginTop: spacing.sm,
    paddingVertical: spacing.xs,
  },
  triggerText: {
    color: colors.textMuted,
    fontSize: fontSizes.sm,
    textDecorationLine: 'underline',
  },
  overlay: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  dialog: {
    maxHeight: '90%',
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    padding: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.sm,
  },
  title: {
    flex: 1,
    color: colors.text,
    fontSize: fontSizes.xl,
    fontWeight: '700',
  },
  closeText: { color: colors.textMuted, fontSize: fontSizes['2xl'] },
  description: {
    marginBottom: spacing.md,
    color: colors.textMuted,
    fontSize: fontSizes.base,
    lineHeight: 22,
  },
  fieldLabel: {
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
    color: colors.text,
    fontSize: fontSizes.sm,
    fontWeight: '600',
  },
  categories: { gap: spacing.xs },
  category: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
  },
  categorySelected: {
    borderColor: colors.bgButton,
    backgroundColor: colors.bgSubtle,
  },
  categoryText: { color: colors.textMuted, fontSize: fontSizes.base },
  categoryTextSelected: { color: colors.text, fontWeight: '600' },
  input: {
    minHeight: 96,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderInput,
    borderRadius: radii.md,
    color: colors.text,
    backgroundColor: colors.bgSubtle,
  },
  count: {
    marginTop: spacing.xs,
    color: colors.textMuted,
    fontSize: fontSizes.xs,
    textAlign: 'right',
  },
  error: {
    marginTop: spacing.sm,
    color: colors.error,
    fontSize: fontSizes.sm,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  primaryButton: {
    minHeight: 44,
    minWidth: 116,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.bgButton,
  },
  primaryButtonText: { color: colors.white, fontWeight: '700' },
  secondaryButton: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  secondaryButtonText: { color: colors.textMuted, fontWeight: '600' },
  disabled: { opacity: 0.5 },
});
