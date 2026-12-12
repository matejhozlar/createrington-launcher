import { Dialog, DialogDescription, DialogTitle } from "@createrington/ui";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { ToastCard } from "@/components/toasts/toast-card";
import { renderWith } from "@/test/render";
import { DialogContent } from "./dialog";

function press(element: HTMLElement) {
  fireEvent.pointerDown(element);
  fireEvent.click(element);
}

function renderDialog() {
  const onOpenChange = vi.fn();
  renderWith(
    <>
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>Everything the launcher keeps</DialogDescription>
        </DialogContent>
      </Dialog>
      <ToastCard tone="success" onClose={() => undefined}>
        Unused files removed
      </ToastCard>
      <p>Page</p>
    </>,
  );
  return onOpenChange;
}

describe("DialogContent", () => {
  test("closes on a press on the page and stays open on a press on a toast", async () => {
    const onOpenChange = renderDialog();
    await waitFor(() => {
      press(screen.getByText("Page"));
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
    onOpenChange.mockClear();

    press(screen.getByText("Unused files removed"));

    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
