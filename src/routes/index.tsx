import { createFileRoute, Link } from "@tanstack/react-router";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { ThemeToggle } from "@/components/cover/ThemeToggle";
import {
  DossierExportDialog,
  type DossierExportFormat,
} from "@/components/dossier/DossierExportDialog";
import { DossierPdfCanvas } from "@/components/dossier/DossierPdfCanvas";
import { DossierNativePrintRoot } from "@/components/dossier/DossierNativePrintRoot";
import { useDossierNativePrint } from "@/components/dossier/useDossierNativePrint";
import { ProjectLoadButton } from "@/components/dossier/ProjectFileControls";
import { letterReadiness } from "@/components/letter/preflight";
import type { CvLayoutWarning } from "@/components/cv/CvCanvas";
import {
  coverPdfDocumentFromSaved,
  coverPdfHasContent,
  cvPdfDocumentFromSaved,
  cvPdfHasContent,
  letterPdfDocumentFromSaved,
  type CoverPdfDocument,
  type CvPdfDocument,
  type LetterPdfDocument,
} from "@/lib/dossier-pdf-document";
import { downloadCombinedDossierPdf } from "@/lib/dossier-pdf";
import type { PdfAdvisoryConsent } from "@/lib/pdf-preflight";
import { downloadDossierProjectFromBrowser } from "@/lib/dossier-project-file";
import { docxDownloadErrorMessage } from "@/lib/docx-next/app-source";
import {
  COVER_STORAGE_KEY,
  CV_STORAGE_KEY,
  LETTER_STORAGE_KEY,
  readStoredDossierPart,
} from "@/lib/dossier-project";
import {
  DEFAULT_DOSSIER_CHROME_STATE,
  getDossierChromeState,
  subscribeDossierChrome,
} from "@/lib/dossier-chrome";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Bewerbungsdossier – Titelblatt, Motivationsschreiben und Lebenslauf" },
      {
        name: "description",
        content:
          "Titelblatt, Motivationsschreiben und Lebenslauf für deine Lehrstellenbewerbung in der Schweiz – im gleichen Design.",
      },
    ],
  }),
  component: Start,
});

type DossierDocuments = {
  cover: CoverPdfDocument | null;
  letter: LetterPdfDocument | null;
  cv: CvPdfDocument | null;
};

type DossierReadiness = {
  cover: boolean;
  letter: boolean;
  cv: boolean;
  missingLetterFields: string[];
  complete: boolean;
};

function readDossierDocuments(): DossierDocuments {
  return {
    cover: coverPdfDocumentFromSaved(readStoredDossierPart(COVER_STORAGE_KEY)),
    letter: letterPdfDocumentFromSaved(readStoredDossierPart(LETTER_STORAGE_KEY)),
    cv: cvPdfDocumentFromSaved(readStoredDossierPart(CV_STORAGE_KEY)),
  };
}

function dossierReadiness(documents: DossierDocuments): DossierReadiness {
  const cover = !!documents.cover && coverPdfHasContent(documents.cover.data);
  const letterState = documents.letter ? letterReadiness(documents.letter.data) : null;
  const letter = letterState?.started ?? false;
  const missingLetterFields = letterState?.started ? letterState.missing : [];
  const cv = !!documents.cv && cvPdfHasContent(documents.cv.data);
  return {
    cover,
    letter,
    cv,
    missingLetterFields,
    complete: cover && letter && missingLetterFields.length === 0 && cv,
  };
}

const DOSSIER_PARTS = [
  { key: "cover", label: "Titelblatt", to: "/titelblatt" },
  { key: "letter", label: "Motivationsschreiben", to: "/anschreiben" },
  { key: "cv", label: "Lebenslauf", to: "/lebenslauf" },
] as const;
const formatMissingItems = new Intl.ListFormat("de-CH");

/** Eine Kachel des Startbildschirms. */
function Card({
  to,
  onClick,
  title,
  text,
  hint,
  art,
  details,
  actions,
  disabled = false,
}: {
  to?: string;
  onClick?: () => void;
  title: string;
  text: string;
  hint: string;
  art: ReactNode;
  details?: string;
  actions?: ReactNode;
  disabled?: boolean;
}) {
  const content = (
    <>
      {/* Kleine Vorschau statt eines Symbols – man sieht, was einen erwartet. */}
      <div className="relative flex h-44 items-center justify-center overflow-hidden border-b border-border/70 bg-gradient-to-br from-primary/[0.06] via-muted/25 to-background p-4">
        <div className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-primary/45 to-transparent opacity-70" />
        <div className="relative h-full transition-transform duration-300 ease-out group-hover:-translate-y-1 group-hover:scale-[1.035]">
          {art}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-5">
        <span className="text-lg font-semibold tracking-tight">{title}</span>
        <span className="text-sm leading-relaxed text-muted-foreground">{text}</span>
        <span
          className={`mt-auto w-fit pt-4 text-sm font-semibold transition-[transform,color] duration-200 ${
            disabled ? "text-muted-foreground" : "text-primary group-hover:translate-x-0.5"
          }`}
        >
          {hint}
        </span>
        {details ? <span className="text-sm text-muted-foreground">{details}</span> : null}
      </div>
    </>
  );

  const className =
    "group relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border/80 bg-card text-left shadow-sm transition-[transform,box-shadow,border-color] duration-300 ease-out hover:-translate-y-1 hover:border-primary/40 hover:shadow-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

  if (onClick && disabled) {
    return (
      <div className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm">
        <button
          type="button"
          disabled
          className="flex flex-1 cursor-not-allowed flex-col text-left"
        >
          {content}
        </button>
        {actions}
      </div>
    );
  }

  if (!to && !onClick) {
    return (
      <div
        className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border/70 bg-card text-left opacity-75 shadow-sm"
        aria-disabled="true"
      >
        {content}
      </div>
    );
  }

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={className}>
        {content}
      </button>
    );
  }

  return (
    <Link to={to!} className={className}>
      {content}
    </Link>
  );
}

/** Miniatur eines Titelblatts: grosse Fläche, wenig Text. */
function CoverArt() {
  return (
    <svg viewBox="0 0 74 105" className="h-full w-auto drop-shadow-md" aria-hidden="true">
      <rect
        width="74"
        height="105"
        rx="2"
        fill="var(--color-background)"
        stroke="var(--color-border)"
      />
      <circle cx="52" cy="24" r="14" fill="var(--color-primary)" opacity="0.15" />
      <circle cx="52" cy="24" r="9" fill="var(--color-primary)" opacity="0.55" />
      <rect x="10" y="52" width="12" height="2.4" rx="1.2" fill="var(--color-primary)" />
      <rect x="10" y="59" width="44" height="6" rx="1" fill="var(--color-foreground)" />
      <rect
        x="10"
        y="69"
        width="26"
        height="3"
        rx="1"
        fill="var(--color-foreground)"
        opacity="0.6"
      />
      <rect
        x="10"
        y="88"
        width="22"
        height="2"
        rx="1"
        fill="var(--color-foreground)"
        opacity="0.3"
      />
      <rect
        x="10"
        y="92"
        width="18"
        height="2"
        rx="1"
        fill="var(--color-foreground)"
        opacity="0.3"
      />
      <rect
        x="44"
        y="88"
        width="20"
        height="2"
        rx="1"
        fill="var(--color-foreground)"
        opacity="0.3"
      />
      <rect
        x="44"
        y="92"
        width="16"
        height="2"
        rx="1"
        fill="var(--color-foreground)"
        opacity="0.3"
      />
    </svg>
  );
}

/** Miniatur eines Lebenslaufs: viel Text, blasser Hintergrund. */
function CvArt() {
  return (
    <svg viewBox="0 0 74 105" className="h-full w-auto drop-shadow-md" aria-hidden="true">
      <rect
        width="74"
        height="105"
        rx="2"
        fill="var(--color-background)"
        stroke="var(--color-border)"
      />
      <circle cx="60" cy="16" r="10" fill="var(--color-primary)" opacity="0.12" />
      <circle cx="13" cy="15" r="7" fill="var(--color-primary)" opacity="0.5" />
      <rect x="24" y="11" width="26" height="4" rx="1" fill="var(--color-foreground)" />
      <rect
        x="24"
        y="18"
        width="18"
        height="2.4"
        rx="1"
        fill="var(--color-foreground)"
        opacity="0.5"
      />
      {[30, 50, 70].map((y) => (
        <g key={y}>
          <rect x="10" y={y} width="14" height="2.4" rx="1.2" fill="var(--color-primary)" />
          {[0, 5, 10].map((d) => (
            <rect
              key={d}
              x="10"
              y={y + 6 + d}
              width={d === 10 ? 38 : 54}
              height="2"
              rx="1"
              fill="var(--color-foreground)"
              opacity="0.35"
            />
          ))}
        </g>
      ))}
    </svg>
  );
}

/** Miniatur eines Motivationsschreibens: klare Briefstruktur und viel Fliesstext. */
function LetterArt() {
  return (
    <svg viewBox="0 0 74 105" className="h-full w-auto drop-shadow-md" aria-hidden="true">
      <rect
        width="74"
        height="105"
        rx="2"
        fill="var(--color-background)"
        stroke="var(--color-border)"
      />
      <rect x="8" y="8" width="58" height="6" rx="1" fill="var(--color-primary)" opacity="0.18" />
      <rect x="10" y="10" width="22" height="2" rx="1" fill="var(--color-primary)" />
      <rect
        x="10"
        y="23"
        width="24"
        height="2"
        rx="1"
        fill="var(--color-foreground)"
        opacity="0.3"
      />
      <rect
        x="10"
        y="27"
        width="20"
        height="2"
        rx="1"
        fill="var(--color-foreground)"
        opacity="0.3"
      />
      <rect
        x="44"
        y="34"
        width="20"
        height="2"
        rx="1"
        fill="var(--color-foreground)"
        opacity="0.3"
      />
      <rect
        x="10"
        y="43"
        width="42"
        height="3"
        rx="1"
        fill="var(--color-foreground)"
        opacity="0.75"
      />
      {[53, 58, 63, 71, 76, 81].map((y, index) => (
        <rect
          key={y}
          x="10"
          y={y}
          width={index === 2 || index === 5 ? 42 : 54}
          height="2"
          rx="1"
          fill="var(--color-foreground)"
          opacity="0.32"
        />
      ))}
      <rect x="10" y="92" width="18" height="2" rx="1" fill="var(--color-primary)" opacity="0.7" />
    </svg>
  );
}

/** Miniatur des Gesamtdossiers: mehrere zusammengehörige A4-Seiten. */
function DossierArt() {
  return (
    <svg viewBox="0 0 92 105" className="h-full w-auto drop-shadow-md" aria-hidden="true">
      <rect
        x="28"
        y="7"
        width="56"
        height="88"
        rx="2"
        fill="var(--color-muted)"
        stroke="var(--color-border)"
      />
      <rect
        x="18"
        y="11"
        width="56"
        height="88"
        rx="2"
        fill="var(--color-background)"
        stroke="var(--color-border)"
      />
      <rect
        x="8"
        y="15"
        width="56"
        height="88"
        rx="2"
        fill="var(--color-background)"
        stroke="var(--color-border)"
      />
      <rect x="15" y="25" width="10" height="2.5" rx="1" fill="var(--color-primary)" />
      <rect x="15" y="32" width="34" height="5" rx="1" fill="var(--color-foreground)" />
      {[48, 54, 60, 70, 76, 82].map((y, index) => (
        <rect
          key={y}
          x="15"
          y={y}
          width={index === 2 || index === 5 ? 30 : 40}
          height="2"
          rx="1"
          fill="var(--color-foreground)"
          opacity="0.28"
        />
      ))}
      <path
        d="M67 68v17m0 0-6-6m6 6 6-6"
        fill="none"
        stroke="var(--color-primary)"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Start() {
  const chromeState = useSyncExternalStore(
    subscribeDossierChrome,
    getDossierChromeState,
    () => DEFAULT_DOSSIER_CHROME_STATE,
  );
  const [documents, setDocuments] = useState<DossierDocuments>({
    cover: null,
    letter: null,
    cv: null,
  });
  const [reviewOpen, setReviewOpen] = useState(false);
  const [warnings, setWarnings] = useState<CvLayoutWarning[] | null>(null);
  const [cvPageCount, setCvPageCount] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [dossierNote, setDossierNote] = useState<string | null>(null);
  const dossierExportRef = useRef<HTMLDivElement>(null);
  const nativePrint = useDossierNativePrint(dossierExportRef);

  const refreshDocuments = useCallback(() => {
    const next = readDossierDocuments();
    // Returning from another window must not restart a settled paginator when
    // the saved content is unchanged. Real storage edits still replace it.
    setDocuments((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
  }, []);

  useEffect(() => {
    refreshDocuments();
    const onStorage = (event: StorageEvent) => {
      if (
        event.key === COVER_STORAGE_KEY ||
        event.key === LETTER_STORAGE_KEY ||
        event.key === CV_STORAGE_KEY
      ) {
        refreshDocuments();
      }
    };
    window.addEventListener("focus", refreshDocuments);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("focus", refreshDocuments);
      window.removeEventListener("storage", onStorage);
    };
  }, [refreshDocuments]);

  const readiness = useMemo(() => dossierReadiness(documents), [documents]);
  const missingParts = DOSSIER_PARTS.filter((part) => !readiness[part.key]);
  const missingLinks = DOSSIER_PARTS.filter(
    (part) =>
      !readiness[part.key] || (part.key === "letter" && readiness.missingLetterFields.length),
  );
  const missingLetterNote = readiness.missingLetterFields.length
    ? `Im Motivationsschreiben fehlen: ${formatMissingItems.format(readiness.missingLetterFields)}.`
    : undefined;
  const projectAvailable = !!(documents.cover || documents.letter || documents.cv);

  const openDossierReview = () => {
    const freshDocuments = readDossierDocuments();
    setDocuments(freshDocuments);
    if (!dossierReadiness(freshDocuments).complete) return;
    setDossierNote(null);
    setWarnings(null);
    setCvPageCount(0);
    setReviewOpen(true);
  };

  const closeDossierReview = useCallback(() => {
    if (!downloading) setReviewOpen(false);
  }, [downloading]);

  const receiveWarnings = useCallback((next: CvLayoutWarning[]) => {
    setWarnings((current) => {
      const before = current?.map((warning) => `${warning.id}:${warning.message}`).join("|");
      const after = next.map((warning) => `${warning.id}:${warning.message}`).join("|");
      return before === after ? current : next;
    });
  }, []);

  const downloadDossier = async (consent?: PdfAdvisoryConsent) => {
    const root = dossierExportRef.current;
    if (!root || !readiness.complete) {
      setDossierNote("Das Dossier ist noch nicht vollständig.");
      return;
    }

    const coverName = documents.cover
      ? [documents.cover.data.vorname, documents.cover.data.nachname].filter(Boolean).join(" ")
      : "";
    const cvName = documents.cv
      ? [documents.cv.data.person.vorname, documents.cv.data.person.nachname]
          .filter(Boolean)
          .join(" ")
      : "";
    const author = coverName || cvName || "Bewerbungsdossier";
    const fileName =
      author === "Bewerbungsdossier" ? "Bewerbungsdossier.pdf" : `Bewerbungsdossier-${author}.pdf`;

    setDownloading(true);
    try {
      await downloadCombinedDossierPdf(
        root,
        fileName,
        {
          title: `Bewerbungsdossier – ${author}`,
          author,
          subject: "Lehrstellenbewerbung",
          keywords: "Bewerbung, Titelblatt, Motivationsschreiben, Lebenslauf",
        },
        consent,
      );
      setReviewOpen(false);
      setDossierNote("Gesamtdossier wurde als PDF erstellt.");
    } catch (error) {
      setDossierNote(
        error instanceof Error ? error.message : "Das Gesamtdossier konnte nicht erstellt werden.",
      );
    } finally {
      setDownloading(false);
    }
  };

  const downloadProject = () => {
    const freshDocuments = readDossierDocuments();
    if (!freshDocuments.cover && !freshDocuments.letter && !freshDocuments.cv) {
      setDossierNote("Noch keine Dossierdaten zum Sichern vorhanden.");
      return;
    }
    downloadDossierProjectFromBrowser();
    setReviewOpen(false);
    setDossierNote("Projekt wurde als JSON-Datei gespeichert.");
  };

  const downloadDocx = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const { downloadSavedDossierDocxNext } = await import("@/lib/dossier-docx-next-export");
      await downloadSavedDossierDocxNext();
      setReviewOpen(false);
      setDossierNote("DOCX-Datei wurde erstellt.");
    } catch (error) {
      setDossierNote(docxDownloadErrorMessage(error));
    } finally {
      setDownloading(false);
    }
  };

  const downloadExport = async (format: DossierExportFormat, consent?: PdfAdvisoryConsent) => {
    if (format === "json") {
      downloadProject();
      return;
    }
    if (format === "docx") {
      await downloadDocx();
      return;
    }
    await downloadDossier(consent);
  };

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-background via-background to-muted/20">
      <header className="flex items-center gap-3 border-b border-border/70 bg-background/95 px-4 py-3 shadow-sm backdrop-blur sm:px-6">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-semibold sm:text-base">Bewerbungsdossier</h1>
          <p className="hidden truncate text-xs text-muted-foreground sm:block">
            Für die Lehrstellenbewerbung in der Schweiz
          </p>
        </div>
        <ProjectLoadButton />
        <ThemeToggle />
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center gap-6 px-4 py-10 sm:px-6">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Was möchtest du machen?
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Titelblatt, Motivationsschreiben und Lebenslauf gehören zusammen und verwenden dieselbe
            Designsprache.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Card
            to="/titelblatt"
            title="Titelblatt"
            text="Das Deckblatt deiner Bewerbung – mit Foto, Beruf und Empfänger."
            hint="Titelblatt gestalten →"
            art={<CoverArt />}
          />
          <Card
            to="/lebenslauf"
            title="Lebenslauf"
            text="Schule, Praktika, Sprachen und Hobbys – im gleichen Design."
            hint="Lebenslauf gestalten →"
            art={<CvArt />}
          />
          <Card
            to="/anschreiben"
            title="Motivationsschreiben"
            text="Dein persönliches Motivationsschreiben – passend zu Titelblatt und Lebenslauf."
            hint="Motivationsschreiben verfassen →"
            art={<LetterArt />}
          />
          <Card
            onClick={openDossierReview}
            title="Gesamtdossier herunterladen"
            text="Das fertige Dossier als PDF oder Word-Datei herunterladen."
            hint={
              readiness.complete
                ? "Format wählen →"
                : missingParts.length
                  ? `Noch offen: ${formatMissingItems.format(missingParts.map((part) => part.label))}`
                  : (missingLetterNote ?? "")
            }
            details={missingParts.length ? missingLetterNote : undefined}
            disabled={!readiness.complete}
            actions={
              missingLinks.length ? (
                <nav
                  aria-label="Offene Dossierteile bearbeiten"
                  className="flex flex-wrap gap-x-4 gap-y-1 px-5 pb-5 text-sm"
                >
                  {missingLinks.map((part) => (
                    <Link
                      key={part.key}
                      to={part.to}
                      className="rounded-sm py-1 font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {part.label} bearbeiten
                    </Link>
                  ))}
                </nav>
              ) : undefined
            }
            art={<DossierArt />}
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <button
            type="button"
            disabled={!projectAvailable || downloading}
            onClick={downloadProject}
            className="rounded-md border border-input bg-background px-3 py-2 text-sm font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
          >
            Projekt sichern
          </button>
          <span className="text-xs text-muted-foreground">
            Speichert deinen Zwischenstand als JSON-Datei zum Weiterbearbeiten.
          </span>
        </div>

        {dossierNote ? (
          <p
            role="status"
            className="rounded-lg border bg-muted/30 px-3 py-2 text-xs leading-relaxed text-muted-foreground"
          >
            {dossierNote}
          </p>
        ) : null}

        <p className="text-xs text-muted-foreground">
          Projektdateien und Exporte werden lokal erstellt. Es wird nichts hochgeladen.
        </p>
      </main>

      <DossierExportDialog
        open={reviewOpen && readiness.complete}
        cvPageCount={cvPageCount}
        warnings={warnings}
        coverChanged={false}
        downloading={downloading}
        showProjectOption={false}
        pdfAvailable={readiness.complete}
        onNativePrint={nativePrint.print}
        nativePrinting={nativePrint.printing}
        nativePrintError={nativePrint.error}
        onClose={closeDossierReview}
        onDownload={downloadExport}
      />

      {readiness.complete && (reviewOpen || downloading) ? (
        <DossierNativePrintRoot>
          <DossierPdfCanvas
            ref={dossierExportRef}
            cover={documents.cover}
            letter={documents.letter}
            cv={documents.cv}
            chromeState={chromeState}
            onCvLayoutWarnings={receiveWarnings}
            onCvPageCount={setCvPageCount}
          />
        </DossierNativePrintRoot>
      ) : null}
    </div>
  );
}
