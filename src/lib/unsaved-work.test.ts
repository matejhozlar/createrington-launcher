import { describe, expect, test, vi } from "vitest";
import { holdUnsavedWork, unsavedWorkHolds } from "./unsaved-work";

describe("unsavedWorkHolds", () => {
  test("nothing holds while nobody keeps work", () => {
    expect(unsavedWorkHolds()).toBe(false);
  });

  test("asks whoever keeps work, until they let go", () => {
    const saved = vi.fn(() => false);
    const unsaved = vi.fn(() => true);
    const letGoSaved = holdUnsavedWork(saved);

    expect(unsavedWorkHolds()).toBe(false);
    expect(saved).toHaveBeenCalledOnce();

    const letGoUnsaved = holdUnsavedWork(unsaved);
    expect(unsavedWorkHolds()).toBe(true);
    expect(unsaved).toHaveBeenCalledOnce();

    letGoUnsaved();
    letGoSaved();
    expect(unsavedWorkHolds()).toBe(false);
    expect(unsaved).toHaveBeenCalledOnce();
  });
});
