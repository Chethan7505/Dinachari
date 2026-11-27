export type AiConfidence = "HIGH" | "MEDIUM" | "LOW";

export interface RawAiDetectedItem {
  name: string;
  quantity: number;
  unit: string;
  confidence: AiConfidence;
  estimatedKcal?: number | null;
  estimatedProteinG?: number | null;
  notes?: string | null;
}

export interface AiAnalysisResult {
  provider: string;
  model: string;
  items: RawAiDetectedItem[];
  rawNotes?: string | null;
}

export interface AiFoodProvider {
  readonly providerName: string;
  isConfigured(): boolean;
  getTextModel(): string;
  getVisionModel(): string;
  listAvailableModels(): Promise<string[]>;
  resolveActiveModels(): Promise<{
    textModel: string | null;
    visionModel: string | null;
  }>;
  analyzeFoodText(input: { text: string; mealType?: string }): Promise<AiAnalysisResult>;
  analyzeFoodPhoto(input: {
    imageBase64: string;
    mimeType: "image/jpeg" | "image/png" | "image/webp";
    notes?: string;
  }): Promise<AiAnalysisResult>;
}
