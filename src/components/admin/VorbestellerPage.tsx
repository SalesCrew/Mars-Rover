import { useAdminAccess } from '../../contexts/AdminAccessContext';
import { AdminWrite } from '../../contexts/AdminAccessContext';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import ReactDOM from 'react-dom';
import { CalendarPlus, X, CheckCircle, Package, Image as ImageIcon, ArrowLeft, ArrowRight, Plus, Trash, PencilSimple, Copy, Calendar, TrendUp, Clock, CheckCircle as CheckCircleFilled, Storefront, Stack, ShoppingBag, Cube, Camera, MagnifyingGlass } from '@phosphor-icons/react';
import styles from './VorbestellerPage.module.css';
import { CustomDatePicker } from './CustomDatePicker';
import { WelleDetailModal } from './WelleDetailModal';
import { WelleMarketSelectorModal } from './WelleMarketSelectorModal';
import { QuarterCatalogModal } from './QuarterCatalogModal';
import { quarterCatalogService, legacyCatalogEntry, type CatalogEntry, type CatalogItemType } from '../../services/quarterCatalogService';
import { wellenService, copyCatalogMeta, type WaveCatalogMeta, type Welle } from '../../services/wellenService';
import { describeCatalogSave } from '../../utils/waveCatalogMeta';
import { getAllProducts, type Product } from '../../data/productsData';
import { API_BASE_URL } from '../../config/database';
import { productMatchesSearch } from '../../utils/productArticle';
import { createWelleCopy } from '../../utils/welleCopy';
import { ArchiveYearSection } from './ArchiveYearSection';
import { fetchArchived, splitByArchives, useDataArchives, type DataArchive } from '../../services/dataArchiveService';

// Presentation only: calculations and submitted catalog prices keep full precision.
const priceInputFormat = new Intl.NumberFormat('en-US', {
  useGrouping: false,
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const formatPriceInput = (value: string): string => {
  const price = Number(value);
  return value.trim() !== '' && Number.isFinite(price) ? priceInputFormat.format(price) : '';
};

// Helper function to upload image to Supabase Storage
const uploadImageToStorage = async (file: File, folder: string): Promise<string | null> => {
  try {
    // Convert file to base64
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

    const response = await fetch(`${API_BASE_URL}/wellen/upload-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: base64, folder })
    });

    if (!response.ok) {
      console.error('Image upload failed:', await response.text());
      return null;
    }

    const data = await response.json();
    return data.url;
  } catch (error) {
    console.error('Error uploading image:', error);
    return null;
  }
};

interface VorbestellerPageProps {
  isCreateWelleModalOpen: boolean;
  onCloseCreateWelleModal: () => void;
  onOpenCreateWelleModal: () => void;
  waveIdToEdit?: string | null;
  onClearWaveIdToEdit?: () => void;
}

interface DisplayItem extends WaveCatalogMeta {
  id: string;
  name: string;
  targetNumber: string;
  picture: File | null;
  pictureUrl?: string | null;
  itemValue?: string; // Only used when wave goalType is 'value'
}

interface KartonwareItem extends WaveCatalogMeta {
  id: string;
  name: string;
  targetNumber: string;
  picture: File | null;
  pictureUrl?: string | null;
  itemValue?: string; // Only used when wave goalType is 'value'
}

// Product item within a palette or schütte
interface PaletteProductItem {
  id: string;
  name: string;
  value: string; // Price per VE
  ve: string; // Verkaufseinheit
  ean: string;
}

interface PaletteItem {
  id: string;
  name: string;
  size: string;
  picture: File | null;
  pictureUrl?: string | null;
  products: PaletteProductItem[];
}

interface SchutteItem {
  id: string;
  name: string;
  size: string;
  picture: File | null;
  pictureUrl?: string | null;
  products: PaletteProductItem[]; // Same structure as palette
}

interface EinzelproduktItem extends WaveCatalogMeta {
  id: string;
  name: string;
  targetNumber: string;
  picture: File | null;
  pictureUrl?: string | null;
  itemValue?: string; // Only used when wave goalType is 'value'
  artikelNr?: string | null;
  ve?: string;
}

interface KWDay {
  kw: string;
  days: string[];
}

interface WelleDisplayItem extends WaveCatalogMeta {
  id: string;
  name: string;
  targetNumber?: number;
  currentNumber?: number;
  picture?: string | null;
  itemValue?: number | null; // Only used when wave goalType is 'value'
}

interface WelleKartonwareItem extends WaveCatalogMeta {
  id: string;
  name: string;
  targetNumber?: number;
  currentNumber?: number;
  picture?: string | null;
  itemValue?: number | null; // Only used when wave goalType is 'value'
}

interface WelleEinzelproduktItem extends WaveCatalogMeta {
  id: string;
  name: string;
  targetNumber?: number;
  currentNumber?: number;
  picture?: string | null;
  itemValue?: number | null;
  artikelNr?: string | null;
  ve?: number | string | null;
}

const getProductVeValue = (product: Product): string => {
  const content = String(product.content || '').replace(/^VE\s*:\s*/i, '').trim();
  if (content) return content;
  if (typeof product.palletSize === 'number' && product.palletSize > 0) return product.palletSize.toString();
  return '';
};

// Welle type is imported from wellenService

export const VorbestellerPage: React.FC<VorbestellerPageProps> = ({ 
  isCreateWelleModalOpen, 
  onCloseCreateWelleModal,
  onOpenCreateWelleModal,
  waveIdToEdit,
  onClearWaveIdToEdit
}) => {
  const { canWrite } = useAdminAccess();
  // State for wellen list
  const [wellenList, setWellenList] = useState<Welle[]>([]);
  // Jahresabschluss: closed years load per year on demand.
  const archives = useDataArchives();
  const [archivedWaves, setArchivedWaves] = useState<Record<string, Welle[]>>({});
  const [archiveReloadKey, setArchiveReloadKey] = useState(0);
  const [loadingPickerArchives, setLoadingPickerArchives] = useState(false);
  const loadArchivedWaves = (archiveId: string) => fetchArchived<Welle[]>(`${API_BASE_URL}/wellen`, archiveId);
  const archivedWaveList = Object.values(archivedWaves).flat();
  const unloadedArchives = archives.filter(archive => !archivedWaves[archive.id]);
  const includeArchivesInPicker = async () => {
    setLoadingPickerArchives(true);
    try {
      const loaded = await Promise.all(unloadedArchives.map(async archive => [archive.id, await loadArchivedWaves(archive.id)] as const));
      setArchivedWaves(prev => ({ ...prev, ...Object.fromEntries(loaded) }));
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Archiv konnte nicht geladen werden.');
    } finally {
      setLoadingPickerArchives(false);
    }
  };
  const [_isLoadingWellen, setIsLoadingWellen] = useState(true);
  void _isLoadingWellen; // Reserved for loading state display

  // Load wellen from database
  useEffect(() => {
    const loadWellen = async () => {
      try {
        setIsLoadingWellen(true);
        const fetchedWellen = await wellenService.getAllWellen();
        setWellenList(fetchedWellen);
      } catch (error) {
        console.error('Error loading wellen:', error);
      } finally {
        setIsLoadingWellen(false);
      }
    };
    loadWellen();
  }, []);

  // Handle waveIdToEdit from dashboard
  useEffect(() => {
    if (waveIdToEdit && wellenList.length > 0) {
      const waveToEdit = wellenList.find(w => w.id === waveIdToEdit);
      if (waveToEdit) {
        // Use the same complete loader as editing from the list, including nested product IDs.
        handleEditWelle(waveToEdit);
        // Clear the waveIdToEdit
        if (onClearWaveIdToEdit) {
          onClearWaveIdToEdit();
        }
      }
    }
  }, [waveIdToEdit, wellenList]);

  // Load products from products table (displays, palettes, schutten, standard)
  useEffect(() => {
    const loadProducts = async () => {
      try {
        const products = (await getAllProducts()).filter(p => p.isActive !== false);
        setProductDisplays(products.filter(p => p.productType === 'display'));
        setProductPalettes(products.filter(p => p.productType === 'palette'));
        setProductSchuetten(products.filter(p => p.productType === 'schuette'));
        setProductStandard(products.filter(p => p.productType === 'standard'));
      } catch (error) {
        console.error('Error loading products:', error);
      }
    };
    if (canWrite) void loadProducts();
  }, [canWrite]);

  const [selectedWelle, setSelectedWelle] = useState<Welle | null>(null);
  const [editingWelle, setEditingWelle] = useState<Welle | null>(null);
  const [duplicatingWelle, setDuplicatingWelle] = useState<Welle | null>(null);
  const [isPastItemsModalOpen, setIsPastItemsModalOpen] = useState<boolean>(false);
  const [pastItemType, setPastItemType] = useState<'display' | 'kartonware' | 'palette' | 'schuette' | 'einzelprodukt' | null>(null);
  const [pastItemSearch, setPastItemSearch] = useState('');
  const [currentStep, setCurrentStep] = useState(1);
  const [selectedTypes, setSelectedTypes] = useState<('display' | 'kartonware' | 'palette' | 'schuette' | 'einzelprodukt')[]>([]);
  const [productDisplays, setProductDisplays] = useState<Product[]>([]);
  const [productPalettes, setProductPalettes] = useState<Product[]>([]);
  const [productSchuetten, setProductSchuetten] = useState<Product[]>([]);
  const [productStandard, setProductStandard] = useState<Product[]>([]);
  
  // Wave details
  const [waveName, setWaveName] = useState('');
  const [waveImagePreview, setWaveImagePreview] = useState<string | null>(null);
  const [waveImageFile, setWaveImageFile] = useState<File | null>(null);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [goalType, setGoalType] = useState<'percentage' | 'value'>('percentage');
  const [goalPercentage, setGoalPercentage] = useState('');
  const [goalValue, setGoalValue] = useState('');
  const [assignedMarketIds, setAssignedMarketIds] = useState<string[]>([]);
  const [isMarketSelectorOpen, setIsMarketSelectorOpen] = useState(false);
  
  // Display items
  const [displays, setDisplays] = useState<DisplayItem[]>([]);
  
  // Kartonware items
  const [kartonwareItems, setKartonwareItems] = useState<KartonwareItem[]>([]);
  
  // Palette items
  const [paletteItems, setPaletteItems] = useState<PaletteItem[]>([]);
  
  // Schütte items
  const [schutteItems, setSchutteItems] = useState<SchutteItem[]>([]);
  
  // Einzelprodukt items
  const [einzelprodukte, setEinzelprodukte] = useState<EinzelproduktItem[]>([]);
  
  // KW + Days
  const [kwDays, setKwDays] = useState<KWDay[]>([]);
  const [kwRangeFrom, setKwRangeFrom] = useState('');
  const [kwRangeTo, setKwRangeTo] = useState('');
  
  // Foto Welle
  const [fotoEnabled, setFotoEnabled] = useState(false);
  const [fotoHeader, setFotoHeader] = useState('');
  const [fotoDescription, setFotoDescription] = useState('');
  const [fotoTags, setFotoTags] = useState<{ name: string; type: 'fixed' | 'optional' }[]>([]);
  const [newFixedTag, setNewFixedTag] = useState('');
  const [newOptionalTag, setNewOptionalTag] = useState('');
  const [isFotoOnly, setIsFotoOnly] = useState(false);
  const [noLimitWelle, setNoLimitWelle] = useState(false);
  
  // Saving state
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);
  const [catalogSelection, setCatalogSelection] = useState<{ type: CatalogItemType; id?: string } | null>(null);
  const [catalogManager, setCatalogManager] = useState(false);
  const closeCatalogSelection = useCallback(() => setCatalogSelection(null), []);
  const closeCatalogManager = useCallback(() => setCatalogManager(false), []);
  const [quarterEntries, setQuarterEntries] = useState<CatalogEntry[]>([]);
  // Articles picked from another quarter's list for an existing position of an older wave.
  const [pickedEntries, setPickedEntries] = useState<CatalogEntry[]>([]);
  const findEntry = (key: string | null | undefined, type: CatalogItemType) =>
    quarterEntries.find(e => e.catalog_key === key && e.item_type === type) || pickedEntries.find(e => e.catalog_key === key && e.item_type === type);
  const savedPositions = (type: CatalogItemType) => (type === 'display' ? editingWelle?.displays : type === 'kartonware' ? editingWelle?.kartonwareItems : editingWelle?.einzelproduktItems) || [];
  const isSavedPosition = (type: CatalogItemType, id?: string) => !!id && savedPositions(type).some(item => item.id === id);
  const waveStartQuarter = () => {
    const match = /^(\d{4})-(\d{2})/.exec(editingWelle?.startDate || '');
    return match ? { year: Number(match[1]), quarter: Math.ceil(Number(match[2]) / 3) } : null;
  };
  const reloadCatalog = () => quarterCatalogService.list().then(r => setQuarterEntries(r.items));
  useEffect(() => { if (canWrite) void reloadCatalog().catch(() => setQuarterEntries([])); }, [canWrite]);
  const selectCatalogItem = (entry: CatalogEntry, selection = catalogSelection) => {
    if (!selection) return;
    const meta = { catalogKey: entry.catalog_key, artikelNr: entry.artikel_nr, catalogVeSize: entry.units_per_ve,
      catalogOrderPrice: Number(entry.price_per_order), itemValue: String(Number(entry.price_per_order) / (entry.item_type === 'einzelprodukt' ? entry.units_per_ve : 1)) };
    const build = (items: DisplayItem[]): DisplayItem[] => {
      const previous = items.find(item => item.id === selection.id);
      // The label (with its date) stays when the row keeps its article, or when a legacy row
      // without any article number gets its first one. Picking another article uses its name.
      const keepsLabel = !!previous?.name.trim() && (previous.catalogKey === entry.catalog_key
        || (!previous.catalogKey && (!previous.artikelNr?.trim() || previous.artikelNr.trim() === entry.artikel_nr)));
      const item = { ...previous, id: previous?.id || crypto.randomUUID(), name: keepsLabel ? previous!.name : entry.name, targetNumber: previous?.targetNumber || '', picture: previous?.picture || null,
        ...meta, ve: String(entry.units_per_ve) };
      return previous ? items.map(old => old.id === previous.id ? item : old) : [...items, item];
    };
    if (entry.item_type === 'display') setDisplays(build);
    else if (entry.item_type === 'kartonware') setKartonwareItems(build);
    else setEinzelprodukte(build);
    if (!quarterEntries.some(e => e.catalog_key === entry.catalog_key && e.item_type === entry.item_type)) {
      setPickedEntries(prev => [...prev.filter(e => e.catalog_key !== entry.catalog_key || e.item_type !== entry.item_type), entry]);
    }
    setCatalogSelection(null);
  };
  const descriptionHint = (item: DisplayItem, type: CatalogItemType) => {
    const entry = findEntry(item.catalogKey, type);
    return <div className={styles.fieldHint}>
      {item.catalogKey && !item.name.trim() && <p role="alert">Bitte eine Artikelbeschreibung angeben. Die Position wird nicht automatisch entfernt.</p>}
      {item.catalogKey ? <>
        {entry && <p>Katalogartikel: {entry.name}</p>}
        <p>Beschreibung und Datum frei ergänzen, z. B. „13.02./16.02. – Aktion“. Der Datumszusatz ändert das Preisquartal nicht.</p>
        {editingWelle && <p>Textänderungen erscheinen auch bei bisherigen Buchungen dieser Position. Deren gespeicherte Preise bleiben erhalten.</p>}
      </> : <p>Bitte zuerst einen Katalogartikel zuordnen, um Beschreibung und Datum zu ergänzen.</p>}
    </div>;
  };
  const editorPrice = (item: DisplayItem, type: CatalogItemType) => {
    if (!item.catalogKey) return item.itemValue || '';
    const entry = findEntry(item.catalogKey, type);
    if (entry) return String(Number(entry.price_per_order) / (type === 'einzelprodukt' ? entry.units_per_ve : 1));
    return item.catalogOrderPrice != null && (type !== 'einzelprodukt' || item.catalogVeSize)
      ? String(Number(item.catalogOrderPrice) / (type === 'einzelprodukt' ? Number(item.catalogVeSize) : 1)) : '';
  };
  const priceHint = (item: DisplayItem & { ve?: string | number | null }, type: CatalogItemType) => {
    const entry = legacyCatalogEntry(item, type, quarterEntries);
    const otherType = quarterEntries.find(e => e.artikel_nr === item.artikelNr?.trim() && e.item_type !== type)?.item_type;
    const typeNames = { display: 'Display', kartonware: 'Kartonware', einzelprodukt: 'Einzelprodukt' };
    return <div className={styles.fieldHint}>
      <p>Preise kommen aus der freigegebenen Quartalsliste. Bekommt eine Position mit Buchungen erstmals eine Artikelnummer, erhalten ihre Buchungen ohne Preis beim Speichern den Preis aus der Liste ihres Buchungsquartals. Bereits eingetragene Preise bleiben unverändert.</p>
      {entry ? <button type="button" className={styles.addItemButton} onClick={() => selectCatalogItem(entry, { type, id: item.id })}>Quartalspreis für Art.-Nr. {entry.artikel_nr} zuordnen</button>
        : !item.catalogKey && item.artikelNr ? <p>{otherType
          ? `Art.-Nr. ${item.artikelNr} ist im Quartalskatalog als ${typeNames[otherType]} geführt, in dieser Welle als ${typeNames[type]}. Bitte die Artikelzuordnung prüfen.`
          : `Für Art.-Nr. ${item.artikelNr} ist kein eindeutiger Quartalspreis mit passender VE geladen. Bitte die Preisquelle prüfen.`}</p> : null}
    </div>;
  };

  // Auto-populate all products when noLimitWelle is ON and user steps into a product step
  useEffect(() => {
    if (!noLimitWelle || !isCreateWelleModalOpen) return;
    const typeForStep = getTypeForStep(currentStep);
    const catalogItems = (type: CatalogItemType) => quarterEntries.filter(e => e.item_type === type).map(e => ({
      id: crypto.randomUUID(), name: e.name, targetNumber: '1', picture: null,
      catalogKey: e.catalog_key, artikelNr: e.artikel_nr, catalogVeSize: e.units_per_ve, catalogOrderPrice: Number(e.price_per_order),
      itemValue: String(Number(e.price_per_order) / (type === 'einzelprodukt' ? e.units_per_ve : 1)), ve: String(e.units_per_ve),
    }));
    if (typeForStep === 'display' && displays.length === 0) setDisplays(catalogItems('display'));
    if (typeForStep === 'palette' && paletteItems.length === 0 && productPalettes.length > 0) {
      setPaletteItems(productPalettes.map((p, i) => ({
        id: `auto-palette-${Date.now()}-${i}`,
        name: p.name,
        size: p.weight || '',
        picture: null,
        products: p.paletteProducts?.map((pp, j) => ({
          id: `auto-pp-${Date.now()}-${i}-${j}`,
          name: pp.name,
          value: pp.value?.toString() || '',
          ve: pp.ve?.toString() || '',
          ean: pp.ean || ''
        })) || [{ id: `auto-pp-empty-${Date.now()}-${i}`, name: '', value: '', ve: '', ean: '' }]
      })));
    }
    if (typeForStep === 'schuette' && schutteItems.length === 0 && productSchuetten.length > 0) {
      setSchutteItems(productSchuetten.map((p, i) => ({
        id: `auto-schutte-${Date.now()}-${i}`,
        name: p.name,
        size: p.weight || '',
        picture: null,
        products: p.paletteProducts?.map((pp, j) => ({
          id: `auto-sp-${Date.now()}-${i}-${j}`,
          name: pp.name,
          value: pp.value?.toString() || '',
          ve: pp.ve?.toString() || '',
          ean: pp.ean || ''
        })) || [{ id: `auto-sp-empty-${Date.now()}-${i}`, name: '', value: '', ve: '', ean: '' }]
      })));
    }
    if (typeForStep === 'einzelprodukt' && einzelprodukte.length === 0) setEinzelprodukte(catalogItems('einzelprodukt'));
    if (typeForStep === 'kartonware' && kartonwareItems.length === 0) setKartonwareItems(catalogItems('kartonware'));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep, noLimitWelle, isCreateWelleModalOpen, quarterEntries]);

  const handleToggleType = (type: 'display' | 'kartonware' | 'palette' | 'schuette' | 'einzelprodukt') => {
    // Deselect foto-only when a product type is selected
    if (isFotoOnly) {
      setIsFotoOnly(false);
    }
    setSelectedTypes(prev => {
      if (prev.includes(type)) {
        return prev.filter(t => t !== type);
      } else {
        return [...prev, type];
      }
    });
  };

  const handleToggleFotoOnly = () => {
    if (isFotoOnly) {
      // Deselect foto-only
      setIsFotoOnly(false);
      setFotoEnabled(false);
    } else {
      // Select foto-only: clear all product types
      setIsFotoOnly(true);
      setSelectedTypes([]);
      setFotoEnabled(true);
    }
  };

  const handleNext = () => {
    if (currentStep === 1 && selectedTypes.length === 0 && !isFotoOnly && !noLimitWelle) return;
    if (isEinzelproduktStepInvalid()) return;
    // For noLimitWelle, auto-select all product types when advancing from step 1
    if (noLimitWelle && currentStep === 1 && selectedTypes.length === 0) {
      setSelectedTypes(['display', 'kartonware', 'palette', 'schuette', 'einzelprodukt']);
    }
    setCurrentStep(prev => prev + 1);
  };

  const handleBack = () => {
    setCurrentStep(prev => prev - 1);
  };

  const handleWaveImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setWaveImagePreview(URL.createObjectURL(file));
      setWaveImageFile(file);
    }
  };

  const addDisplay = () => setCatalogSelection({ type: 'display' });

  const removeDisplay = (id: string) => {
    setDisplays(prev => prev.filter(d => d.id !== id));
  };

  const updateDisplay = (id: string, field: keyof DisplayItem, value: any) => {
    setDisplays(prev => prev.map(d => d.id === id ? { ...d, [field]: value } : d));
  };

  const addKartonware = () => setCatalogSelection({ type: 'kartonware' });

  const removeKartonware = (id: string) => {
    setKartonwareItems(prev => prev.filter(k => k.id !== id));
  };

  const updateKartonware = (id: string, field: keyof KartonwareItem, value: any) => {
    setKartonwareItems(prev => prev.map(k => k.id === id ? { ...k, [field]: value } : k));
  };

  // Palette management functions
  const addPalette = () => {
    setPaletteItems(prev => [...prev, {
      id: `palette-${Date.now()}`,
      name: '',
      size: '',
      picture: null,
      products: [{ id: `product-${Date.now()}`, name: '', value: '', ve: '', ean: '' }]
    }]);
  };

  const removePalette = (id: string) => {
    setPaletteItems(prev => prev.filter(p => p.id !== id));
  };

  const updatePalette = (id: string, field: 'name' | 'size' | 'picture', value: any) => {
    setPaletteItems(prev => prev.map(p => p.id === id ? { ...p, [field]: value } : p));
  };

  const addPaletteProduct = (paletteId: string) => {
    setPaletteItems(prev => prev.map(p => {
      if (p.id === paletteId) {
        return {
          ...p,
          products: [...p.products, { id: `product-${Date.now()}`, name: '', value: '', ve: '', ean: '' }]
        };
      }
      return p;
    }));
  };

  const removePaletteProduct = (paletteId: string, productId: string) => {
    setPaletteItems(prev => prev.map(p => {
      if (p.id === paletteId && p.products.length > 1) {
        return {
          ...p,
          products: p.products.filter(pr => pr.id !== productId)
        };
      }
      return p;
    }));
  };

  const updatePaletteProduct = (paletteId: string, productId: string, field: keyof PaletteProductItem, value: string) => {
    setPaletteItems(prev => prev.map(p => {
      if (p.id === paletteId) {
        return {
          ...p,
          products: p.products.map(pr => pr.id === productId ? { ...pr, [field]: value } : pr)
        };
      }
      return p;
    }));
  };

  // Schütte management functions
  const addSchutte = () => {
    setSchutteItems(prev => [...prev, {
      id: `schutte-${Date.now()}`,
      name: '',
      size: '',
      picture: null,
      products: [{ id: `product-${Date.now()}`, name: '', value: '', ve: '', ean: '' }]
    }]);
  };

  const removeSchutte = (id: string) => {
    setSchutteItems(prev => prev.filter(s => s.id !== id));
  };

  const updateSchutte = (id: string, field: 'name' | 'size' | 'picture', value: any) => {
    setSchutteItems(prev => prev.map(s => s.id === id ? { ...s, [field]: value } : s));
  };

  const addSchutteProduct = (schutteId: string) => {
    setSchutteItems(prev => prev.map(s => {
      if (s.id === schutteId) {
        return {
          ...s,
          products: [...s.products, { id: `product-${Date.now()}`, name: '', value: '', ve: '', ean: '' }]
        };
      }
      return s;
    }));
  };

  const removeSchutteProduct = (schutteId: string, productId: string) => {
    setSchutteItems(prev => prev.map(s => {
      if (s.id === schutteId && s.products.length > 1) {
        return {
          ...s,
          products: s.products.filter(pr => pr.id !== productId)
        };
      }
      return s;
    }));
  };

  const updateSchutteProduct = (schutteId: string, productId: string, field: keyof PaletteProductItem, value: string) => {
    setSchutteItems(prev => prev.map(s => {
      if (s.id === schutteId) {
        return {
          ...s,
          products: s.products.map(pr => pr.id === productId ? { ...pr, [field]: value } : pr)
        };
      }
      return s;
    }));
  };

  // Einzelprodukt management functions
  const addEinzelprodukt = () => setCatalogSelection({ type: 'einzelprodukt' });

  const removeEinzelprodukt = (id: string) => {
    setEinzelprodukte(prev => prev.filter(e => e.id !== id));
  };

  const updateEinzelprodukt = (id: string, field: keyof EinzelproduktItem, value: any) => {
    setEinzelprodukte(prev => prev.map(e => e.id === id ? { ...e, [field]: value } : e));
  };

  const hasInvalidLinkedLabel = (items: Array<{ name: string; catalogKey?: string | null }>) =>
    items.some(item => item.catalogKey && (!item.name.trim() || [...item.name.trim()].length > 255));
  const isDescriptionStepInvalid = () => {
    const type = getTypeForStep(currentStep);
    return type === 'display' ? hasInvalidLinkedLabel(displays)
      : type === 'kartonware' ? hasInvalidLinkedLabel(kartonwareItems)
      : type === 'einzelprodukt' ? hasInvalidLinkedLabel(einzelprodukte) : false;
  };

  const hasPositiveTargetOrValue = (item: { targetNumber: string; itemValue?: string }): boolean => {
    if (goalType === 'value') {
      return parseInt(item.targetNumber, 10) > 0 || (item.itemValue ? parseFloat(item.itemValue) > 0 : false);
    }
    return parseInt(item.targetNumber, 10) > 0;
  };

  const hasEinzelproduktInput = (item: EinzelproduktItem): boolean =>
    Boolean(
      item.name.trim() ||
      item.artikelNr?.trim() ||
      item.ve?.trim() ||
      parseInt(item.targetNumber, 10) > 0 ||
      (item.itemValue && parseFloat(item.itemValue) > 0)
    );

  const isEinzelproduktComplete = (item: EinzelproduktItem): boolean =>
    Boolean(
      item.name.trim() &&
      item.artikelNr?.trim() &&
      item.ve?.trim() &&
      hasPositiveTargetOrValue(item)
    );

  const hasValidEinzelprodukt = (): boolean => einzelprodukte.some(isEinzelproduktComplete);
  const hasInvalidEinzelprodukt = (): boolean =>
    einzelprodukte.some(item => hasEinzelproduktInput(item) && !isEinzelproduktComplete(item));
  const isEinzelproduktStepInvalid = (): boolean =>
    getTypeForStep(currentStep) === 'einzelprodukt' && (!hasValidEinzelprodukt() || hasInvalidEinzelprodukt());

  const addKWDay = () => {
    setKwDays(prev => [...prev, {
      kw: '',
      days: [],
    }]);
  };

  const removeKWDay = (index: number) => {
    setKwDays(prev => prev.filter((_, i) => i !== index));
  };

  const updateKWDay = (index: number, field: 'kw' | 'days', value: any) => {
    setKwDays(prev => prev.map((item, i) => i === index ? { ...item, [field]: value } : item));
  };

  const dayOrder: Array<'MO' | 'DI' | 'MI' | 'DO' | 'FR'> = ['MO', 'DI', 'MI', 'DO', 'FR'];
  const dayIndexToCode: Record<number, 'MO' | 'DI' | 'MI' | 'DO' | 'FR'> = {
    1: 'MO',
    2: 'DI',
    3: 'MI',
    4: 'DO',
    5: 'FR',
  };

  const getIsoWeekInfo = (date: Date): { week: number; year: number } => {
    const target = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = target.getUTCDay() || 7;
    target.setUTCDate(target.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
    const week = Math.ceil((((target.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
    return { week, year: target.getUTCFullYear() };
  };

  const generateKWDaysFromRange = () => {
    if (!kwRangeFrom || !kwRangeTo) {
      alert('Bitte "Von" und "Bis" auswählen.');
      return;
    }

    const start = new Date(`${kwRangeFrom}T00:00:00`);
    const end = new Date(`${kwRangeTo}T00:00:00`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      alert('Ungültige Datumseingabe.');
      return;
    }
    if (start > end) {
      alert('"Von" darf nicht nach "Bis" liegen.');
      return;
    }

    const byWeek = new Map<string, { year: number; week: number; days: Set<string> }>();
    const cursor = new Date(start);
    while (cursor <= end) {
      const weekday = cursor.getDay();
      if (weekday >= 1 && weekday <= 5) {
        const { week, year } = getIsoWeekInfo(cursor);
        const key = `${year}-${String(week).padStart(2, '0')}`;
        if (!byWeek.has(key)) {
          byWeek.set(key, { year, week, days: new Set<string>() });
        }
        const dayCode = dayIndexToCode[weekday];
        if (dayCode) {
          byWeek.get(key)!.days.add(dayCode);
        }
      }
      cursor.setDate(cursor.getDate() + 1);
    }

    const generated = Array.from(byWeek.values())
      .sort((a, b) => (a.year - b.year) || (a.week - b.week))
      .map((entry) => ({
        kw: `KW${String(entry.week).padStart(2, '0')}`,
        days: dayOrder.filter((day) => entry.days.has(day)),
      }));

    if (generated.length === 0) {
      alert('In dieser Zeitspanne wurden keine Werktage gefunden.');
      return;
    }

    setKwDays((prev) => {
      const merged = new Map<string, Set<string>>();
      prev.forEach((item) => {
        const existingDays = new Set<string>((item.days || []).filter(Boolean));
        merged.set(item.kw.trim(), existingDays);
      });
      generated.forEach((item) => {
        const key = item.kw.trim();
        const existing = merged.get(key) || new Set<string>();
        item.days.forEach((day) => existing.add(day));
        merged.set(key, existing);
      });
      return Array.from(merged.entries()).map(([kw, daySet]) => ({
        kw,
        days: dayOrder.filter((day) => daySet.has(day)),
      }));
    });
  };

  const toggleDay = (kwIndex: number, day: string) => {
    setKwDays(prev => prev.map((item, i) => {
      if (i === kwIndex) {
        const days = item.days.includes(day) 
          ? item.days.filter(d => d !== day)
          : [...item.days, day];
        return { ...item, days };
      }
      return item;
    }));
  };

  const handleCreateWelle = async () => {
    if (savingRef.current) return;
    if (hasInvalidLinkedLabel([...displays, ...kartonwareItems, ...einzelprodukte])) {
      alert('Bitte bei jeder Katalogposition eine Artikelbeschreibung mit 1 bis 255 Zeichen angeben.');
      return;
    }

    if (!isFotoOnly && selectedTypes.includes('einzelprodukt') && (!hasValidEinzelprodukt() || hasInvalidEinzelprodukt())) {
      alert('Bitte bei jedem Einzelprodukt Produktname, Artikelnummer, VE und Ziel ausfüllen.');
      return;
    }

    // Guard against saving when loaded assignments are already truncated.
    const assignmentSource = editingWelle || duplicatingWelle;
    if (assignmentSource && typeof assignmentSource.assignedMarketCount === 'number') {
      const loadedAssignmentLength = assignmentSource.assignedMarketIds?.length || 0;
      if (loadedAssignmentLength !== assignmentSource.assignedMarketCount) {
        alert(
          `Marktzuteilung unvollständig geladen (${loadedAssignmentLength}/${assignmentSource.assignedMarketCount}). ` +
          'Bitte Seite neu laden und erneut versuchen, damit keine Märkte überschrieben werden.'
        );
        return;
      }
    }

    // Positions of the saved wave that get an article number for the first time. Their
    // bookings are priced from their booking quarter on save, so the admin confirms it.
    const newlyLinked = (type: CatalogItemType, items: Array<WaveCatalogMeta & { id: string; name: string }>) => items
      .filter(item => item.catalogKey && savedPositions(type).some(saved => saved.id === item.id && !saved.catalogKey))
      .map(item => `• ${item.name} (Art.-Nr. ${item.artikelNr})`);
    const firstLinks = editingWelle ? [...newlyLinked('display', displays), ...newlyLinked('kartonware', kartonwareItems), ...newlyLinked('einzelprodukt', einzelprodukte)] : [];
    if (firstLinks.length && !window.confirm(`Diese Positionen bekommen erstmals eine Artikelnummer:\n${firstLinks.join('\n')}\n\n`
      + 'Ihre bisherigen Buchungen ohne Preis bekommen beim Speichern den Preis aus der Quartalsliste ihres Buchungsquartals. '
      + 'Bereits eingetragene Preise, Mengen und Buchungsdaten bleiben unverändert. Jede Preisänderung wird protokolliert.\n\nJetzt speichern?')) return;

    savingRef.current = true;
    setIsSaving(true);
    let wasCreated = false;
    let saveSummary = '';
    
    try {
      // Upload wave image if a new file was selected
      let imageUrl: string | null = waveImagePreview;
      if (waveImageFile) {
        const uploadedUrl = await uploadImageToStorage(waveImageFile, 'wellen');
        if (uploadedUrl) {
          imageUrl = uploadedUrl;
        }
      }
      // Keep existing image URL if it's already a valid URL (not a blob)
      if (imageUrl && imageUrl.startsWith('blob:')) {
        imageUrl = null; // Don't save blob URLs
      }

      // Upload display images - for value-based: require name AND (targetNumber > 0 OR itemValue > 0)
      // For percentage-based: require name AND targetNumber > 0
      const validDisplays = displays.filter(d => {
        if (!d.name.trim()) return false;
        if (goalType === 'value') {
          // Value-based: either targetNumber or itemValue must be set
          return parseInt(d.targetNumber) > 0 || (d.itemValue && parseFloat(d.itemValue) > 0);
        }
        return parseInt(d.targetNumber) > 0;
      });
      const processedDisplays = await Promise.all(validDisplays.map(async (d) => {
        let pictureUrl: string | null = d.pictureUrl || null;
        if (d.picture) {
          pictureUrl = await uploadImageToStorage(d.picture, 'displays');
        }
        // For value-based waves, default targetNumber to 1 if not set (DB requires > 0)
        const targetNum = parseInt(d.targetNumber) > 0 ? parseInt(d.targetNumber) : 1;
        return {
          id: d.id,
          ...copyCatalogMeta(d),
          name: d.name,
          targetNumber: targetNum,
          picture: pictureUrl,
          itemValue: d.itemValue ? parseFloat(d.itemValue) : null
        };
      }));

      // Upload kartonware images - same logic as displays
      const validKartonware = kartonwareItems.filter(k => {
        if (!k.name.trim()) return false;
        if (goalType === 'value') {
          return parseInt(k.targetNumber) > 0 || (k.itemValue && parseFloat(k.itemValue) > 0);
        }
        return parseInt(k.targetNumber) > 0;
      });
      const processedKartonware = await Promise.all(validKartonware.map(async (k) => {
        let pictureUrl: string | null = k.pictureUrl || null;
        if (k.picture) {
          pictureUrl = await uploadImageToStorage(k.picture, 'kartonware');
        }
        const targetNum = parseInt(k.targetNumber) > 0 ? parseInt(k.targetNumber) : 1;
        return {
          id: k.id,
          ...copyCatalogMeta(k),
          name: k.name,
          targetNumber: targetNum,
          picture: pictureUrl,
          itemValue: k.itemValue ? parseFloat(k.itemValue) : null
        };
      }));

      // Process palette items - filter out empty palettes
      // IMPORTANT: Include id for existing items to preserve them on update
      const validPalettes = paletteItems.filter(p => p.name.trim() && p.products.length > 0);
      const processedPalettes = await Promise.all(validPalettes.map(async (p) => {
        let pictureUrl: string | null = p.pictureUrl || null;
        if (p.picture) {
          pictureUrl = await uploadImageToStorage(p.picture, 'palettes');
        }
        // Only include id if it's a real database UUID (not a temp frontend id like "palette-123")
        const isRealId = p.id && !p.id.startsWith('palette-') && !p.id.startsWith('product-');
        return {
          ...(isRealId ? { id: p.id } : {}),
          name: p.name,
          size: p.size || null,
          picture: pictureUrl,
          products: p.products.filter(prod => prod.name.trim()).map(prod => {
            const isProdRealId = prod.id && !prod.id.startsWith('product-');
            return {
              ...(isProdRealId ? { id: prod.id } : {}),
              name: prod.name,
              value: prod.value,
              ve: prod.ve,
              ean: prod.ean
            };
          })
        };
      }));

      // Process schuette items - filter out empty schütten
      // IMPORTANT: Include id for existing items to preserve them on update
      const validSchuetten = schutteItems.filter(s => s.name.trim() && s.products.length > 0);
      const processedSchuetten = await Promise.all(validSchuetten.map(async (s) => {
        let pictureUrl: string | null = s.pictureUrl || null;
        if (s.picture) {
          pictureUrl = await uploadImageToStorage(s.picture, 'schuetten');
        }
        // Only include id if it's a real database UUID (not a temp frontend id like "schutte-123")
        const isRealId = s.id && !s.id.startsWith('schutte-') && !s.id.startsWith('product-');
        return {
          ...(isRealId ? { id: s.id } : {}),
          name: s.name,
          size: s.size || null,
          picture: pictureUrl,
          products: s.products.filter(prod => prod.name.trim()).map(prod => {
            const isProdRealId = prod.id && !prod.id.startsWith('product-');
            return {
              ...(isProdRealId ? { id: prod.id } : {}),
              name: prod.name,
              value: prod.value,
              ve: prod.ve,
              ean: prod.ean
            };
          })
        };
      }));

      // Process einzelprodukt items - same logic as displays/kartonware
      const validEinzelprodukte = einzelprodukte.filter(isEinzelproduktComplete);
      const processedEinzelprodukte = await Promise.all(validEinzelprodukte.map(async (e) => {
        let pictureUrl: string | null = e.pictureUrl || null;
        if (e.picture) {
          pictureUrl = await uploadImageToStorage(e.picture, 'einzelprodukte');
        }
        const targetNum = parseInt(e.targetNumber) > 0 ? parseInt(e.targetNumber) : 1;
        return {
          id: e.id,
          ...copyCatalogMeta(e),
          name: e.name,
          targetNumber: targetNum,
          picture: pictureUrl,
          itemValue: e.itemValue ? parseFloat(e.itemValue) : null,
          artikelNr: e.artikelNr || null,
          ve: e.ve || null
        };
      }));

      const welleData = {
        name: waveName,
        image: imageUrl,
        startDate,
        endDate,
        types: isFotoOnly ? [] : selectedTypes,
        goalType: isFotoOnly ? 'percentage' as const : (noLimitWelle ? 'percentage' as const : goalType),
        goalPercentage: isFotoOnly ? 100 : (noLimitWelle ? null : (goalType === 'percentage' ? parseFloat(goalPercentage) : null)),
        goalValue: isFotoOnly ? null : (noLimitWelle ? null : (goalType === 'value' ? parseFloat(goalValue) : null)),
        displays: isFotoOnly ? [] : processedDisplays,
        kartonwareItems: isFotoOnly ? [] : processedKartonware,
        paletteItems: isFotoOnly ? [] : processedPalettes,
        schutteItems: isFotoOnly ? [] : processedSchuetten,
        einzelproduktItems: isFotoOnly ? [] : processedEinzelprodukte,
        kwDays: kwDays.map(kw => ({
          kw: kw.kw,
          days: kw.days
        })),
        assignedMarketIds,
        fotoEnabled: isFotoOnly ? true : fotoEnabled,
        fotoHeader: (isFotoOnly || fotoEnabled) ? fotoHeader : null,
        fotoDescription: (isFotoOnly || fotoEnabled) ? fotoDescription : null,
        fotoTags: (isFotoOnly || fotoEnabled) ? fotoTags : [],
        fotoOnly: isFotoOnly,
        noLimitWelle: noLimitWelle
      };

      if (editingWelle) {
        // Update existing welle
        const result = await wellenService.updateWelle(editingWelle.id, welleData);
        saveSummary = describeCatalogSave(result.catalog);

      } else {
        // Create new welle
        await wellenService.createWelle(welleData);
        wasCreated = true;
      }

      // Close after a confirmed save so a failed list refresh cannot resubmit it.
      handleClose();
      if (saveSummary) alert(`Welle gespeichert.\n\n${saveSummary}`);
      const fetchedWellen = await wellenService.getAllWellen();
      setWellenList(fetchedWellen);
    } catch (error) {
      console.error('Error saving welle:', error);
      alert(wasCreated
        ? 'Die Welle wurde gespeichert. Die Liste konnte nicht aktualisiert werden. Bitte die Seite neu laden.'
        : error instanceof Error ? error.message : 'Fehler beim Speichern der Welle');
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const handleEditWelle = (welle: Welle, mode: 'edit' | 'duplicate' = 'edit') => {
    setEditingWelle(mode === 'edit' ? welle : null);
    setDuplicatingWelle(mode === 'duplicate' ? welle : null);
    if (mode === 'duplicate') welle = createWelleCopy(welle);
    setWaveImageFile(null);
    setWaveName(welle.name);
    setStartDate(welle.startDate);
    setEndDate(welle.endDate);
    setSelectedTypes(welle.types);
    setWaveImagePreview(welle.image);
    setGoalType(welle.goalType);
    setGoalPercentage(welle.goalPercentage?.toString() || '');
    setGoalValue(welle.goalValue?.toString() || '');
    setAssignedMarketIds(welle.assignedMarketIds || []);
    setCurrentStep(2); // Skip type selection when editing
    
    // Load displays
    if (welle.displays) {
      setDisplays(welle.displays.map(d => ({
        id: d.id,
        ...copyCatalogMeta(d),
        name: d.name,
        artikelNr: d.artikelNr,
        targetNumber: (d.targetNumber || 0).toString(),
        picture: null,
        pictureUrl: d.picture,
        itemValue: d.itemValue?.toString()
      })));
    }
    
    // Load kartonware
    if (welle.kartonwareItems) {
      setKartonwareItems(welle.kartonwareItems.map(k => ({
        id: k.id,
        ...copyCatalogMeta(k),
        name: k.name,
        artikelNr: k.artikelNr,
        targetNumber: (k.targetNumber || 0).toString(),
        picture: null,
        pictureUrl: k.picture,
        itemValue: k.itemValue?.toString()
      })));
    }
    
    // Load palettes with real database IDs preserved
    if (welle.paletteItems) {
      setPaletteItems(welle.paletteItems.map(p => ({
        id: p.id, // IMPORTANT: Keep the real database UUID
        name: p.name,
        size: p.size || '',
        picture: null,
        pictureUrl: p.picture,
        products: (p.products || []).map(prod => ({
          id: prod.id, // IMPORTANT: Keep the real database UUID
          name: prod.name,
          value: prod.valuePerVE?.toString() || '',
          ve: prod.ve?.toString() || '',
          ean: prod.ean || ''
        }))
      })));
    }
    
    // Load schütten with real database IDs preserved
    if (welle.schutteItems) {
      setSchutteItems(welle.schutteItems.map(s => ({
        id: s.id, // IMPORTANT: Keep the real database UUID
        name: s.name,
        size: s.size || '',
        picture: null,
        pictureUrl: s.picture,
        products: (s.products || []).map(prod => ({
          id: prod.id, // IMPORTANT: Keep the real database UUID
          name: prod.name,
          value: prod.valuePerVE?.toString() || '',
          ve: prod.ve?.toString() || '',
          ean: prod.ean || ''
        }))
      })));
    }
    
    // Load einzelprodukte
    if (welle.einzelproduktItems) {
      setEinzelprodukte(welle.einzelproduktItems.map(e => ({
        id: e.id,
        ...copyCatalogMeta(e),
        name: e.name,
        targetNumber: (e.targetNumber || 0).toString(),
        picture: null,
        pictureUrl: e.picture,
        itemValue: e.itemValue?.toString(),
        artikelNr: e.artikelNr || '',
        ve: e.ve !== null && e.ve !== undefined ? e.ve.toString() : ''
      })));
    }
    
    // Load KW days
    setKwDays(welle.kwDays || []);
    
    // Load foto settings
    setFotoEnabled(welle.fotoEnabled || false);
    setFotoHeader(welle.fotoHeader || '');
    setFotoDescription(welle.fotoDescription || '');
    setFotoTags((welle.fotoTags || []).map(t => ({ name: t.name, type: t.type })));
    setIsFotoOnly(welle.fotoOnly || false);
    setNoLimitWelle(welle.noLimitWelle || false);
    
    // Open the modal
    onOpenCreateWelleModal();
  };

  const renderWelleActions = (welle: Welle) => (
    <div className={styles.welleActions}>
      <AdminWrite>
        <button type="button" className={styles.welleEditButton}
          title="Welle duplizieren" aria-label={`${welle.name} duplizieren`}
          onClick={event => { event.stopPropagation(); handleEditWelle(welle, 'duplicate'); }}>
          <Copy size={18} weight="bold" />
        </button>
      </AdminWrite>
      <AdminWrite>
        <button type="button" className={styles.welleEditButton}
          title="Welle bearbeiten" aria-label={`${welle.name} bearbeiten`}
          onClick={event => { event.stopPropagation(); handleEditWelle(welle); }}>
          <PencilSimple size={18} weight="bold" />
        </button>
      </AdminWrite>
    </div>
  );

  // Get all past displays/kartonware from past wellen
  const getAllPastDisplays = (): WelleDisplayItem[] => {
    const pastWellen = [...wellenList.filter(w => w.status === 'past' || w.status === 'active'), ...archivedWaveList];
    return pastWellen.flatMap(w => w.displays || []);
  };

  const getAllPastKartonware = (): WelleKartonwareItem[] => {
    const pastWellen = [...wellenList.filter(w => w.status === 'past' || w.status === 'active'), ...archivedWaveList];
    return pastWellen.flatMap(w => w.kartonwareItems || []);
  };

  const getAllPastEinzelprodukte = (): WelleEinzelproduktItem[] => {
    const pastWellen = [...wellenList.filter(w => w.status === 'past' || w.status === 'active'), ...archivedWaveList];
    return pastWellen.flatMap(w => w.einzelproduktItems || []);
  };

  const normalizedPastItemSearch = pastItemSearch.trim().toLowerCase();
  const filteredStandardProducts = productStandard.filter((product) =>
    productMatchesSearch(product, normalizedPastItemSearch, [
      product.sku,
      product.weight,
      getProductVeValue(product)
    ])
  );
  const filteredPastEinzelprodukte = getAllPastEinzelprodukte().filter((item) => {
    if (!normalizedPastItemSearch) return true;
    return [item.name, item.artikelNr, item.ve]
      .some((value) => String(value ?? '').toLowerCase().includes(normalizedPastItemSearch));
  });

  const handleOpenPastItems = (type: 'display' | 'kartonware' | 'palette' | 'schuette' | 'einzelprodukt') => {
    if (type === 'display' || type === 'kartonware' || type === 'einzelprodukt') { setCatalogSelection({ type }); return; }
    setPastItemSearch('');
    setPastItemType(type);
    setIsPastItemsModalOpen(true);
  };

  const handleClosePastItems = () => {
    setPastItemSearch('');
    setIsPastItemsModalOpen(false);
    setPastItemType(null);
  };

  const handleSelectPastItem = (item: WelleDisplayItem | WelleKartonwareItem | WelleEinzelproduktItem) => {
    if (pastItemType === 'display') {
      const newDisplay: DisplayItem = {
        id: Date.now().toString(),
        name: item.name,
        targetNumber: '',
        picture: null,
        itemValue: item.itemValue?.toString()
      };
      setDisplays(prev => [...prev, newDisplay]);
    } else if (pastItemType === 'kartonware') {
      const newKartonware: KartonwareItem = {
        id: Date.now().toString(),
        name: item.name,
        targetNumber: '',
        picture: null,
        itemValue: item.itemValue?.toString()
      };
      setKartonwareItems(prev => [...prev, newKartonware]);
    } else if (pastItemType === 'einzelprodukt') {
      const einzelprodukt = item as WelleEinzelproduktItem;
      const newEinzelprodukt: EinzelproduktItem = {
        id: Date.now().toString(),
        name: item.name,
        targetNumber: '1',
        picture: null,
        itemValue: item.itemValue?.toString(),
        artikelNr: einzelprodukt.artikelNr || '',
        ve: einzelprodukt.ve !== null && einzelprodukt.ve !== undefined ? einzelprodukt.ve.toString() : ''
      };
      setEinzelprodukte(prev => [...prev, newEinzelprodukt]);
    }
    handleClosePastItems();
  };

  // Handle selecting a standard product for einzelprodukt (from products table)
  const handleSelectStandardProduct = (product: Product) => {
    const newEinzelprodukt: EinzelproduktItem = {
      id: Date.now().toString(),
      name: product.name,
      targetNumber: '1',
      picture: null,
      itemValue: product.price?.toString(),
      artikelNr: product.artikelNr || '',
      ve: getProductVeValue(product)
    };
    setEinzelprodukte(prev => [...prev, newEinzelprodukt]);
    handleClosePastItems();
  };

  // Handle selecting a product display (from products table)
  const handleSelectProductDisplay = (product: Product) => {
    const newDisplay: DisplayItem = {
      id: Date.now().toString(),
      name: product.name,
      targetNumber: '',
      picture: null,
      itemValue: product.price?.toString()
    };
    setDisplays(prev => [...prev, newDisplay]);
    handleClosePastItems();
  };

  // Handle selecting a palette product (from products table)
  const handleSelectProductPalette = (product: Product) => {
    const newPalette: PaletteItem = {
      id: `palette-${Date.now()}`,
      name: product.name,
      size: product.weight || '',
      picture: null,
      products: product.paletteProducts?.map((p, idx) => ({
        id: `product-${Date.now()}-${idx}`,
        name: p.name,
        value: p.value?.toString() || '',
        ve: p.ve?.toString() || '',
        ean: p.ean || ''
      })) || [{ id: `product-${Date.now()}`, name: '', value: '', ve: '', ean: '' }]
    };
    setPaletteItems(prev => [...prev, newPalette]);
    handleClosePastItems();
  };

  // Handle selecting a schuette product (from products table)
  const handleSelectProductSchuette = (product: Product) => {
    const newSchutte: SchutteItem = {
      id: `schutte-${Date.now()}`,
      name: product.name,
      size: product.weight || '',
      picture: null,
      products: product.paletteProducts?.map((p, idx) => ({
        id: `product-${Date.now()}-${idx}`,
        name: p.name,
        value: p.value?.toString() || '',
        ve: p.ve?.toString() || '',
        ean: p.ean || ''
      })) || [{ id: `product-${Date.now()}`, name: '', value: '', ve: '', ean: '' }]
    };
    setSchutteItems(prev => [...prev, newSchutte]);
    handleClosePastItems();
  };

  const formatDateRange = (start: string, end: string) => {
    const startDate = new Date(start + 'T00:00:00');
    const endDate = new Date(end + 'T00:00:00');
    const options: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short' };
    return `${startDate.toLocaleDateString('de-DE', options)} - ${endDate.toLocaleDateString('de-DE', options)}`;
  };

  const getStatusConfig = (status: Welle['status']) => {
    switch (status) {
      case 'active':
        return {
          label: 'Aktiv',
          color: '#10B981',
          bgColor: 'rgba(16, 185, 129, 0.1)',
          icon: <TrendUp size={16} weight="bold" />
        };
      case 'upcoming':
        return {
          label: 'Bevorstehend',
          color: '#3B82F6',
          bgColor: 'rgba(59, 130, 246, 0.1)',
          icon: <Clock size={16} weight="bold" />
        };
      case 'past':
        return {
          label: 'Abgeschlossen',
          color: '#6B7280',
          bgColor: 'rgba(107, 114, 128, 0.1)',
          icon: <CheckCircleFilled size={16} weight="fill" />
        };
    }
  };

  const handleClose = () => {
    setCurrentStep(1);
    setSelectedTypes([]);
    setWaveName('');
    setWaveImagePreview(null);
    setWaveImageFile(null);
    setStartDate('');
    setEndDate('');
    setGoalType('percentage');
    setGoalPercentage('');
    setGoalValue('');
    setAssignedMarketIds([]);
    setDisplays([]);
    setKartonwareItems([]);
    setPaletteItems([]);
    setSchutteItems([]);
    setEinzelprodukte([]);
    setKwDays([]);
    setFotoEnabled(false);
    setFotoHeader('');
    setFotoDescription('');
    setFotoTags([]);
    setNewFixedTag('');
    setNewOptionalTag('');
    setIsFotoOnly(false);
    setNoLimitWelle(false);
    setEditingWelle(null);
    setDuplicatingWelle(null);
    setSelectedWelle(null);
    onCloseCreateWelleModal();
  };

  const getTotalSteps = () => {
    if (isFotoOnly) return 3; // Type selection + Wave details + KW days
    let steps = 2; // Type selection + Wave details
    if (selectedTypes.includes('display')) steps++;
    if (selectedTypes.includes('kartonware')) steps++;
    if (selectedTypes.includes('palette')) steps++;
    if (selectedTypes.includes('schuette')) steps++;
    if (selectedTypes.includes('einzelprodukt')) steps++;
    steps++; // KW + Days
    return steps;
  };

  const getStepTitle = () => {
    const prefix = duplicatingWelle ? 'Welle duplizieren' : editingWelle ? 'Welle bearbeiten' : 'Neue Welle erstellen';
    if (currentStep === 1) return prefix;
    if (currentStep === 2) {
      if (duplicatingWelle) return 'Welle duplizieren – Details';
      if (isFotoOnly) return editingWelle ? 'Foto-Welle bearbeiten' : 'Foto-Welle Details';
      return editingWelle ? 'Welle bearbeiten - Details' : 'Welle Details';
    }
    
    // Calculate which step shows which type
    const getTypeForStep = (step: number): 'display' | 'kartonware' | 'palette' | 'schuette' | 'einzelprodukt' | 'kw' | null => {
      let currentTypeStep = 3;
      const typeOrder: ('display' | 'kartonware' | 'palette' | 'schuette' | 'einzelprodukt')[] = ['display', 'kartonware', 'palette', 'schuette', 'einzelprodukt'];
      for (const type of typeOrder) {
        if (selectedTypes.includes(type)) {
          if (step === currentTypeStep) return type;
          currentTypeStep++;
        }
      }
      if (step === getTotalSteps()) return 'kw';
      return null;
    };
    
    const typeForStep = getTypeForStep(currentStep);
    if (typeForStep === 'display') return editingWelle ? 'Welle bearbeiten - Displays' : 'Displays hinzufügen';
    if (typeForStep === 'kartonware') return editingWelle ? 'Welle bearbeiten - Kartonware' : 'Kartonware hinzufügen';
    if (typeForStep === 'einzelprodukt') return editingWelle ? 'Welle bearbeiten - Einzelprodukte' : 'Einzelprodukte hinzufügen';
    if (typeForStep === 'palette') return editingWelle ? 'Welle bearbeiten - Paletten' : 'Paletten hinzufügen';
    if (typeForStep === 'schuette') return editingWelle ? 'Welle bearbeiten - Schütten' : 'Schütten hinzufügen';
    return editingWelle ? 'Welle bearbeiten - Verkaufstage' : 'Verkaufstage festlegen';
  };
  
  // Helper function to determine which type is shown at a given step
  const getTypeForStep = (step: number): 'display' | 'kartonware' | 'palette' | 'schuette' | 'einzelprodukt' | null => {
    let currentTypeStep = 3;
    const typeOrder: ('display' | 'kartonware' | 'palette' | 'schuette' | 'einzelprodukt')[] = ['display', 'kartonware', 'palette', 'schuette', 'einzelprodukt'];
    for (const type of typeOrder) {
      if (selectedTypes.includes(type)) {
        if (step === currentTypeStep) return type;
        currentTypeStep++;
      }
    }
    return null;
  };

  const renderPastWelleCard = (welle: Welle) => {
    const statusConfig = getStatusConfig(welle.status);
    return (
      <div 
        key={welle.id} 
        className={`${styles.welleCard} ${styles.welleCardPast}`}
        onClick={() => setSelectedWelle(welle)}
        style={{ cursor: 'pointer' }}
      >
        <div className={styles.welleHeader}>
          <div className={styles.welleStatus} style={{ 
            backgroundColor: statusConfig.bgColor,
            color: statusConfig.color 
          }}>
            {statusConfig.icon}
            <span>{statusConfig.label}</span>
          </div>
          {welle.noLimitWelle && (
            <div className={styles.noLimitBadge}>
              <span>Gesamtliste</span>
            </div>
          )}
          {renderWelleActions(welle)}
        </div>

        <div className={`${styles.welleImage} ${welle.image ? styles.hasImage : ''}`}>
          {welle.image && <img src={welle.image} alt={welle.name} />}
        </div>

        <div className={styles.welleContent}>
          <h3 className={styles.welleName}>{welle.name}</h3>
          
          <div className={styles.welleDateRange}>
            <Calendar size={16} weight="regular" />
            <span>{formatDateRange(welle.startDate, welle.endDate)}</span>
          </div>

          <div className={styles.welleTypes}>
            {welle.types.includes('display') && (
              <div className={styles.welleType}>
                <CheckCircle size={16} weight="fill" />
                <span>{welle.displayCount} Display{welle.displayCount !== 1 ? 's' : ''}</span>
              </div>
            )}
            {welle.types.includes('kartonware') && (
              <div className={styles.welleType}>
                <Package size={16} weight="fill" />
                <span>{welle.kartonwareCount} Kartonware</span>
              </div>
            )}
            {welle.types.includes('palette') && (
              <div className={styles.welleType}>
                <Package size={16} weight="fill" />
                <span>{welle.paletteCount || 0} Palette{(welle.paletteCount || 0) !== 1 ? 'n' : ''}</span>
              </div>
            )}
            {welle.types.includes('schuette') && (
              <div className={styles.welleType}>
                <Package size={16} weight="fill" />
                <span>{welle.schutteCount || 0} Schütte{(welle.schutteCount || 0) !== 1 ? 'n' : ''}</span>
              </div>
            )}
          </div>

          <div className={styles.welleKWDays}>
            {(welle.kwDays || []).map((kw, idx) => (
              <div key={idx} className={styles.kwDayItem}>
                <span className={styles.kwLabel}>{kw.kw}:</span>
                <span className={styles.kwDaysList}>{kw.days.join(', ')}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const activeWellen = wellenList.filter(w => w.status === 'active');
  const upcomingWellen = wellenList.filter(w => w.status === 'upcoming');
  const pastWellen = wellenList.filter(w => w.status === 'past');
  const renderArchiveRow = (archive: DataArchive) => (
    <ArchiveYearSection<Welle[]>
      key={`${archive.id}-${archiveReloadKey}`}
      archive={archive}
      summary={archive.summary?.wellen != null ? `${archive.summary.wellen} Wellen` : undefined}
      load={() => loadArchivedWaves(archive.id)}
      onLoaded={waves => setArchivedWaves(prev => ({ ...prev, [archive.id]: waves }))}
    >
      {waves => waves.length === 0
        ? <p className={styles.archiveEmpty}>Keine Wellen in diesem Archiv.</p>
        : <div className={styles.wellenGrid}>{waves.map(renderPastWelleCard)}</div>}
    </ArchiveYearSection>
  );

  return (
    <div className={styles.vorbestellerPage}>
      <AdminWrite>
        <button type="button" className={styles.addItemButton} onClick={() => setCatalogManager(true)}>Quartalspreise und historische Bewertung</button>
      </AdminWrite>
      {catalogManager && <QuarterCatalogModal onClose={closeCatalogManager} onChanged={() => { void reloadCatalog(); }} />}
      {catalogSelection && <QuarterCatalogModal type={catalogSelection.type} onSelect={selectCatalogItem} onClose={closeCatalogSelection}
        existingPosition={isSavedPosition(catalogSelection.type, catalogSelection.id) ? waveStartQuarter() || undefined : null} />}

      {/* Active Wellen */}
      {activeWellen.length > 0 && (
        <div className={styles.wellenSection}>
          <h2 className={styles.sectionTitle}>Aktive Wellen</h2>
          <div className={styles.wellenGrid}>
            {activeWellen.map(welle => {
              const statusConfig = getStatusConfig(welle.status);
              return (
                <div 
                  key={welle.id} 
                  className={`${styles.welleCard} ${styles.welleCardActive}`}
                  onClick={() => setSelectedWelle(welle)}
                  style={{ cursor: 'pointer' }}
                >
                  <div className={styles.welleHeader}>
                    <div className={styles.welleStatus} style={{ 
                      backgroundColor: statusConfig.bgColor,
                      color: statusConfig.color 
                    }}>
                      {statusConfig.icon}
                      <span>{statusConfig.label}</span>
                    </div>
                    {welle.noLimitWelle && (
                      <div className={styles.noLimitBadge}>
                        <span>Gesamtliste</span>
                      </div>
                    )}
                    {renderWelleActions(welle)}
                  </div>

                  <div className={`${styles.welleImage} ${welle.image ? styles.hasImage : ''}`}>
                    {welle.image && <img src={welle.image} alt={welle.name} />}
                  </div>

                  <div className={styles.welleContent}>
                    <h3 className={styles.welleName}>{welle.name}</h3>
                    
                    <div className={styles.welleDateRange}>
                      <Calendar size={16} weight="regular" />
                      <span>{formatDateRange(welle.startDate, welle.endDate)}</span>
                    </div>

                    <div className={styles.welleTypes}>
                      {welle.types.includes('display') && (
                        <div className={styles.welleType}>
                          <CheckCircle size={16} weight="fill" />
                          <span>{welle.displayCount} Display{welle.displayCount !== 1 ? 's' : ''}</span>
                        </div>
                      )}
                      {welle.types.includes('kartonware') && (
                        <div className={styles.welleType}>
                          <Package size={16} weight="fill" />
                          <span>{welle.kartonwareCount} Kartonware</span>
                        </div>
                      )}
                      {welle.types.includes('palette') && (
                        <div className={styles.welleType}>
                          <Package size={16} weight="fill" />
                          <span>{welle.paletteCount || 0} Palette{(welle.paletteCount || 0) !== 1 ? 'n' : ''}</span>
                        </div>
                      )}
                      {welle.types.includes('schuette') && (
                        <div className={styles.welleType}>
                          <Package size={16} weight="fill" />
                          <span>{welle.schutteCount || 0} Schütte{(welle.schutteCount || 0) !== 1 ? 'n' : ''}</span>
                        </div>
                      )}
                    </div>

                    <div className={styles.welleKWDays}>
                      {(welle.kwDays || []).map((kw, idx) => (
                        <div key={idx} className={styles.kwDayItem}>
                          <span className={styles.kwLabel}>{kw.kw}:</span>
                          <span className={styles.kwDaysList}>{kw.days.join(', ')}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Upcoming Wellen */}
      {upcomingWellen.length > 0 && (
        <div className={styles.wellenSection}>
          <h2 className={styles.sectionTitle}>Bevorstehende Wellen</h2>
          <div className={styles.wellenGrid}>
            {upcomingWellen.map(welle => {
              const statusConfig = getStatusConfig(welle.status);
              return (
                <div 
                  key={welle.id} 
                  className={`${styles.welleCard} ${styles.welleCardUpcoming}`}
                  onClick={() => setSelectedWelle(welle)}
                  style={{ cursor: 'pointer' }}
                >
                  <div className={styles.welleHeader}>
                    <div className={styles.welleStatus} style={{ 
                      backgroundColor: statusConfig.bgColor,
                      color: statusConfig.color 
                    }}>
                      {statusConfig.icon}
                      <span>{statusConfig.label}</span>
                    </div>
                    {welle.noLimitWelle && (
                      <div className={styles.noLimitBadge}>
                        <span>Gesamtliste</span>
                      </div>
                    )}
                    {renderWelleActions(welle)}
                  </div>

                  <div className={`${styles.welleImage} ${welle.image ? styles.hasImage : ''}`}>
                    {welle.image && <img src={welle.image} alt={welle.name} />}
                  </div>

                  <div className={styles.welleContent}>
                    <h3 className={styles.welleName}>{welle.name}</h3>
                    
                    <div className={styles.welleDateRange}>
                      <Calendar size={16} weight="regular" />
                      <span>{formatDateRange(welle.startDate, welle.endDate)}</span>
                    </div>

                    <div className={styles.welleTypes}>
                      {welle.types.includes('display') && (
                        <div className={styles.welleType}>
                          <CheckCircle size={16} weight="fill" />
                          <span>{welle.displayCount} Display{welle.displayCount !== 1 ? 's' : ''}</span>
                        </div>
                      )}
                      {welle.types.includes('kartonware') && (
                        <div className={styles.welleType}>
                          <Package size={16} weight="fill" />
                          <span>{welle.kartonwareCount} Kartonware</span>
                        </div>
                      )}
                      {welle.types.includes('palette') && (
                        <div className={styles.welleType}>
                          <Package size={16} weight="fill" />
                          <span>{welle.paletteCount || 0} Palette{(welle.paletteCount || 0) !== 1 ? 'n' : ''}</span>
                        </div>
                      )}
                      {welle.types.includes('schuette') && (
                        <div className={styles.welleType}>
                          <Package size={16} weight="fill" />
                          <span>{welle.schutteCount || 0} Schütte{(welle.schutteCount || 0) !== 1 ? 'n' : ''}</span>
                        </div>
                      )}
                    </div>

                    <div className={styles.welleKWDays}>
                      {(welle.kwDays || []).map((kw, idx) => (
                        <div key={idx} className={styles.kwDayItem}>
                          <span className={styles.kwLabel}>{kw.kw}:</span>
                          <span className={styles.kwDaysList}>{kw.days.join(', ')}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Past Wellen. Jahresabschluss: each closed year sits between the waves
          where it belongs in time (by end date), loaded per year on demand. */}
      {(pastWellen.length > 0 || archives.length > 0) && (
        <div className={styles.wellenSection}>
          <h2 className={styles.sectionTitle}>Vergangene Wellen</h2>
          <div className={styles.pastTimeline}>
            {splitByArchives(pastWellen, welle => welle.endDate, archives).map(segment => segment.kind === 'archive'
              ? renderArchiveRow(segment.archive)
              : (
                <div key={`waves-${segment.items[0].id}`} className={styles.wellenGrid}>
                  {segment.items.map(renderPastWelleCard)}
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Welle Detail Modal */}
      {selectedWelle && (
        <WelleDetailModal 
          welle={selectedWelle} 
          onClose={() => setSelectedWelle(null)}
          onDelete={async () => {
            setArchivedWaves({});
            setArchiveReloadKey(key => key + 1);
            try {
              const fetchedWellen = await wellenService.getAllWellen();
              setWellenList(fetchedWellen);
            } catch (error) {
              console.error('Error reloading wellen after delete:', error);
            }
          }}
        />
      )}

      {/* Create Welle Modal */}
      {isCreateWelleModalOpen && ReactDOM.createPortal(
        <div className={styles.modalOverlay}>
          <div className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="welle-editor-title">
            <div className={styles.modalHeader}>
              <h3 className={styles.modalTitle} id="welle-editor-title">{getStepTitle()}</h3>
              <button 
                className={styles.modalClose}
                onClick={handleClose}
                disabled={isSaving}
              >
                <X size={20} weight="bold" />
              </button>
            </div>

            <div className={styles.modalContent}>
              {duplicatingWelle && currentStep === 2 && (
                <p className={styles.modalDescription}>
                  Vorlage: {duplicatingWelle.name}. Passe Name, Zeitraum und Preise an.
                  Die Kopie wird erst mit „Welle erstellen“ gespeichert und beginnt ohne Ergebnisse.
                </p>
              )}
              {/* Step Progress Indicator - Hidden on first step */}
              {currentStep > 1 && (
                <div className={styles.progressIndicatorWrapper}>
                  <div className={styles.progressIndicator}>
                    {Array.from({ length: getTotalSteps() }).map((_, index) => (
                      <div 
                        key={index}
                        className={`${styles.progressDot} ${index + 1 <= currentStep ? styles.progressDotActive : ''}`}
                      />
                    ))}
                  </div>
                  {/* Add from Past Button */}
                  {getTypeForStep(currentStep) === 'display' && (
                    <button 
                      className={styles.addFromPastButton}
                      onClick={() => handleOpenPastItems('display')}
                      title="Aus Produktliste hinzufügen"
                    >
                      <Plus size={14} weight="bold" />
                    </button>
                  )}
                  {getTypeForStep(currentStep) === 'kartonware' && (
                    <button 
                      className={styles.addFromPastButton}
                      onClick={() => handleOpenPastItems('kartonware')}
                      title="Aus vergangenen Wellen hinzufügen"
                    >
                      <Plus size={14} weight="bold" />
                    </button>
                  )}
                  {getTypeForStep(currentStep) === 'palette' && (
                    <button 
                      className={styles.addFromPastButton}
                      onClick={() => handleOpenPastItems('palette')}
                      title="Aus Produktliste hinzufügen"
                    >
                      <Plus size={14} weight="bold" />
                    </button>
                  )}
                  {getTypeForStep(currentStep) === 'schuette' && (
                    <button 
                      className={styles.addFromPastButton}
                      onClick={() => handleOpenPastItems('schuette')}
                      title="Aus Produktliste hinzufügen"
                    >
                      <Plus size={14} weight="bold" />
                    </button>
                  )}
                  {getTypeForStep(currentStep) === 'einzelprodukt' && (
                    <button 
                      className={styles.addFromPastButton}
                      onClick={() => handleOpenPastItems('einzelprodukt')}
                      title="Aus Produktliste hinzufügen"
                    >
                      <Plus size={14} weight="bold" />
                    </button>
                  )}
                </div>
              )}

              {/* Step 1: Type Selection */}
              {currentStep === 1 && (
                <div className={styles.stepContent}>
                  <p className={styles.modalDescription}>
                    Wähle die Vorbesteller-Typen für diese Welle aus:
                  </p>

                  <div className={styles.optionsGrid}>
                    <button
                      className={`${styles.optionCard} ${selectedTypes.includes('display') ? styles.optionCardActive : ''}`}
                      onClick={() => handleToggleType('display')}
                    >
                      <div className={styles.optionIcon}>
                        <CheckCircle 
                          size={48} 
                          weight={selectedTypes.includes('display') ? 'fill' : 'regular'} 
                        />
                      </div>
                      <h4 className={styles.optionTitle}>Display</h4>
                      <p className={styles.optionDescription}>
                        Display-Vorbesteller für diese Welle
                      </p>
                      {selectedTypes.includes('display') && (
                        <div className={styles.optionCheckmark}>
                          <CheckCircle size={20} weight="fill" />
                        </div>
                      )}
                    </button>

                    <button
                      className={`${styles.optionCard} ${selectedTypes.includes('kartonware') ? styles.optionCardActive : ''}`}
                      onClick={() => handleToggleType('kartonware')}
                    >
                      <div className={styles.optionIcon}>
                        <Package 
                          size={48} 
                          weight={selectedTypes.includes('kartonware') ? 'fill' : 'regular'} 
                        />
                      </div>
                      <h4 className={styles.optionTitle}>Kartonware</h4>
                      <p className={styles.optionDescription}>
                        Kartonware-Vorbesteller für diese Welle
                      </p>
                      {selectedTypes.includes('kartonware') && (
                        <div className={styles.optionCheckmark}>
                          <CheckCircle size={20} weight="fill" />
                        </div>
                      )}
                    </button>

                    <button
                      className={`${styles.optionCard} ${selectedTypes.includes('palette') ? styles.optionCardActive : ''}`}
                      onClick={() => handleToggleType('palette')}
                    >
                      <div className={styles.optionIcon}>
                        <Stack 
                          size={48} 
                          weight={selectedTypes.includes('palette') ? 'fill' : 'regular'} 
                        />
                      </div>
                      <h4 className={styles.optionTitle}>Paletten</h4>
                      <p className={styles.optionDescription}>
                        Paletten-Platzierungen mit Produktauswahl
                      </p>
                      {selectedTypes.includes('palette') && (
                        <div className={styles.optionCheckmark}>
                          <CheckCircle size={20} weight="fill" />
                        </div>
                      )}
                    </button>

                    <button
                      className={`${styles.optionCard} ${selectedTypes.includes('schuette') ? styles.optionCardActive : ''}`}
                      onClick={() => handleToggleType('schuette')}
                    >
                      <div className={styles.optionIcon}>
                        <ShoppingBag 
                          size={48} 
                          weight={selectedTypes.includes('schuette') ? 'fill' : 'regular'} 
                        />
                      </div>
                      <h4 className={styles.optionTitle}>Schütten</h4>
                      <p className={styles.optionDescription}>
                        Schütten-Platzierungen mit Produktauswahl
                      </p>
                      {selectedTypes.includes('schuette') && (
                        <div className={styles.optionCheckmark}>
                          <CheckCircle size={20} weight="fill" />
                        </div>
                      )}
                    </button>

                    <button
                      className={`${styles.optionCard} ${selectedTypes.includes('einzelprodukt') ? styles.optionCardActive : ''}`}
                      onClick={() => handleToggleType('einzelprodukt')}
                    >
                      <div className={styles.optionIcon}>
                        <Cube 
                          size={48} 
                          weight={selectedTypes.includes('einzelprodukt') ? 'fill' : 'regular'} 
                        />
                      </div>
                      <h4 className={styles.optionTitle}>Einzelprodukte</h4>
                      <p className={styles.optionDescription}>
                        Einzelne Produkte für diese Welle
                      </p>
                      {selectedTypes.includes('einzelprodukt') && (
                        <div className={styles.optionCheckmark}>
                          <CheckCircle size={20} weight="fill" />
                        </div>
                      )}
                    </button>

                    <button
                      className={`${styles.optionCard} ${isFotoOnly ? styles.optionCardActive : ''}`}
                      onClick={handleToggleFotoOnly}
                    >
                      <div className={styles.optionIcon}>
                        <Camera 
                          size={48} 
                          weight={isFotoOnly ? 'fill' : 'regular'} 
                        />
                      </div>
                      <h4 className={styles.optionTitle}>Fotos</h4>
                      <p className={styles.optionDescription}>
                        Nur Foto-Sammlung ohne Produkte
                      </p>
                      {isFotoOnly && (
                        <div className={styles.optionCheckmark}>
                          <CheckCircle size={20} weight="fill" />
                        </div>
                      )}
                    </button>
                  </div>
              </div>
              )}

              {/* Step 2: Wave Details */}
              {currentStep === 2 && (
                <div className={styles.stepContent}>
                  <div className={styles.formSection}>
                    <label className={styles.label}>Wellen-Name</label>
                    <input
                      type="text"
                      className={styles.input}
                      placeholder="z.B. KW 48-49 oder Q4 2024"
                      value={waveName}
                      onChange={(e) => setWaveName(e.target.value)}
                    />
                  </div>

                  <div className={styles.formSection}>
                    <label className={styles.label}>Wellen-Bild (optional)</label>
                    <div className={styles.imageUploadArea}>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleWaveImageUpload}
                        className={styles.imageInput}
                        id="waveImage"
                      />
                      <label htmlFor="waveImage" className={styles.imageLabel}>
                        {waveImagePreview ? (
                          <img src={waveImagePreview} alt="Wave preview" className={styles.imagePreview} />
                        ) : (
                          <>
                            <ImageIcon size={32} weight="regular" />
                            <span>Bild hochladen</span>
                          </>
                        )}
                      </label>
                    </div>
                  </div>

                  <div className={styles.formRow}>
                    <div className={styles.formSection}>
                      <label className={styles.label}>Start-Datum</label>
                      <CustomDatePicker
                        value={startDate}
                        onChange={setStartDate}
                        placeholder="Start-Datum auswählen"
                      />
                    </div>
                    <div className={styles.formSection}>
                      <label className={styles.label}>End-Datum</label>
                      <CustomDatePicker
                        value={endDate}
                        onChange={setEndDate}
                        placeholder="End-Datum auswählen"
                      />
                    </div>
                  </div>

                  {/* Goal Type Selection - hidden for foto-only waves and no-limit waves */}
                  {!isFotoOnly && !noLimitWelle && (
                    <>
                      <div className={styles.formSection}>
                        <label className={styles.label}>Zieltyp für diese Welle</label>
                        <div className={styles.goalTypeToggle}>
                          <button
                            type="button"
                            className={`${styles.goalTypeButton} ${goalType === 'percentage' ? styles.goalTypeButtonActive : ''}`}
                            onClick={() => setGoalType('percentage')}
                          >
                            Prozent %
                          </button>
                          <button
                            type="button"
                            className={`${styles.goalTypeButton} ${goalType === 'value' ? styles.goalTypeButtonActive : ''}`}
                            onClick={() => setGoalType('value')}
                          >
                            Wert €
                          </button>
                        </div>
                      </div>

                      {/* Goal Input Based on Type */}
                      {goalType === 'percentage' ? (
                        <div className={styles.formSection}>
                          <label className={styles.label}>Ziel Prozentsatz (%)</label>
                          <input
                            type="number"
                            className={styles.input}
                            placeholder="z.B. 80"
                            value={goalPercentage}
                            onChange={(e) => setGoalPercentage(e.target.value)}
                            min="0"
                            max="100"
                          />
                          <small className={styles.fieldHint}>
                            Das Ziel ist, {goalPercentage || 0}% aller Displays/Kartonware zu verkaufen
                          </small>
                        </div>
                      ) : (
                        <div className={styles.formSection}>
                          <label className={styles.label}>Zielwert (€)</label>
                          <input
                            type="number"
                            className={styles.input}
                            placeholder="z.B. 25000"
                            value={goalValue}
                            onChange={(e) => setGoalValue(e.target.value)}
                            min="0"
                            step="0.01"
                          />
                          <small className={styles.fieldHint}>
                            Der Gesamtwert aller verkauften Displays/Kartonware soll {goalValue ? `€${parseFloat(goalValue).toLocaleString('de-DE')}` : '€0'} erreichen
                          </small>
                        </div>
                      )}
                    </>
                  )}

                  {/* Market Assignment */}
                  <div className={styles.formSection}>
                    <label className={styles.label}>Märkte zuweisen</label>
                    <button
                      type="button"
                      className={styles.marketAssignButton}
                      onClick={() => setIsMarketSelectorOpen(true)}
                    >
                      <Storefront size={18} weight="bold" />
                      <span>
                        {assignedMarketIds.length > 0 
                          ? `${assignedMarketIds.length} ${assignedMarketIds.length === 1 ? 'Markt' : 'Märkte'} ausgewählt`
                          : 'Märkte auswählen'}
                      </span>
                    </button>
                    {assignedMarketIds.length > 0 && (
                      <small className={styles.fieldHint}>
                        {assignedMarketIds.length} {assignedMarketIds.length === 1 ? 'Markt' : 'Märkte'} dieser Welle zugewiesen
                      </small>
                    )}
                  </div>

                  {/* Foto Welle Toggle */}
                  <div className={styles.formSection} style={{ marginTop: '20px', paddingTop: '20px', borderTop: '1px solid #E2E8F0' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: fotoEnabled ? '16px' : '0' }}>
                      <div>
                        <label className={styles.label} style={{ margin: 0 }}>{isFotoOnly ? 'Foto Einstellungen' : 'Foto Welle'}</label>
                        <p style={{ fontSize: '12px', color: '#94A3B8', margin: '2px 0 0' }}>{isFotoOnly ? 'Konfiguriere die Foto-Sammlung' : 'Fotos von GLs sammeln'}</p>
                      </div>
                      {!isFotoOnly && (
                      <button
                        type="button"
                        onClick={() => setFotoEnabled(!fotoEnabled)}
                        style={{
                          width: '44px', height: '24px', borderRadius: '12px', border: 'none', cursor: 'pointer',
                          background: fotoEnabled ? '#3B82F6' : '#CBD5E1', position: 'relative', transition: 'background 0.2s ease'
                        }}
                      >
                        <div style={{
                          width: '20px', height: '20px', borderRadius: '10px', background: 'white',
                          position: 'absolute', top: '2px', transition: 'left 0.2s ease',
                          left: fotoEnabled ? '22px' : '2px', boxShadow: '0 1px 3px rgba(0,0,0,0.15)'
                        }} />
                      </button>
                      )}
                    </div>

                    {fotoEnabled && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                        <div>
                          <label className={styles.label}>Überschrift</label>
                          <input
                            type="text"
                            className={styles.input}
                            placeholder="z.B. Regal-Fotos"
                            value={fotoHeader}
                            onChange={(e) => setFotoHeader(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className={styles.label}>Beschreibung</label>
                          <textarea
                            className={styles.input}
                            placeholder="Beschreibung für die GLs..."
                            value={fotoDescription}
                            onChange={(e) => setFotoDescription(e.target.value)}
                            rows={2}
                            style={{ resize: 'vertical', minHeight: '60px' }}
                          />
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                          <div>
                            <label className={styles.label}>Feste Tags (automatisch)</label>
                            <div style={{ display: 'flex', gap: '6px', marginBottom: '6px' }}>
                              <input
                                type="text"
                                className={styles.input}
                                placeholder="Tag hinzufügen..."
                                value={newFixedTag}
                                onChange={(e) => setNewFixedTag(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && newFixedTag.trim()) {
                                    e.preventDefault();
                                    setFotoTags(prev => [...prev, { name: newFixedTag.trim(), type: 'fixed' }]);
                                    setNewFixedTag('');
                                  }
                                }}
                                style={{ flex: 1 }}
                              />
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                              {fotoTags.filter(t => t.type === 'fixed').map((tag, i) => (
                                <span key={`fixed-${i}`} style={{
                                  display: 'inline-flex', alignItems: 'center', gap: '4px',
                                  padding: '3px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: 600,
                                  background: 'rgba(59, 130, 246, 0.1)', color: '#2563EB', border: '1px solid rgba(59, 130, 246, 0.2)'
                                }}>
                                  {tag.name}
                                  <button onClick={() => setFotoTags(prev => prev.filter((_, idx) => idx !== fotoTags.indexOf(tag)))}
                                    style={{ background: 'none', border: 'none', color: '#2563EB', cursor: 'pointer', padding: 0, fontSize: '14px', lineHeight: 1 }}>
                                    ×
                                  </button>
                                </span>
                              ))}
                            </div>
                          </div>
                          <div>
                            <label className={styles.label}>Optionale Tags (GL wählt)</label>
                            <div style={{ display: 'flex', gap: '6px', marginBottom: '6px' }}>
                              <input
                                type="text"
                                className={styles.input}
                                placeholder="Tag hinzufügen..."
                                value={newOptionalTag}
                                onChange={(e) => setNewOptionalTag(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && newOptionalTag.trim()) {
                                    e.preventDefault();
                                    setFotoTags(prev => [...prev, { name: newOptionalTag.trim(), type: 'optional' }]);
                                    setNewOptionalTag('');
                                  }
                                }}
                                style={{ flex: 1 }}
                              />
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                              {fotoTags.filter(t => t.type === 'optional').map((tag, i) => (
                                <span key={`opt-${i}`} style={{
                                  display: 'inline-flex', alignItems: 'center', gap: '4px',
                                  padding: '3px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: 600,
                                  background: 'rgba(34, 197, 94, 0.1)', color: '#16A34A', border: '1px solid rgba(34, 197, 94, 0.2)'
                                }}>
                                  {tag.name}
                                  <button onClick={() => setFotoTags(prev => prev.filter((_, idx) => idx !== fotoTags.indexOf(tag)))}
                                    style={{ background: 'none', border: 'none', color: '#16A34A', cursor: 'pointer', padding: 0, fontSize: '14px', lineHeight: 1 }}>
                                    ×
                                  </button>
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Step: Display Details */}
              {getTypeForStep(currentStep) === 'display' && (
                <div className={styles.stepContent}>
                  <div className={styles.itemsList}>
                    {displays.map((display, index) => (
                      <div key={display.id} className={styles.itemCard}>
                        <div className={styles.itemHeader}>
                          <span className={styles.itemNumber}>Display {index + 1}</span>
                          {displays.length > 1 && (
                            <button
                              className={styles.removeItemButton}
                              onClick={() => removeDisplay(display.id)}
                            >
                              <Trash size={16} weight="bold" />
                            </button>
                          )}
                        </div>

                        <div className={styles.formRow}>
                          <div className={styles.formSection}>
                            <label className={styles.label}>Artikelbeschreibung / Datum</label>
                            <input
                              type="text"
                              className={styles.input}
                              placeholder="z.B. Standard Display"
                              value={display.name}
                              aria-label={`Beschreibung / Datum Display ${index + 1}`}
                              maxLength={255}
                              readOnly={!display.catalogKey}
                              onChange={(e) => updateDisplay(display.id, 'name', e.target.value)}
                            />
                            <small>Art.-Nr. {display.artikelNr || 'noch nicht zugeordnet'}{display.catalogOrderPrice != null ? ` · €${Number(display.catalogOrderPrice).toFixed(2)} / Display` : ''}</small>
                            {descriptionHint(display, 'display')}
                            <button type="button" className={styles.addItemButton} onClick={() => setCatalogSelection({ type: 'display', id: display.id })}>Katalogartikel auswählen</button>
                          </div>
                          <div className={styles.formSection}>
                            <label className={styles.label}>Anzahl Ziel</label>
                            <input
                              type="number"
                              className={styles.input}
                              placeholder="0"
                              value={display.targetNumber}
                              onChange={(e) => updateDisplay(display.id, 'targetNumber', e.target.value)}
                            />
                          </div>
                        </div>

                        {/* Item Value (only for value-based goals) */}
                        {(
                          <div className={styles.formSection}>
                            <label className={styles.label}>Wert pro Display (€)</label>
                            <input
                              type="number"
                              className={styles.input}
                              placeholder="z.B. 300"
                              value={formatPriceInput(editorPrice(display, 'display'))}
                              readOnly
                              onChange={(e) => updateDisplay(display.id, 'itemValue', e.target.value)}
                              min="0"
                              step="0.01"
                            />
                            <small className={styles.fieldHint}>
                              Gesamtwert: {editorPrice(display, 'display') && display.targetNumber
                                ? `€${(parseFloat(editorPrice(display, 'display')) * parseFloat(display.targetNumber)).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                : '€0.00'
                              }
                            </small>
                            {priceHint(display, 'display')}
                          </div>
                        )}

                        <div className={styles.formSection}>
                          <label className={styles.label}>Display-Bild (optional)</label>
                          <div className={styles.imageUploadArea}>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) updateDisplay(display.id, 'picture', file);
                              }}
                              className={styles.imageInput}
                              id={`displayImage-${display.id}`}
                            />
                            <label htmlFor={`displayImage-${display.id}`} className={styles.imageLabel}>
                              {(display.picture || display.pictureUrl) ? (
                                <img 
                                  src={display.picture ? URL.createObjectURL(display.picture) : display.pictureUrl || undefined}
                                  alt="Display preview" 
                                  className={styles.imagePreview} 
                                />
                              ) : (
                                <>
                                  <ImageIcon size={24} weight="regular" />
                                  <span>Bild hochladen</span>
                                </>
                              )}
                            </label>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <button className={styles.addItemButton} onClick={addDisplay}>
                    <Plus size={18} weight="bold" />
                    <span>Weiteres Display hinzufügen</span>
                  </button>

                  {displays.length === 0 && (
                    <div className={styles.emptyState}>
                      <CheckCircle size={48} weight="regular" />
                      <p>Füge mindestens ein Display hinzu</p>
                      <button className={styles.addFirstButton} onClick={addDisplay}>
                        <Plus size={18} weight="bold" />
                        <span>Erstes Display hinzufügen</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Step: Kartonware Details */}
              {getTypeForStep(currentStep) === 'kartonware' && (
                <div className={styles.stepContent}>
                  <div className={styles.itemsList}>
                    {kartonwareItems.map((item, index) => (
                      <div key={item.id} className={styles.itemCard}>
                        <div className={styles.itemHeader}>
                          <span className={styles.itemNumber}>Kartonware {index + 1}</span>
                          {kartonwareItems.length > 1 && (
                            <button
                              className={styles.removeItemButton}
                              onClick={() => removeKartonware(item.id)}
                            >
                              <Trash size={16} weight="bold" />
                            </button>
                          )}
                        </div>

                        <div className={styles.formRow}>
                          <div className={styles.formSection}>
                            <label className={styles.label}>Artikelbeschreibung / Datum</label>
                            <input
                              type="text"
                              className={styles.input}
                              placeholder="z.B. Standard Karton"
                              value={item.name}
                              aria-label={`Beschreibung / Datum Kartonware ${index + 1}`}
                              maxLength={255}
                              readOnly={!item.catalogKey}
                              onChange={(e) => updateKartonware(item.id, 'name', e.target.value)}
                            />
                            <small>Art.-Nr. {item.artikelNr || 'noch nicht zugeordnet'}{item.catalogOrderPrice != null ? ` · €${Number(item.catalogOrderPrice).toFixed(2)} / VE` : ''}</small>
                            {descriptionHint(item, 'kartonware')}
                            <button type="button" className={styles.addItemButton} onClick={() => setCatalogSelection({ type: 'kartonware', id: item.id })}>Katalogartikel auswählen</button>
                          </div>
                          <div className={styles.formSection}>
                            <label className={styles.label}>Anzahl Ziel</label>
                            <input
                              type="number"
                              className={styles.input}
                              placeholder="0"
                              value={item.targetNumber}
                              onChange={(e) => updateKartonware(item.id, 'targetNumber', e.target.value)}
                            />
                          </div>
                        </div>

                        {/* Item Value (only for value-based goals) */}
                        {(
                          <div className={styles.formSection}>
                            <label className={styles.label}>Wert pro Kartonware (€)</label>
                            <input
                              type="number"
                              className={styles.input}
                              placeholder="z.B. 300"
                              value={formatPriceInput(editorPrice(item, 'kartonware'))}
                              readOnly
                              onChange={(e) => updateKartonware(item.id, 'itemValue', e.target.value)}
                              min="0"
                              step="0.01"
                            />
                            <small className={styles.fieldHint}>
                              Gesamtwert: {editorPrice(item, 'kartonware') && item.targetNumber
                                ? `€${(parseFloat(editorPrice(item, 'kartonware')) * parseFloat(item.targetNumber)).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                : '€0.00'
                              }
                            </small>
                            {priceHint(item, 'kartonware')}
                          </div>
                        )}

                        <div className={styles.formSection}>
                          <label className={styles.label}>Kartonware-Bild (optional)</label>
                          <div className={styles.imageUploadArea}>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) updateKartonware(item.id, 'picture', file);
                              }}
                              className={styles.imageInput}
                              id={`kartonwareImage-${item.id}`}
                            />
                            <label htmlFor={`kartonwareImage-${item.id}`} className={styles.imageLabel}>
                              {(item.picture || item.pictureUrl) ? (
                                <img 
                                  src={item.picture ? URL.createObjectURL(item.picture) : item.pictureUrl || undefined}
                                  alt="Kartonware preview" 
                                  className={styles.imagePreview} 
                                />
                              ) : (
                                <>
                                  <ImageIcon size={24} weight="regular" />
                                  <span>Bild hochladen</span>
                                </>
                              )}
                            </label>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <button className={styles.addItemButton} onClick={addKartonware}>
                    <Plus size={18} weight="bold" />
                    <span>Weitere Kartonware hinzufügen</span>
                  </button>

                  {kartonwareItems.length === 0 && (
                    <div className={styles.emptyState}>
                      <Package size={48} weight="regular" />
                      <p>Füge mindestens eine Kartonware hinzu</p>
                      <button className={styles.addFirstButton} onClick={addKartonware}>
                        <Plus size={18} weight="bold" />
                        <span>Erste Kartonware hinzufügen</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Step: Paletten Details */}
              {getTypeForStep(currentStep) === 'palette' && (
                <div className={styles.stepContent}>
                  <div className={styles.itemsList}>
                    {paletteItems.map((palette, index) => (
                      <div key={palette.id} className={styles.itemCard}>
                        <div className={styles.itemHeader}>
                          <span className={styles.itemNumber}>Palette {index + 1}</span>
                          {paletteItems.length > 1 && (
                            <button
                              className={styles.removeItemButton}
                              onClick={() => removePalette(palette.id)}
                            >
                              <Trash size={16} weight="bold" />
                            </button>
                          )}
                        </div>

                        <div className={styles.formRow}>
                          <div className={styles.formSection}>
                            <label className={styles.label}>Palettenname</label>
                            <input
                              type="text"
                              className={styles.input}
                              placeholder="z.B. Whiskas Aktionspalette"
                              value={palette.name}
                              onChange={(e) => updatePalette(palette.id, 'name', e.target.value)}
                            />
                          </div>
                          <div className={styles.formSection}>
                            <label className={styles.label}>Größe</label>
                            <input
                              type="text"
                              className={styles.input}
                              placeholder="z.B. 120cm x 80cm"
                              value={palette.size}
                              onChange={(e) => updatePalette(palette.id, 'size', e.target.value)}
                            />
                          </div>
                        </div>

                        <div className={styles.formSection}>
                          <label className={styles.label}>Produkte (GLs wählen frei, min. 600€ pro Markt)</label>
                          <div className={styles.paletteProductsList}>
                            {palette.products.map((product) => (
                              <div key={product.id} className={styles.paletteProductRow}>
                                <input
                                  type="text"
                                  className={styles.inputSmall}
                                  placeholder="Produktname"
                                  value={product.name}
                                  onChange={(e) => updatePaletteProduct(palette.id, product.id, 'name', e.target.value)}
                                />
                                <input
                                  type="number"
                                  step="0.01"
                                  className={styles.inputTiny}
                                  placeholder="€/VE"
                                  value={product.value}
                                  onChange={(e) => updatePaletteProduct(palette.id, product.id, 'value', e.target.value)}
                                />
                                <input
                                  type="number"
                                  className={styles.inputTiny}
                                  placeholder="VE"
                                  value={product.ve}
                                  onChange={(e) => updatePaletteProduct(palette.id, product.id, 've', e.target.value)}
                                />
                                <input
                                  type="text"
                                  className={styles.inputSmall}
                                  placeholder="EAN-Code"
                                  value={product.ean}
                                  onChange={(e) => updatePaletteProduct(palette.id, product.id, 'ean', e.target.value)}
                                />
                                {palette.products.length > 1 && (
                                  <button
                                    className={styles.removeProductBtn}
                                    onClick={() => removePaletteProduct(palette.id, product.id)}
                                  >
                                    <Trash size={14} weight="bold" />
                                  </button>
                                )}
                              </div>
                            ))}
                            <button className={styles.addProductBtn} onClick={() => addPaletteProduct(palette.id)}>
                              <Plus size={14} weight="bold" />
                              <span>Produkt hinzufügen</span>
                            </button>
                          </div>
                        </div>

                        <div className={styles.formSection}>
                          <label className={styles.label}>Paletten-Bild (optional)</label>
                          <div className={styles.imageUploadArea}>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) updatePalette(palette.id, 'picture', file);
                              }}
                              className={styles.imageInput}
                              id={`paletteImage-${palette.id}`}
                            />
                            <label htmlFor={`paletteImage-${palette.id}`} className={styles.imageLabel}>
                              {(palette.picture || palette.pictureUrl) ? (
                                <img 
                                  src={palette.picture ? URL.createObjectURL(palette.picture) : palette.pictureUrl || undefined}
                                  alt="Palette preview" 
                                  className={styles.imagePreview} 
                                />
                              ) : (
                                <>
                                  <ImageIcon size={24} weight="regular" />
                                  <span>Bild hochladen</span>
                                </>
                              )}
                            </label>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <button className={styles.addItemButton} onClick={addPalette}>
                    <Plus size={18} weight="bold" />
                    <span>Weitere Palette hinzufügen</span>
                  </button>

                  {paletteItems.length === 0 && (
                    <div className={styles.emptyState}>
                      <Stack size={48} weight="regular" />
                      <p>Füge mindestens eine Palette hinzu</p>
                      <button className={styles.addFirstButton} onClick={addPalette}>
                        <Plus size={18} weight="bold" />
                        <span>Erste Palette hinzufügen</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Step: Schütten Details */}
              {getTypeForStep(currentStep) === 'schuette' && (
                <div className={styles.stepContent}>
                  <div className={styles.itemsList}>
                    {schutteItems.map((schutte, index) => (
                      <div key={schutte.id} className={styles.itemCard}>
                        <div className={styles.itemHeader}>
                          <span className={styles.itemNumber}>Schütte {index + 1}</span>
                          {schutteItems.length > 1 && (
                            <button
                              className={styles.removeItemButton}
                              onClick={() => removeSchutte(schutte.id)}
                            >
                              <Trash size={16} weight="bold" />
                            </button>
                          )}
                        </div>

                        <div className={styles.formRow}>
                          <div className={styles.formSection}>
                            <label className={styles.label}>Schüttenname</label>
                            <input
                              type="text"
                              className={styles.input}
                              placeholder="z.B. Whiskas Schütte"
                              value={schutte.name}
                              onChange={(e) => updateSchutte(schutte.id, 'name', e.target.value)}
                            />
                          </div>
                          <div className={styles.formSection}>
                            <label className={styles.label}>Größe</label>
                            <input
                              type="text"
                              className={styles.input}
                              placeholder="z.B. 60cm x 40cm"
                              value={schutte.size}
                              onChange={(e) => updateSchutte(schutte.id, 'size', e.target.value)}
                            />
                          </div>
                        </div>

                        <div className={styles.formSection}>
                          <label className={styles.label}>Produkte (GLs wählen frei, min. 600€ pro Markt)</label>
                          <div className={styles.paletteProductsList}>
                            {schutte.products.map((product) => (
                              <div key={product.id} className={styles.paletteProductRow}>
                                <input
                                  type="text"
                                  className={styles.inputSmall}
                                  placeholder="Produktname"
                                  value={product.name}
                                  onChange={(e) => updateSchutteProduct(schutte.id, product.id, 'name', e.target.value)}
                                />
                                <input
                                  type="number"
                                  step="0.01"
                                  className={styles.inputTiny}
                                  placeholder="€/VE"
                                  value={product.value}
                                  onChange={(e) => updateSchutteProduct(schutte.id, product.id, 'value', e.target.value)}
                                />
                                <input
                                  type="number"
                                  className={styles.inputTiny}
                                  placeholder="VE"
                                  value={product.ve}
                                  onChange={(e) => updateSchutteProduct(schutte.id, product.id, 've', e.target.value)}
                                />
                                <input
                                  type="text"
                                  className={styles.inputSmall}
                                  placeholder="EAN-Code"
                                  value={product.ean}
                                  onChange={(e) => updateSchutteProduct(schutte.id, product.id, 'ean', e.target.value)}
                                />
                                {schutte.products.length > 1 && (
                                  <button
                                    className={styles.removeProductBtn}
                                    onClick={() => removeSchutteProduct(schutte.id, product.id)}
                                  >
                                    <Trash size={14} weight="bold" />
                                  </button>
                                )}
                              </div>
                            ))}
                            <button className={styles.addProductBtn} onClick={() => addSchutteProduct(schutte.id)}>
                              <Plus size={14} weight="bold" />
                              <span>Produkt hinzufügen</span>
                            </button>
                          </div>
                        </div>

                        <div className={styles.formSection}>
                          <label className={styles.label}>Schütten-Bild (optional)</label>
                          <div className={styles.imageUploadArea}>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) updateSchutte(schutte.id, 'picture', file);
                              }}
                              className={styles.imageInput}
                              id={`schutteImage-${schutte.id}`}
                            />
                            <label htmlFor={`schutteImage-${schutte.id}`} className={styles.imageLabel}>
                              {(schutte.picture || schutte.pictureUrl) ? (
                                <img 
                                  src={schutte.picture ? URL.createObjectURL(schutte.picture) : schutte.pictureUrl || undefined}
                                  alt="Schütte preview" 
                                  className={styles.imagePreview} 
                                />
                              ) : (
                                <>
                                  <ImageIcon size={24} weight="regular" />
                                  <span>Bild hochladen</span>
                                </>
                              )}
                            </label>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <button className={styles.addItemButton} onClick={addSchutte}>
                    <Plus size={18} weight="bold" />
                    <span>Weitere Schütte hinzufügen</span>
                  </button>

                  {schutteItems.length === 0 && (
                    <div className={styles.emptyState}>
                      <ShoppingBag size={48} weight="regular" />
                      <p>Füge mindestens eine Schütte hinzu</p>
                      <button className={styles.addFirstButton} onClick={addSchutte}>
                        <Plus size={18} weight="bold" />
                        <span>Erste Schütte hinzufügen</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Step: Einzelprodukte Details */}
              {getTypeForStep(currentStep) === 'einzelprodukt' && (
                <div className={styles.stepContent}>
                  <div className={styles.itemsList}>
                    {einzelprodukte.map((produkt, index) => (
                      <div key={produkt.id} className={styles.itemCard}>
                        <div className={styles.itemHeader}>
                          <span className={styles.itemNumber}>Produkt {index + 1}</span>
                          {einzelprodukte.length > 1 && (
                            <button
                              className={styles.removeItemButton}
                              onClick={() => removeEinzelprodukt(produkt.id)}
                            >
                              <Trash size={16} weight="bold" />
                            </button>
                          )}
                        </div>

                        <div className={styles.formRow}>
                          <div className={styles.formSection}>
                            <label className={styles.label}>Artikelbeschreibung / Datum</label>
                            <input
                              type="text"
                              className={styles.input}
                              placeholder="z.B. Whiskas Adult 400g"
                              value={produkt.name}
                              aria-label={`Beschreibung / Datum Produkt ${index + 1}`}
                              maxLength={255}
                              readOnly={!produkt.catalogKey}
                              onChange={(e) => updateEinzelprodukt(produkt.id, 'name', e.target.value)}
                            />
                            <small>Art.-Nr. {produkt.artikelNr || 'noch nicht zugeordnet'}{produkt.catalogOrderPrice != null ? ` · €${Number(produkt.catalogOrderPrice).toFixed(2)} / VE` : ''}</small>
                            {descriptionHint(produkt, 'einzelprodukt')}
                            <button type="button" className={styles.addItemButton} onClick={() => setCatalogSelection({ type: 'einzelprodukt', id: produkt.id })}>Katalogartikel auswählen</button>
                          </div>
                          <div className={styles.formSection}>
                            <label className={styles.label}>Zielanzahl</label>
                            <input
                              type="number"
                              min="1"
                              className={styles.input}
                              value={produkt.targetNumber}
                              onChange={(e) => updateEinzelprodukt(produkt.id, 'targetNumber', e.target.value)}
                            />
                          </div>
                        </div>

                        <div className={styles.formRow}>
                          <div className={styles.formSection}>
                            <label className={styles.label}>Artikelnummer *</label>
                            <input
                              type="text"
                              className={styles.input}
                              placeholder="z.B. 123456"
                              value={produkt.artikelNr || ''}
                              readOnly
                              onChange={(e) => updateEinzelprodukt(produkt.id, 'artikelNr', e.target.value)}
                            />
                          </div>
                          <div className={styles.formSection}>
                            <label className={styles.label}>VE *</label>
                            <input
                              type="text"
                              className={styles.input}
                              placeholder="z.B. 12"
                              value={produkt.ve || ''}
                              readOnly
                              onChange={(e) => updateEinzelprodukt(produkt.id, 've', e.target.value)}
                            />
                          </div>
                        </div>

                        {(
                          <div className={styles.formSection}>
                            <label className={styles.label}>Wert pro Stück (€)</label>
                            <input
                              type="number"
                              step="0.01"
                              className={styles.input}
                              placeholder="z.B. 2.50"
                              value={formatPriceInput(editorPrice(produkt, 'einzelprodukt'))}
                              readOnly
                              onChange={(e) => updateEinzelprodukt(produkt.id, 'itemValue', e.target.value)}
                            />
                            {priceHint(produkt, 'einzelprodukt')}
                          </div>
                        )}

                        <div className={styles.formSection}>
                          <label className={styles.label}>Produktbild (optional)</label>
                          <div className={styles.imageUploadArea}>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) updateEinzelprodukt(produkt.id, 'picture', file);
                              }}
                              className={styles.imageInput}
                              id={`einzelproduktImage-${produkt.id}`}
                            />
                            <label htmlFor={`einzelproduktImage-${produkt.id}`} className={styles.imageLabel}>
                              {(produkt.picture || produkt.pictureUrl) ? (
                                <img 
                                  src={produkt.picture ? URL.createObjectURL(produkt.picture) : produkt.pictureUrl || undefined}
                                  alt="Produkt preview" 
                                  className={styles.imagePreview} 
                                />
                              ) : (
                                <>
                                  <ImageIcon size={24} weight="regular" />
                                  <span>Bild hochladen</span>
                                </>
                              )}
                            </label>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <button className={styles.addItemButton} onClick={addEinzelprodukt}>
                    <Plus size={18} weight="bold" />
                    <span>Weiteres Produkt hinzufügen</span>
                  </button>

                  {einzelprodukte.length === 0 && (
                    <div className={styles.emptyState}>
                      <Cube size={48} weight="regular" />
                      <p>Füge mindestens ein Produkt hinzu</p>
                      <button className={styles.addFirstButton} onClick={addEinzelprodukt}>
                        <Plus size={18} weight="bold" />
                        <span>Erstes Produkt hinzufügen</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Final Step: KW + Days */}
              {currentStep === getTotalSteps() && (
                <div className={styles.stepContent}>
                  <p className={styles.modalDescription}>
                    Lege fest, an welchen Tagen die GLs verkaufen können:
                  </p>

                  <div className={styles.kwHelperCard}>
                    <h4 className={styles.kwHelperTitle}>Zeitspanne-Helper (optional)</h4>
                    <p className={styles.kwHelperDescription}>
                      Wähle einen Zeitraum, um Kalenderwochen und Werktage (Mo-Fr) automatisch in die Liste zu übernehmen.
                    </p>
                    <div className={styles.kwHelperRow}>
                      <div className={styles.kwHelperField}>
                        <label className={styles.label}>Von</label>
                        <CustomDatePicker
                          value={kwRangeFrom}
                          onChange={setKwRangeFrom}
                          placeholder="Startdatum"
                        />
                      </div>
                      <div className={styles.kwHelperField}>
                        <label className={styles.label}>Bis</label>
                        <CustomDatePicker
                          value={kwRangeTo}
                          onChange={setKwRangeTo}
                          placeholder="Enddatum"
                        />
                      </div>
                      <button type="button" className={styles.kwHelperButton} onClick={generateKWDaysFromRange}>
                        KWs aus Zeitspanne übernehmen
                      </button>
                    </div>
                  </div>

                  <div className={styles.kwDaysList}>
                    {kwDays.map((kwDay, index) => (
                      <div key={index} className={styles.kwDayCard}>
                        <div className={styles.itemHeader}>
                          <span className={styles.itemNumber}>Kalenderwoche {index + 1}</span>
                          {kwDays.length > 1 && (
                            <button
                              className={styles.removeItemButton}
                              onClick={() => removeKWDay(index)}
                            >
                              <Trash size={16} weight="bold" />
                            </button>
                          )}
                        </div>

                        <div className={styles.formSection}>
                          <label className={styles.label}>Kalenderwoche</label>
                          <input
                            type="text"
                            className={styles.input}
                            placeholder="z.B. KW23"
                            value={kwDay.kw}
                            onChange={(e) => updateKWDay(index, 'kw', e.target.value)}
                          />
                        </div>

                        <div className={styles.formSection}>
                          <label className={styles.label}>Verkaufstage</label>
                          <div className={styles.daysGrid}>
                            {['MO', 'DI', 'MI', 'DO', 'FR'].map(day => (
                              <button
                                key={day}
                                className={`${styles.dayButton} ${kwDay.days.includes(day) ? styles.dayButtonActive : ''}`}
                                onClick={() => toggleDay(index, day)}
                              >
                                {day}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <button className={styles.addItemButton} onClick={addKWDay}>
                    <Plus size={18} weight="bold" />
                    <span>Weitere Kalenderwoche hinzufügen</span>
                  </button>

                  {kwDays.length === 0 && (
                    <div className={styles.emptyState}>
                      <CalendarPlus size={48} weight="regular" />
                      <p>Füge mindestens eine Kalenderwoche hinzu</p>
                      <button className={styles.addFirstButton} onClick={addKWDay}>
                        <Plus size={18} weight="bold" />
                        <span>Erste Kalenderwoche hinzufügen</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className={styles.modalFooter}>
              {currentStep > 1 && (
                <button 
                  className={styles.backButton}
                  onClick={handleBack}
                  disabled={isSaving}
                >
                  <ArrowLeft size={18} weight="bold" />
                  <span>Zurück</span>
                </button>
              )}
              
              {/* No-Limit toggle - shown only on step 1 */}
              {currentStep === 1 && (
                <button
                  type="button"
                  className={`${styles.noLimitToggle} ${noLimitWelle ? styles.noLimitToggleActive : ''}`}
                  onClick={() => setNoLimitWelle(prev => !prev)}
                >
                  <div className={`${styles.noLimitToggleSwitch} ${noLimitWelle ? styles.noLimitToggleSwitchOn : ''}`}>
                    <div className={styles.noLimitToggleKnob} />
                  </div>
                  <span>Gesamtliste</span>
                </button>
              )}

              <div className={styles.footerSpacer} />

              <button 
                className={styles.cancelButton}
                onClick={handleClose}
                disabled={isSaving}
              >
                Abbrechen
              </button>

              {currentStep < getTotalSteps() ? (
                <button 
                  className={`${styles.nextButton} ${
                    (currentStep === 1 && selectedTypes.length === 0 && !isFotoOnly && !noLimitWelle) ||
                    (currentStep === 2 && (!waveName || !startDate || !endDate || 
                      (!isFotoOnly && !noLimitWelle && ((goalType === 'percentage' && !goalPercentage) || 
                      (goalType === 'value' && !goalValue))))) ||
                    (getTypeForStep(currentStep) === 'display' && displays.length === 0) ||
                    (getTypeForStep(currentStep) === 'kartonware' && kartonwareItems.length === 0) ||
                    (getTypeForStep(currentStep) === 'palette' && paletteItems.length === 0) ||
                    (getTypeForStep(currentStep) === 'schuette' && schutteItems.length === 0) ||
                    isEinzelproduktStepInvalid() || isDescriptionStepInvalid()
                    ? styles.nextButtonDisabled : ''
                  }`}
                  onClick={handleNext}
                  disabled={
                    (currentStep === 1 && selectedTypes.length === 0 && !isFotoOnly && !noLimitWelle) ||
                    (currentStep === 2 && (!waveName || !startDate || !endDate || 
                      (!isFotoOnly && !noLimitWelle && ((goalType === 'percentage' && !goalPercentage) || 
                      (goalType === 'value' && !goalValue))))) ||
                    (getTypeForStep(currentStep) === 'display' && displays.length === 0) ||
                    (getTypeForStep(currentStep) === 'kartonware' && kartonwareItems.length === 0) ||
                    (getTypeForStep(currentStep) === 'palette' && paletteItems.length === 0) ||
                    (getTypeForStep(currentStep) === 'schuette' && schutteItems.length === 0) ||
                    isEinzelproduktStepInvalid() || isDescriptionStepInvalid()
                  }
                >
                  <span>Weiter</span>
                  <ArrowRight size={18} weight="bold" />
                </button>
              ) : (
                <button 
                  className={`${styles.createButton} ${kwDays.length === 0 || isSaving ? styles.createButtonDisabled : ''}`}
                  onClick={handleCreateWelle}
                  disabled={kwDays.length === 0 || isSaving}
                >
                  {isSaving ? (
                    <>
                      <span className={styles.spinner}></span>
                      <span>Speichern...</span>
                    </>
                  ) : (
                    <>
                      <CalendarPlus size={18} weight="bold" />
                      <span>{editingWelle ? 'Welle aktualisieren' : 'Welle erstellen'}</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Past Items Selection Modal */}
      {isPastItemsModalOpen && ReactDOM.createPortal(
        <div className={styles.modalOverlay} onClick={handleClosePastItems}>
          <div className={styles.pastItemsModal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3 className={styles.modalTitle}>
                {pastItemType === 'display' && 'Display hinzufügen'}
                {pastItemType === 'kartonware' && 'Kartonware aus vergangenen Wellen'}
                {pastItemType === 'palette' && 'Palette hinzufügen'}
                {pastItemType === 'schuette' && 'Schütte hinzufügen'}
                {pastItemType === 'einzelprodukt' && 'Einzelprodukt hinzufügen'}
              </h3>
              <button 
                className={styles.modalClose}
                onClick={handleClosePastItems}
              >
                <X size={20} weight="bold" />
              </button>
            </div>

            <div className={styles.pastItemsContent}>
              {unloadedArchives.length > 0 && (
                <div className={styles.pastItemsArchiveHint}>
                  <span>Artikel aus {unloadedArchives.map(a => `Archiv ${a.label}`).join(', ')} sind noch nicht geladen.</span>
                  <button type="button" onClick={() => void includeArchivesInPicker()} disabled={loadingPickerArchives}>
                    {loadingPickerArchives ? 'Wird geladen …' : 'Einbeziehen'}
                  </button>
                </div>
              )}
              {pastItemType === 'einzelprodukt' && (
                <div className={styles.pastItemsSearch}>
                  <MagnifyingGlass size={18} weight="bold" aria-hidden="true" />
                  <input
                    type="search"
                    value={pastItemSearch}
                    onChange={(event) => setPastItemSearch(event.target.value)}
                    placeholder="Produkt oder 6-stellige Art.-Nr. suchen"
                    aria-label="Einzelprodukt nach Name oder Artikelnummer suchen"
                  />
                </div>
              )}

              {/* Product Displays Section (only for display type) */}
              {pastItemType === 'display' && productDisplays.length > 0 && (
                <div className={styles.pastItemsSection}>
                  <h4 className={styles.pastItemsSectionTitle}>Aus Produktliste</h4>
                  <div className={styles.pastItemsGrid}>
                    {productDisplays.map((product) => (
                      <button
                        key={product.id}
                        className={styles.pastItemCard}
                        onClick={() => handleSelectProductDisplay(product)}
                      >
                        <div className={styles.pastItemImage}>
                          <div className={styles.pastItemImagePlaceholder}>
                            <Package size={32} weight="regular" />
                          </div>
                        </div>
                        <div className={styles.pastItemName}>{product.name}</div>
                        <div className={styles.pastItemPrice}>€{product.price?.toFixed(2)}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Past Wellen Items Section */}
              {pastItemType === 'display' && getAllPastDisplays().length > 0 && (
                <div className={styles.pastItemsSection}>
                  <h4 className={styles.pastItemsSectionTitle}>Aus vergangenen Wellen</h4>
                  <div className={styles.pastItemsGrid}>
                    {getAllPastDisplays().map((item) => (
                      <button
                        key={item.id}
                        className={styles.pastItemCard}
                        onClick={() => handleSelectPastItem(item)}
                      >
                        <div className={styles.pastItemImage}>
                          {item.picture ? (
                            <img src={item.picture} alt={item.name} />
                          ) : (
                            <div className={styles.pastItemImagePlaceholder}>
                              <CheckCircle size={32} weight="regular" />
                            </div>
                          )}
                        </div>
                        <div className={styles.pastItemName}>{item.name}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Kartonware from past wellen */}
              {pastItemType === 'kartonware' && (
                <div className={styles.pastItemsGrid}>
                  {getAllPastKartonware().map((item) => (
                    <button
                      key={item.id}
                      className={styles.pastItemCard}
                      onClick={() => handleSelectPastItem(item)}
                    >
                      <div className={styles.pastItemImage}>
                        {item.picture ? (
                          <img src={item.picture} alt={item.name} />
                        ) : (
                          <div className={styles.pastItemImagePlaceholder}>
                            <Package size={32} weight="regular" />
                          </div>
                        )}
                      </div>
                      <div className={styles.pastItemName}>{item.name}</div>
                    </button>
                  ))}
                </div>
              )}

              {/* Product Palettes Section */}
              {pastItemType === 'palette' && productPalettes.length > 0 && (
                <div className={styles.pastItemsSection}>
                  <h4 className={styles.pastItemsSectionTitle}>Aus Produktliste</h4>
                  <div className={styles.pastItemsGrid}>
                    {productPalettes.map((product) => (
                      <button
                        key={product.id}
                        className={styles.pastItemCard}
                        onClick={() => handleSelectProductPalette(product)}
                      >
                        <div className={styles.pastItemImage}>
                          <div className={styles.pastItemImagePlaceholder}>
                            <Stack size={32} weight="regular" />
                          </div>
                        </div>
                        <div className={styles.pastItemName}>{product.name}</div>
                        <div className={styles.pastItemPrice}>
                          {product.paletteProducts?.length || 0} Produkte
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Product Schütten Section */}
              {pastItemType === 'schuette' && productSchuetten.length > 0 && (
                <div className={styles.pastItemsSection}>
                  <h4 className={styles.pastItemsSectionTitle}>Aus Produktliste</h4>
                  <div className={styles.pastItemsGrid}>
                    {productSchuetten.map((product) => (
                      <button
                        key={product.id}
                        className={styles.pastItemCard}
                        onClick={() => handleSelectProductSchuette(product)}
                      >
                        <div className={styles.pastItemImage}>
                          <div className={styles.pastItemImagePlaceholder}>
                            <ShoppingBag size={32} weight="regular" />
                          </div>
                        </div>
                        <div className={styles.pastItemName}>{product.name}</div>
                        <div className={styles.pastItemPrice}>
                          {product.paletteProducts?.length || 0} Produkte
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Empty state */}
              {pastItemType === 'display' && getAllPastDisplays().length === 0 && productDisplays.length === 0 && (
                <div className={styles.emptyPastItems}>
                  <p>Keine Displays gefunden</p>
                </div>
              )}
              {pastItemType === 'kartonware' && getAllPastKartonware().length === 0 && (
                <div className={styles.emptyPastItems}>
                  <p>Keine vergangenen Kartonware gefunden</p>
                </div>
              )}
              {pastItemType === 'palette' && productPalettes.length === 0 && (
                <div className={styles.emptyPastItems}>
                  <p>Keine Paletten gefunden</p>
                </div>
              )}
              {/* Standard Products Section for einzelprodukt */}
              {pastItemType === 'einzelprodukt' && (
                <>
                  {/* Products from products table (standard products) */}
                  {filteredStandardProducts.length > 0 && (
                    <div className={styles.pastItemsSection}>
                      <h4 className={styles.pastItemsSectionTitle}>Aus Produktliste (Standard Produkte)</h4>
                      <div className={styles.pastItemsGrid}>
                        {filteredStandardProducts.map((product) => (
                          <button
                            key={product.id}
                            className={styles.pastItemCard}
                            onClick={() => handleSelectStandardProduct(product)}
                          >
                            <div className={styles.pastItemImage}>
                              <div className={styles.pastItemImagePlaceholder}>
                                <Package size={32} weight="regular" />
                              </div>
                            </div>
                            <div className={styles.pastItemName}>{product.name}</div>
                            <div className={styles.pastItemWeight}>{product.weight}</div>
                            {(product.artikelNr || getProductVeValue(product)) && (
                              <div className={styles.pastItemMeta}>
                                {[product.artikelNr ? `Art.-Nr. ${product.artikelNr}` : '', getProductVeValue(product) ? `VE: ${getProductVeValue(product)}` : ''].filter(Boolean).join(' · ')}
                              </div>
                            )}
                            {product.price > 0 && (
                              <div className={styles.pastItemPrice}>€{product.price.toFixed(2)}</div>
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Past einzelprodukte from previous wellen */}
                  {filteredPastEinzelprodukte.length > 0 && (
                    <div className={styles.pastItemsSection}>
                      <h4 className={styles.pastItemsSectionTitle}>Aus vergangenen Wellen</h4>
                      <div className={styles.pastItemsGrid}>
                        {filteredPastEinzelprodukte.map((item) => (
                          <button
                            key={item.id}
                            className={styles.pastItemCard}
                            onClick={() => handleSelectPastItem(item)}
                          >
                            <div className={styles.pastItemImage}>
                              {item.picture ? (
                                <img src={item.picture} alt={item.name} />
                              ) : (
                                <div className={styles.pastItemImagePlaceholder}>
                                  <Cube size={32} weight="regular" />
                                </div>
                              )}
                            </div>
                            <div className={styles.pastItemName}>{item.name}</div>
                            {(item.artikelNr || item.ve) && (
                              <div className={styles.pastItemMeta}>
                                {[item.artikelNr ? `Art.-Nr. ${item.artikelNr}` : '', item.ve ? `VE: ${item.ve}` : ''].filter(Boolean).join(' · ')}
                              </div>
                            )}
                            {item.itemValue && (
                              <div className={styles.pastItemPrice}>€{item.itemValue}</div>
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {pastItemType === 'schuette' && productSchuetten.length === 0 && (
                <div className={styles.emptyPastItems}>
                  <p>Keine Schütten gefunden</p>
                </div>
              )}
              {pastItemType === 'einzelprodukt' && filteredPastEinzelprodukte.length === 0 && filteredStandardProducts.length === 0 && (
                <div className={styles.emptyPastItems}>
                  <p>{pastItemSearch.trim() ? 'Keine passenden Einzelprodukte gefunden' : 'Keine Einzelprodukte gefunden'}</p>
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Market Selector Modal */}
      {isMarketSelectorOpen && (
        <WelleMarketSelectorModal
          isOpen={isMarketSelectorOpen}
          onClose={() => setIsMarketSelectorOpen(false)}
          selectedMarketIds={assignedMarketIds}
          onConfirm={(marketIds) => {
            setAssignedMarketIds(marketIds);
            setIsMarketSelectorOpen(false);
          }}
        />
      )}
    </div>
  );
};
