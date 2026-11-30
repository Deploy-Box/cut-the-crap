import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import TimersPanel from '@/components/TimersPanel';
import { useRecipeStore } from '@/store/recipeStore';
import { useTimerStore } from '@/store/timerStore';
import { formatDuration, splitInstructionByDuration } from '@/utils/duration';
import { scheduleTimerNotification } from '@/utils/notifications';
import { useThemeColors, fontSizes, spacing } from '@/theme';
import type { ThemeColors } from '@/theme';

export default function CookingModeScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const s = useMemo(() => createStyles(colors), [colors]);
  const recipe = useRecipeStore((state) => state.result?.recipe);
  const [stepIndex, setStepIndex] = useState(0);
  const startTimer = useTimerStore((state) => state.startTimer);
  const setNotificationId = useTimerStore((state) => state.setNotificationId);
  const steps = recipe?.steps ?? [];
  const currentStep = steps[stepIndex];
  const instruction =
    typeof currentStep === 'string' ? currentStep : currentStep?.instruction;

  useEffect(() => {
    setStepIndex(0);
  }, [recipe]);

  const handleStartTimer = async (seconds: number, durationText: string) => {
    const label = `Step ${stepIndex + 1} · ${durationText}`;
    startTimer({
      label,
      recipeTitle: recipe?.title ?? 'Recipe',
      stepIndex,
      durationSeconds: seconds,
    });
    const timers = useTimerStore.getState().timers;
    const timer = timers[timers.length - 1];
    if (timer) {
      const notificationId = await scheduleTimerNotification(label, seconds);
      setNotificationId(timer.id, notificationId);
    }
  };

  const renderInstruction = (text: string) => (
    <Text style={s.stepText}>
      {splitInstructionByDuration(text).map((part, index) => {
        if (part.seconds === undefined) {
          return <Text key={`text-${index}`}>{part.text}</Text>;
        }
        const seconds = part.seconds;
        const timerText = part.range ? `${part.text} (${formatDuration(seconds)} timer)` : part.text;
        return (
          <Text
            key={`duration-${index}`}
            style={s.durationChip}
            onPress={() => handleStartTimer(seconds, timerText)}
            accessibilityRole="button"
            accessibilityLabel={`Start ${timerText} timer`}
          >
            {timerText}
          </Text>
        );
      })}
    </Text>
  );

  return (
    <SafeAreaView style={s.safeArea} edges={['top', 'bottom']}>
      <View style={s.header}>
        <TouchableOpacity
          style={s.backButton}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Text style={s.backText}>Back</Text>
        </TouchableOpacity>
        <View style={s.headerTitle}>
          <Text style={s.title}>Cooking Mode</Text>
          {recipe?.title ? <Text style={s.recipeTitle} numberOfLines={1}>{recipe.title}</Text> : null}
        </View>
      </View>
      {steps.length ? (
        <View style={s.stepView}>
          <View style={s.stepHeader}>
            <Text style={s.stepsHeading}>Recipe Steps</Text>
            <Text style={s.stepCount}>Step {stepIndex + 1} of {steps.length}</Text>
          </View>
          <View style={s.currentStep}>
            <View style={s.stepNumber}>
              <Text style={s.stepNumberText}>{stepIndex + 1}</Text>
            </View>
            {instruction ? renderInstruction(instruction) : null}
          </View>
          <View style={s.navigation}>
            <TouchableOpacity
              style={[s.navigationButton, stepIndex === 0 && s.disabledButton]}
              onPress={() => setStepIndex((index) => Math.max(0, index - 1))}
              disabled={stepIndex === 0}
              accessibilityRole="button"
              accessibilityLabel="Previous recipe step"
            >
              <Text style={s.navigationText}>Previous</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.navigationButton, stepIndex === steps.length - 1 && s.disabledButton]}
              onPress={() => setStepIndex((index) => Math.min(steps.length - 1, index + 1))}
              disabled={stepIndex === steps.length - 1}
              accessibilityRole="button"
              accessibilityLabel="Next recipe step"
            >
              <Text style={s.navigationText}>Next</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : <Text style={s.noSteps}>No recipe steps available.</Text>}
      <TimersPanel embedded />
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.lg,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderLight,
    },
    backButton: { paddingVertical: 8, paddingRight: 12 },
    backText: { color: colors.text, fontWeight: '700' },
    headerTitle: { flex: 1 },
    title: { color: colors.textDark, fontSize: fontSizes['2xl'], fontWeight: '800' },
    recipeTitle: { color: colors.textLight, marginTop: 2 },
    stepView: {
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.lg,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderLight,
    },
    stepHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 12,
    },
    stepsHeading: { color: colors.textDark, fontSize: fontSizes.lg, fontWeight: '800', marginBottom: 8 },
    stepCount: { color: colors.textLight, fontSize: fontSizes.sm, fontWeight: '700' },
    currentStep: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
    stepNumber: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: colors.bgButton,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepNumberText: { color: colors.white, fontWeight: '700' },
    stepText: { flex: 1, color: colors.text, fontSize: fontSizes.lg, lineHeight: 25 },
    durationChip: {
      color: colors.success,
      fontWeight: '700',
      textDecorationLine: 'underline',
      backgroundColor: colors.bgSubtle,
    },
    navigation: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: 16,
    },
    navigationButton: {
      backgroundColor: colors.bgSubtle,
      borderRadius: 8,
      paddingHorizontal: 14,
      paddingVertical: 9,
    },
    disabledButton: { opacity: 0.45 },
    navigationText: { color: colors.text, fontWeight: '700' },
    noSteps: { color: colors.textLight, padding: spacing.lg },
  });
