import { AlertTriangle, Check, History, Package, Plus, ShoppingCart, Trash2, Wallet } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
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
  LEDGER_TYPE_LABELS,
  purchaseGroceryItem,
  type ExpenseCategory,
  type ExpensesMonthResponse,
  type FoodCategory,
  type FoodListItem,
  type GroceryListItemRecord,
  type InventoryItemRecord,
  type InventoryLedgerEntryType,
  type InventoryLedgerRecord,
} from "../lib/api";
import { parseDecimalInput } from "../lib/format";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  NumberField,
  ProgressBar,
  SelectField,
  Sheet,
  Skeleton,
  TextField,
} from "../components/ui";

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

export function PantryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get("tab") as PantryTab) || "stock";
  const [tab, setTab] = useState<PantryTab>(
    ["stock", "grocery", "expenses"].includes(initialTab) ? initialTab : "stock"
  );

  function selectTab(next: PantryTab) {
    setTab(next);
    setSearchParams({ tab: next }, { replace: true });
  }

  // ── Stock state ──
  const [items, setItems] = useState<InventoryItemRecord[]>([]);
  const [stockLoading, setStockLoading] = useState(true);
  const [stockError, setStockError] = useState<string | null>(null);
  const [foods, setFoods] = useState<FoodListItem[]>([]);

  // Add item sheet
  const [addItemOpen, setAddItemOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCat, setNewCat] = useState<FoodCategory>("PROTEIN");
  const [newUnit, setNewUnit] = useState("g");
  const [newFoodId, setNewFoodId] = useState("");
  const [newThreshold, setNewThreshold] = useState("");
  const [newAutoDeduct, setNewAutoDeduct] = useState(false);
  const [newInitQty, setNewInitQty] = useState("");
  const [newInitExpiry, setNewInitExpiry] = useState("");
  const [savingItem, setSavingItem] = useState(false);

  // Stock action sheet (Purchase / Consume / Adjust / Waste)
  const [ledgerTarget, setLedgerTarget] = useState<InventoryItemRecord | null>(null);
  const [ledgerType, setLedgerType] = useState<InventoryLedgerEntryType>("PURCHASE");
  const [ledgerQty, setLedgerQty] = useState("");
  const [ledgerExpiry, setLedgerExpiry] = useState("");
  const [ledgerNotes, setLedgerNotes] = useState("");
  const [savingLedger, setSavingLedger] = useState(false);

  // Ledger history sheet
  const [historyTarget, setHistoryTarget] = useState<InventoryItemRecord | null>(null);
  const [ledgerHistory, setLedgerHistory] = useState<InventoryLedgerRecord[]>([]);

  // ── Grocery state ──
  const [groceries, setGroceries] = useState<GroceryListItemRecord[]>([]);
  const [groceryLoading, setGroceryLoading] = useState(true);
  const [groceryError, setGroceryError] = useState<string | null>(null);
  const [addGroceryOpen, setAddGroceryOpen] = useState(false);
  const [gName, setGName] = useState("");
  const [gCat, setGCat] = useState<FoodCategory>("GROCERIES" as unknown as FoodCategory);
  const [gQty, setGQty] = useState("1");
  const [gUnit, setGUnit] = useState("pack");
  const [gEstCost, setGEstCost] = useState("");
  const [savingGrocery, setSavingGrocery] = useState(false);

  // Purchase grocery sheet
  const [purchaseTarget, setPurchaseTarget] = useState<GroceryListItemRecord | null>(null);
  const [pQty, setPQty] = useState("");
  const [pExpiry, setPExpiry] = useState("");
  const [pAmountInr, setPAmountInr] = useState("");
  const [pExpCat, setPExpCat] = useState<ExpenseCategory>("GROCERIES");
  const [pVendor, setPVendor] = useState("");
  const [savingPurchase, setSavingPurchase] = useState(false);

  // ── Expenses state ──
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [expensesData, setExpensesData] = useState<ExpensesMonthResponse | null>(null);
  const [expLoading, setExpLoading] = useState(true);
  const [expError, setExpError] = useState<string | null>(null);
  const [addExpOpen, setAddExpOpen] = useState(false);
  const [expItemName, setExpItemName] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [expCat, setExpCat] = useState<ExpenseCategory>("GROCERIES");
  const [expVendor, setExpVendor] = useState("");
  const [savingExp, setSavingExp] = useState(false);

  const loadStock = useCallback(async () => {
    setStockLoading(true);
    setStockError(null);
    try {
      const [invRes, fRes] = await Promise.all([
        fetchInventory(),
        fetchFoods({ limit: 80 }).catch(() => ({ foods: [] })),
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
      const res = await fetchExpenses(month);
      setExpensesData(res);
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

  async function handleCreateInventoryItem() {
    setStockError(null);
    if (!newName.trim()) {
      setStockError("Item name is required.");
      return;
    }
    const threshold = newThreshold.trim() ? parseDecimalInput(newThreshold) : null;
    const initQty = newInitQty.trim() ? parseDecimalInput(newInitQty) : undefined;
    if (threshold !== null && (Number.isNaN(threshold) || threshold < 0)) {
      setStockError("Invalid low-stock threshold.");
      return;
    }
    if (initQty !== undefined && (initQty === null || Number.isNaN(initQty) || initQty <= 0)) {
      setStockError("Initial quantity must be positive.");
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
      setAddItemOpen(false);
      setNewName("");
      setNewFoodId("");
      setNewThreshold("");
      setNewAutoDeduct(false);
      setNewInitQty("");
      setNewInitExpiry("");
      await loadStock();
    } catch (err) {
      setStockError(err instanceof Error ? err.message : "Could not add item");
    } finally {
      setSavingItem(false);
    }
  }

  async function handleSaveLedger() {
    if (!ledgerTarget) return;
    setStockError(null);
    const qty = parseDecimalInput(ledgerQty);
    if (qty === null || Number.isNaN(qty) || qty === 0) {
      setStockError("Enter a valid non-zero quantity.");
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
      setStockError(err instanceof Error ? err.message : "Could not update stock");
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

  async function handleCreateGrocery() {
    setGroceryError(null);
    const qty = parseDecimalInput(gQty);
    if (!gName.trim() || qty === null || Number.isNaN(qty) || qty <= 0) {
      setGroceryError("Enter a name and positive quantity.");
      return;
    }
    const est = gEstCost.trim() ? parseDecimalInput(gEstCost) : null;
    setSavingGrocery(true);
    try {
      await createGroceryItem({
        name: gName.trim(),
        category: FOOD_CAT_OPTIONS.some((c) => c.value === gCat) ? gCat : "OTHER",
        quantity: qty,
        unit: gUnit.trim() || "g",
        estimatedCostInr: est,
        clientRequestId: crypto.randomUUID(),
      });
      setAddGroceryOpen(false);
      setGName("");
      setGQty("1");
      setGEstCost("");
      await loadGroceries();
    } catch (err) {
      setGroceryError(err instanceof Error ? err.message : "Could not add grocery item");
    } finally {
      setSavingGrocery(false);
    }
  }

  async function handleConfirmPurchase() {
    if (!purchaseTarget) return;
    setGroceryError(null);
    const qty = pQty.trim() ? parseDecimalInput(pQty) : purchaseTarget.quantity;
    if (qty === null || Number.isNaN(qty) || qty <= 0) {
      setGroceryError("Enter a valid positive quantity.");
      return;
    }
    const amt = pAmountInr.trim() ? parseDecimalInput(pAmountInr) : null;
    if (amt !== null && (Number.isNaN(amt) || amt <= 0)) {
      setGroceryError("Price must be positive.");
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
      setGroceryError(err instanceof Error ? err.message : "Could not complete purchase");
    } finally {
      setSavingPurchase(false);
    }
  }

  async function handleCreateExpense() {
    setExpError(null);
    const amt = parseDecimalInput(expAmount);
    if (!expItemName.trim() || amt === null || Number.isNaN(amt) || amt <= 0) {
      setExpError("Enter an item name and positive INR amount.");
      return;
    }
    setSavingExp(true);
    try {
      await createExpense({
        amountInr: amt,
        category: expCat,
        itemName: expItemName.trim(),
        vendor: expVendor.trim() || null,
        clientRequestId: crypto.randomUUID(),
      });
      setAddExpOpen(false);
      setExpItemName("");
      setExpAmount("");
      setExpVendor("");
      await loadExpenses();
    } catch (err) {
      setExpError(err instanceof Error ? err.message : "Could not log expense");
    } finally {
      setSavingExp(false);
    }
  }

  const pendingGroceries = groceries.filter((g) => g.status === "PENDING");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Pantry &amp; Budget</h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Track food stock, grocery list, and monthly food expenses.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Pantry sections">
        {(
          [
            { id: "stock", label: "Stock", icon: Package },
            { id: "grocery", label: "Grocery List", icon: ShoppingCart },
            { id: "expenses", label: "Expenses", icon: Wallet },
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
            <Button onClick={() => setAddItemOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add stock item
            </Button>
          </div>

          {stockError && <p role="alert" className="text-sm text-[var(--danger)]">{stockError}</p>}

          {stockLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : items.length === 0 ? (
            <EmptyState
              title="No pantry items yet"
              description="Add staples like oats, paneer, eggs, or milk to track stock and predicted run-out dates."
            />
          ) : (
            <div className="space-y-3">
              {items.map((item) => (
                <Card key={item.id}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-semibold">{item.name}</span>
                        {item.alerts.expired && <Badge tone="amber">Expired</Badge>}
                        {!item.alerts.expired && item.alerts.expiringSoon && (
                          <Badge tone="amber">Expiring soon</Badge>
                        )}
                        {item.alerts.lowStock && <Badge tone="amber">Low stock</Badge>}
                      </div>
                      <div className="mt-1 text-sm font-medium text-[var(--accent-ink)]">
                        {item.currentStock} {item.unit} in stock
                      </div>
                      {item.depletionEstimate && (
                        <p className="text-xs text-[var(--text-secondary)]">
                          approx. {item.depletionEstimate.estimatedDaysLeft} days left (est. run-out{" "}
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
                        }}
                      >
                        + Purchase
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setLedgerTarget(item);
                          setLedgerType("CONSUMPTION");
                          setLedgerQty("");
                        }}
                      >
                        - Consume
                      </Button>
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
                        onClick={() => void deleteInventoryItem(item.id).then(loadStock)}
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
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void addLowStockToGroceryList().then(loadGroceries)}
            >
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              Add low-stock items
            </Button>
            <Button onClick={() => setAddGroceryOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add item
            </Button>
          </div>

          {groceryError && (
            <p role="alert" className="text-sm text-[var(--danger)]">{groceryError}</p>
          )}

          {groceryLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : pendingGroceries.length === 0 ? (
            <EmptyState
              title="Grocery list is empty"
              description="Add items to buy or pull in low-stock items from your pantry."
            />
          ) : (
            <Card>
              <ul className="divide-y divide-[var(--border-subtle)]">
                {pendingGroceries.map((g) => (
                  <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <div className="text-sm font-semibold">{g.name}</div>
                      <div className="text-xs text-[var(--text-secondary)]">
                        {g.quantity} {g.unit}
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
                        }}
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Mark purchased
                      </Button>
                      <button
                        type="button"
                        onClick={() => void deleteGroceryItem(g.id).then(loadGroceries)}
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
              aria-label="Select month"
              className="min-h-[44px] rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
            />
            <Button onClick={() => setAddExpOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Log expense
            </Button>
          </div>

          {expError && <p role="alert" className="text-sm text-[var(--danger)]">{expError}</p>}

          {expLoading || !expensesData ? (
            <Skeleton className="h-44 w-full" />
          ) : (
            <>
              <Card>
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-base font-semibold">Monthly spend ({expensesData.month})</h2>
                  <span className="text-lg font-semibold">
                    ₹{expensesData.summary.totalSpentInr}
                  </span>
                </div>
                {expensesData.summary.monthlyBudgetInr !== null && (
                  <div className="mt-3 space-y-1.5">
                    <div className="flex justify-between text-xs text-[var(--text-secondary)]">
                      <span>Budget: ₹{expensesData.summary.monthlyBudgetInr}</span>
                      <span>
                        {expensesData.summary.remainingInr! >= 0
                          ? `₹${expensesData.summary.remainingInr} remaining`
                          : `₹${Math.abs(expensesData.summary.remainingInr!)} over budget`}
                      </span>
                    </div>
                    <ProgressBar
                      value={expensesData.summary.totalSpentInr}
                      max={expensesData.summary.monthlyBudgetInr}
                      label="Monthly food budget"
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
                  <h2 className="mb-2 text-base font-semibold">Transactions</h2>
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
                        <div className="flex items-center gap-2">
                          <span className="font-semibold">₹{e.amountInr}</span>
                          <button
                            type="button"
                            onClick={() => void deleteExpense(e.id).then(loadExpenses)}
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
            </>
          )}
        </div>
      )}

      {/* ── Sheets ── */}
      <Sheet
        open={addItemOpen}
        onClose={() => setAddItemOpen(false)}
        title="Add stock item"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAddItemOpen(false)}>Cancel</Button>
            <Button onClick={() => void handleCreateInventoryItem()} disabled={savingItem}>
              {savingItem ? "Saving..." : "Save item"}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <TextField id="inv-name" label="Item name" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Rolled Oats" />
          <div className="grid grid-cols-2 gap-3">
            <SelectField id="inv-cat" label="Category" value={newCat} onChange={(e) => setNewCat(e.target.value as FoodCategory)}>
              {FOOD_CAT_OPTIONS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </SelectField>
            <TextField id="inv-unit" label="Unit" value={newUnit} onChange={(e) => setNewUnit(e.target.value)} placeholder="g, ml, pcs" />
          </div>
          <SelectField id="inv-food" label="Link to Food (optional)" value={newFoodId} onChange={(e) => setNewFoodId(e.target.value)}>
            <option value="">None</option>
            {foods.map((f) => <option key={f.id} value={f.id}>{f.name} ({f.basis.toLowerCase()})</option>)}
          </SelectField>
          {newFoodId && (
            <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input type="checkbox" checked={newAutoDeduct} onChange={(e) => setNewAutoDeduct(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
              Auto-deduct when logging matching meal items
            </label>
          )}
          <div className="grid grid-cols-2 gap-3">
            <NumberField id="inv-init" label="Initial stock" optional value={newInitQty} onValueChange={setNewInitQty} />
            <NumberField id="inv-thresh" label="Low-stock alert at" optional value={newThreshold} onValueChange={setNewThreshold} />
          </div>
          <div>
            <label htmlFor="inv-exp" className="block text-sm font-medium">Expiry date (optional)</label>
            <input id="inv-exp" type="date" value={newInitExpiry} onChange={(e) => setNewInitExpiry(e.target.value)} className="mt-1.5 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm" />
          </div>
        </div>
      </Sheet>

      <Sheet
        open={Boolean(ledgerTarget)}
        onClose={() => setLedgerTarget(null)}
        title={ledgerTarget ? `${ledgerTarget.name} · Stock change` : "Stock change"}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setLedgerTarget(null)}>Cancel</Button>
            <Button onClick={() => void handleSaveLedger()} disabled={savingLedger}>
              {savingLedger ? "Saving..." : "Record"}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <SelectField id="led-type" label="Entry type" value={ledgerType} onChange={(e) => setLedgerType(e.target.value as InventoryLedgerEntryType)}>
            {(Object.keys(LEDGER_TYPE_LABELS) as InventoryLedgerEntryType[]).map((t) => (
              <option key={t} value={t}>{LEDGER_TYPE_LABELS[t]}</option>
            ))}
          </SelectField>
          <NumberField id="led-qty" label={`Quantity (${ledgerTarget?.unit ?? ""})`} value={ledgerQty} onValueChange={setLedgerQty} />
          {ledgerType === "PURCHASE" && (
            <div>
              <label htmlFor="led-exp" className="block text-sm font-medium">Expiry date (optional)</label>
              <input id="led-exp" type="date" value={ledgerExpiry} onChange={(e) => setLedgerExpiry(e.target.value)} className="mt-1.5 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm" />
            </div>
          )}
          <TextField id="led-notes" label="Notes" optional value={ledgerNotes} onChange={(e) => setLedgerNotes(e.target.value)} />
        </div>
      </Sheet>

      <Sheet open={Boolean(historyTarget)} onClose={() => setHistoryTarget(null)} title={historyTarget ? `${historyTarget.name} · Ledger` : "Ledger"}>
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
        open={addGroceryOpen}
        onClose={() => setAddGroceryOpen(false)}
        title="Add grocery item"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAddGroceryOpen(false)}>Cancel</Button>
            <Button onClick={() => void handleCreateGrocery()} disabled={savingGrocery}>
              {savingGrocery ? "Adding..." : "Add"}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <TextField id="g-name" label="Item name" value={gName} onChange={(e) => setGName(e.target.value)} placeholder="e.g. Paneer" />
          <div className="grid grid-cols-2 gap-3">
            <NumberField id="g-qty" label="Quantity" value={gQty} onValueChange={setGQty} />
            <TextField id="g-unit" label="Unit" value={gUnit} onChange={(e) => setGUnit(e.target.value)} />
          </div>
          <NumberField id="g-est" label="Estimated cost (INR)" optional value={gEstCost} onValueChange={setGEstCost} />
        </div>
      </Sheet>

      <Sheet
        open={Boolean(purchaseTarget)}
        onClose={() => setPurchaseTarget(null)}
        title={purchaseTarget ? `Mark purchased: ${purchaseTarget.name}` : "Mark purchased"}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPurchaseTarget(null)}>Cancel</Button>
            <Button onClick={() => void handleConfirmPurchase()} disabled={savingPurchase}>
              {savingPurchase ? "Saving..." : "Confirm purchase"}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <NumberField id="p-qty" label={`Actual quantity (${purchaseTarget?.unit ?? ""})`} value={pQty} onValueChange={setPQty} />
          <div>
            <label htmlFor="p-exp" className="block text-sm font-medium">Expiry date (optional)</label>
            <input id="p-exp" type="date" value={pExpiry} onChange={(e) => setPExpiry(e.target.value)} className="mt-1.5 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm" />
          </div>
          <NumberField id="p-amt" label="Amount paid (INR)" optional value={pAmountInr} onValueChange={setPAmountInr} />
          <SelectField id="p-cat" label="Expense category" value={pExpCat} onChange={(e) => setPExpCat(e.target.value as ExpenseCategory)}>
            {(Object.keys(EXPENSE_CATEGORY_LABELS) as ExpenseCategory[]).map((c) => (
              <option key={c} value={c}>{EXPENSE_CATEGORY_LABELS[c]}</option>
            ))}
          </SelectField>
          <TextField id="p-vendor" label="Vendor" optional value={pVendor} onChange={(e) => setPVendor(e.target.value)} />
        </div>
      </Sheet>

      <Sheet
        open={addExpOpen}
        onClose={() => setAddExpOpen(false)}
        title="Log food expense"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAddExpOpen(false)}>Cancel</Button>
            <Button onClick={() => void handleCreateExpense()} disabled={savingExp}>
              {savingExp ? "Saving..." : "Save expense"}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <TextField id="exp-item" label="Item / description" value={expItemName} onChange={(e) => setExpItemName(e.target.value)} placeholder="e.g. Milk & curd" />
          <div className="grid grid-cols-2 gap-3">
            <NumberField id="exp-amt" label="Amount (INR)" value={expAmount} onValueChange={setExpAmount} />
            <SelectField id="exp-cat" label="Category" value={expCat} onChange={(e) => setExpCat(e.target.value as ExpenseCategory)}>
              {(Object.keys(EXPENSE_CATEGORY_LABELS) as ExpenseCategory[]).map((c) => (
                <option key={c} value={c}>{EXPENSE_CATEGORY_LABELS[c]}</option>
              ))}
            </SelectField>
          </div>
          <TextField id="exp-vendor" label="Vendor" optional value={expVendor} onChange={(e) => setExpVendor(e.target.value)} />
        </div>
      </Sheet>
    </div>
  );
}

export default PantryPage;
