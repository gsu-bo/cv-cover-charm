import { ChevronRight, Download } from "lucide-react";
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

const formatMissingItems = new Intl.ListFormat("de-CH");

/** Eine Kachel pro Dossierteil: direkter Einstieg und aktueller Stand. */
function DocumentCard({
  to,
  title,
  ready,
  missing,
  art,
}: {
  to: "/titelblatt" | "/lebenslauf" | "/anschreiben";
  title: string;
  ready: boolean;
  missing?: string;
  art: ReactNode;
}) {
  return (
    <Link
      to={to}
      className="group flex min-w-0 items-center gap-3 rounded-xl border border-border/80 bg-card p-3 text-left shadow-sm transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:flex-col md:items-stretch md:gap-0 md:p-0"
    >
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-muted/50 p-1.5 md:h-36 md:w-full md:rounded-none md:rounded-t-xl md:border-b md:border-border/70 md:p-3">
        {art}
      </div>
      <div className="flex min-w-0 flex-1 items-center gap-2 md:p-4">
        <div className="min-w-0 flex-1">
          <span className="block break-words text-base font-semibold tracking-tight">{title}</span>
          <span
            className={ready ? "text-xs font-medium text-primary" : "text-xs text-muted-foreground"}
          >
            {ready ? "Bereit" : missing ? `Offen · Fehlt: ${missing}` : "Offen"}
          </span>
        </div>
        <ChevronRight
          aria-hidden="true"
          className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-primary"
        />
      </div>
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
  const missingLetterFields = readiness.missingLetterFields.length
    ? formatMissingItems.format(readiness.missingLetterFields)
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

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-5 px-4 py-5 sm:justify-center sm:gap-7 sm:px-6 sm:py-10">
        <nav aria-label="Dossierteile" className="grid grid-cols-1 gap-2.5 md:grid-cols-3 md:gap-4">
          <DocumentCard
            to="/titelblatt"
            title="Titelblatt"
            ready={readiness.cover}
            art={<CoverArt />}
          />
          <DocumentCard to="/lebenslauf" title="Lebenslauf" ready={readiness.cv} art={<CvArt />} />
          <DocumentCard
            to="/anschreiben"
            title="Motivationsschreiben"
            ready={readiness.letter && !missingLetterFields}
            missing={missingLetterFields}
            art={<LetterArt />}
          />
        </nav>

        <div className="flex flex-col items-start gap-2 border-t border-border/70 pt-4">
          <button
            type="button"
            disabled={!readiness.complete}
            aria-describedby={readiness.complete ? undefined : "dossier-download-hint"}
            onClick={openDossierReview}
            className="inline-flex min-h-10 items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
          >
            <Download aria-hidden="true" className="h-4 w-4" />
            Gesamtdossier herunterladen
          </button>
          {!readiness.complete && (
            <p id="dossier-download-hint" className="text-xs text-muted-foreground">
              Das Dossier lässt sich herunterladen, wenn alle drei Dokumente ausgefüllt sind.
            </p>
          )}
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
