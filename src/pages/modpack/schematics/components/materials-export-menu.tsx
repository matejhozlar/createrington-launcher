import { useState } from "react";
import { t } from "@lingui/core/macro";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@createrington/ui";
import { Check, Copy, Download, FileSpreadsheet } from "lucide-react";
import {
  chooseMaterialsTarget,
  exportMaterials,
  materialsTable,
  materialsText,
  type ExportedItem,
} from "@/lib/materials-export";
import { useCopied } from "@/hooks/use-copied";
import { showFailure, showSaved } from "@/components/toasts/show";
import { Hint } from "@/components/ui/hint";
import { IconButton } from "@/components/ui/icon-button";

interface MaterialsExportMenuProps {
  schematic: string;
  items: ExportedItem[];
  onOpenChange: (open: boolean) => void;
}

export function MaterialsExportMenu({
  schematic,
  items,
  onOpenChange,
}: MaterialsExportMenuProps) {
  const [open, setOpen] = useState(false);
  const { copied, flash } = useCopied();

  function copy() {
    navigator.clipboard.writeText(materialsText(schematic, items)).then(
      () => flash(),
      () => showFailure(t`Could not copy the list.`),
    );
  }

  function saveAs() {
    chooseMaterialsTarget(schematic)
      .then((path) => {
        if (!path) return;
        return exportMaterials(path, materialsTable(items)).then(() =>
          showSaved(t`Materials saved`, path),
        );
      })
      .catch(showFailure);
  }

  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        onOpenChange(next);
      }}
    >
      <Hint text={t`Export`} side="left" when={() => !open}>
        <DropdownMenuTrigger asChild>
          <IconButton label={t`Export the materials`} className="size-7">
            {copied !== null ? (
              <Check className="text-success" />
            ) : (
              <Download />
            )}
          </IconButton>
        </DropdownMenuTrigger>
      </Hint>
      <DropdownMenuContent align="end" className="min-w-44">
        <DropdownMenuItem onSelect={copy}>
          <Copy />
          {t`Copy as text`}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={saveAs}>
          <FileSpreadsheet />
          {t`Save as CSV`}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
