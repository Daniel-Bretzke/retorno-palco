import { describe, expect, it } from 'vitest';
import {
  expandChordPro,
  getPenta1Info,
  isChordLine,
  paginateBlocks,
  parseSongToBlocks,
  transposeChord,
  transposeChordLine,
} from './chords';

describe('chords engine', () => {
  it('detects chord lines vs lyric lines', () => {
    expect(isChordLine('G        D/F#     Em7      C9')).toBe(true);
    expect(isChordLine('Am7(9)  F#m7(b5)  B7  Em')).toBe(true);
    expect(isChordLine('Em7   C7M   F7M   Eb7M(9)   G')).toBe(true);
    expect(isChordLine('Quando eu te ver na estrada')).toBe(false);
    expect(isChordLine('[Refrão]')).toBe(false);
  });

  it('transposes chords including slash bass notes', () => {
    expect(transposeChord('G', 2)).toBe('A');
    expect(transposeChord('D/F#', 2)).toBe('E/G#');
    expect(transposeChord('Am7', -2)).toBe('Gm7');
    expect(transposeChord('Bb', 1)).toBe('B');
    expect(transposeChordLine('G   D/F#   Em7', 2)).toBe('A   E/G#   F#m7');
  });

  it('expands ChordPro metadata and inline chords', () => {
    const raw = `{title: Tempo Perdido}\n{artist: Legião Urbana}\n{key: Em}\n[C]Todos os [Am7]dias quando a[Bm]cordo`;
    const expanded = expandChordPro(raw);
    expect(expanded.title).toBe('Tempo Perdido');
    expect(expanded.artist).toBe('Legião Urbana');
    expect(expanded.key).toBe('Em');
    const lines = expanded.body.split('\n');
    expect(lines.length).toBe(2);
    expect(lines[0]).toContain('C');
    expect(lines[0]).toContain('Am7');
    expect(lines[1]).toBe('Todos os dias quando acordo');
  });

  it('keeps whole sections intact and respects manual page breaks', () => {
    const sample = [
      '[Verso 1]',
      'G       D',
      'Linha um da musica',
      'Em      C',
      'Linha dois da musica',
      '---',
      '[Refrão]',
      'G       D',
      'Segunda pagina aqui',
    ].join('\n');

    const blocks = parseSongToBlocks(sample, 0);
    const pages = paginateBlocks(blocks, 10, 1);
    expect(pages.length).toBe(2);
    expect(pages[0][0].length).toBe(1);
    expect(pages[1][0].length).toBe(1);
  });

  it('never splits a section across columns when it fits on the next column', () => {
    const sample = [
      '[Intro]',
      'G   D   Em   C',
      'Linha 1',
      'G   D   Em   C',
      'Linha 2',
      '[Pré-Refrão]',
      'C   Em7',
      'E nao ha um dia sequer',
      'D   G',
      'Que o Senhor nao seja bom',
    ].join('\n');

    const blocks = parseSongToBlocks(sample, 0);
    // Max 7 lines per column: Intro (~5.35) fits col 1, Pré-Refrão (~5.35) must move WHOLE to col 2
    const pages = paginateBlocks(blocks, 7, 2);
    expect(pages.length).toBe(1);
    expect(pages[0][0].length).toBe(1);
    expect(pages[0][1].length).toBe(1);
  });

  it('fills 2 columns before creating a new page', () => {
    const lines: string[] = [];
    for (let i = 0; i < 12; i++) {
      lines.push('G   D');
      lines.push(`Verso numero ${i + 1}`);
    }
    const blocks = parseSongToBlocks(lines.join('\n'), 0);
    // 12 blocks * 2 lines = 24 lines. With max 8 lines/col and 2 cols => 16 lines/page => 2 pages
    const pages = paginateBlocks(blocks, 8, 2);
    expect(pages.length).toBe(2);
    expect(pages[0].length).toBe(2);
  });

  it('computes Penta 1 fret on low E string for major and minor keys', () => {
    expect(getPenta1Info('B')).toEqual({ minorRoot: 'G#m', fret: 4, fretLabel: 'Casa 4' });
    expect(getPenta1Info('Gm')).toEqual({ minorRoot: 'Gm', fret: 3, fretLabel: 'Casa 3' });
    expect(getPenta1Info('D')).toEqual({ minorRoot: 'Bm', fret: 7, fretLabel: 'Casa 7' });
    expect(getPenta1Info('F')).toEqual({ minorRoot: 'Dm', fret: 10, fretLabel: 'Casa 10' });
    expect(getPenta1Info('C')).toEqual({ minorRoot: 'Am', fret: 5, fretLabel: 'Casa 5' });
    expect(getPenta1Info('G')).toEqual({ minorRoot: 'Em', fret: 12, fretLabel: 'Casa 12 (ou 0)' });
  });
});
