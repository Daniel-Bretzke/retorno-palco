export type SongType = 'chord' | 'pdf';

export interface SongMeta {
  id: string;
  title: string;
  artist: string;
  type: SongType;
  key?: string;
  capo?: number;
  transpose: number; // semitones (-11 to +11), used for chord songs
  fontSize?: number; // optional per-song font size override (px); undefined = use global setting
  content?: string; // raw chord/lyrics text, used for chord songs
  pdfFileName?: string;
  pdfPageCount?: number;
  createdAt: number;
  updatedAt: number;
}

export interface Setlist {
  id: string;
  name: string;
  songIds: string[];
  createdAt: number;
}

export interface StageSettings {
  fontSize: number; // px for chord/lyric text (e.g. 20 to 48)
  autoFit: boolean; // automatically maximize font size to fill screen
  columns: 1 | 2; // 1 or 2 pages side-by-side for text chords
  pdfTwoUp: boolean; // show 2 PDF pages side by side (default true)
  pdfInvert: boolean; // invert PDF colors for dark stage
  highContrast: boolean; // pure black background + bright amber chords
  showChordColors: boolean;
}

export type ParsedLineKind = 'chord' | 'lyric' | 'section' | 'empty' | 'pagebreak' | 'tab';

export interface ParsedLine {
  kind: ParsedLineKind;
  text: string;
  chords?: Array<{ chord: string; index: number }>;
}

export interface LineBlock {
  lines: ParsedLine[];
  forcePageBreakBefore?: boolean;
}
