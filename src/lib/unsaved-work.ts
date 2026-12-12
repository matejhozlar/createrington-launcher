const holders = new Set<() => boolean>();

export function holdUnsavedWork(holds: () => boolean): () => void {
  holders.add(holds);
  return () => {
    holders.delete(holds);
  };
}

export function unsavedWorkHolds(): boolean {
  return [...holders].some((holds) => holds());
}
