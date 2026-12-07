import { t } from "@lingui/core/macro";
import { save } from "@tauri-apps/plugin-dialog";
import { invoke } from "./invoke";
import {
  materialsOf,
  mostFirst,
  movingMaterialsOf,
  type SchematicView,
} from "./schematics";

export interface ExportedItem {
  id: string;
  name: string;
  count: number;
}

const TABLE_EXTENSION = "csv";

export function exportedItemsOf(view: SchematicView): ExportedItem[] {
  const items = new Map<string, ExportedItem>();
  for (const { id, name, count } of [
    ...materialsOf(view),
    ...movingMaterialsOf(view),
  ]) {
    const listed = items.get(id);
    items.set(id, { id, name, count: (listed?.count ?? 0) + count });
  }
  return [...items.values()].sort(mostFirst);
}

export function materialsText(
  schematic: string,
  items: ExportedItem[],
): string {
  const lines = items.map(({ id, name, count: pieces }) => {
    const count = String(pieces);
    return t({
      message: `${count}x ${name} (${id})`,
      comment:
        "A line of a copied list of materials, as in: 1024x Andesite Casing (create:andesite_casing)",
    });
  });
  return [schematic, "", ...lines].join("\n");
}

export function materialsTable(items: ExportedItem[]): string[][] {
  return [
    [
      t`Name`,
      t({
        message: "ID",
        comment: "Column of a saved list: the id of an item",
      }),
      t({
        message: "Count",
        comment: "Column of a saved list: how many of an item",
      }),
    ],
    ...items.map(({ id, name, count }) => [name, id, String(count)]),
  ];
}

export function chooseMaterialsTarget(
  schematic: string,
): Promise<string | null> {
  return save({
    defaultPath: `${schematic}.${TABLE_EXTENSION}`,
    filters: [{ name: t`CSV file`, extensions: [TABLE_EXTENSION] }],
  });
}

export function exportMaterials(path: string, rows: string[][]): Promise<void> {
  return invoke<void>("schematic_materials_export", { path, rows });
}
