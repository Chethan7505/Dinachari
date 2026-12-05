import { Camera, CameraOff, Check, ScanBarcode, Search } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  createCustomFood,
  lookupFoodBarcode,
  type BarcodeProductSuggestion,
  type FoodBasis,
  type FoodCategory,
  type FoodDietType,
  type FoodPrepType,
} from "../lib/api";
import { parseDecimalInput } from "../lib/format";
import { Button, NumberField, SelectField, Sheet, TextField } from "./ui";

interface BarcodeScanSheetProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

function getBarcodeDetectorCtor(): BarcodeDetectorCtor | null {
  if (typeof window === "undefined") return null;
  const ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  return typeof ctor === "function" ? ctor : null;
}

export function BarcodeScanSheet({ open, onClose, onSaved }: BarcodeScanSheetProps) {
  const [barcodeInput, setBarcodeInput] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [product, setProduct] = useState<BarcodeProductSuggestion | null>(null);

  // Camera scanner state
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraSupported] = useState(() => Boolean(getBarcodeDetectorCtor()));
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  // Editable confirmation fields before saving
  const [name, setName] = useState("");
  const [category, setCategory] = useState<FoodCategory>("OTHER");
  const [dietType, setDietType] = useState<FoodDietType>("VEG");
  const [prepType, setPrepType] = useState<FoodPrepType>("READY_TO_EAT");
  const [basis, setBasis] = useState<FoodBasis>("G");
  const [kcal, setKcal] = useState("");
  const [protein, setProtein] = useState("");
  const [carbs, setCarbs] = useState("");
  const [fat, setFat] = useState("");
  const [fibre, setFibre] = useState("");
  const [servingLabel, setServingLabel] = useState("1 serving");
  const [servingAmt, setServingAmt] = useState("30");
  const [saving, setSaving] = useState(false);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setError(null);
      setProduct(null);
      setBarcodeInput("");
    }
    return () => stopCamera();
  }, [open, stopCamera]);

  const performLookup = useCallback(async (rawCode: string) => {
    const cleaned = rawCode.replace(/\D/g, "");
    if (!/^\d{8,14}$/.test(cleaned)) {
      setError("Enter an 8 to 14 digit barcode (e.g. 8901491101837).");
      return;
    }
    setLookingUp(true);
    setError(null);
    setProduct(null);
    try {
      const res = await lookupFoodBarcode(cleaned);
      const p = res.product;
      setProduct(p);
      setName(p.name);
      setCategory(p.category);
      setDietType(p.dietType);
      setPrepType(p.prepType);
      setBasis(p.basis);
      setKcal(p.nutrients.kcal !== null ? String(p.nutrients.kcal) : "");
      setProtein(p.nutrients.protein !== null ? String(p.nutrients.protein) : "");
      setCarbs(p.nutrients.carbs !== null ? String(p.nutrients.carbs) : "");
      setFat(p.nutrients.fat !== null ? String(p.nutrients.fat) : "");
      setFibre(p.nutrients.fibre !== null ? String(p.nutrients.fibre) : "");
      setServingLabel(p.servingLabel);
      setServingAmt(String(p.servingAmountInBasis));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not look up barcode");
    } finally {
      setLookingUp(false);
    }
  }, []);

  async function startCamera() {
    setError(null);
    const DetectorCtor = getBarcodeDetectorCtor();
    if (!DetectorCtor || !navigator.mediaDevices?.getUserMedia) {
      setError("Live barcode camera scanning isn't supported in this browser — type the barcode digits below.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      const detector = new DetectorCtor({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] });

      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 60);

      const scanLoop = async () => {
        if (!streamRef.current || !videoRef.current) return;
        if (videoRef.current.readyState >= 2) {
          try {
            const barcodes = await detector.detect(videoRef.current);
            const first = barcodes.find((b) => b.rawValue && /^\d{8,14}$/.test(b.rawValue));
            if (first?.rawValue) {
              stopCamera();
              setBarcodeInput(first.rawValue);
              void performLookup(first.rawValue);
              return;
            }
          } catch {
            // Keep scanning next frame
          }
        }
        rafRef.current = window.requestAnimationFrame(() => {
          void scanLoop();
        });
      };

      rafRef.current = window.requestAnimationFrame(() => {
        void scanLoop();
      });
    } catch {
      stopCamera();
      setError("Camera permission was declined or unavailable. Type the barcode digits below instead.");
    }
  }

  async function handleConfirmSave() {
    setError(null);
    const kcalVal = parseDecimalInput(kcal);
    const proteinVal = parseDecimalInput(protein);
    const carbsVal = parseDecimalInput(carbs);
    const fatVal = parseDecimalInput(fat);
    const fibreVal = parseDecimalInput(fibre);
    const amtVal = parseDecimalInput(servingAmt);

    if (!name.trim()) {
      setError("Food name is required.");
      return;
    }
    if (kcalVal === null || Number.isNaN(kcalVal) || kcalVal < 0 || kcalVal > 1000) {
      setError("Confirm valid kcal per 100 (0–1000) from the package label.");
      return;
    }
    if (proteinVal === null || Number.isNaN(proteinVal) || proteinVal < 0 || proteinVal > 100) {
      setError("Confirm valid protein g per 100 (0–100) from the package label.");
      return;
    }
    if (!servingLabel.trim() || amtVal === null || Number.isNaN(amtVal) || amtVal <= 0) {
      setError("Enter a valid default serving label and size.");
      return;
    }

    setSaving(true);
    try {
      await createCustomFood({
        name: name.trim(),
        category,
        dietType,
        prepType,
        basis,
        reference: product?.reference ?? `Barcode ${barcodeInput.trim()} (user confirmed)`,
        confidence: "LABEL",
        nutrients: {
          kcal: kcalVal,
          protein: proteinVal,
          carbs: carbsVal !== null && !Number.isNaN(carbsVal) ? carbsVal : null,
          fat: fatVal !== null && !Number.isNaN(fatVal) ? fatVal : null,
          fibre: fibreVal !== null && !Number.isNaN(fibreVal) ? fibreVal : null,
        },
        servings: [{ label: servingLabel.trim(), amountInBasis: amtVal, isDefault: true }],
      });
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save packaged food");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Scan Packaged Food Barcode">
      <div className="max-h-[75dvh] space-y-4 overflow-y-auto pr-1 text-sm">
        <p className="text-xs text-[var(--text-secondary)]">
          Scan with your phone camera or enter the 8–14 digit barcode printed on Indian packaged
          foods. Always verify values against the packet label before saving.
        </p>

        {/* Camera controls */}
        <div className="flex flex-wrap items-center gap-2">
          {cameraActive ? (
            <Button size="sm" variant="secondary" onClick={stopCamera}>
              <CameraOff className="h-4 w-4" aria-hidden="true" />
              Stop camera
            </Button>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void startCamera()}
              disabled={!cameraSupported}
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              {cameraSupported ? "Scan with camera" : "Camera scan (Android Chrome)"}
            </Button>
          )}
          <span className="text-[11px] text-[var(--text-muted)]">
            Free lookup · Open Food Facts (ODbL)
          </span>
        </div>

        {cameraActive && (
          <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-strong)] bg-black">
            <video
              ref={videoRef}
              muted
              playsInline
              className="h-48 w-full object-cover"
            />
          </div>
        )}

        {/* Manual barcode lookup */}
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <TextField
              id="barcode-digits-input"
              label="Barcode number"
              placeholder="e.g. 8901491101837"
              value={barcodeInput}
              onChange={(e) => setBarcodeInput(e.target.value)}
            />
          </div>
          <Button
            size="sm"
            onClick={() => void performLookup(barcodeInput)}
            disabled={lookingUp}
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            {lookingUp ? "Searching…" : "Look up"}
          </Button>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-[var(--radius-control)] border border-[var(--danger)]/35 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]"
          >
            {error}
          </p>
        )}

        {/* Confirmation review form */}
        {product && (
          <div className="space-y-3 rounded-[var(--radius-card)] border border-[var(--accent)]/35 bg-[var(--bg-surface)] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-ink)]">
                <ScanBarcode className="h-4 w-4" aria-hidden="true" />
                Review &amp; confirm before saving
              </div>
              <span className="text-[11px] text-[var(--text-muted)]">
                Data via {product.attribution}
              </span>
            </div>

            <TextField
              id="bc-name"
              label="Product name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />

            <div className="grid grid-cols-2 gap-2.5">
              <SelectField
                id="bc-diet"
                label="Diet type"
                value={dietType}
                onChange={(e) => setDietType(e.target.value as FoodDietType)}
              >
                <option value="VEG">Veg</option>
                <option value="EGG">Egg</option>
                <option value="NON_VEG">Non-veg</option>
              </SelectField>
              <SelectField
                id="bc-basis"
                label="Per 100 basis"
                value={basis}
                onChange={(e) => setBasis(e.target.value as FoodBasis)}
              >
                <option value="G">Per 100 g</option>
                <option value="ML">Per 100 ml</option>
              </SelectField>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <NumberField
                id="bc-kcal"
                label="Energy (kcal)"
                value={kcal}
                onValueChange={setKcal}
              />
              <NumberField
                id="bc-protein"
                label="Protein (g)"
                value={protein}
                onValueChange={setProtein}
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <NumberField
                id="bc-carbs"
                label="Carbs"
                optional
                value={carbs}
                onValueChange={setCarbs}
              />
              <NumberField
                id="bc-fat"
                label="Fat"
                optional
                value={fat}
                onValueChange={setFat}
              />
              <NumberField
                id="bc-fibre"
                label="Fibre"
                optional
                value={fibre}
                onValueChange={setFibre}
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <TextField
                id="bc-serving-label"
                label="Serving label"
                value={servingLabel}
                onChange={(e) => setServingLabel(e.target.value)}
              />
              <NumberField
                id="bc-serving-amt"
                label={`Serving (${basis.toLowerCase()})`}
                value={servingAmt}
                onValueChange={setServingAmt}
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button variant="ghost" size="sm" onClick={onClose} disabled={saving}>
                Cancel
              </Button>
              <Button size="sm" onClick={() => void handleConfirmSave()} disabled={saving}>
                <Check className="h-4 w-4" aria-hidden="true" />
                {saving ? "Saving…" : "Confirm & save to Foods"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}
