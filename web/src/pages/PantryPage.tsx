import {
  AlertTriangle,
  Check,
  Edit2,
  History,
  Package,
  Plus,
  ShoppingCart,
  Sparkles,
  Trash2,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  addLowStockToGroceryList,
  createExpense,
  createGroceryItem,
  createInventoryItem,
  createInventoryLedgerEntry,
  deleteExpense,
  deleteGroceryItem,
  deleteInventoryItem,
  EXPENSE_CATEGORY_LABELS,
  fetchExpenses,
  fetchFoods,
  fetchGroceryList,
  fetchInventory,
  fetchInventoryLedger,
  fetchInventoryValueInsights,
  generateGroceryFromPlan,
  LEDGER_TYPE_LABELS,
  purchaseGroceryItem,
  updateExpense,
  updateGroceryItem,
  updateInventoryItem,
  type ExpenseCategory,
  type ExpenseEntryRecord,
  type ExpensesMonthResponse,
  type FoodCategory,
  type FoodListItem,
  type GroceryListItemRecord,
  type InventoryItemRecord,
  type InventoryLedgerEntryType,
  type InventoryLedgerRecord,
  type InventoryValueInsightsResponse,
} from "../lib/api";
import { parseDecimalInput, todayIsoLocal } from "../lib/format";
import {
  Badge,
  Button,
  Card,
  ConfirmSheet,
  EmptyState,
  HelpGuideButton,
  NumberField,
  ProgressBar,
  SelectField,
  Sheet,
  Skeleton,
  TextField,
} from "../components/ui";
import { useI18n } from "../lib/i18n";

type PantryTab = "stock" | "grocery" | "expenses";

const FOOD_CAT_OPTIONS: Array<{ value: FoodCategory; label: string }> = [
  { value: "PROTEIN", label: "Protein" },
  { value: "DAIRY", label: "Dairy" },
  { value: "PULSE", label: "Pulses" },
  { value: "GRAIN", label: "Grains" },
  { value: "FRUIT", label: "Fruits" },
  { value: "VEGETABLE", label: "Vegetables" },
  { value: "NUTS_SEEDS", label: "Nuts & seeds" },
  { value: "SUPPLEMENT", label: "Supplements" },
  { value: "OTHER", label: "Other" },
];

const PANTRY_UNIT_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "g", label: "g (grams)" },
  { value: "kg", label: "kg (kilograms)" },
  { value: "ml", label: "ml (millilitres)" },
  { value: "L", label: "L (litres)" },
  { value: "pcs", label: "pcs (pieces / eggs)" },
  { value: "pack", label: "pack (packets)" },
  { value: "scoops", label: "scoops" },
  { value: "bottle", label: "bottle" },
  { value: "dozen", label: "dozen" },
];

function formatStockWithUnit(qty: number, unit: string): string {
  const cleanUnit = unit.trim();
  const formatted = Number.isInteger(qty) ? qty.toLocaleString("en-IN") : String(Number(qty.toFixed(2)));
  if (cleanUnit.toLowerCase() === "g" && qty >= 1000) {
    return `${formatted} g (${Number((qty / 1000).toFixed(2))} kg)`;
  }
  if (cleanUnit.toLowerCase() === "ml" && qty >= 1000) {
    return `${formatted} ml (${Number((qty / 1000).toFixed(2))} L)`;
  }
  return `${formatted} ${cleanUnit}`;
}

export function PantryPage() {
  const { tr } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get("tab") as PantryTab) || "stock";
  const [tab, setTab] = useState<PantryTab>(
    ["stock", "grocery", "expenses"].includes(initialTab) ? initialTab : "stock"
  );

  function selectTab(next: PantryTab) {
    setTab(next);
    setSearchParams({ tab: next }, { replace: true });
  }

  // Confirm delete state
  const [pendingDelete, setPendingDelete] = useState<{
    title: string;
    description: string;
    action: () => Promise<void>;
  } | null>(null);
  const [deletingItem, setDeletingItem] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // ── Stock state ──
  const [items, setItems] = useState<InventoryItemRecord[]>([]);
  const [stockLoading, setStockLoading] = useState(true);
  const [stockError, setStockError] = useState<string | null>(null);
  const [foods, setFoods] = useState<FoodListItem[]>([]);

  // Add / Edit stock item sheet
  const [itemSheetOpen, setItemSheetOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItemRecord | null>(null);
  const [newName, setNewName] = useState("");
  const [newCat, setNewCat] = useState<FoodCategory>("PROTEIN");
  const [newUnit, setNewUnit] = useState("g");
  const [newFoodId, setNewFoodId] = useState("");
  const [foodSearch, setFoodSearch] = useState("");
  const [newThreshold, setNewThreshold] = useState("");
  const [newAutoDeduct, setNewAutoDeduct] = useState(false);
  const [newInitQty, setNewInitQty] = useState("");
  const [newInitExpiry, setNewInitExpiry] = useState("");
  const [itemFormError, setItemFormError] = useState<string | null>(null);
  const [savingItem, setSavingItem] = useState(false);

  // Stock action sheet (Purchase / Consume / Adjust / Waste)
  const [ledgerTarget, setLedgerTarget] = useState<InventoryItemRecord | null>(null);
  const [ledgerType, setLedgerType] = useState<InventoryLedgerEntryType>("PURCHASE");
  const [ledgerQty, setLedgerQty] = useState("");
  const [ledgerExpiry, setLedgerExpiry] = useState("");
  const [ledgerNotes, setLedgerNotes] = useState("");
  const [ledgerFormError, setLedgerFormError] = useState<string | null>(null);
  const [savingLedger, setSavingLedger] = useState(false);

  // Ledger history sheet
  const [historyTarget, setHistoryTarget] = useState<InventoryItemRecord | null>(null);
  const [ledgerHistory, setLedgerHistory] = useState<InventoryLedgerRecord[]>([]);

  // ── Grocery state ──
  const [groceries, setGroceries] = useState<GroceryListItemRecord[]>([]);
  const [groceryLoading, setGroceryLoading] = useState(true);
  const [groceryError, setGroceryError] = useState<string | null>(null);
  const [grocerySheetOpen, setGrocerySheetOpen] = useState(false);
  const [editingGrocery, setEditingGrocery] = useState<GroceryListItemRecord | null>(null);
  const [gName, setGName] = useState("");
  const [gCat, setGCat] = useState<FoodCategory>("OTHER");
  const [gQty, setGQty] = useState("1");
  const [gUnit, setGUnit] = useState("pack");
  const [gEstCost, setGEstCost] = useState("");
  const [groceryFormError, setGroceryFormError] = useState<string | null>(null);
  const [savingGrocery, setSavingGrocery] = useState(false);

  // Purchase grocery sheet
  const [purchaseTarget, setPurchaseTarget] = useState<GroceryListItemRecord | null>(null);
  const [pQty, setPQty] = useState("");
  const [pExpiry, setPExpiry] = useState("");
  const [pAmountInr, setPAmountInr] = useState("");
  const [pExpCat, setPExpCat] = useState<ExpenseCategory>("GROCERIES");
  const [pVendor, setPVendor] = useState("");
  const [purchaseFormError, setPurchaseFormError] = useState<string | null>(null);
  const [savingPurchase, setSavingPurchase] = useState(false);

  // ── Expenses state ──
  const [month, setMonth] = useState(() => todayIsoLocal().slice(0, 7));
  const [expensesData, setExpensesData] = useState<ExpensesMonthResponse | null>(null);
  const [valueInsights, setValueInsights] = useState<InventoryValueInsightsResponse | null>(null);
  const [planNotice, setPlanNotice] = useState<string | null>(null);
  const [generatingPlan, setGeneratingPlan] = useState(false);
  const [expLoading, setExpLoading] = useState(true);
  const [expError, setExpError] = useState<string | null>(null);
  const [expSheetOpen, setExpSheetOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseEntryRecord | null>(null);
  const [expItemName, setExpItemName] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [expCat, setExpCat] = useState<ExpenseCategory>("GROCERIES");
  const [expDate, setExpDate] = useState(() => todayIsoLocal());
  const [expVendor, setExpVendor] = useState("");
  const [expFormError, setExpFormError] = useState<string | null>(null);
  const [savingExp, setSavingExp] = useState(false);

  const loadStock = useCallback(async () => {
    setStockLoading(true);
    setStockError(null);
    try {
      const [invRes, fRes] = await Promise.all([
        fetchInventory(),
        fetchFoods({ limit: 100 }).catch(() => ({ foods: [] })),
      ]);
      setItems(invRes.items);
      setFoods(fRes.foods);
    } catch (err) {
      setStockError(err instanceof Error ? err.message : "Could not load inventory");
    } finally {
      setStockLoading(false);
    }
  }, []);

  const loadGroceries = useCallback(async () => {
    setGroceryLoading(true);
    setGroceryError(null);
    try {
      const res = await fetchGroceryList();
      setGroceries(res.items);
    } catch (err) {
      setGroceryError(err instanceof Error ? err.message : "Could not load grocery list");
    } finally {
      setGroceryLoading(false);
    }
  }, []);

  const loadExpenses = useCallback(async () => {
    setExpLoading(true);
    setExpError(null);
    try {
      const [res, insights] = await Promise.all([
        fetchExpenses(month),
        fetchInventoryValueInsights().catch(() => ({
          priceHistory: [],
          proteinValueRanking: [],
        })),
      ]);
      setExpensesData(res);
      setValueInsights(insights);
    } catch (err) {
      setExpError(err instanceof Error ? err.message : "Could not load expenses");
    } finally {
      setExpLoading(false);
    }
  }, [month]);

  useEffect(() => {
    if (tab === "stock") void loadStock();
    else if (tab === "grocery") void loadGroceries();
    else void loadExpenses();
  }, [tab, loadStock, loadGroceries, loadExpenses]);

  const filteredFoods = useMemo(() => {
    const q = foodSearch.trim().toLowerCase();
    if (!q) return foods;
    return foods.filter(
      (f) => f.id === newFoodId || f.name.toLowerCase().includes(q)
    );
  }, [foods, foodSearch, newFoodId]);

  async function handleConfirmDelete() {
    if (!pendingDelete) return;
    setDeletingItem(true);
    setDeleteError(null);
    try {
      await pendingDelete.action();
      setPendingDelete(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Could not delete item");
    } finally {
      setDeletingItem(false);
    }
  }

  function openAddStockItem() {
    setEditingItem(null);
    setNewName("");
    setNewCat("PROTEIN");
    setNewUnit("g");
    setNewFoodId("");
    setFoodSearch("");
    setNewThreshold("");
    setNewAutoDeduct(false);
    setNewInitQty("");
    setNewInitExpiry("");
    setItemFormError(null);
    setItemSheetOpen(true);
  }

  function openEditStockItem(item: InventoryItemRecord) {
    setEditingItem(item);
    setNewName(item.name);
    setNewCat(item.category);
    setNewUnit(item.unit);
    setNewFoodId(item.foodId ?? "");
    setFoodSearch("");
    setNewThreshold(item.lowStockThreshold != null ? String(item.lowStockThreshold) : "");
    setNewAutoDeduct(item.autoDeductOnMeal);
    setNewInitQty("");
    setNewInitExpiry("");
    setItemFormError(null);
    setItemSheetOpen(true);
  }

  async function handleSaveInventoryItem() {
    setItemFormError(null);
    if (!newName.trim()) {
      setItemFormError("Item name is required.");
      return;
    }
    const threshold = newThreshold.trim() ? parseDecimalInput(newThreshold) : null;
    if (threshold !== null && (Number.isNaN(threshold) || threshold < 0)) {
      setItemFormError("Invalid low-stock threshold.");
      return;
    }

    if (!editingItem) {
      const initQty = newInitQty.trim() ? parseDecimalInput(newInitQty) : undefined;
      if (initQty !== undefined && (initQty === null || Number.isNaN(initQty) || initQty <= 0)) {
        setItemFormError("Initial quantity must be positive.");
        return;
      }

      setSavingItem(true);
      try {
        await createInventoryItem({
          name: newName.trim(),
          category: newCat,
          unit: newUnit.trim() || "g",
          foodId: newFoodId || null,
          lowStockThreshold: threshold,
          autoDeductOnMeal: Boolean(newFoodId && newAutoDeduct),
          initialQuantity: initQty ?? undefined,
          initialExpiryDate: newInitExpiry || null,
          clientRequestId: crypto.randomUUID(),
        });
        setItemSheetOpen(false);
        await loadStock();
      } catch (err) {
        setItemFormError(err instanceof Error ? err.message : "Could not add item");
      } finally {
        setSavingItem(false);
      }
      return;
    }

    setSavingItem(true);
    try {
      await updateInventoryItem(editingItem.id, {
        name: newName.trim(),
        category: newCat,
        unit: newUnit.trim() || "g",
        foodId: newFoodId || null,
        lowStockThreshold: threshold,
        autoDeductOnMeal: Boolean(newFoodId && newAutoDeduct),
      });
      setItemSheetOpen(false);
      setEditingItem(null);
      await loadStock();
    } catch (err) {
      setItemFormError(err instanceof Error ? err.message : "Could not update item");
    } finally {
      setSavingItem(false);
    }
  }

  async function handleSaveLedger() {
    if (!ledgerTarget) return;
    setLedgerFormError(null);
    const qty = parseDecimalInput(ledgerQty);
    if (qty === null || Number.isNaN(qty) || qty === 0) {
      setLedgerFormError("Enter a valid non-zero quantity.");
      return;
    }
    setSavingLedger(true);
    try {
      await createInventoryLedgerEntry(ledgerTarget.id, {
        entryType: ledgerType,
        quantity: qty,
        expiryDate: ledgerType === "PURCHASE" && ledgerExpiry ? ledgerExpiry : null,
        notes: ledgerNotes.trim() || null,
        clientRequestId: crypto.randomUUID(),
      });
      setLedgerTarget(null);
      setLedgerQty("");
      setLedgerExpiry("");
      setLedgerNotes("");
      await loadStock();
    } catch (err) {
      setLedgerFormError(err instanceof Error ? err.message : "Could not update stock");
    } finally {
      setSavingLedger(false);
    }
  }

  async function openHistory(item: InventoryItemRecord) {
    setHistoryTarget(item);
    try {
      const res = await fetchInventoryLedger(item.id);
      setLedgerHistory(res.entries);
    } catch {
      setLedgerHistory([]);
    }
  }

  function openAddGrocery() {
    setEditingGrocery(null);
    setGName("");
    setGCat("OTHER");
    setGQty("1");
    setGUnit("pack");
    setGEstCost("");
    setGroceryFormError(null);
    setGrocerySheetOpen(true);
  }

  function openEditGrocery(g: GroceryListItemRecord) {
    setEditingGrocery(g);
    setGName(g.name);
    setGCat(FOOD_CAT_OPTIONS.some((c) => c.value === g.category) ? g.category : "OTHER");
    setGQty(String(g.quantity));
    setGUnit(g.unit);
    setGEstCost(g.estimatedCostInr != null ? String(g.estimatedCostInr) : "");
    setGroceryFormError(null);
    setGrocerySheetOpen(true);
  }

  async function handleSaveGrocery() {
    setGroceryFormError(null);
    const qty = parseDecimalInput(gQty);
    if (!gName.trim() || qty === null || Number.isNaN(qty) || qty <= 0) {
      setGroceryFormError("Enter a name and positive quantity.");
      return;
    }
    const est = gEstCost.trim() ? parseDecimalInput(gEstCost) : null;
    if (est !== null && (Number.isNaN(est) || est < 0)) {
      setGroceryFormError("Estimated cost must be 0 or more.");
      return;
    }
    setSavingGrocery(true);
    try {
      const safeCat = FOOD_CAT_OPTIONS.some((c) => c.value === gCat) ? gCat : "OTHER";
      if (editingGrocery) {
        await updateGroceryItem(editingGrocery.id, {
          name: gName.trim(),
          category: safeCat,
          quantity: qty,
          unit: gUnit.trim() || "g",
          estimatedCostInr: est,
        });
      } else {
        await createGroceryItem({
          name: gName.trim(),
          category: safeCat,
          quantity: qty,
          unit: gUnit.trim() || "g",
          estimatedCostInr: est,
          clientRequestId: crypto.randomUUID(),
        });
      }
      setGrocerySheetOpen(false);
      setEditingGrocery(null);
      await loadGroceries();
    } catch (err) {
      setGroceryFormError(err instanceof Error ? err.message : "Could not save grocery item");
    } finally {
      setSavingGrocery(false);
    }
  }

  async function handleConfirmPurchase() {
    if (!purchaseTarget) return;
    setPurchaseFormError(null);
    const qty = pQty.trim() ? parseDecimalInput(pQty) : purchaseTarget.quantity;
    if (qty === null || Number.isNaN(qty) || qty <= 0) {
      setPurchaseFormError("Enter a valid positive quantity.");
      return;
    }
    const amt = pAmountInr.trim() ? parseDecimalInput(pAmountInr) : null;
    if (amt !== null && (Number.isNaN(amt) || amt <= 0)) {
      setPurchaseFormError("Price must be positive.");
      return;
    }

    setSavingPurchase(true);
    try {
      await purchaseGroceryItem(purchaseTarget.id, {
        actualQuantity: qty,
        expiryDate: pExpiry || null,
        amountInr: amt,
        expenseCategory: pExpCat,
        vendor: pVendor.trim() || null,
        clientRequestId: crypto.randomUUID(),
      });
      setPurchaseTarget(null);
      setPAmountInr("");
      setPExpiry("");
      setPVendor("");
      await loadGroceries();
    } catch (err) {
      setPurchaseFormError(err instanceof Error ? err.message : "Could not complete purchase");
    } finally {
      setSavingPurchase(false);
    }
  }

  function openAddExpense() {
    setEditingExpense(null);
    setExpItemName("");
    setExpAmount("");
    setExpCat("GROCERIES");
    setExpDate(todayIsoLocal());
    setExpVendor("");
    setExpFormError(null);
    setExpSheetOpen(true);
  }

  function openEditExpense(e: ExpenseEntryRecord) {
    setEditingExpense(e);
    setExpItemName(e.itemName);
    setExpAmount(String(e.amountInr));
    setExpCat(e.category);
    setExpDate(e.logDate);
    setExpVendor(e.vendor ?? "");
    setExpFormError(null);
    setExpSheetOpen(true);
  }

  async function handleSaveExpense() {
    setExpFormError(null);
    const amt = parseDecimalInput(expAmount);
    if (!expItemName.trim() || amt === null || Number.isNaN(amt) || amt <= 0) {
      setExpFormError("Enter an item name and positive INR amount.");
      return;
    }
    setSavingExp(true);
    try {
      if (editingExpense) {
        await updateExpense(editingExpense.id, {
          date: expDate || undefined,
          amountInr: amt,
          category: expCat,
          itemName: expItemName.trim(),
          vendor: expVendor.trim() || null,
        });
      } else {
        await createExpense({
          date: expDate || undefined,
          amountInr: amt,
          category: expCat,
          itemName: expItemName.trim(),
          vendor: expVendor.trim() || null,
          clientRequestId: crypto.randomUUID(),
        });
      }
      setExpSheetOpen(false);
      setEditingExpense(null);
      await loadExpenses();
    } catch (err) {
      setExpFormError(err instanceof Error ? err.message : "Could not save expense");
    } finally {
      setSavingExp(false);
    }
  }

  const pendingGroceries = groceries.filter((g) => g.status === "PENDING");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">
            {tr("Pantry & Budget", "ಪ್ಯಾಂಟ್ರಿ ಮತ್ತು ಬಜೆಟ್", "पैंट्री और बजट")}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            {tr(
              "Track food stock, grocery list, and monthly food expenses in clean, consistent units.",
              "ಆಹಾರ ದಾಸ್ತಾನು, ದಿನಸಿ ಪಟ್ಟಿ ಮತ್ತು ತಿಂಗಳ ಆಹಾರ ವೆಚ್ಚವನ್ನು ಸ್ಪಷ್ಟ ಘಟಕಗಳಲ್ಲಿ ದಾಖಲಿಸಿ.",
              "खाद्य स्टॉक, किराना सूची और मासिक भोजन खर्च को सही इकाइयों में ट्रैक करें।"
            )}
          </p>
        </div>
        <HelpGuideButton
          ariaLabel={tr("Pantry units and budget guide", "ಪ್ಯಾಂಟ್ರಿ ಘಟಕಗಳು ಮತ್ತು ಬಜೆಟ್ ಮಾರ್ಗದರ್ಶಿ", "पैंट्री इकाइयाँ और बजट गाइड")}
          title={tr("Pantry Units & Budget Guide", "ಪ್ಯಾಂಟ್ರಿ ಘಟಕಗಳು ಮತ್ತು ಬಜೆಟ್", "पैंट्री इकाइयाँ और बजट गाइड")}
          intro={tr(
            "Dinachari keeps weights (g / kg), liquids (ml / L), and piece counts consistent across stock, groceries, and cost-per-protein analytics.",
            "ದಿನಚರಿ ತೂಕ (g / kg), ದ್ರವ (ml / L) ಮತ್ತು ತುಂಡುಗಳ ಘಟಕಗಳನ್ನು ಸ್ಥಿರವಾಗಿ ನಿರ್ವಹಿಸುತ್ತದೆ.",
            "दिनचरी वजन (g / kg), तरल (ml / L) और पीस की गिनती को स्टॉक और किराना सूची में सुसंगत रखता है।"
          )}
          sections={[
            {
              heading: tr("Metric units convert automatically", "ಮೆಟ್ರಿಕ್ ಘಟಕಗಳು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಪರಿವರ್ತನೆಯಾಗುತ್ತವೆ", "मेट्रिक इकाइयाँ अपने आप बदल जाती हैं"),
              steps: [
                tr(
                  "If you track oats in g and buy 1 kg from your grocery list (or switch an item between g and kg, or ml and L), Dinachari converts quantities automatically.",
                  "ನೀವು ಓಟ್ಸ್ ಅನ್ನು ಗ್ರಾಂನಲ್ಲಿ ಟ್ರ್ಯಾಕ್ ಮಾಡಿ 1 ಕೆಜಿ ಖರೀದಿಸಿದರೆ, ದಿನಚರಿ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಪರಿವರ್ತಿಸುತ್ತದೆ.",
                  "यदि आप ओट्स को ग्राम में ट्रैक करते हैं और 1 किग्रा खरीदते हैं, तो दिनचरी मात्रा को अपने आप बदल देता है।"
                ),
              ],
            },
            {
              heading: tr("Link foods for accurate auto-deduction", "ಸ್ವಯಂ ಕಡಿತಕ್ಕಾಗಿ ಆಹಾರವನ್ನು ಲಿಂಕ್ ಮಾಡಿ", "सटीक ऑटो-कटौती के लिए भोजन लिंक करें"),
              steps: [
                tr(
                  "Linking a stock item to a Food automatically selects its matching unit (g for solids, ml for milk/liquids) and unlocks cost-per-10g-protein value insights.",
                  "ದಾಸ್ತಾನು ಪದಾರ್ಥವನ್ನು ಆಹಾರಕ್ಕೆ ಲಿಂಕ್ ಮಾಡುವುದರಿಂದ ಸರಿಯಾದ ಘಟಕ ಮತ್ತು ಪ್ರೋಟೀನ್ ಮೌಲ್ಯ ಮಾಹಿತಿ ಲಭ್ಯವಾಗುತ್ತದೆ.",
                  "स्टॉक आइटम को भोजन से लिंक करने पर सही इकाई चुन ली जाती है और प्रति 10 ग्राम प्रोटीन लागत दिखती है।"
                ),
              ],
            },
          ]}
        />
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label={tr("Pantry sections", "ಪ್ಯಾಂಟ್ರಿ ವಿಭಾಗಗಳು", "पैंट्री अनुभाग")}>
        {(
          [
            { id: "stock", label: tr("Stock", "ದಾಸ್ತಾನು", "स्टॉक"), icon: Package },
            { id: "grocery", label: tr("Grocery List", "ದಿನಸಿ ಪಟ್ಟಿ", "किराना सूची"), icon: ShoppingCart },
            { id: "expenses", label: tr("Expenses", "ವೆಚ್ಚಗಳು", "खर्च"), icon: Wallet },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => selectTab(t.id)}
              className={`flex min-h-[44px] items-center gap-2 rounded-full border px-4 text-sm font-medium transition ${
                active
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]"
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* ── STOCK TAB ── */}
      {tab === "stock" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button onClick={openAddStockItem}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {tr("Add stock item", "ದಾಸ್ತಾನು ಸೇರಿಸಿ", "स्टॉक आइटम जोड़ें")}
            </Button>
          </div>

          {stockError && <p role="alert" className="text-sm text-[var(--danger)]">{stockError}</p>}

          {stockLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : items.length === 0 ? (
            <EmptyState
              title={tr("No pantry items yet", "ಇನ್ನೂ ಪ್ಯಾಂಟ್ರಿ ಪದಾರ್ಥಗಳಿಲ್ಲ", "अभी कोई पैंट्री आइटम नहीं है")}
              description={tr(
                "Add staples like oats, paneer, eggs, or milk to track stock and predicted run-out dates.",
                "ದಾಸ್ತಾನು ಮತ್ತು ಖಾಲಿಯಾಗುವ ದಿನಾಂಕವನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಲು ಓಟ್ಸ್, ಪನೀರ್, ಮೊಟ್ಟೆ ಅಥವಾ ಹಾಲು ಸೇರಿಸಿ.",
                "स्टॉक और खत्म होने की अनुमानित तिथि ट्रैक करने के लिए ओट्स, पनीर, अंडे या दूध जोड़ें।"
              )}
            />
          ) : (
            <div className="space-y-3">
              {items.map((item) => (
                <Card key={item.id}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-semibold">{item.name}</span>
                        {item.alerts.expired && (
                          <Badge tone="amber">{tr("Expired", "ಅವಧಿ ಮೀರಿದೆ", "समाप्त")}</Badge>
                        )}
                        {!item.alerts.expired && item.alerts.expiringSoon && (
                          <Badge tone="amber">{tr("Expiring soon", "ಶೀಘ್ರ ಅವಧಿ ಮೀರುತ್ತದೆ", "जल्द समाप्त होगा")}</Badge>
                        )}
                        {item.alerts.lowStock && (
                          <Badge tone="amber">{tr("Low stock", "ಕಡಿಮೆ ದಾಸ್ತಾನು", "कम स्टॉक")}</Badge>
                        )}
                      </div>
                      <div className="mt-1 font-metric text-sm font-medium text-[var(--accent-ink)] tabular-nums">
                        {formatStockWithUnit(item.currentStock, item.unit)} {tr("in stock", "ದಾಸ್ತಾನಿನಲ್ಲಿದೆ", "स्टॉक में")}
                      </div>
                      {item.depletionEstimate && (
                        <p className="text-xs text-[var(--text-secondary)]">
                          {tr("approx.", "ಅಂದಾಜು", "लगभग")} {item.depletionEstimate.estimatedDaysLeft}{" "}
                          {tr("days left", "ದಿನಗಳು ಉಳಿದಿವೆ", "दिन शेष")} ({tr("est. run-out", "ಅಂದಾಜು ಮುಕ್ತಾಯ", "अनुमानित समाप्ति")}{" "}
                          {item.depletionEstimate.estimatedRunOutDate})
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setLedgerTarget(item);
                          setLedgerType("PURCHASE");
                          setLedgerQty("");
                          setLedgerExpiry("");
                          setLedgerNotes("");
                          setLedgerFormError(null);
                        }}
                      >
                        + {tr("Purchase", "ಖರೀದಿ", "खरीद")}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setLedgerTarget(item);
                          setLedgerType("CONSUMPTION");
                          setLedgerQty("");
                          setLedgerExpiry("");
                          setLedgerNotes("");
                          setLedgerFormError(null);
                        }}
                      >
                        - {tr("Consume", "ಬಳಕೆ", "उपयोग")}
                      </Button>
                      <button
                        type="button"
                        onClick={() => openEditStockItem(item)}
                        aria-label={`Edit ${item.name}`}
                        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                      >
                        <Edit2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void openHistory(item)}
                        aria-label={`View ledger for ${item.name}`}
                        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)]"
                      >
                        <History className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError(null);
                          setPendingDelete({
                            title: "Delete stock item?",
                            description: `Remove "${item.name}" and its stock balance from your pantry?`,
                            action: async () => {
                              await deleteInventoryItem(item.id);
                              await loadStock();
                            },
                          });
                        }}
                        aria-label={`Delete ${item.name}`}
                        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:text-[var(--danger)]"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── GROCERY LIST TAB ── */}
      {tab === "grocery" && (
        <div className="space-y-4">
          <div className="flex flex-wrap justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={generatingPlan}
                onClick={() => {
                  setGroceryError(null);
                  setPlanNotice(null);
                  setGeneratingPlan(true);
                  void generateGroceryFromPlan()
                    .then(async (res) => {
                      setPlanNotice(
                        res.addedCount > 0
                          ? `Added ${res.addedCount} item${res.addedCount === 1 ? "" : "s"} from low stock & saved recipes.`
                          : "Everything from low stock & saved recipes is already covered."
                      );
                      await loadGroceries();
                    })
                    .catch((err) =>
                      setGroceryError(
                        err instanceof Error ? err.message : "Could not auto-fill grocery list"
                      )
                    )
                    .finally(() => setGeneratingPlan(false));
                }}
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                {generatingPlan
                  ? tr("Checking…", "ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ…", "जांच हो रही है…")
                  : tr("Auto-fill from stock & recipes", "ದಾಸ್ತಾನು ಮತ್ತು ಪಾಕವಿಧಾನದಿಂದ ತುಂಬಿಸಿ", "स्टॉक और रेसिपी से भरें")}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setGroceryError(null);
                  setPlanNotice(null);
                  void addLowStockToGroceryList()
                    .then(loadGroceries)
                    .catch((err) =>
                      setGroceryError(
                        err instanceof Error ? err.message : "Could not add low-stock items"
                      )
                    );
                }}
              >
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                {tr("Low-stock only", "ಕಡಿಮೆ ದಾಸ್ತಾನು ಮಾತ್ರ", "केवल कम स्टॉक")}
              </Button>
            </div>
            <Button onClick={openAddGrocery}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {tr("Add item", "ಪದಾರ್ಥ ಸೇರಿಸಿ", "आइटम जोड़ें")}
            </Button>
          </div>

          {planNotice && (
            <p className="rounded-[var(--radius-control)] border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-3 py-2 text-xs font-medium text-[var(--accent-ink)]">
              {planNotice}
            </p>
          )}

          {groceryError && (
            <p role="alert" className="text-sm text-[var(--danger)]">{groceryError}</p>
          )}

          {groceryLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : pendingGroceries.length === 0 ? (
            <EmptyState
              title={tr("Grocery list is empty", "ದಿನಸಿ ಪಟ್ಟಿ ಖಾಲಿಯಾಗಿದೆ", "किराना सूची खाली है")}
              description={tr(
                "Add items to buy or pull in low-stock items from your pantry.",
                "ಖರೀದಿಸಬೇಕಾದ ಪದಾರ್ಥಗಳನ್ನು ಸೇರಿಸಿ ಅಥವಾ ಕಡಿಮೆ ದಾಸ್ತಾನು ಪದಾರ್ಥಗಳನ್ನು ತನ್ನಿ.",
                "खरीदने के लिए आइटम जोड़ें या पैंट्री से कम स्टॉक वाले आइटम जोड़ें।"
              )}
            />
          ) : (
            <Card>
              <ul className="divide-y divide-[var(--border-subtle)]">
                {pendingGroceries.map((g) => (
                  <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <div className="text-sm font-semibold">{g.name}</div>
                      <div className="font-metric text-xs text-[var(--text-secondary)] tabular-nums">
                        {formatStockWithUnit(g.quantity, g.unit)}
                        {g.estimatedCostInr !== null ? ` · est. ₹${g.estimatedCostInr}` : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        onClick={() => {
                          setPurchaseTarget(g);
                          setPQty(String(g.quantity));
                          setPAmountInr(g.estimatedCostInr ? String(g.estimatedCostInr) : "");
                          setPExpiry("");
                          setPVendor("");
                          setPurchaseFormError(null);
                        }}
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        {tr("Mark purchased", "ಖರೀದಿಸಿದೆ", "खरीद लिया")}
                      </Button>
                      <button
                        type="button"
                        onClick={() => openEditGrocery(g)}
                        aria-label={`Edit ${g.name}`}
                        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                      >
                        <Edit2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError(null);
                          setPendingDelete({
                            title: tr("Remove grocery item?", "ದಿನಸಿ ಪದಾರ್ಥ ತೆಗೆಯುವುದೇ?", "किराना आइटम हटाएं?"),
                            description: `Remove "${g.name}" from your grocery list?`,
                            action: async () => {
                              await deleteGroceryItem(g.id);
                              await loadGroceries();
                            },
                          });
                        }}
                        aria-label={`Remove ${g.name}`}
                        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:text-[var(--danger)]"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}

      {/* ── EXPENSES TAB ── */}
      {tab === "expenses" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              aria-label={tr("Select month", "ತಿಂಗಳು ಆಯ್ಕೆಮಾಡಿ", "महीना चुनें")}
              className="min-h-[44px] rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
            />
            <Button onClick={openAddExpense}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {tr("Log expense", "ವೆಚ್ಚ ದಾಖಲಿಸಿ", "खर्च दर्ज करें")}
            </Button>
          </div>

          {expError && <p role="alert" className="text-sm text-[var(--danger)]">{expError}</p>}

          {expLoading || !expensesData ? (
            <Skeleton className="h-44 w-full" />
          ) : (
            <>
              <Card>
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-base font-semibold">
                    {tr("Monthly spend", "ತಿಂಗಳ ವೆಚ್ಚ", "मासिक खर्च")} ({expensesData.month})
                  </h2>
                  <span className="text-lg font-semibold">
                    ₹{expensesData.summary.totalSpentInr}
                  </span>
                </div>
                {expensesData.summary.monthlyBudgetInr !== null && (
                  <div className="mt-3 space-y-1.5">
                    <div className="flex justify-between text-xs text-[var(--text-secondary)]">
                      <span>{tr("Budget", "ಬಜೆಟ್", "बजट")}: ₹{expensesData.summary.monthlyBudgetInr}</span>
                      <span>
                        {expensesData.summary.remainingInr! >= 0
                          ? `₹${expensesData.summary.remainingInr} ${tr("remaining", "ಉಳಿದಿದೆ", "शेष")}`
                          : `₹${Math.abs(expensesData.summary.remainingInr!)} ${tr("over budget", "ಬಜೆಟ್ ಮೀರಿದೆ", "बजट से अधिक")}`}
                      </span>
                    </div>
                    <ProgressBar
                      value={expensesData.summary.totalSpentInr}
                      max={expensesData.summary.monthlyBudgetInr}
                      label={tr("Monthly food budget", "ತಿಂಗಳ ಆಹಾರ ಬಜೆಟ್", "मासिक भोजन बजट")}
                    />
                  </div>
                )}

                {expensesData.summary.byCategory.length > 0 && (
                  <ul className="mt-4 space-y-2 border-t border-[var(--border-subtle)] pt-3 text-xs">
                    {expensesData.summary.byCategory.map((c) => (
                      <li key={c.category} className="space-y-1">
                        <div className="flex justify-between">
                          <span className="font-medium">{EXPENSE_CATEGORY_LABELS[c.category]}</span>
                          <span>
                            ₹{c.amountInr} ({c.pctOfTotal}%)
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-muted)]">
                          <div
                            className="h-full rounded-full bg-[var(--accent)]"
                            style={{ width: `${Math.min(100, c.pctOfTotal)}%` }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              {expensesData.entries.length > 0 && (
                <Card>
                  <h2 className="mb-2 text-base font-semibold">
                    {tr("Transactions", "ವಹಿವಾಟುಗಳು", "लेन-देन")}
                  </h2>
                  <ul className="divide-y divide-[var(--border-subtle)] text-sm">
                    {expensesData.entries.map((e) => (
                      <li key={e.id} className="flex items-center justify-between gap-2 py-2">
                        <div>
                          <div className="font-medium">{e.itemName}</div>
                          <div className="text-xs text-[var(--text-secondary)]">
                            {e.logDate} · {EXPENSE_CATEGORY_LABELS[e.category]}
                            {e.vendor ? ` · ${e.vendor}` : ""}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold">₹{e.amountInr}</span>
                          <button
                            type="button"
                            onClick={() => openEditExpense(e)}
                            aria-label={`Edit expense ${e.itemName}`}
                            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                          >
                            <Edit2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError(null);
                              setPendingDelete({
                                title: tr("Delete expense?", "ವೆಚ್ಚ ಅಳಿಸುವುದೇ?", "खर्च हटाएं?"),
                                description: `Remove "${e.itemName}" (₹${e.amountInr}) logged on ${e.logDate}?`,
                                action: async () => {
                                  await deleteExpense(e.id);
                                  await loadExpenses();
                                },
                              });
                            }}
                            aria-label={`Delete expense ${e.itemName}`}
                            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:text-[var(--danger)]"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}

              {/* Cost per gram of protein & Item Price History */}
              {valueInsights &&
                (valueInsights.proteinValueRanking.length > 0 ||
                  valueInsights.priceHistory.length > 0) && (
                  <div className="grid gap-4 lg:grid-cols-2">
                    {valueInsights.proteinValueRanking.length > 0 && (
                      <Card>
                        <div className="flex items-center gap-2">
                          <TrendingUp className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                          <h2 className="text-base font-semibold">
                            {tr("Best protein value (approx.)", "ಉತ್ತಮ ಪ್ರೋಟೀನ್ ಮೌಲ್ಯ (ಅಂದಾಜು)", "सर्वोत्तम प्रोटीन मूल्य (लगभग)")}
                          </h2>
                        </div>
                        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                          {tr(
                            "Calculated from grocery purchases linked to foods with known protein.",
                            "ಪ್ರೋಟೀನ್ ಮಾಹಿತಿ ಇರುವ ಆಹಾರಗಳಿಗೆ ಲಿಂಕ್ ಮಾಡಿದ ಖರೀದಿಗಳಿಂದ ಲೆಕ್ಕಹಾಕಲಾಗಿದೆ.",
                            "प्रोटीन मान वाले खाद्य पदार्थों से जुड़ी किराना खरीद से गणना की गई।"
                          )}
                        </p>
                        <ul className="mt-3 divide-y divide-[var(--border-subtle)] text-xs">
                          {valueInsights.proteinValueRanking.map((pv) => (
                            <li
                              key={pv.itemName}
                              className="flex items-center justify-between gap-2 py-2"
                            >
                              <div className="min-w-0">
                                <div className="truncate font-semibold text-[var(--text-primary)]">
                                  {pv.itemName}
                                </div>
                                <div className="text-[11px] text-[var(--text-muted)]">
                                  ₹{pv.amountInr} · {pv.note} (~{pv.estimatedTotalProteinG} g P)
                                </div>
                              </div>
                              <div className="shrink-0 text-right">
                                <div className="font-metric font-semibold text-[var(--accent-ink)]">
                                  ₹{pv.inrPer10gProtein} / 10g P
                                </div>
                                <div className="font-metric text-[11px] text-[var(--text-muted)]">
                                  {pv.proteinPer100Inr}g P / ₹100
                                </div>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </Card>
                    )}

                    {valueInsights.priceHistory.length > 0 && (
                      <Card>
                        <h2 className="text-base font-semibold">
                          {tr("Item price history", "ಪದಾರ್ಥದ ಬೆಲೆ ಇತಿಹಾಸ", "आइटम मूल्य इतिहास")}
                        </h2>
                        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                          {tr(
                            "Latest price vs. your previous purchase for recurring staples.",
                            "ನಿಯಮಿತ ಪದಾರ್ಥಗಳ ಇತ್ತೀಚಿನ ಬೆಲೆ ಮತ್ತು ಹಿಂದಿನ ಖರೀದಿಯ ಹೋಲಿಕೆ.",
                            "नियमित वस्तुओं के लिए नवीनतम कीमत बनाम पिछली खरीद।"
                          )}
                        </p>
                        <ul className="mt-3 divide-y divide-[var(--border-subtle)] text-xs">
                          {valueInsights.priceHistory.slice(0, 6).map((item) => (
                            <li
                              key={item.itemKey}
                              className="flex items-center justify-between gap-2 py-2"
                            >
                              <div className="min-w-0">
                                <div className="truncate font-semibold text-[var(--text-primary)]">
                                  {item.itemName}
                                </div>
                                <div className="text-[11px] text-[var(--text-muted)]">
                                  {item.purchaseCount} purchase
                                  {item.purchaseCount === 1 ? "" : "s"} · last {item.latestDate}
                                </div>
                              </div>
                              <div className="shrink-0 text-right">
                                <div className="font-metric font-semibold">
                                  ₹{item.latestAmountInr}
                                </div>
                                {item.pctChange !== null ? (
                                  <div
                                    className={`font-metric text-[11px] ${
                                      item.pctChange > 0
                                        ? "text-[var(--secondary-ink)]"
                                        : item.pctChange < 0
                                          ? "text-[var(--accent-ink)]"
                                          : "text-[var(--text-muted)]"
                                    }`}
                                  >
                                    {item.pctChange > 0 ? `+${item.pctChange}%` : `${item.pctChange}%`} vs prev
                                  </div>
                                ) : (
                                  <div className="text-[11px] text-[var(--text-muted)]">
                                    Avg ₹{item.avgAmountInr}
                                  </div>
                                )}
                              </div>
                            </li>
                          ))}
                        </ul>
                      </Card>
                    )}
                  </div>
                )}
            </>
          )}
        </div>
      )}

      {/* ── Sheets ── */}
      <Sheet
        open={itemSheetOpen}
        onClose={() => {
          setItemSheetOpen(false);
          setEditingItem(null);
        }}
        title={editingItem ? `Edit ${editingItem.name}` : "Add stock item"}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                setItemSheetOpen(false);
                setEditingItem(null);
              }}
            >
              Cancel
            </Button>
            <Button onClick={() => void handleSaveInventoryItem()} disabled={savingItem}>
              {savingItem ? "Saving…" : editingItem ? "Update item" : "Save item"}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {itemFormError && (
            <p
              role="alert"
              className="rounded-[var(--radius-control)] border border-[var(--danger)]/35 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]"
            >
              {itemFormError}
            </p>
          )}
          <TextField
            id="inv-name"
            label="Item name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g. Rolled Oats"
          />
          <div className="grid grid-cols-2 gap-3">
            <SelectField
              id="inv-cat"
              label="Category"
              value={newCat}
              onChange={(e) => setNewCat(e.target.value as FoodCategory)}
            >
              {FOOD_CAT_OPTIONS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </SelectField>
            <SelectField
              id="inv-unit"
              label="Unit"
              value={
                PANTRY_UNIT_OPTIONS.some((u) => u.value === newUnit) ? newUnit : PANTRY_UNIT_OPTIONS[0]!.value
              }
              onChange={(e) => setNewUnit(e.target.value)}
            >
              {PANTRY_UNIT_OPTIONS.map((u) => (
                <option key={u.value} value={u.value}>
                  {u.label}
                </option>
              ))}
              {!PANTRY_UNIT_OPTIONS.some((u) => u.value === newUnit) && newUnit.trim() && (
                <option value={newUnit}>{newUnit}</option>
              )}
            </SelectField>
          </div>
          <div className="space-y-2">
            <TextField
              id="inv-food-filter"
              label="Filter foods to link"
              optional
              value={foodSearch}
              onChange={(e) => setFoodSearch(e.target.value)}
              placeholder="Search food name..."
            />
            <SelectField
              id="inv-food"
              label="Link to Food"
              optional
              value={newFoodId}
              onChange={(e) => {
                const nextId = e.target.value;
                setNewFoodId(nextId);
                const matched = foods.find((f) => f.id === nextId);
                if (matched) {
                  setNewUnit(matched.basis === "ML" ? "ml" : "g");
                  if (!newName.trim()) setNewName(matched.name);
                }
              }}
            >
              <option value="">None</option>
              {filteredFoods.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.basis.toLowerCase()})
                </option>
              ))}
            </SelectField>
          </div>
          {newFoodId && (
            <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={newAutoDeduct}
                onChange={(e) => setNewAutoDeduct(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              Auto-deduct when logging matching meal items
            </label>
          )}
          <div className={`grid gap-3 ${editingItem ? "grid-cols-1" : "grid-cols-2"}`}>
            {!editingItem && (
              <NumberField
                id="inv-init"
                label="Initial stock"
                unit={newUnit}
                optional
                placeholder="e.g. 500"
                value={newInitQty}
                onValueChange={setNewInitQty}
              />
            )}
            <NumberField
              id="inv-thresh"
              label="Low-stock alert at"
              unit={newUnit}
              optional
              placeholder="e.g. 150"
              value={newThreshold}
              onValueChange={setNewThreshold}
            />
          </div>
          {!editingItem && (
            <div>
              <label htmlFor="inv-exp" className="block text-sm font-medium">
                Expiry date (optional)
              </label>
              <input
                id="inv-exp"
                type="date"
                value={newInitExpiry}
                onChange={(e) => setNewInitExpiry(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
              />
            </div>
          )}
        </div>
      </Sheet>

      <Sheet
        open={Boolean(ledgerTarget)}
        onClose={() => setLedgerTarget(null)}
        title={ledgerTarget ? `${ledgerTarget.name} · Stock change` : "Stock change"}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setLedgerTarget(null)}>
              Cancel
            </Button>
            <Button onClick={() => void handleSaveLedger()} disabled={savingLedger}>
              {savingLedger ? "Saving…" : "Record"}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {ledgerFormError && (
            <p
              role="alert"
              className="rounded-[var(--radius-control)] border border-[var(--danger)]/35 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]"
            >
              {ledgerFormError}
            </p>
          )}
          <SelectField
            id="led-type"
            label="Entry type"
            value={ledgerType}
            onChange={(e) => setLedgerType(e.target.value as InventoryLedgerEntryType)}
          >
            {(Object.keys(LEDGER_TYPE_LABELS) as InventoryLedgerEntryType[]).map((t) => (
              <option key={t} value={t}>
                {LEDGER_TYPE_LABELS[t]}
              </option>
            ))}
          </SelectField>
          <NumberField
            id="led-qty"
            label={`Quantity (${ledgerTarget?.unit ?? ""})`}
            value={ledgerQty}
            onValueChange={setLedgerQty}
          />
          {ledgerType === "PURCHASE" && (
            <div>
              <label htmlFor="led-exp" className="block text-sm font-medium">
                Expiry date (optional)
              </label>
              <input
                id="led-exp"
                type="date"
                value={ledgerExpiry}
                onChange={(e) => setLedgerExpiry(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
              />
            </div>
          )}
          <TextField
            id="led-notes"
            label="Notes"
            optional
            value={ledgerNotes}
            onChange={(e) => setLedgerNotes(e.target.value)}
          />
        </div>
      </Sheet>

      <Sheet
        open={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        title={historyTarget ? `${historyTarget.name} · Ledger` : "Ledger"}
      >
        {ledgerHistory.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">No ledger entries yet.</p>
        ) : (
          <ul className="divide-y divide-[var(--border-subtle)] text-xs">
            {ledgerHistory.map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-2 py-2">
                <div>
                  <span className="font-medium">{LEDGER_TYPE_LABELS[h.entryType]}</span>
                  <span className="ml-2 text-[var(--text-secondary)]">{h.logDate}</span>
                </div>
                <span className="font-semibold">
                  {h.quantityDelta > 0 ? `+${h.quantityDelta}` : h.quantityDelta} {h.unit}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Sheet>

      <Sheet
        open={grocerySheetOpen}
        onClose={() => {
          setGrocerySheetOpen(false);
          setEditingGrocery(null);
        }}
        title={editingGrocery ? `Edit ${editingGrocery.name}` : "Add grocery item"}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                setGrocerySheetOpen(false);
                setEditingGrocery(null);
              }}
            >
              Cancel
            </Button>
            <Button onClick={() => void handleSaveGrocery()} disabled={savingGrocery}>
              {savingGrocery ? "Saving…" : editingGrocery ? "Update" : "Add"}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {groceryFormError && (
            <p
              role="alert"
              className="rounded-[var(--radius-control)] border border-[var(--danger)]/35 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]"
            >
              {groceryFormError}
            </p>
          )}
          <TextField
            id="g-name"
            label="Item name"
            value={gName}
            onChange={(e) => setGName(e.target.value)}
            placeholder="e.g. Paneer"
          />
          <SelectField
            id="g-cat"
            label="Category"
            value={gCat}
            onChange={(e) => setGCat(e.target.value as FoodCategory)}
          >
            {FOOD_CAT_OPTIONS.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </SelectField>
          <div className="grid grid-cols-2 gap-3">
            <NumberField
              id="g-qty"
              label="Quantity"
              unit={gUnit}
              placeholder="e.g. 500"
              value={gQty}
              onValueChange={setGQty}
            />
            <SelectField
              id="g-unit"
              label="Unit"
              value={
                PANTRY_UNIT_OPTIONS.some((u) => u.value === gUnit) ? gUnit : PANTRY_UNIT_OPTIONS[0]!.value
              }
              onChange={(e) => setGUnit(e.target.value)}
            >
              {PANTRY_UNIT_OPTIONS.map((u) => (
                <option key={u.value} value={u.value}>
                  {u.label}
                </option>
              ))}
              {!PANTRY_UNIT_OPTIONS.some((u) => u.value === gUnit) && gUnit.trim() && (
                <option value={gUnit}>{gUnit}</option>
              )}
            </SelectField>
          </div>
          <NumberField
            id="g-est"
            label="Estimated cost"
            unit="₹"
            optional
            placeholder="e.g. 120"
            value={gEstCost}
            onValueChange={setGEstCost}
          />
        </div>
      </Sheet>

      <Sheet
        open={Boolean(purchaseTarget)}
        onClose={() => setPurchaseTarget(null)}
        title={purchaseTarget ? `Mark purchased: ${purchaseTarget.name}` : "Mark purchased"}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPurchaseTarget(null)}>
              Cancel
            </Button>
            <Button onClick={() => void handleConfirmPurchase()} disabled={savingPurchase}>
              {savingPurchase ? "Saving…" : "Confirm purchase"}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {purchaseFormError && (
            <p
              role="alert"
              className="rounded-[var(--radius-control)] border border-[var(--danger)]/35 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]"
            >
              {purchaseFormError}
            </p>
          )}
          <NumberField
            id="p-qty"
            label="Actual quantity"
            unit={purchaseTarget?.unit ?? ""}
            value={pQty}
            onValueChange={setPQty}
          />
          <div>
            <label htmlFor="p-exp" className="block text-sm font-medium">
              Expiry date (optional)
            </label>
            <input
              id="p-exp"
              type="date"
              value={pExpiry}
              onChange={(e) => setPExpiry(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
            />
          </div>
          <NumberField
            id="p-amt"
            label="Amount paid"
            unit="₹"
            optional
            placeholder="e.g. 150"
            value={pAmountInr}
            onValueChange={setPAmountInr}
          />
          <SelectField
            id="p-cat"
            label="Expense category"
            value={pExpCat}
            onChange={(e) => setPExpCat(e.target.value as ExpenseCategory)}
          >
            {(Object.keys(EXPENSE_CATEGORY_LABELS) as ExpenseCategory[]).map((c) => (
              <option key={c} value={c}>
                {EXPENSE_CATEGORY_LABELS[c]}
              </option>
            ))}
          </SelectField>
          <TextField
            id="p-vendor"
            label="Vendor"
            optional
            value={pVendor}
            onChange={(e) => setPVendor(e.target.value)}
          />
        </div>
      </Sheet>

      <Sheet
        open={expSheetOpen}
        onClose={() => {
          setExpSheetOpen(false);
          setEditingExpense(null);
        }}
        title={editingExpense ? "Edit food expense" : "Log food expense"}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                setExpSheetOpen(false);
                setEditingExpense(null);
              }}
            >
              Cancel
            </Button>
            <Button onClick={() => void handleSaveExpense()} disabled={savingExp}>
              {savingExp ? "Saving…" : editingExpense ? "Update expense" : "Save expense"}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {expFormError && (
            <p
              role="alert"
              className="rounded-[var(--radius-control)] border border-[var(--danger)]/35 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]"
            >
              {expFormError}
            </p>
          )}
          <TextField
            id="exp-item"
            label="Item / description"
            value={expItemName}
            onChange={(e) => setExpItemName(e.target.value)}
            placeholder="e.g. Milk & curd"
          />
          <div className="grid grid-cols-2 gap-3">
            <NumberField
              id="exp-amt"
              label="Amount"
              unit="₹"
              placeholder="e.g. 250"
              value={expAmount}
              onValueChange={setExpAmount}
            />
            <SelectField
              id="exp-cat"
              label="Category"
              value={expCat}
              onChange={(e) => setExpCat(e.target.value as ExpenseCategory)}
            >
              {(Object.keys(EXPENSE_CATEGORY_LABELS) as ExpenseCategory[]).map((c) => (
                <option key={c} value={c}>
                  {EXPENSE_CATEGORY_LABELS[c]}
                </option>
              ))}
            </SelectField>
          </div>
          <div>
            <label htmlFor="exp-date" className="block text-sm font-medium">
              Date
            </label>
            <input
              id="exp-date"
              type="date"
              value={expDate}
              max={todayIsoLocal()}
              onChange={(e) => setExpDate(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
            />
          </div>
          <TextField
            id="exp-vendor"
            label="Vendor"
            optional
            value={expVendor}
            onChange={(e) => setExpVendor(e.target.value)}
          />
        </div>
      </Sheet>

      <ConfirmSheet
        open={Boolean(pendingDelete)}
        onClose={() => {
          setPendingDelete(null);
          setDeleteError(null);
        }}
        onConfirm={() => void handleConfirmDelete()}
        title={pendingDelete?.title ?? "Delete item?"}
        description={pendingDelete?.description ?? ""}
        busy={deletingItem}
        error={deleteError}
      />
    </div>
  );
}

export default PantryPage;
