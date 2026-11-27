/**
 * Client-side Canvas image compression (<= 1024px, JPEG ~500 KB) and
 * browser-native Web Speech API helpers. Zero external libraries or paid APIs.
 */

export async function compressImageToJpegBase64(
  file: File,
  maxDimension = 1024
): Promise<{
  base64: string;
  mimeType: "image/jpeg";
  previewDataUrl: string;
}> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read selected image"));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Could not decode selected image"));
    el.src = dataUrl;
  });

  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  if (width > maxDimension || height > maxDimension) {
    if (width >= height) {
      height = Math.round((height * maxDimension) / width);
      width = maxDimension;
    } else {
      width = Math.round((width * maxDimension) / height);
      height = maxDimension;
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context is not available");
  }
  ctx.drawImage(img, 0, 0, width, height);

  let outUrl = canvas.toDataURL("image/jpeg", 0.8);
  // If still > ~500 KB (~680k base64 chars), compress a bit more
  if (outUrl.length > 680_000) {
    outUrl = canvas.toDataURL("image/jpeg", 0.6);
  }

  const base64 = outUrl.split(",")[1] ?? "";
  return {
    base64,
    mimeType: "image/jpeg",
    previewDataUrl: outUrl,
  };
}

export interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

export function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}
