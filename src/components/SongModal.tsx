import { useState } from 'react';
import { X } from 'lucide-react';
import type { SongMeta } from '../types';

interface SongModalProps {
  initial?: SongMeta | null;
  onClose: () => void;
  onSave: (data: {
    id?: string;
    title: string;
    artist: string;
    key: string;
    capo: number;
    content: string;
  }) => void;
}

export function SongModal({ initial, onClose, onSave }: SongModalProps) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [artist, setArtist] = useState(initial?.artist ?? '');
  const [key, setKey] = useState(initial?.key ?? '');
  const [capo, setCapo] = useState(initial?.capo ?? 0);
  const [content, setContent] = useState(initial?.content ?? '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onSave({
      id: initial?.id,
      title: title.trim(),
      artist: artist.trim(),
      key: key.trim(),
      capo: Number.isFinite(capo) ? capo : 0,
      content,
    });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{initial ? 'Editar cifra' : 'Nova cifra'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-form">
          <div className="form-row">
            <label className="form-field grow">
              <span>Título da música *</span>
              <input
                type="text"
                required
                autoFocus
                placeholder="Ex: Tempo Perdido"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label className="form-field grow">
              <span>Artista / Banda</span>
              <input
                type="text"
                placeholder="Ex: Legião Urbana"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
              />
            </label>
          </div>

          <div className="form-row">
            <label className="form-field">
              <span>Tom original</span>
              <input
                type="text"
                placeholder="Ex: Em"
                value={key}
                onChange={(e) => setKey(e.target.value)}
              />
            </label>
            <label className="form-field">
              <span>Capotraste (casa)</span>
              <input
                type="number"
                min={0}
                max={12}
                value={capo}
                onChange={(e) => setCapo(parseInt(e.target.value || '0', 10))}
              />
            </label>
          </div>

          <label className="form-field">
            <span>
              Cifra e letra (cole do Cifra Club, .txt ou ChordPro — use <code>---</code> numa linha
              sozinha para forçar quebra de página)
            </span>
            <textarea
              rows={14}
              spellCheck={false}
              placeholder={`[Intro]\nG   D/F#   Em7   C9\n\n[Verso 1]\nG           D/F#\nCole sua cifra aqui...`}
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />
          </label>

          <div className="modal-actions">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn-primary">
              Salvar no repertório
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
