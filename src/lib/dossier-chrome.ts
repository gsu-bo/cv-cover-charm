import {
  reportDossierStorageWriteFailure,
  registerDossierStorageReset,
} from "@/lib/dossier-storage-write";
import { defaultHeaderModeForTemplate, defaultFooterModeForTemplate } from "@/lib/template-chrome";
import { FONT_LABELS, type FontKey } from "@/components/cover/types";
import { CANONICAL_DOSSIER_PRESENTATION } from "@/lib/dossier-default-presentation";

export type DossierChromeScope = "cv" | "letter";
export type DossierHeaderMode = "compact" | "contact" | "none";
export type DossierFooterMode = "compact" | "details" | "none";
export type DossierChromeTextLayout = "stacked" | "inline";
export type DossierChromeInlineSeparator = "dot" | "icons" | "slash" | "pipe" | "space";

export type DossierChromeOptions = {
  /** Derived colour authority, shared by Web and export. Normalization strips
   * this provenance; it must never replace authored document/store colours. */
  resolvedPalette?: { template: string; colors: Record<string, string> };
  headerMode: DossierHeaderMode;
  headerShowName: boolean;
  headerShowAddress: boolean;
  headerShowPhone: boolean;
  headerShowEmail: boolean;
  /** Word-like first-page behavior for templates that explicitly use shared chrome. */
  headerDifferentFirstPage?: boolean;
  /** Explicit page-2+ header. Missing means the exact legacy continuation behavior. */
  headerContinuationMode?: DossierHeaderMode;
  headerHeightMm: number | null;
  /** Additional whitespace between the shared header zone and document content. */
  headerGapMm?: number;
  /** Signed vertical nudge for header/contact content. Does not move the header surface. */
  headerContentOffsetYMm?: number;
  /** Motivation-letter-only recipient nudge. Ignored by CV rendering. */
  letterRecipientOffsetYMm?: number;
  headerTextLayout: DossierChromeTextLayout;
  /** Visual separator used by the horizontal contact header. */
  headerInlineSeparator?: DossierChromeInlineSeparator;
  headerBackgroundColor: string | null;
  headerGradientColor: string | null;
  /** Explicit header text color. Missing/null keeps automatic readable template contrast. */
  headerTextColor?: string | null;
  /** Explicit header text size in points. Missing/null keeps the template default. */
  headerFontSizePt?: number | null;
  footerMode: DossierFooterMode;
  footerHeightMm: number | null;
  /** Signed vertical nudge for footer details. Does not move the footer surface. */
  footerContentOffsetYMm?: number;
  footerTextLayout: DossierChromeTextLayout;
  footerBackgroundColor: string | null;
  footerGradientColor: string | null;
  /** Explicit footer text color. Missing/null keeps automatic readable template contrast. */
  footerTextColor?: string | null;
  /** Explicit footer text size in points. Missing/null keeps the template default. */
  footerFontSizePt?: number | null;
  borderEnabled: boolean;
  borderColor: string | null;
  borderWidthMm: number;
  textFont: FontKey | null;
};

export type DossierChromeState = {
  version: 1;
  sync: boolean;
  shared: DossierChromeOptions;
  cv: DossierChromeOptions;
  letter: DossierChromeOptions;
};

export type DossierChromeHistorySnapshot = {
  version: 1;
  scope: DossierChromeScope;
  options: DossierChromeOptions;
};

export type DossierChromeContact = {
  name: string;
  address: string;
  place: string;
  phone: string;
  email: string;
};

export const DOSSIER_CHROME_STORAGE_KEY = "bewerbungsdossier:chrome:v1";
const LETTER_STORAGE_KEY = "anschreiben:v1";
const EVENT = "bewerbungsdossier-chrome-change";

export const DEFAULT_DOSSIER_CHROME_OPTIONS: DossierChromeOptions = {
  headerMode: "compact",
  headerShowName: true,
  headerShowAddress: true,
  headerShowPhone: true,
  headerShowEmail: true,
  headerDifferentFirstPage: false,
  headerHeightMm: null,
  headerGapMm: 12,
  headerContentOffsetYMm: 0,
  letterRecipientOffsetYMm: 0,
  headerTextLayout: "stacked",
  headerInlineSeparator: "dot",
  headerBackgroundColor: null,
  headerGradientColor: null,
  headerTextColor: null,
  headerFontSizePt: null,
  footerMode: "compact",
  footerHeightMm: null,
  footerContentOffsetYMm: 0,
  footerTextLayout: "inline",
  footerBackgroundColor: null,
  footerGradientColor: null,
  footerTextColor: null,
  footerFontSizePt: null,
  borderEnabled: false,
  borderColor: null,
  borderWidthMm: 0.6,
  textFont: null,
};

export const CANONICAL_DOSSIER_CHROME_OPTIONS: DossierChromeOptions = {
  ...DEFAULT_DOSSIER_CHROME_OPTIONS,
  headerMode: CANONICAL_DOSSIER_PRESENTATION.letter.headerMode,
  footerMode: CANONICAL_DOSSIER_PRESENTATION.letter.footerMode,
};

export const DEFAULT_DOSSIER_CHROME_STATE: DossierChromeState = {
  version: 1,
  sync: true,
  shared: { ...CANONICAL_DOSSIER_CHROME_OPTIONS },
  cv: { ...CANONICAL_DOSSIER_CHROME_OPTIONS },
  letter: { ...CANONICAL_DOSSIER_CHROME_OPTIONS },
};

let cached: DossierChromeState | null = null;
registerDossierStorageReset(() => {
  cached = null;
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const hasOwn = (value: Record<string, unknown>, key: string) =>
  Object.prototype.hasOwnProperty.call(value, key);

function normalizedMm(value: unknown, min: number, max: number): number | null {
  if (value === null || value === undefined || value === "") return null;
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return null;
  return Math.min(max, Math.max(min, Math.round(numeric * 10) / 10));
}

function normalizedOffsetMm(value: unknown, min: number, max: number, fallback = 0): number {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(max, Math.max(min, Math.round(numeric * 10) / 10));
}

function normalizedColor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const color = value.trim();
  return /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : null;
}

function normalizedFont(value: unknown): FontKey | null {
  return typeof value === "string" && value in FONT_LABELS ? (value as FontKey) : null;
}

function normalizedChromeFontSize(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return null;
  return Math.min(30, Math.max(6, Math.round(numeric * 2) / 2));
}

function normalizedBorderWidth(value: unknown, fallback: number): number {
  const normalized = normalizedMm(value, 0.2, 3);
  return normalized ?? fallback;
}

function normalizedHeaderInlineSeparator(
  value: unknown,
  fallback: DossierChromeInlineSeparator = "dot",
): DossierChromeInlineSeparator {
  if (value === "icons") return "dot";
  return value === "dot" || value === "slash" || value === "pipe" || value === "space"
    ? value
    : fallback;
}

function normalizeOptions(
  value: unknown,
  fallback = DEFAULT_DOSSIER_CHROME_OPTIONS,
): DossierChromeOptions {
  if (!isRecord(value)) return { ...fallback };
  return {
    headerMode:
      value.headerMode === "compact" ||
      value.headerMode === "contact" ||
      value.headerMode === "none"
        ? value.headerMode
        : fallback.headerMode,
    headerShowName: value.headerShowName !== false,
    headerShowAddress: value.headerShowAddress !== false,
    headerShowPhone: value.headerShowPhone !== false,
    headerShowEmail: value.headerShowEmail !== false,
    headerDifferentFirstPage:
      typeof value.headerDifferentFirstPage === "boolean"
        ? value.headerDifferentFirstPage
        : (fallback.headerDifferentFirstPage ?? false),
    headerContinuationMode: hasOwn(value, "headerContinuationMode")
      ? value.headerContinuationMode === "compact" ||
        value.headerContinuationMode === "contact" ||
        value.headerContinuationMode === "none"
        ? value.headerContinuationMode
        : undefined
      : fallback.headerContinuationMode,
    headerHeightMm: normalizedMm(value.headerHeightMm, 1, 80),
    headerGapMm: normalizedMm(value.headerGapMm, 0, 40) ?? fallback.headerGapMm ?? 12,
    headerContentOffsetYMm: normalizedOffsetMm(
      value.headerContentOffsetYMm,
      -12,
      12,
      fallback.headerContentOffsetYMm ?? 0,
    ),
    letterRecipientOffsetYMm: normalizedOffsetMm(
      value.letterRecipientOffsetYMm,
      -12,
      12,
      fallback.letterRecipientOffsetYMm ?? 0,
    ),
    headerTextLayout: value.headerTextLayout === "inline" ? "inline" : "stacked",
    // Before this field existed, horizontal contact rows always rendered with a
    // midpoint. Preserve that appearance for persisted legacy options that omit it.
    headerInlineSeparator:
      value.headerInlineSeparator === undefined
        ? "dot"
        : normalizedHeaderInlineSeparator(
            value.headerInlineSeparator,
            fallback.headerInlineSeparator ?? "dot",
          ),
    headerBackgroundColor: normalizedColor(value.headerBackgroundColor),
    headerGradientColor: normalizedColor(value.headerGradientColor),
    headerTextColor: normalizedColor(value.headerTextColor),
    headerFontSizePt: normalizedChromeFontSize(value.headerFontSizePt),
    footerMode:
      value.footerMode === "details" ||
      value.footerMode === "none" ||
      value.footerMode === "compact"
        ? value.footerMode
        : fallback.footerMode,
    footerHeightMm: normalizedMm(value.footerHeightMm, 1, 40),
    footerContentOffsetYMm: normalizedOffsetMm(
      value.footerContentOffsetYMm,
      -8,
      8,
      fallback.footerContentOffsetYMm ?? 0,
    ),
    footerTextLayout: value.footerTextLayout === "stacked" ? "stacked" : "inline",
    footerBackgroundColor: normalizedColor(value.footerBackgroundColor),
    footerGradientColor: normalizedColor(value.footerGradientColor),
    footerTextColor: normalizedColor(value.footerTextColor),
    footerFontSizePt: normalizedChromeFontSize(value.footerFontSizePt),
    borderEnabled:
      typeof value.borderEnabled === "boolean" ? value.borderEnabled : fallback.borderEnabled,
    borderColor: normalizedColor(value.borderColor),
    borderWidthMm: normalizedBorderWidth(value.borderWidthMm, fallback.borderWidthMm),
    textFont: normalizedFont(value.textFont),
  };
}

function optionsFromLegacyLetter(parsed: unknown): DossierChromeOptions | null {
  if (!isRecord(parsed) || !isRecord(parsed.design)) return null;
  const design = parsed.design;
  // Font synchronisation can create a font-only placeholder before the
  // letter editor is visited. It carries no legacy header to migrate.
  if (!isRecord(parsed.data) && Object.keys(design).every((key) => key === "font")) return null;
  return normalizeOptions({
    headerMode:
      design.headerMode ?? defaultHeaderModeForTemplate(String(design.template ?? "brief")),
    headerShowName: design.headerShowName,
    headerShowAddress: design.headerShowAddress,
    headerShowPhone: design.headerShowPhone,
    headerShowEmail: design.headerShowEmail,
    headerDifferentFirstPage:
      typeof design.headerDifferentFirstPage === "boolean" ? design.headerDifferentFirstPage : true,
    headerContinuationMode: design.headerContinuationMode,
    headerHeightMm: design.headerHeightMm,
    headerGapMm: design.headerGapMm,
    headerTextLayout: design.headerTextLayout,
    headerInlineSeparator: design.headerInlineSeparator,
    headerBackgroundColor: design.headerBackgroundColor,
    headerGradientColor: design.headerGradientColor,
    headerTextColor: design.chromeHeaderTextColor,
    headerFontSizePt: design.chromeHeaderFontSizePt,
    footerMode:
      design.footerMode === "attachments"
        ? "details"
        : (design.footerMode ?? defaultFooterModeForTemplate(String(design.template ?? "brief"))),
    footerHeightMm: design.footerHeightMm,
    footerTextLayout: design.footerTextLayout,
    footerBackgroundColor: design.footerBackgroundColor,
    footerGradientColor: design.footerGradientColor,
    footerTextColor: design.chromeFooterTextColor,
    footerFontSizePt: design.chromeFooterFontSizePt,
    borderEnabled: design.chromeBorderEnabled,
    borderColor: design.chromeBorderColor,
    borderWidthMm: design.chromeBorderWidthMm,
    textFont: design.chromeTextFont,
  });
}

function optionsFromSavedLetter(storage: Storage): DossierChromeOptions | null {
  try {
    const raw = storage.getItem(LETTER_STORAGE_KEY);
    return raw ? optionsFromLegacyLetter(JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

export function dossierChromeStateFromLegacyLetter(saved: unknown): DossierChromeState | null {
  const shared = optionsFromLegacyLetter(saved);
  return shared
    ? normalizeDossierChromeState({ sync: true, shared, cv: shared, letter: shared })
    : null;
}

export function normalizeDossierChromeState(value: unknown): DossierChromeState {
  if (!isRecord(value)) {
    return {
      ...DEFAULT_DOSSIER_CHROME_STATE,
      shared: { ...DEFAULT_DOSSIER_CHROME_STATE.shared },
      cv: { ...DEFAULT_DOSSIER_CHROME_STATE.cv },
      letter: { ...DEFAULT_DOSSIER_CHROME_STATE.letter },
    };
  }
  const legacyFallback = (branch: unknown, fallback: DossierChromeOptions) =>
    isRecord(branch) && !hasOwn(branch, "headerDifferentFirstPage")
      ? { ...fallback, headerDifferentFirstPage: true }
      : fallback;
  const shared = normalizeOptions(
    value.shared,
    legacyFallback(value.shared, CANONICAL_DOSSIER_CHROME_OPTIONS),
  );
  return {
    version: 1,
    sync: value.sync !== false,
    shared,
    cv: normalizeOptions(value.cv, legacyFallback(value.cv, shared)),
    letter: normalizeOptions(value.letter, legacyFallback(value.letter, shared)),
  };
}

/**
 * History is document-scoped. Persist only the effective chrome options of the
 * document that owns the history entry; never capture another document's
 * independent branch or the global sync flag.
 *
 * Existing history entries may still contain a full DossierChromeState. Passing
 * one here migrates it to the compact, scope-safe representation in memory.
 */
export function createDossierChromeHistorySnapshot(
  value: unknown,
  scope: DossierChromeScope,
): DossierChromeHistorySnapshot {
  if (isRecord(value) && value.scope === scope && isRecord(value.options)) {
    return {
      version: 1,
      scope,
      options: normalizeOptions(value.options),
    };
  }

  const state = normalizeDossierChromeState(value);
  const options = state.sync ? state.shared : state[scope];
  return {
    version: 1,
    scope,
    options: { ...options },
  };
}

/**
 * Restore one history snapshot into the current chrome topology. The current
 * sync mode stays authoritative: with sync off only the owning document branch
 * changes; with sync on only the shared branch changes. Latent CV/letter
 * branches are never rolled back by another document's history.
 */
export function restoreDossierChromeHistoryState(
  current: DossierChromeState,
  value: unknown,
): DossierChromeState {
  if (
    !isRecord(value) ||
    (value.scope !== "cv" && value.scope !== "letter") ||
    !isRecord(value.options)
  ) {
    return current;
  }

  const scope = value.scope as DossierChromeScope;
  const fallback = current.sync ? current.shared : current[scope];
  const options = normalizeOptions(value.options, fallback);

  if (current.sync) {
    return {
      ...current,
      shared: options,
    };
  }

  return {
    ...current,
    [scope]: options,
  };
}

function read(): DossierChromeState {
  if (typeof window === "undefined") return normalizeDossierChromeState(null);
  try {
    const raw = window.localStorage?.getItem(DOSSIER_CHROME_STORAGE_KEY);
    if (raw) return normalizeDossierChromeState(JSON.parse(raw));

    // Ein bestehendes Anschreiben behält seine bisherige Kopf-/Fusswahl. Beim
    // ersten Start des gemeinsamen Systems wird sie zur gemeinsamen Vorgabe.
    if (window.localStorage) {
      const migrated = optionsFromSavedLetter(window.localStorage);
      if (migrated) {
        return {
          version: 1,
          sync: true,
          shared: migrated,
          cv: { ...migrated },
          letter: { ...migrated },
        };
      }
    }
  } catch {
    // Blockierter oder beschädigter Storage fällt auf sichere Defaults zurück.
  }
  return normalizeDossierChromeState(null);
}

function mirrorLegacyLetterDesign(next: DossierChromeState) {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    const raw = window.localStorage.getItem(LETTER_STORAGE_KEY);
    if (!raw) return;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !isRecord(parsed.design)) return;

    const options = next.sync ? next.shared : next.letter;
    const footerMode = options.footerMode === "details" ? "attachments" : options.footerMode;
    const design = parsed.design;
    const designMatches =
      design.headerMode === options.headerMode &&
      design.headerShowName === options.headerShowName &&
      design.headerShowAddress === options.headerShowAddress &&
      design.headerShowPhone === options.headerShowPhone &&
      design.headerShowEmail === options.headerShowEmail &&
      design.headerDifferentFirstPage === (options.headerDifferentFirstPage ?? false) &&
      design.headerContinuationMode === options.headerContinuationMode &&
      design.headerHeightMm === options.headerHeightMm &&
      design.headerGapMm === (options.headerGapMm ?? 12) &&
      design.headerTextLayout === options.headerTextLayout &&
      design.headerInlineSeparator === (options.headerInlineSeparator ?? "dot") &&
      design.headerBackgroundColor === options.headerBackgroundColor &&
      design.headerGradientColor === options.headerGradientColor &&
      design.chromeHeaderTextColor === options.headerTextColor &&
      design.chromeHeaderFontSizePt === options.headerFontSizePt &&
      design.footerMode === footerMode &&
      design.footerHeightMm === options.footerHeightMm &&
      design.footerTextLayout === options.footerTextLayout &&
      design.footerBackgroundColor === options.footerBackgroundColor &&
      design.footerGradientColor === options.footerGradientColor &&
      design.chromeFooterTextColor === options.footerTextColor &&
      design.chromeFooterFontSizePt === options.footerFontSizePt &&
      design.chromeBorderEnabled === options.borderEnabled &&
      design.chromeBorderColor === options.borderColor &&
      design.chromeBorderWidthMm === options.borderWidthMm &&
      design.chromeTextFont === options.textFont;
    if (designMatches && parsed.chrome == null) return;

    const nextLetter: Record<string, unknown> = {
      ...parsed,
      design: {
        ...design,
        headerMode: options.headerMode,
        headerShowName: options.headerShowName,
        headerShowAddress: options.headerShowAddress,
        headerShowPhone: options.headerShowPhone,
        headerShowEmail: options.headerShowEmail,
        headerDifferentFirstPage: options.headerDifferentFirstPage ?? true,
        headerContinuationMode: options.headerContinuationMode,
        headerHeightMm: options.headerHeightMm,
        headerGapMm: options.headerGapMm ?? 12,
        headerTextLayout: options.headerTextLayout,
        headerInlineSeparator: options.headerInlineSeparator ?? "dot",
        headerBackgroundColor: options.headerBackgroundColor,
        headerGradientColor: options.headerGradientColor,
        chromeHeaderTextColor: options.headerTextColor,
        chromeHeaderFontSizePt: options.headerFontSizePt,
        footerMode,
        footerHeightMm: options.footerHeightMm,
        footerTextLayout: options.footerTextLayout,
        footerBackgroundColor: options.footerBackgroundColor,
        footerGradientColor: options.footerGradientColor,
        chromeFooterTextColor: options.footerTextColor,
        chromeFooterFontSizePt: options.footerFontSizePt,
        chromeBorderEnabled: options.borderEnabled,
        chromeBorderColor: options.borderColor,
        chromeBorderWidthMm: options.borderWidthMm,
        chromeTextFont: options.textFont,
      },
    };
    // `bewerbungsdossier:chrome:v1` is the only live authority. Strip old
    // embedded copies whenever the compatibility design mirror is touched.
    delete nextLetter.chrome;
    window.localStorage.setItem(LETTER_STORAGE_KEY, JSON.stringify(nextLetter));
  } catch (error) {
    reportDossierStorageWriteFailure(error);
    // Der neue gemeinsame Speicher bleibt die kanonische Quelle. Die Spiegelung
    // existiert nur für ältere Einzelbrief-Stände und Browser-Automation.
  }
}

function store(next: DossierChromeState) {
  cached = next;
  if (typeof window === "undefined") return;
  try {
    window.localStorage?.setItem(DOSSIER_CHROME_STORAGE_KEY, JSON.stringify(next));
    mirrorLegacyLetterDesign(next);
  } catch (error) {
    reportDossierStorageWriteFailure(error);
    // Der laufende Tab reagiert weiterhin über das Event.
  }
  if (typeof window.dispatchEvent === "function" && typeof CustomEvent !== "undefined") {
    window.dispatchEvent(new CustomEvent(EVENT));
  }
}

export function getDossierChromeState(): DossierChromeState {
  if (!cached) cached = read();
  return cached;
}

export function getDossierChromeOptions(scope: DossierChromeScope): DossierChromeOptions {
  const state = getDossierChromeState();
  return state.sync ? state.shared : state[scope];
}

export function patchDossierChromeState(
  state: DossierChromeState,
  scope: DossierChromeScope,
  patch: Partial<DossierChromeOptions>,
): DossierChromeState {
  if (state.sync) {
    return {
      ...state,
      shared: normalizeOptions({ ...state.shared, ...patch }, state.shared),
    };
  }
  return {
    ...state,
    [scope]: normalizeOptions({ ...state[scope], ...patch }, state[scope]),
  };
}

export function patchDossierChrome(
  scope: DossierChromeScope,
  patch: Partial<DossierChromeOptions>,
) {
  store(patchDossierChromeState(getDossierChromeState(), scope, patch));
}

export function setDossierChromeSyncState(
  state: DossierChromeState,
  scope: DossierChromeScope,
  sync: boolean,
): DossierChromeState {
  if (state.sync === sync) return state;
  if (sync) {
    const source = state[scope];
    // Recipient placement belongs to the motivation letter, not to the shared
    // header/footer topology. Re-enabling sync from the CV must therefore keep
    // the letter branch's recipient offset instead of reviving the CV's dormant copy.
    const letterRecipientOffsetYMm =
      state.letter.letterRecipientOffsetYMm ?? state.shared.letterRecipientOffsetYMm ?? 0;
    return {
      ...state,
      sync: true,
      shared: { ...source, letterRecipientOffsetYMm },
    };
  }
  return {
    ...state,
    sync: false,
    cv: { ...state.shared },
    letter: { ...state.shared },
  };
}

export function setDossierChromeSync(scope: DossierChromeScope, sync: boolean) {
  store(setDossierChromeSyncState(getDossierChromeState(), scope, sync));
}

export function subscribeDossierChrome(onChange: () => void) {
  if (typeof window === "undefined" || typeof window.addEventListener !== "function") {
    return () => {};
  }
  const local = () => onChange();
  const storage = (event: StorageEvent) => {
    if (event.key !== DOSSIER_CHROME_STORAGE_KEY) return;
    cached = read();
    onChange();
  };
  window.addEventListener(EVENT, local);
  window.addEventListener("storage", storage);
  return () => {
    window.removeEventListener(EVENT, local);
    window.removeEventListener("storage", storage);
  };
}

export function readPortableDossierChromeState(): DossierChromeState {
  return getDossierChromeState();
}

export function applyPortableDossierChromeState(
  value: unknown,
  { replaceExisting = false }: { replaceExisting?: boolean } = {},
) {
  const current = getDossierChromeState();
  const historyRestored = restoreDossierChromeHistoryState(current, value);
  if (historyRestored !== current) {
    store(historyRestored);
    return;
  }

  if (!replaceExisting && typeof window !== "undefined") {
    try {
      const existing = window.localStorage?.getItem(DOSSIER_CHROME_STORAGE_KEY);
      if (existing) {
        // Ein eingebetteter Letter-Snapshot ist nur noch Kompatibilitätsdaten.
        // Sobald die dedizierte Dossier-Quelle existiert, darf er sie nicht
        // beim Öffnen oder bei einem Fokuswechsel zurückrollen.
        cached = normalizeDossierChromeState(JSON.parse(existing));
        return;
      }
    } catch {
      // Beschädigter kanonischer Speicher darf durch einen portablen Stand
      // repariert werden.
    }
  }
  store(normalizeDossierChromeState(value));
}

/**
 * Resolve the semantic header for one page. An explicit continuation choice
 * wins on page 2+, while old projects that do not contain the new field keep
 * the historical reduced-contact continuation exactly as before.
 */
export function effectiveDossierHeaderModeForOptions(
  options: DossierChromeOptions,
  pageIndex = 0,
): DossierHeaderMode {
  if (
    pageIndex > 0 &&
    options.headerDifferentFirstPage !== false &&
    options.headerContinuationMode !== undefined
  ) {
    return options.headerContinuationMode;
  }
  return options.headerMode;
}

export function hasReducedContinuationHeader(
  options: {
    headerMode?: string;
    headerDifferentFirstPage?: boolean;
    headerContinuationMode?: string;
  },
  pageIndex: number,
): boolean {
  return (
    pageIndex > 0 &&
    options.headerDifferentFirstPage !== false &&
    options.headerContinuationMode === undefined &&
    options.headerMode === "contact"
  );
}

export function dossierHeaderVisualHeightMmForOptions(
  options: DossierChromeOptions,
  pageIndex = 0,
): number {
  const mode = effectiveDossierHeaderModeForOptions(options, pageIndex);
  if (mode === "none") return 0;

  const custom = options.headerHeightMm;
  if (hasReducedContinuationHeader(options, pageIndex)) {
    return custom === null ? 8 : Math.min(18, Math.max(5, custom));
  }

  if (mode === "contact") {
    const min = options.headerTextLayout === "stacked" ? 18 : 10;
    const automatic = options.headerTextLayout === "inline" ? 26 : 32;
    return custom === null ? automatic : Math.min(80, Math.max(min, custom));
  }
  if (mode === "compact") return custom === null ? 4 : Math.min(80, Math.max(1, custom));
  return 0;
}

export function dossierHeaderContentTopMmForOptions(
  options: DossierChromeOptions,
  pageIndex = 0,
): number {
  const mode = effectiveDossierHeaderModeForOptions(options, pageIndex);
  if (mode === "none") return pageIndex > 0 ? 16 : 18;

  const height = dossierHeaderVisualHeightMmForOptions(options, pageIndex);
  const gap = Math.min(40, Math.max(0, options.headerGapMm ?? 12));
  if (pageIndex > 0 && options.headerDifferentFirstPage !== false) {
    const base = mode === "contact" ? Math.max(18, height + 10) : Math.max(18, height + 15);
    return base + gap;
  }
  const base = mode === "contact" ? Math.max(18, height + 9) : Math.max(18, height + 18);
  return base + gap;
}

export function dossierFooterVisualHeightMmForOptions(options: DossierChromeOptions): number {
  if (options.footerMode === "none") return 0;
  const custom = options.footerHeightMm;
  if (options.footerMode === "details") {
    return custom === null ? 10 : Math.min(40, Math.max(4, custom));
  }
  return custom === null ? 4 : Math.min(18, Math.max(1, custom));
}

export function dossierFooterContentBottomMmForOptions(options: DossierChromeOptions): number {
  if (options.footerMode === "none") return 10;
  const height = dossierFooterVisualHeightMmForOptions(options);
  return options.footerMode === "details" ? height + 10 : height + 14.6;
}

// Compatibility wrappers for callers that intentionally read the live store.
// Layout engines should use the pure option-based helpers above.
export function effectiveDossierHeaderMode(
  scope: DossierChromeScope,
  pageIndex = 0,
): DossierHeaderMode {
  return effectiveDossierHeaderModeForOptions(getDossierChromeOptions(scope), pageIndex);
}

export function dossierHeaderContentTopMm(scope: DossierChromeScope, pageIndex = 0): number {
  return dossierHeaderContentTopMmForOptions(getDossierChromeOptions(scope), pageIndex);
}

export function dossierHeaderVisualHeightMm(scope: DossierChromeScope, pageIndex = 0): number {
  return dossierHeaderVisualHeightMmForOptions(getDossierChromeOptions(scope), pageIndex);
}

export function dossierFooterContentBottomMm(scope: DossierChromeScope): number {
  return dossierFooterContentBottomMmForOptions(getDossierChromeOptions(scope));
}

export function dossierFooterVisualHeightMm(scope: DossierChromeScope): number {
  return dossierFooterVisualHeightMmForOptions(getDossierChromeOptions(scope));
}
