import { useState } from "react";
import { CopyPlus } from "lucide-react";
import { lineText, type Block } from "@/components/cover/types";
import { type CoverPdfDocument, coverPdfDocumentFromSaved } from "@/lib/dossier-pdf-document";
import { COVER_STORAGE_KEY, readStoredDossierPart } from "@/lib/dossier-project";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { coverCopyChoices } from "./cover-element-copy";

function description(block: Block) {
  if (block.kind === "image") return "Bild";
  if (block.kind === "shape") return block.shape === "line" ? "Linie" : "Form";
  return block.lines.map(lineText).join(" ").trim() || "Textfeld";
}

export function CoverElementImport({
  target,
  willRevealExisting = false,
  onImport,
}: {
  target: "Lebenslauf" | "Anschreiben";
  willRevealExisting?: boolean;
  onImport: (cover: CoverPdfDocument, ids: ReadonlySet<string>) => void;
}) {
  const [open, setOpen] = useState(false);
  const [cover, setCover] = useState<CoverPdfDocument | null>(null);
  const [checked, setChecked] = useState<Set<string>>(() => new Set());
  const blocks = coverCopyChoices(cover);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setCover(coverPdfDocumentFromSaved(readStoredDossierPart(COVER_STORAGE_KEY)));
          setChecked(new Set());
        }
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <button
          type="button"
          className="flex w-full items-center justify-center gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm font-medium hover:bg-accent"
        >
          <CopyPlus className="h-4 w-4" aria-hidden /> Freie Elemente vom Titelblatt
        </button>
      </DialogTrigger>
      <DialogContent className="w-[calc(100%-2rem)] max-h-[90dvh] max-w-md overflow-auto rounded-lg">
        <DialogHeader>
          <DialogTitle>Freie Elemente vom Titelblatt</DialogTitle>
          <DialogDescription>
            Wähle, was du ins Dokument «{target}» kopieren möchtest. Das Titelblatt bleibt
            unverändert. Spätere Änderungen werden nicht zwischen den Dokumenten übernommen.
          </DialogDescription>
        </DialogHeader>
        {blocks.length ? (
          <fieldset className="grid max-h-[45dvh] gap-2 overflow-auto rounded-md border p-2">
            <legend className="sr-only">Elemente auswählen</legend>
            {blocks.map((block) => (
              <label
                key={block.id}
                className="flex min-w-0 cursor-pointer items-center gap-3 rounded-md px-2 py-2 hover:bg-muted"
              >
                <input
                  type="checkbox"
                  className="h-4 w-4 shrink-0"
                  checked={checked.has(block.id)}
                  onChange={(event) => {
                    const enabled = event.target.checked;
                    setChecked((current) => {
                      const next = new Set(current);
                      if (enabled) next.add(block.id);
                      else next.delete(block.id);
                      return next;
                    });
                  }}
                  aria-label={block.label}
                />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{block.label}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {description(block)}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
        ) : (
          <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
            Auf dem Titelblatt sind noch keine freien Elemente gespeichert.
          </p>
        )}
        {blocks.length > 0 && willRevealExisting && (
          <p className="text-sm text-muted-foreground">
            Freie Elemente sind im CV ausgeblendet. Beim Kopieren werden sie wieder angezeigt.
          </p>
        )}
        <DialogFooter>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-md border border-input px-3 py-2 text-sm hover:bg-accent"
          >
            Abbrechen
          </button>
          <button
            type="button"
            disabled={!checked.size}
            onClick={() => {
              if (!cover || !checked.size) return;
              onImport(cover, checked);
              setOpen(false);
            }}
            className="rounded-md bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-40"
          >
            {checked.size ? `${checked.size} kopieren` : "Kopieren"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
