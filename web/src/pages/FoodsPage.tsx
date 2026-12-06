import { Mic, MicOff, Plus, ScanBarcode, Search, Star, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { BarcodeScanSheet } from "../components/BarcodeScanSheet";
import { RecipesSection } from "../components/RecipesSection";
import { GuestSignInSheet } from "../components/GuestModeComponents";
import {
  Button,
  Card,
  Chip,
  ConfirmSheet,
  EmptyState,
  HelpGuideButton,
  NumberField,
  SelectField,
  Sheet,
  Skeleton,
  TextField,
} from "../components/ui";
import {
  createCustomFood,
  deleteCustomFood,
  fetchFoodDetail,
  fetchFoods,
  fetchPublicFoods,
  FOOD_PREP_LABELS,
  toggleFoodFavorite,
  updateCustomFood,
  type CustomFoodPayload,
  type FoodBasis,
  type FoodCategory,
  type FoodDetail,
  type FoodDietType,
  type FoodListItem,
  type FoodPrepType,
} from "../lib/api";
import { parseDecimalInput } from "../lib/format";
import { filterGuestFallbackFoods } from "../lib/guestFoodsFallback";
import { useI18n } from "../lib/i18n";

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => BrowserSpeechRecognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const CATEGORY_OPTIONS: Array<{ value: FoodCategory | "ALL"; label: string }> = [
  { value: "ALL", label: "All" },
  { value: "PREPARED_DISH", label: "Dishes" },
  { value: "PROTEIN", label: "Protein" },
  { value: "PULSE", label: "Pulses" },
  { value: "DAIRY", label: "Dairy" },
  { value: "GRAIN", label: "Grains" },
  { value: "FRUIT", label: "Fruits" },
  { value: "VEGETABLE", label: "Vegetables" },
  { value: "NUTS_SEEDS", label: "Nuts & seeds" },
  { value: "OTHER", label: "Other" },
];

const PREP_OPTIONS: Array<{ value: FoodPrepType | "ALL"; label: string }> = [
  { value: "ALL", label: "Any prep" },
  { value: "NO_COOK", label: "No-cook" },
  { value: "KETTLE", label: "Kettle" },
  { value: "READY_TO_EAT", label: "Ready to eat" },
  { value: "STOVE", label: "Stove" },
];

function dietLabel(diet: FoodDietType): string {
  if (diet === "VEG") return "Veg";
  if (diet === "EGG") return "Egg";
  return "Non-veg";
}

export function FoodsPage({ guestMode = false }: { guestMode?: boolean }) {
  const { tr, speechLocale } = useI18n();
  const [activeTab, setActiveTab] = useState<"library" | "recipes">("library");
  const [barcodeOpen, setBarcodeOpen] = useState(false);
  const [guestGateAction, setGuestGateAction] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const voiceSupported = Boolean(getSpeechRecognitionCtor());
  const [category, setCategory] = useState<FoodCategory | "ALL">("ALL");
  const [prepFilter, setPrepFilter] = useState<FoodPrepType | "ALL">("ALL");
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  const toggleVoiceSearch = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const rec = new Ctor();
    rec.lang = speechLocale;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setQuery(transcript);
      }
      setListening(false);
    };
    rec.onerror = () => {
      setListening(false);
      setVoiceNote(
        tr(
          "Could not capture voice — check microphone permission or type instead.",
          "ಧ್ವನಿ ಗುರುತಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ — ಮೈಕ್ರೋಫೋನ್ ಅನುಮತಿ ಪರಿಶೀಲಿಸಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ.",
          "आवाज़ नहीं सुनी जा सकी — माइक्रोफ़ोन अनुमति जांचें या टाइप करें।"
        )
      );
    };
    rec.onend = () => {
      setListening(false);
    };
    recognitionRef.current = rec;
    setVoiceNote(
      tr(
        "Voice search uses your browser's speech recognition.",
        "ಧ್ವನಿ ಹುಡುಕಾಟವು ನಿಮ್ಮ ಬ್ರೌಸರ್‌ನ ಸ್ಪೀಚ್ ರೆಕಗ್ನಿಷನ್ ಬಳಸುತ್ತದೆ.",
        "वॉइस सर्च आपके ब्राउज़र की स्पीच रिकग्निशन का उपयोग करता है।"
      )
    );
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
    }
  }, [listening, speechLocale, tr]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const [foods, setFoods] = useState<FoodListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedFood, setSelectedFood] = useState<FoodDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingFoodId, setEditingFoodId] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState("");
  const [categoryInput, setCategoryInput] = useState<FoodCategory>("OTHER");
  const [dietInput, setDietInput] = useState<FoodDietType>("VEG");
  const [prepInput, setPrepInput] = useState<FoodPrepType>("NO_COOK");
  const [basisInput, setBasisInput] = useState<FoodBasis>("G");
  const [kcalInput, setKcalInput] = useState("");
  const [proteinInput, setProteinInput] = useState("");
  const [carbsInput, setCarbsInput] = useState("");
  const [fatInput, setFatInput] = useState("");
  const [fibreInput, setFibreInput] = useState("");
  const [servingLabelInput, setServingLabelInput] = useState("1 serving");
  const [servingAmountInput, setServingAmountInput] = useState("100");
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteFood, setConfirmDeleteFood] = useState<FoodDetail | null>(null);
  const [deletingFood, setDeletingFood] = useState(false);
  const [deleteFoodError, setDeleteFoodError] = useState<string | null>(null);

  const loadFoods = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = guestMode
        ? await fetchPublicFoods({
            q: query.trim() || undefined,
            category: category === "ALL" ? undefined : category,
            prepType: prepFilter === "ALL" ? undefined : prepFilter,
            limit: 60,
          })
        : await fetchFoods({
            q: query.trim() || undefined,
            category: category === "ALL" ? undefined : category,
            prepType: prepFilter === "ALL" ? undefined : prepFilter,
            favoritesOnly: favoritesOnly || undefined,
            limit: 60,
          });
      setFoods(res.foods);
    } catch (err) {
      if (guestMode) {
        setFoods(
          filterGuestFallbackFoods({
            q: query.trim() || undefined,
            category: category === "ALL" ? undefined : category,
            prepType: prepFilter === "ALL" ? undefined : prepFilter,
          })
        );
      } else {
        setError(err instanceof Error ? err.message : "Could not load foods");
      }
    } finally {
      setLoading(false);
    }
  }, [guestMode, query, category, prepFilter, favoritesOnly]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadFoods();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [loadFoods]);

  async function handleToggleFavorite(food: FoodListItem) {
    if (guestMode) {
      setGuestGateAction("pin favourite foods");
      return;
    }
    const nextFav = !food.isFavorite;
    setFoods((prev) => {
      const updated = prev.map((f) => (f.id === food.id ? { ...f, isFavorite: nextFav } : f));
      return favoritesOnly && !nextFav ? updated.filter((f) => f.id !== food.id) : updated;
    });
    try {
      await toggleFoodFavorite(food.id, nextFav);
    } catch {
      void loadFoods();
    }
  }

  async function openDetail(id: string) {
    if (guestMode) {
      setGuestGateAction("view full micronutrient details and log meals");
      return;
    }
    setDetailLoading(true);
    try {
      const res = await fetchFoodDetail(id);
      setSelectedFood(res.food);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load food details");
    } finally {
      setDetailLoading(false);
    }
  }

  function openCreateForm() {
    setEditingFoodId(null);
    setNameInput("");
    setCategoryInput("OTHER");
    setDietInput("VEG");
    setPrepInput("NO_COOK");
    setBasisInput("G");
    setKcalInput("");
    setProteinInput("");
    setCarbsInput("");
    setFatInput("");
    setFibreInput("");
    setServingLabelInput("1 serving");
    setServingAmountInput("100");
    setFormError(null);
    setFormOpen(true);
  }

  function openEditForm(food: FoodDetail) {
    const findVal = (key: string) => {
      const match = food.nutrients.find((n) => n.nutrientKey === key);
      return match ? String(match.amountPer100) : "";
    };
    const defaultServing = food.servings.find((s) => s.isDefault) ?? food.servings[0];

    setEditingFoodId(food.id);
    setNameInput(food.name);
    setCategoryInput(food.category);
    setDietInput(food.dietType);
    setPrepInput(food.prepType ?? "NO_COOK");
    setBasisInput(food.basis);
    setKcalInput(findVal("kcal"));
    setProteinInput(findVal("protein"));
    setCarbsInput(findVal("carbs"));
    setFatInput(findVal("fat"));
    setFibreInput(findVal("fibre"));
    setServingLabelInput(defaultServing?.label ?? "1 serving");
    setServingAmountInput(String(defaultServing?.amountInBasis ?? 100));
    setFormError(null);
    setSelectedFood(null);
    setFormOpen(true);
  }

  async function handleSaveCustomFood(e: FormEvent) {
    e.preventDefault();
    setFormError(null);

    const kcal = parseDecimalInput(kcalInput);
    const protein = parseDecimalInput(proteinInput);
    const carbs = parseDecimalInput(carbsInput);
    const fat = parseDecimalInput(fatInput);
    const fibre = parseDecimalInput(fibreInput);
    const servingAmt = parseDecimalInput(servingAmountInput);

    if (!nameInput.trim()) {
      setFormError("Please enter a food name.");
      return;
    }
    if (kcal === null || Number.isNaN(kcal) || kcal < 0 || kcal > 1000) {
      setFormError("Enter valid energy (kcal per 100, between 0 and 1000).");
      return;
    }
    if (protein === null || Number.isNaN(protein) || protein < 0 || protein > 100) {
      setFormError("Enter valid protein (g per 100, between 0 and 100).");
      return;
    }
    if (!servingLabelInput.trim() || servingAmt === null || Number.isNaN(servingAmt) || servingAmt <= 0) {
      setFormError("Enter a valid serving label and positive amount.");
      return;
    }

    const payload: CustomFoodPayload = {
      name: nameInput.trim(),
      category: categoryInput,
      dietType: dietInput,
      prepType: prepInput,
      basis: basisInput,
      reference: "Package nutrition label / user entry",
      confidence: "LABEL",
      nutrients: {
        kcal,
        protein,
        carbs: carbs !== null && !Number.isNaN(carbs) ? carbs : null,
        fat: fat !== null && !Number.isNaN(fat) ? fat : null,
        fibre: fibre !== null && !Number.isNaN(fibre) ? fibre : null,
      },
      servings: [
        {
          label: servingLabelInput.trim(),
          amountInBasis: servingAmt,
          isDefault: true,
        },
      ],
    };

    setSaving(true);
    try {
      if (editingFoodId) {
        await updateCustomFood(editingFoodId, payload);
      } else {
        await createCustomFood(payload);
      }
      setFormOpen(false);
      await loadFoods();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save custom food");
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDeleteFood() {
    if (!confirmDeleteFood) return;
    setDeletingFood(true);
    setDeleteFoodError(null);
    try {
      await deleteCustomFood(confirmDeleteFood.id);
      setConfirmDeleteFood(null);
      setSelectedFood(null);
      await loadFoods();
    } catch (err) {
      setDeleteFoodError(err instanceof Error ? err.message : "Could not delete custom food");
    } finally {
      setDeletingFood(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-2xl font-semibold tracking-tight">
              {tr("Foods & Recipes", "ಆಹಾರ ಮತ್ತು ಪಾಕವಿಧಾನಗಳು", "खाद्य और व्यंजन")}
            </h1>
            <HelpGuideButton
              ariaLabel={tr("How to search foods and add custom labels", "ಆಹಾರ ಹುಡುಕುವುದು ಮತ್ತು ಲೇಬಲ್ ಸೇರಿಸುವುದು ಹೇಗೆ", "खाद्य पदार्थ कैसे खोजें और कस्टम लेबल जोड़ें")}
              title={tr("Using the Food Library", "ಆಹಾರ ಪಟ್ಟಿ ಬಳಸುವ ವಿಧಾನ", "खाद्य लाइब्रेरी का उपयोग")}
              intro={tr(
                "Search everyday Indian dishes, protein staples, and PG-friendly foods in English, Kannada, or Hindi.",
                "ದೈನಂದಿನ ಭಾರತೀಯ ಭಕ್ಷ್ಯಗಳು, ಪ್ರೋಟೀನ್ ಆಹಾರಗಳನ್ನು ಇಂಗ್ಲಿಷ್, ಕನ್ನಡ ಅಥವಾ ಹಿಂದಿಯಲ್ಲಿ ಹುಡುಕಿ.",
                "अंग्रेजी, कन्नड़ या हिंदी में दैनिक भारतीय व्यंजन और प्रोटीन खाद्य पदार्थ खोजें।"
              )}
              sections={[
                {
                  heading: tr("Finding foods fast", "ಆಹಾರವನ್ನು ವೇಗವಾಗಿ ಹುಡುಕಿ", "खाद्य पदार्थ जल्दी खोजें"),
                  steps: [
                    tr(
                      "Type or speak English, Kannada (e.g. ಮೊಟ್ಟೆ, ರಾಗಿ ಮುದ್ದೆ), or Hindi (e.g. पनीर, सत्तू) names in the search box.",
                      "ಹುಡುಕಾಟ ಪೆಟ್ಟಿಗೆಯಲ್ಲಿ ಇಂಗ್ಲಿಷ್, ಕನ್ನಡ (ಉದಾ. ಮೊಟ್ಟೆ, ರಾಗಿ ಮುದ್ದೆ) ಅಥವಾ ಹಿಂದಿಯಲ್ಲಿ ಟೈಪ್ ಮಾಡಿ ಅಥವಾ ಮಾತನಾಡಿ.",
                      "खोज बॉक्स में अंग्रेजी, कन्नड़ या हिंदी (जैसे पनीर, सत्तू) में लिखें या बोलें।"
                    ),
                    tr(
                      "Filter by No-cook or Kettle to find PG/hostel-friendly snacks and protein options.",
                      "ಪಿಜಿ/ಹಾಸ್ಟೆಲ್ ಸ್ನೇಹಿ ತಿಂಡಿಗಳಿಗೆ 'ಅಡುಗೆ ಇಲ್ಲ' ಅಥವಾ 'ಕೆಟಲ್' ಫಿಲ್ಟರ್ ಬಳಸಿ.",
                      "पीजी/हॉस्टल के अनुकूल नाश्ते के लिए 'बिना पकाए' या 'केटल' फ़िल्टर का उपयोग करें।"
                    ),
                    tr(
                      "Star foods you eat regularly so they appear at the top of the meal logger.",
                      "ನಿಯಮಿತ ಆಹಾರಗಳಿಗೆ ಸ್ಟಾರ್ ಹಾಕಿ, ಅವು ಊಟದ ದಾಖಲೆಯಲ್ಲಿ ಮೇಲ್ಭಾಗದಲ್ಲಿ ಕಾಣುತ್ತವೆ.",
                      "नियमित खाद्य पदार्थों को स्टार करें ताकि वे भोजन लॉगर में ऊपर दिखें।"
                    ),
                  ],
                },
                {
                  heading: tr("Adding packaged foods & recipes", "ಪ್ಯಾಕೇಜ್ ಆಹಾರ ಮತ್ತು ಪಾಕವಿಧಾನ ಸೇರಿಸಿ", "पैकेज्ड फ़ूड और रेसिपी जोड़ें"),
                  steps: [
                    tr(
                      "Tap 'Scan barcode' to look up packaged foods via Open Food Facts.",
                      "ಪ್ಯಾಕೇಜ್ ಆಹಾರಗಳನ್ನು ಹುಡುಕಲು 'ಬಾರ್‌ಕೋಡ್ ಸ್ಕ್ಯಾನ್' ಒತ್ತಿ.",
                      "पैकेज्ड खाद्य पदार्थों के लिए 'बारकोड स्कैन करें' दबाएं।"
                    ),
                    tr(
                      "Tap 'Add custom food' to save any package nutrition label per 100 g/ml.",
                      "ಯಾವುದೇ ಪ್ಯಾಕೇಜ್ ಪೋಷಕಾಂಶ ಲೇಬಲ್ ಉಳಿಸಲು 'ಹೊಸ ಆಹಾರ ಸೇರಿಸಿ' ಒತ್ತಿ.",
                      "किसी भी पैकेज का पोषण लेबल सहेजने के लिए 'कस्टम फ़ूड जोड़ें' दबाएं।"
                    ),
                    tr(
                      "Switch to 'My Recipes' to combine ingredients (like a protein shake or kettle oats) into a 1-tap dish.",
                      "ಪದಾರ್ಥಗಳನ್ನು ಸೇರಿಸಿ 1-ಟ್ಯಾಪ್ ಭಕ್ಷ್ಯ ರಚಿಸಲು 'ನನ್ನ ಪಾಕವಿಧಾನಗಳು' ಟ್ಯಾಬ್ ಬಳಸಿ.",
                      "सामग्री मिलाकर 1-टैप व्यंजन बनाने के लिए 'मेरी रेसिपी' पर जाएं।"
                    ),
                  ],
                },
              ]}
            />
          </div>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            {guestMode
              ? tr(
                  "Browse the Indian & PG food library. Sign in with Google to star favourites, scan barcodes, or save recipes.",
                  "ಭಾರತೀಯ ಮತ್ತು ಪಿಜಿ ಆಹಾರ ಪಟ್ಟಿಯನ್ನು ವೀಕ್ಷಿಸಿ. ನೆಚ್ಚಿನವುಗಳನ್ನು ಉಳಿಸಲು ಅಥವಾ ಬಾರ್‌ಕೋಡ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಲು Google ಮೂಲಕ ಸೈನ್ ಇನ್ ಮಾಡಿ.",
                  "भारतीय और पीजी खाद्य लाइब्रेरी देखें। पसंदीदा सहेजने या बारकोड स्कैन करने के लिए Google से साइन इन करें।"
                )
              : tr(
                  "Pin favourites, scan packaged food barcodes, or build PG-room kettle recipes.",
                  "ನೆಚ್ಚಿನವುಗಳನ್ನು ಪಿನ್ ಮಾಡಿ, ಬಾರ್‌ಕೋಡ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ ಅಥವಾ ಕೆಟಲ್ ಪಾಕವಿಧಾನಗಳನ್ನು ರಚಿಸಿ.",
                  "पसंदीदा पिन करें, बारकोड स्कैन करें या पीजी-रूम केटल रेसिपी बनाएं।"
                )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              guestMode ? setGuestGateAction("scan packaged food barcodes") : setBarcodeOpen(true)
            }
          >
            <ScanBarcode className="h-4 w-4" aria-hidden="true" />
            {tr("Scan barcode", "ಬಾರ್‌ಕೋಡ್ ಸ್ಕ್ಯಾನ್", "बारकोड स्कैन")}
          </Button>
          <Button
            size="sm"
            onClick={() =>
              guestMode ? setGuestGateAction("add a custom food") : openCreateForm()
            }
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {tr("Add custom food", "ಹೊಸ ಆಹಾರ ಸೇರಿಸಿ", "कस्टम फ़ूड जोड़ें")}
          </Button>
        </div>
      </div>

      {/* Segmented switcher: Food Library | My Recipes */}
      {!guestMode && (
        <div
          role="tablist"
          aria-label={tr("Food library sections", "ಆಹಾರ ಪಟ್ಟಿ ವಿಭಾಗಗಳು", "खाद्य लाइब्रेरी अनुभाग")}
          className="inline-flex rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-1"
        >
          {(
            [
              { id: "library", label: tr("Food Library", "ಆಹಾರ ಪಟ್ಟಿ", "खाद्य लाइब्रेरी") },
              { id: "recipes", label: tr("My Recipes", "ನನ್ನ ಪಾಕವಿಧಾನಗಳು", "मेरी रेसिपी") },
            ] as const
          ).map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[38px] rounded-[calc(var(--radius-control)-4px)] px-4 text-sm font-medium transition ${
                  selected
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {!guestMode && activeTab === "recipes" ? (
        <RecipesSection onRecipeSaved={loadFoods} />
      ) : (
        <>

      {/* Search + Voice Search + Favourites toggle */}
      <div className="space-y-1.5">
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label={tr("Search foods", "ಆಹಾರ ಹುಡುಕಿ", "खाद्य पदार्थ खोजें")}
              placeholder={tr(
                "Search idli, bele saru, egg, paneer…",
                "ಇಡ್ಲಿ, ಬೇಳೆ ಸಾರು, ಮೊಟ್ಟೆ, ಪನೀರ್ ಹುಡುಕಿ…",
                "इडली, दाल, अंडा, पनीर, सत्तू खोजें…"
              )}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className={`min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] py-2.5 pl-10 text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 ${
                voiceSupported ? "pr-12" : "pr-3.5"
              }`}
            />
            {voiceSupported && (
              <button
                type="button"
                onClick={toggleVoiceSearch}
                aria-label={
                  listening
                    ? tr("Stop voice search", "ಧ್ವನಿ ಹುಡುಕಾಟ ನಿಲ್ಲಿಸಿ", "वॉइस सर्च रोकें")
                    : tr("Search by voice", "ಧ್ವನಿ ಮೂಲಕ ಹುಡುಕಿ", "आवाज़ से खोजें")
                }
                title={
                  listening
                    ? tr("Listening… tap to stop", "ಕೇಳಲಾಗುತ್ತಿದೆ… ನಿಲ್ಲಿಸಲು ಒತ್ತಿ", "सुन रहा है… रोकने के लिए दबाएं")
                    : tr("Search by voice", "ಧ್ವನಿ ಮೂಲಕ ಹುಡುಕಿ", "आवाज़ से खोजें")
                }
                className={`absolute top-1.5 right-1.5 flex h-9 w-9 items-center justify-center rounded-lg transition ${
                  listening
                    ? "bg-[var(--danger-soft)] text-[var(--danger)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                {listening ? (
                  <MicOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Mic className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            )}
          </div>

          <button
            type="button"
            aria-pressed={favoritesOnly}
            onClick={() => setFavoritesOnly((prev) => !prev)}
            className={`inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-[var(--radius-control)] border px-4 text-sm font-medium transition ${
              favoritesOnly
                ? "border-[var(--secondary)] bg-[var(--secondary-soft)] text-[var(--secondary-ink)]"
                : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Star
              className={`h-4 w-4 ${favoritesOnly ? "fill-current" : ""}`}
              aria-hidden="true"
            />
            {tr("Favourites", "ನೆಚ್ಚಿನವು", "पसंदीदा")}
          </button>
        </div>
        {voiceNote && (
          <p className="text-[11px] text-[var(--text-muted)]">{voiceNote}</p>
        )}
      </div>

      {/* Prep style segmented filter */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={tr("Filter by preparation style", "ತಯಾರಿ ಶೈಲಿ ಫಿಲ್ಟರ್", "तैयारी शैली फ़िल्टर")}>
        {PREP_OPTIONS.map((opt) => {
          const active = prepFilter === opt.value;
          const localizedLabel =
            opt.value === "ALL"
              ? tr("Any prep", "ಎಲ್ಲಾ ವಿಧ", "सभी")
              : opt.value === "NO_COOK"
                ? tr("No-cook", "ಅಡುಗೆ ಇಲ್ಲ", "बिना पकाए")
                : opt.value === "KETTLE"
                  ? tr("Kettle", "ಕೆಟಲ್", "केटल")
                  : opt.value === "READY_TO_EAT"
                    ? tr("Ready to eat", "ಸಿದ್ಧ ಆಹಾರ", "तैयार भोजन")
                    : tr("Stove", "ಒಲೆ", "चूल्हा");
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => setPrepFilter(opt.value)}
              className={`min-h-[38px] rounded-[var(--radius-control)] px-3 text-xs font-medium transition ${
                active
                  ? "bg-[var(--accent)] text-white"
                  : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {localizedLabel}
            </button>
          );
        })}
      </div>

      {/* Category strip */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {CATEGORY_OPTIONS.map((opt) => {
          const catLabel =
            opt.value === "ALL"
              ? tr("All", "ಎಲ್ಲಾ", "सभी")
              : opt.value === "PREPARED_DISH"
                ? tr("Dishes", "ಭಕ್ಷ್ಯಗಳು", "व्यंजन")
                : opt.value === "PROTEIN"
                  ? tr("Protein", "ಪ್ರೋಟೀನ್", "प्रोटीन")
                  : opt.value === "PULSE"
                    ? tr("Pulses", "ಬೇಳೆಕಾಳು", "दालें")
                    : opt.value === "DAIRY"
                      ? tr("Dairy", "ಹಾಲು/ಮೊಸರು", "डेयरी")
                      : opt.value === "GRAIN"
                        ? tr("Grains", "ಧಾನ್ಯಗಳು", "अनाज")
                        : opt.value === "FRUIT"
                          ? tr("Fruits", "ಹಣ್ಣುಗಳು", "फल")
                          : opt.value === "VEGETABLE"
                            ? tr("Vegetables", "ತರಕಾರಿಗಳು", "सब्जियाँ")
                            : opt.value === "NUTS_SEEDS"
                              ? tr("Nuts & seeds", "ಬೀಜಗಳು", "मेवे और बीज")
                              : tr("Other", "ಇತರೆ", "अन्य");
          return (
            <Chip
              key={opt.value}
              selected={category === opt.value}
              onClick={() => setCategory(opt.value)}
              className="shrink-0 text-xs"
            >
              {catLabel}
            </Chip>
          );
        })}
      </div>

      {loading ? (
        <div className="grid gap-2.5 lg:grid-cols-2">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : error ? (
        <Card className="text-center">
          <p role="alert" className="text-sm text-[var(--danger)]">
            {error}
          </p>
          <Button className="mt-3" size="sm" onClick={() => void loadFoods()}>
            {tr("Try again", "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ", "फिर से कोशिश करें")}
          </Button>
        </Card>
      ) : foods.length === 0 ? (
        <EmptyState
          title={
            favoritesOnly
              ? tr("No favourite foods match", "ಯಾವುದೇ ನೆಚ್ಚಿನ ಆಹಾರ ಕಂಡುಬಂದಿಲ್ಲ", "कोई पसंदीदा भोजन नहीं मिला")
              : tr("No matching foods", "ಹೊಂದಾಣಿಕೆಯಾಗುವ ಆಹಾರಗಳಿಲ್ಲ", "कोई मेल खाता भोजन नहीं मिला")
          }
          description={
            favoritesOnly
              ? tr(
                  "Star foods you eat often to pin them here and inside the meal logger.",
                  "ನೀವು ಆಗಾಗ್ಗೆ ತಿನ್ನುವ ಆಹಾರಗಳಿಗೆ ಸ್ಟಾರ್ ಹಾಕಿ.",
                  "जिन्हें आप बार-बार खाते हैं उन्हें स्टार करें ताकि वे यहाँ दिखें।"
                )
              : tr(
                  "Try another spelling, clear a filter, or add a custom food from a package label.",
                  "ಬೇರೆ ಹೆಸರಿನಿಂದ ಹುಡುಕಿ, ಫಿಲ್ಟರ್ ತೆರವುಗೊಳಿಸಿ ಅಥವಾ ಹೊಸ ಆಹಾರ ಸೇರಿಸಿ.",
                  "अन्य नाम से खोजें, फ़िल्टर हटाएं या नया कस्टम फ़ूड जोड़ें।"
                )
          }
          action={
            <Button variant="secondary" size="sm" onClick={openCreateForm}>
              {tr("Add custom food", "ಹೊಸ ಆಹಾರ ಸೇರಿಸಿ", "कस्टम फ़ूड जोड़ें")}
            </Button>
          }
        />
      ) : (
        <ul className="grid gap-2.5 lg:grid-cols-2">
          {foods.map((food) => {
            const metaLine = [
              dietLabel(food.dietType),
              food.prepType ? FOOD_PREP_LABELS[food.prepType] : null,
              food.ownerUserId ? "Custom" : null,
            ]
              .filter(Boolean)
              .join(" · ");

            return (
              <li
                key={food.id}
                className="flex min-h-[72px] items-center justify-between gap-2 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 transition hover:border-[var(--border-strong)]"
              >
                <button
                  type="button"
                  onClick={() => void handleToggleFavorite(food)}
                  aria-label={
                    food.isFavorite
                      ? `Remove ${food.name} from favourites`
                      : `Save ${food.name} to favourites`
                  }
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[var(--text-muted)] transition hover:bg-[var(--bg-surface-muted)]"
                >
                  <Star
                    className={`h-4 w-4 ${
                      food.isFavorite
                        ? "fill-[var(--secondary)] text-[var(--secondary)]"
                        : ""
                    }`}
                    aria-hidden="true"
                  />
                </button>

                <button
                  type="button"
                  onClick={() => void openDetail(food.id)}
                  className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {food.name}
                    </div>
                    <div className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                      {metaLine}
                    </div>
                    <div className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                      {food.defaultServing
                        ? `${food.defaultServing.label} (${food.defaultServing.amountInBasis} ${food.basis.toLowerCase()})`
                        : `Per 100 ${food.basis.toLowerCase()}`}
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <div className="font-metric text-sm font-semibold text-[var(--accent-ink)]">
                      {food.perDefaultServing.kcal !== null
                        ? `${Math.round(food.perDefaultServing.kcal)} kcal`
                        : "—"}
                    </div>
                    <div className="font-metric text-xs text-[var(--text-muted)]">
                      {food.perDefaultServing.protein !== null
                        ? `${food.perDefaultServing.protein} g P`
                        : "Protein unknown"}
                    </div>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
        </>
      )}

      <BarcodeScanSheet
        open={barcodeOpen}
        onClose={() => setBarcodeOpen(false)}
        onSaved={loadFoods}
      />

      {/* Food detail Sheet */}
      <Sheet
        open={Boolean(selectedFood) || detailLoading}
        onClose={() => setSelectedFood(null)}
        title={selectedFood?.name ?? "Loading food…"}
      >
        {detailLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : (
          selectedFood && (
            <div className="max-h-[70dvh] space-y-4 overflow-y-auto pr-1 text-sm">
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                {[
                  dietLabel(selectedFood.dietType),
                  selectedFood.prepType ? FOOD_PREP_LABELS[selectedFood.prepType] : null,
                  selectedFood.nutrition?.confidence === "ESTIMATED_RECIPE"
                    ? "Approximate recipe values"
                    : null,
                  selectedFood.ownerUserId ? "Custom food" : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>

              {selectedFood.notes && (
                <p className="text-xs text-[var(--text-secondary)]">{selectedFood.notes}</p>
              )}

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Servings
                </h3>
                <ul className="mt-1.5 space-y-1 text-xs">
                  {selectedFood.servings.map((s) => (
                    <li key={s.id} className="flex justify-between">
                      <span>{s.label}</span>
                      <span className="font-metric text-[var(--text-secondary)]">
                        {s.amountInBasis} {selectedFood.basis.toLowerCase()}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Per 100 {selectedFood.basis.toLowerCase()}
                </h3>
                <ul className="mt-1.5 divide-y divide-[var(--border-subtle)] text-xs">
                  {selectedFood.nutrients.map((n) => (
                    <li key={n.id} className="flex justify-between py-1.5">
                      <span>{n.nutrient.name}</span>
                      <span className="font-metric font-medium">
                        {n.amountPer100} {n.nutrient.unit}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {selectedFood.nutrition && (
                <p className="text-[11px] text-[var(--text-muted)]">
                  Source: {selectedFood.nutrition.reference}
                </p>
              )}

              {selectedFood.ownerUserId && (
                <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => openEditForm(selectedFood)}
                  >
                    Edit food
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      const target = selectedFood;
                      setSelectedFood(null);
                      setDeleteFoodError(null);
                      setConfirmDeleteFood(target);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Delete
                  </Button>
                </div>
              )}
            </div>
          )
        )}
      </Sheet>

      {/* Add/Edit Custom Food Sheet */}
      <Sheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingFoodId ? "Edit custom food" : "Add custom food"}
      >
        <form
          onSubmit={handleSaveCustomFood}
          noValidate
          className="max-h-[72dvh] space-y-3.5 overflow-y-auto pr-1"
        >
          <TextField
            id="custom-food-name"
            label="Food name"
            placeholder="e.g. Homemade Paneer"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
          />

          <div className="grid grid-cols-2 gap-3">
            <SelectField
              id="custom-food-category"
              label="Category"
              value={categoryInput}
              onChange={(e) => setCategoryInput(e.target.value as FoodCategory)}
            >
              {CATEGORY_OPTIONS.filter((c) => c.value !== "ALL").map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </SelectField>

            <SelectField
              id="custom-food-diet"
              label="Diet type"
              value={dietInput}
              onChange={(e) => setDietInput(e.target.value as FoodDietType)}
            >
              <option value="VEG">Veg</option>
              <option value="EGG">Egg</option>
              <option value="NON_VEG">Non-veg</option>
            </SelectField>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <SelectField
              id="custom-food-prep"
              label="Preparation"
              value={prepInput}
              onChange={(e) => setPrepInput(e.target.value as FoodPrepType)}
            >
              <option value="NO_COOK">No-cook (PG friendly)</option>
              <option value="KETTLE">Electric kettle</option>
              <option value="READY_TO_EAT">Ready to eat</option>
              <option value="STOVE">Stove / kitchen</option>
            </SelectField>

            <SelectField
              id="custom-food-basis"
              label="Label basis"
              value={basisInput}
              onChange={(e) => setBasisInput(e.target.value as FoodBasis)}
            >
              <option value="G">Per 100 g</option>
              <option value="ML">Per 100 ml</option>
            </SelectField>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <NumberField
              id="custom-food-kcal"
              label={`Energy (per 100 ${basisInput.toLowerCase()})`}
              value={kcalInput}
              onValueChange={setKcalInput}
              unit="kcal"
            />
            <NumberField
              id="custom-food-protein"
              label="Protein"
              value={proteinInput}
              onValueChange={setProteinInput}
              unit="g"
            />
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <NumberField
              id="custom-food-carbs"
              label="Carbs"
              optional
              value={carbsInput}
              onValueChange={setCarbsInput}
              unit="g"
            />
            <NumberField
              id="custom-food-fat"
              label="Fat"
              optional
              value={fatInput}
              onValueChange={setFatInput}
              unit="g"
            />
            <NumberField
              id="custom-food-fibre"
              label="Fibre"
              optional
              value={fibreInput}
              onValueChange={setFibreInput}
              unit="g"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <TextField
              id="custom-food-serving-label"
              label="Default serving"
              value={servingLabelInput}
              onChange={(e) => setServingLabelInput(e.target.value)}
            />
            <NumberField
              id="custom-food-serving-amt"
              label="Serving size"
              value={servingAmountInput}
              onValueChange={setServingAmountInput}
              unit={basisInput.toLowerCase()}
            />
          </div>

          {formError && (
            <p role="alert" className="text-xs text-[var(--danger)]">
              {formError}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setFormOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : editingFoodId ? "Save changes" : "Save food"}
            </Button>
          </div>
        </form>
      </Sheet>

      <ConfirmSheet
        open={Boolean(confirmDeleteFood)}
        onClose={() => {
          if (!deletingFood) setConfirmDeleteFood(null);
        }}
        title="Delete custom food?"
        description={`Delete "${confirmDeleteFood?.name ?? ""}" from your food library? Past meals using it will remain intact.`}
        confirmLabel="Delete food"
        busy={deletingFood}
        error={deleteFoodError}
        onConfirm={() => void handleConfirmDeleteFood()}
      />

      <GuestSignInSheet
        open={Boolean(guestGateAction)}
        onClose={() => setGuestGateAction(null)}
        actionLabel={guestGateAction ?? "save changes"}
      />
    </div>
  );
}

export default FoodsPage;
