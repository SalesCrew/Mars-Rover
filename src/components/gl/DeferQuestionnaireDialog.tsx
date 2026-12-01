import React from 'react';
import { createPortal } from 'react-dom';
import styles from './DeferQuestionnaireDialog.module.css';

export function DeferQuestionnaireDialog({ marketName, saving, error, times, onContinue, onDefer, onAbort }: {
  marketName: string; saving: boolean; error: string | null;
  times?: { start: string; end: string; onStart: (value: string) => void; onEnd: (value: string) => void };
  onContinue: () => void; onDefer: () => void; onAbort: () => void;
}) {
  const first = React.useRef<HTMLButtonElement>(null);
  const [confirmTimes, setConfirmTimes] = React.useState(false);
  React.useEffect(() => { const previous = document.activeElement as HTMLElement | null; first.current?.focus(); return () => { if (previous?.isConnected) previous.focus(); }; }, []);
  return createPortal(<div className={styles.backdrop} onKeyDown={event => {
    if (event.key === 'Escape' && !saving) onContinue();
    if (event.key === 'Tab') {
      const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)'));
      const at = buttons.indexOf(document.activeElement as HTMLElement);
      if (event.shiftKey && at === 0) { event.preventDefault(); buttons.at(-1)?.focus(); }
      if (!event.shiftKey && at === buttons.length - 1) { event.preventDefault(); buttons[0]?.focus(); }
    }
  }}>
    <section className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="defer-questionnaire-title" aria-describedby="defer-questionnaire-description">
      <button type="button" className={styles.dismiss} aria-label="Auswahl schließen" disabled={saving} onClick={onContinue}>×</button>
      <p className={styles.market}>{marketName}</p>
      <h2 id="defer-questionnaire-title">Einsatz verlassen?</h2>
      <p id="defer-questionnaire-description">{confirmTimes ? 'Deine Antworten bleiben erhalten. Bestätige bitte die tatsächlichen Einsatzzeiten.' : 'Später fertig machen behält deine Antworten und Einsatzzeiten. Vollständig löschen entfernt alle Antworten sowie Start- und Endzeit.'}</p>
      {times && confirmTimes && <div className={styles.times}>
        <div className={styles.timeFields}>
          <label>Startzeit<input type="time" value={times.start} disabled={saving} onChange={event => times.onStart(event.target.value)} /></label>
          <label>Endzeit<input type="time" value={times.end} disabled={saving} onChange={event => times.onEnd(event.target.value)} /></label>
        </div>
      </div>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      <button ref={first} type="button" className={styles.primary} disabled={saving} onClick={() => times && !confirmTimes ? setConfirmTimes(true) : onDefer()}>{saving ? 'Bitte warten …' : confirmTimes ? 'Für später speichern' : 'Später fertig machen'}</button>
      {!confirmTimes && <button type="button" className={styles.abort} disabled={saving} onClick={onAbort}>Einsatz vollständig löschen</button>}
      <button type="button" className={styles.secondary} disabled={saving} onClick={() => confirmTimes ? setConfirmTimes(false) : onContinue()}>{confirmTimes ? 'Zurück zur Auswahl' : 'Im Einsatz bleiben'}</button>
    </section>
  </div>, document.body);
}
