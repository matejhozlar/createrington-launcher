import { useState } from "react";

export function useHeldFor<T>(instance: string) {
  const [held, setHeld] = useState<{ of: string; value: T } | null>(null);
  if (held !== null && held.of !== instance) setHeld(null);
  const value = held?.of === instance ? held.value : null;

  function hold(next: T | null) {
    setHeld(next === null ? null : { of: instance, value: next });
  }

  return [value, hold] as const;
}

export function useOpenFor(instance: string) {
  const [open, hold] = useHeldFor<true>(instance);

  function setOpen(next: boolean) {
    hold(next ? true : null);
  }

  return [open !== null, setOpen] as const;
}
