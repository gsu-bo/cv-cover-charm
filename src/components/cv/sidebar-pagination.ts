import {
  cvFlowTextElement,
  measureCvFlowTextFragment,
  paginateCvFlow,
  type CvFlowRow,
} from "./flow-pagination";
import type { CvLayoutSectionKey } from "./types";

type SectionKey = Exclude<CvLayoutSectionKey, "person">;
export type CvSidebarRange = {
  start: number;
  end: number;
  column?: 1 | 2;
  fragments?: Record<number, [start: number, end: number]>;
};
export type CvSidebarPage = Partial<Record<SectionKey, CvSidebarRange>>;

type SectionSlice = [key: SectionKey, range: CvSidebarRange];
type MeasuredEntry = {
  height: number;
  slices: SectionSlice[];
  text?: { entry: HTMLElement; value: string; scale: number; gap: number; heading: number };
};
type MeasuredRow = MeasuredEntry | { height: number; columns: MeasuredEntry[][] };
type MeasuredRail = {
  capacity: number;
  prefix: number;
  groups: MeasuredSection[][];
  scale: number;
};
type MeasuredSection = {
  key: SectionKey;
  bounds: DOMRect;
  entries: HTMLElement[];
  half: boolean;
  order: number;
};

function sectionEntries(
  { key, bounds, entries }: MeasuredSection,
  scale: number,
  column?: 1 | 2,
): MeasuredEntry[] {
  const rects = entries.map((entry) => entry.getBoundingClientRect());
  return entries.map((entry, index) => {
    const rect = rects[index];
    const end = rects[index + 1]?.top ?? bounds.bottom;
    const heading = index === 0 ? (rect.top - bounds.top) / scale : 0;
    const text = cvFlowTextElement(entry)?.textContent;
    return {
      height: (end - rect.top) / scale + heading,
      slices: [[key, { start: index, end: index + 1, column }]],
      ...(text?.trim()
        ? { text: { entry, value: text, scale, gap: (end - rect.bottom) / scale, heading } }
        : {}),
    };
  });
}

function sectionRows(
  sections: MeasuredSection[],
  scale: number,
  continuationCapacity: number,
): MeasuredRow[] {
  const [first] = sections;
  if (!first.half) return sectionEntries(first, scale);

  const height = Math.max(...sections.map(({ bounds }) => bounds.height)) / scale;
  // Keep the row together when it can fit on one continuation page. Larger
  // rows flow independently in each column, retaining their authored tracks.
  if (height > continuationCapacity)
    return [
      {
        height,
        columns: sections.map((section, index) =>
          sectionEntries(section, scale, index === 0 ? 1 : 2),
        ),
      },
    ];

  return [
    {
      height,
      slices: sections.map(({ key, entries }, index) => [
        key,
        { start: 0, end: entries.length, column: index === 0 ? 1 : 2 },
      ]),
    },
  ];
}

/** Measure the unsplit sidebar in its original page geometry. */
function measureRail(rail: HTMLElement, first: boolean): MeasuredRail | null {
  const content = rail.querySelector<HTMLElement>("[data-cv-sidebar-content]");
  if (!content) return null;
  const bounds = rail.getBoundingClientRect();
  const scale = bounds.height / rail.offsetHeight;
  if (!Number.isFinite(scale) || scale <= 0) return null;
  const top = content.getBoundingClientRect().top;
  const padding = Number.parseFloat(getComputedStyle(rail).paddingBottom);
  const capacity = Math.max(0, (bounds.bottom - top) / scale - padding - 2);
  const sections = Array.from(
    content.querySelectorAll<HTMLElement>(":scope > [data-cv-fit-section]"),
    (section): MeasuredSection => ({
      key: section.dataset.cvFitSection as SectionKey,
      bounds: section.getBoundingClientRect(),
      entries: Array.from(section.querySelectorAll<HTMLElement>(":scope > [data-cv-entry]")),
      half: section.style.gridColumn === "span 1",
      order: Number(section.style.order),
    }),
  ).sort((a, b) => a.bounds.top - b.bounds.top || a.order - b.order);

  // Recreate the authored grid rows from the positions in the measuring rail.
  const groups: MeasuredSection[][] = [];
  for (const section of sections) {
    const previous = groups.at(-1);
    if (
      section.half &&
      previous?.length === 1 &&
      previous[0].half &&
      Math.abs(previous[0].bounds.top - section.bounds.top) < 0.5
    )
      previous.push(section);
    else groups.push([section]);
  }
  return {
    capacity,
    prefix: first
      ? ((sections[0]?.bounds.top ?? content.getBoundingClientRect().bottom) - top) / scale
      : 0,
    groups,
    scale,
  };
}

/** Keep photos, contact, headings and entries in the same sidebar. */
export function paginateCvSidebar(
  opening: HTMLElement,
  following: HTMLElement,
): CvSidebarPage[] | null {
  const first = measureRail(opening, true);
  const later = measureRail(following, false);
  if (!first || !later) return null;
  const rails = [first, later].map(({ capacity, prefix, groups, scale }) => ({
    capacity,
    prefix,
    rows: groups.flatMap((group) => sectionRows(group, scale, later.capacity)),
  }));
  if (
    !rails.some(
      ({ rows, prefix, capacity }) =>
        rows.length && prefix + rows.reduce((sum, row) => sum + row.height, 0) > capacity,
    )
  )
    return null;

  const prefix = { id: "sidebar-opening", node: null };
  const measured = new Map<string, MeasuredEntry>([
    [prefix.id, { height: first.prefix, slices: [] }],
  ]);
  const sourceRow = (id: string, unit: MeasuredEntry): CvFlowRow => {
    measured.set(id, unit);
    return {
      id,
      node: null,
      textFlow: unit.text
        ? { text: unit.text.value, offset: 0, continuation: false, render: () => null }
        : undefined,
    };
  };
  const rows: CvFlowRow[] = [prefix];
  for (const minPage of [0, 1] as const) {
    rails[minPage].rows.forEach((unit, index) => {
      const id = `${minPage}:${index}`;
      const row =
        "columns" in unit
          ? {
              id,
              node: null,
              columns: {
                rows: unit.columns.map((entries, column) =>
                  entries.map((entry, i) => sourceRow(`${id}:${column}:${i}`, entry)),
                ),
                render: () => null,
              },
            }
          : sourceRow(id, unit);
      rows.push({ ...row, minPage });
    });
  }
  const capacityFor = (page: number) => (page === 0 ? first : later).capacity;
  const measurements = new WeakMap<CvFlowRow, number>();
  const heightFor = (row: CvFlowRow): number => {
    if (row.columns)
      return Math.max(
        0,
        ...row.columns.rows.map((column) =>
          column.reduce((sum, entry) => sum + heightFor(entry), 0),
        ),
      );
    const unit = measured.get(row.measureKey ?? row.id)!;
    if (!row.measureKey || !row.textFlow || !unit.text) return unit.height;
    const cached = measurements.get(row);
    if (cached !== undefined) return cached;
    const { entry, scale, gap, heading } = unit.text;
    const { text, continuation } = row.textFlow;
    const height =
      measureCvFlowTextFragment(entry, text, continuation, scale) +
      gap +
      (continuation ? 0 : heading);
    measurements.set(row, height);
    return height;
  };
  const pages = paginateCvFlow(rows, capacityFor, heightFor);
  // An indivisible entry can be taller than a sheet. Keep the authored
  // layout in that case so its overflow warning still names the original page.
  if (
    pages.some(
      (page, index) => page.reduce((used, row) => used + heightFor(row), 0) > capacityFor(index),
    )
  )
    return null;

  return pages.map((rows) => {
    const slice: CvSidebarPage = {};
    for (const row of rows.flatMap((row) => row.columns?.rows.flat() ?? [row])) {
      const unit = measured.get(row.measureKey ?? row.id)!;
      for (const [key, range] of unit.slices) {
        const section = (slice[key] ??= { ...range });
        section.end = range.end;
        if (row.measureKey && row.textFlow) {
          const { offset, text } = row.textFlow;
          (section.fragments ??= {})[range.start] = [offset, offset + text.length];
        }
      }
    }
    return slice;
  });
}
