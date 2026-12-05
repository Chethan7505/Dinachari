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
    "nav.supplements": "Supplements",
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
    "common.saving": "Saving…",
    "common.cancel": "Cancel",
    "common.edit": "Edit",
    "common.delete": "Delete",
    "common.close": "Close",
    "common.back": "Back",
    "common.continue": "Continue",
    "common.optional": "optional",
    "common.loading": "Loading…",
    "common.minutes": "min",
    "common.today": "Today",
    "common.retry": "Retry",
    "common.add": "Add",
    "common.done": "Done",
    "common.search": "Search",
    "common.refresh": "Refresh",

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
    "home.dailyRhythm": "Daily rhythm",
    "home.dailyHabits": "Daily habits",
    "home.weeklyHabits": "Weekly habits",
    "home.manageHabits": "Manage habits",
    "home.hydration": "Hydration",
    "home.mealsToday": "Meals today",
    "home.supplementsDue": "Supplements",
    "home.pantryAlerts": "Pantry alerts",
    "home.weeklyGrid": "This week at a glance",

    // Meals
    "meals.title": "Meals",
    "meals.subtitle": "Log daily meals, track approximate protein & calories, and use your PG mess menu.",
    "meals.logMealBtn": "Log meal",
    "meals.aiEstimateBtn": "AI estimate",
    "meals.templatesBtn": "Templates",
    "meals.noMealsTitle": "No meals logged for this day yet",
    "meals.noMealsDesc": "Tap Log meal, pick from your PG mess menu, or copy a recent meal in one tap.",

    // Health
    "health.title": "Health",
    "health.subtitle": "Track weight trends, body measurements, sleep, sunlight, daily check-ins, and watch activity.",
    "health.tabBody": "Body",
    "health.tabSleep": "Sleep",
    "health.tabOutdoor": "Outdoor",
    "health.tabCheckin": "Check-in",
    "health.tabActivity": "Activity & Watch",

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

    // Insights
    "insights.title": "Insights",
    "insights.subtitle": "Weekly & monthly summaries, descriptive personal patterns, and printable reports.",
    "insights.weekly": "Weekly",
    "insights.monthly": "Monthly",
    "insights.printPdf": "Print / Save PDF",
    "insights.exportCsv": "CSV",
    "insights.exportJson": "JSON",
    "insights.patternsTitle": "Routine pattern explorer",
    "insights.patternsDisclaimer": "Personal patterns from your logs — descriptive observations only, not causes or medical advice.",

    // Foods & Recipes
    "foods.title": "Foods & Recipes",
    "foods.subtitle": "Browse Indian & PG staples, scan packaged barcodes, or build custom kettle recipes.",
    "foods.tabFoods": "Food library",
    "foods.tabRecipes": "My recipes",
    "foods.scanBarcode": "Scan barcode",
    "foods.addCustom": "Add custom food",
    "foods.searchPlaceholder": "Search in English, ಕನ್ನಡ, or हिन्दी…",
    "foods.voiceSearch": "Voice search",
    "foods.voiceListening": "Listening…",

    // Pantry & Budget
    "pantry.title": "Pantry & Budget",
    "pantry.subtitle": "Track room stock with expiry alerts, auto-fill groceries, and monitor food spend.",
    "pantry.tabStock": "Stock",
    "pantry.tabGrocery": "Grocery",
    "pantry.tabExpenses": "Expenses",
    "pantry.tabValue": "Value",

    // Supplements
    "supplements.title": "Supplements",
    "supplements.subtitle": "Track your custom supplement schedules, daily intakes, and bottle refill counts.",
    "supplements.addBtn": "Add supplement",

    // Settings
    "settings.title": "Settings",
    "settings.subtitle": "Manage your language, profile, nutrition targets, reminders, and data portability.",
    "settings.languageDesc": "Choose your preferred display and audio coach language across Dinachari.",
    "settings.backupRestoreTitle": "Restore from JSON backup",
    "settings.backupRestoreDesc": "Upload a previously exported Dinachari JSON file to preview and safely merge missing records.",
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
    "nav.supplements": "ಪೂರಕಗಳು",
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
    "common.saving": "ಉಳಿಸಲಾಗುತ್ತಿದೆ…",
    "common.cancel": "ರದ್ದುಮಾಡಿ",
    "common.edit": "ತಿದ್ದುಪಡಿ",
    "common.delete": "ಅಳಿಸಿ",
    "common.close": "ಮುಚ್ಚಿ",
    "common.back": "ಹಿಂದೆ",
    "common.continue": "ಮುಂದುವರಿಸಿ",
    "common.optional": "ಐಚ್ಛಿಕ",
    "common.loading": "ಲೋಡ್ ಆಗುತ್ತಿದೆ…",
    "common.minutes": "ನಿಮಿಷ",
    "common.today": "ಇಂದು",
    "common.retry": "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ",
    "common.add": "ಸೇರಿಸಿ",
    "common.done": "ಮುಗಿಯಿತು",
    "common.search": "ಹುಡುಕಿ",
    "common.refresh": "ರಿಫ್ರೆಶ್",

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
    "home.dailyRhythm": "ದೈನಂದಿನ ಲಯ",
    "home.dailyHabits": "ದೈನಂದಿನ ಅಭ್ಯಾಸಗಳು",
    "home.weeklyHabits": "ವಾರದ ಅಭ್ಯಾಸಗಳು",
    "home.manageHabits": "ಅಭ್ಯಾಸ ನಿರ್ವಹಿಸಿ",
    "home.hydration": "ನೀರಿನ ಪ್ರಮಾಣ",
    "home.mealsToday": "ಇಂದಿನ ಆಹಾರ",
    "home.supplementsDue": "ಪೂರಕಗಳು",
    "home.pantryAlerts": "ದಾಸ್ತಾನು ಎಚ್ಚರಿಕೆಗಳು",
    "home.weeklyGrid": "ಈ ವಾರದ ನೋಟ",

    // Meals
    "meals.title": "ಆಹಾರ",
    "meals.subtitle": "ದೈನಂದಿನ ಊಟ, ಅಂದಾಜು ಪ್ರೋಟೀನ್ ಮತ್ತು ಕ್ಯಾಲೋರಿ ದಾಖಲಿಸಿ ಹಾಗೂ PG ಮೆಸ್ ಮೆನು ಬಳಸಿ.",
    "meals.logMealBtn": "ಆಹಾರ ಸೇರಿಸಿ",
    "meals.aiEstimateBtn": "AI ಅಂದಾಜು",
    "meals.templatesBtn": "ಟೆಂಪ್ಲೇಟ್‌ಗಳು",
    "meals.noMealsTitle": "ಈ ದಿನಕ್ಕೆ ಇನ್ನೂ ಯಾವುದೇ ಆಹಾರ ದಾಖಲಾಗಿಲ್ಲ",
    "meals.noMealsDesc": "ಆಹಾರ ಸೇರಿಸಿ ಒತ್ತಿ, PG ಮೆಸ್ ಮೆನುವಿನಿಂದ ಆಯ್ಕೆಮಾಡಿ ಅಥವಾ ಇತ್ತೀಚಿನ ಊಟವನ್ನು ನಕಲಿಸಿ.",

    // Health
    "health.title": "ಆರೋಗ್ಯ",
    "health.subtitle": "ತೂಕದ ಪ್ರವೃತ್ತಿ, ದೇಹದ ಅಳತೆಗಳು, ನಿದ್ರೆ, ಬಿಸಿಲು, ದೈನಂದಿನ ಚೆಕ್-ಇನ್ ಮತ್ತು ವಾಚ್ ಚಟುವಟಿಕೆ ದಾಖಲಿಸಿ.",
    "health.tabBody": "ದೇಹ",
    "health.tabSleep": "ನಿದ್ರೆ",
    "health.tabOutdoor": "ಹೊರಾಂಗಣ",
    "health.tabCheckin": "ಚೆಕ್-ಇನ್",
    "health.tabActivity": "ಚಟುವಟಿಕೆ & ವಾಚ್",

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

    // Insights
    "insights.title": "ವಿಶ್ಲೇಷಣೆ",
    "insights.subtitle": "ವಾರದ ಮತ್ತು ಮಾಸಿಕ ಸಾರಾಂಶ, ವೈಯಕ್ತಿಕ ದಿನಚರಿ ಮಾದರಿಗಳು ಹಾಗೂ ಮುದ್ರಿಸಬಹುದಾದ PDF ವರದಿಗಳು.",
    "insights.weekly": "ವಾರದ",
    "insights.monthly": "ಮಾಸಿಕ",
    "insights.printPdf": "ಪ್ರಿಂಟ್ / PDF ಉಳಿಸಿ",
    "insights.exportCsv": "CSV",
    "insights.exportJson": "JSON",
    "insights.patternsTitle": "ದಿನಚರಿ ಮಾದರಿ ಅನ್ವೇಷಕ",
    "insights.patternsDisclaimer": "ನಿಮ್ಮ ದಾಖಲೆಗಳಿಂದ ಕಂಡುಬಂದ ವೈಯಕ್ತಿಕ ಮಾದರಿಗಳು — ಇವು ಕೇವಲ ವಿವರಣೆ ಮಾತ್ರ, ವೈದ್ಯಕೀಯ ಸಲಹೆ ಅಲ್ಲ.",

    // Foods & Recipes
    "foods.title": "ಆಹಾರ ಪಟ್ಟಿ ಮತ್ತು ಪಾಕವಿಧಾನಗಳು",
    "foods.subtitle": "ಭಾರತೀಯ ಮತ್ತು PG ಆಹಾರಗಳನ್ನು ಹುಡುಕಿ, ಬಾರ್‌ಕೋಡ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ ಅಥವಾ ಸ್ವಂತ ರೆಸಿಪಿ ರಚಿಸಿ.",
    "foods.tabFoods": "ಆಹಾರ ಪಟ್ಟಿ",
    "foods.tabRecipes": "ನನ್ನ ರೆಸಿಪಿಗಳು",
    "foods.scanBarcode": "ಬಾರ್‌ಕೋಡ್ ಸ್ಕ್ಯಾನ್",
    "foods.addCustom": "ಹೊಸ ಆಹಾರ ಸೇರಿಸಿ",
    "foods.searchPlaceholder": "ಕನ್ನಡ, English ಅಥವಾ हिन्दी ಯಲ್ಲಿ ಹುಡುಕಿ…",
    "foods.voiceSearch": "ಧ್ವನಿ ಹುಡುಕಾಟ",
    "foods.voiceListening": "ಕೇಳಿಸಿಕೊಳ್ಳುತ್ತಿದೆ…",

    // Pantry & Budget
    "pantry.title": "ದಾಸ್ತಾನು ಮತ್ತು ಬಜೆಟ್",
    "pantry.subtitle": "ಕೊಠಡಿಯ ದಾಸ್ತಾನು, ಅವಧಿ ಎಚ್ಚರಿಕೆಗಳು, ಕಿರಾಣಿ ಪಟ್ಟಿ ಮತ್ತು ಆಹಾರ ವೆಚ್ಚವನ್ನು ನಿರ್ವಹಿಸಿ.",
    "pantry.tabStock": "ದಾಸ್ತಾನು",
    "pantry.tabGrocery": "ಕಿರಾಣಿ ಪಟ್ಟಿ",
    "pantry.tabExpenses": "ವೆಚ್ಚಗಳು",
    "pantry.tabValue": "ಮೌಲ್ಯ",

    // Supplements
    "supplements.title": "ಪೂರಕಗಳು (Supplements)",
    "supplements.subtitle": "ನಿಮ್ಮ ವೈಯಕ್ತಿಕ ಪೂರಕಗಳ ವೇಳಾಪಟ್ಟಿ, ದೈನಂದಿನ ಸೇವನೆ ಮತ್ತು ಬಾಟಲಿ ದಾಸ್ತಾನು ದಾಖಲಿಸಿ.",
    "supplements.addBtn": "ಪೂರಕ ಸೇರಿಸಿ",

    // Settings
    "settings.title": "ಸೆಟ್ಟಿಂಗ್ಸ್",
    "settings.subtitle": "ನಿಮ್ಮ ಭಾಷೆ, ಪ್ರೊಫೈಲ್, ಪೋಷಕಾಂಶ ಗುರಿಗಳು, ಜ್ಞಾಪನೆಗಳು ಮತ್ತು ಡೇಟಾ ಬ್ಯಾಕಪ್ ನಿರ್ವಹಿಸಿ.",
    "settings.languageDesc": "ಅಪ್ಲಿಕೇಶನ್ ಮತ್ತು ವ್ಯಾಯಾಮ ಧ್ವನಿ ಮಾರ್ಗದರ್ಶನಕ್ಕೆ ನಿಮ್ಮ ಭಾಷೆ ಆಯ್ಕೆಮಾಡಿ.",
    "settings.backupRestoreTitle": "JSON ಬ್ಯಾಕಪ್ ಮರುಸ್ಥಾಪಿಸಿ",
    "settings.backupRestoreDesc": "ಹಿಂದೆ ರಫ್ತು ಮಾಡಿದ ದಿನಚರಿ JSON ಫೈಲ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಮತ್ತು ಕಾಣೆಯಾದ ದಾಖಲೆಗಳನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ಸೇರಿಸಿ.",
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
    "nav.supplements": "सप्लीमेंट्स",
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
    "common.saving": "सेव हो रहा है…",
    "common.cancel": "रद्द करें",
    "common.edit": "संपादित करें",
    "common.delete": "हटाएं",
    "common.close": "बंद करें",
    "common.back": "पीछे",
    "common.continue": "आगे बढ़ें",
    "common.optional": "वैकल्पिक",
    "common.loading": "लोड हो रहा है…",
    "common.minutes": "मिनट",
    "common.today": "आज",
    "common.retry": "पुनः प्रयास करें",
    "common.add": "जोड़ें",
    "common.done": "पूर्ण",
    "common.search": "खोजें",
    "common.refresh": "रिफ्रेश",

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
    "home.dailyRhythm": "दैनिक लय",
    "home.dailyHabits": "दैनिक आदतें",
    "home.weeklyHabits": "साप्ताहिक आदतें",
    "home.manageHabits": "आदतें संभालें",
    "home.hydration": "पानी / हाइड्रेशन",
    "home.mealsToday": "आज का भोजन",
    "home.supplementsDue": "सप्लीमेंट्स",
    "home.pantryAlerts": "पैंट्री अलर्ट",
    "home.weeklyGrid": "इस सप्ताह का सारांश",

    // Meals
    "meals.title": "आहार (Meals)",
    "meals.subtitle": "दैनिक भोजन, अनुमानित प्रोटीन व कैलोरी लॉग करें और अपने PG मेस मेन्यू का उपयोग करें।",
    "meals.logMealBtn": "भोजन लॉग करें",
    "meals.aiEstimateBtn": "AI अनुमान",
    "meals.templatesBtn": "टेम्पलेट्स",
    "meals.noMealsTitle": "इस दिन के लिए अभी कोई भोजन लॉग नहीं है",
    "meals.noMealsDesc": "भोजन लॉग करें पर टैप करें, अपने PG मेस मेन्यू से चुनें या हाल के भोजन को कॉपी करें।",

    // Health
    "health.title": "स्वास्थ्य (Health)",
    "health.subtitle": "वजन, शरीर के माप, नींद, धूप, दैनिक चेक-इन और स्मार्टवॉच गतिविधि ट्रैक करें।",
    "health.tabBody": "शरीर",
    "health.tabSleep": "नींद",
    "health.tabOutdoor": "बाहरी समय",
    "health.tabCheckin": "चेक-इन",
    "health.tabActivity": "गतिविधि और वॉच",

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

    // Insights
    "insights.title": "विश्लेषण (Insights)",
    "insights.subtitle": "साप्ताहिक और मासिक सारांश, व्यक्तिगत पैटर्न और प्रिंट करने योग्य PDF रिपोर्ट।",
    "insights.weekly": "साप्ताहिक",
    "insights.monthly": "मासिक",
    "insights.printPdf": "प्रिंट / PDF सेव करें",
    "insights.exportCsv": "CSV",
    "insights.exportJson": "JSON",
    "insights.patternsTitle": "दिनचर्या पैटर्न एक्सप्लोरर",
    "insights.patternsDisclaimer": "आपके लॉग से व्यक्तिगत पैटर्न — केवल वर्णनात्मक अवलोकन, चिकित्सा सलाह नहीं।",

    // Foods & Recipes
    "foods.title": "खाद्य सूची और रेसिपी",
    "foods.subtitle": "भारतीय व PG खाद्य पदार्थ खोजें, बारकोड स्कैन करें या अपनी केटल रेसिपी बनाएं।",
    "foods.tabFoods": "खाद्य सूची",
    "foods.tabRecipes": "मेरी रेसिपी",
    "foods.scanBarcode": "बारकोड स्कैन",
    "foods.addCustom": "नया भोजन जोड़ें",
    "foods.searchPlaceholder": "हिन्दी, English या ಕನ್ನಡ में खोजें…",
    "foods.voiceSearch": "वॉइस सर्च",
    "foods.voiceListening": "सुन रहा है…",

    // Pantry & Budget
    "pantry.title": "पैंट्री और बजट",
    "pantry.subtitle": "रूम स्टॉक, एक्सपायरी अलर्ट, ऑटो-ग्रोसरी लिस्ट और भोजन खर्च ट्रैक करें।",
    "pantry.tabStock": "स्टॉक",
    "pantry.tabGrocery": "ग्रोसरी",
    "pantry.tabExpenses": "खर्च",
    "pantry.tabValue": "मूल्य",

    // Supplements
    "supplements.title": "सप्लीमेंट्स",
    "supplements.subtitle": "अपने सप्लीमेंट शेड्यूल, दैनिक खुराक और बोतल रिफिल काउंटडाउन ट्रैक करें।",
    "supplements.addBtn": "सप्लीमेंट जोड़ें",

    // Settings
    "settings.title": "सेटिंग्स",
    "settings.subtitle": "अपनी भाषा, प्रोफ़ाइल, पोषण लक्ष्य, रिमाइंडर और डेटा बैकअप प्रबंधित करें।",
    "settings.languageDesc": "ऐप और वर्कआउट ऑडियो कोच के लिए अपनी पसंदीदा भाषा चुनें।",
    "settings.backupRestoreTitle": "JSON बैकअप से पुनर्स्थापित करें",
    "settings.backupRestoreDesc": "पहले एक्सपोर्ट की गई दिनचर्या JSON फ़ाइल अपलोड करें और रिकॉर्ड सुरक्षित रूप से मर्ज करें।",
  },
} as const;

export type TranslationKey = keyof typeof TRANSLATIONS.en;

const HABIT_LABELS: Record<string, { kn: string; hi: string }> = {
  protein_source: { kn: "ಪ್ರೋಟೀನ್ ಆಹಾರ", hi: "प्रोटीन स्रोत" },
  fruits: { kn: "ಹಣ್ಣುಗಳು", hi: "फल" },
  vegetables: { kn: "ತರಕಾರಿಗಳು", hi: "सब्ज़ियाँ" },
  dairy: { kn: "ಹಾಲು / ಮೊಸರು", hi: "डेयरी (दूध / दही)" },
  nuts_seeds: { kn: "ಬೀಜಗಳು ಮತ್ತು ಒಣಹಣ್ಣು", hi: "मेवे और बीज" },
  pulses_dal: { kn: "ಬೇಳೆಕಾಳುಗಳು", hi: "दाल / फलियाँ" },
  leafy_greens: { kn: "ಸೊಪ್ಪುಗಳು", hi: "हरी पत्तेदार सब्ज़ियाँ" },
  soya_chunks: { kn: "ಸೋಯಾ ಚಂಕ್ಸ್", hi: "सोया चंक्स" },
  chicken_or_fish: { kn: "ಚಿಕನ್ ಅಥವಾ ಮೀನು", hi: "चिकन या मछली" },
  strength_training: { kn: "ಶಕ್ತಿ ವ್ಯಾಯಾಮ", hi: "स्ट्रेंथ ट्रेनिंग" },
  weight_recordings: { kn: "ತೂಕ ದಾಖಲೆ", hi: "वजन रिकॉर्ड" },
  outdoor_sunlight: { kn: "ಹೊರಾಂಗಣ ಬಿಸಿಲು", hi: "बाहरी धूप" },
};

const MEAL_TYPE_LABELS: Record<string, { en: string; kn: string; hi: string }> = {
  BREAKFAST: { en: "Breakfast", kn: "ತಿಂಡಿ (Breakfast)", hi: "नाश्ता" },
  MORNING_SNACK: { en: "Morning Snack", kn: "ಬೆಳಗಿನ ತಿಂಡಿ", hi: "सुबह का स्नैक" },
  LUNCH: { en: "Lunch", kn: "ಮಧ್ಯಾಹ್ನದ ಊಟ", hi: "दोपहर का भोजन" },
  EVENING_SNACK: { en: "Evening Snack", kn: "ಸಂಜೆಯ ತಿಂಡಿ", hi: "शाम का स्नैक" },
  DINNER: { en: "Dinner", kn: "ರಾತ್ರಿಯ ಊಟ", hi: "रात का भोजन" },
  OTHER: { en: "Other", kn: "ಇತರೆ", hi: "अन्य" },
};

const DAY_LABELS: Record<string, { kn: string; hi: string }> = {
  Mon: { kn: "ಸೋಮ", hi: "सोम" },
  Tue: { kn: "ಮಂಗಳ", hi: "मंगल" },
  Wed: { kn: "ಬುಧ", hi: "बुध" },
  Thu: { kn: "ಗುರು", hi: "गुरु" },
  Fri: { kn: "ಶುಕ್ರ", hi: "शुक्र" },
  Sat: { kn: "ಶನಿ", hi: "शनि" },
  Sun: { kn: "ಭಾನು", hi: "रवि" },
  Monday: { kn: "ಸೋಮವಾರ", hi: "सोमवार" },
  Tuesday: { kn: "ಮಂಗಳವಾರ", hi: "मंगलवार" },
  Wednesday: { kn: "ಬುಧವಾರ", hi: "बुधवार" },
  Thursday: { kn: "ಗುರುವಾರ", hi: "गुरुवार" },
  Friday: { kn: "ಶುಕ್ರವಾರ", hi: "शुक्रवार" },
  Saturday: { kn: "ಶನಿವಾರ", hi: "शनिवार" },
  Sunday: { kn: "ಭಾನುವಾರ", hi: "रविवार" },
};

interface I18nContextValue {
  lang: AppLanguage;
  setLang: (lang: AppLanguage) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  tr: (en: string, kn: string, hi: string) => string;
  localizeHabit: (key: string, fallbackLabel: string) => string;
  localizeMealType: (mealType: string) => string;
  localizeDay: (dayLabel: string) => string;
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

  function tr(en: string, kn: string, hi: string): string {
    if (lang === "kn") return kn;
    if (lang === "hi") return hi;
    return en;
  }

  function localizeHabit(key: string, fallbackLabel: string): string {
    if (lang === "en") return fallbackLabel;
    const hit = HABIT_LABELS[key];
    return hit ? hit[lang] : fallbackLabel;
  }

  function localizeMealType(mealType: string): string {
    const hit = MEAL_TYPE_LABELS[mealType];
    if (!hit) return mealType;
    return hit[lang] ?? hit.en;
  }

  function localizeDay(dayLabel: string): string {
    if (lang === "en") return dayLabel;
    const hit = DAY_LABELS[dayLabel];
    return hit ? hit[lang] : dayLabel;
  }

  const speechLocale =
    LANGUAGE_OPTIONS.find((o) => o.code === lang)?.speechLocale ?? "en-IN";

  return (
    <I18nContext.Provider
      value={{
        lang,
        setLang,
        t,
        tr,
        localizeHabit,
        localizeMealType,
        localizeDay,
        speechLocale,
      }}
    >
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
      tr: (en) => en,
      localizeHabit: (_key, fallback) => fallback,
      localizeMealType: (mealType) => MEAL_TYPE_LABELS[mealType]?.en ?? mealType,
      localizeDay: (dayLabel) => dayLabel,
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
            className={`min-h-[32px] whitespace-nowrap rounded-full px-2.5 text-xs font-medium transition-colors ${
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
