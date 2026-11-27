import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Regression test for Bug A:
 * Typing inside a Sheet must never re-run the initial-focus / Escape effect
 * when the parent passes a newly created `onClose` callback on each keystroke.
 */
describe("Sheet focus stability", () => {
  it("stores onClose in a ref and keys the focus/keydown effect only on [open]", () => {
    const filePath = path.resolve(
      import.meta.dirname,
      "../src/components/ui/Overlays.tsx"
    );
    const source = readFileSync(filePath, "utf8");

    expect(source).toContain("onCloseRef = useRef(onClose)");
    expect(source).toContain("wasOpenRef = useRef(false)");
    expect(source).toContain("onCloseRef.current()");
    expect(source).toMatch(/\}\s*,\s*\[open\]\s*\)/);
    expect(source).not.toMatch(/\}\s*,\s*\[open,\s*onClose\]\s*\)/);
  });
});
