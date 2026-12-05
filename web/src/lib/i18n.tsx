import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type AppLanguage = "en" | "kn" | "hi";

const STORAGE_KEY = "dinachari_lang";

export const LANGUAGE_OPTIONS: ReadonlyArray<{
  code: AppLanguage;
  nativeLabel: string;
  shortLabel: string;
  englishName: string;
  speechLocale: string;
}> = [
  { code: "en", nativeLabel: "English", shortLabel: "EN", englishName: "English", speechLocale: "en-IN" },
  { code: "kn", nativeLabel: "ಕನ್ನಡ", shortLabel: "ಕನ್ನಡ", englishName: "Kannada", speechLocale: "kn-IN" },
  { code: "hi", nativeLabel: "हिन्दी", shortLabel: "हिन्दी", englishName: "Hindi", speechLocale: "hi-IN" },
];

const TRANSLATIONS = {
  en: {
    // Brand & Navigation
    "brand.name": "Dinachari",
    "brand.tagline": "Your calm daily routine, nutrition, workout, and wellness companion.",
    "nav.today": "Today",
    "nav.meals": "Meals",
    "nav.health": "Health",
    "nav.workouts": "Workouts",
    "nav.insights": "Insights",
    "nav.foods": "Foods",
    "nav.inventory": "Inventory",
    "nav.settings": "Settings",
    "nav.more": "More",
    "nav.signOut": "Sign out",

    // Landing & Guest Mode
    "auth.signInGoogle": "Sign in with Google",
    "auth.exploreGuest": "Explore as Guest",
    "auth.guestBanner": "Guest preview — explore foods, calculator & guided workouts. Sign in with Google to save logs.",
    "auth.guestModalTitle": "Sign in with Google to save your data",
    "auth.guestModalDesc": "You are browsing as a guest. Sign in with your Google account to save meals, workouts, plans, water logs, and habits.",
    "auth.continueGuest": "Continue exploring as Guest",
    "auth.guestCalculator": "Guest estimator",
    "auth.backToPreview": "Back to preview",

    // Language & Common
    "common.language": "Language",
    "common.save": "Save",
    "common.cancel": "Cancel",
    "common.edit": "Edit",
    "common.delete": "Delete",
    "common.close": "Close",
    "common.back": "Back",
    "common.continue": "Continue",
    "common.optional": "optional",
    "common.loading": "Loading…",
    "common.minutes": "min",

    // Onboarding & Limited Budget
    "onboarding.stepOf": "Step {step} of {total}",
    "onboarding.aboutYou": "About you",
    "onboarding.bodyMeasures": "Body measurements",
    "onboarding.activityGoals": "Activity & goals",
    "onboarding.dietSetup": "Diet & practical setup",
    "onboarding.livingNotes": "Living setup & notes",
    "onboarding.reviewTargets": "Review your starting targets",
    "onboarding.limitedBudgetToggle": "I have a limited monthly food budget",
    "onboarding.limitedBudgetHint": "Only check this if you want to enter an optional monthly food budget ceiling.",
    "onboarding.monthlyBudgetLabel": "Monthly food budget",
    "onboarding.monthlyBudgetPlaceholder": "e.g. 5000",
    "onboarding.monthlyBudgetHelp": "Used only to highlight budget-friendly high-protein staples. Leave blank anytime.",

    // Home
    "home.greetingMorning": "Good morning",
    "home.greetingAfternoon": "Good afternoon",
    "home.greetingEvening": "Good evening",
    "home.quickActions": "Quick log",
    "home.logMeal": "Log meal",
    "home.addWater": "Add water",
    "home.logWorkout": "Log workout",
    "home.startWorkout": "Start guided workout",

    // Workouts & Guided Coach
    "workouts.title": "Workouts",
    "workouts.subtitle": "Personalized plans, trainer-led guided sessions with live audio coaching, and progress tracking.",
    "workouts.tabPlan": "My Plan & Guided",
    "workouts.tabLibrary": "Trainer Library",
    "workouts.tabHistory": "History & Progress",
    "workouts.logManualBtn": "Log finished workout",
    "workouts.startGuidedBtn": "Start Guided Workout",
    "workouts.customizePlanBtn": "Customize plan",
    "workouts.setupTitle": "Build your personalized workout plan",
    "workouts.setupSubtitle": "Tell us where you work out and what equipment you have. We'll build a flexible daily split with animations, timers, and audio coaching.",
    "workouts.qEquipment": "Where do you work out & what equipment do you have?",
    "workouts.eqHomeNone": "Home — No equipment",
    "workouts.eqHomeNoneDesc": "Bodyweight-only routines you can do anywhere.",
    "workouts.eqHomeDb": "Home — Dumbbells / Bands",
    "workouts.eqHomeDbDesc": "Home training with dumbbells or resistance bands.",
    "workouts.eqGym": "Full Gym access",
    "workouts.eqGymDesc": "Barbells, machines, cables, benches & dumbbells.",
    "workouts.qGoal": "What is your primary training focus?",
    "workouts.goalStrength": "Strength & Muscle",
    "workouts.goalHiit": "Fat Loss & HIIT",
    "workouts.goalYoga": "Yoga & Mobility",
    "workouts.goalBalanced": "Balanced Fitness",
    "workouts.qDuration": "Time available per workout",
    "workouts.qDays": "Workout days per week",
    "workouts.qLevel": "Current fitness level",
    "workouts.levelBeginner": "Beginner",
    "workouts.levelIntermediate": "Intermediate",
    "workouts.levelAdvanced": "Advanced",
    "workouts.generateBtn": "Build my weekly plan",
    "workouts.rebuildBtn": "Change equipment / rebuild",
    "workouts.timeRequired": "Time required",
    "workouts.restDayTitle": "Rest & Active Recovery",
    "workouts.restDayDesc": "Scheduled rest day — take a light walk, stretch, or pick any Trainer Library flow if you feel energetic.",
    "workouts.filterAll": "All",
    "workouts.filterStrength": "Strength",
    "workouts.filterHiit": "HIIT",
    "workouts.filterYoga": "Yoga",
    "workouts.filterMobility": "Mobility",
    "workouts.filterDurationAny": "Any duration",
    "workouts.filterDurationShort": "≤ 15 min",
    "workouts.filterDurationMed": "16–30 min",
    "workouts.filterDurationLong": "30+ min",
    "workouts.filterEquipAny": "Any equipment",
    "workouts.coachVoiceOn": "Voice Coach On",
    "workouts.coachVoiceOff": "Voice Muted",
    "workouts.coachBeepsOn": "Beeps On",
    "workouts.coachBeepsOff": "Beeps Off",
    "workouts.benefitsTitle": "Why it helps (Benefits)",
    "workouts.rulesTitle": "Form rules & safety checkpoints",
    "workouts.breathingTitle": "Breathing guide (Inhale / Exhale)",
    "workouts.replayVoice": "Read rules & benefits aloud",
    "workouts.completeSet": "Complete set",
    "workouts.restTitle": "Rest & recover",
    "workouts.skipRest": "Skip rest",
    "workouts.addRest15": "+15s rest",
    "workouts.skipExercise": "Skip exercise",
    "workouts.pause": "Pause",
    "workouts.resume": "Resume",
    "workouts.endAndSave": "Finish & Auto-Log",
    "workouts.autoLogged": "Workout automatically saved to your log!",
    "workouts.editorTitle": "Customize workout plan",
    "workouts.addExercise": "Add exercise",
    "workouts.swapExercise": "Swap",
    "workouts.saveChanges": "Save changes",
    "workouts.saveAndStart": "Save & Start Guided",

    // Settings
    "settings.title": "Settings",
    "settings.languageDesc": "Choose your preferred display and audio coach language across Dinachari.",
  },
  kn: {
    // Brand & Navigation
    "brand.name": "ದಿನಚರಿ",
    "brand.tagline": "ನಿಮ್ಮ ದೈನಂದಿನ ಆಹಾರ, ವ್ಯಾಯಾಮ, ಅಭ್ಯಾಸ ಮತ್ತು ಆರೋಗ್ಯದ ಶಾಂತ ಸಂಗಾತಿ.",
    "nav.today": "ಇಂದು",
    "nav.meals": "ಆಹಾರ",
    "nav.health": "ಆರೋಗ್ಯ",
    "nav.workouts": "ವ್ಯಾಯಾಮ",
    "nav.insights": "ವಿಶ್ಲೇಷಣೆ",
    "nav.foods": "ಆಹಾರ ಪಟ್ಟಿ",
    "nav.inventory": "ದಾಸ್ತಾನು",
    "nav.settings": "ಸೆಟ್ಟಿಂಗ್ಸ್",
    "nav.more": "ಇನ್ನಷ್ಟು",
    "nav.signOut": "ಸೈನ್ ಔಟ್",

    // Landing & Guest Mode
    "auth.signInGoogle": "Google ಮೂಲಕ ಸೈನ್ ಇನ್ ಮಾಡಿ",
    "auth.exploreGuest": "ಅತಿಥಿಯಾಗಿ ನೋಡಿ",
    "auth.guestBanner": "ಅತಿಥಿ ಮೋಡ್ — ಆಹಾರ, ಕ್ಯಾಲ್ಕುಲೇಟರ್ ಮತ್ತು ವ್ಯಾಯಾಮಗಳನ್ನು ನೋಡಿ. ಡೇಟಾ ಉಳಿಸಲು Google ಸೈನ್ ಇನ್ ಮಾಡಿ.",
    "auth.guestModalTitle": "ನಿಮ್ಮ ಡೇಟಾ ಉಳಿಸಲು Google ಸೈನ್ ಇನ್ ಮಾಡಿ",
    "auth.guestModalDesc": "ನೀವು ಅತಿಥಿಯಾಗಿ ನೋಡುತ್ತಿದ್ದೀರಿ. ಆಹಾರ, ವ್ಯಾಯಾಮ, ಯೋಜನೆ ಮತ್ತು ನೀರಿನ ಲಾಗ್ ಉಳಿಸಲು Google ಖಾತೆಯಿಂದ ಸೈನ್ ಇನ್ ಮಾಡಿ.",
    "auth.continueGuest": "ಅತಿಥಿಯಾಗಿ ಮುಂದುವರಿಸಿ",
    "auth.guestCalculator": "ಅತಿಥಿ ಕ್ಯಾಲ್ಕುಲೇಟರ್",
    "auth.backToPreview": "ಹಿಂತಿರುಗಿ",

    // Language & Common
    "common.language": "ಭಾಷೆ",
    "common.save": "ಉಳಿಸಿ",
    "common.cancel": "ರದ್ದುಮಾಡಿ",
    "common.edit": "ತಿದ್ದುಪಡಿ",
    "common.delete": "ಅಳಿಸಿ",
    "common.close": "ಮುಚ್ಚಿ",
    "common.back": "ಹಿಂದೆ",
    "common.continue": "ಮುಂದುವರಿಸಿ",
    "common.optional": "ಐಚ್ಛಿಕ",
    "common.loading": "ಲೋಡ್ ಆಗುತ್ತಿದೆ…",
    "common.minutes": "ನಿಮಿಷ",

    // Onboarding & Limited Budget
    "onboarding.stepOf": "ಹಂತ {step} / {total}",
    "onboarding.aboutYou": "ನಿಮ್ಮ ಬಗ್ಗೆ",
    "onboarding.bodyMeasures": "ದೇಹದ ಅಳತೆಗಳು",
    "onboarding.activityGoals": "ಚಟುವಟಿಕೆ ಮತ್ತು ಗುರಿಗಳು",
    "onboarding.dietSetup": "ಆಹಾರ ಮತ್ತು ವ್ಯವಸ್ಥೆ",
    "onboarding.livingNotes": "ವಾಸಸ್ಥಳ ಮತ್ತು ಟಿಪ್ಪಣಿ",
    "onboarding.reviewTargets": "ನಿಮ್ಮ ಪ್ರಾರಂಭಿಕ ಗುರಿಗಳನ್ನು ಪರಿಶೀಲಿಸಿ",
    "onboarding.limitedBudgetToggle": "ನನಗೆ ಸೀಮಿತ ಮಾಸಿಕ ಆಹಾರ ಬಜೆಟ್ ಇದೆ",
    "onboarding.limitedBudgetHint": "ನಿಮ್ಮ ಮಾಸಿಕ ಆಹಾರ ಬಜೆಟ್ ಮಿತಿಯನ್ನು ನಮೂದಿಸಲು ಬಯಸಿದರೆ ಮಾತ್ರ ಇದನ್ನು ಆಯ್ಕೆಮಾಡಿ.",
    "onboarding.monthlyBudgetLabel": "ಮಾಸಿಕ ಆಹಾರ ಬಜೆಟ್",
    "onboarding.monthlyBudgetPlaceholder": "ಉದಾ. 5000",
    "onboarding.monthlyBudgetHelp": "ಕಡಿಮೆ ವೆಚ್ಚದ ಪ್ರೋಟೀನ್ ಆಹಾರಗಳನ್ನು ಸೂಚಿಸಲು ಮಾತ್ರ ಬಳಸಲಾಗುತ್ತದೆ. ಖಾಲಿ ಬಿಡಬಹುದು.",

    // Home
    "home.greetingMorning": "ಶುಭೋದಯ",
    "home.greetingAfternoon": "ಶುಭ ಮಧ್ಯಾಹ್ನ",
    "home.greetingEvening": "ಶುಭ ಸಂಜೆ",
    "home.quickActions": "ತ್ವರಿತ ದಾಖಲೆ",
    "home.logMeal": "ಆಹಾರ ಸೇರಿಸಿ",
    "home.addWater": "ನೀರು ಸೇರಿಸಿ",
    "home.logWorkout": "ವ್ಯಾಯಾಮ ದಾಖಲಿಸಿ",
    "home.startWorkout": "ವ್ಯಾಯಾಮ ಪ್ರಾರಂಭಿಸಿ",

    // Workouts & Guided Coach
    "workouts.title": "ವ್ಯಾಯಾಮಗಳು",
    "workouts.subtitle": "ನಿಮ್ಮ ಅಗತ್ಯಕ್ಕೆ ತಕ್ಕ ದೈನಂದಿನ ಯೋಜನೆ, ಅನಿಮೇಷನ್, ಟೈಮರ್ ಮತ್ತು ಧ್ವನಿ ಮಾರ್ಗದರ್ಶನ.",
    "workouts.tabPlan": "ನನ್ನ ಯೋಜನೆ",
    "workouts.tabLibrary": "ತರಬೇತುದಾರರ ಪಟ್ಟಿ",
    "workouts.tabHistory": "ಇತಿಹಾಸ ಮತ್ತು ಪ್ರಗತಿ",
    "workouts.logManualBtn": "ಮುಗಿಸಿದ ವ್ಯಾಯಾಮ ದಾಖಲಿಸಿ",
    "workouts.startGuidedBtn": "ಮಾರ್ಗದರ್ಶಿತ ವ್ಯಾಯಾಮ ಪ್ರಾರಂಭಿಸಿ",
    "workouts.customizePlanBtn": "ಯೋಜನೆ ಬದಲಾಯಿಸಿ",
    "workouts.setupTitle": "ನಿಮ್ಮ ವೈಯಕ್ತಿಕ ವ್ಯಾಯಾಮ ಯೋಜನೆ ರಚಿಸಿ",
    "workouts.setupSubtitle": "ನೀವು ಮನೆಯಲ್ಲಿ ಅಥವಾ ಜಿಮ್‌ನಲ್ಲಿ ವ್ಯಾಯಾಮ ಮಾಡುತ್ತೀರಾ ಎಂದು ತಿಳಿಸಿ. ಅದಕ್ಕೆ ತಕ್ಕ ದೈನಂದಿನ ಯೋಜನೆ ಸಿದ್ಧವಾಗುತ್ತದೆ.",
    "workouts.qEquipment": "ನೀವು ಎಲ್ಲಿ ವ್ಯಾಯಾಮ ಮಾಡುತ್ತೀರಿ ಮತ್ತು ಯಾವ ಸಲಕರಣೆ ಇದೆ?",
    "workouts.eqHomeNone": "ಮನೆ — ಯಾವುದೇ ಸಲಕರಣೆ ಇಲ್ಲ",
    "workouts.eqHomeNoneDesc": "ಸಲಕರಣೆ ಇಲ್ಲದೆ ಎಲ್ಲಿ ಬೇಕಾದರೂ ಮಾಡಬಹುದಾದ ವ್ಯಾಯಾಮಗಳು.",
    "workouts.eqHomeDb": "ಮನೆ — ಡಂಬೆಲ್ಸ್ / ಬ್ಯಾಂಡ್ಸ್",
    "workouts.eqHomeDbDesc": "ಮನೆಯಲ್ಲಿ ಡಂಬೆಲ್ಸ್ ಅಥವಾ ರೆಸಿಸ್ಟೆನ್ಸ್ ಬ್ಯಾಂಡ್ ಬಳಸಿ ವ್ಯಾಯಾಮ.",
    "workouts.eqGym": "ಸಂಪೂರ್ಣ ಜಿಮ್ ಸೌಲಭ್ಯ",
    "workouts.eqGymDesc": "ಬಾರ್ಬೆಲ್, ಯಂತ್ರಗಳು, ಕೇಬಲ್ ಮತ್ತು ಡಂಬೆಲ್ಸ್.",
    "workouts.qGoal": "ನಿಮ್ಮ ಮುಖ್ಯ ವ್ಯಾಯಾಮ ಗುರಿ ಏನು?",
    "workouts.goalStrength": "ಶಕ್ತಿ ಮತ್ತು ಸ್ನಾಯು",
    "workouts.goalHiit": "ಕೊಬ್ಬು ಕರಗಿಸುವಿಕೆ & HIIT",
    "workouts.goalYoga": "ಯೋಗ ಮತ್ತು ನಮ್ಯತೆ",
    "workouts.goalBalanced": "ಸಮತೋಲಿತ ಫಿಟ್‌ನೆಸ್",
    "workouts.qDuration": "ಪ್ರತಿ ದಿನದ ವ್ಯಾಯಾಮದ ಅವಧಿ",
    "workouts.qDays": "ವಾರಕ್ಕೆ ಎಷ್ಟು ದಿನಗಳು",
    "workouts.qLevel": "ನಿಮ್ಮ ಪ್ರಸ್ತುತ ಮಟ್ಟ",
    "workouts.levelBeginner": "ಪ್ರಾರಂಭಿಕ",
    "workouts.levelIntermediate": "ಮಧ್ಯಮ",
    "workouts.levelAdvanced": "ಮುಂದುವರಿದ",
    "workouts.generateBtn": "ನನ್ನ ವಾರದ ಯೋಜನೆ ರಚಿಸಿ",
    "workouts.rebuildBtn": "ಸಲಕರಣೆ / ಯೋಜನೆ ಬದಲಿಸಿ",
    "workouts.timeRequired": "ಬೇಕಾಗುವ ಸಮಯ",
    "workouts.restDayTitle": "ವಿಶ್ರಾಂತಿ ದಿನ",
    "workouts.restDayDesc": "ಇಂದು ವಿಶ್ರಾಂತಿ ದಿನ — ಲಘು ನಡಿಗೆ ಅಥವಾ ಸ್ಟ್ರೆಚಿಂಗ್ ಮಾಡಬಹುದು.",
    "workouts.filterAll": "ಎಲ್ಲಾ",
    "workouts.filterStrength": "ಶಕ್ತಿ",
    "workouts.filterHiit": "HIIT",
    "workouts.filterYoga": "ಯೋಗ",
    "workouts.filterMobility": "ಚಲನಶೀಲತೆ",
    "workouts.filterDurationAny": "ಯಾವುದೇ ಅವಧಿ",
    "workouts.filterDurationShort": "≤ 15 ನಿಮಿಷ",
    "workouts.filterDurationMed": "16–30 ನಿಮಿಷ",
    "workouts.filterDurationLong": "30+ ನಿಮಿಷ",
    "workouts.filterEquipAny": "ಯಾವುದೇ ಸಲಕರಣೆ",
    "workouts.coachVoiceOn": "ಧ್ವನಿ ಮಾರ್ಗದರ್ಶನ ಆನ್",
    "workouts.coachVoiceOff": "ಧ್ವನಿ ಮ್ಯೂಟ್",
    "workouts.coachBeepsOn": "ಬೀಪ್ ಆನ್",
    "workouts.coachBeepsOff": "ಬೀಪ್ ಆಫ್",
    "workouts.benefitsTitle": "ಪ್ರಯೋಜನಗಳು",
    "workouts.rulesTitle": "ನಿಯಮಗಳು ಮತ್ತು ಸುರಕ್ಷತಾ ಸೂಚನೆಗಳು",
    "workouts.breathingTitle": "ಉಸಿರಾಟದ ಕ್ರಮ (ಒಳಗೆ / ಹೊರಗೆ)",
    "workouts.replayVoice": "ನಿಯಮ ಮತ್ತು ಪ್ರಯೋಜನ ಕೇಳಿ",
    "workouts.completeSet": "ಸೆಟ್ ಪೂರ್ಣಗೊಳಿಸಿ",
    "workouts.restTitle": "ವಿಶ್ರಾಂತಿ ತೆಗೆದುಕೊಳ್ಳಿ",
    "workouts.skipRest": "ವಿಶ್ರಾಂತಿ ಬಿಡಿ",
    "workouts.addRest15": "+15 ಸೆಕೆಂಡ್",
    "workouts.skipExercise": "ಈ ವ್ಯಾಯಾಮ ಬಿಡಿ",
    "workouts.pause": "ವಿರಾಮ",
    "workouts.resume": "ಮುಂದುವರಿಸಿ",
    "workouts.endAndSave": "ಮುಗಿಸಿ ಮತ್ತು ಉಳಿಸಿ",
    "workouts.autoLogged": "ವ್ಯಾಯಾಮ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ದಾಖಲಾಗಿದೆ!",
    "workouts.editorTitle": "ವ್ಯಾಯಾಮ ಯೋಜನೆ ತಿದ್ದುಪಡಿ",
    "workouts.addExercise": "ವ್ಯಾಯಾಮ ಸೇರಿಸಿ",
    "workouts.swapExercise": "ಬದಲಿಸಿ",
    "workouts.saveChanges": "ಬದಲಾವಣೆ ಉಳಿಸಿ",
    "workouts.saveAndStart": "ಉಳಿಸಿ ಮತ್ತು ಪ್ರಾರಂಭಿಸಿ",

    // Settings
    "settings.title": "ಸೆಟ್ಟಿಂಗ್ಸ್",
    "settings.languageDesc": "ಅಪ್ಲಿಕೇಶನ್ ಮತ್ತು ವ್ಯಾಯಾಮ ಧ್ವನಿ ಮಾರ್ಗದರ್ಶನಕ್ಕೆ ನಿಮ್ಮ ಭಾಷೆ ಆಯ್ಕೆಮಾಡಿ.",
  },
  hi: {
    // Brand & Navigation
    "brand.name": "दिनचर्या",
    "brand.tagline": "आपका शांत दैनिक आहार, व्यायाम, आदतों और स्वास्थ्य का साथी।",
    "nav.today": "आज",
    "nav.meals": "आहार",
    "nav.health": "स्वास्थ्य",
    "nav.workouts": "व्यायाम",
    "nav.insights": "विश्लेषण",
    "nav.foods": "खाद्य सूची",
    "nav.inventory": "इन्वेंटरी",
    "nav.settings": "सेटिंग्स",
    "nav.more": "अधिक",
    "nav.signOut": "साइन आउट",

    // Landing & Guest Mode
    "auth.signInGoogle": "Google से साइन इन करें",
    "auth.exploreGuest": "गेस्ट के रूप में देखें",
    "auth.guestBanner": "गेस्ट मोड — भोजन, कैलकुलेटर और गाइडेड वर्कआउट देखें। डेटा सेव करने के लिए Google साइन इन करें।",
    "auth.guestModalTitle": "अपना डेटा सेव करने के लिए Google साइन इन करें",
    "auth.guestModalDesc": "आप गेस्ट के रूप में ब्राउज़ कर रहे हैं। मील, वर्कआउट, प्लान और पानी लॉग सेव करने के लिए Google अकाउंट से साइन इन करें।",
    "auth.continueGuest": "गेस्ट के रूप में जारी रखें",
    "auth.guestCalculator": "गेस्ट कैलकुलेटर",
    "auth.backToPreview": "वापस जाएं",

    // Language & Common
    "common.language": "भाषा",
    "common.save": "सेव करें",
    "common.cancel": "रद्द करें",
    "common.edit": "संपादित करें",
    "common.delete": "हटाएं",
    "common.close": "बंद करें",
    "common.back": "पीछे",
    "common.continue": "आगे बढ़ें",
    "common.optional": "वैकल्पिक",
    "common.loading": "लोड हो रहा है…",
    "common.minutes": "मिनट",

    // Onboarding & Limited Budget
    "onboarding.stepOf": "चरण {step} / {total}",
    "onboarding.aboutYou": "आपके बारे में",
    "onboarding.bodyMeasures": "शरीर के माप",
    "onboarding.activityGoals": "गतिविधि और लक्ष्य",
    "onboarding.dietSetup": "आहार और व्यवस्था",
    "onboarding.livingNotes": "रहने की व्यवस्था और नोट्स",
    "onboarding.reviewTargets": "अपने शुरुआती लक्ष्यों की समीक्षा करें",
    "onboarding.limitedBudgetToggle": "मेरा मासिक भोजन बजट सीमित है",
    "onboarding.limitedBudgetHint": "केवल तभी चुनें जब आप अपना मासिक भोजन बजट दर्ज करना चाहते हैं।",
    "onboarding.monthlyBudgetLabel": "मासिक भोजन बजट",
    "onboarding.monthlyBudgetPlaceholder": "उदा. 5000",
    "onboarding.monthlyBudgetHelp": "केवल किफायती प्रोटीन विकल्प दिखाने के लिए। आप इसे खाली छोड़ सकते हैं।",

    // Home
    "home.greetingMorning": "सुप्रभात",
    "home.greetingAfternoon": "नमस्ते",
    "home.greetingEvening": "शुभ संध्या",
    "home.quickActions": "त्वरित लॉग",
    "home.logMeal": "भोजन लॉग करें",
    "home.addWater": "पानी जोड़ें",
    "home.logWorkout": "वर्कआउट लॉग करें",
    "home.startWorkout": "गाइडेड वर्कआउट शुरू करें",

    // Workouts & Guided Coach
    "workouts.title": "व्यायाम (Workouts)",
    "workouts.subtitle": "व्यक्तिगत साप्ताहिक प्लान, एनिमेशन, टाइमर और लाइव ऑडियो कोचिंग के साथ ट्रेनिंग।",
    "workouts.tabPlan": "मेरा प्लान",
    "workouts.tabLibrary": "ट्रेनर लाइब्रेरी",
    "workouts.tabHistory": "इतिहास और प्रगति",
    "workouts.logManualBtn": "पूरा किया वर्कआउट लॉग करें",
    "workouts.startGuidedBtn": "गाइडेड वर्कआउट शुरू करें",
    "workouts.customizePlanBtn": "प्लान बदलें",
    "workouts.setupTitle": "अपना व्यक्तिगत वर्कआउट प्लान बनाएं",
    "workouts.setupSubtitle": "बताएं कि आप घर पर या जिम में व्यायाम करते हैं — हम एनिमेशन, टाइमर और ऑडियो गाइड के साथ प्लान तैयार करेंगे।",
    "workouts.qEquipment": "आप कहाँ व्यायाम करते हैं और आपके पास क्या उपकरण हैं?",
    "workouts.eqHomeNone": "घर — बिना उपकरण के",
    "workouts.eqHomeNoneDesc": "केवल बॉडीवेट रूटीन जो कहीं भी कर सकते हैं।",
    "workouts.eqHomeDb": "घर — डंबल / रेजिस्टेंस बैंड",
    "workouts.eqHomeDbDesc": "घर पर डंबल या बैंड के साथ स्ट्रेंथ ट्रेनिंग।",
    "workouts.eqGym": "पूरा जिम एक्सेस",
    "workouts.eqGymDesc": "बारबेल, मशीन, केबल, बेंच और डंबल।",
    "workouts.qGoal": "आपका मुख्य ट्रेनिंग लक्ष्य क्या है?",
    "workouts.goalStrength": "स्ट्रेंथ और मसल",
    "workouts.goalHiit": "फैट लॉस और HIIT",
    "workouts.goalYoga": "योग और मोबिलिटी",
    "workouts.goalBalanced": "संतुलित फिटनेस",
    "workouts.qDuration": "प्रतिदिन व्यायाम का समय",
    "workouts.qDays": "सप्ताह में कितने दिन",
    "workouts.qLevel": "आपका वर्तमान स्तर",
    "workouts.levelBeginner": "शुरुआती",
    "workouts.levelIntermediate": "मध्यम",
    "workouts.levelAdvanced": "उन्नत",
    "workouts.generateBtn": "मेरा साप्ताहिक प्लान बनाएं",
    "workouts.rebuildBtn": "उपकरण / प्लान बदलें",
    "workouts.timeRequired": "अनुमानित समय",
    "workouts.restDayTitle": "विश्राम और रिकवरी दिन",
    "workouts.restDayDesc": "आज आराम का दिन है — हल्की सैर या स्ट्रेचिंग करें, या लाइब्रेरी से कोई योगा चुनें।",
    "workouts.filterAll": "सभी",
    "workouts.filterStrength": "स्ट्रेंथ",
    "workouts.filterHiit": "HIIT",
    "workouts.filterYoga": "योग",
    "workouts.filterMobility": "मोबिलिटी",
    "workouts.filterDurationAny": "कोई भी समय",
    "workouts.filterDurationShort": "≤ 15 मिनट",
    "workouts.filterDurationMed": "16–30 मिनट",
    "workouts.filterDurationLong": "30+ मिनट",
    "workouts.filterEquipAny": "कोई भी उपकरण",
    "workouts.coachVoiceOn": "ऑडियो कोच ऑन",
    "workouts.coachVoiceOff": "ऑडियो म्यूट",
    "workouts.coachBeepsOn": "बीप ऑन",
    "workouts.coachBeepsOff": "बीप ऑफ",
    "workouts.benefitsTitle": "इसके लाभ (Benefits)",
    "workouts.rulesTitle": "सही तरीका और सुरक्षा नियम",
    "workouts.breathingTitle": "श्वास लेने का तरीका (सांस लें / छोड़ें)",
    "workouts.replayVoice": "नियम और लाभ फिर से सुनें",
    "workouts.completeSet": "सेट पूरा करें",
    "workouts.restTitle": "आराम करें",
    "workouts.skipRest": "आराम छोड़ें",
    "workouts.addRest15": "+15 सेकंड",
    "workouts.skipExercise": "व्यायाम छोड़ें",
    "workouts.pause": "रोकें",
    "workouts.resume": "जारी रखें",
    "workouts.endAndSave": "समाप्त और ऑटो-लॉग",
    "workouts.autoLogged": "आपका वर्कआउट अपने आप सेव हो गया है!",
    "workouts.editorTitle": "वर्कआउट प्लान संपादित करें",
    "workouts.addExercise": "व्यायाम जोड़ें",
    "workouts.swapExercise": "बदलें",
    "workouts.saveChanges": "बदलाव सेव करें",
    "workouts.saveAndStart": "सेव करें और शुरू करें",

    // Settings
    "settings.title": "सेटिंग्स",
    "settings.languageDesc": "ऐप और वर्कआउट ऑडियो कोच के लिए अपनी पसंदीदा भाषा चुनें।",
  },
} as const;

export type TranslationKey = keyof typeof TRANSLATIONS.en;

interface I18nContextValue {
  lang: AppLanguage;
  setLang: (lang: AppLanguage) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  speechLocale: string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function readInitialLanguage(): AppLanguage {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "en" || saved === "kn" || saved === "hi") {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return "en";
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<AppLanguage>(readInitialLanguage);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // ignore storage errors
    }
  }, [lang]);

  function setLang(next: AppLanguage) {
    setLangState(next);
  }

  function t(key: TranslationKey, vars?: Record<string, string | number>): string {
    const table = TRANSLATIONS[lang] ?? TRANSLATIONS.en;
    let text: string = table[key] ?? TRANSLATIONS.en[key] ?? key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        text = text.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
      }
    }
    return text;
  }

  const speechLocale =
    LANGUAGE_OPTIONS.find((o) => o.code === lang)?.speechLocale ?? "en-IN";

  return (
    <I18nContext.Provider value={{ lang, setLang, t, speechLocale }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    return {
      lang: "en",
      setLang: () => {},
      t: (key, vars) => {
        let text: string = TRANSLATIONS.en[key] ?? key;
        if (vars) {
          for (const [k, v] of Object.entries(vars)) {
            text = text.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
          }
        }
        return text;
      },
      speechLocale: "en-IN",
    };
  }
  return ctx;
}

export function LanguageSwitcher({
  compact = false,
  className = "",
}: {
  compact?: boolean;
  className?: string;
}) {
  const { lang, setLang } = useI18n();
  return (
    <div
      role="group"
      aria-label="Language selector"
      className={`inline-flex items-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-0.5 ${className}`}
    >
      {LANGUAGE_OPTIONS.map((opt) => {
        const active = lang === opt.code;
        return (
          <button
            key={opt.code}
            type="button"
            onClick={() => setLang(opt.code)}
            aria-pressed={active}
            title={opt.englishName}
            className={`min-h-[32px] rounded-full px-2.5 text-xs font-medium transition-colors ${
              active
                ? "bg-[var(--bg-surface)] text-[var(--accent-ink)] shadow-xs"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            {compact ? opt.shortLabel : opt.nativeLabel}
          </button>
        );
      })}
    </div>
  );
}
