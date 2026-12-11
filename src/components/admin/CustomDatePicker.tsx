import React, { useState, useRef, useEffect } from 'react';
import ReactDOM from 'react-dom';
import { CaretLeft, CaretRight, Calendar } from '@phosphor-icons/react';
import styles from './CustomDatePicker.module.css';

interface CustomDatePickerProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Earliest selectable day (YYYY-MM-DD). Optional; without it every day is selectable. */
  min?: string;
  /** Latest selectable day (YYYY-MM-DD). Optional. */
  max?: string;
  disabled?: boolean;
  /** Accessible name when no visible label is linked. */
  ariaLabel?: string;
}

const toKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fromKey = (key: string) => new Date(`${key}T00:00:00`);

export const CustomDatePicker: React.FC<CustomDatePickerProps> = ({ 
  value, 
  onChange, 
  placeholder = 'Datum auswählen',
  min,
  max,
  disabled = false,
  ariaLabel,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  // Keyboard focus inside the grid (YYYY-MM-DD); null while using the mouse.
  const [focusDate, setFocusDate] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [dropdownPosition, setDropdownPosition] = useState({ top: 0, left: 0, width: 0, openUp: false });
  const pickerRef = useRef<HTMLDivElement>(null);
  const inputWrapperRef = useRef<HTMLDivElement>(null);

  const months = [
    'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
    'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'
  ];

  const weekDays = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        pickerRef.current && 
        !pickerRef.current.contains(target) &&
        inputWrapperRef.current &&
        !inputWrapperRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const updateDropdownPosition = () => {
    if (inputWrapperRef.current) {
      const rect = inputWrapperRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUp = spaceBelow < 300;
      setDropdownPosition({
        top: openUp ? rect.top - 8 : rect.bottom + 8,
        left: rect.left,
        width: rect.width,
        openUp
      });
    }
  };

  const isOutOfRange = (key: string) => Boolean((min && key < min) || (max && key > max));

  const openPicker = (viaKeyboard: boolean) => {
    if (disabled) return;
    updateDropdownPosition();
    // With limits, open on the chosen day's month so it is visible right away.
    if ((min || max) && value) setCurrentMonth(fromKey(value));
    if (viaKeyboard) {
      const start = value && !isOutOfRange(value) ? value : (max && toKey(new Date()) > max ? max : min && toKey(new Date()) < min ? min : toKey(new Date()));
      setCurrentMonth(fromKey(start));
      setFocusDate(start);
    } else {
      setFocusDate(null);
    }
    setIsOpen(true);
  };

  const closePicker = (returnFocus: boolean) => {
    setIsOpen(false);
    setFocusDate(null);
    if (returnFocus) inputRef.current?.focus();
  };

  const handleToggle = () => {
    if (disabled) return;
    if (!isOpen) {
      openPicker(false);
    } else {
      closePicker(false);
    }
  };

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') {
      event.preventDefault();
      if (!isOpen) openPicker(true);
    } else if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      closePicker(true);
    }
  };

  const handleGridKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key as 'ArrowLeft'];
    if (event.key === 'Escape') {
      event.preventDefault();
      closePicker(true);
      return;
    }
    if (!step) return;
    event.preventDefault();
    const base = focusDate ?? (value || toKey(new Date()));
    const next = fromKey(base);
    next.setDate(next.getDate() + step);
    const key = toKey(next);
    if (isOutOfRange(key)) return;
    setCurrentMonth(new Date(next.getFullYear(), next.getMonth()));
    setFocusDate(key);
  };

  useEffect(() => {
    if (!isOpen || !focusDate) return;
    const button = pickerRef.current?.querySelector<HTMLButtonElement>(`[data-date="${focusDate}"]`);
    button?.focus();
  }, [isOpen, focusDate, currentMonth]);

  const getDaysInMonth = (date: Date) => {
    const year = date.getFullYear();
    const month = date.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const daysInMonth = lastDay.getDate();
    
    // Get the day of week (0 = Sunday, 1 = Monday, etc.)
    // Adjust so Monday = 0
    let firstDayOfWeek = firstDay.getDay() - 1;
    if (firstDayOfWeek === -1) firstDayOfWeek = 6;

    const days: (number | null)[] = [];
    
    // Add empty cells for days before the first day
    for (let i = 0; i < firstDayOfWeek; i++) {
      days.push(null);
    }
    
    // Add all days of the month
    for (let i = 1; i <= daysInMonth; i++) {
      days.push(i);
    }

    return days;
  };

  const handlePrevMonth = () => {
    setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1));
  };

  const handleNextMonth = () => {
    setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1));
  };

  const handleDateSelect = (day: number) => {
    const year = currentMonth.getFullYear();
    const month = String(currentMonth.getMonth() + 1).padStart(2, '0');
    const dayStr = String(day).padStart(2, '0');
    const dateString = `${year}-${month}-${dayStr}`;
    if (isOutOfRange(dateString)) return;
    onChange(dateString);
    closePicker(focusDate !== null);
  };

  const dayKey = (day: number) => toKey(new Date(currentMonth.getFullYear(), currentMonth.getMonth(), day));
  const monthStartKey = toKey(new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1));
  const monthEndKey = toKey(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0));
  const prevDisabled = Boolean(min && monthStartKey <= min);
  const nextDisabled = Boolean(max && monthEndKey >= max);

  const formatDisplayDate = (dateStr: string) => {
    if (!dateStr) return '';
    const date = new Date(dateStr + 'T00:00:00');
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${day}.${month}.${year}`;
  };

  const isSelected = (day: number) => {
    if (!value) return false;
    const selectedDate = new Date(value + 'T00:00:00');
    return (
      selectedDate.getDate() === day &&
      selectedDate.getMonth() === currentMonth.getMonth() &&
      selectedDate.getFullYear() === currentMonth.getFullYear()
    );
  };

  const isToday = (day: number) => {
    const today = new Date();
    return (
      today.getDate() === day &&
      today.getMonth() === currentMonth.getMonth() &&
      today.getFullYear() === currentMonth.getFullYear()
    );
  };

  const days = getDaysInMonth(currentMonth);

  return (
    <>
      <div className={`${styles.datePickerWrapper} ${disabled ? styles.datePickerDisabled : ''}`}>
        <div className={styles.inputWrapper} ref={inputWrapperRef} onClick={handleToggle}>
          <input
            ref={inputRef}
            type="text"
            readOnly
            value={value ? formatDisplayDate(value) : ''}
            placeholder={placeholder}
            className={styles.input}
            onKeyDown={handleInputKeyDown}
            disabled={disabled}
            aria-label={ariaLabel}
            aria-haspopup="dialog"
            aria-expanded={isOpen}
          />
          <Calendar size={16} weight="regular" className={styles.calendarIcon} />
        </div>
      </div>

      {isOpen && ReactDOM.createPortal(
        <div 
          ref={pickerRef}
          role="dialog"
          aria-label={ariaLabel ? `${ariaLabel} – Kalender` : 'Kalender'}
          onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); closePicker(true); } }}
          className={`${styles.calendarDropdown} ${dropdownPosition.openUp ? styles.calendarDropdownUp : ''}`}
          style={{
            position: 'fixed',
            ...(dropdownPosition.openUp
              ? { bottom: `${window.innerHeight - dropdownPosition.top}px` }
              : { top: `${dropdownPosition.top}px` }),
            left: `${dropdownPosition.left}px`,
            minWidth: `${dropdownPosition.width}px`
          }}
        >
          <div className={styles.calendarHeader}>
            <button 
              type="button"
              className={styles.navButton} 
              onClick={handlePrevMonth}
              disabled={prevDisabled}
              aria-label="Vorheriger Monat"
            >
              <CaretLeft size={14} weight="bold" />
            </button>
            <div className={styles.monthYear}>
              {months[currentMonth.getMonth()]} {currentMonth.getFullYear()}
            </div>
            <button 
              type="button"
              className={styles.navButton} 
              onClick={handleNextMonth}
              disabled={nextDisabled}
              aria-label="Nächster Monat"
            >
              <CaretRight size={14} weight="bold" />
            </button>
          </div>

          <div className={styles.weekDays}>
            {weekDays.map(day => (
              <div key={day} className={styles.weekDay}>
                {day}
              </div>
            ))}
          </div>

          <div className={styles.daysGrid} onKeyDown={handleGridKeyDown}>
            {days.map((day, index) => (
              <div key={index}>
                {day ? (
                  <button
                    type="button"
                    className={`${styles.dayButton} ${
                      isSelected(day) ? styles.dayButtonSelected : ''
                    } ${isToday(day) ? styles.dayButtonToday : ''}`}
                    onClick={() => handleDateSelect(day)}
                    disabled={isOutOfRange(dayKey(day))}
                    data-date={dayKey(day)}
                    tabIndex={focusDate === null || focusDate === dayKey(day) ? 0 : -1}
                    aria-pressed={isSelected(day)}
                    aria-label={fromKey(dayKey(day)).toLocaleDateString('de-AT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                  >
                    {day}
                  </button>
                ) : (
                  <div className={styles.emptyDay} />
                )}
              </div>
            ))}
          </div>
        </div>,
        document.body
      )}
    </>
  );
};


