import { showsWaveRevenue } from '../../utils/wavePresentation';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  CaretDown,
  CaretRight,
  Package,
  Check,
  X,
  Trash,
  Plus,
  Minus,
  CircleNotch,
  CalendarBlank,
  CheckCircle,
  Camera,
  ArrowsClockwise
} from '@phosphor-icons/react';
import Aurora from './Aurora';
import { useAuth } from '../../contexts/AuthContext';
import { API_BASE_URL } from '../../config/database';
import { wellenService, type Welle } from '../../services/wellenService';
import { produktersatzService, type ProduktErsatzEntry } from '../../services/produktersatzService';
import { VorbestellerModal } from './VorbestellerModal';
import FragebogenHistorySection from './FragebogenHistorySection';
import styles from './VorbestellerHistoryPage.module.css';
import { orderPieces, parseOrderVe, waveOrderVe } from '../../utils/orderUnits';

// ============================================================================
// TYPES
// ============================================================================

interface WaveInfo {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: string;
  goalType: 'percentage' | 'value';
  goalValue?: number;
  noLimitWelle?: boolean;
  currentValue?: number;
  displayCount: number;
  kartonwareCount: number;
  fotoOnly?: boolean;
  fotoEnabled?: boolean;
  photoCount?: number;
}

interface PhotoMarketEntry {
  marketId: string;
  marketName: string;
  marketChain: string;
  marketAddress: string;
  marketPostalCode: string;
  marketCity: string;
  photoCount: number;
  lastUploadedAt: string;
}

interface ProductDetail {
  id: string;
  name: string;
  quantity: number;
  valuePerUnit: number;
  value: number;
}

interface SubmissionEntry {
  id: string;
  marketName: string;
  marketChain: string;
  marketId?: string;
  marketAddress?: string;
  marketPostalCode?: string;
  marketCity?: string;
  itemType: 'display' | 'kartonware' | 'palette' | 'schuette' | 'einzelprodukt';
  itemName: string;
  artikelNr?: string | null;
  ve?: number | string | null;
  parentId?: string;
  quantity: number;
  valuePerUnit: number;
  value: number;
  timestamp: string;
  products?: ProductDetail[];
}

interface DayGroup {
  date: string;
  dateLabel: string;
  entries: SubmissionEntry[];
  dayTotal: number;
  markets: { id: string; name: string; chain: string }[];
}

type AddStep = 'type' | 'item' | 'parent' | 'product' | 'quantity';

interface SelectedItem {
  id: string;
  name: string;
  valuePerUnit: number;
  quantity: number;
  veSize?: number;
}

interface AddState {
  waveId: string;
  dayDate: string;
  marketId: string;
  step: AddStep;
  itemType: string;
  parentId?: string;
  parentName?: string;
  selectedItems: SelectedItem[];
}

// ============================================================================
// HELPERS
// ============================================================================

const chainColors: Record<string, { bg: string; border: string; text: string }> = {
  'BILLA+': { bg: 'rgba(239, 68, 68, 0.08)', border: 'rgba(239, 68, 68, 0.3)', text: '#DC2626' },
  'BILLA': { bg: 'rgba(239, 68, 68, 0.08)', border: 'rgba(239, 68, 68, 0.3)', text: '#DC2626' },
  'SPAR': { bg: 'rgba(34, 197, 94, 0.08)', border: 'rgba(34, 197, 94, 0.3)', text: '#16A34A' },
  'EUROSPAR': { bg: 'rgba(34, 197, 94, 0.08)', border: 'rgba(34, 197, 94, 0.3)', text: '#16A34A' },
  'INTERSPAR': { bg: 'rgba(34, 197, 94, 0.08)', border: 'rgba(34, 197, 94, 0.3)', text: '#16A34A' },
  'HAGEBAU': { bg: 'rgba(249, 115, 22, 0.08)', border: 'rgba(249, 115, 22, 0.3)', text: '#EA580C' },
  'PENNY': { bg: 'rgba(249, 115, 22, 0.08)', border: 'rgba(249, 115, 22, 0.3)', text: '#EA580C' },
  'HOFER': { bg: 'rgba(59, 130, 246, 0.08)', border: 'rgba(59, 130, 246, 0.3)', text: '#2563EB' },
  'FRESSNAPF': { bg: 'rgba(124, 58, 237, 0.08)', border: 'rgba(124, 58, 237, 0.3)', text: '#7C3AED' },
  'LEZANIMO': { bg: 'rgba(139, 92, 246, 0.08)', border: 'rgba(139, 92, 246, 0.3)', text: '#7C3AED' },
  'WAU,MIAU': { bg: 'rgba(20, 184, 166, 0.08)', border: 'rgba(20, 184, 166, 0.3)', text: '#0F766E' },
  'default': { bg: 'rgba(100, 116, 139, 0.08)', border: 'rgba(100, 116, 139, 0.3)', text: '#475569' },
};

const getChainColor = (chain: string) => {
  const upper = chain?.toUpperCase() || '';
  for (const key of Object.keys(chainColors)) {
    if (key !== 'default' && upper.includes(key)) return chainColors[key];
  }
  return chainColors['default'];
};

const formatDate = (dateStr: string): string => {
  const date = new Date(dateStr);
  const days = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  const months = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
  return `${days[date.getDay()]}, ${date.getDate()}. ${months[date.getMonth()]} ${date.getFullYear()}`;
};

const formatCompactDate = (dateStr: string): string => {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  return `${parseInt(parts[2])}.${parseInt(parts[1])}`;
};

const formatValue = (v: number): string =>
  `€${v.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const formatArticleVeMeta = (item: { artikelNr?: string | null; ve?: number | string | null }): string => {
  const parts: string[] = [];
  if (item.artikelNr && String(item.artikelNr).trim() !== '') {
    parts.push(`Art.-Nr. ${item.artikelNr}`);
  }
  if (item.ve !== null && item.ve !== undefined && String(item.ve).trim() !== '') {
    parts.push(`VE: ${item.ve}`);
  }
  return parts.join(' · ');
};

const formatMarketAddress = (entry: { marketAddress?: string; marketPostalCode?: string; marketCity?: string }): string => {
  const postalCity = [entry.marketPostalCode, entry.marketCity].filter(Boolean).join(' ');
  return [entry.marketAddress, postalCity].filter(Boolean).join(', ');
};

// Check if a date is within the editable window (1 month)
const isWithinEditWindow = (dateStr: string): boolean => {
  const entryDate = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - entryDate.getTime();
  const diffDays = diffMs / (1000 * 60 * 60 * 24);
  return diffDays <= 30;
};

const typeLabel: Record<string, string> = {
  display: 'D', kartonware: 'K', palette: 'P', schuette: 'S', einzelprodukt: 'E',
};
const typeClass: Record<string, string> = {
  display: 'typeDisplay', kartonware: 'typeKartonware', palette: 'typePalette',
  schuette: 'typeSchuette', einzelprodukt: 'typeEinzelprodukt',
};
const typeLabelFull: Record<string, string> = {
  display: 'Display', kartonware: 'Kartonware', palette: 'Palette',
  schuette: 'Schütte', einzelprodukt: 'Einzelprodukt',
};

// ============================================================================
// COMPONENT
// ============================================================================

export const VorbestellerHistoryPage: React.FC<{ onResumeQuestionnaire?: (run: import('../../services/fragebogenService').GLHistoryRun) => void }> = ({ onResumeQuestionnaire }) => {
  const { user } = useAuth();

  // Data
  const [waves, setWaves] = useState<WaveInfo[]>([]);
  const [submissionsByWave, setSubmissionsByWave] = useState<Record<string, SubmissionEntry[]>>({});
  const [photoMarketsByWave, setPhotoMarketsByWave] = useState<Record<string, PhotoMarketEntry[]>>({});
  const [waveDefinitions, setWaveDefinitions] = useState<Record<string, Welle>>({});
  const [loading, setLoading] = useState(true);
  const [loadingWave, setLoadingWave] = useState<string | null>(null);
  const [loadingPhotoWaves, setLoadingPhotoWaves] = useState<Set<string>>(new Set());
  const [photoMarketErrors, setPhotoMarketErrors] = useState<Record<string, boolean>>({});

  // UI
  const [expandedWaves, setExpandedWaves] = useState<Set<string>>(new Set());
  const [expandedItems, setExpandedItems] = useState<Set<string>>(new Set());

  // Edit
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editQty, setEditQty] = useState(0);
  const [editVeSize, setEditVeSize] = useState(1);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Add
  const [addState, setAddState] = useState<AddState | null>(null);

  // Foto modal
  const [fotoModalWaveId, setFotoModalWaveId] = useState<string | null>(null);

  // Section toggles
  const [vorbestellerOpen, setVorbestellerOpen] = useState(true);
  const [produkttauschOpen, setProdukttauschOpen] = useState(true);

  // Produkttausch
  const [ptEntries, setPtEntries] = useState<ProduktErsatzEntry[]>([]);
  const [loadingPt, setLoadingPt] = useState(true);
  const [expandedPtEntries, setExpandedPtEntries] = useState<Set<string>>(new Set());

  // Produkttausch edit
  const [ptEditingId, setPtEditingId] = useState<string | null>(null);
  const [ptEditQty, setPtEditQty] = useState(0);
  const [ptSaving, setPtSaving] = useState(false);
  const [ptConfirmDeleteId, setPtConfirmDeleteId] = useState<string | null>(null);

  // ---- FETCH WAVES ----
  useEffect(() => {
    if (!user?.id) return;
    (async () => {
      setLoading(true);
      try {
        const res = await fetch(`${API_BASE_URL}/wellen/dashboard/waves?glIds=${user.id}`);
        if (!res.ok) throw new Error('Failed');
        setWaves(await res.json() || []);
      } catch (e) { console.error(e); }
      finally { setLoading(false); }
    })();
  }, [user?.id]);

  // ---- FETCH PRODUKTTAUSCH ----
  useEffect(() => {
    if (!user?.id) return;
    (async () => {
      setLoadingPt(true);
      try {
        const all = await produktersatzService.getAllEntries(user.id);
        setPtEntries(all.filter(e => e.reason === 'Produkttausch'));
      } catch (e) { console.error(e); }
      finally { setLoadingPt(false); }
    })();
  }, [user?.id]);

  const togglePtEntry = useCallback((id: string) => {
    setExpandedPtEntries(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  const ptDayGroups = useMemo(() => {
    const grouped: Record<string, ProduktErsatzEntry[]> = {};
    ptEntries.forEach(e => {
      const date = e.createdAt?.split('T')[0] || 'unknown';
      if (!grouped[date]) grouped[date] = [];
      grouped[date].push(e);
    });
    return Object.keys(grouped).sort((a, b) => b.localeCompare(a)).map(date => ({
      date,
      dateLabel: formatDate(date),
      entries: grouped[date],
    }));
  }, [ptEntries]);

  // ---- PT EDIT/DELETE ----
  const refetchPtEntries = useCallback(async () => {
    if (!user?.id) return;
    try {
      const all = await produktersatzService.getAllEntries(user.id);
      setPtEntries(all.filter(e => e.reason === 'Produkttausch'));
    } catch (e) { console.error(e); }
  }, [user?.id]);

  const ptStartEdit = useCallback((itemId: string, qty: number) => {
    setPtEditingId(itemId); setPtEditQty(qty); setPtConfirmDeleteId(null);
  }, []);
  const ptCancelEdit = useCallback(() => {
    setPtEditingId(null); setPtEditQty(0); setPtConfirmDeleteId(null);
  }, []);

  const ptSaveEdit = useCallback(async (itemId: string) => {
    if (ptEditQty < 1) return;
    setPtSaving(true);
    try {
      await produktersatzService.updateItemQuantity(itemId, ptEditQty);
      setPtEditingId(null);
      await refetchPtEntries();
    } catch (e) { console.error(e); alert('Fehler beim Speichern'); }
    finally { setPtSaving(false); }
  }, [ptEditQty, refetchPtEntries]);

  const ptHandleDelete = useCallback(async (entryId: string) => {
    setPtSaving(true);
    try {
      await produktersatzService.deleteEntry(entryId);
      setPtConfirmDeleteId(null); setPtEditingId(null);
      setPtEntries(prev => prev.filter(e => e.id !== entryId));
    } catch (e) { console.error(e); alert('Fehler beim Löschen'); }
    finally { setPtSaving(false); }
  }, []);

  // ---- FETCH WAVE DEFINITIONS (for add flow) ----
  const fetchWaveDefinition = useCallback(async (waveId: string) => {
    if (waveDefinitions[waveId]) return waveDefinitions[waveId];
    try {
      const allWellen = await wellenService.getAllWellen();
      const defs: Record<string, Welle> = {};
      allWellen.forEach(w => { defs[w.id] = w; });
      setWaveDefinitions(defs);
      return defs[waveId];
    } catch (e) { console.error(e); return null; }
  }, [waveDefinitions]);

  // ---- FETCH SUBMISSIONS (lazy) ----
  const fetchWaveSubmissions = useCallback(async (waveId: string, force = false) => {
    if (!user?.id) return;
    if (!force && submissionsByWave[waveId]) return;
    setLoadingWave(waveId);
    try {
      const res = await fetch(`${API_BASE_URL}/wellen/${waveId}/gl-submissions/${user.id}`);
      if (!res.ok) throw new Error('Failed');
      const data = await res.json();
      setSubmissionsByWave(prev => ({ ...prev, [waveId]: data || [] }));
    } catch (e) { console.error(e); }
    finally { setLoadingWave(null); }
  }, [user?.id, submissionsByWave]);

  const fetchWavePhotoMarkets = useCallback(async (waveId: string, force = false) => {
    if (!user?.id || (!force && photoMarketsByWave[waveId])) return;
    setLoadingPhotoWaves(prev => new Set(prev).add(waveId));
    setPhotoMarketErrors(prev => ({ ...prev, [waveId]: false }));
    try {
      const res = await fetch(`${API_BASE_URL}/wellen/${waveId}/gl-photo-markets/${user.id}`);
      if (!res.ok) throw new Error('Failed to fetch photo markets');
      const data = await res.json();
      if (!Array.isArray(data)) throw new Error('Unexpected photo market response');
      setPhotoMarketsByWave(prev => ({ ...prev, [waveId]: data }));
    } catch (error) {
      console.error(error);
      setPhotoMarketErrors(prev => ({ ...prev, [waveId]: true }));
    } finally {
      setLoadingPhotoWaves(prev => {
        const next = new Set(prev);
        next.delete(waveId);
        return next;
      });
    }
  }, [user?.id, photoMarketsByWave]);

  // ---- REFETCH after mutation ----
  const refetchWave = useCallback(async (waveId: string) => {
    setSubmissionsByWave(prev => { const n = { ...prev }; delete n[waveId]; return n; });
    await fetchWaveSubmissions(waveId, true);
  }, [fetchWaveSubmissions]);

  // ---- TOGGLES ----
  const toggleWave = useCallback((waveId: string) => {
    const willExpand = !expandedWaves.has(waveId);
    setExpandedWaves(prev => {
      const next = new Set(prev);
      if (next.has(waveId)) next.delete(waveId);
      else next.add(waveId);
      return next;
    });
    if (willExpand) {
      const wave = waves.find(item => item.id === waveId);
      if (!wave?.fotoOnly) void fetchWaveSubmissions(waveId);
      if (wave?.fotoOnly || wave?.fotoEnabled) void fetchWavePhotoMarkets(waveId);
    }
  }, [expandedWaves, waves, fetchWaveSubmissions, fetchWavePhotoMarkets]);

  const toggleItem = useCallback((itemId: string) => {
    setExpandedItems(prev => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId); else next.add(itemId);
      return next;
    });
  }, []);

  // ---- EDIT ----
  const startEdit = useCallback((id: string, qty: number, veSize = 1) => {
    setEditingId(id); setEditQty(qty); setEditVeSize(veSize); setConfirmDeleteId(null); setAddState(null);
  }, []);
  const cancelEdit = useCallback(() => {
    setEditingId(null); setEditQty(0); setConfirmDeleteId(null);
  }, []);

  const saveEdit = useCallback(async (submissionId: string, waveId: string) => {
    if (editQty < 1) return;
    setSaving(true);
    try {
      await wellenService.updateSubmission(submissionId, orderPieces(editQty, editVeSize));
      setEditingId(null);
      await refetchWave(waveId);
    } catch (e) { console.error(e); alert('Fehler beim Speichern'); }
    finally { setSaving(false); }
  }, [editQty, editVeSize, refetchWave]);

  const handleDelete = useCallback(async (submissionId: string, waveId: string) => {
    setSaving(true);
    try {
      const ids = submissionId.split(',');
      for (const id of ids) await wellenService.deleteSubmission(id.trim());
      setConfirmDeleteId(null); setEditingId(null);
      await refetchWave(waveId);
    } catch (e) { console.error(e); alert('Fehler beim Löschen'); }
    finally { setSaving(false); }
  }, [refetchWave]);

  // ---- ADD FLOW ----
  const startAdd = useCallback(async (waveId: string, dayDate: string, marketId: string) => {
    await fetchWaveDefinition(waveId);
    setAddState({
      waveId, dayDate, marketId, step: 'type',
      itemType: '', selectedItems: [],
    });
    setEditingId(null);
  }, [fetchWaveDefinition]);

  const cancelAdd = useCallback(() => setAddState(null), []);

  const handleFotoModalClose = useCallback(async (waveId: string) => {
    setFotoModalWaveId(null);
    await fetchWavePhotoMarkets(waveId, true);
  }, [fetchWavePhotoMarkets]);

  const toggleSelectItem = useCallback((id: string, name: string, valuePerUnit: number, veSize?: number) => {
    setAddState(prev => {
      if (!prev) return null;
      const exists = prev.selectedItems.find(i => i.id === id);
      if (exists) {
        return { ...prev, selectedItems: prev.selectedItems.filter(i => i.id !== id) };
      }
      return { ...prev, selectedItems: [...prev.selectedItems, { id, name, valuePerUnit, quantity: 1, veSize }] };
    });
  }, []);

  const updateSelectedQty = useCallback((id: string, qty: number) => {
    setAddState(prev => {
      if (!prev) return null;
      return { ...prev, selectedItems: prev.selectedItems.map(i => i.id === id ? { ...i, quantity: Math.max(0, qty) } : i) };
    });
  }, []);

  const submitAdd = useCallback(async () => {
    if (!addState || !user?.id) return;
    const validItems = addState.selectedItems.filter(i => i.quantity > 0);
    if (validItems.length === 0) return;
    setSaving(true);
    try {
      const items = validItems.map(i => {
        const entry: any = {
          item_type: addState.itemType,
          item_id: i.id,
          current_number: addState.itemType === 'einzelprodukt' ? orderPieces(i.quantity, i.veSize) : i.quantity,
        };
        if ((addState.itemType === 'palette' || addState.itemType === 'schuette') && i.valuePerUnit) {
          entry.value_per_unit = i.valuePerUnit;
        }
        return entry;
      });
      await wellenService.updateProgressBatch(addState.waveId, {
        gebietsleiter_id: user.id,
        market_id: addState.marketId,
        items,
        timestamp: `${addState.dayDate}T12:00:00Z`,
        skipVisitUpdate: true,
      });
      const waveId = addState.waveId;
      setAddState(null);
      await refetchWave(waveId);
    } catch (e) { console.error(e); alert('Fehler beim Hinzufügen'); }
    finally { setSaving(false); }
  }, [addState, user?.id, refetchWave]);

  // ---- GROUP BY DAY ----
  const getDayGroups = useCallback((entries: SubmissionEntry[]): DayGroup[] => {
    const grouped: Record<string, SubmissionEntry[]> = {};
    entries.forEach(e => {
      const date = e.timestamp?.split('T')[0] || 'unknown';
      if (!grouped[date]) grouped[date] = [];
      grouped[date].push(e);
    });
    return Object.keys(grouped).sort((a, b) => b.localeCompare(a)).map(date => {
      const dayEntries = grouped[date];
      // Collect unique markets for this day
      const marketMap = new Map<string, { id: string; name: string; chain: string }>();
      dayEntries.forEach(e => {
        if (e.marketId && !marketMap.has(e.marketId)) {
          marketMap.set(e.marketId, { id: e.marketId, name: e.marketName, chain: e.marketChain });
        }
      });
      // Fallback: use marketName as key if no marketId
      if (marketMap.size === 0 && dayEntries.length > 0) {
        marketMap.set(dayEntries[0].marketName, { id: dayEntries[0].marketName, name: dayEntries[0].marketName, chain: dayEntries[0].marketChain });
      }
      return {
        date,
        dateLabel: formatDate(date),
        entries: dayEntries,
        dayTotal: dayEntries.reduce((s, e) => s + e.value, 0),
        markets: Array.from(marketMap.values()),
      };
    });
  }, []);

  const getWaveTotal = useCallback((waveId: string, wave: WaveInfo): string => {
    if (wave.fotoOnly) {
      const count = photoMarketsByWave[waveId]?.reduce((sum, market) => sum + market.photoCount, 0) ?? wave.photoCount ?? 0;
      return `${count} ${count === 1 ? 'Foto' : 'Fotos'}`;
    }
    const subs = submissionsByWave[waveId];
    if (subs) {
      const total = subs.reduce((s, e) => s + e.value, 0);
      if (wave.goalType === 'value') return formatValue(total);
      return `${subs.reduce((s, e) => s + e.quantity, 0)} Artikel`;
    }
    if (wave.goalType === 'value' && wave.currentValue) return formatValue(wave.currentValue);
    return `${(wave.displayCount || 0) + (wave.kartonwareCount || 0)} Artikel`;
  }, [submissionsByWave, photoMarketsByWave]);

  // ---- RENDER: QUANTITY STEPPER ----
  const renderQuantity = (id: string, qty: number, waveId: string, dayDate: string, isSubItem?: boolean, units?: number | null) => {
    const inVe = !!units && qty % units === 0;
    const shownQty = inVe ? qty / units : qty;
    const editable = isWithinEditWindow(dayDate);
    
    if (editingId === id && editable) {
      return (
        <div className={styles.editRow}>
          <div className={styles.quantityControls}>
            <button className={styles.quantityButton} onClick={() => setEditQty(Math.max(0, editQty - 1))}>
              <Minus size={14} weight="bold" />
            </button>
            <input
              type="text"
              className={styles.quantityInput}
              value={editQty === 0 ? '' : editQty}
              onChange={e => {
                const v = e.target.value;
                if (v === '') { setEditQty(0); return; }
                const n = parseInt(v, 10);
                if (!isNaN(n) && n >= 0) setEditQty(n);
              }}
              placeholder={inVe ? 'VE' : '0'}
              aria-label={inVe ? 'Menge in VE' : 'Menge'}
            />
            <button className={styles.quantityButton} onClick={() => setEditQty(editQty + 1)}>
              <Plus size={14} weight="bold" />
            </button>
          </div>
          <div className={styles.editActions}>
            <button className={styles.editSave} onClick={() => saveEdit(id, waveId)} disabled={saving || editQty < 1}>
              <Check size={14} weight="bold" />
            </button>
            <button className={styles.editCancel} onClick={cancelEdit}>
              <X size={14} weight="bold" />
            </button>
            <button className={styles.deleteBtn} onClick={() => setConfirmDeleteId(id)}>
              <Trash size={14} weight="regular" />
            </button>
          </div>
        </div>
      );
    }
    return (
      <span
        className={isSubItem ? styles.subItemQty : styles.itemQuantity}
        onClick={editable ? () => startEdit(id, shownQty, inVe ? units : 1) : undefined}
        style={editable ? undefined : { cursor: 'default' }}
      >
        {shownQty}{inVe ? ' VE' : 'x'}
      </span>
    );
  };

  const renderDeleteConfirm = (id: string, waveId: string) => {
    if (confirmDeleteId !== id) return null;
    return (
      <div className={styles.confirmDelete}>
        <span className={styles.confirmDeleteText}>Wirklich löschen?</span>
        <button className={styles.confirmDeleteYes} onClick={() => handleDelete(id, waveId)} disabled={saving}>Ja</button>
        <button className={styles.confirmDeleteNo} onClick={() => setConfirmDeleteId(null)}>Nein</button>
      </div>
    );
  };

  // ---- RENDER: ADD ROW ----
  const renderAddRow = (waveId: string, day: DayGroup) => {
    if (!isWithinEditWindow(day.date)) return null;
    
    if (!addState || addState.waveId !== waveId || addState.dayDate !== day.date) {
      return (
        <button className={styles.addBtn} onClick={() => startAdd(waveId, day.date, day.markets[0]?.id || '')}>
          <Plus size={14} weight="bold" /> Eintrag hinzufügen
        </button>
      );
    }

    const waveDef = waveDefinitions[waveId];
    const showMonetaryValues = showsWaveRevenue(waveDef);
    if (!waveDef) return <div className={styles.addRow}><CircleNotch size={16} className={styles.spinner} /></div>;

    const availableTypes = (waveDef.types || []).filter(t => {
      if (t === 'display' && waveDef.displays?.length) return true;
      if (t === 'kartonware' && waveDef.kartonwareItems?.length) return true;
      if (t === 'einzelprodukt' && waveDef.einzelproduktItems?.length) return true;
      if (t === 'palette' && waveDef.paletteItems?.length) return true;
      if (t === 'schuette' && waveDef.schutteItems?.length) return true;
      return false;
    });

    // Check if this wave is foto-only or has foto enabled
    const waveInfo = waves.find(w => w.id === waveId);
    const isFotoOnlyWave = waveInfo?.fotoOnly || (waveInfo?.fotoEnabled && availableTypes.length === 0);
    const hasFotoEnabled = waveInfo?.fotoEnabled;

    // For foto-only waves, skip type selector and open modal directly
    if (addState.step === 'type' && isFotoOnlyWave) {
      cancelAdd();
      setFotoModalWaveId(waveId);
      return null;
    }

    // Step: select type
    if (addState.step === 'type') {
      return (
        <div className={styles.addRow}>
          <div className={styles.addRowHeader}>
            <span className={styles.addRowTitle}>Typ wählen</span>
            <button className={styles.addRowClose} onClick={cancelAdd}><X size={14} weight="bold" /></button>
          </div>
          <div className={styles.typeSelector}>
            {availableTypes.map(t => (
              <button
                key={t}
                className={`${styles.typeOption} ${styles[typeClass[t]] || ''}`}
                onClick={() => {
                  if (t === 'palette' || t === 'schuette') {
                    setAddState(prev => prev ? { ...prev, itemType: t, step: 'parent' } : null);
                  } else {
                    setAddState(prev => prev ? { ...prev, itemType: t, step: 'item' } : null);
                  }
                }}
              >
                <span className={styles.typeOptionLabel}>{typeLabelFull[t]}</span>
              </button>
            ))}
            {hasFotoEnabled && !isFotoOnlyWave && (
              <button
                className={`${styles.typeOption} ${styles.typeFoto}`}
                onClick={() => { cancelAdd(); setFotoModalWaveId(waveId); }}
              >
                <Camera size={16} weight="bold" />
                <span className={styles.typeOptionLabel}>Foto</span>
              </button>
            )}
          </div>
          {/* Market picker if multiple markets */}
          {day.markets.length > 1 && (
            <div className={styles.marketPicker}>
              <span className={styles.marketPickerLabel}>Markt:</span>
              {day.markets.map(m => (
                <button
                  key={m.id}
                  className={`${styles.marketPickerBtn} ${addState.marketId === m.id ? styles.marketPickerActive : ''}`}
                  onClick={() => setAddState(prev => prev ? { ...prev, marketId: m.id } : null)}
                >
                  {m.name}
                </button>
              ))}
            </div>
          )}
        </div>
      );
    }

    // Step: select parent palette/schuette
    if (addState.step === 'parent') {
      const parents = addState.itemType === 'palette' ? waveDef.paletteItems : waveDef.schutteItems;
      return (
        <div className={styles.addRow}>
          <div className={styles.addRowHeader}>
            <button className={styles.addRowBack} onClick={() => setAddState(prev => prev ? { ...prev, step: 'type' } : null)}>
              <CaretRight size={12} weight="bold" style={{ transform: 'rotate(180deg)' }} />
            </button>
            <span className={styles.addRowTitle}>{typeLabelFull[addState.itemType]} wählen</span>
            <button className={styles.addRowClose} onClick={cancelAdd}><X size={14} weight="bold" /></button>
          </div>
          <div className={styles.itemList}>
            {(parents || []).map((p: any) => (
              <button
                key={p.id}
                className={styles.itemOption}
                onClick={() => setAddState(prev => prev ? { ...prev, parentId: p.id, parentName: p.name, step: 'product' } : null)}
              >
                <span className={styles.itemOptionName}>{p.name}</span>
                <span className={styles.itemOptionMeta}>{p.products?.length || 0} Produkte</span>
              </button>
            ))}
          </div>
        </div>
      );
    }

    // Step: select product within palette/schuette (multi-select)
    if (addState.step === 'product') {
      const parents = addState.itemType === 'palette' ? waveDef.paletteItems : waveDef.schutteItems;
      const parent = (parents || []).find((p: any) => p.id === addState.parentId);
      const selectedIds = new Set(addState.selectedItems.map(i => i.id));
      return (
        <div className={styles.addRow}>
          <div className={styles.addRowHeader}>
            <button className={styles.addRowBack} onClick={() => setAddState(prev => prev ? { ...prev, step: 'parent', selectedItems: [] } : null)}>
              <CaretRight size={12} weight="bold" style={{ transform: 'rotate(180deg)' }} />
            </button>
            <span className={styles.addRowTitle}>{addState.parentName}</span>
            <button className={styles.addRowClose} onClick={cancelAdd}><X size={14} weight="bold" /></button>
          </div>
          <div className={styles.itemList}>
            {(parent?.products || []).map((prod: any) => (
              <button
                key={prod.id}
                className={`${styles.itemOption} ${selectedIds.has(prod.id) ? styles.itemOptionSelected : ''}`}
                onClick={() => toggleSelectItem(prod.id, prod.name, prod.valuePerVE || 0)}
              >
                <span className={styles.itemOptionName}>{prod.name}</span>
                {showMonetaryValues && <span className={styles.itemOptionMeta}>€{prod.valuePerVE?.toFixed(2) || '0.00'}/VE</span>}
                {selectedIds.has(prod.id) && <Check size={14} weight="bold" className={styles.itemOptionCheck} />}
              </button>
            ))}
          </div>
          {addState.selectedItems.length > 0 && (
            <button
              className={styles.addNextBtn}
              onClick={() => setAddState(prev => prev ? { ...prev, step: 'quantity' } : null)}
            >
              Weiter ({addState.selectedItems.length} gewählt)
            </button>
          )}
        </div>
      );
    }

    // Step: select item (display/kartonware/einzelprodukt) - multi-select
    if (addState.step === 'item') {
      let items: any[] = [];
      if (addState.itemType === 'display') items = waveDef.displays || [];
      else if (addState.itemType === 'kartonware') items = waveDef.kartonwareItems || [];
      else if (addState.itemType === 'einzelprodukt') items = waveDef.einzelproduktItems || [];
      const selectedIds = new Set(addState.selectedItems.map(i => i.id));

      return (
        <div className={styles.addRow}>
          <div className={styles.addRowHeader}>
            <button className={styles.addRowBack} onClick={() => setAddState(prev => prev ? { ...prev, step: 'type', selectedItems: [] } : null)}>
              <CaretRight size={12} weight="bold" style={{ transform: 'rotate(180deg)' }} />
            </button>
            <span className={styles.addRowTitle}>{typeLabelFull[addState.itemType]} wählen</span>
            <button className={styles.addRowClose} onClick={cancelAdd}><X size={14} weight="bold" /></button>
          </div>
          <div className={styles.itemList}>
            {items.map((item: any) => (
              <button
                key={item.id}
                className={`${styles.itemOption} ${selectedIds.has(item.id) ? styles.itemOptionSelected : ''}`}
                disabled={addState.itemType === 'einzelprodukt' && waveOrderVe(item) === null}
                onClick={() => toggleSelectItem(item.id, item.name, addState.itemType === 'einzelprodukt' ? Number(item.catalogOrderPrice ?? (Number(item.itemValue || 0) * (waveOrderVe(item) || 0))) : Number(item.itemValue || 0), addState.itemType === 'einzelprodukt' ? waveOrderVe(item) ?? undefined : undefined)}
              >
                <span className={styles.itemOptionName}>{item.name}</span>
                {addState.itemType === 'einzelprodukt' && formatArticleVeMeta(item) ? <span className={styles.itemOptionMeta}>{formatArticleVeMeta(item)}</span> : null}
                {addState.itemType === 'einzelprodukt' ? <span className={styles.itemOptionMeta}>{waveOrderVe(item) ? `Menge in VE${showMonetaryValues ? ` · ${formatValue(Number(item.catalogOrderPrice ?? Number(item.itemValue || 0) * (waveOrderVe(item) || 0)))}/VE` : ''}` : 'VE fehlt'}</span> : showMonetaryValues && item.itemValue ? <span className={styles.itemOptionMeta}>{formatValue(item.itemValue)}</span> : null}
                {selectedIds.has(item.id) && <Check size={14} weight="bold" className={styles.itemOptionCheck} />}
              </button>
            ))}
          </div>
          {addState.selectedItems.length > 0 && (
            <button
              className={styles.addNextBtn}
              onClick={() => setAddState(prev => prev ? { ...prev, step: 'quantity' } : null)}
            >
              Weiter ({addState.selectedItems.length} gewählt)
            </button>
          )}
        </div>
      );
    }

    // Step: set quantities for all selected items
    if (addState.step === 'quantity') {
      const backStep: AddStep = (addState.itemType === 'palette' || addState.itemType === 'schuette') ? 'product' : 'item';
      const totalValue = addState.selectedItems.reduce((s, i) => s + i.quantity * i.valuePerUnit, 0);
      const hasValidItems = addState.selectedItems.some(i => i.quantity > 0);
      return (
        <div className={styles.addRow}>
          <div className={styles.addRowHeader}>
            <button className={styles.addRowBack} onClick={() => setAddState(prev => prev ? { ...prev, step: backStep } : null)}>
              <CaretRight size={12} weight="bold" style={{ transform: 'rotate(180deg)' }} />
            </button>
            <span className={styles.addRowTitle}>{addState.itemType === 'einzelprodukt' ? 'Mengen in VE festlegen' : 'Mengen festlegen'}</span>
            <button className={styles.addRowClose} onClick={cancelAdd}><X size={14} weight="bold" /></button>
          </div>
          <div className={styles.addItemsList}>
            {addState.selectedItems.map(item => (
              <div key={item.id} className={styles.addItemRow}>
                <span className={styles.addItemName}>{item.name}</span>
                <div className={styles.quantityControls}>
                  <button className={styles.quantityButton} onClick={() => updateSelectedQty(item.id, item.quantity - 1)}>
                    <Minus size={14} weight="bold" />
                  </button>
                  <input
                    type="text"
                    className={styles.quantityInput}
                    value={item.quantity === 0 ? '' : item.quantity}
                    onChange={e => {
                      const v = e.target.value;
                      updateSelectedQty(item.id, v === '' ? 0 : (parseInt(v, 10) || 0));
                    }}
                    placeholder="0"
                  />
                  <button className={styles.quantityButton} onClick={() => updateSelectedQty(item.id, item.quantity + 1)}>
                    <Plus size={14} weight="bold" />
                  </button>
                </div>
                {showMonetaryValues && item.valuePerUnit > 0 && item.quantity > 0 && (
                  <span className={styles.addItemValue}>{formatValue(item.quantity * item.valuePerUnit)}</span>
                )}
              </div>
            ))}
          </div>
          <div className={styles.addFooter}>
            {showMonetaryValues && totalValue > 0 && <span className={styles.addTotalValue}>Gesamt: {formatValue(totalValue)}</span>}
            <button className={styles.addConfirm} onClick={submitAdd} disabled={saving || !hasValidItems}>
              <Check size={16} weight="bold" />
              <span>Hinzufügen</span>
            </button>
          </div>
        </div>
      );
    }

    return null;
  };

  // ---- MAIN RENDER ----
  const activeWaveCount = waves.filter(w => w.status !== 'finished').length;

  return (
    <>
      <div className={styles.auroraWrap}>
        <Aurora colorStops={["#60A5FA", "#3B82F6", "#1E40AF"]} blend={0.6} amplitude={0.8} speed={0.3} />
      </div>

      <div className={styles.page}>
        <h1 className={styles.pageTitle}>Historie</h1>
        <p className={styles.pageSubtitle}>Deine Vorbesteller und Produkttausch Einträge</p>

        {/* ============ Vorbesteller Section ============ */}
        <div className={styles.sectionCard}>
          <div className={styles.sectionHeader} onClick={() => setVorbestellerOpen(!vorbestellerOpen)}>
            <div className={`${styles.sectionIcon} ${styles.sectionIconBlue}`}>
              <CalendarBlank size={20} weight="duotone" />
            </div>
            <div className={styles.sectionInfo}>
              <h3 className={styles.sectionTitle}>Vorbesteller Historie</h3>
              <span className={styles.sectionCount}>
                {loading ? 'Laden...' : `${waves.length} Wellen · ${activeWaveCount} aktiv`}
              </span>
            </div>
            <CaretDown size={16} className={`${styles.chevron} ${vorbestellerOpen ? styles.open : ''}`} />
          </div>

          <div className={`${styles.sectionBody} ${vorbestellerOpen ? styles.open : ''}`}>
            <div className={styles.sectionBodyInner}>
              {loading ? (
                <div className={styles.loadingContainer}>
                  <CircleNotch size={32} weight="bold" className={styles.spinner} />
                  <span>Lade Wellen...</span>
                </div>
              ) : waves.length === 0 ? (
                <div className={styles.emptyState}>
                  <Package size={48} weight="regular" />
                  <span>Keine Wellen gefunden</span>
                </div>
              ) : (
                waves.map(wave => {
                  const isExpanded = expandedWaves.has(wave.id);
                  const subs = submissionsByWave[wave.id];
                  const photoMarkets = photoMarketsByWave[wave.id] || [];
                  const dayGroups = subs ? getDayGroups(subs) : [];
                  const isFinished = wave.status === 'finished';

                  return (
                    <div key={wave.id} className={`${styles.waveCard} ${isExpanded ? styles.expanded : ''}`}>
                      <div className={styles.waveHeader} onClick={() => toggleWave(wave.id)}>
                        <div className={styles.waveIcon}>
                          {wave.fotoOnly ? <Camera size={20} weight="duotone" /> : <CalendarBlank size={20} weight="duotone" />}
                        </div>
                        <div className={styles.waveInfo}>
                          <h3 className={styles.waveName}>{wave.name}</h3>
                          <div className={styles.waveMeta}>
                            <span className={styles.waveDates}>{formatCompactDate(wave.startDate)} - {formatCompactDate(wave.endDate)}</span>
                            <span className={`${styles.statusBadge} ${isFinished ? styles.statusFinished : styles.statusActive}`}>
                              {isFinished && <CheckCircle size={10} weight="fill" />}
                              {isFinished ? 'Fertig' : 'Aktiv'}
                            </span>
                          </div>
                        </div>
                        <div className={styles.waveValue}>
                          <div className={`${styles.waveValueAmount} ${wave.goalType === 'value' ? styles.waveValueCash : styles.waveValueCount}`}>{getWaveTotal(wave.id, wave)}</div>
                          <div className={styles.waveValueLabel}>Dein Beitrag</div>
                        </div>
                        <CaretDown size={16} className={`${styles.chevron} ${isExpanded ? styles.open : ''}`} />
                      </div>

                      <div className={`${styles.waveBody} ${isExpanded ? styles.open : ''}`}>
                        <div className={styles.waveBodyInner}>
                          {loadingWave === wave.id || loadingPhotoWaves.has(wave.id) ? (
                            <div className={styles.loadingContainer}>
                              <CircleNotch size={24} weight="bold" className={styles.spinner} />
                              <span>Lade Einträge...</span>
                            </div>
                          ) : (
                            <>
                              {(wave.fotoOnly || wave.fotoEnabled) && (
                                <section className={styles.photoHistory} aria-label="Fotowellen-Märkte">
                                  <div className={styles.photoHistoryHeader}>
                                    <span className={styles.photoHistoryTitle}>Fotos nach Markt</span>
                                    <button className={styles.addBtn} onClick={() => setFotoModalWaveId(wave.id)}>
                                      <Camera size={14} weight="bold" /> Foto hinzufügen
                                    </button>
                                  </div>
                                  {photoMarketErrors[wave.id] ? (
                                    <div className={styles.photoHistoryMessage}>
                                      Fotos konnten nicht geladen werden.
                                      <button className={styles.photoRetryButton} onClick={() => fetchWavePhotoMarkets(wave.id, true)}>
                                        <ArrowsClockwise size={14} /> Erneut laden
                                      </button>
                                    </div>
                                  ) : photoMarkets.length === 0 ? (
                                    <div className={styles.photoHistoryMessage}>Noch keine Fotos</div>
                                  ) : (
                                    <div className={styles.photoMarketList}>
                                      {photoMarkets.map(market => {
                                        const colors = getChainColor(market.marketChain);
                                        const address = formatMarketAddress(market);
                                        return (
                                          <div key={market.marketId} className={styles.photoMarketRow}>
                                            <div className={`${styles.itemTypeIcon} ${styles.typeFoto}`}><Camera size={16} weight="bold" /></div>
                                            <div className={styles.itemInfo}>
                                              <div className={styles.photoMarketName}>{market.marketName}</div>
                                              <div className={styles.itemMeta}>
                                                {market.marketChain && (
                                                  <span className={styles.chainBadge} style={{ background: colors.bg, borderColor: colors.border, color: colors.text }}>
                                                    {market.marketChain}
                                                  </span>
                                                )}
                                                {address && <span className={styles.photoMarketAddress}>{address}</span>}
                                              </div>
                                            </div>
                                            <div className={styles.photoMarketStats}>
                                              <strong>{market.photoCount} {market.photoCount === 1 ? 'Foto' : 'Fotos'}</strong>
                                              <span>{new Date(market.lastUploadedAt).toLocaleDateString('de-AT')}</span>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </section>
                              )}
                              {!wave.fotoOnly && (!subs || subs.length === 0 ? (
                            <div className={styles.emptyState}>
                              {addState && addState.waveId === wave.id ? (
                                renderAddRow(wave.id, { date: addState.dayDate, dateLabel: new Date().toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }), entries: [], markets: [], dayTotal: 0 })
                              ) : (
                                <>
                                  <Package size={36} weight="regular" />
                                  <span>Noch keine Einträge</span>
                                  <button className={styles.addBtn} onClick={() => startAdd(wave.id, new Date().toISOString().split('T')[0], '')} style={{ marginTop: '8px' }}>
                                    <Plus size={14} weight="bold" /> Eintrag hinzufügen
                                  </button>
                                </>
                              )}
                            </div>
                          ) : (
                            dayGroups.map(day => (
                              <div key={day.date} className={styles.dayGroup}>
                                <div className={styles.dayHeader}>
                                  <span className={styles.dayLabel}>{day.dateLabel}</span>
                                  <div className={styles.dayLine} />
                                  <span className={`${styles.dayValue} ${wave.goalType === 'value' ? styles.dayValueCash : styles.dayValueCount}`}>
                                    {wave.goalType === 'value' ? formatValue(day.dayTotal) : `${day.entries.reduce((s, e) => s + e.quantity, 0)} Stk`}
                                  </span>
                                </div>

                                {day.entries.map(entry => {
                                  const hasSubs = entry.products && entry.products.length > 0;
                                  const isItemExpanded = expandedItems.has(entry.id);
                                  const colors = getChainColor(entry.marketChain);
                                  const marketAddress = formatMarketAddress(entry);
                                  const articleVeMeta = entry.itemType === 'einzelprodukt'
                                    ? formatArticleVeMeta(entry)
                                    : '';

                                  return (
                                    <div
                                      key={entry.id}
                                      className={`${styles.itemCard} ${hasSubs ? styles.itemCardClickable : ''}`}
                                      onClick={hasSubs ? () => toggleItem(entry.id) : undefined}
                                    >
                                      <div className={styles.itemRow}>
                                        <div className={`${styles.itemTypeIcon} ${styles[typeClass[entry.itemType]] || ''}`}>
                                          {typeLabel[entry.itemType] || '?'}
                                        </div>
                                        <div className={styles.itemInfo}>
                                          <div className={styles.itemName}>{entry.itemName}</div>
                                          <div className={styles.itemMeta}>
                                            <span className={styles.chainBadge} style={{ background: colors.bg, borderColor: colors.border, color: colors.text }}>
                                              {entry.marketChain}
                                            </span>
                                            <div className={styles.itemMarketInfo}>
                                              <span className={styles.itemMarketName}>{entry.marketName}</span>
                                              {marketAddress && (
                                                <span className={styles.itemMarketAddress}>{marketAddress}</span>
                                              )}
                                            </div>
                                          </div>
                                          {(hasSubs || articleVeMeta) && (
                                            <div className={styles.itemDetailMeta}>
                                              {hasSubs && <span className={styles.productCount}>{entry.products!.length} Produkte</span>}
                                              {articleVeMeta && <span className={styles.productCount}>{articleVeMeta}</span>}
                                            </div>
                                          )}
                                        </div>
                                        {!hasSubs && renderQuantity(entry.id, entry.quantity, wave.id, day.date, false, entry.itemType === 'einzelprodukt' ? parseOrderVe(entry.ve) : null)}
                                        <span className={`${styles.itemValue} ${showsWaveRevenue(wave) && entry.value > 0 ? styles.itemValueCash : styles.itemValueCount}`}>
                                          {showsWaveRevenue(wave) && entry.value > 0 ? formatValue(entry.value) : `${entry.quantity} Stk`}
                                        </span>
                                        {hasSubs && (
                                          <button className={`${styles.expandBtn} ${isItemExpanded ? styles.expandBtnOpen : ''}`} onClick={() => toggleItem(entry.id)}>
                                            <CaretRight size={14} weight="bold" />
                                          </button>
                                        )}
                                      </div>
                                      {!hasSubs && renderDeleteConfirm(entry.id, wave.id)}
                                      {hasSubs && (
                                        <div className={`${styles.subItems} ${isItemExpanded ? styles.subItemsOpen : ''}`} onClick={e => e.stopPropagation()}>
                                          <div className={styles.subItemsInner}>
                                            {entry.products!.map(product => (
                                              <React.Fragment key={product.id}>
                                                <div className={styles.subItem}>
                                                  <span className={styles.subItemName}>{product.name}</span>
                                                  {renderQuantity(product.id, product.quantity, wave.id, day.date, true)}
                                                  <span className={`${styles.subItemValue} ${showsWaveRevenue(wave) && product.value > 0 ? styles.subItemValueCash : styles.subItemValueCount}`}>
                                                    {showsWaveRevenue(wave) && product.value > 0 ? formatValue(product.value) : `${product.quantity} Stk`}
                                                  </span>
                                                </div>
                                                {renderDeleteConfirm(product.id, wave.id)}
                                              </React.Fragment>
                                            ))}
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}

                                {renderAddRow(wave.id, day)}
                              </div>
                            ))))}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* ============ Produkttausch Section ============ */}
        <div className={styles.sectionCard}>
          <div className={styles.sectionHeader} onClick={() => setProdukttauschOpen(!produkttauschOpen)}>
            <div className={`${styles.sectionIcon} ${styles.sectionIconAmber}`}>
              <ArrowsClockwise size={20} weight="duotone" />
            </div>
            <div className={styles.sectionInfo}>
              <h3 className={styles.sectionTitle}>Produkttausch Historie</h3>
              <span className={styles.sectionCount}>
                {loadingPt ? 'Laden...' : `${ptEntries.length} Einträge`}
              </span>
            </div>
            <CaretDown size={16} className={`${styles.chevron} ${produkttauschOpen ? styles.open : ''}`} />
          </div>

          <div className={`${styles.sectionBody} ${produkttauschOpen ? styles.open : ''}`}>
            <div className={styles.sectionBodyInner}>
              {loadingPt ? (
                <div className={styles.loadingContainer}>
                  <CircleNotch size={32} weight="bold" className={styles.spinner} />
                  <span>Lade Produkttausch...</span>
                </div>
              ) : ptEntries.length === 0 ? (
                <div className={styles.emptyState}>
                  <ArrowsClockwise size={48} weight="regular" />
                  <span>Keine Produkttausch-Einträge</span>
                </div>
              ) : (
                ptDayGroups.map(day => (
                  <div key={day.date} className={styles.dayGroup}>
                    <div className={styles.dayHeader}>
                      <span className={styles.dayLabel}>{day.dateLabel}</span>
                      <div className={styles.dayLine} />
                      <span className={styles.dayValue}>{day.entries.length} {day.entries.length === 1 ? 'Eintrag' : 'Einträge'}</span>
                    </div>

                    {day.entries.map(entry => {
                      const isEntryOpen = expandedPtEntries.has(entry.id);
                      const takeOut = entry.items.filter(i => i.itemType === 'take_out');
                      const replace = entry.items.filter(i => i.itemType === 'replace');
                      const colors = getChainColor(entry.marketChain);

                      return (
                        <div key={entry.id} className={styles.ptCard} onClick={() => togglePtEntry(entry.id)}>
                          <div className={styles.ptCardHeader}>
                            <span className={styles.chainBadge} style={{ background: colors.bg, borderColor: colors.border, color: colors.text }}>
                              {entry.marketChain}
                            </span>
                            <div className={styles.ptMarketInfo}>
                              <span className={styles.ptMarketName}>{entry.marketName}</span>
                              <span className={styles.ptMarketAddress}>
                                {[entry.marketAddress, entry.marketCity].filter(Boolean).join(', ')}
                              </span>
                            </div>
                            <span className={styles.ptItemCount}>{entry.totalItems} Artikel</span>
                            <CaretDown size={14} className={`${styles.ptChevron} ${isEntryOpen ? styles.open : ''}`} />
                          </div>

                          <div className={`${styles.ptCardBody} ${isEntryOpen ? styles.open : ''}`} onClick={e => e.stopPropagation()}>
                            <div className={styles.ptCardBodyInner}>
                              {takeOut.length > 0 && (
                                <div className={styles.ptSection}>
                                  <div className={`${styles.ptSectionLabel} ${styles.ptSectionLabelBlue}`}>Entnommen ({takeOut.length})</div>
                                  {takeOut.map(item => (
                                    <div key={item.id} className={styles.ptItemRow}>
                                      <div className={styles.ptItemInfo}>
                                        <span className={styles.ptItemName}>{item.productName}</span>
                                        {(item.productBrand || item.productSize) && (
                                          <span className={styles.ptItemDetail}>
                                            {[item.productBrand, item.productSize].filter(Boolean).join(' · ')}
                                          </span>
                                        )}
                                      </div>
                                      {ptEditingId === item.id ? (
                                        <div className={styles.editRow}>
                                          <div className={styles.quantityControls}>
                                            <button className={styles.quantityButton} onClick={() => setPtEditQty(Math.max(1, ptEditQty - 1))}>
                                              <Minus size={14} weight="bold" />
                                            </button>
                                            <input type="text" className={styles.quantityInput} value={ptEditQty === 0 ? '' : ptEditQty}
                                              onChange={e => { const v = e.target.value; if (v === '') { setPtEditQty(0); return; } const n = parseInt(v, 10); if (!isNaN(n) && n >= 0) setPtEditQty(n); }}
                                              placeholder="0" />
                                            <button className={styles.quantityButton} onClick={() => setPtEditQty(ptEditQty + 1)}>
                                              <Plus size={14} weight="bold" />
                                            </button>
                                          </div>
                                          <div className={styles.editActions}>
                                            <button className={styles.editSave} onClick={() => ptSaveEdit(item.id)} disabled={ptSaving || ptEditQty < 1}><Check size={14} weight="bold" /></button>
                                            <button className={styles.editCancel} onClick={ptCancelEdit}><X size={14} weight="bold" /></button>
                                          </div>
                                        </div>
                                      ) : (
                                        <span className={`${styles.ptItemQty} ${styles.ptItemQtyBlue} ${styles.ptItemQtyClickable}`} onClick={() => ptStartEdit(item.id, item.quantity)}>{item.quantity}x</span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}

                              {replace.length > 0 && (
                                <div className={styles.ptSection}>
                                  <div className={`${styles.ptSectionLabel} ${styles.ptSectionLabelGreen}`}>Ersetzt durch ({replace.length})</div>
                                  {replace.map(item => (
                                    <div key={item.id} className={styles.ptItemRow}>
                                      <div className={styles.ptItemInfo}>
                                        <span className={styles.ptItemName}>{item.productName}</span>
                                        {(item.productBrand || item.productSize) && (
                                          <span className={styles.ptItemDetail}>
                                            {[item.productBrand, item.productSize].filter(Boolean).join(' · ')}
                                          </span>
                                        )}
                                      </div>
                                      {ptEditingId === item.id ? (
                                        <div className={styles.editRow}>
                                          <div className={styles.quantityControls}>
                                            <button className={styles.quantityButton} onClick={() => setPtEditQty(Math.max(1, ptEditQty - 1))}>
                                              <Minus size={14} weight="bold" />
                                            </button>
                                            <input type="text" className={styles.quantityInput} value={ptEditQty === 0 ? '' : ptEditQty}
                                              onChange={e => { const v = e.target.value; if (v === '') { setPtEditQty(0); return; } const n = parseInt(v, 10); if (!isNaN(n) && n >= 0) setPtEditQty(n); }}
                                              placeholder="0" />
                                            <button className={styles.quantityButton} onClick={() => setPtEditQty(ptEditQty + 1)}>
                                              <Plus size={14} weight="bold" />
                                            </button>
                                          </div>
                                          <div className={styles.editActions}>
                                            <button className={styles.editSave} onClick={() => ptSaveEdit(item.id)} disabled={ptSaving || ptEditQty < 1}><Check size={14} weight="bold" /></button>
                                            <button className={styles.editCancel} onClick={ptCancelEdit}><X size={14} weight="bold" /></button>
                                          </div>
                                        </div>
                                      ) : (
                                        <span className={`${styles.ptItemQty} ${styles.ptItemQtyGreen} ${styles.ptItemQtyClickable}`} onClick={() => ptStartEdit(item.id, item.quantity)}>{item.quantity}x</span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}

                              {entry.notes && (
                                <div className={styles.ptNotes}>{entry.notes}</div>
                              )}

                              <div className={styles.ptEntryActions}>
                                {ptConfirmDeleteId === entry.id ? (
                                  <div className={styles.confirmDelete}>
                                    <span className={styles.confirmDeleteText}>Eintrag löschen?</span>
                                    <button className={styles.confirmDeleteYes} onClick={() => ptHandleDelete(entry.id)} disabled={ptSaving}>Ja</button>
                                    <button className={styles.confirmDeleteNo} onClick={() => setPtConfirmDeleteId(null)}>Nein</button>
                                  </div>
                                ) : (
                                  <button className={styles.ptDeleteBtn} onClick={() => { setPtConfirmDeleteId(entry.id); setPtEditingId(null); }}>
                                    <Trash size={14} weight="bold" />
                                    <span>Eintrag löschen</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <FragebogenHistorySection onResume={onResumeQuestionnaire} />
      </div>

      {fotoModalWaveId && (
        <VorbestellerModal
          isOpen={true}
          onClose={() => handleFotoModalClose(fotoModalWaveId)}
          preSelectedWaveId={fotoModalWaveId}
        />
      )}
    </>
  );
};

export default VorbestellerHistoryPage;
