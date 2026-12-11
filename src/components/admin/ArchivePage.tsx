import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Archive, ArrowCounterClockwise, CaretDown, Check, CheckCircle, Info, Warning } from '@phosphor-icons/react';
import styles from './ArchivePage.module.css';
import { CustomDatePicker } from './CustomDatePicker';
import {
  ARCHIVE_COUNT_LABELS,
  dataArchiveService,
  formatArchiveDate,
  formatArchivePeriod,
  type DataArchiveHistoryEntry,
  type DataArchivePreview,
} from '../../services/dataArchiveService';

const viennaToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Vienna' }).format(new Date());
const shiftDay = (date: string, days: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const FIRST_YEAR = 2026;
const formatTimestamp = (value: string) => new Intl.DateTimeFormat('de-AT', {
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vienna',
}).format(new Date(value));
const total = (counts?: Record<string, number>) => Object.values(counts || {}).reduce((sum, n) => sum + Number(n || 0), 0);

// Year choice in the app's dropdown style (button + menu), with the listbox
// keyboard contract: arrows/Home/End move, Enter/Space choose, Escape closes.
const YearDropdown: React.FC<{
  value: number;
  options: number[];
  onChange: (year: number) => void;
  disabled?: boolean;
  labelId: string;
}> = ({ value, options, onChange, disabled = false, labelId }) => {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    listRef.current?.focus();
    return () => document.removeEventListener('mousedown', onPointer);
  }, [open]);

  const show = () => {
    if (disabled) return;
    setActive(Math.max(0, options.indexOf(value)));
    setOpen(true);
  };
  const close = () => { setOpen(false); buttonRef.current?.focus(); };
  const choose = (index: number) => {
    const next = options[index];
    if (next !== undefined) onChange(next);
    close();
  };

  const onButtonKey = (event: React.KeyboardEvent) => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
      event.preventDefault();
      show();
    }
  };
  const onListKey = (event: React.KeyboardEvent) => {
    const last = options.length - 1;
    if (event.key === 'ArrowDown') { event.preventDefault(); setActive(i => Math.min(last, i + 1)); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActive(i => Math.max(0, i - 1)); }
    else if (event.key === 'Home') { event.preventDefault(); setActive(0); }
    else if (event.key === 'End') { event.preventDefault(); setActive(last); }
    else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(active); }
    else if (event.key === 'Escape') { event.preventDefault(); close(); }
    else if (event.key === 'Tab') { setOpen(false); }
  };

  return (
    <div className={styles.dropdown} ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        id={`${id}-button`}
        className={styles.dropdownButton}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${labelId} ${id}-button`}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onButtonKey}
        disabled={disabled}
      >
        <span>{value}</span>
        <CaretDown size={12} weight="bold" className={`${styles.dropdownCaret} ${open ? styles.dropdownCaretOpen : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <ul
          ref={listRef}
          className={styles.dropdownMenu}
          role="listbox"
          tabIndex={-1}
          aria-labelledby={labelId}
          aria-activedescendant={`${id}-option-${active}`}
          onKeyDown={onListKey}
        >
          {options.map((option, index) => (
            <li
              key={option}
              id={`${id}-option-${index}`}
              role="option"
              aria-selected={option === value}
              className={`${styles.dropdownItem} ${option === value ? styles.dropdownItemSelected : ''} ${index === active ? styles.dropdownItemActive : ''}`}
              onMouseEnter={() => setActive(index)}
              onMouseDown={event => event.preventDefault()}
              onClick={() => choose(index)}
            >
              <span>{option}</span>
              {option === value && <Check size={14} weight="bold" aria-hidden="true" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

// Jahresabschluss: close a year (1 January up to a chosen day), see closed
// years and undo. Closing only records the period; nothing is deleted.
export const ArchivePage: React.FC = () => {
  const today = viennaToday();
  const yesterday = shiftDay(today, -1);
  const currentYear = Number(today.slice(0, 4));
  const years = useMemo(() => {
    const list: number[] = [];
    for (let y = Math.max(FIRST_YEAR, Number(yesterday.slice(0, 4)) - 3); y <= Number(yesterday.slice(0, 4)); y++) list.push(y);
    return list.reverse();
  }, [yesterday]);
  const defaultYear = years.includes(currentYear - 1) ? currentYear - 1 : years[0];
  const maxEndFor = (year: number) => (yesterday < `${year}-12-31` ? yesterday : `${year}-12-31`);

  const [year, setYear] = useState<number>(defaultYear);
  const [periodEnd, setPeriodEnd] = useState<string>(maxEndFor(defaultYear));
  const [preview, setPreview] = useState<DataArchivePreview | null>(null);
  const [previewFor, setPreviewFor] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState<'preview' | 'create' | null>(null);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  const [history, setHistory] = useState<DataArchiveHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [restoreId, setRestoreId] = useState<string | null>(null);
  const [restoreConfirmation, setRestoreConfirmation] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [showRestored, setShowRestored] = useState(false);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const result = await dataArchiveService.list();
      setHistory(result.history || []);
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : 'Archive konnten nicht geladen werden.');
    } finally {
      setHistoryLoading(false);
    }
  }, []);
  useEffect(() => { void loadHistory(); }, [loadHistory]);

  const requestKey = `${year}|${periodEnd}`;
  const previewIsCurrent = preview !== null && previewFor === requestKey;
  const blockedByExisting = previewIsCurrent && Boolean(preview?.existing_archive_id);
  const previewTotal = total(preview?.counts);
  const canCreate = previewIsCurrent && !blockedByExisting && previewTotal > 0 && confirmation.trim() === String(year) && busy === null;

  const chooseYear = (value: number) => {
    setYear(value);
    setPeriodEnd(maxEndFor(value));
    setConfirmation('');
    setMessage(null);
  };

  const loadPreview = async () => {
    setBusy('preview');
    setMessage(null);
    setConfirmation('');
    try {
      const result = await dataArchiveService.preview(year, periodEnd);
      setPreview(result);
      setPreviewFor(requestKey);
    } catch (error) {
      setPreview(null);
      setMessage({ kind: 'error', text: error instanceof Error ? error.message : 'Vorschau fehlgeschlagen.' });
    } finally {
      setBusy(null);
    }
  };

  const createArchive = async () => {
    if (!preview || !canCreate) return;
    setBusy('create');
    setMessage(null);
    try {
      await dataArchiveService.create({ year, periodEnd, confirmation: confirmation.trim(), expected: preview.counts });
      setMessage({ kind: 'success', text: `${year} ist abgeschlossen. Die Daten liegen jetzt im Archiv ${year} und laden nur noch beim Aufklappen.` });
      setPreview(null);
      setPreviewFor('');
      setConfirmation('');
      await loadHistory();
    } catch (error) {
      setMessage({ kind: 'error', text: error instanceof Error ? error.message : 'Abschluss fehlgeschlagen.' });
      // Counts may have changed meanwhile; the admin reloads the preview first.
      setPreviewFor('');
    } finally {
      setBusy(null);
    }
  };

  const restoreArchive = async (entry: DataArchiveHistoryEntry) => {
    setRestoring(true);
    setRestoreError(null);
    try {
      await dataArchiveService.restore(entry.id, restoreConfirmation.trim());
      setRestoreId(null);
      setRestoreConfirmation('');
      setMessage({ kind: 'success', text: `Archiv ${entry.label} ist rückgängig gemacht. Die Daten erscheinen wieder in Listen und Exporten.` });
      await loadHistory();
    } catch (error) {
      setRestoreError(error instanceof Error ? error.message : 'Rückgängig machen fehlgeschlagen.');
    } finally {
      setRestoring(false);
    }
  };

  const active = history.filter(entry => !entry.restored_at);
  const restored = history.filter(entry => entry.restored_at);

  return (
    <div className={styles.page}>
      <section className={styles.card} aria-labelledby="archive-close-title">
        <div className={styles.cardHeader}>
          <span className={styles.cardIcon} aria-hidden="true"><Archive size={22} weight="duotone" /></span>
          <div>
            <h2 id="archive-close-title" className={styles.cardTitle}>Jahr abschließen</h2>
            <p className={styles.cardText}>
              Wellen, Vorbestellungen, Vorverkauf/Produktersatz, NaRa-Incentive, Fragebogen-Antworten und Zeiterfassung
              des Zeitraums verschwinden aus Dashboard, Listen und Standard-Exporten. Auf jeder Seite bleibt das Jahr als
              eingeklappte Zeile erreichbar und lädt erst beim Aufklappen. Es wird nichts gelöscht oder verändert, und
              der Abschluss lässt sich jederzeit rückgängig machen. Produkte, Märkte, Gebietsleiter, Benutzer und
              Fragebogen-Vorlagen bleiben wie sie sind. Die App der Gebietsleiter ändert sich nicht.
            </p>
          </div>
        </div>

        <div className={styles.form}>
          <div className={styles.field}>
            <span id="archive-year-label">Jahr</span>
            <YearDropdown value={year} options={years} onChange={chooseYear} disabled={busy !== null} labelId="archive-year-label" />
          </div>
          <div className={styles.field}>
            <span id="archive-start-label">Von</span>
            <output className={styles.fixedDate} aria-labelledby="archive-start-label">01.01.{year}</output>
          </div>
          <div className={styles.field}>
            <span>Bis einschließlich</span>
            <div className={styles.datePickerField}>
              <CustomDatePicker
                value={periodEnd}
                min={`${year}-01-01`}
                max={maxEndFor(year)}
                onChange={value => { setPeriodEnd(value); setConfirmation(''); setMessage(null); }}
                disabled={busy !== null}
                ariaLabel="Bis einschließlich"
                placeholder="Datum wählen"
              />
            </div>
          </div>
          <button type="button" className={styles.secondaryButton} onClick={() => void loadPreview()} disabled={busy !== null || !periodEnd}>
            {busy === 'preview' ? 'Vorschau wird geladen …' : 'Vorschau laden'}
          </button>
        </div>

        {previewIsCurrent && preview && (
          <div className={styles.preview} aria-live="polite">
            <h3 className={styles.previewTitle}>
              Vorschau {formatArchiveDate(preview.period_start)} – {formatArchiveDate(preview.period_end)}
            </h3>
            <dl className={styles.counts}>
              {ARCHIVE_COUNT_LABELS.map(([key, label]) => (
                <div key={key} className={styles.countRow}>
                  <dt>{label}</dt>
                  <dd>{Number(preview.counts[key] || 0).toLocaleString('de-AT')}</dd>
                </div>
              ))}
            </dl>
            {blockedByExisting ? (
              <p className={styles.notice}>
                <Warning size={18} weight="fill" aria-hidden="true" />
                Für {year} gibt es bereits ein aktives Archiv bis {formatArchiveDate(preview.existing_period_end || '')}.
                Zum Ändern des Zeitraums das Archiv unten erst rückgängig machen.
              </p>
            ) : previewTotal === 0 ? (
              <p className={styles.notice}>
                <Info size={18} weight="fill" aria-hidden="true" />
                Im gewählten Zeitraum gibt es keine Daten zum Archivieren.
              </p>
            ) : (
              <div className={styles.confirm}>
                <label className={styles.field}>
                  <span>Zum Bestätigen <strong>{year}</strong> eintippen</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={confirmation}
                    onChange={event => setConfirmation(event.target.value)}
                    placeholder={String(year)}
                    disabled={busy !== null}
                  />
                </label>
                <button type="button" className={styles.primaryButton} onClick={() => void createArchive()} disabled={!canCreate}>
                  {busy === 'create' ? 'Wird abgeschlossen …' : `Jahr ${year} abschließen`}
                </button>
              </div>
            )}
          </div>
        )}

        {message && (
          <p className={message.kind === 'error' ? styles.error : styles.success} role={message.kind === 'error' ? 'alert' : 'status'}>
            {message.kind === 'success' && <CheckCircle size={18} weight="fill" aria-hidden="true" />}
            {message.text}
          </p>
        )}
      </section>

      <section className={styles.card} aria-labelledby="archive-list-title">
        <h2 id="archive-list-title" className={styles.cardTitle}>Abgeschlossene Jahre</h2>
        {historyLoading ? (
          <p className={styles.muted}>Wird geladen …</p>
        ) : historyError ? (
          <p className={styles.error} role="alert">{historyError}</p>
        ) : active.length === 0 ? (
          <p className={styles.muted}>Noch kein Jahr abgeschlossen.</p>
        ) : (
          <ul className={styles.archiveList}>
            {active.map(entry => (
              <li key={entry.id} className={styles.archiveItem}>
                <div className={styles.archiveMain}>
                  <strong>Archiv {entry.label}</strong>
                  <span>{formatArchivePeriod(entry)}</span>
                  <span className={styles.muted}>
                    Abgeschlossen am {entry.created_at ? formatTimestamp(entry.created_at) : '—'}
                    {entry.created_by_name ? ` von ${entry.created_by_name}` : ''} · {total(entry.summary).toLocaleString('de-AT')} Datensätze
                  </span>
                </div>
                {restoreId === entry.id ? (
                  <div className={styles.restoreConfirm}>
                    <label className={styles.field}>
                      <span>Zum Rückgängigmachen <strong>{entry.label}</strong> eintippen</span>
                      <input type="text" inputMode="numeric" autoComplete="off" value={restoreConfirmation}
                        onChange={event => setRestoreConfirmation(event.target.value)} placeholder={entry.label} disabled={restoring} />
                    </label>
                    <div className={styles.restoreActions}>
                      <button type="button" className={styles.secondaryButton} onClick={() => { setRestoreId(null); setRestoreError(null); }} disabled={restoring}>
                        Abbrechen
                      </button>
                      <button type="button" className={styles.dangerButton} onClick={() => void restoreArchive(entry)}
                        disabled={restoring || restoreConfirmation.trim() !== entry.label}>
                        {restoring ? 'Wird rückgängig gemacht …' : 'Rückgängig machen'}
                      </button>
                    </div>
                    {restoreError && <p className={styles.error} role="alert">{restoreError}</p>}
                  </div>
                ) : (
                  <button type="button" className={styles.secondaryButton} onClick={() => { setRestoreId(entry.id); setRestoreConfirmation(''); setRestoreError(null); }}>
                    <ArrowCounterClockwise size={16} weight="bold" aria-hidden="true" /> Rückgängig
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {restored.length > 0 && (
          <div className={styles.restoredDetails}>
            <button
              type="button"
              className={styles.restoredToggle}
              aria-expanded={showRestored}
              aria-controls="archive-restored-list"
              onClick={() => setShowRestored(open => !open)}
            >
              <CaretDown size={14} weight="bold" className={`${styles.dropdownCaret} ${showRestored ? styles.dropdownCaretOpen : ''}`} aria-hidden="true" />
              Rückgängig gemachte Abschlüsse ({restored.length})
            </button>
            {showRestored && (
            <ul className={styles.archiveList} id="archive-restored-list">
              {restored.map(entry => (
                <li key={entry.id} className={`${styles.archiveItem} ${styles.archiveItemRestored}`}>
                  <div className={styles.archiveMain}>
                    <strong>Archiv {entry.label}</strong>
                    <span>{formatArchivePeriod(entry)}</span>
                    <span className={styles.muted}>
                      Rückgängig am {entry.restored_at ? formatTimestamp(entry.restored_at) : '—'}
                      {entry.restored_by_name ? ` von ${entry.restored_by_name}` : ''}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
