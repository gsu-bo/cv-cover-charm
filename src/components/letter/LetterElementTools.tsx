import { customDefaultStyle } from "@/components/cover/layouts-base";
import { useEffect, useState } from "react";
import { AddElementMenu } from "@/components/cover/AddElementMenu";
import type { Point } from "@/components/cover/BlockLayer";
import { ElementBar } from "@/components/cover/ElementBar";
import {
  newDrawnElement,
  newImageElement,
  newRuleElement,
  newShapeElement,
  newTextElement,
  type NewElement,
} from "@/components/cover/new-element";
import type { BlockStyle } from "@/components/cover/types";
import { customKind } from "@/components/cover/types";
import { SHAPE } from "@/default-config";
import { readPhoto } from "@/lib/image";
import {
  EMPTY_LETTER_ELEMENTS,
  letterElementBlocks,
  letterElementFields,
  letterElementSlots,
  type LetterElement,
  type LetterElements,
} from "./free-elements";
import type { LetterDesign } from "./types";

export function useLetterElementTools(
  design: LetterDesign,
  update: (fn: (state: LetterElements) => LetterElements) => void,
  pageCount: number,
) {
  const [selected, onSelect] = useState<string | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [error, setError] = useState("");
  const { items } = design.freeElements ?? EMPTY_LETTER_ELEMENTS;
  const selectedItem = items.find((item) => item.id === selected);
  const block = letterElementBlocks(design).find(({ id }) => id === selected);
  const fields = letterElementFields(items);
  const selectedField = fields.find(({ id }) => id === selected);
  const slots = letterElementSlots(design.template);
  const unplaced = items.filter(({ page }) => page > pageCount);

  useEffect(() => {
    if (!drawing) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrawing(false);
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [drawing]);

  const patch = (id: string, changes: Partial<LetterElement>) =>
    update((state) => ({
      ...state,
      items: state.items.map((item) => (item.id === id ? { ...item, ...changes } : item)),
    }));
  const onMove = (id: string, changes: Partial<BlockStyle>) =>
    update((state) => ({
      ...state,
      styles: { ...state.styles, [id]: { ...state.styles[id], ...changes } },
    }));
  const place = ({ field, style }: NewElement, page = selectedItem?.page ?? 1) => {
    setError("");
    update((state) => {
      const { x, y, w } = customDefaultStyle(design.template, state.items.length, slots, field);
      return {
        items: [...state.items, { ...field, page: Math.min(page, pageCount) }],
        styles: { ...state.styles, [field.id]: { x, y, w, ...style } },
      };
    });
    onSelect(field.id);
  };
  const addImage = () => place(newImageElement(fields));
  const menu = (
    <AddElementMenu
      onText={() => place(newTextElement(fields))}
      onPill={() => place(newTextElement(fields, slots.at(-1)?.key ?? "accent"))}
      onImage={addImage}
      onRule={() => place(newRuleElement(fields))}
      onShape={(shape) => {
        if (shape === "path") {
          onSelect(null);
          setDrawing(true);
        } else place(newShapeElement(fields, shape));
      }}
    />
  );
  return {
    editor: {
      selected,
      drawing,
      onSelect,
      onMove,
      onDrawn: (points: Point[], page: number) => {
        setDrawing(false);
        place(newDrawnElement(fields, points, SHAPE.MIN_DRAW), page);
      },
    },
    toolbar: (
      <div className="mx-auto w-full max-w-[900px]" data-letter-element-tools>
        {unplaced.length > 0 && (
          <div className="mb-2 flex flex-wrap items-center gap-2 text-xs" role="status">
            <span>Diese Elemente sind gespeichert, aber ihre Seite fehlt:</span>
            {unplaced.map((item) => (
              <button
                type="button"
                key={item.id}
                className="rounded border border-input px-2 py-1"
                onClick={() => onSelect(item.id)}
              >
                {item.label} (Seite {item.page}) auswählen
              </button>
            ))}
          </div>
        )}
        {drawing ? (
          <div className="flex items-center gap-3 rounded-xl border bg-background px-4 py-2 text-sm">
            Freihand zeichnen: Form direkt auf die gewünschte Seite ziehen.
            <button
              type="button"
              onClick={() => setDrawing(false)}
              className="ml-auto rounded border px-2 py-1"
            >
              Abbrechen
            </button>
          </div>
        ) : selectedItem && selectedField && block ? (
          <ElementBar
            block={block}
            slots={slots}
            colors={design.colors}
            custom={selectedField}
            addMenu={menu}
            pagePlacement={{
              page: selectedItem.page,
              pages: pageCount,
              onChange: (page) => patch(selectedItem.id, { page }),
            }}
            onChange={(changes) => onMove(selectedItem.id, changes)}
            onCustomChange={(changes) => {
              const { page: _page, ...content } = changes;
              patch(selectedItem.id, content);
            }}
            onClose={() => onSelect(null)}
            onReset={() =>
              update((state) => {
                const styles = { ...state.styles };
                const { x, y, w } = customDefaultStyle(
                  design.template,
                  state.items.findIndex(({ id }) => id === selectedItem.id),
                  slots,
                  selectedField,
                );
                styles[selectedItem.id] = { x, y, w };
                return { ...state, styles };
              })
            }
            onDelete={() => {
              onSelect(null);
              update((state) => {
                const styles = { ...state.styles };
                delete styles[selectedItem.id];
                return { items: state.items.filter(({ id }) => id !== selectedItem.id), styles };
              });
            }}
            onPickImage={
              customKind(selectedField) !== "shape"
                ? async (file) => {
                    setError("");
                    try {
                      patch(selectedItem.id, { src: file ? await readPhoto(file) : null });
                    } catch {
                      setError("Dieses Bild konnte nicht gelesen werden.");
                    }
                  }
                : undefined
            }
            onAddImage={addImage}
          />
        ) : (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-background px-4 py-2.5">
            <span className="text-sm text-muted-foreground">
              Element antippen zum Anpassen, ziehen zum Verschieben.
            </span>
            {menu}
          </div>
        )}
        {error && (
          <p className="mt-1 text-xs text-destructive" role="alert">
            {error}
          </p>
        )}
      </div>
    ),
  };
}
