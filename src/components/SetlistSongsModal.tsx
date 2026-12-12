import { X, Check, FileText, Music } from 'lucide-react';
import type { Setlist, SongMeta } from '../types';

interface SetlistSongsModalProps {
  setlist: Setlist;
  allSongs: SongMeta[];
  onToggleSong: (songId: string) => void;
  onClose: () => void;
}

export function SetlistSongsModal({
  setlist,
  allSongs,
  onToggleSong,
  onClose,
}: SetlistSongsModalProps) {
  const included = new Set(setlist.songIds);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card modal-compact" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Músicas em "{setlist.name}"</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
            <X size={20} />
          </button>
        </div>

        <div className="checklist-songs">
          {allSongs.length === 0 && (
            <div className="song-list-empty">Nenhuma música cadastrada na biblioteca.</div>
          )}
          {allSongs.map((song) => {
            const checked = included.has(song.id);
            return (
              <button
                key={song.id}
                type="button"
                className={`checklist-row ${checked ? 'checked' : ''}`}
                onClick={() => onToggleSong(song.id)}
              >
                <span className={`check-box ${checked ? 'checked' : ''}`}>
                  {checked && <Check size={14} />}
                </span>
                <span className="song-item-icon">
                  {song.type === 'pdf' ? <FileText size={15} /> : <Music size={15} />}
                </span>
                <span className="checklist-info">
                  <strong>{song.title}</strong>
                  {song.artist && <small>{song.artist}</small>}
                </span>
              </button>
            );
          })}
        </div>

        <div className="modal-actions">
          <button type="button" className="btn-primary" onClick={onClose}>
            Concluir
          </button>
        </div>
      </div>
    </div>
  );
}
