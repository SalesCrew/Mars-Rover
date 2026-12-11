import React, { useMemo, useState } from 'react';
import { X, CheckSquare, Square, DownloadSimple } from '@phosphor-icons/react';
import { marketChainFilterOptions } from '../../utils/marketChains';
import styles from './FragebogenDistributionExportModal.module.css';
import { useDataArchives } from '../../services/dataArchiveService';

export interface DistributionQuestionOption {
  id: string;
  label: string;
  distributionsziel?: boolean;
  qualitaetsziel?: boolean;
  sourceIds?: string[];
}

export interface DistributionFragebogenOption {
  id: string;
  name: string;
  yesnoQuestions: DistributionQuestionOption[];
  availableChains: string[];
}

interface DistributionExportSelection {
  fragebogenIds: string[];
  questionIds: string[];
  chains: string[];
  targetFilter: 'all' | 'distribution' | 'quality';
  startDate?: string;
  endDate?: string;
  quarterCompression?: {
    enabled: boolean;
    year: number;
    quarter: 1 | 2 | 3 | 4;
  };
}

interface FragebogenDistributionExportModalProps {
  isOpen: boolean;
  isExporting: boolean;
  isLoadingItems?: boolean;
  fragebogenOptions: DistributionFragebogenOption[];
  onClose: () => void;
  onExport: (selection: DistributionExportSelection) => Promise<void>;
}

const normalizeQuestionGroupLabel = (label: string): string =>
  label
    .normalize('NFKC')
    .toLocaleLowerCase('de-AT')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const getSourceQuestionIds = (question: DistributionQuestionOption): string[] =>
  question.sourceIds?.length ? question.sourceIds : [question.id];

export const FragebogenDistributionExportModal: React.FC<FragebogenDistributionExportModalProps> = ({
  isOpen,
  isExporting,
  isLoadingItems = false,
  fragebogenOptions,
  onClose,
  onExport
}) => {
  const getDefaultTargetQuarter = (): { year: number; quarter: 1 | 2 | 3 | 4 } => {
    const now = new Date();
    const currentQuarter = Math.floor(now.getMonth() / 3) + 1;
    if (currentQuarter === 1) {
      return { year: now.getFullYear() - 1, quarter: 4 };
    }
    return { year: now.getFullYear(), quarter: (currentQuarter - 1) as 1 | 2 | 3 | 4 };
  };

  const defaultTargetQuarter = useMemo(() => getDefaultTargetQuarter(), []);
  const availableQuarterYears = useMemo(() => {
    const currentYear = new Date().getFullYear();
    return [currentYear - 1, currentYear, currentYear + 1];
  }, []);

  const [selectedFragebogenIds, setSelectedFragebogenIds] = useState<string[]>([]);
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>([]);
  const [selectedChains, setSelectedChains] = useState<string[]>([]);
  const [targetFilter, setTargetFilter] = useState<'all' | 'distribution' | 'quality'>('all');
  const [startDate, setStartDate] = useState('');
  // Jahresabschluss: without dates, closed years are left out of the export.
  const archives = useDataArchives();
  const [endDate, setEndDate] = useState('');
  const [compressToQuarter, setCompressToQuarter] = useState(false);
  const [targetQuarterYear, setTargetQuarterYear] = useState(defaultTargetQuarter.year);
  const [targetQuarter, setTargetQuarter] = useState<1 | 2 | 3 | 4>(defaultTargetQuarter.quarter);
  const [error, setError] = useState<string | null>(null);

  const selectedFragebogen = useMemo(
    () => fragebogenOptions.filter(f => selectedFragebogenIds.includes(f.id)),
    [fragebogenOptions, selectedFragebogenIds]
  );

  const availableQuestions = useMemo(() => {
    const shouldGroupHistoricalQuestions = selectedFragebogen.length > 1;
    const map = new Map<string, DistributionQuestionOption>();

    selectedFragebogen.forEach(f => {
      f.yesnoQuestions.forEach(q => {
        const groupKey = shouldGroupHistoricalQuestions
          ? normalizeQuestionGroupLabel(q.label) || q.id
          : q.id;
        const existing = map.get(groupKey);

        if (!existing) {
          map.set(groupKey, { ...q, sourceIds: [q.id] });
          return;
        }

        map.set(groupKey, {
          ...existing,
          sourceIds: Array.from(new Set([...getSourceQuestionIds(existing), q.id])),
          distributionsziel: existing.distributionsziel === true || q.distributionsziel === true,
          qualitaetsziel: existing.qualitaetsziel === true || q.qualitaetsziel === true
        });
      });
    });

    const questions = Array.from(map.values());
    if (targetFilter === 'distribution') {
      return questions.filter(q => q.distributionsziel === true);
    }
    if (targetFilter === 'quality') {
      return questions.filter(q => q.qualitaetsziel === true);
    }
    return questions;
  }, [selectedFragebogen, targetFilter]);

  const availableChains = useMemo(() => {
    return marketChainFilterOptions(selectedFragebogen.flatMap(f => f.availableChains));
  }, [selectedFragebogen]);

  const isQuestionSelected = (question: DistributionQuestionOption): boolean =>
    getSourceQuestionIds(question).some(id => selectedQuestionIds.includes(id));

  const allQuestionsSelected = availableQuestions.length > 0
    && availableQuestions.every(isQuestionSelected);
  const allChainsSelected = availableChains.length > 0
    && availableChains.every(chain => selectedChains.includes(chain));

  const toggleFragebogen = (id: string) => {
    setError(null);
    setSelectedFragebogenIds(prev => {
      const next = prev.includes(id) ? prev.filter(v => v !== id) : [...prev, id];
      return next;
    });
  };

  const toggleQuestion = (question: DistributionQuestionOption) => {
    setError(null);
    const sourceIds = getSourceQuestionIds(question);
    setSelectedQuestionIds(prev => {
      const selectedSet = new Set(prev);
      const isSelected = sourceIds.some(id => selectedSet.has(id));

      sourceIds.forEach(id => {
        if (isSelected) selectedSet.delete(id);
        else selectedSet.add(id);
      });

      return Array.from(selectedSet);
    });
  };

  const toggleChain = (chain: string) => {
    setError(null);
    setSelectedChains(prev => (prev.includes(chain) ? prev.filter(v => v !== chain) : [...prev, chain]));
  };

  const handleSelectAllQuestions = () => {
    setError(null);
    const availableQuestionIds = availableQuestions.flatMap(getSourceQuestionIds);
    if (allQuestionsSelected) {
      const availableSet = new Set(availableQuestionIds);
      setSelectedQuestionIds(prev => prev.filter(id => !availableSet.has(id)));
      return;
    }
    setSelectedQuestionIds(prev => {
      const merged = new Set(prev);
      availableQuestionIds.forEach(id => merged.add(id));
      return Array.from(merged.values());
    });
  };

  const handleSelectAllChains = () => {
    setError(null);
    if (allChainsSelected) {
      setSelectedChains(prev => prev.filter(c => !availableChains.includes(c)));
      return;
    }
    setSelectedChains(prev => {
      const merged = new Set(prev);
      availableChains.forEach(c => merged.add(c));
      return Array.from(merged.values());
    });
  };

  const handleExport = async () => {
    if (startDate && endDate && startDate > endDate) {
      setError('Das Beginn-Datum darf nicht nach dem Ende-Datum liegen.');
      return;
    }
    if (selectedFragebogenIds.length === 0) {
      setError('Bitte mindestens einen Fragebogen auswählen.');
      return;
    }

    const validQuestionIds = Array.from(new Set(
      availableQuestions
        .filter(isQuestionSelected)
        .flatMap(getSourceQuestionIds)
    ));
    if (validQuestionIds.length === 0) {
      setError('Bitte mindestens ein Ja/Nein-Item auswählen.');
      return;
    }

    const validChains = selectedChains.filter(chain => availableChains.includes(chain));

    setError(null);
    await onExport({
      fragebogenIds: selectedFragebogenIds,
      questionIds: validQuestionIds,
      chains: validChains,
      targetFilter,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      quarterCompression: {
        enabled: compressToQuarter,
        year: targetQuarterYear,
        quarter: targetQuarter
      }
    });
  };

  React.useEffect(() => {
    const availableQuestionSet = new Set(availableQuestions.flatMap(getSourceQuestionIds));
    setSelectedQuestionIds(prev => prev.filter(id => availableQuestionSet.has(id)));

    const availableChainSet = new Set(availableChains);
    setSelectedChains(prev => prev.filter(c => availableChainSet.has(c)));
  }, [availableQuestions, availableChains]);

  if (!isOpen) return null;

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <h2 className={styles.title}>Fragebogen Distribution Export</h2>
          <button type="button" className={styles.closeButton} onClick={onClose} disabled={isExporting}>
            <X size={20} weight="bold" />
          </button>
        </div>

        <div className={styles.body}>
          <section className={styles.section}>
            <div className={styles.sectionHeader}>
              <h3>Fragebögen</h3>
            </div>
            <div className={styles.checkList}>
              {fragebogenOptions.length === 0 ? (
                <div className={styles.emptyState}>Keine Fragebögen verfügbar.</div>
              ) : fragebogenOptions.map(option => (
                <label key={option.id} className={styles.checkItem}>
                  <input
                    type="checkbox"
                    checked={selectedFragebogenIds.includes(option.id)}
                    onChange={() => toggleFragebogen(option.id)}
                    disabled={isExporting}
                  />
                  <span>{option.name}</span>
                </label>
              ))}
            </div>
          </section>

          <section className={styles.section}>
            <div className={styles.sectionHeader}>
              <h3>Ja/Nein Items</h3>
              <button
                type="button"
                className={styles.toggleAllButton}
                onClick={handleSelectAllQuestions}
                disabled={isExporting || availableQuestions.length === 0}
              >
                {allQuestionsSelected ? <CheckSquare size={16} weight="fill" /> : <Square size={16} weight="regular" />}
                {allQuestionsSelected ? 'Alle abwählen' : 'Alle auswählen'}
              </button>
            </div>
            <div className={styles.targetFilter}>
              <button
                type="button"
                className={`${styles.targetFilterButton} ${targetFilter === 'all' ? styles.targetFilterButtonActive : ''}`}
                onClick={() => setTargetFilter('all')}
                disabled={isExporting}
              >
                Alle
              </button>
              <button
                type="button"
                className={`${styles.targetFilterButton} ${targetFilter === 'distribution' ? styles.targetFilterButtonActive : ''}`}
                onClick={() => setTargetFilter('distribution')}
                disabled={isExporting}
              >
                Distributionsziel
              </button>
              <button
                type="button"
                className={`${styles.targetFilterButton} ${targetFilter === 'quality' ? styles.targetFilterButtonActive : ''}`}
                onClick={() => setTargetFilter('quality')}
                disabled={isExporting}
              >
                Qualitätsziel
              </button>
            </div>
            <div className={styles.checkList}>
              {availableQuestions.length === 0 ? (
                <div className={styles.emptyState}>
                  {selectedFragebogenIds.length === 0
                    ? 'Bitte zuerst Fragebogen auswählen.'
                    : isLoadingItems
                      ? 'Lade Ja/Nein-Items…'
                      : 'Keine Ja/Nein-Items in der Auswahl gefunden.'}
                </div>
              ) : availableQuestions.map(question => (
                <label key={question.id} className={styles.checkItem}>
                  <input
                    type="checkbox"
                    checked={isQuestionSelected(question)}
                    onChange={() => toggleQuestion(question)}
                    disabled={isExporting}
                  />
                  <span>{question.label}</span>
                </label>
              ))}
            </div>
          </section>

          <section className={styles.section}>
            <div className={styles.sectionHeader}>
              <h3>Handelsketten (optional)</h3>
              <button
                type="button"
                className={styles.toggleAllButton}
                onClick={handleSelectAllChains}
                disabled={isExporting || availableChains.length === 0}
              >
                {allChainsSelected ? <CheckSquare size={16} weight="fill" /> : <Square size={16} weight="regular" />}
                {allChainsSelected ? 'Alle abwählen' : 'Alle auswählen'}
              </button>
            </div>
            <div className={styles.checkList}>
              {availableChains.length === 0 ? (
                <div className={styles.emptyState}>Keine Ketten für die Auswahl gefunden.</div>
              ) : availableChains.map(chain => (
                <label key={chain} className={styles.checkItem}>
                  <input
                    type="checkbox"
                    checked={selectedChains.includes(chain)}
                    onChange={() => toggleChain(chain)}
                    disabled={isExporting}
                  />
                  <span>{chain}</span>
                </label>
              ))}
            </div>
          </section>

          <section className={`${styles.section} ${styles.optionsSection}`}>
            <div className={styles.sectionHeader}>
              <h3>Zeitraum</h3>
            </div>
            <div className={styles.optionBody}>
              <div className={styles.dateRange}>
                <label className={styles.dateField}>
                  <span>Von</span>
                  <input
                    type="date"
                    value={startDate}
                    max={endDate || undefined}
                    onChange={(event) => { setStartDate(event.target.value); setError(null); }}
                    disabled={isExporting}
                  />
                </label>
                <label className={styles.dateField}>
                  <span>Bis</span>
                  <input
                    type="date"
                    value={endDate}
                    min={startDate || undefined}
                    onChange={(event) => { setEndDate(event.target.value); setError(null); }}
                    disabled={isExporting}
                  />
                </label>
                {(startDate || endDate) && (
                  <button type="button" className={styles.toggleAllButton}
                    onClick={() => { setStartDate(''); setEndDate(''); setError(null); }}
                    disabled={isExporting}>
                    Zeitraum zurücksetzen
                  </button>
                )}
              </div>
              <p className={styles.dateHint}>
                Filtert nach dem Antwortdatum, inklusive Beginn und Ende (Europe/Vienna).
                {archives.length === 0
                  ? ' Ohne Datum wird der gesamte Zeitraum exportiert.'
                  : ` Ohne Datum werden nur aktuelle Antworten exportiert. Abgeschlossene Jahre (${archives.map(a => `Archiv ${a.label}`).join(', ')}) sind mit einem Zeitraum enthalten.`}
              </p>
              <p className={styles.dateHint}>
                In der Quartalsansicht bleiben verlängerte Perfect-Store-Fragebögen in ihrem ursprünglichen Quartal.
              </p>
              <div className={styles.compressionOptions}>
                <label className={styles.optionToggle}>
                  <input
                    type="checkbox"
                    checked={compressToQuarter}
                    onChange={(event) => setCompressToQuarter(event.target.checked)}
                    disabled={isExporting}
                  />
                  <span>Alles in ein Quartal komprimieren</span>
                </label>

                {compressToQuarter && (
                  <div className={styles.quarterControls}>
                    <label className={styles.selectField}>
                      <span>Quartal</span>
                      <select
                        value={targetQuarter}
                        onChange={(event) => setTargetQuarter(Number(event.target.value) as 1 | 2 | 3 | 4)}
                        disabled={isExporting}
                      >
                        <option value={1}>Q1</option>
                        <option value={2}>Q2</option>
                        <option value={3}>Q3</option>
                        <option value={4}>Q4</option>
                      </select>
                    </label>
                    <label className={styles.selectField}>
                      <span>Jahr</span>
                      <select
                        value={targetQuarterYear}
                        onChange={(event) => setTargetQuarterYear(Number(event.target.value))}
                        disabled={isExporting}
                      >
                        {availableQuarterYears.map(year => (
                          <option key={year} value={year}>{year}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>

        {error && <div className={styles.errorBanner}>{error}</div>}

        <div className={styles.footer}>
          <button type="button" className={styles.cancelButton} onClick={onClose} disabled={isExporting}>
            Abbrechen
          </button>
          <button type="button" className={styles.exportButton} onClick={handleExport} disabled={isExporting}>
            <DownloadSimple size={16} weight="bold" />
            {isExporting ? 'Exportiere…' : 'Exportieren'}
          </button>
        </div>
      </div>
    </div>
  );
};

