import React, { useEffect, useCallback, useMemo, useState, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Modal,
  BackHandler,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { isAxiosError } from 'axios';
import RecipeCard from '@/components/RecipeCard';
import NotRecipePage from '@/components/NotRecipePage';
import { ArrowLeftIcon, BookmarkIcon, BookmarkFilledIcon } from '@/components/Icons';
import { useRecipeStore } from '@/store/recipeStore';
import { useAuthStore } from '@/store/authStore';
import { recipeApi } from '@/api/recipeApi';
import { successFeedback, errorFeedback } from '@/utils/haptics';
import { useThemeColors, fontSizes, spacing, radii } from '@/theme';
import { PREMIUM_FEATURES_ENABLED } from '@/config/features';
import type { ThemeColors } from '@/theme';

/**
 * Displays the recipe result, "not a recipe" page, or an error fallback.
 * Back button resets the store and returns to input.
 *
 * On web, URL query params (savedRecipeId, historyRecipeId, url)
 * allow the recipe to survive a page refresh.
 */
export default function ResultScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    savedRecipeId?: string;
    historyRecipeId?: string;
    url?: string;
  }>();
  const colors = useThemeColors();
  const s = useMemo(() => createStyles(colors), [colors]);
  const { result, error, url, reset, savedRecipeId, openSavedRecipe, openHistoryRecipe } =
    useRecipeStore();
  const user = useAuthStore((s) => s.user);
  const login = useAuthStore((s) => s.login);

  const [saved, setSaved] = useState(!!savedRecipeId);
  const [saving, setSaving] = useState(false);
  const [showLimitModal, setShowLimitModal] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [isRehydrating, setIsRehydrating] = useState(false);
  const rehydrationAttempted = useRef(false);

  const FREE_RECIPE_LIMIT = 5;

  useEffect(() => {
    setSaveError('');
  }, [result?.recipe]);

  // Rehydrate store from URL query params on web refresh
  useEffect(() => {
    if (rehydrationAttempted.current) return;
    rehydrationAttempted.current = true;

    const storeHasData = result || error;
    if (storeHasData) return;

    const { savedRecipeId: paramSavedId, historyRecipeId: paramHistoryId, url: paramUrl } = params;

    if (paramSavedId) {
      setIsRehydrating(true);
      openSavedRecipe(paramSavedId).finally(() => setIsRehydrating(false));
    } else if (paramHistoryId) {
      setIsRehydrating(true);
      openHistoryRecipe(paramHistoryId).finally(() => setIsRehydrating(false));
    } else if (paramUrl) {
      setIsRehydrating(true);
      recipeApi
        .summarize(paramUrl)
        .then((data) => {
          useRecipeStore.setState({
            result: data,
            url: paramUrl,
            error: null,
            isLoading: false,
            savedRecipeId: null,
          });
        })
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : 'Something went wrong';
          useRecipeStore.setState({ error: `Something went wrong: ${message}`, result: null });
        })
        .finally(() => setIsRehydrating(false));
    } else {
      router.replace('/');
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSave = async () => {
    const recipe = result?.recipe;
    if (!recipe || saving || saved) return;
    setSaving(true);
    setSaveError('');
    try {
      await recipeApi.saveRecipe(recipe, url || undefined);
      setSaved(true);
      successFeedback();
    } catch (err) {
      if (
        PREMIUM_FEATURES_ENABLED &&
        isAxiosError(err) &&
        err.response?.status === 403 &&
        err.response?.data?.error?.code === 'RECIPE_LIMIT_REACHED'
      ) {
        setShowLimitModal(true);
      } else {
        setSaveError(err instanceof Error ? err.message : 'Could not save your recipe.');
      }
      errorFeedback();
    } finally {
      setSaving(false);
    }
  };

  const handleBack = useCallback(() => {
    reset();
    router.replace('/');
  }, [reset, router]);

  // Intercept Android hardware back button so it resets store state
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleBack();
      return true;
    });
    return () => sub.remove();
  }, [handleBack]);

  const recipe = result?.recipe;
  const isNotRecipe = result?.is_recipe === false;
  const summary = result?.summary;
  const pageTitle = result?.title;

  return (
    <SafeAreaView style={s.safeArea} edges={['top', 'bottom']}>
      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity
          style={s.backButton}
          onPress={handleBack}
          activeOpacity={0.7}
          accessibilityLabel="Go back"
          accessibilityRole="button"
        >
          <ArrowLeftIcon size={20} color={colors.text} />
        </TouchableOpacity>
        <View style={s.headerCenter}>
          {pageTitle ? (
            <Text style={s.headerPageTitle} numberOfLines={1}>
              {pageTitle}
            </Text>
          ) : null}
        </View>
        {recipe ? (
          <View style={s.headerActions}>
            {user ? (
              <TouchableOpacity
                style={s.saveButton}
                onPress={handleSave}
                disabled={saving || saved}
                activeOpacity={0.7}
                accessibilityLabel={saved ? "Recipe saved" : "Save recipe"}
                accessibilityRole="button"
              >
                {saved ? (
                  <BookmarkFilledIcon size={20} color={colors.success} />
                ) : (
                  <BookmarkIcon size={20} color={colors.text} />
                )}
                <Text style={[s.saveButtonText, saved && { color: colors.success }]}>
                  {saved ? 'Saved' : saving ? 'Saving…' : 'Save'}
                </Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={s.saveButton}
                onPress={() => void login()}
                activeOpacity={0.7}
                accessibilityLabel="Log in to save this recipe"
                accessibilityRole="button"
              >
                <Text style={s.saveButtonText}>Log in to save</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : null}
      </View>

      {/* Content */}
      <ScrollView
        style={s.scrollView}
        contentContainerStyle={s.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {saveError ? <Text style={s.saveError} accessibilityRole="alert">{saveError}</Text> : null}
        {isRehydrating ? (
          <View style={s.rehydratingContainer}>
            <ActivityIndicator size="large" color={colors.bgButton} />
            <Text style={s.rehydratingText}>Loading recipe…</Text>
          </View>
        ) : recipe ? (
          <>
            <RecipeCard recipe={recipe} url={url} />
            {recipe.steps?.length ? (
              <TouchableOpacity
                style={s.cookingModeButton}
                onPress={() => router.push('/cooking-mode')}
                activeOpacity={0.8}
                accessibilityLabel="Start cooking mode"
                accessibilityRole="button"
              >
                <Text style={s.cookingModeButtonText}>🍳  Start Cooking</Text>
              </TouchableOpacity>
            ) : null}
          </>
        ) : isNotRecipe ? (
          <NotRecipePage title={pageTitle} onBack={handleBack} />
        ) : error ? (
          <View style={s.responseContent}>
            <Text style={s.responseText}>{error}</Text>
            <TouchableOpacity
              style={s.tryAgainButton}
              onPress={handleBack}
              activeOpacity={0.7}
              accessibilityLabel="Try another URL"
              accessibilityRole="button"
            >
              <ArrowLeftIcon size={20} color={colors.text} />
              <Text style={s.tryAgainText}>Try another URL</Text>
            </TouchableOpacity>
          </View>
        ) : summary ? (
          <View style={s.responseContent}>
            <Text style={s.responseText}>{summary}</Text>
            <TouchableOpacity
              style={s.tryAgainButton}
              onPress={handleBack}
              activeOpacity={0.7}
              accessibilityLabel="Try another URL"
              accessibilityRole="button"
            >
              <ArrowLeftIcon size={20} color={colors.text} />
              <Text style={s.tryAgainText}>Try another URL</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </ScrollView>

      <Modal
        visible={showLimitModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowLimitModal(false)}
      >
        <View style={s.modalOverlay}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>Free recipe limit reached</Text>
            <Text style={s.modalBody}>
              Free accounts can save up to {FREE_RECIPE_LIMIT} recipes. Upgrade to Pro for unlimited saves.
            </Text>
            <View style={s.modalActions}>
              <TouchableOpacity
                style={s.modalSecondaryBtn}
                onPress={() => setShowLimitModal(false)}
                accessibilityRole="button"
              >
                <Text style={s.modalSecondaryText}>Not now</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={s.modalPrimaryBtn}
                onPress={() => {
                  setShowLimitModal(false);
                  router.push('/upgrade');
                }}
                accessibilityRole="button"
              >
                <Text style={s.modalPrimaryText}>Upgrade to Pro</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 12,
      paddingHorizontal: 16,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      minHeight: 48,
      gap: 8,
    },
    backButton: {
      width: 34,
      height: 34,
      borderRadius: radii.sm,
      backgroundColor: colors.bgInput,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    saveButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      height: 34,
      paddingHorizontal: 10,
      borderRadius: radii.sm,
      backgroundColor: colors.bgInput,
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexShrink: 0,
    },
    saveButtonText: {
      fontSize: fontSizes.sm,
      fontWeight: '600',
      color: colors.text,
    },
    saveError: {
      marginBottom: spacing.md,
      color: colors.error,
      fontSize: fontSizes.sm,
      textAlign: 'center',
    },
    headerCenter: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      overflow: 'hidden',
    },
    headerPageTitle: {
      fontSize: fontSizes.base,
      color: colors.textMuted,
      flexShrink: 1,
    },
    scrollView: {
      flex: 1,
    },
    scrollContent: {
      maxWidth: 768,
      alignSelf: 'center',
      width: '100%',
      paddingHorizontal: spacing.xxl,
      paddingVertical: spacing.xxl,
    },
    cookingModeButton: {
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: spacing.lg,
      paddingVertical: 14,
      paddingHorizontal: spacing.lg,
      borderRadius: radii.md,
      backgroundColor: colors.bgButton,
    },
    cookingModeButtonText: {
      color: colors.white,
      fontSize: fontSizes.base,
      fontWeight: '700',
    },
    responseContent: {
      alignItems: 'center',
    },
    rehydratingContainer: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 80,
      gap: spacing.md,
    },
    rehydratingText: {
      fontSize: fontSizes.base,
      color: colors.textMuted,
    },
    responseText: {
      fontSize: fontSizes.lg,
      color: colors.text,
      lineHeight: 25,
      textAlign: 'center',
    },
    tryAgainButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 24,
      paddingVertical: 10,
      paddingHorizontal: 20,
      borderRadius: radii.md,
      backgroundColor: colors.bgInput,
    },
    tryAgainText: {
      fontSize: fontSizes.base,
      fontWeight: '600',
      color: colors.text,
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.5)',
      justifyContent: 'center',
      alignItems: 'center',
    },
    modalCard: {
      width: '85%',
      maxWidth: 360,
      backgroundColor: colors.background,
      borderRadius: radii.lg,
      padding: spacing.xxl,
    },
    modalTitle: {
      fontSize: fontSizes.xl,
      fontWeight: '700',
      color: colors.text,
      marginBottom: spacing.sm,
      textAlign: 'center',
    },
    modalBody: {
      fontSize: fontSizes.base,
      color: colors.textMuted,
      lineHeight: 22,
      textAlign: 'center',
      marginBottom: spacing.xl,
    },
    modalActions: {
      flexDirection: 'row',
      justifyContent: 'center',
      gap: spacing.md,
    },
    modalSecondaryBtn: {
      flex: 1,
      paddingVertical: 10,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
    },
    modalSecondaryText: {
      fontSize: fontSizes.sm,
      fontWeight: '600',
      color: colors.textMuted,
    },
    modalPrimaryBtn: {
      flex: 1,
      paddingVertical: 10,
      borderRadius: radii.md,
      backgroundColor: colors.bgButton,
      alignItems: 'center',
    },
    modalPrimaryText: {
      fontSize: fontSizes.sm,
      fontWeight: '700',
      color: '#fff',
    },
  });
