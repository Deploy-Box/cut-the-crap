import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowLeftIcon } from '@/components/Icons';
import { recipeApi } from '@/api/recipeApi';
import { useAuthStore } from '@/store/authStore';
import { useRecipeStore } from '@/store/recipeStore';
import { useSubscriptionStore } from '@/store/subscriptionStore';
import { PREMIUM_FEATURES_ENABLED } from '@/config/features';
import { useThemeColors, useIsDarkMode, useThemePreference, fontSizes, spacing, radii } from '@/theme';
import type { ThemeColors } from '@/theme';
import type { SavedRecipeSummary } from '@/types/recipe';

export default function AccountScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const s = useMemo(() => createStyles(colors), [colors]);
  const user = useAuthStore((state) => state.user);
  const login = useAuthStore((state) => state.login);
  const logout = useAuthStore((state) => state.logout);
  const deleteAccount = useAuthStore((state) => state.deleteAccount);
  const openSavedRecipe = useRecipeStore((state) => state.openSavedRecipe);
  const openHistoryRecipe = useRecipeStore((state) => state.openHistoryRecipe);
  const isPro = useSubscriptionStore((state) => state.isPro);
  const subscriptionSource = useSubscriptionStore((state) => state.source);
  const isDark = useIsDarkMode();
  const { preference, setPreference } = useThemePreference();

  const [saved, setSaved] = useState<SavedRecipeSummary[]>([]);
  const [history, setHistory] = useState<SavedRecipeSummary[]>([]);
  const [tab, setTab] = useState<'saved' | 'history'>('saved');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    let active = true;
    Promise.all([recipeApi.getSavedRecipes(), recipeApi.getRecipeHistory()])
      .then(([savedRecipes, recentRecipes]) => {
        if (active) {
          setSaved(savedRecipes);
          setHistory(recentRecipes);
        }
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load recipes.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [user]);

  const handleOpenRecipe = async (recipe: SavedRecipeSummary) => {
    setOpeningId(recipe.id);
    try {
      if (tab === 'saved') {
        await openSavedRecipe(recipe.id);
        router.push({ pathname: '/result', params: { savedRecipeId: recipe.id } });
      } else {
        await openHistoryRecipe(recipe.id);
        router.push({ pathname: '/result', params: { historyRecipeId: recipe.id } });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open this recipe.');
    } finally {
      setOpeningId(null);
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
      router.replace('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not log out.');
    }
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    setError('');
    try {
      await deleteAccount();
      setConfirmingDelete(false);
      router.replace('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete your account.');
      setDeleting(false);
    }
  };

  const recipes = tab === 'saved' ? saved : history;

  return (
    <SafeAreaView style={s.safeArea} edges={['top', 'bottom']}>
      <View style={s.header}>
        <TouchableOpacity
          style={s.backButton}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <ArrowLeftIcon size={19} color={colors.text} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Account</Text>
        <View style={s.backButton} />
      </View>

      <ScrollView contentContainerStyle={s.content}>
        {user ? (
          <>
            <Text style={s.title}>Hello, {user.name || user.email}.</Text>
            <Text style={s.email}>{user.email}</Text>

            <View style={s.tabs}>
              <TouchableOpacity
                style={[s.tab, tab === 'saved' && s.activeTab]}
                onPress={() => setTab('saved')}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === 'saved' }}
              >
                <Text style={[s.tabText, tab === 'saved' && s.activeTabText]}>Saved</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.tab, tab === 'history' && s.activeTab]}
                onPress={() => setTab('history')}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === 'history' }}
              >
                <Text style={[s.tabText, tab === 'history' && s.activeTabText]}>History</Text>
              </TouchableOpacity>
            </View>

            {error ? <Text style={s.error} accessibilityRole="alert">{error}</Text> : null}
            {loading ? (
              <Text style={s.muted}>Loading recipes…</Text>
            ) : recipes.length === 0 ? (
              <Text style={s.muted}>{tab === 'saved' ? 'No saved recipes yet.' : 'No recent recipes yet.'}</Text>
            ) : (
              <View style={s.recipeList}>
                {recipes.map((recipe) => (
                  <TouchableOpacity
                    key={recipe.id}
                    style={s.recipeRow}
                    onPress={() => void handleOpenRecipe(recipe)}
                    disabled={openingId === recipe.id}
                    accessibilityRole="link"
                  >
                    <Text style={s.recipeTitle} numberOfLines={2}>
                      {openingId === recipe.id ? 'Opening…' : recipe.title}
                    </Text>
                    {recipe.createdAt ? (
                      <Text style={s.recipeDate}>{new Date(recipe.createdAt).toLocaleDateString()}</Text>
                    ) : null}
                  </TouchableOpacity>
                ))}
              </View>
            )}

            <View style={s.section}>
              <Text style={s.sectionTitle}>Account</Text>
              {isPro || PREMIUM_FEATURES_ENABLED ? (
                <TouchableOpacity
                  style={s.actionButton}
                  onPress={() => router.push(isPro ? '/customer-center' : '/upgrade')}
                  accessibilityRole="button"
                >
                  <Text style={s.actionText}>{isPro ? 'Manage Subscription' : 'Upgrade to Pro'}</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity style={s.actionButton} onPress={() => void handleLogout()} accessibilityRole="button">
                <Text style={s.actionText}>Log out</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.actionButton, s.dangerButton]}
                onPress={() => setConfirmingDelete(true)}
                accessibilityRole="button"
              >
                <Text style={s.dangerText}>Delete account</Text>
              </TouchableOpacity>
            </View>
          </>
        ) : (
          <View style={s.signedOut}>
            <Text style={s.title}>Sign in to see your recipes.</Text>
            <Text style={s.muted}>Your saved recipes, recent history, and account settings live here.</Text>
            <TouchableOpacity style={s.primaryButton} onPress={() => void login()} accessibilityRole="button">
              <Text style={s.primaryButtonText}>Log in</Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={s.section}>
          <Text style={s.sectionTitle}>Appearance</Text>
          <TouchableOpacity
            style={s.actionButton}
            onPress={() => setPreference(isDark ? 'light' : 'dark')}
            accessibilityRole="button"
            accessibilityLabel={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            <Text style={s.actionText}>{isDark ? 'Light mode' : 'Dark mode'}</Text>
          </TouchableOpacity>
          {preference !== 'system' ? (
            <TouchableOpacity style={s.actionButton} onPress={() => setPreference('system')} accessibilityRole="button">
              <Text style={s.actionText}>Use system theme</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={s.section}>
          <Text style={s.sectionTitle}>More</Text>
          <TouchableOpacity style={s.actionButton} onPress={() => router.push('/tools')} accessibilityRole="link">
            <Text style={s.actionText}>More ways to use Cut The Crap</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.actionButton} onPress={() => router.push('/feedback')} accessibilityRole="link">
            <Text style={s.actionText}>Send feedback</Text>
          </TouchableOpacity>
          <View style={s.legalRow}>
            <TouchableOpacity onPress={() => router.push('/privacy')} accessibilityRole="link">
              <Text style={s.legalText}>Privacy</Text>
            </TouchableOpacity>
            <Text style={s.legalDivider}>·</Text>
            <TouchableOpacity onPress={() => router.push('/terms')} accessibilityRole="link">
              <Text style={s.legalText}>Terms</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>

      <Modal
        visible={confirmingDelete}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmingDelete(false)}
      >
        <View style={s.modalOverlay}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>Delete account?</Text>
            <Text style={s.modalBody}>
              This permanently deletes your account and saved recipes. Deleting your account does not cancel a subscription
              {subscriptionSource ? ` billed through ${subscriptionSource === 'app_store' ? 'Apple' : subscriptionSource === 'stripe' ? 'Stripe' : 'Google Play'}` : ''}.
              {isPro ? ' Cancel it in the store where you subscribed before deleting your account.' : ''}
            </Text>
            <View style={s.modalActions}>
              <TouchableOpacity
                style={s.cancelButton}
                onPress={() => setConfirmingDelete(false)}
                disabled={deleting}
                accessibilityRole="button"
              >
                <Text style={s.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={s.deleteButton}
                onPress={() => void handleDeleteAccount()}
                disabled={deleting}
                accessibilityRole="button"
              >
                <Text style={s.deleteText}>{deleting ? 'Deleting…' : 'Delete'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  backButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: colors.text, fontSize: fontSizes.lg, fontWeight: '700' },
  content: { width: '100%', maxWidth: 768, alignSelf: 'center', padding: spacing.xl, paddingBottom: spacing.xxl },
  title: { color: colors.textDark, fontSize: fontSizes['3xl'], fontWeight: '700' },
  email: { color: colors.textMuted, fontSize: fontSizes.base, marginTop: spacing.xs },
  tabs: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    gap: spacing.sm,
    marginTop: spacing.xl,
    marginBottom: spacing.md,
  },
  tab: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radii.full, backgroundColor: colors.bgSubtle },
  activeTab: { backgroundColor: colors.bgButton },
  tabText: { color: colors.textMuted, fontWeight: '600' },
  activeTabText: { color: colors.white },
  muted: { color: colors.textMuted, fontSize: fontSizes.base, lineHeight: 22 },
  error: { color: colors.error, fontSize: fontSizes.sm, marginBottom: spacing.md },
  recipeList: { borderTopWidth: 1, borderTopColor: colors.borderLight },
  recipeRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  recipeTitle: { color: colors.text, fontSize: fontSizes.base, flex: 1 },
  recipeDate: { color: colors.textLight, fontSize: fontSizes.xs },
  section: { marginTop: spacing.xxl },
  sectionTitle: {
    color: colors.textDark,
    fontSize: fontSizes.lg,
    fontWeight: '700',
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  actionButton: {
    minHeight: 46,
    justifyContent: 'center',
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  actionText: { color: colors.text, fontSize: fontSizes.base, fontWeight: '600' },
  dangerButton: { borderBottomWidth: 0 },
  dangerText: { color: colors.error, fontSize: fontSizes.base, fontWeight: '600' },
  legalRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingTop: spacing.md },
  legalText: { color: colors.textMuted, fontSize: fontSizes.sm, textDecorationLine: 'underline' },
  legalDivider: { color: colors.textMuted },
  signedOut: { gap: spacing.md, marginBottom: spacing.xl },
  primaryButton: { alignSelf: 'flex-start', backgroundColor: colors.bgButton, borderRadius: radii.md, paddingHorizontal: spacing.xl, paddingVertical: spacing.md },
  primaryButtonText: { color: colors.white, fontWeight: '700' },
  modalOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.xl, backgroundColor: 'rgba(0,0,0,0.5)' },
  modalCard: { width: '100%', maxWidth: 380, backgroundColor: colors.background, borderRadius: radii.lg, padding: spacing.xl },
  modalTitle: { color: colors.text, fontSize: fontSizes.xl, fontWeight: '700' },
  modalBody: { color: colors.textMuted, fontSize: fontSizes.base, lineHeight: 22, marginTop: spacing.sm },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.md, marginTop: spacing.xl },
  cancelButton: { paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  cancelText: { color: colors.textMuted, fontWeight: '600' },
  deleteButton: { backgroundColor: colors.error, paddingVertical: spacing.md, paddingHorizontal: spacing.lg, borderRadius: radii.md },
  deleteText: { color: '#fff', fontWeight: '700' },
});
