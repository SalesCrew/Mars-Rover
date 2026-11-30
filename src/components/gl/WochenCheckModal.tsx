import { carTravelStart } from '../../utils/dayVehicleDisplay';
import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  Clock,
  Car,
  Storefront,
  FirstAidKit,
  House,
  GraduationCap,
  Warehouse,
  Path,
  Bed,
  PencilSimple,
  Check,
  MapPin,
  Package,
  ShoppingCart,
  ArrowsLeftRight,
  Pause,
  CircleNotch,
  Star,
  Trash,
  WarningCircle,
  ShieldCheck,
  CaretDown,
  X,
  Airplane,
} from '@phosphor-icons/react';
import { useAuth } from '../../contexts/AuthContext';
import fragebogenService from '../../services/fragebogenService';
import { DayRepairModal } from './DayRepairModal';
import { dayTrackingService } from '../../services/dayTrackingService';
import { wochenCheckService } from '../../services/wochenCheckService';
import styles from './WochenCheckModal.module.css';

// Time Picker Component
interface TimePickerProps {
  value: string;
  onChange: (time: string) => void;
  onClose: () => void;
}

const TimePicker: React.FC<TimePickerProps> = ({ value, onChange, onClose }) => {
  const [hours, setHours] = useState(() => {
    if (value && value.includes(':')) {
      const parsed = parseInt(value.split(':')[0]) || 7;
      return Math.min(21, Math.max(7, parsed));
    }
    return Math.min(21, Math.max(7, new Date().getHours()));
  });
  const [minutes, setMinutes] = useState(() => {
    if (value && value.includes(':')) {
      return parseInt(value.split(':')[1]) || 0;
    }
    return new Date().getMinutes();
  });
  const [activeSlider, setActiveSlider] = useState<'hours' | 'minutes'>('hours');
  const pickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [onClose]);

  const updateTime = (h: number, m: number) => {
    const formatted = `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
    onChange(formatted);
  };

  return (
    <div ref={pickerRef} className={styles.timePicker}>
      <div className={styles.timePickerDisplay}>
        <span
          className={`${styles.timePickerDigit} ${activeSlider === 'hours' ? styles.timePickerDigitActive : ''}`}
          onClick={() => setActiveSlider('hours')}
        >
          {hours.toString().padStart(2, '0')}
        </span>
        <span className={styles.timePickerColon}>:</span>
        <span
          className={`${styles.timePickerDigit} ${activeSlider === 'minutes' ? styles.timePickerDigitActive : ''}`}
          onClick={() => setActiveSlider('minutes')}
        >
          {minutes.toString().padStart(2, '0')}
        </span>
      </div>
      <div className={styles.timePickerSlider}>
        <span className={styles.timePickerSliderLabel}>
          {activeSlider === 'hours' ? 'Stunden' : 'Minuten'}
        </span>
        <input
          type="range"
          className={styles.timePickerRange}
          min={activeSlider === 'hours' ? 5 : 0}
          max={activeSlider === 'hours' ? 23 : 59}
          value={activeSlider === 'hours' ? hours : minutes}
          onChange={(e) => {
            const val = parseInt(e.target.value);
            if (activeSlider === 'hours') {
              setHours(val);
              updateTime(val, minutes);
            } else {
              setMinutes(val);
              updateTime(hours, val);
            }
          }}
        />
        <div className={styles.timePickerRangeLabels}>
          <span>{activeSlider === 'hours' ? '05' : '00'}</span>
          <span>{activeSlider === 'hours' ? '23' : '59'}</span>
        </div>
      </div>
      <div className={styles.timePickerActions}>
        <button
          className={styles.timePickerNow}
          onClick={() => {
            const now = new Date();
            const h = now.getHours();
            const m = now.getMinutes();
            setHours(h);
            setMinutes(m);
            updateTime(h, m);
          }}
        >
          Jetzt
        </button>
        <button className={styles.timePickerConfirm} onClick={onClose}>
          <Check size={12} weight="bold" />
          OK
        </button>
      </div>
    </div>
  );
};

// Format time input: auto-insert colon, only allow numbers
const formatTimeInput = (value: string): string => {
  const digits = value.replace(/\D/g, '');
  const limited = digits.slice(0, 4);
  if (limited.length <= 2) {
    return limited;
  }
  return `${limited.slice(0, 2)}:${limited.slice(2)}`;
};

const calculateDuration = (von: string, bis: string): string => {
  if (!von || !bis || !von.includes(':') || !bis.includes(':')) return '0:00';
  const [vonH, vonM] = von.split(':').map(Number);
  const [bisH, bisM] = bis.split(':').map(Number);
  if (isNaN(vonH) || isNaN(vonM) || isNaN(bisH) || isNaN(bisM)) return '0:00';
  let totalMinutes = (bisH * 60 + bisM) - (vonH * 60 + vonM);
  if (totalMinutes < 0) totalMinutes += 24 * 60;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}:${minutes.toString().padStart(2, '0')}`;
};

// Types
interface MarketVisitEntry {
  type: 'market';
  id: string;
  date: string;
  market: {
    id: string;
    name: string;
    chain: string;
    address: string;
    postalCode: string;
    city: string;
  };
  fahrzeit: { von: string; bis: string; duration: string };
  besuchszeit: { von: string; bis: string; duration: string };
  distanzKm: number;
  foodProzent: number;
  submissions: { vorbesteller: number; vorverkauf: number; produkttausch: number };
  kommentar?: string;
}

interface ZusatzEntry {
  type: 'zusatz';
  id: string;
  date: string;
  reason: string;
  reasonLabel: string;
  von: string;
  bis: string;
  duration: string;
  kommentar?: string;
  isWorkTimeDeduction?: boolean;
  marketName?: string;
  marketChain?: string;
  schulungOrt?: string | null;
}

type TimeEntry = MarketVisitEntry | ZusatzEntry;

interface DayTracking {
  vehicle_usage?: string;
  vehicle_start_time?: string | null;
  day_start_time: string | null;
  day_end_time: string | null;
  skipped_first_fahrzeit: boolean;
  km_stand_start?: number | null;
  km_stand_end?: number | null;
}

interface DayGroup {
  date: string;
  dateLabel: string;
  entries: TimeEntry[];
  dayTracking?: DayTracking;
  arbeitstag?: string;
  reineArbeitszeit?: string;
}

type DayTimeField = 'start' | 'end';
type DayKmField = DayTimeField;

interface WeekValidationIssue {
  id: string;
  date: string;
  dateLabel: string;
  field: DayTimeField | null;
  title: string;
  details: string[];
  fixLabel?: string;
  timeValue: string;
  kmValue: string;
}

interface WochenCheckModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const reasonIcons: Record<string, React.ElementType> = {
  marktbesuch: Storefront,
  arztbesuch: FirstAidKit,
  werkstatt: Car,
  homeoffice: House,
  schulung: GraduationCap,
  lager: Warehouse,
  heimfahrt: Path,
  hotel: Bed,
  unterbrechung: Pause,
  sonderaufgabe: Star,
  dienstreise: Airplane,
};

const chainColors: Record<string, { bg: string; border: string; text: string }> = {
  'BILLA+': { bg: 'rgba(239, 68, 68, 0.08)', border: 'rgba(239, 68, 68, 0.3)', text: '#DC2626' },
  'BILLA': { bg: 'rgba(239, 68, 68, 0.08)', border: 'rgba(239, 68, 68, 0.3)', text: '#DC2626' },
  'SPAR': { bg: 'rgba(34, 197, 94, 0.08)', border: 'rgba(34, 197, 94, 0.3)', text: '#16A34A' },
  'EUROSPAR': { bg: 'rgba(34, 197, 94, 0.08)', border: 'rgba(34, 197, 94, 0.3)', text: '#16A34A' },
  'INTERSPAR': { bg: 'rgba(34, 197, 94, 0.08)', border: 'rgba(34, 197, 94, 0.3)', text: '#16A34A' },
  'PENNY': { bg: 'rgba(249, 115, 22, 0.08)', border: 'rgba(249, 115, 22, 0.3)', text: '#EA580C' },
  'HOFER': { bg: 'rgba(59, 130, 246, 0.08)', border: 'rgba(59, 130, 246, 0.3)', text: '#2563EB' },
  'LIDL': { bg: 'rgba(234, 179, 8, 0.08)', border: 'rgba(234, 179, 8, 0.3)', text: '#CA8A04' },
  'LEZANIMO': { bg: 'rgba(139, 92, 246, 0.08)', border: 'rgba(139, 92, 246, 0.3)', text: '#7C3AED' },
  'WAU,MIAU': { bg: 'rgba(20, 184, 166, 0.08)', border: 'rgba(20, 184, 166, 0.3)', text: '#0F766E' },
  'default': { bg: 'rgba(100, 116, 139, 0.08)', border: 'rgba(100, 116, 139, 0.3)', text: '#475569' },
};

const formatDate = (dateStr: string): string => {
  const date = new Date(dateStr + 'T00:00:00');
  const days = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  const months = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  return `${days[date.getDay()]}, ${date.getDate()}. ${months[date.getMonth()]}`;
};

const parseDuration = (duration: string): number => {
  if (!duration || duration === '--:--') return 0;
  const parts = duration.split(':');
  return parseInt(parts[0]) * 60 + parseInt(parts[1]);
};

const formatMinutes = (minutes: number): string => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}:${m.toString().padStart(2, '0')}`;
};

const parseIntervalToMinutes = (interval: string | null | undefined): number => {
  if (!interval) return 0;
  const match = interval.match(/(\d+):(\d+)/);
  if (match) return parseInt(match[1]) * 60 + parseInt(match[2]);
  return 0;
};

const parseTimeToMinutes = (t: string | null | undefined): number => {
  if (!t || t === '--:--') return 0;
  const parts = t.split(':');
  return parseInt(parts[0]) * 60 + parseInt(parts[1]);
};

const formatTimeShort = (t: string | null | undefined): string => {
  if (!t) return '--:--';
  const parts = t.split(':');
  return `${parts[0]}:${parts[1]}`;
};

const getToday = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, '0')}-${d.getDate().toString().padStart(2, '0')}`;
};

const UNREALISTIC_THRESHOLD_MINUTES = 180;

const isEntryUnrealistic = (entry: TimeEntry): boolean => {
  const dur = entry.type === 'market'
    ? parseDuration(entry.besuchszeit.duration)
    : parseDuration(entry.duration);
  return dur > UNREALISTIC_THRESHOLD_MINUTES;
};

function getLastWeekRange(): { start: Date; end: Date; kwNumber: number; label: string } {
  const now = new Date();
  const day = now.getDay();
  const mondayOffset = day === 0 ? -6 : 1 - day;
  const thisMonday = new Date(now);
  thisMonday.setDate(now.getDate() + mondayOffset);
  thisMonday.setHours(0, 0, 0, 0);

  const lastMonday = new Date(thisMonday);
  lastMonday.setDate(thisMonday.getDate() - 7);
  const lastSunday = new Date(lastMonday);
  lastSunday.setDate(lastMonday.getDate() + 6);
  lastSunday.setHours(23, 59, 59, 999);

  const tmp = new Date(Date.UTC(lastMonday.getFullYear(), lastMonday.getMonth(), lastMonday.getDate()));
  tmp.setUTCDate(tmp.getUTCDate() + 4 - (tmp.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const kwNumber = Math.ceil((((tmp.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);

  const fmt = (d: Date) => `${d.getDate().toString().padStart(2, '0')}.${(d.getMonth() + 1).toString().padStart(2, '0')}.`;
  const label = `KW ${kwNumber} \u2014 ${fmt(lastMonday)} - ${fmt(lastSunday)}${lastSunday.getFullYear()}`;

  return { start: lastMonday, end: lastSunday, kwNumber, label };
}

function dateToISO(d: Date): string {
  return `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, '0')}-${d.getDate().toString().padStart(2, '0')}`;
}

const parseKmInput = (value: string): number | null => {
  const raw = value.trim().replace(/\s/g, '');
  if (!raw) return null;

  let normalized = raw;
  if (normalized.includes(',') && normalized.includes('.')) {
    normalized = normalized.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(normalized)) {
    normalized = normalized.replace(/\./g, '');
  } else {
    normalized = normalized.replace(',', '.');
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
};

export const WochenCheckModal: React.FC<WochenCheckModalProps> = ({ isOpen, onClose }) => {
  const { user } = useAuth();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editData, setEditData] = useState<Record<string, string>>({});
  const [activeTimePicker, setActiveTimePicker] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [repairDate, setRepairDate] = useState<string | null>(null);
  const [reloadDays, setReloadDays] = useState(0);
  const [dayTrackingMap, setDayTrackingMap] = useState<Record<string, DayTracking>>({});
  const [kmRequiredByDate, setKmRequiredByDate] = useState<Record<string, boolean>>({});

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [editingDayTime, setEditingDayTime] = useState<{ date: string; field: 'start' | 'end' } | null>(null);
  const [editDayTimeValue, setEditDayTimeValue] = useState('');
  const [editDayTimePicker, setEditDayTimePicker] = useState(false);
  const [savingDayTime, setSavingDayTime] = useState(false);
  const [editKmValue, setEditKmValue] = useState('');
  const [editingDayKm, setEditingDayKm] = useState<{ date: string; field: DayKmField } | null>(null);
  const [editDayKmValue, setEditDayKmValue] = useState('');
  const [savingDayKm, setSavingDayKm] = useState(false);

  const [hasScrolledToBottom, setHasScrolledToBottom] = useState(false);
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  const weekRange = useMemo(() => getLastWeekRange(), []);

  const handleScroll = useCallback(() => {
    const el = contentRef.current;
    if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 30) {
      setHasScrolledToBottom(true);
    }
  }, []);

  useEffect(() => {
    if (!isOpen || !user?.id) return;
    setHasScrolledToBottom(false);

    const fetchData = async () => {
      setLoading(true);
      try {
        const [zeitData, zusatzData] = await Promise.all([
          fragebogenService.zeiterfassung.getByGL(user.id),
          fetch(`${fragebogenService.API_URL}/zusatz-zeiterfassung/${user.id}`).then(r => r.ok ? r.json() : [])
        ]);

        const startISO = dateToISO(weekRange.start);
        const endISO = dateToISO(weekRange.end);

        const marketEntries: TimeEntry[] = (zeitData || [])
          .map((entry: any) => ({
            type: 'market' as const,
            id: entry.id,
            date: entry.created_at?.split('T')[0] || getToday(),
            market: {
              id: entry.market_id || entry.market?.id || '',
              name: entry.market?.name || 'Unbekannter Markt',
              chain: entry.market?.chain || '',
              address: entry.market?.address || '',
              postalCode: entry.market?.postal_code || '',
              city: entry.market?.city || '',
            },
            fahrzeit: {
              von: entry.fahrzeit_von || '--:--',
              bis: entry.fahrzeit_bis || '--:--',
              duration: entry.fahrzeit_diff ? formatMinutes(parseIntervalToMinutes(entry.fahrzeit_diff)) : '0:00',
            },
            besuchszeit: {
              von: entry.besuchszeit_von || '--:--',
              bis: entry.besuchszeit_bis || '--:--',
              duration: entry.besuchszeit_diff ? formatMinutes(parseIntervalToMinutes(entry.besuchszeit_diff)) : '0:00',
            },
            distanzKm: entry.distanz_km || 0,
            foodProzent: entry.food_prozent || 0,
            submissions: {
              vorbesteller: entry.submissions?.vorbesteller?.count || 0,
              vorverkauf: entry.submissions?.vorverkauf?.count || 0,
              produkttausch: entry.submissions?.produkttausch?.count || 0,
            },
            kommentar: entry.kommentar,
          }))
          .filter((e: TimeEntry) => e.date >= startISO && e.date <= endISO);

        const zusatzEntries: TimeEntry[] = (zusatzData || [])
          .map((entry: any) => ({
            type: 'zusatz' as const,
            id: entry.id,
            date: entry.entry_date,
            reason: entry.reason || 'sonstiges',
            reasonLabel: entry.reason_label || 'Sonstiges',
            von: entry.zeit_von || '--:--',
            bis: entry.zeit_bis || '--:--',
            duration: entry.zeit_diff ? formatMinutes(parseIntervalToMinutes(entry.zeit_diff)) : '0:00',
            kommentar: entry.kommentar,
            marketName: entry.market?.name,
            marketChain: entry.market?.chain,
            isWorkTimeDeduction: entry.is_work_time_deduction,
            schulungOrt: entry.schulung_ort || null,
          }))
          .filter((e: TimeEntry) => e.date >= startISO && e.date <= endISO);

        const allEntries = [...marketEntries, ...zusatzEntries];
        setEntries(allEntries);

        const uniqueDates = [...new Set(allEntries.map(e => e.date))];
        const trackingPromises = uniqueDates.map(async (date) => {
          try {
            const response = await fetch(`${fragebogenService.API_URL}/day-tracking/${user.id}/${date}/summary`);
            if (response.ok) {
              const data = await response.json();
              return {
                date,
                kmRequired: data.kmRequired !== false,
                tracking: data?.dayTracking ? {
                  day_start_time: data.dayTracking.day_start_time,
                  day_end_time: data.dayTracking.day_end_time,
                  skipped_first_fahrzeit: data.dayTracking.skipped_first_fahrzeit,
                  vehicle_usage: data.dayTracking.vehicle_usage,
                  vehicle_start_time: data.dayTracking.vehicle_start_time,
                  km_stand_start: data.dayTracking.km_stand_start ?? null,
                  km_stand_end: data.dayTracking.km_stand_end ?? null,
                } : null,
              };
            }
            return null;
          } catch {
            return null;
          }
        });

        const trackingResults = await Promise.all(trackingPromises);
        const newTrackingMap: Record<string, DayTracking> = {};
        const newKmRequiredByDate: Record<string, boolean> = {};
        trackingResults.forEach(result => {
          if (result?.tracking) newTrackingMap[result.date] = result.tracking;
          if (result) newKmRequiredByDate[result.date] = result.kmRequired;
        });
        setDayTrackingMap(newTrackingMap);
        setKmRequiredByDate(newKmRequiredByDate);
      } catch (error) {
        console.error('Error fetching wochen-check data:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [isOpen, user?.id, weekRange, reloadDays]);

  // After loading, check if content is short enough that no scroll is needed
  useEffect(() => {
    if (!loading && isOpen) {
      setTimeout(() => {
        const el = contentRef.current;
        if (el && el.scrollHeight <= el.clientHeight + 30) {
          setHasScrolledToBottom(true);
        }
      }, 100);
    }
  }, [loading, isOpen]);

  const dayGroups = useMemo((): DayGroup[] => {
    const grouped: Record<string, TimeEntry[]> = {};
    entries.forEach(entry => {
      if (!grouped[entry.date]) grouped[entry.date] = [];
      grouped[entry.date].push(entry);
    });

    const sortedDates = Object.keys(grouped).sort((a, b) => a.localeCompare(b));

    return sortedDates.map(date => {
      const dayEntries = grouped[date].sort((a, b) => {
        const aTime = a.type === 'market' ? a.besuchszeit.von : a.von;
        const bTime = b.type === 'market' ? b.besuchszeit.von : b.von;
        return aTime.localeCompare(bTime);
      });

      const dayTracking = dayTrackingMap[date];
      let arbeitstag = '';
      let reineArbeitszeit = '';

      if (dayTracking?.day_start_time && dayTracking?.day_end_time) {
        const startMins = parseTimeToMinutes(dayTracking.day_start_time);
        const endMins = parseTimeToMinutes(dayTracking.day_end_time);
        const totalMins = endMins - startMins;
        const unterbrechungMins = dayEntries
          .filter((e): e is ZusatzEntry => e.type === 'zusatz' && e.isWorkTimeDeduction === true)
          .reduce((sum, e) => sum + parseDuration(e.duration), 0);
        const reineMins = Math.max(0, totalMins - unterbrechungMins);
        arbeitstag = `${formatTimeShort(dayTracking.day_start_time)} - ${formatTimeShort(dayTracking.day_end_time)}`;
        reineArbeitszeit = formatMinutes(reineMins);
      } else if (dayEntries.length > 0) {
        let earliest = dayEntries[0];
        let latest = dayEntries[0];
        dayEntries.forEach(e => {
          const eStart = e.type === 'market' ? e.besuchszeit.von : e.von;
          const eEnd = e.type === 'market' ? e.besuchszeit.bis : e.bis;
          const earliestStart = earliest.type === 'market' ? earliest.besuchszeit.von : earliest.von;
          const latestEnd = latest.type === 'market' ? latest.besuchszeit.bis : latest.bis;
          if (eStart < earliestStart) earliest = e;
          if (eEnd > latestEnd) latest = e;
        });
        const startTime = earliest.type === 'market' ? earliest.besuchszeit.von : earliest.von;
        const endTime = latest.type === 'market' ? latest.besuchszeit.bis : latest.bis;
        const startMins = parseTimeToMinutes(startTime);
        const endMins = parseTimeToMinutes(endTime);
        const totalMins = endMins - startMins;
        const unterbrechungMins = dayEntries
          .filter((e): e is ZusatzEntry => e.type === 'zusatz' && e.isWorkTimeDeduction === true)
          .reduce((sum, e) => sum + parseDuration(e.duration), 0);
        const reineMins = Math.max(0, totalMins - unterbrechungMins);
        arbeitstag = `${formatTimeShort(startTime)} - ${formatTimeShort(endTime)}`;
        reineArbeitszeit = formatMinutes(reineMins);
      }

      return { date, dateLabel: formatDate(date), entries: dayEntries, dayTracking, arbeitstag, reineArbeitszeit };
    });
  }, [entries, dayTrackingMap]);

  const unrealisticCount = useMemo(() => {
    return entries.filter(isEntryUnrealistic).length;
  }, [entries]);

  const weekValidationIssues = useMemo((): WeekValidationIssue[] => {
    const issues: WeekValidationIssue[] = [];

    dayGroups.forEach(group => {
      if (group.entries.length === 0) return;

      const tracking = group.dayTracking;
      const kmRequired = kmRequiredByDate[group.date] !== false;
      if (!tracking) {
        // Legacy Homeoffice entries can predate a separate day-tracking record.
        // Only accept their existing time bounds after server verification.
        if (!kmRequired && group.entries.every(e => e.type === 'zusatz'
          && /^\d{2}:\d{2}(:\d{2})?$/.test(e.von) && /^\d{2}:\d{2}(:\d{2})?$/.test(e.bis))) return;
        issues.push({
          id: `${group.date}-missing-tracking`,
          date: group.date,
          dateLabel: group.dateLabel,
          field: null,
          fixLabel: 'Tag ergänzen',
          title: 'Tagesdaten fehlen',
          details: ['Start, Ende und KM wurden fuer diesen Tag nicht gefunden. Bitte im Zeitverlauf pruefen oder Admin melden.'],
          timeValue: '',
          kmValue: '',
        });
        return;
      }

      const startDetails: string[] = [];
      if (!tracking.day_start_time) startDetails.push('Startzeit fehlt');
      if (kmRequired && tracking.km_stand_start == null) startDetails.push('Start-KM fehlt');
      if (startDetails.length > 0) {
        issues.push({
          id: `${group.date}-start`,
          date: group.date,
          dateLabel: group.dateLabel,
          field: 'start',
          title: 'Tagesstart unvollstaendig',
          details: startDetails,
          fixLabel: 'Start korrigieren',
          timeValue: tracking.day_start_time ? formatTimeShort(tracking.day_start_time) : '',
          kmValue: tracking.km_stand_start != null ? String(Math.round(tracking.km_stand_start)) : '',
        });
      }

      const endDetails: string[] = [];
      if (!tracking.day_end_time) endDetails.push('Endzeit fehlt');
      if (kmRequired && tracking.km_stand_end == null) endDetails.push('End-KM fehlt');
      if (endDetails.length > 0) {
        issues.push({
          id: `${group.date}-end`,
          date: group.date,
          dateLabel: group.dateLabel,
          field: 'end',
          title: 'Tagesende unvollstaendig',
          details: endDetails,
          fixLabel: 'Ende korrigieren',
          timeValue: tracking.day_end_time ? formatTimeShort(tracking.day_end_time) : '',
          kmValue: tracking.km_stand_end != null ? String(Math.round(tracking.km_stand_end)) : '',
        });
      }
    });

    return issues;
  }, [dayGroups, kmRequiredByDate]);

  const issuesByDate = useMemo(() => {
    return weekValidationIssues.reduce<Record<string, WeekValidationIssue[]>>((acc, issue) => {
      if (!acc[issue.date]) acc[issue.date] = [];
      acc[issue.date].push(issue);
      return acc;
    }, {});
  }, [weekValidationIssues]);

  const handleFixValidationIssue = (issue: WeekValidationIssue) => {
    if (!issue.field) { setRepairDate(issue.date); return; }
    setEditingId(null);
    setConfirmDeleteId(null);
    setEditingDayKm(null);
    setEditDayKmValue('');
    setEditingDayTime({ date: issue.date, field: issue.field });
    setEditDayTimeValue(issue.timeValue);
    setEditKmValue(issue.kmValue);
    setEditDayTimePicker(false);

    window.setTimeout(() => {
      const dayElement = contentRef.current?.querySelector(`[data-day="${issue.date}"]`);
      dayElement?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 0);
  };

  // Edit handlers
  const handleEditClick = (id: string, entry: TimeEntry) => {
    setEditingId(id);
    setEditingDayTime(null);
    setEditDayTimePicker(false);
    setEditingDayKm(null);
    setEditDayKmValue('');
    if (entry.type === 'market') {
      setEditData({
        besuchszeitVon: entry.besuchszeit.von,
        besuchszeitBis: entry.besuchszeit.bis,
      });
    } else {
      setEditData({
        von: entry.von,
        bis: entry.bis,
        kommentar: entry.kommentar || '',
        schulungOrt: entry.schulungOrt || '',
      });
    }
  };

  const handleSaveEdit = async () => {
    if (!editingId) return;

    try {
      const entry = entries.find(e => e.id === editingId);
      if (entry?.type === 'market') {
        await fragebogenService.zeiterfassung.update(editingId, {
          besuchszeit_von: editData.besuchszeitVon,
          besuchszeit_bis: editData.besuchszeitBis,
        });
      } else if (entry?.type === 'zusatz') {
        await fragebogenService.zeiterfassung.updateZusatz(editingId, {
          zeit_von: editData.von,
          zeit_bis: editData.bis,
          kommentar: editData.kommentar,
          schulung_ort: entry.reason === 'schulung' ? (editData.schulungOrt || null) : undefined,
        });
      }
    } catch (error) {
      console.error('Error saving time edit:', error);
      alert('Fehler beim Speichern');
      return;
    }

    setEntries(prevEntries => prevEntries.map(entry => {
      if (editingId === entry.id && entry.type === 'market') {
        return {
          ...entry,
          besuchszeit: {
            von: editData.besuchszeitVon || entry.besuchszeit.von,
            bis: editData.besuchszeitBis || entry.besuchszeit.bis,
            duration: calculateDuration(editData.besuchszeitVon || entry.besuchszeit.von, editData.besuchszeitBis || entry.besuchszeit.bis),
          },
        };
      }
      if (editingId === entry.id && entry.type === 'zusatz') {
        const newVon = editData.von || entry.von;
        const newBis = editData.bis || entry.bis;
        return {
          ...entry,
          von: newVon,
          bis: newBis,
          duration: calculateDuration(newVon, newBis),
          kommentar: editData.kommentar,
          schulungOrt: entry.reason === 'schulung' ? (editData.schulungOrt || null) : entry.schulungOrt,
        };
      }
      return entry;
    }));
    setEditingId(null);
    setEditData({});
    setActiveTimePicker(null);
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditData({});
    setActiveTimePicker(null);
    setConfirmDeleteId(null);
  };

  const handleDeleteEntry = async (entryId: string) => {
    setDeleting(true);
    try {
      const response = await fetch(`${fragebogenService.API_URL}/zeiterfassung/${entryId}`, { method: 'DELETE' });
      if (!response.ok) throw new Error('Failed to delete');
      setEntries(prev => prev.filter(e => e.id !== entryId));
      setConfirmDeleteId(null);
      setEditingId(null);
    } catch (error) {
      console.error('Error deleting entry:', error);
      alert('Fehler beim Löschen');
    } finally {
      setDeleting(false);
    }
  };

  const handleSaveDayTime = async () => {
    if (!editingDayTime || !user?.id || !editDayTimeValue) return;
    setSavingDayTime(true);
    try {
      const currentTracking = dayTrackingMap[editingDayTime.date];
      const kmNum = parseKmInput(editKmValue);
      const isKmMissing = editingDayTime.field === 'start'
        ? currentTracking?.km_stand_start == null
        : currentTracking?.km_stand_end == null;

      const kmRequired = kmRequiredByDate[editingDayTime.date] !== false;
      if (editingDayTime.field === 'end' && (!currentTracking?.day_start_time || (kmRequired && currentTracking?.km_stand_start == null))) {
        alert('Bitte zuerst Startzeit und Start-KM korrigieren');
        return;
      }

      if (kmRequired && isKmMissing && kmNum === null) {
        alert('Bitte KM-Stand eingeben');
        return;
      }

      if (editKmValue.trim() !== '' && kmNum === null) {
        alert('Bitte einen gueltigen KM-Stand eingeben');
        return;
      }

      const updatePayload = editingDayTime.field === 'start'
        ? {
            day_start_time: editDayTimeValue,
            ...(kmNum !== null ? { km_stand_start: kmNum } : {})
          }
        : {
            day_end_time: editDayTimeValue,
            ...(kmNum !== null ? { km_stand_end: kmNum } : {})
          };
      const updatedDay = await dayTrackingService.updateDayTimes(user.id, editingDayTime.date, updatePayload);

      setDayTrackingMap(prev => ({
        ...prev,
        [editingDayTime.date]: {
          ...prev[editingDayTime.date],
          ...updatedDay,
        }
      }));
      setEditingDayTime(null);
      setEditDayTimeValue('');
      setEditDayTimePicker(false);
      setEditKmValue('');
    } catch (error) {
      console.error('Error saving day time:', error);
      alert('Fehler beim Speichern');
    } finally {
      setSavingDayTime(false);
    }
  };

  const beginDayKmEdit = (date: string, field: DayKmField, currentValue: number | null | undefined) => {
    setEditingId(null);
    setConfirmDeleteId(null);
    setEditingDayTime(null);
    setEditDayTimeValue('');
    setEditDayTimePicker(false);
    setEditKmValue('');
    setEditingDayKm({ date, field });
    setEditDayKmValue(currentValue != null ? String(Math.round(currentValue)) : '');
  };

  const handleSaveDayKm = async () => {
    if (!editingDayKm || !user?.id) return;

    const kmNum = parseKmInput(editDayKmValue);
    if (kmNum === null) {
      alert('Bitte einen gueltigen KM-Stand eingeben');
      return;
    }

    const currentTracking = dayTrackingMap[editingDayKm.date];
    if (editingDayKm.field === 'end' && currentTracking?.km_stand_start == null) {
      alert('Bitte zuerst den Start-KM-Stand korrigieren');
      return;
    }

    setSavingDayKm(true);
    try {
      const updatedDay = await dayTrackingService.updateDayKm(
        user.id,
        editingDayKm.date,
        editingDayKm.field === 'start'
          ? { km_stand_start: kmNum }
          : { km_stand_end: kmNum }
      );

      setDayTrackingMap(prev => ({
        ...prev,
        [editingDayKm.date]: {
          ...prev[editingDayKm.date],
          ...updatedDay,
        }
      }));

      setEditingDayKm(null);
      setEditDayKmValue('');
    } catch (error) {
      console.error('Error saving day KM:', error);
      alert(error instanceof Error && error.message ? error.message : 'Fehler beim Speichern des KM-Stands');
    } finally {
      setSavingDayKm(false);
    }
  };

  const handleCancelDayKmEdit = () => {
    setEditingDayKm(null);
    setEditDayKmValue('');
  };

  const handleCancelDayTimeEdit = () => {
    setEditingDayTime(null);
    setEditDayTimeValue('');
    setEditDayTimePicker(false);
    setEditKmValue('');
  };

  const getChainColor = (chain: string) => chainColors[chain.toLocaleUpperCase('de-DE')] || chainColors['default'];

  if (!isOpen) return null;

  return (
    <div className={styles.overlay}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className={styles.header}>
          <div className={styles.headerLeft}>
            <div className={styles.headerIcon}>
              <ShieldCheck size={24} weight="bold" />
            </div>
            <div className={styles.headerText}>
              <h2 className={styles.title}>Wochen-Check</h2>
              <p className={styles.subtitle}>{weekRange.label}</p>
            </div>
          </div>
          {unrealisticCount > 0 && (
            <div className={styles.highlightBadge}>
              <WarningCircle size={14} weight="fill" />
              {unrealisticCount} auffällig
            </div>
          )}
          <button className={styles.closeButton} onClick={onClose} aria-label="Schließen">
            <X size={22} weight="bold" />
          </button>
        </div>

        {/* Warning Banner */}
        <div style={{ padding: '0 24px', paddingTop: '16px', flexShrink: 0 }}>
          <div className={styles.warningBanner}>
            <WarningCircle size={18} weight="fill" className={styles.warningIcon} />
            <span className={styles.warningText}>
              Bitte nimm die Kontrolle deiner Zeiteinträge ernst. Überprüfe jeden Eintrag sorgfältig und korrigiere fehlerhafte Zeiten.
            </span>
          </div>
        </div>

        {/* Content */}
        <div className={styles.content} ref={contentRef} onScroll={handleScroll}>
          {!loading && weekValidationIssues.length > 0 && (
            <div className={styles.validationBanner}>
              <div className={styles.validationHeader}>
                <WarningCircle size={20} weight="fill" className={styles.validationIcon} />
                <div>
                  <div className={styles.validationTitle}>Fehlende Tagesdaten gefunden</div>
                  <div className={styles.validationText}>
                    Bitte korrigiere diese Angaben, bevor du die Woche bestaetigst.
                  </div>
                </div>
              </div>
              <div className={styles.validationList}>
                {weekValidationIssues.map(issue => (
                  <div key={issue.id} className={styles.validationIssueRow}>
                    <div className={styles.validationIssueInfo}>
                      <span className={styles.validationIssueDate}>{issue.dateLabel}</span>
                      <span className={styles.validationIssueText}>
                        {issue.title}: {issue.details.join(', ')}
                      </span>
                    </div>
                    {issue.fixLabel && (
                      <button
                        type="button"
                        className={styles.validationFixButton}
                        onClick={() => handleFixValidationIssue(issue)}
                      >
                        <PencilSimple size={14} weight="bold" />
                        {issue.fixLabel}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className={styles.entriesList}>
            {repairDate && user?.id && <DayRepairModal key={repairDate} glId={user.id} date={repairDate} onClose={() => setRepairDate(null)} onSaved={() => { setRepairDate(null); setReloadDays(n => n + 1); }}/>}
            {loading ? (
              <div className={styles.loadingContainer}>
                <CircleNotch size={32} weight="bold" className={styles.spinner} />
                <span>Lade Zeiteinträge...</span>
              </div>
            ) : dayGroups.length === 0 ? (
              <div className={styles.emptyState}>
                <Clock size={48} weight="regular" />
                <span>Keine Zeiteinträge für letzte Woche</span>
              </div>
            ) : dayGroups.map((group) => (
              <div key={group.date} className={styles.dayGroup} data-day={group.date}>
                <div className={styles.dayHeader}>
                  <span className={styles.dayLabel}>{group.dateLabel}</span>
                  <div className={styles.dayLine} />
                  {group.arbeitstag && (
                    <div className={styles.dayStats}>
                      <span className={styles.dayStatItem}>
                        <span className={styles.dayStatLabel}>Arbeitstag</span>
                        <span className={styles.dayStatValue}>{group.arbeitstag}</span>
                      </span>
                      <span className={styles.dayStatItem}>
                        <span className={styles.dayStatLabel}>Reine Arbeitszeit</span>
                        <span className={styles.dayStatValue}>{group.reineArbeitszeit}</span>
                      </span>
                    </div>
                  )}
                </div>

                <div className={styles.dayEntries}>
                  {(() => {
                    const dayTracking = group.dayTracking;
                    const kmRequired = kmRequiredByDate[group.date] !== false;

                    const calcGapMinutes = (endTime: string | null | undefined, startTime: string | null | undefined): number => {
                      if (!endTime || !startTime || endTime === '--:--' || startTime === '--:--') return 0;
                      const [endH, endM] = endTime.split(':').map(Number);
                      const [startH, startM] = startTime.split(':').map(Number);
                      if (isNaN(endH) || isNaN(endM) || isNaN(startH) || isNaN(startM)) return 0;
                      let endMins = endH * 60 + endM;
                      const carStart = dayTracking?.vehicle_start_time?.split(':').map(Number);
                      if (carStart) endMins = Math.max(endMins, carStart[0] * 60 + carStart[1]);
                      let startMins = startH * 60 + startM;
                      if (startMins < endMins && !dayTracking?.vehicle_start_time) startMins += 24 * 60;
                      return Math.max(0, startMins - endMins);
                    };

                    const formatGapTime = (mins: number): string => {
                      if (mins <= 0) return '0:00';
                      const h = Math.floor(mins / 60);
                      const m = mins % 60;
                      return `${h}:${m.toString().padStart(2, '0')}`;
                    };

                    type TimelineItem =
                      | { type: 'market'; entry: MarketVisitEntry; startTime: string; endTime: string }
                      | { type: 'zusatz'; entry: ZusatzEntry; startTime: string; endTime: string };

                    const timelineItems: TimelineItem[] = group.entries.map(entry => {
                      if (entry.type === 'market') {
                        return { type: 'market' as const, entry, startTime: entry.besuchszeit.von || '00:00', endTime: entry.besuchszeit.bis || '00:00' };
                      }
                      return { type: 'zusatz' as const, entry, startTime: entry.von || '00:00', endTime: entry.bis || '00:00' };
                    });

                    timelineItems.sort((a, b) => a.startTime.localeCompare(b.startTime));

                    const renderedItems: React.ReactNode[] = [];
                    const dayIssues = issuesByDate[group.date] || [];

                    dayIssues.forEach(issue => {
                      renderedItems.push(
                        <div key={`validation-${issue.id}`} className={styles.validationCard}>
                          <WarningCircle size={18} weight="fill" className={styles.validationIcon} />
                          <div className={styles.validationCardBody}>
                            <div className={styles.validationCardTitle}>{issue.title}</div>
                            <div className={styles.validationCardDetails}>{issue.details.join(', ')}</div>
                          </div>
                          {issue.fixLabel && (
                            <button
                              type="button"
                              className={styles.validationCardAction}
                              onClick={() => handleFixValidationIssue(issue)}
                            >
                              {issue.fixLabel}
                            </button>
                          )}
                        </div>
                      );
                    });

                    // Anfahrt
                    const isEditingAnfahrt = editingDayTime?.date === group.date && editingDayTime?.field === 'start';
                    const isEditingStartKm = editingDayKm?.date === group.date && editingDayKm?.field === 'start';
                    if (kmRequired && dayTracking && !dayTracking.skipped_first_fahrzeit && timelineItems.length > 0 && (dayTracking.day_start_time || isEditingAnfahrt || isEditingStartKm)) {
                      const firstItem = timelineItems[0];
                      const anfahrtMinutes = dayTracking.day_start_time ? calcGapMinutes((dayTracking.vehicle_start_time || dayTracking.day_start_time), firstItem.startTime) : 0;
                      if (anfahrtMinutes > 0 || isEditingAnfahrt || isEditingStartKm) {
                        renderedItems.push(
                          <div key="anfahrt" className={styles.fahrzeitCard}>
                            <div className={styles.fahrzeitIcon}><Car size={18} weight="regular" /></div>
                            <div className={styles.fahrzeitInfo}>
                              <span className={styles.fahrzeitLabel}>Anfahrt</span>
                              <span className={styles.fahrzeitTimes}>{formatTimeShort(dayTracking.vehicle_start_time || dayTracking.day_start_time)} - {formatTimeShort(firstItem.startTime)}</span>
                            </div>
                            <span className={styles.kmBadge}>
                              {dayTracking.km_stand_start != null
                                ? `KM: ${Math.round(dayTracking.km_stand_start).toLocaleString('de-AT')}`
                                : 'KM fehlt'}
                            </span>
                            <span className={styles.fahrzeitDuration}>({formatGapTime(anfahrtMinutes)})</span>
                            {!isEditingAnfahrt && !isEditingStartKm && (
                              <button
                                className={styles.editButton}
                                title="Start-KM korrigieren"
                                aria-label="Start-KM korrigieren"
                                onClick={() => beginDayKmEdit(group.date, 'start', dayTracking.km_stand_start)}
                              >
                                <Path size={16} weight="regular" />
                              </button>
                            )}
                            {!isEditingAnfahrt && !isEditingStartKm && (
                              <button className={styles.editButton} title="Startzeit korrigieren" aria-label="Startzeit korrigieren" onClick={() => { setEditingDayKm(null); setEditDayKmValue(''); setEditingDayTime({ date: group.date, field: 'start' }); setEditDayTimeValue(formatTimeShort(dayTracking.day_start_time)); setEditKmValue(dayTracking.km_stand_start != null ? String(Math.round(dayTracking.km_stand_start)) : ''); }}>
                                <PencilSimple size={16} weight="regular" />
                              </button>
                            )}
                          </div>
                        );
                        if (isEditingAnfahrt) {
                          renderedItems.push(
                            <div key="anfahrt-edit" className={styles.editForm}>
                              <div className={styles.editRow}>
                                <label>Startzeit:</label>
                                <div className={styles.timeInputWrapper}>
                                  <input type="text" className={styles.editTimeInput} value={editDayTimeValue} onChange={(e) => setEditDayTimeValue(formatTimeInput(e.target.value))} placeholder="00:00" maxLength={5} />
                                  <button className={styles.clockButton} onClick={() => setEditDayTimePicker(!editDayTimePicker)} type="button"><Clock size={14} weight="regular" /></button>
                                  {editDayTimePicker && <TimePicker value={editDayTimeValue} onChange={(time) => setEditDayTimeValue(time)} onClose={() => setEditDayTimePicker(false)} />}
                                </div>
                              </div>
                              <div className={styles.editRow}>
                                <label>KM Stand:</label>
                                <input type="text" inputMode="decimal" className={styles.editTimeInput} value={editKmValue} onChange={(e) => setEditKmValue(e.target.value.replace(/[^0-9,.]/g, ''))} placeholder="z.B. 12345" />
                              </div>
                              <div className={styles.editActions}>
                                <button className={styles.cancelBtn} onClick={handleCancelDayTimeEdit}>Abbrechen</button>
                                <button className={styles.saveBtn} onClick={handleSaveDayTime} disabled={savingDayTime}><Check size={14} weight="bold" /> Speichern</button>
                              </div>
                            </div>
                          );
                        }
                        if (isEditingStartKm) {
                          renderedItems.push(
                            <div key="anfahrt-km-edit" className={styles.editForm}>
                              <div className={styles.editRow}>
                                <label>Start-KM:</label>
                                <input type="text" inputMode="decimal" className={styles.editTimeInput} value={editDayKmValue} onChange={(e) => setEditDayKmValue(e.target.value.replace(/[^0-9,.]/g, ''))} placeholder="z.B. 12345" />
                              </div>
                              <div className={styles.editActions}>
                                <button className={styles.cancelBtn} onClick={handleCancelDayKmEdit}>Abbrechen</button>
                                <button className={styles.saveBtn} onClick={handleSaveDayKm} disabled={savingDayKm}><Check size={14} weight="bold" /> KM speichern</button>
                              </div>
                            </div>
                          );
                        }
                      }
                    }

                    // Timeline items
                    timelineItems.forEach((item, idx) => {
                      const prevItem = idx > 0 ? timelineItems[idx - 1] : null;
                      const gapMinutes = prevItem ? calcGapMinutes(prevItem.endTime, item.startTime) : 0;

                      if (kmRequired && gapMinutes > 0) {
                        renderedItems.push(
                          <div key={`fahrzeit-${item.type === 'market' ? item.entry.id : item.entry.id}`} className={styles.fahrzeitCard}>
                            <div className={styles.fahrzeitIcon}><Car size={18} weight="regular" /></div>
                            <div className={styles.fahrzeitInfo}>
                              <span className={styles.fahrzeitLabel}>Fahrzeit</span>
                              <span className={styles.fahrzeitTimes}>{formatTimeShort(carTravelStart(prevItem?.endTime, dayTracking?.vehicle_start_time))} - {formatTimeShort(item.startTime)}</span>
                            </div>
                            <span className={styles.fahrzeitDuration}>({formatGapTime(gapMinutes)})</span>
                          </div>
                        );
                      }

                      if (item.type === 'market') {
                        const entry = item.entry;
                        const colors = getChainColor(entry.market.chain);
                        const isEditing = editingId === entry.id;
                        const unrealistic = isEntryUnrealistic(entry);

                        renderedItems.push(
                          <div key={entry.id} className={styles.entryGroup}>
                            <div
                              className={`${styles.marketCard} ${unrealistic ? styles.highlighted : ''}`}
                              style={!unrealistic ? { borderLeftColor: colors.border } : undefined}
                            >
                              <div className={styles.marketHeader}>
                                <div className={styles.chainBadge} style={{ background: colors.bg, border: `1px solid ${colors.border}`, color: colors.text }}>
                                  {entry.market.chain}
                                </div>
                                <span className={styles.marketName}>{entry.market.name}</span>
                                {unrealistic && (
                                  <span className={styles.highlightBadge}>
                                    <WarningCircle size={12} weight="fill" />
                                    &gt;3h
                                  </span>
                                )}
                                {!isEditing && (
                                  <button className={styles.editButton} onClick={() => handleEditClick(entry.id, entry)}>
                                    <PencilSimple size={16} weight="regular" />
                                  </button>
                                )}
                              </div>

                              {isEditing ? (
                                <div className={styles.editForm}>
                                  <div className={styles.editRow}>
                                    <label>Besuchszeit:</label>
                                    <div className={styles.timeInputWrapper}>
                                      <input type="text" className={styles.editTimeInput} value={editData.besuchszeitVon || ''} onChange={(e) => setEditData({...editData, besuchszeitVon: formatTimeInput(e.target.value)})} placeholder="00:00" maxLength={5} />
                                      <button className={styles.clockButton} onClick={() => setActiveTimePicker(activeTimePicker === 'besuchszeitVon' ? null : 'besuchszeitVon')} type="button"><Clock size={14} weight="regular" /></button>
                                      {activeTimePicker === 'besuchszeitVon' && <TimePicker value={editData.besuchszeitVon || ''} onChange={(time) => setEditData({...editData, besuchszeitVon: time})} onClose={() => setActiveTimePicker(null)} />}
                                    </div>
                                    <span>-</span>
                                    <div className={styles.timeInputWrapper}>
                                      <input type="text" className={styles.editTimeInput} value={editData.besuchszeitBis || ''} onChange={(e) => setEditData({...editData, besuchszeitBis: formatTimeInput(e.target.value)})} placeholder="00:00" maxLength={5} />
                                      <button className={styles.clockButton} onClick={() => setActiveTimePicker(activeTimePicker === 'besuchszeitBis' ? null : 'besuchszeitBis')} type="button"><Clock size={14} weight="regular" /></button>
                                      {activeTimePicker === 'besuchszeitBis' && <TimePicker value={editData.besuchszeitBis || ''} onChange={(time) => setEditData({...editData, besuchszeitBis: time})} onClose={() => setActiveTimePicker(null)} />}
                                    </div>
                                  </div>
                                  <div className={styles.editActions}>
                                    <button className={styles.deleteEntryBtn} onClick={() => setConfirmDeleteId(entry.id)}><Trash size={14} weight="regular" /></button>
                                    <button className={styles.cancelBtn} onClick={handleCancelEdit}>Abbrechen</button>
                                    <button className={styles.saveBtn} onClick={handleSaveEdit}><Check size={14} weight="bold" /> Speichern</button>
                                  </div>
                                  {confirmDeleteId === entry.id && (
                                    <div className={styles.confirmDeleteRow}>
                                      <span className={styles.confirmDeleteText}>Eintrag löschen?</span>
                                      <button className={styles.confirmDeleteYes} onClick={() => handleDeleteEntry(entry.id)} disabled={deleting}>Ja</button>
                                      <button className={styles.confirmDeleteNo} onClick={() => setConfirmDeleteId(null)}>Nein</button>
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <>
                                  <div className={styles.marketTimes}>
                                    <span className={styles.visitLabel}>Besuch:</span>
                                    <span className={styles.visitTimes}>{entry.besuchszeit.von} - {entry.besuchszeit.bis}</span>
                                    <span className={styles.visitDuration}>({entry.besuchszeit.duration})</span>
                                  </div>
                                  <div className={styles.marketAddress}>
                                    <MapPin size={14} weight="regular" />
                                    <span>{entry.market.address}, {entry.market.postalCode} {entry.market.city}</span>
                                  </div>
                                  {(entry.submissions.vorbesteller > 0 || entry.submissions.vorverkauf > 0 || entry.submissions.produkttausch > 0) && (
                                    <div className={styles.submissionBadges}>
                                      {entry.submissions.vorbesteller > 0 && (
                                        <span className={styles.submissionBadge} data-type="vorbesteller"><Package size={14} /> {entry.submissions.vorbesteller} Vorbesteller</span>
                                      )}
                                      {entry.submissions.vorverkauf > 0 && (
                                        <span className={styles.submissionBadge} data-type="vorverkauf"><ShoppingCart size={14} /> {entry.submissions.vorverkauf} Vorverkauf</span>
                                      )}
                                      {entry.submissions.produkttausch > 0 && (
                                        <span className={styles.submissionBadge} data-type="produkttausch"><ArrowsLeftRight size={14} /> {entry.submissions.produkttausch} Produkttausch</span>
                                      )}
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        );
                      } else {
                        const entry = item.entry;
                        const IconComponent = reasonIcons[entry.reason] || Clock;
                        const isEditing = editingId === entry.id;
                        const unrealistic = isEntryUnrealistic(entry);

                        renderedItems.push(
                          <div key={entry.id} className={`${styles.zusatzCard} ${unrealistic ? styles.highlighted : ''}`}>
                            <div className={styles.zusatzIcon}>
                              <IconComponent size={20} weight="regular" />
                            </div>
                            <div className={styles.zusatzContent}>
                              <div className={styles.zusatzHeader}>
                                <span className={styles.zusatzLabel}>
                                  {entry.reasonLabel}
                                  {entry.marketName && <span className={styles.zusatzMarket}> - {entry.marketName}</span>}
                                </span>
                                {unrealistic && (
                                  <span className={styles.highlightBadge}>
                                    <WarningCircle size={12} weight="fill" />
                                    &gt;3h
                                  </span>
                                )}
                                {!isEditing && (
                                  <button className={styles.editButton} onClick={() => handleEditClick(entry.id, entry)}>
                                    <PencilSimple size={16} weight="regular" />
                                  </button>
                                )}
                              </div>

                              {isEditing ? (
                                <div className={styles.editForm}>
                                  <div className={styles.editRow}>
                                    <label>Zeit:</label>
                                    <div className={styles.timeInputWrapper}>
                                      <input type="text" className={styles.editTimeInput} value={editData.von || ''} onChange={(e) => setEditData({...editData, von: formatTimeInput(e.target.value)})} placeholder="00:00" maxLength={5} />
                                      <button className={styles.clockButton} onClick={() => setActiveTimePicker(activeTimePicker === 'zusatzVon' ? null : 'zusatzVon')} type="button"><Clock size={14} weight="regular" /></button>
                                      {activeTimePicker === 'zusatzVon' && <TimePicker value={editData.von || ''} onChange={(time) => setEditData({...editData, von: time})} onClose={() => setActiveTimePicker(null)} />}
                                    </div>
                                    <span>-</span>
                                    <div className={styles.timeInputWrapper}>
                                      <input type="text" className={styles.editTimeInput} value={editData.bis || ''} onChange={(e) => setEditData({...editData, bis: formatTimeInput(e.target.value)})} placeholder="00:00" maxLength={5} />
                                      <button className={styles.clockButton} onClick={() => setActiveTimePicker(activeTimePicker === 'zusatzBis' ? null : 'zusatzBis')} type="button"><Clock size={14} weight="regular" /></button>
                                      {activeTimePicker === 'zusatzBis' && <TimePicker value={editData.bis || ''} onChange={(time) => setEditData({...editData, bis: time})} onClose={() => setActiveTimePicker(null)} />}
                                    </div>
                                  </div>
                                  <div className={styles.editRow}>
                                    <label>Kommentar:</label>
                                    <input type="text" value={editData.kommentar || ''} onChange={(e) => setEditData({...editData, kommentar: e.target.value})} placeholder="Optional" className={styles.editFullWidth} />
                                  </div>
                                  {entry.reason === 'schulung' && (
                                    <div className={styles.editRow}>
                                      <label>Ort:</label>
                                      <div className={styles.ortPills}>
                                        {[{ id: 'auto', label: 'Auto' }, { id: 'buero', label: 'Büro' }, { id: 'homeoffice', label: 'Homeoffice' }].map(opt => (
                                          <button
                                            key={opt.id}
                                            type="button"
                                            className={`${styles.ortPill} ${editData.schulungOrt === opt.id ? styles.ortPillSelected : ''}`}
                                            onClick={() => setEditData({ ...editData, schulungOrt: opt.id })}
                                          >
                                            {opt.label}
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                  <div className={styles.editActions}>
                                    <button className={styles.cancelBtn} onClick={handleCancelEdit}>Abbrechen</button>
                                    <button className={styles.saveBtn} onClick={handleSaveEdit}><Check size={14} weight="bold" /> Speichern</button>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  <div className={styles.zusatzTimes}>
                                    {entry.von} - {entry.bis}
                                    <span className={styles.zusatzDuration}>({entry.duration})</span>
                                    {entry.reason === 'schulung' && entry.schulungOrt && (
                                      <span className={styles.ortBadge}>
                                        {entry.schulungOrt === 'auto' ? 'Auto' : entry.schulungOrt === 'buero' ? 'Büro' : 'Homeoffice'}
                                      </span>
                                    )}
                                  </div>
                                  {entry.kommentar && <div className={styles.zusatzComment}>{entry.kommentar}</div>}
                                </>
                              )}
                            </div>
                          </div>
                        );
                      }
                    });

                    // Heimfahrt
                    const isEditingHeimfahrt = editingDayTime?.date === group.date && editingDayTime?.field === 'end';
                    const isEditingEndKm = editingDayKm?.date === group.date && editingDayKm?.field === 'end';
                    if (kmRequired && dayTracking && timelineItems.length > 0 && (dayTracking.day_end_time || isEditingHeimfahrt || isEditingEndKm)) {
                      const lastItem = timelineItems[timelineItems.length - 1];
                      const heimfahrtMinutes = dayTracking.day_end_time ? calcGapMinutes(lastItem.endTime, dayTracking.day_end_time) : 0;
                      if (heimfahrtMinutes > 0 || isEditingHeimfahrt || isEditingEndKm) {
                        renderedItems.push(
                          <div key="heimfahrt" className={styles.fahrzeitCard}>
                            <div className={styles.fahrzeitIcon}><Car size={18} weight="regular" /></div>
                            <div className={styles.fahrzeitInfo}>
                              <span className={styles.fahrzeitLabel}>Heimfahrt</span>
                              <span className={styles.fahrzeitTimes}>{formatTimeShort(carTravelStart(lastItem.endTime, dayTracking?.vehicle_start_time))} - {formatTimeShort(dayTracking.day_end_time)}</span>
                            </div>
                            <span className={styles.kmBadge}>
                              {dayTracking.km_stand_end != null
                                ? `KM: ${Math.round(dayTracking.km_stand_end).toLocaleString('de-AT')}`
                                : 'KM fehlt'}
                            </span>
                            <span className={styles.fahrzeitDuration}>({formatGapTime(heimfahrtMinutes)})</span>
                            {!isEditingHeimfahrt && !isEditingEndKm && (
                              <button
                                className={styles.editButton}
                                title="End-KM korrigieren"
                                aria-label="End-KM korrigieren"
                                onClick={() => beginDayKmEdit(group.date, 'end', dayTracking.km_stand_end)}
                              >
                                <Path size={16} weight="regular" />
                              </button>
                            )}
                            {!isEditingHeimfahrt && !isEditingEndKm && (
                              <button className={styles.editButton} title="Endzeit korrigieren" aria-label="Endzeit korrigieren" onClick={() => { setEditingDayKm(null); setEditDayKmValue(''); setEditingDayTime({ date: group.date, field: 'end' }); setEditDayTimeValue(formatTimeShort(dayTracking.day_end_time)); setEditKmValue(dayTracking.km_stand_end != null ? String(Math.round(dayTracking.km_stand_end)) : ''); }}>
                                <PencilSimple size={16} weight="regular" />
                              </button>
                            )}
                          </div>
                        );
                        if (isEditingHeimfahrt) {
                          renderedItems.push(
                            <div key="heimfahrt-edit" className={styles.editForm}>
                              <div className={styles.editRow}>
                                <label>Endzeit:</label>
                                <div className={styles.timeInputWrapper}>
                                  <input type="text" className={styles.editTimeInput} value={editDayTimeValue} onChange={(e) => setEditDayTimeValue(formatTimeInput(e.target.value))} placeholder="00:00" maxLength={5} />
                                  <button className={styles.clockButton} onClick={() => setEditDayTimePicker(!editDayTimePicker)} type="button"><Clock size={14} weight="regular" /></button>
                                  {editDayTimePicker && <TimePicker value={editDayTimeValue} onChange={(time) => setEditDayTimeValue(time)} onClose={() => setEditDayTimePicker(false)} />}
                                </div>
                              </div>
                              <div className={styles.editRow}>
                                <label>KM Stand:</label>
                                <input type="text" inputMode="decimal" className={styles.editTimeInput} value={editKmValue} onChange={(e) => setEditKmValue(e.target.value.replace(/[^0-9,.]/g, ''))} placeholder="z.B. 12400" />
                              </div>
                              <div className={styles.editActions}>
                                <button className={styles.cancelBtn} onClick={handleCancelDayTimeEdit}>Abbrechen</button>
                                <button className={styles.saveBtn} onClick={handleSaveDayTime} disabled={savingDayTime}><Check size={14} weight="bold" /> Speichern</button>
                              </div>
                            </div>
                          );
                        }
                        if (isEditingEndKm) {
                          renderedItems.push(
                            <div key="heimfahrt-km-edit" className={styles.editForm}>
                              <div className={styles.editRow}>
                                <label>End-KM:</label>
                                <input type="text" inputMode="decimal" className={styles.editTimeInput} value={editDayKmValue} onChange={(e) => setEditDayKmValue(e.target.value.replace(/[^0-9,.]/g, ''))} placeholder="z.B. 12400" />
                              </div>
                              <div className={styles.editActions}>
                                <button className={styles.cancelBtn} onClick={handleCancelDayKmEdit}>Abbrechen</button>
                                <button className={styles.saveBtn} onClick={handleSaveDayKm} disabled={savingDayKm}><Check size={14} weight="bold" /> KM speichern</button>
                              </div>
                            </div>
                          );
                        }
                      }
                    }

                    return renderedItems;
                  })()}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Confirm Bar */}
        <div className={styles.confirmBar}>
          <button
            className={styles.confirmButton}
            disabled={!hasScrolledToBottom || weekValidationIssues.length > 0}
            onClick={() => setShowConfirmDialog(true)}
          >
            {weekValidationIssues.length > 0 ? (
              <>
                <WarningCircle size={18} weight="bold" />
                Bitte fehlende Tagesdaten korrigieren
              </>
            ) : hasScrolledToBottom ? (
              <>
                <ShieldCheck size={18} weight="bold" />
                Zeiteinträge bestätigen
              </>
            ) : (
              <>
                <CaretDown size={18} weight="bold" />
                Bitte scrolle nach unten und überprüfe alle Einträge
              </>
            )}
          </button>
        </div>
      </div>

      {/* Confirmation Dialog */}
      {showConfirmDialog && (
        <div className={styles.confirmOverlay} onClick={() => setShowConfirmDialog(false)}>
          <div className={styles.confirmDialog} onClick={(e) => e.stopPropagation()}>
            <div className={styles.confirmDialogHeader}>
              <ShieldCheck size={32} weight="fill" className={styles.confirmDialogIcon} />
              <h2 className={styles.confirmDialogTitle}>Zeiteinträge bestätigen</h2>
            </div>
            <p className={styles.confirmDialogText}>
              Hast du alle Zeiteinträge der Woche sorgfältig überprüft und sind alle Angaben korrekt?
            </p>
            <div className={styles.confirmDialogInfo}>
              <Clock size={18} weight="fill" className={styles.confirmDialogInfoIcon} />
              <span>{weekRange.label}</span>
            </div>
            <div className={styles.confirmDialogActions}>
              <button className={styles.confirmDialogCancel} onClick={() => setShowConfirmDialog(false)}>
                <X size={18} weight="bold" />
                Zurück zur Überprüfung
              </button>
              <button className={styles.confirmDialogConfirm} onClick={async () => {
                if (user?.id) {
                  try {
                    await wochenCheckService.confirmWeek(user.id, dateToISO(weekRange.start));
                  } catch (e) { console.error('Failed to save wochen-check stamp:', e); }
                }
                setShowConfirmDialog(false);
                onClose();
              }}>
                <Check size={18} weight="bold" />
                Ja, bestätigen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default WochenCheckModal;
