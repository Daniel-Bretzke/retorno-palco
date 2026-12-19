import type { LineBlock, ParsedLine } from '../types';

const SHARP_NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NOTES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

const NOTE_TO_INDEX: Record<string, number> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  Fb: 4,
  'E#': 5,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
  Cb: 11,
  'B#': 0,
};

// Matches a valid guitar chord token, including Brazilian notation like C7M, F7M(9), Em7, F#m7(b5), G/B, Asus4, Bbmaj7, D7+, E9/G#
const CHORD_TOKEN_REGEX =
  /^([A-G])(#|b)?(m|maj|min|dim|aug|sus|add|M)?(\d{1,2})?(M|\+|\-|°|º)?(\([^)]+\)|[+°ºM]|sus[24]?|add\d+|maj\d+|dim\d*|aug\d*|m\d+|b\d+|#\d+)*(\/([A-G])(#|b)?)?$/;

const SECTION_REGEX = /^\[([^\]]+)\]\s*$|^((Intro|Refrão|Refrao|Verso|Estrofe|Ponte|Solo|Final|Pré-Refrão|Pre-Refrao|Chorus|Verse|Bridge|Outro|Interlúdio|Interludio|Parte\s*\d+)(\s*\d*)?:?)$/i;
const TAB_REGEX = /^[eBGDAEebgda]\|[-0-9hHpPbBrRsS/\\~xX()|\s]+$/;
const PAGE_BREAK_REGEX = /^(\s*---+\s*|\s*\{(?:new_page|np)\}\s*)$/i;

export function isChordToken(token: string): boolean {
  let cleaned = token.replace(/[,.;:]+$/g, '');
  if ((cleaned.startsWith('(') && cleaned.endsWith(')')) || (cleaned.startsWith('[') && cleaned.endsWith(']'))) {
    cleaned = cleaned.slice(1, -1);
  }
  if (!cleaned) return false;
  return CHORD_TOKEN_REGEX.test(cleaned);
}

export function isChordLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (SECTION_REGEX.test(trimmed)) return false;
  if (TAB_REGEX.test(trimmed)) return false;

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;

  let chordCount = 0;
  let nonChordCount = 0;
  for (const tok of tokens) {
    if (tok === '|' || tok === '/' || tok === '-' || tok === 'x2' || tok === 'x3' || tok === 'x4' || /^\(\d+x\)$/i.test(tok)) {
      continue;
    }
    if (isChordToken(tok)) {
      chordCount++;
    } else {
      nonChordCount++;
    }
  }

  if (chordCount === 0) return false;
  return chordCount >= nonChordCount && chordCount / (chordCount + nonChordCount) >= 0.7;
}

export function transposeNote(note: string, semitones: number, preferFlats = false): string {
  const idx = NOTE_TO_INDEX[note];
  if (idx === undefined) return note;
  const nextIdx = ((idx + semitones) % 12 + 12) % 12;
  return preferFlats ? FLAT_NOTES[nextIdx] : SHARP_NOTES[nextIdx];
}

export function transposeChord(chord: string, semitones: number, preferFlats = false): string {
  if (semitones === 0) return chord;
  const match = chord.match(/^([(\[]*)([A-G](?:#|b)?)(.*?)(\/([A-G](?:#|b)?))?([)\],.;:]*)$/);
  if (!match) return chord;

  const [, prefix, root, suffix, slashPart, bass, trailing] = match;
  const newRoot = transposeNote(root, semitones, preferFlats);
  const newBass = slashPart && bass ? '/' + transposeNote(bass, semitones, preferFlats) : '';
  return `${prefix}${newRoot}${suffix}${newBass}${trailing}`;
}

export interface Penta1Info {
  minorRoot: string; // e.g., "G#m", "Am", "Gm"
  fret: number; // 1..12 on low E string (6th guitar / 4th bass)
  fretLabel: string; // e.g., "Casa 4" or "Casa 12 (ou 0)"
}

/**
 * Calculates where Pentatonic Shape 1 (Penta 1 / Desenho 1) starts on the low E string
 * (6th string on guitar/acoustic, 4th string on bass) for any major or minor key.
 * - Minor key (e.g. Gm): root is G -> fret 3.
 * - Major key (e.g. B): relative minor is G#m (-3 semitones) -> fret 4.
 */
export function getPenta1Info(key: string): Penta1Info | null {
  const trimmed = key.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^([A-G](?:#|b)?)(m(?!aj))?/);
  if (!match) return null;

  const root = match[1];
  const isMinor = Boolean(match[2]);
  const rootIdx = NOTE_TO_INDEX[root];
  if (rootIdx === undefined) return null;

  const minorIdx = isMinor ? rootIdx : (rootIdx + 9) % 12; // -3 semitones = +9 mod 12
  // Low E string open = E (index 4). Fret = (minorIdx - 4 + 12) % 12
  const rawFret = (minorIdx - 4 + 12) % 12;
  const fret = rawFret === 0 ? 12 : rawFret;
  const preferFlats = root.includes('b') || (!isMinor && (root === 'F' || root === 'Bb' || root === 'Eb' || root === 'Ab'));
  const minorNote = preferFlats ? FLAT_NOTES[minorIdx] : SHARP_NOTES[minorIdx];
  const fretLabel = rawFret === 0 ? 'Casa 12 (ou 0)' : `Casa ${fret}`;

  return {
    minorRoot: `${minorNote}m`,
    fret,
    fretLabel,
  };
}

export function detectFirstChord(rawContent: string): string | null {
  const { body } = expandChordPro(rawContent);
  for (const line of body.split('\n')) {
    if (isChordLine(line)) {
      const tokens = line.trim().split(/\s+/);
      for (const tok of tokens) {
        if (isChordToken(tok)) {
          return tok.replace(/^[(\[]+|[)\],.;:]+$/g, '');
        }
      }
    }
  }
  return null;
}

export function transposeChordLine(line: string, semitones: number, preferFlats = false): string {
  if (semitones === 0) return line;
  // Preserve spacing between chords as closely as possible
  return line.replace(/\S+/g, (token) => {
    if (isChordToken(token)) {
      return transposeChord(token, semitones, preferFlats);
    }
    return token;
  });
}

/**
 * Converts ChordPro inline format like "Quando [G]eu te [D]ver" into
 * a chord line above a lyric line, preserving alignment.
 */
export function expandChordPro(raw: string): {
  title?: string;
  artist?: string;
  key?: string;
  capo?: number;
  body: string;
} {
  // Strip invisible zero-width characters often present in Cifra Club copies
  const cleanedRaw = raw.replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\r\n/g, '\n');
  const lines = cleanedRaw.split('\n');
  let title: string | undefined;
  let artist: string | undefined;
  let key: string | undefined;
  let capo: number | undefined;
  const out: string[] = [];

  for (const line of lines) {
    const directive = line.trim().match(/^\{(\w+)(?::\s*(.+))?\}$/i);
    if (directive) {
      const cmd = directive[1].toLowerCase();
      const val = (directive[2] ?? '').trim();
      if (cmd === 'title' || cmd === 't') title = val;
      else if (cmd === 'artist' || cmd === 'subtitle' || cmd === 'st') artist = val;
      else if (cmd === 'key') key = val;
      else if (cmd === 'capo') {
        const n = parseInt(val, 10);
        if (!Number.isNaN(n)) capo = n;
      } else if (cmd === 'new_page' || cmd === 'np') {
        out.push('---');
      } else if (cmd === 'comment' || cmd === 'c') {
        out.push(`[${val}]`);
      }
      continue;
    }

    // Check if line has inline ChordPro brackets like [G] or [Am7]
    const inlineChordRegex = /\[([A-G](?:#|b)?[^\]\s]*)\]/g;
    if (inlineChordRegex.test(line) && !SECTION_REGEX.test(line.trim())) {
      inlineChordRegex.lastIndex = 0;
      let chordLine = '';
      let lyricLine = '';
      let lastIndex = 0;
      let m: RegExpExecArray | null;

      while ((m = inlineChordRegex.exec(line)) !== null) {
        const textBefore = line.slice(lastIndex, m.index);
        lyricLine += textBefore;
        // Pad chordLine to match lyricLine length
        if (chordLine.length < lyricLine.length) {
          chordLine += ' '.repeat(lyricLine.length - chordLine.length);
        } else if (chordLine.length > lyricLine.length) {
          chordLine += ' ';
        }
        chordLine += m[1];
        lastIndex = inlineChordRegex.lastIndex;
      }
      lyricLine += line.slice(lastIndex);

      if (chordLine.trim()) out.push(chordLine.trimEnd());
      out.push(lyricLine);
    } else {
      out.push(line);
    }
  }

  return { title, artist, key, capo, body: out.join('\n') };
}

export function parseSongToBlocks(rawContent: string, transpose = 0): LineBlock[] {
  const { body } = expandChordPro(rawContent);
  const rawLines = body.split('\n');
  const parsed: ParsedLine[] = rawLines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return { kind: 'empty', text: '' };
    if (PAGE_BREAK_REGEX.test(trimmed)) return { kind: 'pagebreak', text: '' };
    if (TAB_REGEX.test(trimmed)) return { kind: 'tab', text: line };
    if (SECTION_REGEX.test(trimmed)) {
      const clean = trimmed.replace(/^\[|\]$/g, '');
      return { kind: 'section', text: clean };
    }
    if (isChordLine(line)) {
      return { kind: 'chord', text: transposeChordLine(line, transpose) };
    }
    return { kind: 'lyric', text: line };
  });

  // Group into whole section blocks (never split a [Refrão], [Pré-Refrão], [Primeira Parte], etc. across columns/pages!)
  // If there are no section headers, group by stanzas separated by empty lines.
  const hasSections = parsed.some((l) => l.kind === 'section');
  const blocks: LineBlock[] = [];
  let pendingPageBreak = false;
  let currentLines: ParsedLine[] = [];

  const flushCurrent = () => {
    // Trim leading/trailing empty lines inside a section block
    while (currentLines.length > 0 && currentLines[0].kind === 'empty') {
      currentLines.shift();
    }
    while (currentLines.length > 0 && currentLines[currentLines.length - 1].kind === 'empty') {
      currentLines.pop();
    }
    if (currentLines.length > 0) {
      blocks.push({
        lines: currentLines,
        forcePageBreakBefore: pendingPageBreak,
      });
      pendingPageBreak = false;
      currentLines = [];
    }
  };

  for (const line of parsed) {
    if (line.kind === 'pagebreak') {
      flushCurrent();
      pendingPageBreak = true;
      continue;
    }

    if (hasSections) {
      if (line.kind === 'section') {
        flushCurrent();
        currentLines.push(line);
      } else {
        currentLines.push(line);
      }
    } else {
      if (line.kind === 'empty') {
        flushCurrent();
      } else {
        currentLines.push(line);
      }
    }
  }
  flushCurrent();

  return blocks;
}

function lineWeight(l: ParsedLine): number {
  if (l.kind === 'empty') return 0.65;
  if (l.kind === 'section') return 1.35;
  return 1;
}

function splitOversizedBlock(block: LineBlock, maxLines: number): LineBlock[] {
  // Split an oversized section into sub-stanzas (at empty lines), or chord+lyric pairs if still too tall
  const subStanzas: ParsedLine[][] = [];
  let acc: ParsedLine[] = [];
  for (const l of block.lines) {
    if (l.kind === 'empty') {
      if (acc.length > 0) {
        subStanzas.push(acc);
        acc = [];
      }
    } else {
      acc.push(l);
    }
  }
  if (acc.length > 0) subStanzas.push(acc);

  // If splitting by empty lines produced chunks that fit, return them
  const result: LineBlock[] = [];
  let first = true;
  for (const stanza of subStanzas) {
    const w = stanza.reduce((s, l) => s + lineWeight(l), 0);
    if (w <= maxLines) {
      result.push({
        lines: stanza,
        forcePageBreakBefore: first ? block.forcePageBreakBefore : false,
      });
      first = false;
    } else {
      // Fall back to chord+lyric atomic pairs
      for (let i = 0; i < stanza.length; i++) {
        const cur = stanza[i];
        if (cur.kind === 'chord' && i + 1 < stanza.length && stanza[i + 1].kind === 'lyric') {
          result.push({
            lines: [cur, stanza[i + 1]],
            forcePageBreakBefore: first ? block.forcePageBreakBefore : false,
          });
          first = false;
          i++;
        } else {
          result.push({
            lines: [cur],
            forcePageBreakBefore: first ? block.forcePageBreakBefore : false,
          });
          first = false;
        }
      }
    }
  }
  return result;
}

/**
 * Paginates LineBlocks into discrete pages (each page has `columns` columns,
 * each column fitting up to `maxLinesPerColumn` visual lines).
 * Never splits a section/stanza unless it is taller than an entire column.
 */
export function paginateBlocks(
  blocks: LineBlock[],
  maxLinesPerColumn: number,
  columns: 1 | 2
): LineBlock[][][] {
  const safeMax = Math.max(4, maxLinesPerColumn);
  const pages: LineBlock[][][] = [];

  // Expand only blocks that are taller than an entire column
  const normalizedBlocks: LineBlock[] = [];
  for (const block of blocks) {
    const w = block.lines.reduce((acc, l) => acc + lineWeight(l), 0);
    if (w > safeMax) {
      normalizedBlocks.push(...splitOversizedBlock(block, safeMax));
    } else {
      normalizedBlocks.push(block);
    }
  }

  let currentPage: LineBlock[][] = [[]];
  let currentColIdx = 0;
  let currentColLines = 0;

  const startNewPage = () => {
    if (currentPage.some((col) => col.length > 0)) {
      pages.push(currentPage);
    }
    currentPage = [[]];
    currentColIdx = 0;
    currentColLines = 0;
  };

  const advanceColumnOrPage = () => {
    if (currentColIdx + 1 < columns) {
      currentColIdx++;
      currentPage.push([]);
      currentColLines = 0;
    } else {
      startNewPage();
    }
  };

  for (const block of normalizedBlocks) {
    if (block.forcePageBreakBefore) {
      advanceColumnOrPage();
    }

    const blockWeight = block.lines.reduce((acc, l) => acc + lineWeight(l), 0) + (currentColLines > 0 ? 0.6 : 0);

    if (currentColLines > 0 && currentColLines + blockWeight > safeMax) {
      advanceColumnOrPage();
    }

    currentPage[currentColIdx].push(block);
    currentColLines += blockWeight;
  }

  if (currentPage.some((col) => col.length > 0)) {
    pages.push(currentPage);
  }

  return pages.length > 0 ? pages : [[[]]];
}
