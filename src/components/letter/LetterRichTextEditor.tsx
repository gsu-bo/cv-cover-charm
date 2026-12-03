import { useEffect, useRef, useState } from "react";
import { List, Table2 } from "lucide-react";
import { TextAlignmentControl } from "@/components/dossier/TextAlignmentControl";
import { BODY_TEXT_ALIGNMENTS } from "@/lib/text-alignment";
import {
  compatibleLetterTextAlign,
  letterRichHtml,
  plainTextToRichHtml,
  letterTextAlign,
  normalizeLetterInlineColor,
  richHtmlToPlainText,
  sanitizeLetterRichHtml,
  type LetterTextAlign,
} from "@/components/letter/rich-text";
import type { LetterBodyColumns } from "@/components/letter/types";

const toolClass =
  "rounded-md border bg-background px-2.5 py-1.5 text-xs font-medium hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const activeToolClass = "bg-primary text-primary-foreground hover:bg-primary/90";
const toolbarGroupClass =
  "m-0 flex min-w-0 items-center gap-1 rounded-md border border-input bg-background px-1.5 pb-1 pt-0.5";
const toolbarLegendClass =
  "px-1 text-[9px] font-semibold uppercase tracking-[0.08em] text-muted-foreground";

type LetterListStyle = "bullet" | "dash" | "plus" | "dot";

type ToolbarState = {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  color: string;
  align: LetterTextAlign | null;
  columns: LetterBodyColumns | null;
  list: LetterListStyle | null;
};

type SelectionBubble = {
  left: number;
  top: number;
  placement: "above" | "below";
};

const LIST_OPTIONS: Array<{ value: LetterListStyle | "none"; marker: string; label: string }> = [
  { value: "bullet", marker: "•", label: "Bullet" },
  { value: "dash", marker: "–", label: "Strich" },
  { value: "plus", marker: "+", label: "Plus" },
  { value: "dot", marker: "·", label: "Punkt zentriert" },
  { value: "none", marker: "", label: "Kein Zeichen" },
];

const TABLE_GRID_SIZE = 8;

function topLevelChild(editor: HTMLElement, node: Node | null): HTMLElement | null {
  if (!node) return null;
  let current: Node | null = node;
  while (current?.parentNode && current.parentNode !== editor) current = current.parentNode;
  return current instanceof HTMLElement && current.parentElement === editor ? current : null;
}

function topLevelBlock(editor: HTMLElement, node: Node | null): HTMLElement | null {
  const current = topLevelChild(editor, node);
  if (!current) return null;
  const tag = current.tagName.toLowerCase();
  return tag === "div" || tag === "p" ? current : null;
}

function rangeIntersects(range: Range, node: Node): boolean {
  try {
    return range.intersectsNode(node);
  } catch {
    return false;
  }
}

function editableBlocks(editor: HTMLElement): HTMLElement[] {
  return Array.from(editor.children).filter(
    (child): child is HTMLElement =>
      child instanceof HTMLElement && ["div", "p"].includes(child.tagName.toLowerCase()),
  );
}

function existingSelectedBlocks(editor: HTMLElement, range: Range): HTMLElement[] {
  return editableBlocks(editor).filter((child) => rangeIntersects(range, child));
}

function ensureSelectedBlocks(editor: HTMLElement, range: Range): HTMLElement[] {
  const existing = existingSelectedBlocks(editor, range);
  if (existing.length) return existing;

  const wrappers: HTMLElement[] = [];
  for (const node of Array.from(editor.childNodes)) {
    if (!rangeIntersects(range, node)) continue;
    if (node instanceof HTMLHRElement || (node instanceof HTMLElement && node.tagName === "TABLE"))
      continue;
    if (node instanceof HTMLElement && ["div", "p"].includes(node.tagName.toLowerCase())) {
      wrappers.push(node);
      continue;
    }
    const wrapper = document.createElement("div");
    editor.insertBefore(wrapper, node);
    wrapper.appendChild(node);
    wrappers.push(wrapper);
  }

  if (wrappers.length) return wrappers;
  const fallback = topLevelBlock(editor, range.startContainer);
  return fallback ? [fallback] : [];
}

function columnsForBlock(block: HTMLElement | null): LetterBodyColumns {
  if (block?.dataset.columns === "2") return 2;
  if (block?.dataset.columns === "3") return 3;
  return 1;
}

function applyColumns(block: HTMLElement, columns: LetterBodyColumns) {
  if (columns === 1) delete block.dataset.columns;
  else {
    block.dataset.columns = String(columns);
    block.dataset.align = "left";
  }
}

function applyAlignment(block: HTMLElement, align: LetterTextAlign) {
  block.dataset.align = align;
  if (align === "justify") delete block.dataset.columns;
}

function alignmentForBlock(block: HTMLElement | null): LetterTextAlign {
  return compatibleLetterTextAlign(block?.dataset.align, block?.dataset.columns);
}

function documentAlignment(editor: HTMLElement): LetterTextAlign | null {
  const values = editableBlocks(editor).map(alignmentForBlock);
  if (!values.length) return "justify";
  return values.every((value) => value === values[0]) ? values[0] : null;
}

function normalizeEditableBlockAlignment(editor: HTMLElement) {
  for (const block of editableBlocks(editor)) {
    block.dataset.align = alignmentForBlock(block);
  }
}

function listForBlock(block: HTMLElement | null): LetterListStyle | null {
  const value = block?.dataset.list;
  return value === "bullet" || value === "dash" || value === "plus" || value === "dot"
    ? value
    : null;
}

function selectionColor(node: Node | null): string {
  const element = node instanceof HTMLElement ? node : node?.parentElement;
  return (
    normalizeLetterInlineColor(element ? window.getComputedStyle(element).color : null) ?? "#111111"
  );
}

type RangeBookmark = {
  startPath: number[];
  startOffset: number;
  endPath: number[];
  endOffset: number;
};

function nodePath(root: Node, node: Node): number[] | null {
  const path: number[] = [];
  let current: Node | null = node;
  while (current && current !== root) {
    const parent: ParentNode | null = current.parentNode;
    if (!parent) return null;
    const index = Array.from(parent.childNodes).indexOf(current as ChildNode);
    if (index < 0) return null;
    path.unshift(index);
    current = parent;
  }
  return current === root ? path : null;
}

function nodeAtPath(root: Node, path: number[]): Node | null {
  let current: Node = root;
  for (const index of path) {
    const next = current.childNodes.item(index);
    if (!next) return null;
    current = next;
  }
  return current;
}

function bookmarkRange(root: HTMLElement, range: Range | null): RangeBookmark | null {
  if (!range) return null;
  const startPath = nodePath(root, range.startContainer);
  const endPath = nodePath(root, range.endContainer);
  if (!startPath || !endPath) return null;
  return {
    startPath,
    startOffset: range.startOffset,
    endPath,
    endOffset: range.endOffset,
  };
}

function restoreBookmarkedRange(root: HTMLElement, bookmark: RangeBookmark | null): Range | null {
  if (!bookmark) return null;
  const start = nodeAtPath(root, bookmark.startPath);
  const end = nodeAtPath(root, bookmark.endPath);
  if (!start || !end) return null;
  const maxOffset = (node: Node) =>
    node.nodeType === Node.TEXT_NODE ? (node.textContent?.length ?? 0) : node.childNodes.length;
  try {
    const range = document.createRange();
    range.setStart(start, Math.min(bookmark.startOffset, maxOffset(start)));
    range.setEnd(end, Math.min(bookmark.endOffset, maxOffset(end)));
    return range;
  } catch {
    return null;
  }
}

function makeTable(rows: number, columns: number): HTMLTableElement {
  const table = document.createElement("table");
  table.dataset.letterTable = "true";
  const body = document.createElement("tbody");
  for (let rowIndex = 0; rowIndex < rows; rowIndex += 1) {
    const row = document.createElement("tr");
    for (let columnIndex = 0; columnIndex < columns; columnIndex += 1) {
      const cell = document.createElement("td");
      cell.innerHTML = "<br>";
      row.appendChild(cell);
    }
    body.appendChild(row);
  }
  table.appendChild(body);
  return table;
}

export function LetterRichTextEditor({
  text,
  richTextHtml,
  completeBody = false,
  onChange,
}: {
  text: string;
  richTextHtml?: string;
  completeBody?: boolean;
  onChange: (value: { text: string; richTextHtml: string }) => void;
}) {
  const editorRef = useRef<HTMLDivElement>(null);
  const lastEmitted = useRef("");
  const savedRangeRef = useRef<Range | null>(null);
  const colorRangeRef = useRef<Range | null>(null);
  const activeColorSpanRef = useRef<HTMLSpanElement | null>(null);
  const colorPickerActiveRef = useRef(false);
  const [empty, setEmpty] = useState(!text.trim() && !richTextHtml?.trim());
  const [listOpen, setListOpen] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);
  const [tableHover, setTableHover] = useState<{ rows: number; columns: number } | null>(null);
  const [selectionBubble, setSelectionBubble] = useState<SelectionBubble | null>(null);
  const [toolbar, setToolbar] = useState<ToolbarState>({
    bold: false,
    italic: false,
    underline: false,
    color: "#111111",
    align: "justify",
    columns: 1,
    list: null,
  });

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const next = letterRichHtml(richTextHtml, text);
    if (next === lastEmitted.current) return;
    if (editor.innerHTML !== next) editor.innerHTML = next;
    normalizeEditableBlockAlignment(editor);
    setToolbar((current) => ({ ...current, align: documentAlignment(editor) }));
    setEmpty(!richHtmlToPlainText(next));
  }, [richTextHtml, text]);

  const rememberRange = () => {
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (
      !editor ||
      !selection?.rangeCount ||
      !selection.anchorNode ||
      !editor.contains(selection.anchorNode)
    )
      return null;
    const range = selection.getRangeAt(0).cloneRange();
    savedRangeRef.current = range;
    return range;
  };

  const restoreRange = () => {
    const editor = editorRef.current;
    if (!editor) return null;
    const selection = window.getSelection();
    if (!selection) return null;
    const stored = savedRangeRef.current?.cloneRange();
    if (stored) {
      editor.focus();
      selection.removeAllRanges();
      selection.addRange(stored);
      return stored;
    }
    const fallback = document.createRange();
    fallback.selectNodeContents(editor);
    fallback.collapse(false);
    editor.focus();
    selection.removeAllRanges();
    selection.addRange(fallback);
    savedRangeRef.current = fallback.cloneRange();
    return fallback;
  };

  const readToolbarState = () => {
    const editor = editorRef.current;
    const selection = window.getSelection();
    // Blur can rebuild the editor DOM and move the browser's selection to its
    // start. Scroll and resize must not replace the range saved for the toolbar.
    if (
      !editor ||
      !editor.contains(document.activeElement) ||
      !selection?.rangeCount ||
      !selection.anchorNode ||
      !editor.contains(selection.anchorNode)
    ) {
      if (colorPickerActiveRef.current) return;
      setSelectionBubble(null);
      return;
    }

    const range = rememberRange();
    if (!range) {
      setSelectionBubble(null);
      return;
    }

    const blocks = existingSelectedBlocks(editor, range);
    const fallback = topLevelBlock(editor, selection.anchorNode);
    const selected = blocks.length ? blocks : fallback ? [fallback] : [];
    const columnValues = selected.length
      ? selected.map(columnsForBlock)
      : ([1] as LetterBodyColumns[]);
    const columns = columnValues.every((value) => value === columnValues[0])
      ? columnValues[0]
      : null;
    const listValues = selected.map(listForBlock);
    const list =
      listValues.length && listValues.every((value) => value === listValues[0])
        ? listValues[0]
        : null;

    setToolbar({
      bold: document.queryCommandState("bold"),
      italic: document.queryCommandState("italic"),
      underline: document.queryCommandState("underline"),
      color: selectionColor(selection.anchorNode),
      align: documentAlignment(editor),
      columns,
      list,
    });

    if (range.collapsed || !selection.toString().trim()) {
      setSelectionBubble(null);
      return;
    }

    const rect = range.getBoundingClientRect();
    if (!rect.width && !rect.height) {
      setSelectionBubble(null);
      return;
    }

    const bubbleGap = 10;
    const bubbleEdge = 12;
    const bubbleHeight = 44;
    const placement: SelectionBubble["placement"] =
      rect.top >= bubbleHeight + bubbleGap + bubbleEdge ? "above" : "below";
    const center = rect.left + rect.width / 2;
    const rawTop = placement === "above" ? rect.top - bubbleGap : rect.bottom + bubbleGap;
    const top =
      placement === "above"
        ? Math.min(
            Math.max(rawTop, bubbleHeight + bubbleEdge),
            Math.max(bubbleHeight + bubbleEdge, window.innerHeight - bubbleEdge),
          )
        : Math.min(
            Math.max(rawTop, bubbleEdge),
            Math.max(bubbleEdge, window.innerHeight - bubbleHeight - bubbleEdge),
          );
    setSelectionBubble({
      left: Math.min(Math.max(center, 92), Math.max(92, window.innerWidth - 92)),
      top,
      placement,
    });
  };

  useEffect(() => {
    const onSelectionChange = () => readToolbarState();
    document.addEventListener("selectionchange", onSelectionChange);
    window.addEventListener("resize", onSelectionChange);
    window.addEventListener("scroll", onSelectionChange, true);
    return () => {
      document.removeEventListener("selectionchange", onSelectionChange);
      window.removeEventListener("resize", onSelectionChange);
      window.removeEventListener("scroll", onSelectionChange, true);
    };
  });

  const emit = () => {
    const editor = editorRef.current;
    if (!editor) return;
    normalizeEditableBlockAlignment(editor);
    const sanitized = sanitizeLetterRichHtml(editor.innerHTML);
    const plain = richHtmlToPlainText(sanitized, completeBody);
    lastEmitted.current = sanitized;
    setEmpty(!plain.trim());
    onChange({
      text: plain,
      richTextHtml:
        completeBody && sanitized.replace(/\u00a0/g, " ") === plainTextToRichHtml(plain)
          ? ""
          : sanitized,
    });
  };

  const command = (name: string) => {
    const editor = editorRef.current;
    if (!editor) return;
    restoreRange();
    document.execCommand("styleWithCSS", false, "false");
    document.execCommand(name, false);
    emit();
    readToolbarState();
  };

  const setTextColor = (value: string) => {
    const editor = editorRef.current;
    const color = normalizeLetterInlineColor(value);
    if (!editor || !color) return;

    const activeSpan = activeColorSpanRef.current;
    if (activeSpan?.isConnected && editor.contains(activeSpan)) {
      activeSpan.dataset.letterTextColor = color;
      activeSpan.style.color = color;
      const selected = document.createRange();
      selected.selectNodeContents(activeSpan);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(selected);
      colorRangeRef.current = selected.cloneRange();
      savedRangeRef.current = selected.cloneRange();
      emit();
      setToolbar((current) => ({ ...current, color }));
      return;
    }

    const range = colorRangeRef.current?.cloneRange() ?? savedRangeRef.current?.cloneRange();
    if (!range || range.collapsed) return;

    const selection = window.getSelection();
    if (!selection) return;
    editor.focus({ preventScroll: true });
    selection.removeAllRanges();
    selection.addRange(range);

    const startBlock = topLevelChild(editor, range.startContainer);
    const endBlock = topLevelChild(editor, range.endContainer);

    if (startBlock && startBlock === endBlock) {
      const colorSpan = document.createElement("span");
      colorSpan.dataset.letterTextColor = color;
      colorSpan.style.color = color;
      colorSpan.appendChild(range.extractContents());
      range.insertNode(colorSpan);
      activeColorSpanRef.current = colorSpan;

      const selected = document.createRange();
      selected.selectNodeContents(colorSpan);
      selection.removeAllRanges();
      selection.addRange(selected);
      colorRangeRef.current = selected.cloneRange();
      savedRangeRef.current = selected.cloneRange();
    } else {
      document.execCommand("styleWithCSS", false, "true");
      document.execCommand("foreColor", false, color);
      document.execCommand("styleWithCSS", false, "false");
      const remembered = rememberRange();
      colorRangeRef.current = remembered?.cloneRange() ?? range.cloneRange();
    }

    emit();
    setToolbar((current) => ({ ...current, color }));
  };

  const setAlignment = (align: LetterTextAlign) => {
    const editor = editorRef.current;
    if (!editor) return;

    // Text alignment is deliberately document-wide. Depending on a stale
    // contentEditable selection made the same click affect either one block
    // or the whole letter, while the toolbar still looked active.
    for (const block of editableBlocks(editor)) applyAlignment(block, align);
    emit();
    setToolbar((current) => ({
      ...current,
      align,
      columns: align === "justify" ? 1 : current.columns,
    }));
  };

  const setColumns = (columns: LetterBodyColumns) => {
    const editor = editorRef.current;
    if (!editor) return;

    if (!savedRangeRef.current) {
      for (const block of editableBlocks(editor)) applyColumns(block, columns);
      emit();
      setToolbar((current) => ({
        ...current,
        columns,
        align: columns > 1 ? "left" : current.align,
      }));
      return;
    }

    const range = restoreRange();
    if (!range) return;
    const blocks = ensureSelectedBlocks(editor, range);
    for (const block of blocks) applyColumns(block, columns);
    emit();
    setToolbar((current) => ({
      ...current,
      columns,
      align: columns > 1 ? "left" : current.align,
    }));
  };

  const setListStyle = (style: LetterListStyle | "none") => {
    const editor = editorRef.current;
    const range = restoreRange();
    if (!editor || !range) return;
    const blocks = ensureSelectedBlocks(editor, range);
    for (const block of blocks) {
      if (style === "none") delete block.dataset.list;
      else block.dataset.list = style;
    }
    emit();
    setToolbar((current) => ({ ...current, list: style === "none" ? null : style }));
    setListOpen(false);
  };

  const insertRule = () => {
    const editor = editorRef.current;
    if (!editor) return;
    restoreRange();
    document.execCommand("insertHorizontalRule", false);
    emit();
    readToolbarState();
  };

  const insertTable = (rows: number, columns: number) => {
    const editor = editorRef.current;
    const range = restoreRange();
    if (!editor || !range) return;

    const table = makeTable(rows, columns);
    const topLevel = topLevelChild(editor, range.startContainer);
    if (topLevel) topLevel.insertAdjacentElement("afterend", table);
    else range.insertNode(table);

    const next = table.nextElementSibling;
    if (!(next instanceof HTMLElement) || !["DIV", "P"].includes(next.tagName)) {
      const paragraph = document.createElement("div");
      paragraph.dataset.align = "justify";
      paragraph.innerHTML = "<br>";
      table.insertAdjacentElement("afterend", paragraph);
    }

    const firstCell = table.querySelector("td");
    if (firstCell) {
      const selection = window.getSelection();
      const caret = document.createRange();
      caret.selectNodeContents(firstCell);
      caret.collapse(true);
      selection?.removeAllRanges();
      selection?.addRange(caret);
      savedRangeRef.current = caret.cloneRange();
    }

    emit();
    setTableOpen(false);
    setTableHover(null);
    readToolbarState();
  };

  return (
    <div className="grid gap-1.5">
      <span className="text-xs font-medium text-foreground">Brieftext</span>
      {selectionBubble ? (
        <div
          data-letter-selection-toolbar
          role="toolbar"
          aria-label="Textauswahl formatieren"
          className="fixed z-[80] flex items-center gap-1 rounded-xl border bg-popover p-1 shadow-xl"
          style={{
            left: selectionBubble.left,
            top: selectionBubble.top,
            transform:
              selectionBubble.placement === "above"
                ? "translate(-50%, -100%)"
                : "translate(-50%, 0)",
          }}
        >
          <button
            type="button"
            className={`${toolClass} border-0 px-2 py-1`}
            aria-label="Formatierung entfernen"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => command("removeFormat")}
          >
            Text
          </button>
          <span aria-hidden="true" className="mx-0.5 h-6 w-px bg-border" />
          <button
            type="button"
            className={`${toolClass} border-0 px-2 py-1 font-bold ${toolbar.bold ? activeToolClass : ""}`}
            aria-label="Fett"
            aria-pressed={toolbar.bold}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => command("bold")}
          >
            B
          </button>
          <button
            type="button"
            className={`${toolClass} border-0 px-2 py-1 italic ${toolbar.italic ? activeToolClass : ""}`}
            aria-label="Kursiv"
            aria-pressed={toolbar.italic}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => command("italic")}
          >
            I
          </button>
          <button
            type="button"
            className={`${toolClass} border-0 px-2 py-1 underline ${toolbar.underline ? activeToolClass : ""}`}
            aria-label="Unterstrichen"
            aria-pressed={toolbar.underline}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => command("underline")}
          >
            U
          </button>
          <span aria-hidden="true" className="mx-0.5 h-6 w-px bg-border" />
          <label
            className="relative flex h-8 w-9 cursor-pointer items-center justify-center rounded-md border-0 hover:bg-muted focus-within:ring-2 focus-within:ring-ring"
            title="Schriftfarbe"
          >
            <span
              aria-hidden="true"
              className="h-4 w-4 rounded-full border border-foreground/25 shadow-sm"
              style={{ backgroundColor: toolbar.color }}
            />
            <input
              type="color"
              aria-label="Schriftfarbe"
              value={toolbar.color}
              onPointerDown={() => {
                const range = rememberRange();
                colorRangeRef.current = range?.cloneRange() ?? null;
                activeColorSpanRef.current = null;
                colorPickerActiveRef.current = true;
              }}
              onInput={(event) => setTextColor(event.currentTarget.value)}
              onBlur={() => {
                colorPickerActiveRef.current = false;
                colorRangeRef.current = null;
                activeColorSpanRef.current = null;
              }}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
          </label>
        </div>
      ) : null}
      <div
        data-letter-rich-toolbar
        className="relative flex flex-wrap items-start gap-2 rounded-t-md border border-b-0 bg-muted/30 p-2"
      >
        <fieldset data-letter-alignment-control className={toolbarGroupClass}>
          <legend className={toolbarLegendClass}>Textausrichtung</legend>
          <TextAlignmentControl
            value={toolbar.align}
            onChange={setAlignment}
            ariaLabel="Textausrichtung"
            alignments={BODY_TEXT_ALIGNMENTS}
          />
        </fieldset>

        <fieldset data-letter-column-control className={toolbarGroupClass}>
          <legend className={toolbarLegendClass}>Spalten</legend>
          {([1, 2, 3] as const).map((count) => (
            <button
              key={count}
              type="button"
              className={`${toolClass} min-w-8 px-2 py-1 ${toolbar.columns === count ? activeToolClass : ""}`}
              aria-label={`${count} ${count === 1 ? "Spalte" : "Spalten"}`}
              aria-pressed={toolbar.columns === count}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setColumns(count)}
            >
              {count}
            </button>
          ))}
        </fieldset>

        <fieldset data-letter-insert-control className={toolbarGroupClass}>
          <legend className={toolbarLegendClass}>Einfügen</legend>
          <div className="relative">
            <button
              type="button"
              className={`${toolClass} flex items-center justify-center px-2 ${toolbar.list ? activeToolClass : ""}`}
              aria-label="Liste"
              aria-expanded={listOpen}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                setListOpen((current) => !current);
                setTableOpen(false);
              }}
            >
              <List className="h-4 w-4" />
            </button>
            {listOpen ? (
              <div className="absolute left-0 top-full z-30 mt-1 min-w-44 rounded-md border bg-popover p-1 shadow-lg">
                {LIST_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className="flex w-full items-center gap-3 rounded px-2 py-1.5 text-left text-xs hover:bg-muted"
                    aria-label={option.label}
                    aria-pressed={
                      option.value === "none"
                        ? toolbar.list === null
                        : toolbar.list === option.value
                    }
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => setListStyle(option.value)}
                  >
                    <span className="w-4 text-center text-sm">{option.marker}</span>
                    <span>{option.label}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="relative">
            <button
              type="button"
              className={`${toolClass} flex items-center justify-center px-2`}
              aria-label="Tabelle"
              aria-expanded={tableOpen}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                setTableOpen((current) => !current);
                setListOpen(false);
              }}
            >
              <Table2 className="h-4 w-4" />
            </button>
            {tableOpen ? (
              <div className="absolute left-0 top-full z-30 mt-1 w-max rounded-md border bg-popover p-2 shadow-lg">
                <div className="mb-2 whitespace-nowrap text-center text-[11px] font-medium text-foreground">
                  {tableHover
                    ? `${tableHover.rows} × ${tableHover.columns} Tabelle`
                    : "Tabellengrösse"}
                </div>
                <div
                  role="grid"
                  aria-label="Tabellengrösse auswählen"
                  className="grid grid-cols-8 gap-1"
                  onMouseLeave={() => setTableHover(null)}
                >
                  {Array.from({ length: TABLE_GRID_SIZE * TABLE_GRID_SIZE }, (_, index) => {
                    const row = Math.floor(index / TABLE_GRID_SIZE) + 1;
                    const column = (index % TABLE_GRID_SIZE) + 1;
                    const highlighted =
                      !!tableHover && row <= tableHover.rows && column <= tableHover.columns;
                    return (
                      <button
                        key={`${row}-${column}`}
                        type="button"
                        role="gridcell"
                        aria-label={`Tabelle ${row} × ${column} einfügen`}
                        className={`h-4 w-4 rounded-[2px] border ${
                          highlighted
                            ? "border-primary bg-primary/25"
                            : "bg-background hover:bg-muted"
                        }`}
                        onMouseDown={(event) => event.preventDefault()}
                        onMouseEnter={() => setTableHover({ rows: row, columns: column })}
                        onFocus={() => setTableHover({ rows: row, columns: column })}
                        onClick={() => insertTable(row, column)}
                      />
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>

          <button
            type="button"
            className={toolClass}
            aria-label="Trennlinie einfügen"
            onMouseDown={(event) => event.preventDefault()}
            onClick={insertRule}
          >
            ─
          </button>
        </fieldset>
      </div>
      <div className="relative">
        {empty ? (
          <div className="pointer-events-none absolute left-3 top-2.5 max-w-[90%] text-sm leading-relaxed text-muted-foreground/70">
            {completeBody
              ? "Füge deinen ganzen Brief hier ein: Anrede, Text, Gruss und deinen Namen."
              : "Warum möchtest du diesen Beruf lernen? Warum passt dieser Betrieb zu dir? Was bringst du mit?"}
          </div>
        ) : null}
        <div
          ref={editorRef}
          data-letter-rich-editor
          role="textbox"
          aria-label="Brieftext"
          aria-multiline="true"
          contentEditable
          suppressContentEditableWarning
          onInput={emit}
          onPaste={(event) => {
            if (!completeBody) return;
            const plain = event.clipboardData.getData("text/plain");
            if (!plain) return;
            event.preventDefault();
            // The browser inserts only text, not the source app’s fonts,
            // links, margins, lists or page markup, at the current selection.
            const editor = editorRef.current;
            if (!editor) return;
            if (document.execCommand("insertText", false, plain.replace(/\r\n?/g, "\n"))) {
              emit();
              return;
            }
            const selection = window.getSelection();
            if (!selection?.rangeCount || !editor.contains(selection.anchorNode)) return;
            const range = selection.getRangeAt(0);
            range.deleteContents();
            const fragment = range.createContextualFragment(
              plainTextToRichHtml(plain.replace(/\r\n?/g, "\n")),
            );
            const tail = fragment.lastChild;
            range.insertNode(fragment);
            if (tail) range.setStartAfter(tail);
            range.collapse(true);
            selection.removeAllRanges();
            selection.addRange(range);
            emit();
          }}
          onFocus={readToolbarState}
          onKeyUp={readToolbarState}
          onMouseUp={readToolbarState}
          onBlur={() => {
            const editor = editorRef.current;
            if (!editor) return;
            const sanitized = sanitizeLetterRichHtml(editor.innerHTML);
            if (editor.innerHTML === sanitized) return;

            // Canonicalising execCommand markup (b/i -> strong/em, safe color
            // spans, etc.) replaces DOM nodes. Rebase the editor-owned ranges
            // onto the equivalent nodes so the next toolbar action still
            // targets the user's original selection after focus has moved.
            const savedBookmark = bookmarkRange(editor, savedRangeRef.current);
            const colorBookmark = bookmarkRange(editor, colorRangeRef.current);
            editor.innerHTML = sanitized;
            savedRangeRef.current = restoreBookmarkedRange(editor, savedBookmark);
            colorRangeRef.current = restoreBookmarkedRange(editor, colorBookmark);
            activeColorSpanRef.current = null;
          }}
          className="min-h-56 rounded-b-md border border-input bg-background px-3 py-2 text-sm leading-relaxed outline-none focus:ring-2 focus:ring-ring [&_hr]:my-4 [&_hr]:border-0 [&_hr]:border-t [&_hr]:border-border"
        />
      </div>
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Text markieren: Fett, Kursiv, Unterstrichen, Schriftfarbe und Formatierung entfernen
        erscheinen direkt an der Auswahl. Die Ausrichtung gilt immer für den gesamten Brieftext;
        Blocksatz ist standardmässig aktiv. Spalten und Listen gelten für den aktuellen Absatz.
        Tabellen werden beim aktuellen Absatz eingefügt.
      </p>
    </div>
  );
}
