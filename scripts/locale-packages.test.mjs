import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { packagesOf } from "./locale-packages.mjs";

test("every package the check of translations imports has a pinned version", () => {
  const packages = packagesOf("scripts/locales.mjs");
  expect(packages.map((name) => name.slice(0, name.lastIndexOf("@")))).toEqual([
    "@lingui/format-po",
    "@messageformat/parser",
  ]);
  for (const name of packages) expect(name).toMatch(/@\d+\.\d+\.\d+$/);
});

test("refuses a package no manifest names, with the file that imports it", () => {
  const folder = mkdtempSync(join(tmpdir(), "locale-packages-"));
  const file = join(folder, "check.mjs");
  writeFileSync(file, 'import { nothing } from "@nobody/nothing/inside";\n');
  try {
    expect(() => packagesOf(file)).toThrow(
      /check\.mjs imports @nobody\/nothing,/,
    );
  } finally {
    rmSync(folder, { recursive: true });
  }
});
