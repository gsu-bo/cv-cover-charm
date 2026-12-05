import type { DatedRowGaps } from "./cv-dated-row-gaps";
import type { DossierAppSnapshot } from "./source";
import type { ParagraphFrameBlock, ImageBlock, TextStyle, Paragraph } from "./model";

/** A separate immutable capture, never part of saved semantic input. */
export type HeaderMeasurement = {
  heightMm: number;
  bodyTopMm: number;
  background: string;
  borderColor: string;
  borderMm: number;
  footer: {
    heightMm: number;
    background: string;
    borderColor: string;
    borderMm: number;
    opacity: number;
  };
  frames: ParagraphFrameBlock[];
  icons: ImageBlock[];
};
export type InteriorTextMetrics = {
  /** Document-owned CSS zoom, independent of the editor/browser view. */
  cvFlowScale?: number;
  /** Left and right section IDs from each unfragmented classic CV Masonry group. */
  cvMasonryColumns?: [string[], string[]][];
  version: 1;
  sourceKey: string;
  profile: string;
  headers: Partial<
    Record<"letter" | "cv", { first: HeaderMeasurement; continuation: HeaderMeasurement }>
  >;
  textRoles?: Record<
    string,
    {
      text: string;
      style: TextStyle;
      lineHeightPt: number;
      afterMm?: number;
      relativeLeading?: number;
    }
  >;
  cvEntryAdvances?: Record<string, { text: string; sizePt: number; bold: boolean; italic: boolean }>;
  cvDatedEntryGaps?: Record<string, DatedRowGaps>;
  cvRubricDisplay?: Record<string, { text: string; trackingPt?: number }>;
  reviewedStraightCvRuleInk?: Record<string, {
    text: string; regularMm: number; boldMm: number; capsMm: number; capsBoldMm: number;
  }>;
  reviewedStraightCvRules?: Record<string, NonNullable<Paragraph["flowSurface"]>>;
  plainCvRules?: Record<string, NonNullable<Paragraph["flowSurface"]>>;
  rubrics?: Record<
    string,
    {
      text: string;
      style: TextStyle;
      lineHeightPt: number;
      surface: NonNullable<Paragraph["flowSurface"]>;
      sectionLeadMm?: number;
    }
  >;
};
export const interiorMetricsKey = (source: DossierAppSnapshot) => JSON.stringify(source);

/** Fresh measurements of the existing classic personal header, never saved data. */
export type CvPersonalHeaderMetrics = {
  version: 1;
  sourceKey: string;
  profile: string;
  valueOffsetMm: number;
  personalGapMm: number;
  contactTopGapMm: number;
  paragraphs: Record<string, { style: TextStyle; lineHeightPt: number; afterMm: number }>;
};

export type ClassicCvBodyMetrics = {
  firstTopMm: number;
  headerHeightMm: number;
  headerAfterMm?: number;
  headerContentInsetLeftMm: number;
  headerContentInsetRightMm: number;
  leftMm: number;
  rightMm: number;
  rightPhotoInsetMm?: number;
  leftPhotoInsetMm?: number;
  photoYOffsetMm?: number;
};
