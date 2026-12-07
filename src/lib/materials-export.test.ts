import { describe, expect, it, vi } from "vitest";
import { invoke } from "./invoke";
import {
  exportedItemsOf,
  exportMaterials,
  materialsTable,
  materialsText,
} from "./materials-export";
import type { SchematicView } from "./schematics";

vi.mock("./invoke", () => ({ invoke: vi.fn() }));

const SHIP: SchematicView = {
  size: [1, 1, 1],
  palette: [],
  blocks: [],
  blockstates: {},
  models: {},
  atlas: "",
  textures: {},
  opaque: [],
  translucent: [],
  missing: [],
  subLevels: [],
  items: [
    { id: "create:shaft", count: 12 },
    { id: "create:andesite_casing", count: 1024 },
    { id: "minecraft:oak_planks", count: 12 },
  ],
  subLevelItems: [
    { id: "create:white_sail", count: 36 },
    { id: "create:shaft", count: 4 },
  ],
  names: {
    "create:shaft": "Shaft",
    "create:andesite_casing": "Andesite Casing",
    "create:white_sail": "White Sail",
  },
  icons: {},
  meshes: {},
  meshData: null,
};

const ITEMS = exportedItemsOf(SHIP);

describe("exportedItemsOf", () => {
  it("is one list, most first, with the moving parts counted into it", () => {
    expect(ITEMS).toEqual([
      { id: "create:andesite_casing", name: "Andesite Casing", count: 1024 },
      { id: "create:white_sail", name: "White Sail", count: 36 },
      { id: "create:shaft", name: "Shaft", count: 16 },
      { id: "minecraft:oak_planks", name: "Oak Planks", count: 12 },
    ]);
  });

  it("is empty for a schematic that asks for nothing", () => {
    expect(exportedItemsOf({ ...SHIP, items: [], subLevelItems: [] })).toEqual(
      [],
    );
  });
});

describe("materialsText", () => {
  it("names the schematic, then has a line per item with its count and id", () => {
    expect(materialsText("warship", ITEMS)).toBe(
      [
        "warship",
        "",
        "1024x Andesite Casing (create:andesite_casing)",
        "36x White Sail (create:white_sail)",
        "16x Shaft (create:shaft)",
        "12x Oak Planks (minecraft:oak_planks)",
      ].join("\n"),
    );
  });
});

describe("materialsTable", () => {
  it("has a heading row, then a row per item with the name, the id and plain digits", () => {
    expect(materialsTable(ITEMS)).toEqual([
      ["Name", "ID", "Count"],
      ["Andesite Casing", "create:andesite_casing", "1024"],
      ["White Sail", "create:white_sail", "36"],
      ["Shaft", "create:shaft", "16"],
      ["Oak Planks", "minecraft:oak_planks", "12"],
    ]);
  });
});

describe("exportMaterials", () => {
  it("hands Rust the place and the rows", async () => {
    vi.mocked(invoke).mockResolvedValue(undefined);
    const rows = materialsTable(ITEMS);

    await exportMaterials("lists/warship.csv", rows);

    expect(invoke).toHaveBeenCalledWith("schematic_materials_export", {
      path: "lists/warship.csv",
      rows,
    });
  });
});
