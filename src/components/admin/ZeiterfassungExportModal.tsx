import React, { useId, useState } from 'react';
import { X, ClockCountdown, Receipt, ArrowLeft, DownloadSimple } from '@phosphor-icons/react';
import styles from './ZeiterfassungExportModal.module.css';

interface ZeiterfassungExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onExportZeiterfassung: (month: number, year: number) => void;
  onExportDiaeten: (month: number, year: number) => void;
}

const MONTHS = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'
];

export const ZeiterfassungExportModal: React.FC<ZeiterfassungExportModalProps> = ({
  isOpen,
  onClose,
  onExportZeiterfassung,
  onExportDiaeten,
}) => {
  const now = new Date();
  const [step, setStep] = useState<'choose' | 'zeiterfassung' | 'diaeten'>('choose');
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const pickerId = useId();

  if (!isOpen) return null;

  const handleClose = () => {
    setStep('choose');
    onClose();
  };

  // Zeiterfassung and Diäten share the same month and year picker.
  const handleExport = () => {
    if (step === 'zeiterfassung') onExportZeiterfassung(selectedMonth, selectedYear);
    else onExportDiaeten(selectedMonth, selectedYear);
    setStep('choose');
  };

  const years = [now.getFullYear() - 1, now.getFullYear()];

  return (
    <div className={styles.overlay} onClick={handleClose}>
      <div className={styles.modal} role="dialog" aria-modal="true" aria-labelledby={`${pickerId}-title`} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <div className={styles.headerText}>
            {step === 'choose' ? (
              <>
                <h2 className={styles.title} id={`${pickerId}-title`}>Export</h2>
                <p className={styles.subtitle}>Was möchtest du exportieren?</p>
              </>
            ) : step === 'zeiterfassung' ? (
              <>
                <h2 className={styles.title} id={`${pickerId}-title`}>Zeiterfassung Export</h2>
                <p className={styles.subtitle}>Monat auswählen</p>
              </>
            ) : (
              <>
                <h2 className={styles.title} id={`${pickerId}-title`}>Diäten Export</h2>
                <p className={styles.subtitle}>Abrechnungszeitraum auswählen</p>
              </>
            )}
          </div>
          <button className={styles.closeBtn} onClick={handleClose} aria-label="Schließen">
            <X size={18} weight="bold" />
          </button>
        </div>

        {step === 'choose' ? (
          <div className={styles.options}>
            <button className={styles.optionCard} onClick={() => setStep('zeiterfassung')}>
              <div className={styles.optionIcon} data-color="blue">
                <ClockCountdown size={28} weight="duotone" />
              </div>
              <div className={styles.optionText}>
                <div className={styles.optionTitle}>Zeiterfassung</div>
                <div className={styles.optionDesc}>Arbeitszeiten, Marktbesuche & Zusatzeinträge</div>
              </div>
              <div className={styles.optionArrow}>›</div>
            </button>

            <button className={styles.optionCard} onClick={() => setStep('diaeten')}>
              <div className={styles.optionIcon} data-color="amber">
                <Receipt size={28} weight="duotone" />
              </div>
              <div className={styles.optionText}>
                <div className={styles.optionTitle}>Diäten</div>
                <div className={styles.optionDesc}>Reisekostenabrechnung nach Kollektivvertrag Wien</div>
              </div>
              <div className={styles.optionArrow}>›</div>
            </button>
          </div>
        ) : (
          <div className={styles.diaetenStep}>
            <button className={styles.backBtn} onClick={() => setStep('choose')}>
              <ArrowLeft size={16} weight="bold" />
              <span>Zurück</span>
            </button>

            <div className={styles.yearField}>
              <label className={styles.pickerLabel} htmlFor={`${pickerId}-year`}>Jahr</label>
              <select id={`${pickerId}-year`} className={styles.yearSelect} value={selectedYear}
                onChange={(event) => setSelectedYear(Number(event.target.value))}>
                {years.map(year => <option key={year} value={year}>{year}</option>)}
              </select>
            </div>

            <fieldset className={styles.monthField}>
              <legend className={styles.pickerLabel}>Monat</legend>
              <div className={styles.monthGrid}>
                {MONTHS.map((month, index) => (
                  <label key={month} className={styles.monthChoice}>
                    <input type="radio" name={`${pickerId}-month`} checked={selectedMonth === index}
                      onChange={() => setSelectedMonth(index)} />
                    <span>{month}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className={styles.pickerPreview} aria-live="polite">
              {MONTHS[selectedMonth]} {selectedYear}
            </div>

            <button className={styles.exportBtn} onClick={handleExport}>
              <DownloadSimple size={18} weight="bold" />
              <span>Exportieren</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
