import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, ArrowCounterClockwise, CheckCircle, Info, Warning } from '@phosphor-icons/react';
import styles from './ArchivePage.module.css';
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
          <label className={styles.field}>
            <span>Jahr</span>
            <select value={year} onChange={event => chooseYear(Number(event.target.value))} disabled={busy !== null}>
              {years.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </label>
          <div className={styles.field}>
            <span>Von</span>
            <output className={styles.fixedDate}>01.01.{year}</output>
          </div>
          <label className={styles.field}>
            <span>Bis einschließlich</span>
            <input
              type="date"
              value={periodEnd}
              min={`${year}-01-01`}
              max={maxEndFor(year)}
              onChange={event => { setPeriodEnd(event.target.value); setConfirmation(''); setMessage(null); }}
              disabled={busy !== null}
            />
          </label>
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
          <details className={styles.restoredDetails}>
            <summary>Rückgängig gemachte Abschlüsse ({restored.length})</summary>
            <ul className={styles.archiveList}>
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
          </details>
        )}
      </section>
    </div>
  );
};
