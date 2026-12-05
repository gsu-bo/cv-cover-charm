import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, PanelLeft } from "lucide-react";

const nextStep = {
  cover: { to: "/lebenslauf", label: "Weiter zum Lebenslauf" },
  cv: { to: "/anschreiben", label: "Weiter zum Motivationsschreiben" },
  letter: { to: "/", label: "Zur Dossier-Übersicht" },
} as const;

export function EditorFormToggle({
  open,
  onToggle,
  mobileOnly,
}: {
  open: boolean;
  onToggle: () => void;
  mobileOnly?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label="Formular"
      aria-expanded={open}
      title={open ? "Formular ausblenden" : "Formular anzeigen"}
      onClick={onToggle}
      className={`inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-md border border-input px-2.5 text-xs font-medium hover:bg-accent sm:text-sm ${mobileOnly ? "md:hidden" : ""}`}
    >
      <PanelLeft aria-hidden="true" className="h-3.5 w-3.5" />
      <span>Formular</span>
    </button>
  );
}

export function MobileEditorDocumentTitle({ children }: { children: string }) {
  return (
    <h1 className="shrink-0 border-b border-border/70 bg-background px-3 py-1.5 text-sm font-semibold sm:hidden">
      {children}
    </h1>
  );
}

export function EditorNextDocument({
  part,
  onSave,
}: {
  part: keyof typeof nextStep;
  onSave: () => boolean;
}) {
  const [blocked, setBlocked] = useState(false);
  const { to, label } = nextStep[part];
  return (
    <nav aria-label="Nächster Dossierteil" className="grid gap-2 border-t pt-3 md:hidden">
      <Link
        to={to}
        onClick={(event) => {
          if (onSave()) {
            setBlocked(false);
            return;
          }
          event.preventDefault();
          setBlocked(true);
        }}
        className="inline-flex min-h-11 items-center justify-between gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
      >
        {label}
        <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" />
      </Link>
      {blocked ? (
        <p role="alert" className="text-xs text-destructive">
          Der Entwurf konnte nicht gespeichert werden. Du bleibst in diesem Formular.
        </p>
      ) : null}
    </nav>
  );
}
