import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createScene, type Scene } from "@/lib/schematic/scene";
import type { Schematic, SchematicViewRow } from "@/lib/schematics";
import { logError } from "@/lib/ui-log";
import { showFailure, showSaved } from "@/components/toasts/show";
import { fails, type Commands } from "@/test/backend";
import { renderWith } from "@/test/render";
import { SchematicViewer } from "./schematic-viewer";

vi.mock("@/lib/schematic/scene", () => ({ createScene: vi.fn() }));
vi.mock("@/components/toasts/show", () => ({
  showFailure: vi.fn(),
  showSaved: vi.fn(),
}));
vi.mock("@/lib/ui-log", async (original) => ({
  ...(await original<typeof import("@/lib/ui-log")>()),
  logError: vi.fn(),
}));

const HOUSE: Schematic = {
  file: "house.nbt",
  name: "house",
  bytes: 2048,
  modifiedAt: 0,
  size: [1, 1, 1],
  blocks: 1,
  damaged: false,
};

const VIEW: SchematicViewRow = {
  atlasUrl: "",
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
  items: [],
  subLevelItems: [],
  names: {},
  icons: {},
  meshes: {},
  meshData: null,
};

function sceneThatDrawsNothing() {
  return {
    built: Promise.resolve(),
    pick: () => null,
    setHighlight: () => undefined,
    draw: () => undefined,
    animate: () => Promise.resolve(),
    settle: () => Promise.resolve(),
    standingOf: () => null,
    layerStep: () => null,
    duration: () => 0,
    setLit: vi.fn(),
    setLook: () => undefined,
    solids: () => [],
    dispose: () => undefined,
  } satisfies Scene;
}

function renderViewer(view = VIEW, commands: Commands = {}) {
  return renderWith(
    <SchematicViewer
      instance="first"
      schematic={HOUSE}
      position={1}
      count={1}
      taken={new Set()}
      onStep={() => undefined}
      onClose={() => undefined}
      onDelete={() => Promise.resolve(true)}
      onReveal={() => undefined}
      onSaved={() => undefined}
    />,
    { schematic_view: view, ...commands },
  );
}

async function openViewer(view = VIEW, commands: Commands = {}) {
  const scene = sceneThatDrawsNothing();
  vi.mocked(createScene).mockResolvedValue(scene);
  const rendered = renderViewer(view, commands);
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Lighting" })).toHaveProperty(
      "disabled",
      false,
    ),
  );
  return { ...rendered, scene };
}

beforeEach(() => {
  vi.mocked(createScene).mockReset();
  vi.mocked(logError).mockReset();
  vi.mocked(showFailure).mockReset();
  vi.mocked(showSaved).mockReset();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    {} as never,
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SchematicViewer, a schematic that cannot be drawn", () => {
  test("says so and writes the cause into the log", async () => {
    const failure = new Error("no shader");
    vi.mocked(createScene).mockRejectedValue(failure);

    renderViewer();

    expect(
      await screen.findByText("Could not draw the schematic."),
    ).toBeTruthy();
    expect(logError).toHaveBeenCalledWith(
      "error",
      "schematic",
      failure,
      expect.stringContaining("Schematic: house"),
    );
  });
});

describe("SchematicViewer, the keys of the canvas", () => {
  test("L switches the lighting", async () => {
    const { user, scene } = await openViewer();
    expect(scene.setLit).toHaveBeenLastCalledWith(true);

    await user.keyboard("l");

    expect(scene.setLit).toHaveBeenLastCalledWith(false);
  });

  test("L does nothing while the viewer asks whether to delete", async () => {
    const { user, scene } = await openViewer();
    await user.click(screen.getByRole("button", { name: "Delete" }));
    const alert = screen.getByRole("alertdialog");

    await user.keyboard("l");

    expect(scene.setLit).toHaveBeenCalledTimes(1);
    await user.click(within(alert).getByRole("button", { name: "Cancel" }));
    await user.keyboard("l");
    expect(scene.setLit).toHaveBeenLastCalledWith(false);
  });
});

const SHIP: SchematicViewRow = {
  ...VIEW,
  items: [
    { id: "create:shaft", count: 12 },
    { id: "create:andesite_casing", count: 1024 },
  ],
  subLevelItems: [{ id: "create:shaft", count: 4 }],
  names: {
    "create:shaft": "Shaft",
    "create:andesite_casing": "Andesite Casing",
  },
};

describe("SchematicViewer, the export of the materials", () => {
  test("copies one list with the moving parts counted in", async () => {
    const { user } = await openViewer(SHIP);

    await user.click(
      screen.getByRole("button", { name: "Export the materials" }),
    );
    await user.click(screen.getByRole("menuitem", { name: "Copy as text" }));

    expect(await navigator.clipboard.readText()).toBe(
      [
        "house",
        "",
        "1024x Andesite Casing (create:andesite_casing)",
        "16x Shaft (create:shaft)",
      ].join("\n"),
    );
  });

  test("saves the list as a table where the player says", async () => {
    const { user, backend } = await openViewer(SHIP, {
      "plugin:dialog|save": "lists/house.csv",
      schematic_materials_export: null,
    });

    await user.click(
      screen.getByRole("button", { name: "Export the materials" }),
    );
    await user.click(screen.getByRole("menuitem", { name: "Save as CSV" }));

    await waitFor(() =>
      expect(backend.argsOf("schematic_materials_export")).toEqual([
        {
          path: "lists/house.csv",
          rows: [
            ["Name", "ID", "Count"],
            ["Andesite Casing", "create:andesite_casing", "1024"],
            ["Shaft", "create:shaft", "16"],
          ],
        },
      ]),
    );
    await waitFor(() =>
      expect(showSaved).toHaveBeenCalledWith(
        "Materials saved",
        "lists/house.csv",
      ),
    );
  });

  test("writes nothing when the player picks no place", async () => {
    const { user, backend } = await openViewer(SHIP, {
      "plugin:dialog|save": null,
    });

    await user.click(
      screen.getByRole("button", { name: "Export the materials" }),
    );
    await user.click(screen.getByRole("menuitem", { name: "Save as CSV" }));

    await waitFor(() =>
      expect(backend.argsOf("plugin:dialog|save")).toHaveLength(1),
    );
    expect(backend.argsOf("schematic_materials_export")).toEqual([]);
  });

  test("says why when the file could not be written", async () => {
    const failure = {
      kind: "export",
      message: "Could not save the list. Check that the disk is not full.",
    };
    const { user } = await openViewer(SHIP, {
      "plugin:dialog|save": "lists/house.csv",
      schematic_materials_export: fails(failure),
    });

    await user.click(
      screen.getByRole("button", { name: "Export the materials" }),
    );
    await user.click(screen.getByRole("menuitem", { name: "Save as CSV" }));

    await waitFor(() => expect(showFailure).toHaveBeenCalledWith(failure));
    expect(showSaved).not.toHaveBeenCalled();
  });

  test("offers no export of a schematic that asks for nothing", async () => {
    await openViewer();

    expect(
      screen.queryByRole("button", { name: "Export the materials" }),
    ).toBeNull();
  });

  test("keeps the keys of the canvas to itself while its menu is open", async () => {
    const { user, scene } = await openViewer(SHIP);
    await user.click(
      screen.getByRole("button", { name: "Export the materials" }),
    );

    await user.keyboard("l");

    expect(scene.setLit).toHaveBeenCalledTimes(1);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(
      screen.getByRole("dialog", { name: "Schematic house" }),
    ).toBeTruthy();
    await user.keyboard("l");
    expect(scene.setLit).toHaveBeenLastCalledWith(false);
  });
});
