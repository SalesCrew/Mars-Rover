import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Archive, CaretDown, ArrowClockwise } from '@phosphor-icons/react';
import styles from './ArchiveYearSection.module.css';
import { formatArchivePeriod, type DataArchive } from '../../services/dataArchiveService';

interface ArchiveYearSectionProps<T> {
  archive: DataArchive;
  /** Loads the year's data; called on the first expand only. */
  load: () => Promise<T>;
  children: (data: T) => React.ReactNode;
  /** Short summary shown on the collapsed row, e.g. "93 Wellen". */
  summary?: string;
  onLoaded?: (data: T) => void;
}

type State<T> = { status: 'idle' } | { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: T };

// A closed year (Jahresabschluss) as one collapsed row. Nothing is requested
// until the row is opened; the loaded data stays cached while the page lives.
export function ArchiveYearSection<T>({ archive, load, children, summary, onLoaded }: ArchiveYearSectionProps<T>) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<State<T>>({ status: 'idle' });
  const loadRef = useRef(load);
  const loadedRef = useRef(onLoaded);
  loadRef.current = load;
  loadedRef.current = onLoaded;
  const bodyId = useId();
  const alive = useRef(true);
  // Re-arm on every mount: React StrictMode mounts, unmounts and mounts again.
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const start = useCallback(async () => {
    setState({ status: 'loading' });
    try {
      const data = await loadRef.current();
      if (!alive.current) return;
      setState({ status: 'ready', data });
      loadedRef.current?.(data);
    } catch (error) {
      if (!alive.current) return;
      setState({ status: 'error', message: error instanceof Error ? error.message : 'Unbekannter Fehler' });
    }
  }, []);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && state.status === 'idle') void start();
  };

  const statusText = state.status === 'loading' ? 'Wird geladen …'
    : state.status === 'ready' ? (open ? 'Einklappen' : 'Geladen · aufklappen')
    : state.status === 'error' ? 'Fehler beim Laden'
    : 'Aufklappen zum Laden';

  return (
    <section className={`${styles.archiveYear} ${open ? styles.open : ''}`} data-archive-year={archive.label}>
      <button type="button" className={styles.header} onClick={toggle} aria-expanded={open} aria-controls={bodyId}>
        <span className={styles.icon} aria-hidden="true"><Archive size={20} weight="duotone" /></span>
        <span className={styles.titles}>
          <span className={styles.title}>Archiv {archive.label}</span>
          <span className={styles.subtitle}>
            {formatArchivePeriod(archive)}{summary ? ` · ${summary}` : ''}
          </span>
        </span>
        <span className={styles.status}>{statusText}</span>
        <CaretDown size={18} weight="bold" className={styles.caret} aria-hidden="true" />
      </button>
      {open && (
        <div id={bodyId} className={styles.body} aria-busy={state.status === 'loading'}>
          {state.status === 'loading' && (
            <div className={styles.loading} role="status">
              <div className={styles.progress}><span /></div>
              <p className={styles.loadingText}>Archiv {archive.label} wird geladen …</p>
              <div className={styles.skeleton} aria-hidden="true">
                {[0, 1, 2].map(i => (
                  <div key={i} className={styles.skeletonRow} style={{ animationDelay: `${i * 120}ms` }}>
                    <span className={styles.skeletonDot} />
                    <span className={styles.skeletonLines}><span /><span /></span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {state.status === 'error' && (
            <div className={styles.error} role="alert">
              <span>Archiv {archive.label} konnte nicht geladen werden: {state.message}</span>
              <button type="button" onClick={() => void start()}>
                <ArrowClockwise size={16} weight="bold" aria-hidden="true" /> Erneut versuchen
              </button>
            </div>
          )}
          {state.status === 'ready' && <div className={styles.content}>{children(state.data)}</div>}
        </div>
      )}
    </section>
  );
}

/** Wraps all archive rows of a page with a small heading. */
export const ArchiveYearList: React.FC<{ children: React.ReactNode; title?: string }> = ({ children, title = 'Archiv' }) => (
  <div className={styles.list}>
    <h2 className={styles.listTitle}>{title}</h2>
    {children}
  </div>
);
