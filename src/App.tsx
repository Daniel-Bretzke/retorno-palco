import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Columns2,
  Contrast,
  Download,
  Edit3,
  FileText,
  FileUp,
  Maximize2,
  Minimize2,
  Minus,
  Music,
  PanelLeft,
  PanelBottomClose,
  PanelBottomOpen,
  Plus,
  Search,
  Square,
  Trash2,
  ArrowUp,
  ArrowDown,
  FolderPlus,
  ListMusic,
  X,
} from 'lucide-react';
import { ChordStageViewer } from './components/ChordStageViewer';
import { PdfStageViewer } from './components/PdfStageViewer';
import { SetlistSongsModal } from './components/SetlistSongsModal';
import { SongModal } from './components/SongModal';
import { detectFirstChord, expandChordPro, getPenta1Info, transposeChord } from './lib/chords';
import {
  createBundledRepertorio,
  deleteSetlist,
  deleteSong,
  getPdfBlob,
  listSetlists,
  listSongs,
  loadSettings,
  saveSetlist,
  saveSettings,
  saveSong,
} from './lib/storage';
import type { Setlist, SongMeta, StageSettings } from './types';

export function App() {
  const [songs, setSongs] = useState<SongMeta[]>([]);
  const [setlists, setSetlists] = useState<Setlist[]>([]);
  const [activeSetlistId, setActiveSetlistId] = useState<string>('all');
  const [manageSetlistOpen, setManageSetlistOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [activePdfBlob, setActivePdfBlob] = useState<Blob | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [settings, setSettings] = useState<StageSettings>(() => loadSettings());
  const [fontScope, setFontScope] = useState<'global' | 'song'>('global');
  const [isPortrait, setIsPortrait] = useState<boolean>(
    () => typeof window !== 'undefined' && window.innerHeight > window.innerWidth
  );
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(
    () => typeof window === 'undefined' || window.innerWidth >= 900
  );
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [footerVisible, setFooterVisible] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('retorno-palco-footer');
      if (saved !== null) return saved === '1';
    } catch {
      // ignore storage errors
    }
    return typeof window === 'undefined' || window.innerWidth >= 900;
  });
  const [sidebarDragX, setSidebarDragX] = useState(0);
  const sidebarTouchRef = useRef<{ x: number; y: number; active: boolean } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('retorno-palco-footer', footerVisible ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }, [footerVisible]);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'chord' | 'pdf'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSong, setEditingSong] = useState<SongMeta | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastPageTapRef = useRef<number>(0);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  // Track screen orientation (portrait = 1 page, landscape = 2 pages)
  useEffect(() => {
    const updateOrientation = () => {
      setIsPortrait(window.innerHeight > window.innerWidth);
    };
    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', updateOrientation);
    return () => {
      window.removeEventListener('resize', updateOrientation);
      window.removeEventListener('orientationchange', updateOrientation);
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setStatusMessage(msg);
  }, []);

  useEffect(() => {
    if (!statusMessage) return;
    const t = setTimeout(() => setStatusMessage(null), 2800);
    return () => clearTimeout(t);
  }, [statusMessage]);

  // Initial load from IndexedDB + sync bundled repertorio + load setlists
  useEffect(() => {
    let mounted = true;
    Promise.all([listSongs(), listSetlists()])
      .then(async ([loaded, loadedSetlists]) => {
        if (!mounted) return;
        const existingIds = new Set(loaded.map((s) => s.id));
        const bundled = createBundledRepertorio();
        const missing = bundled.filter((b) => !existingIds.has(b.id));

        let finalSongs = loaded;
        if (missing.length > 0) {
          for (const song of missing) {
            await saveSong(song);
          }
          if (existingIds.has('demo-estrada-exemplo')) {
            await deleteSong('demo-estrada-exemplo');
          }
          if (existingIds.has('cc-7')) {
            await deleteSong('cc-7');
          }
          finalSongs = await listSongs();
          if (!mounted) return;
        }

        // Fix legacy cc-1 key ('B' -> 'G' to match actual Cifra Club chords)
        const cc1 = finalSongs.find((s) => s.id === 'cc-1' && s.key === 'B');
        if (cc1) {
          await saveSong({ ...cc1, key: 'G' });
          finalSongs = await listSongs();
          if (!mounted) return;
        }

        let finalSetlists = loadedSetlists.sort((a, b) => a.createdAt - b.createdAt);
        // Migrate old cc-7 id to cc-7-mashup inside existing setlists
        for (let i = 0; i < finalSetlists.length; i++) {
          if (finalSetlists[i].songIds.includes('cc-7')) {
            const migrated: Setlist = {
              ...finalSetlists[i],
              songIds: finalSetlists[i].songIds.map((id) => (id === 'cc-7' ? 'cc-7-mashup' : id)),
            };
            await saveSetlist(migrated);
            finalSetlists[i] = migrated;
          }
        }
        if (finalSetlists.length === 0 && bundled.length > 0) {
          const defaultList: Setlist = {
            id: 'setlist-repertorio-principal',
            name: 'Repertório Principal',
            songIds: bundled.map((s) => s.id),
            createdAt: Date.now(),
          };
          await saveSetlist(defaultList);
          finalSetlists = [defaultList];
        }

        // Ensure Sunday setlist exists
        const sundayListId = 'setlist-culto-domingo';
        const hasSundayList = finalSetlists.some((l) => l.id === sundayListId);
        if (!hasSundayList) {
          const sundayList: Setlist = {
            id: sundayListId,
            name: 'Culto Domingo',
            songIds: ['cc-3', 'dom-1', 'dom-2', 'dom-3', 'dom-4', 'dom-5'],
            createdAt: Date.now() + 1000,
          };
          await saveSetlist(sundayList);
          finalSetlists = [...finalSetlists, sundayList];
          setActiveSetlistId(sundayListId);
        }

        setSongs(finalSongs);
        setSetlists(finalSetlists);
        setActiveId(!hasSundayList ? 'cc-3' : missing[0]?.id ?? finalSongs[0]?.id ?? null);
      })
      .catch(() => {
        showToast('Erro ao carregar repertório local.');
      });
    return () => {
      mounted = false;
    };
  }, [showToast]);

  // Persist settings
  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  // Track browser fullscreen state
  useEffect(() => {
    const onFsChange = () => {
      const fs = Boolean(document.fullscreenElement);
      setIsFullscreen(fs);
      if (fs) {
        setSidebarOpen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const activeSong = useMemo(
    () => songs.find((s) => s.id === activeId) ?? null,
    [songs, activeId]
  );

  const cleanTitle = (t: string) => t.replace(/^\d+\.\s*/, '');

  // Load PDF blob when active song is PDF
  useEffect(() => {
    let cancelled = false;
    if (!activeSong || activeSong.type !== 'pdf') {
      setActivePdfBlob(null);
      return;
    }
    getPdfBlob(activeSong.id)
      .then((blob) => {
        if (!cancelled) setActivePdfBlob(blob);
      })
      .catch(() => {
        if (!cancelled) setActivePdfBlob(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeSong]);

  // Portrait (phone/tablet upright) forces 1 page at a time; landscape uses 2 pages side-by-side
  const effectiveColumns: 1 | 2 = isPortrait ? 1 : settings.columns;
  const effectivePdfTwoUp = isPortrait ? false : settings.pdfTwoUp;

  // Effective number of navigable screens (for PDF twoUp mode, 2 PDF pages = 1 screen)
  const effectiveScreens = useMemo(() => {
    if (activeSong?.type === 'pdf' && effectivePdfTwoUp) {
      return Math.max(1, Math.ceil(totalPages / 2));
    }
    return Math.max(1, totalPages);
  }, [activeSong?.type, effectivePdfTwoUp, totalPages]);

  // Clamp pageIndex when effectiveScreens shrinks
  useEffect(() => {
    setPageIndex((prev) => Math.min(prev, Math.max(0, effectiveScreens - 1)));
  }, [effectiveScreens]);

  const activeSetlist = useMemo(
    () => (activeSetlistId === 'all' ? null : setlists.find((l) => l.id === activeSetlistId) ?? null),
    [activeSetlistId, setlists]
  );

  const filteredSongs = useMemo(() => {
    const q = search.trim().toLowerCase();
    let baseList: SongMeta[];
    if (activeSetlist) {
      const byId = new Map(songs.map((s) => [s.id, s]));
      baseList = activeSetlist.songIds
        .map((id) => byId.get(id))
        .filter((s): s is SongMeta => Boolean(s));
    } else {
      baseList = songs;
    }

    return baseList.filter((s) => {
      if (filterType !== 'all' && s.type !== filterType) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.artist.toLowerCase().includes(q) ||
        (s.key ?? '').toLowerCase().includes(q)
      );
    });
  }, [songs, activeSetlist, search, filterType]);

  const selectSong = useCallback((id: string) => {
    setActiveId(id);
    setPageIndex(0);
    if (typeof window !== 'undefined' && window.innerWidth < 900) {
      setSidebarOpen(false);
    }
  }, []);

  // Automatically reflect whether the active song has an individual font size override
  useEffect(() => {
    if (activeSong?.fontSize !== undefined) {
      setFontScope('song');
    } else {
      setFontScope('global');
    }
  }, [activeSong?.id, activeSong?.fontSize]);

  const handleAdjustFontSize = useCallback(
    async (delta: number) => {
      if (fontScope === 'song' && activeSong && activeSong.type === 'chord') {
        const current = activeSong.fontSize ?? settings.fontSize;
        const nextSize = Math.max(16, Math.min(54, current + delta));
        const updated: SongMeta = {
          ...activeSong,
          fontSize: nextSize,
          updatedAt: Date.now(),
        };
        await saveSong(updated);
        setSongs((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
        return;
      }
      setSettings((s) => ({
        ...s,
        autoFit: false,
        fontSize: Math.max(16, Math.min(54, s.fontSize + delta)),
      }));
    },
    [fontScope, activeSong, settings.fontSize]
  );

  const handleToggleFontScope = useCallback(async () => {
    if (!activeSong || activeSong.type !== 'chord') return;
    if (fontScope === 'global') {
      // Switch to individual per-song size, initializing with current global fontSize
      const initialSize = activeSong.fontSize ?? settings.fontSize;
      const updated: SongMeta = {
        ...activeSong,
        fontSize: initialSize,
        updatedAt: Date.now(),
      };
      await saveSong(updated);
      setSongs((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      setFontScope('song');
      showToast(`Tamanho individual ativado para "${cleanTitle(activeSong.title)}".`);
    } else {
      // Clear per-song override and return to global size
      const updated: SongMeta = {
        ...activeSong,
        fontSize: undefined,
        updatedAt: Date.now(),
      };
      await saveSong(updated);
      setSongs((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      setFontScope('global');
      showToast('Voltando ao tamanho global para esta música.');
    }
  }, [activeSong, fontScope, settings.fontSize, showToast]);

  const goRelativeSong = useCallback(
    (delta: number) => {
      if (filteredSongs.length === 0) return;
      const idx = filteredSongs.findIndex((s) => s.id === activeId);
      const nextIdx = idx === -1 ? 0 : (idx + delta + filteredSongs.length) % filteredSongs.length;
      selectSong(filteredSongs[nextIdx].id);
    },
    [filteredSongs, activeId, selectSong]
  );

  const goNextPage = useCallback(() => {
    if (pageIndex < effectiveScreens - 1) {
      lastPageTapRef.current = 0;
      setPageIndex((prev) => prev + 1);
      return;
    }

    // On the last page: double-tap quickly (<= 650ms) advances to the next song
    const now = Date.now();
    if (now - lastPageTapRef.current <= 650) {
      lastPageTapRef.current = 0;
      goRelativeSong(1);
    } else {
      lastPageTapRef.current = now;
      showToast('Última página — aperte novamente rápido para a próxima música');
    }
  }, [pageIndex, effectiveScreens, goRelativeSong, showToast]);

  const goPrevPage = useCallback(() => {
    if (pageIndex > 0) {
      lastPageTapRef.current = 0;
      setPageIndex((prev) => Math.max(prev - 1, 0));
      return;
    }

    // On the first page: double-tap quickly (<= 650ms) goes back to the previous song
    const now = Date.now();
    if (now - lastPageTapRef.current <= 650) {
      lastPageTapRef.current = 0;
      goRelativeSong(-1);
    } else {
      lastPageTapRef.current = now;
      showToast('Primeira página — aperte novamente rápido para a música anterior');
    }
  }, [pageIndex, goRelativeSong, showToast]);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  // Keyboard & USB/Bluetooth foot-pedal shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (modalOpen) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === ' ' || e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault();
        if (e.ctrlKey) {
          goRelativeSong(1);
        } else {
          goNextPage();
        }
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        if (e.ctrlKey) {
          goRelativeSong(-1);
        } else {
          goPrevPage();
        }
      } else if (e.key === 'Home') {
        e.preventDefault();
        setPageIndex(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setPageIndex(Math.max(0, effectiveScreens - 1));
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setSidebarOpen((v) => !v);
      } else if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        goRelativeSong(1);
      } else if (e.key.toLowerCase() === 'p') {
        e.preventDefault();
        goRelativeSong(-1);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        handleAdjustFontSize(2);
      } else if (e.key === '-') {
        e.preventDefault();
        handleAdjustFontSize(-2);
      } else if (e.key === '1') {
        if (activeSong?.type === 'pdf') {
          setSettings((s) => ({ ...s, pdfTwoUp: false }));
        } else {
          setSettings((s) => ({ ...s, columns: 1 }));
        }
      } else if (e.key === '2') {
        if (activeSong?.type === 'pdf') {
          setSettings((s) => ({ ...s, pdfTwoUp: true }));
        } else {
          setSettings((s) => ({ ...s, columns: 2 }));
        }
      } else if (e.key.toLowerCase() === 'i' && activeSong?.type === 'pdf') {
        setSettings((s) => ({ ...s, pdfInvert: !s.pdfInvert }));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    modalOpen,
    goNextPage,
    goPrevPage,
    goRelativeSong,
    toggleFullscreen,
    effectiveScreens,
    activeSong?.type,
    handleAdjustFontSize,
  ]);

  const handleSaveChordSong = async (data: {
    id?: string;
    title: string;
    artist: string;
    key: string;
    capo: number;
    content: string;
  }) => {
    const now = Date.now();
    const existing = data.id ? songs.find((s) => s.id === data.id) : undefined;
    const song: SongMeta = {
      id: existing?.id ?? `song-${now}-${Math.random().toString(36).slice(2, 7)}`,
      title: data.title,
      artist: data.artist,
      type: 'chord',
      key: data.key || undefined,
      capo: data.capo || 0,
      transpose: existing?.transpose ?? 0,
      content: data.content,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    await saveSong(song);
    setSongs((prev) => {
      const others = prev.filter((s) => s.id !== song.id);
      return [song, ...others];
    });
    setActiveId(song.id);
    setPageIndex(0);
    setModalOpen(false);
    setEditingSong(null);
    showToast(`"${song.title}" salva no repertório.`);
  };

  const handleImportFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;

    let lastId: string | null = null;
    for (const file of list) {
      const lower = file.name.toLowerCase();
      const baseName = file.name.replace(/\.[^.]+$/, '');
      const now = Date.now() + Math.floor(Math.random() * 100);

      if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
        const song: SongMeta = {
          id: `pdf-${now}-${Math.random().toString(36).slice(2, 7)}`,
          title: baseName,
          artist: 'PDF',
          type: 'pdf',
          transpose: 0,
          pdfFileName: file.name,
          createdAt: now,
          updatedAt: now,
        };
        await saveSong(song, file);
        setSongs((prev) => [song, ...prev]);
        lastId = song.id;
      } else if (lower.endsWith('.txt') || lower.endsWith('.cho') || lower.endsWith('.chordpro')) {
        const text = await file.text();
        const expanded = expandChordPro(text);
        const song: SongMeta = {
          id: `txt-${now}-${Math.random().toString(36).slice(2, 7)}`,
          title: expanded.title || baseName,
          artist: expanded.artist || '',
          type: 'chord',
          key: expanded.key,
          capo: expanded.capo ?? 0,
          transpose: 0,
          content: text,
          createdAt: now,
          updatedAt: now,
        };
        await saveSong(song);
        setSongs((prev) => [song, ...prev]);
        lastId = song.id;
      }
    }

    if (lastId) {
      setActiveId(lastId);
      setPageIndex(0);
      showToast(`${list.length} arquivo(s) importado(s) para o notebook.`);
    } else {
      showToast('Formato não suportado. Use .pdf, .txt ou .cho.');
    }
  };

  const handleTranspose = async (delta: number) => {
    if (!activeSong || activeSong.type !== 'chord') return;
    const nextTranspose = delta === 0 ? 0 : ((activeSong.transpose + delta + 11) % 23) - 11;
    const clamped = Math.max(-11, Math.min(11, delta === 0 ? 0 : activeSong.transpose + delta));
    const updated: SongMeta = {
      ...activeSong,
      transpose: Number.isFinite(clamped) ? clamped : nextTranspose,
      updatedAt: Date.now(),
    };
    await saveSong(updated);
    setSongs((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  };

  const handleDeleteSong = async (song: SongMeta) => {
    if (!window.confirm(`Remover "${song.title}" do repertório?`)) return;
    await deleteSong(song.id);
    setSongs((prev) => {
      const next = prev.filter((s) => s.id !== song.id);
      if (activeId === song.id) {
        setActiveId(next[0]?.id ?? null);
        setPageIndex(0);
      }
      return next;
    });
    showToast(`"${song.title}" removida.`);
  };

  const handleMoveSong = async (index: number, delta: number) => {
    if (activeSetlist) {
      const target = index + delta;
      if (target < 0 || target >= activeSetlist.songIds.length) return;
      const nextIds = [...activeSetlist.songIds];
      const [moved] = nextIds.splice(index, 1);
      nextIds.splice(target, 0, moved);
      const updated: Setlist = { ...activeSetlist, songIds: nextIds };
      await saveSetlist(updated);
      setSetlists((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
      return;
    }
    const target = index + delta;
    if (target < 0 || target >= songs.length) return;
    const copy = [...songs];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    setSongs(copy);
  };

  const handleCreateSetlist = async () => {
    const name = window.prompt('Nome da nova lista / grupo (ex: Culto Domingo, Ensaio):');
    if (!name || !name.trim()) return;
    const next: Setlist = {
      id: `setlist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim(),
      songIds: [],
      createdAt: Date.now(),
    };
    await saveSetlist(next);
    setSetlists((prev) => [...prev, next]);
    setActiveSetlistId(next.id);
    setManageSetlistOpen(true);
    showToast(`Lista "${next.name}" criada.`);
  };

  const handleDeleteActiveSetlist = async () => {
    if (!activeSetlist) return;
    if (!window.confirm(`Excluir a lista "${activeSetlist.name}"? (As músicas continuam salvas em Todas.)`)) {
      return;
    }
    await deleteSetlist(activeSetlist.id);
    setSetlists((prev) => prev.filter((l) => l.id !== activeSetlist.id));
    setActiveSetlistId('all');
    showToast(`Lista "${activeSetlist.name}" removida.`);
  };

  const handleToggleSongInActiveSetlist = async (songId: string) => {
    if (!activeSetlist) return;
    const exists = activeSetlist.songIds.includes(songId);
    const nextIds = exists
      ? activeSetlist.songIds.filter((id) => id !== songId)
      : [...activeSetlist.songIds, songId];
    const updated: Setlist = { ...activeSetlist, songIds: nextIds };
    await saveSetlist(updated);
    setSetlists((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
  };

  const handleExportTxt = () => {
    if (!activeSong || activeSong.type !== 'chord') return;
    const blob = new Blob([activeSong.content ?? ''], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeSong.title}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const displayedKey = useMemo(() => {
    if (!activeSong) return null;
    const baseKey =
      activeSong.key || (activeSong.type === 'chord' && activeSong.content ? detectFirstChord(activeSong.content) : null);
    if (!baseKey) return null;
    if (!activeSong.transpose) return baseKey;
    return transposeChord(baseKey, activeSong.transpose);
  }, [activeSong]);

  const penta1 = useMemo(() => {
    if (!displayedKey) return null;
    const soundingKey =
      activeSong?.capo && activeSong.capo > 0
        ? transposeChord(displayedKey, activeSong.capo)
        : displayedKey;
    return getPenta1Info(soundingKey);
  }, [displayedKey, activeSong?.capo]);

  const pageLabel = useMemo(() => {
    if (activeSong?.type === 'pdf' && effectivePdfTwoUp) {
      const p1 = pageIndex * 2 + 1;
      const p2 = Math.min(totalPages, p1 + 1);
      return p2 > p1 ? `PÁGS ${p1}-${p2} / ${totalPages}` : `PÁG ${p1} / ${totalPages}`;
    }
    return `PÁG ${pageIndex + 1} / ${effectiveScreens}`;
  }, [activeSong?.type, effectivePdfTwoUp, pageIndex, totalPages, effectiveScreens]);

  return (
    <div
      className={`app-shell ${settings.highContrast ? 'theme-stage' : 'theme-soft'} ${dragOver ? 'drag-over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        if (e.dataTransfer.files?.length) {
          handleImportFiles(e.dataTransfer.files);
        }
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".pdf,.txt,.cho,.chordpro,application/pdf,text/plain"
        style={{ display: 'none' }}
        onChange={(e) => {
          if (e.target.files) {
            handleImportFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {sidebarOpen && (
        <div className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} />
      )}
      {sidebarOpen && (
        <aside
          className="sidebar"
          style={
            sidebarDragX < 0
              ? { transform: `translateX(${sidebarDragX}px)`, transition: 'none' }
              : undefined
          }
          onTouchStart={(e) => {
            if (e.touches.length !== 1) return;
            sidebarTouchRef.current = {
              x: e.touches[0].clientX,
              y: e.touches[0].clientY,
              active: false,
            };
          }}
          onTouchMove={(e) => {
            const start = sidebarTouchRef.current;
            if (!start || e.touches.length !== 1) return;
            const dx = e.touches[0].clientX - start.x;
            const dy = e.touches[0].clientY - start.y;
            if (!start.active) {
              if (dx < -10 && Math.abs(dx) > Math.abs(dy) * 1.3) {
                start.active = true;
              } else {
                return;
              }
            }
            setSidebarDragX(Math.min(0, dx));
          }}
          onTouchEnd={() => {
            const start = sidebarTouchRef.current;
            sidebarTouchRef.current = null;
            const shouldClose = start?.active && sidebarDragX < -70;
            setSidebarDragX(0);
            if (shouldClose) setSidebarOpen(false);
          }}
          onTouchCancel={() => {
            sidebarTouchRef.current = null;
            setSidebarDragX(0);
          }}
        >
          <div className="sidebar-brand">
            <div className="brand-title">
              <Music size={20} />
              <span>Retorno de Palco</span>
            </div>
            <span className="brand-badge">OFFLINE</span>
            <button
              type="button"
              className="icon-btn sidebar-close"
              title="Fechar repertório"
              onClick={() => setSidebarOpen(false)}
            >
              <X size={20} />
            </button>
          </div>

          <div className="sidebar-actions">
            <button
              type="button"
              className="btn-primary full"
              onClick={() => {
                setEditingSong(null);
                setModalOpen(true);
              }}
            >
              <Plus size={16} /> Nova cifra
            </button>
            <button
              type="button"
              className="btn-secondary full"
              onClick={() => fileInputRef.current?.click()}
            >
              <FileUp size={16} /> Importar PDF / TXT
            </button>
          </div>

          <div className="sidebar-setlists">
            <div className="setlist-row">
              <ListMusic size={15} className="setlist-icon" />
              <select
                className="setlist-select"
                value={activeSetlistId}
                onChange={(e) => {
                  setActiveSetlistId(e.target.value);
                  setPageIndex(0);
                }}
              >
                <option value="all">Todas as músicas ({songs.length})</option>
                {setlists.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} ({l.songIds.length})
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="mini-btn"
                title="Criar nova lista / grupo"
                onClick={handleCreateSetlist}
              >
                <FolderPlus size={16} />
              </button>
            </div>
            {activeSetlist && (
              <div className="setlist-subactions">
                <button
                  type="button"
                  className="btn-secondary small"
                  onClick={() => setManageSetlistOpen(true)}
                >
                  <Plus size={13} /> Músicas da lista
                </button>
                <button
                  type="button"
                  className="mini-btn danger"
                  title="Excluir esta lista"
                  onClick={handleDeleteActiveSetlist}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            )}
          </div>

          <div className="sidebar-search">
            <Search size={15} />
            <input
              type="text"
              placeholder="Buscar música, artista ou tom..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="sidebar-filters">
            {(['all', 'chord', 'pdf'] as const).map((t) => (
              <button
                key={t}
                type="button"
                className={`filter-pill ${filterType === t ? 'active' : ''}`}
                onClick={() => setFilterType(t)}
              >
                {t === 'all' ? 'Todas' : t === 'chord' ? 'Cifras' : 'PDFs'}
              </button>
            ))}
          </div>

          <div className="song-list">
            {filteredSongs.length === 0 && (
              <div className="song-list-empty">
                Nenhuma música encontrada. Arraste um PDF ou clique em "Nova cifra".
              </div>
            )}
            {filteredSongs.map((song, idx) => (
              <div
                key={song.id}
                className={`song-item ${song.id === activeId ? 'active' : ''}`}
                onClick={() => selectSong(song.id)}
              >
                <div className="song-item-icon">
                  {song.type === 'pdf' ? <FileText size={16} /> : <Music size={16} />}
                </div>
                <div className="song-item-info">
                  <div className="song-item-title">
                    <span className="song-order-num">{idx + 1}.</span> {cleanTitle(song.title)}
                  </div>
                  <div className="song-item-meta">
                    <span>{song.artist || (song.type === 'pdf' ? 'PDF' : 'Sem artista')}</span>
                    {song.key && (
                      <span className="meta-chip">
                        {song.transpose ? transposeChord(song.key, song.transpose) : song.key}
                      </span>
                    )}
                  </div>
                </div>
                <div className="song-item-controls" onClick={(e) => e.stopPropagation()}>
                  {search === '' && filterType === 'all' && (
                    <>
                      <button
                        type="button"
                        className="mini-btn"
                        title="Subir no repertório"
                        onClick={() => handleMoveSong(idx, -1)}
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        className="mini-btn"
                        title="Descer no repertório"
                        onClick={() => handleMoveSong(idx, 1)}
                      >
                        <ArrowDown size={13} />
                      </button>
                    </>
                  )}
                  {activeSetlist ? (
                    <button
                      type="button"
                      className="mini-btn danger"
                      title="Tirar desta lista"
                      onClick={() => handleToggleSongInActiveSetlist(song.id)}
                    >
                      <X size={13} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="mini-btn danger"
                      title="Remover da biblioteca"
                      onClick={() => handleDeleteSong(song)}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="sidebar-shortcuts">
            <div><strong>Espaço / → / PgDn</strong>: Próxima página</div>
            <div><strong>← / PgUp</strong>: Página anterior</div>
            <div><strong>N / P</strong>: Próxima / Anterior música</div>
            <div><strong>F</strong>: Tela cheia | <strong>1 / 2</strong>: Colunas</div>
          </div>
        </aside>
      )}

      <main className="stage-area">
        <header className="stage-topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn"
              title="Mostrar/ocultar repertório (M)"
              onClick={() => setSidebarOpen((v) => !v)}
            >
              <PanelLeft size={19} />
            </button>

            {activeSong ? (
              <>
                <div className="now-playing">
                  <h1>
                    {(() => {
                      const pos = filteredSongs.findIndex((s) => s.id === activeSong.id);
                      const prefix = pos >= 0 ? `${pos + 1}. ` : '';
                      return `${prefix}${cleanTitle(activeSong.title)}`;
                    })()}
                  </h1>
                  <div className="now-playing-sub">
                    {activeSong.artist && <span>{activeSong.artist}</span>}
                    {displayedKey && (
                      <span className="badge-key">
                        Tom: {displayedKey}
                        {activeSong.transpose !== 0
                          ? ` (${activeSong.transpose > 0 ? '+' : ''}${activeSong.transpose})`
                          : ''}
                      </span>
                    )}
                    {activeSong.capo ? <span className="badge-capo">Capo {activeSong.capo}</span> : null}
                  </div>
                </div>
                {penta1 && (
                  <div
                    className="badge-penta"
                    title={`Desenho 1 da Pentatônica na corda Mizona (6ª guitarra/violão, 4ª baixo): ${penta1.fretLabel} (${penta1.minorRoot})`}
                  >
                    <span className="penta-label">PENTA 1</span>
                    <span className="penta-value">
                      {penta1.fretLabel} ({penta1.minorRoot})
                    </span>
                  </div>
                )}
              </>
            ) : (
              <div className="now-playing">
                <h1>Nenhuma música selecionada</h1>
              </div>
            )}
          </div>

          <div className="topbar-controls">
            {activeSong?.type === 'chord' && (
              <>
                <div className="control-group" title="Transpor tom">
                  <button type="button" className="icon-btn" onClick={() => handleTranspose(-1)}>
                    <Minus size={15} />
                  </button>
                  <button
                    type="button"
                    className="text-btn"
                    onClick={() => handleTranspose(0)}
                    title="Voltar ao tom original"
                  >
                    Tom {activeSong.transpose === 0 ? '0' : activeSong.transpose > 0 ? `+${activeSong.transpose}` : activeSong.transpose}
                  </button>
                  <button type="button" className="icon-btn" onClick={() => handleTranspose(1)}>
                    <Plus size={15} />
                  </button>
                </div>

                <div
                  className="control-group"
                  title="Tamanho da letra (+ / -). Alterne entre Global (todas) e Só esta (cifra atual)."
                >
                  <button
                    type="button"
                    className={`scope-btn ${fontScope === 'song' ? 'active-song' : ''}`}
                    title={
                      fontScope === 'song'
                        ? 'Tamanho individual ativo — clique para voltar ao Global'
                        : 'Tamanho global — clique para definir tamanho individual só desta música'
                    }
                    onClick={handleToggleFontScope}
                  >
                    {fontScope === 'song' ? 'Só esta' : 'Global'}
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => handleAdjustFontSize(-2)}
                  >
                    A-
                  </button>
                  {fontScope === 'song' ? (
                    <span className="metric-label">{activeSong.fontSize ?? settings.fontSize}</span>
                  ) : (
                    <button
                      type="button"
                      className={`text-btn ${settings.autoFit ? 'active-toggle' : ''}`}
                      title="Alternar tamanho máximo automático global"
                      onClick={() => setSettings((s) => ({ ...s, autoFit: !s.autoFit }))}
                    >
                      {settings.autoFit ? 'Máx' : `${settings.fontSize}`}
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => handleAdjustFontSize(2)}
                  >
                    A+
                  </button>
                </div>

                <button
                  type="button"
                  className="icon-btn"
                  title="Alternar 1 ou 2 colunas (teclas 1 e 2)"
                  onClick={() =>
                    setSettings((s) => ({ ...s, columns: s.columns === 2 ? 1 : 2 }))
                  }
                >
                  {settings.columns === 2 ? <Columns2 size={18} /> : <Square size={18} />}
                </button>

                <button
                  type="button"
                  className="icon-btn"
                  title="Editar cifra"
                  onClick={() => {
                    setEditingSong(activeSong);
                    setModalOpen(true);
                  }}
                >
                  <Edit3 size={18} />
                </button>

                <button
                  type="button"
                  className="icon-btn"
                  title="Exportar .txt"
                  onClick={handleExportTxt}
                >
                  <Download size={18} />
                </button>
              </>
            )}

            {activeSong?.type === 'pdf' && (
              <>
                <button
                  type="button"
                  className={`icon-btn ${settings.pdfTwoUp ? 'active-toggle' : ''}`}
                  title="1 ou 2 páginas lado a lado (teclas 1 e 2)"
                  onClick={() => setSettings((s) => ({ ...s, pdfTwoUp: !s.pdfTwoUp }))}
                >
                  {settings.pdfTwoUp ? <Columns2 size={18} /> : <Square size={18} />}
                </button>
                <button
                  type="button"
                  className={`icon-btn ${settings.pdfInvert ? 'active-toggle' : ''}`}
                  title="Inverter cores do PDF para palco escuro (I)"
                  onClick={() => setSettings((s) => ({ ...s, pdfInvert: !s.pdfInvert }))}
                >
                  <Contrast size={18} />
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            className="icon-btn footer-toggle"
            title={footerVisible ? 'Esconder botões de baixo (mais espaço)' : 'Mostrar botões de baixo'}
            onClick={() => setFooterVisible((v) => !v)}
          >
            {footerVisible ? <PanelBottomClose size={19} /> : <PanelBottomOpen size={19} />}
          </button>

          <button
            type="button"
            className="btn-fullscreen"
            title="Tela cheia (F)"
            onClick={toggleFullscreen}
          >
            {isFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
            <span>{isFullscreen ? 'Sair' : 'Tela cheia'}</span>
          </button>
        </header>

        <section
          className="stage-viewport"
          onTouchStart={(e) => {
            if (e.touches.length === 1) {
              touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
            }
          }}
          onTouchEnd={(e) => {
            const start = touchStartRef.current;
            touchStartRef.current = null;
            if (!start || e.changedTouches.length !== 1) return;
            const dx = e.changedTouches[0].clientX - start.x;
            const dy = e.changedTouches[0].clientY - start.y;
            if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
              if (dx < 0) goNextPage();
              else goPrevPage();
            }
          }}
        >
          {!activeSong ? (
            <div className="stage-empty">
              <p>Arraste um arquivo PDF, .txt ou .cho para cá, ou clique em "Nova cifra".</p>
            </div>
          ) : activeSong.type === 'pdf' ? (
            <PdfStageViewer
              pdfBlob={activePdfBlob}
              pageIndex={pageIndex}
              twoUp={effectivePdfTwoUp}
              invert={settings.pdfInvert}
              onPageCountChange={setTotalPages}
            />
          ) : (
            <ChordStageViewer
              content={activeSong.content ?? ''}
              transpose={activeSong.transpose}
              pageIndex={pageIndex}
              songFontSize={activeSong.fontSize}
              settings={{ ...settings, columns: effectiveColumns }}
              onPageCountChange={setTotalPages}
            />
          )}
        </section>

        {footerVisible ? (
        <footer className="stage-footer">
          <button
            type="button"
            className="nav-page-btn"
            disabled={pageIndex === 0 && filteredSongs.length <= 1}
            onClick={goPrevPage}
          >
            <ChevronLeft size={22} />
            <span>
              {pageIndex === 0 && filteredSongs.length > 1 ? 'Música anterior (2x)' : 'Página anterior'}
            </span>
          </button>

          <div className="page-indicator-wrap">
            <div className="page-indicator">{pageLabel}</div>
            <div className="page-dots">
              {Array.from({ length: effectiveScreens }).map((_, i) => (
                <button
                  key={i}
                  type="button"
                  className={`page-dot ${i === pageIndex ? 'active' : ''}`}
                  onClick={() => setPageIndex(i)}
                  aria-label={`Ir para página ${i + 1}`}
                />
              ))}
            </div>
          </div>

          <button
            type="button"
            className="nav-page-btn primary"
            disabled={pageIndex >= effectiveScreens - 1 && filteredSongs.length <= 1}
            onClick={goNextPage}
          >
            <span>
              {pageIndex >= effectiveScreens - 1 && filteredSongs.length > 1
                ? 'Próxima música (2x)'
                : 'Próxima página'}
            </span>
            <ChevronRight size={22} />
          </button>
        </footer>
        ) : (
          <button
            type="button"
            className="footer-reveal"
            title="Mostrar botões de baixo"
            onClick={() => setFooterVisible(true)}
          >
            <span>{pageLabel}</span>
            <PanelBottomOpen size={16} />
          </button>
        )}
      </main>

      {modalOpen && (
        <SongModal
          initial={editingSong}
          onClose={() => {
            setModalOpen(false);
            setEditingSong(null);
          }}
          onSave={handleSaveChordSong}
        />
      )}

      {manageSetlistOpen && activeSetlist && (
        <SetlistSongsModal
          setlist={activeSetlist}
          allSongs={songs}
          onToggleSong={handleToggleSongInActiveSetlist}
          onClose={() => setManageSetlistOpen(false)}
        />
      )}

      {statusMessage && <div className="toast">{statusMessage}</div>}
      {dragOver && (
        <div className="drop-overlay">
          Solte seu PDF, .txt ou .cho para adicionar ao repertório
        </div>
      )}
    </div>
  );
}
export default App;
