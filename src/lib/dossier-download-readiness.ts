import { letterReadiness } from "@/components/letter/preflight";
import { letterPdfDocumentFromSaved } from "@/lib/dossier-pdf-document";
import { LETTER_STORAGE_KEY, readStoredDossierPart } from "@/lib/dossier-project";

/** The complete dossier PDF and Word both require a finished letter. */
export function savedLetterReadyForDossier(): boolean {
  try {
    const letter = letterPdfDocumentFromSaved(readStoredDossierPart(LETTER_STORAGE_KEY));
    return !!letter && letterReadiness(letter.data).readyToSend;
  } catch {
    return false;
  }
}
