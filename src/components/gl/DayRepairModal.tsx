import { useState } from 'react';
import { X } from '@phosphor-icons/react';
import { dayTrackingService, type VehicleUsage } from '../../services/dayTrackingService';
import { formatDayRepairTimeInput, validDayRepairTime } from '../../utils/dayRepairTimeInput';
import styles from './DayTrackingModal.module.css';

export function DayRepairModal({ glId, date, onClose, onSaved }: { glId: string; date: string; onClose: () => void; onSaved: () => void }) {
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [vehicle, setVehicle] = useState<VehicleUsage>('undecided');
  const [startKm, setStartKm] = useState('');
  const [endKm, setEndKm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    if (saving) return;
    if (!validDayRepairTime(start) || !validDayRepairTime(end)) {
      setError('Bitte gültige Arbeitszeiten im Format HH:MM eingeben, z. B. 09:15.');
      return;
    }
    if (end <= start) {
      setError('Das Arbeitsende muss nach dem Arbeitsbeginn liegen.');
      return;
    }
    setSaving(true); setError('');
    try {
      await dayTrackingService.repairDay(glId, { date, day_start_time: start, day_end_time: end, vehicle_usage: vehicle, km_stand_start: startKm, km_stand_end: endKm });
      onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.'); }
    finally { setSaving(false); }
  };
  return <div className={styles.overlay}>
    <section className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="day-repair-title">
      <header className={styles.header}><h2 className={styles.title} id="day-repair-title">Tag ergänzen · {date.split('-').reverse().join('.')}</h2><button className={styles.closeButton} aria-label="Schließen" disabled={saving} onClick={onClose}><X size={24}/></button></header>
      <div className={styles.content}>
        <p>Bitte bestätige die tatsächlichen Arbeitszeiten und ob du an diesem Tag dein Auto genutzt hast. Eine Hotelübernachtung ist keine Arbeitszeit.</p>
        <label className={styles.vehicleTimeLabel}>Arbeitsbeginn<input className={styles.timeInput} aria-label="Arbeitsbeginn" placeholder="HH:MM" value={start} onChange={e => { setStart(formatDayRepairTimeInput(e.target.value)); setError(''); }} inputMode="numeric" /></label>
        <label className={styles.vehicleTimeLabel}>Arbeitsende<input className={styles.timeInput} aria-label="Arbeitsende" placeholder="HH:MM" value={end} onChange={e => { setEnd(formatDayRepairTimeInput(e.target.value)); setError(''); }} inputMode="numeric" /></label>
        <div className={styles.startOptions}>
          <button className={styles.startOptionCard} aria-pressed={vehicle === 'with_car'} onClick={() => setVehicle('with_car')}>Mit Auto {vehicle === 'with_car' ? '✓' : ''}</button>
          <button className={styles.startOptionCard} aria-pressed={vehicle === 'without_car'} onClick={() => setVehicle('without_car')}>Ohne Auto {vehicle === 'without_car' ? '✓' : ''}</button>
        </div>
        {vehicle === 'with_car' && <>
          <label className={styles.vehicleTimeLabel}>Start-KM<input className={styles.timeInput} aria-label="Start-KM" inputMode="decimal" value={startKm} onChange={e => setStartKm(e.target.value)}/></label>
          <label className={styles.vehicleTimeLabel}>End-KM<input className={styles.timeInput} aria-label="End-KM" inputMode="decimal" value={endKm} onChange={e => setEndKm(e.target.value)}/></label>
        </>}
        {error && <p role="alert" className={styles.errorMessage}>{error}</p>}
        <button className={styles.kmStandConfirm} onClick={save} disabled={saving || vehicle === 'undecided' || !start || !end}>{saving ? 'Wird gespeichert …' : 'Tagesdaten bestätigen'}</button>
      </div>
    </section>
  </div>;
}
