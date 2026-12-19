import type { Setlist, SongMeta, StageSettings } from '../types';
import repertorioData from '../data/repertorio.json';

const DB_NAME = 'retorno-palco-db';
const DB_VERSION = 1;
const STORE_SONGS = 'songs';
const STORE_PDFS = 'pdfs';
const STORE_SETLISTS = 'setlists';
const SETTINGS_KEY = 'retorno-palco-settings-v2';

export const DEFAULT_SETTINGS: StageSettings = {
  fontSize: 28,
  autoFit: true,
  columns: 2,
  pdfTwoUp: true,
  pdfInvert: false,
  highContrast: true,
  showChordColors: true,
};

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_SONGS)) {
        db.createObjectStore(STORE_SONGS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PDFS)) {
        db.createObjectStore(STORE_PDFS);
      }
      if (!db.objectStoreNames.contains(STORE_SETLISTS)) {
        db.createObjectStore(STORE_SETLISTS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Erro ao abrir IndexedDB'));
  });
}

export async function listSongs(): Promise<SongMeta[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SONGS, 'readonly');
    const req = tx.objectStore(STORE_SONGS).getAll();
    req.onsuccess = () => {
      const items = (req.result as SongMeta[]).sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveSong(song: SongMeta, pdfBlob?: Blob): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const stores = pdfBlob ? [STORE_SONGS, STORE_PDFS] : [STORE_SONGS];
    const tx = db.transaction(stores, 'readwrite');
    tx.objectStore(STORE_SONGS).put(song);
    if (pdfBlob) {
      tx.objectStore(STORE_PDFS).put(pdfBlob, song.id);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteSong(id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_SONGS, STORE_PDFS], 'readwrite');
    tx.objectStore(STORE_SONGS).delete(id);
    tx.objectStore(STORE_PDFS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getPdfBlob(songId: string): Promise<Blob | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PDFS, 'readonly');
    const req = tx.objectStore(STORE_PDFS).get(songId);
    req.onsuccess = () => resolve((req.result as Blob) ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function listSetlists(): Promise<Setlist[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SETLISTS, 'readonly');
    const req = tx.objectStore(STORE_SETLISTS).getAll();
    req.onsuccess = () => resolve(req.result as Setlist[]);
    req.onerror = () => reject(req.error);
  });
}

export async function saveSetlist(setlist: Setlist): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SETLISTS, 'readwrite');
    tx.objectStore(STORE_SETLISTS).put(setlist);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteSetlist(id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SETLISTS, 'readwrite');
    tx.objectStore(STORE_SETLISTS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function loadSettings(): StageSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: StageSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors for settings
  }
}

export function createBundledRepertorio(): SongMeta[] {
  const baseTime = Date.now();
  const fallbackKeys: Record<string, string> = {
    'cc-1': 'G',
    'cc-2': 'Gm',
    'cc-3': 'D',
    'cc-4': 'F',
    'cc-5': 'C',
    'cc-6': 'F#m',
    'cc-7-mashup': 'C',
  };
  return repertorioData.map((item, idx) => ({
    id: item.id,
    title: item.title,
    artist: item.artist,
    type: 'chord' as const,
    key: item.key || fallbackKeys[item.id] || undefined,
    capo: 0,
    transpose: (item as { transpose?: number }).transpose ?? 0,
    content: item.content,
    createdAt: baseTime - idx * 1000,
    updatedAt: baseTime - idx * 1000,
  }));
}

export function createDemoSongs(): SongMeta[] {
  const now = Date.now();
  return [
    {
      id: 'demo-estrada-exemplo',
      title: 'Exemplo — Cifra Paginada',
      artist: 'Repertório Demo',
      type: 'chord',
      key: 'G',
      capo: 0,
      transpose: 0,
      createdAt: now,
      updatedAt: now,
      content: `[Intro]
G   D/F#   Em7   C9   (2x)

[Verso 1]
G              D/F#
Olho pra tela e tudo está no lugar
Em7                    C9
Sem rolagem correndo pra me atrapalhar
G                   D/F#
Troco a página firme com um toque no pé
Em7                     C9
Canto e toco tranquilo do jeito que é

[Refrão]
C9           G
Página inteira, acorde bem grande
D/F#              Em7
No escuro do palco nada se esconde
C9            G
Aperta Espaço ou seta pro lado
D                   G
Próxima página sem perder o compasso

---

[Verso 2]
G              D/F#
Você pode colar qualquer cifra aqui
Em7                  C9
Ou importar um PDF que já tem aí
G                    D/F#
Subir ou descer o tom com um botão
Em7                     C9
E tocar o show inteiro sem confusão

[Solo]
G   D/F#   Em7   C9
Am7   Bm7   C9   D

[Final]
G   D/F#   Em7   C9   G`,
    },
  ];
}
