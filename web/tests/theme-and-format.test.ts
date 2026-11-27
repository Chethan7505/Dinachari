import { describe, expect, it } from "vitest";
import {
  formatQuantity,
  formatReadableDate,
  parseDecimalInput,
} from "../src/lib/format";
import {
  getStoredTheme,
  resolveTheme,
  THEME_STORAGE_KEY,
} from "../src/lib/theme";

describe("Theme utility", () => {
  it("defaults to system when storage is empty or invalid", () => {
    const emptyStorage = { getItem: () => null };
    expect(getStoredTheme(emptyStorage)).toBe("system");

    const invalidStorage = { getItem: () => "sepia" };
    expect(getStoredTheme(invalidStorage)).toBe("system");
  });

  it("reads valid stored theme preferences", () => {
    expect(
      getStoredTheme({
        getItem: (k) => (k === THEME_STORAGE_KEY ? "dark" : null),
      })
    ).toBe("dark");

    expect(
      getStoredTheme({
        getItem: (k) => (k === THEME_STORAGE_KEY ? "light" : null),
      })
    ).toBe("light");
  });

  it("resolves system preference against OS dark-mode flag", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });
});

describe("Pluralisation and formatting helpers", () => {
  it("formats singular, plural, and invariant units", () => {
    expect(formatQuantity(1, "servings")).toBe("1 serving");
    expect(formatQuantity(2, "servings")).toBe("2 servings");
    expect(formatQuantity(1, "g")).toBe("1 g");
    expect(formatQuantity(400, "g")).toBe("400 g");
    expect(formatQuantity(1, "glasses")).toBe("1 glass");
    expect(formatQuantity(8, "glasses")).toBe("8 glasses");
    expect(formatQuantity(21, "years")).toBe("21 years");
    expect(formatQuantity(1, "years")).toBe("1 year");
  });

  it("formats ISO dates into readable strings", () => {
    expect(formatReadableDate("2005-05-07")).toBe("7 May 2005");
    expect(formatReadableDate("2005-02-30")).toBe("");
    expect(formatReadableDate("invalid")).toBe("");
  });

  it("normalizes decimal commas to dots", () => {
    expect(parseDecimalInput("56,4")).toBe(56.4);
    expect(parseDecimalInput(" 180.5 ")).toBe(180.5);
    expect(parseDecimalInput("")).toBeNull();
    expect(Number.isNaN(parseDecimalInput("abc"))).toBe(true);
  });
});
