import { useAdminAccess } from '../../contexts/AdminAccessContext';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import XLSX from 'xlsx-js-style';
import { MagnifyingGlass, User, Storefront, CaretDown, X, Calendar, Tag, ArrowsLeftRight } from '@phosphor-icons/react';
import { produktersatzService, type ProduktErsatzEntry } from '../../services/produktersatzService';
import { gebietsleiterService } from '../../services/gebietsleiterService';
import styles from './VorverkaufPage.module.css';
import { ArchiveYearList, ArchiveYearSection } from './ArchiveYearSection';
import { splitByArchives, useDataArchives, type DataArchive } from '../../services/dataArchiveService';

interface GL {
  id: string;
  name: string;
}

const reasonLabels: Record<string, string> = {
  'Produkttausch': 'Produkttausch'
};

const reasonColors: Record<string, { bg: string; text: string }> = {
  'Produkttausch': { bg: 'rgba(16, 185, 129, 0.1)', text: '#059669' }
};

interface ProduktErsatzPageProps {
  /** Jahresabschluss: renders one closed year with the same UI. */
  archive?: DataArchive;
  initialEntries?: ProduktErsatzEntry[];
}

export const ProduktErsatzPage: React.FC<ProduktErsatzPageProps> = ({ archive, initialEntries }) => {
  const { canExport } = useAdminAccess();
  const archives = useDataArchives();
  const [entries, setEntries] = useState<ProduktErsatzEntry[]>(initialEntries ?? []);
  const [isLoading, setIsLoading] = useState(!initialEntries);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGLId, setSelectedGLId] = useState<string | null>(null);
  const [availableGLs, setAvailableGLs] = useState<GL[]>([]);
  const [isGLDropdownOpen, setIsGLDropdownOpen] = useState(false);
  const [expandedEntryId, setExpandedEntryId] = useState<string | null>(null);
  
  const glDropdownRef = useRef<HTMLDivElement>(null);

  // Load GLs on mount
  useEffect(() => {
    const loadGLs = async () => {
      try {
        const gls = await gebietsleiterService.getAllGebietsleiter();
        setAvailableGLs(gls.map(gl => ({ id: gl.id, name: gl.name })));
      } catch (error) {
        console.error('Failed to load GLs:', error);
      }
    };
    loadGLs();
  }, []);

  // Load entries when filters change
  useEffect(() => {
    // An archive row hands over the unfiltered year it already loaded.
    // Idempotent, so StrictMode's second effect run does not reload it.
    if (initialEntries && !selectedGLId && !searchQuery) {
      setEntries(initialEntries);
      setIsLoading(false);
      return;
    }
    const loadEntries = async () => {
      setIsLoading(true);
      try {
        const data = await produktersatzService.getAllEntries(
          selectedGLId || undefined,
          searchQuery || undefined,
          archive?.id
        );
        setEntries(data);
      } catch (error) {
        console.error('Failed to load vorverkauf entries:', error);
      } finally {
        setIsLoading(false);
      }
    };
    
    // Debounce search
    const timeoutId = setTimeout(loadEntries, 300);
    return () => clearTimeout(timeoutId);
  }, [selectedGLId, searchQuery]);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (glDropdownRef.current && !glDropdownRef.current.contains(e.target as Node)) {
        setIsGLDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return new Intl.DateTimeFormat('de-AT', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Europe/Vienna'
    }).format(date);
  };

  const selectedGL = availableGLs.find(gl => gl.id === selectedGLId);

  // Export handler — two sheets: Entnommen and Ausgegeben, one row per product
  const handleExport = useCallback(() => {
    if (!canExport('produktersatz')) return;
    const ptEntries = entries.filter(e => e.reason === 'Produkttausch');
    const sorted = [...ptEntries].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const headers = ['Datum', 'Gebietsleiter', 'Handelskette', 'Markt', 'Adresse', 'PLZ', 'Stadt', 'Produkt', 'Größe', 'Wert/Einheit (€)', 'Menge', 'Gesamtwert (€)'];

    const entnommenRows: (string | number)[][] = [];
    const ausgegebenRows: (string | number)[][] = [];

    for (const entry of sorted) {
      const dateStr = new Intl.DateTimeFormat('de-AT', {
        day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Vienna'
      }).format(new Date(entry.createdAt));

      const base = [
        dateStr,
        entry.glName,
        entry.marketChain,
        entry.marketName,
        entry.marketAddress || '',
        entry.marketPostalCode || '',
        entry.marketCity || '',
      ];

      for (const item of entry.items.filter(i => i.itemType === 'take_out')) {
        entnommenRows.push([
          ...base,
          item.productName,
          item.productSize || '',
          Number(item.productPrice.toFixed(2)),
          item.quantity,
          Number((item.productPrice * item.quantity).toFixed(2)),
        ]);
      }

      for (const item of entry.items.filter(i => i.itemType === 'replace')) {
        ausgegebenRows.push([
          ...base,
          item.productName,
          item.productSize || '',
          Number(item.productPrice.toFixed(2)),
          item.quantity,
          Number((item.productPrice * item.quantity).toFixed(2)),
        ]);
      }
    }

    const buildSheet = (rows: (string | number)[][]): XLSX.WorkSheet => {
      const data = [headers, ...rows];
      const worksheet: XLSX.WorkSheet = {};

      data.forEach((row, rowIdx) => {
        (row as (string | number)[]).forEach((cell, colIdx) => {
          const cellAddress = XLSX.utils.encode_cell({ r: rowIdx, c: colIdx });
          if (rowIdx === 0) {
            worksheet[cellAddress] = {
              v: cell, t: 's',
              s: {
                fill: { fgColor: { rgb: '059669' } },
                font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 11 },
                alignment: { horizontal: 'center', vertical: 'center' },
              }
            };
          } else {
            const isNum = typeof cell === 'number';
            worksheet[cellAddress] = {
              v: cell, t: isNum ? 'n' : 's',
              s: {
                font: { sz: 10 },
                alignment: { vertical: 'center' },
                border: { bottom: { style: 'thin', color: { rgb: 'E2E8F0' } } },
              }
            };
          }
        });
      });

      worksheet['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: data.length - 1, c: headers.length - 1 } });
      worksheet['!rows'] = data.map((_, idx) => ({ hpt: idx === 0 ? 22 : 18 }));
      worksheet['!cols'] = [
        { wch: 12 }, { wch: 22 }, { wch: 16 }, { wch: 28 }, { wch: 30 }, { wch: 8 }, { wch: 18 },
        { wch: 30 }, { wch: 10 }, { wch: 16 }, { wch: 8 }, { wch: 16 }
      ];
      return worksheet;
    };

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, buildSheet(entnommenRows), 'Entnommen');
    XLSX.utils.book_append_sheet(workbook, buildSheet(ausgegebenRows), 'Ausgegeben');
    const today = new Date().toISOString().split('T')[0];
    XLSX.writeFile(workbook, archive ? `Produkttausch_Archiv_${archive.label}.xlsx` : `Produkttausch_${today}.xlsx`);
  }, [entries, canExport, archive]);

  useEffect(() => {
    // The header export covers current data only; an archived year exports from its own row.
    if (archive) return;
    if (canExport('produktersatz')) window.addEventListener('produktersatz:export', handleExport);
    return () => window.removeEventListener('produktersatz:export', handleExport);
  }, [handleExport, canExport, archive]);

  // Jahresabschluss: each closed year sits in the list where it belongs in time.
  const segments = splitByArchives(entries, e => e.createdAt, archive ? [] : archives);
  const renderArchiveRow = (a: DataArchive) => (
    <ArchiveYearSection<ProduktErsatzEntry[]>
      key={a.id}
      archive={a}
      load={() => produktersatzService.getAllEntries(undefined, undefined, a.id)}
    >
      {data => <ProduktErsatzPage archive={a} initialEntries={data} />}
    </ArchiveYearSection>
  );

  return (
    <div className={`${styles.page} ${archive ? styles.pageArchived : ''}`}>
      {/* Header with filters */}
      <div className={styles.header}>
        {archive ? (
          canExport('produktersatz') ? (
            <button type="button" className={styles.archiveExportButton} onClick={handleExport}>
              Export {archive.label}
            </button>
          ) : <span />
        ) : <h1 className={styles.title}>Produktersatz</h1>}
        
        <div className={styles.filters}>
          {/* Search */}
          <div className={styles.searchWrapper}>
            <MagnifyingGlass size={18} className={styles.searchIcon} />
            <input
              type="text"
              placeholder="Suchen..."
              className={styles.searchInput}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button className={styles.clearSearch} onClick={() => setSearchQuery('')}>
                <X size={14} />
              </button>
            )}
          </div>

          {/* GL Filter */}
          <div className={styles.filterDropdown} ref={glDropdownRef}>
            <button
              className={`${styles.filterButton} ${selectedGLId ? styles.filterActive : ''}`}
              onClick={() => setIsGLDropdownOpen(!isGLDropdownOpen)}
            >
              <User size={16} />
              <span>{selectedGL?.name || 'Alle GLs'}</span>
              <CaretDown size={14} className={isGLDropdownOpen ? styles.caretOpen : ''} />
            </button>
            
            {isGLDropdownOpen && (
              <div className={styles.dropdownMenu}>
                <button
                  className={`${styles.dropdownItem} ${!selectedGLId ? styles.dropdownItemActive : ''}`}
                  onClick={() => { setSelectedGLId(null); setIsGLDropdownOpen(false); }}
                >
                  Alle GLs
                </button>
                {availableGLs.map(gl => (
                  <button
                    key={gl.id}
                    className={`${styles.dropdownItem} ${selectedGLId === gl.id ? styles.dropdownItemActive : ''}`}
                    onClick={() => { setSelectedGLId(gl.id); setIsGLDropdownOpen(false); }}
                  >
                    {gl.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Stats summary */}
      <div className={styles.stats}>
        <div className={styles.statCard}>
          <span className={styles.statValue}>{entries.length}</span>
          <span className={styles.statLabel}>Einträge</span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statValue}>{entries.reduce((sum, e) => sum + e.totalItems, 0)}</span>
          <span className={styles.statLabel}>Artikel gesamt</span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statValue}>{entries.filter(i => i.items.some(item => item.itemType === 'take_out')).reduce((sum, e) => sum + e.items.filter(i => i.itemType === 'take_out').reduce((s, i) => s + i.quantity, 0), 0)}</span>
          <span className={styles.statLabel}>Entnommen</span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statValue}>{entries.filter(i => i.items.some(item => item.itemType === 'replace')).reduce((sum, e) => sum + e.items.filter(i => i.itemType === 'replace').reduce((s, i) => s + i.quantity, 0), 0)}</span>
          <span className={styles.statLabel}>Ersetzt</span>
        </div>
      </div>

      {/* Entries list */}
      <div className={styles.listContainer}>
        {isLoading ? (
          <div className={styles.loading}>
            <div className={styles.spinner} />
            <span>Lade Einträge...</span>
          </div>
        ) : entries.length === 0 ? (
          <div className={styles.empty}>
            <ArrowsLeftRight size={48} weight="thin" />
            <span>Keine Produktersatz-Einträge gefunden</span>
          </div>
        ) : (
          <div className={styles.list}>
            {segments.map(segment => segment.kind === 'archive' ? renderArchiveRow(segment.archive) : segment.items.map(entry => (
              <div 
                key={entry.id} 
                className={`${styles.entryCard} ${expandedEntryId === entry.id ? styles.entryCardExpanded : ''}`}
                onClick={() => setExpandedEntryId(expandedEntryId === entry.id ? null : entry.id)}
              >
                {/* Entry header */}
                <div className={styles.entryHeader}>
                  <div className={styles.entryMain}>
                    <div className={styles.entryGL}>
                      <User size={16} weight="bold" />
                      <span>{entry.glName}</span>
                    </div>
                    <div className={styles.entryMarket}>
                      <Storefront size={16} />
                      <span className={styles.marketChain}>{entry.marketChain}</span>
                      <span className={styles.marketName}>{entry.marketName}</span>
                    </div>
                  </div>
                  
                  <div className={styles.entryMeta}>
                    <span 
                      className={styles.reasonBadge}
                      style={{ 
                        backgroundColor: reasonColors[entry.reason]?.bg,
                        color: reasonColors[entry.reason]?.text
                      }}
                    >
                      <Tag size={12} weight="bold" />
                      {reasonLabels[entry.reason] || entry.reason}
                    </span>
                    <span className={styles.itemCount}>
                      {entry.totalItems} {entry.totalItems === 1 ? 'Artikel' : 'Artikel'}
                    </span>
                    <span className={styles.entryDate}>
                      <Calendar size={14} />
                      {formatDate(entry.createdAt)}
                    </span>
                  </div>
                </div>

                {/* Expanded items list */}
                {expandedEntryId === entry.id && (
                  <div className={styles.entryItems}>
                    {/* Take out items */}
                    {entry.items.filter(i => i.itemType === 'take_out').length > 0 && (
                      <>
                        <div className={styles.itemsHeader}>
                          <span>Entnommen</span>
                          <span>Menge</span>
                        </div>
                        {entry.items.filter(i => i.itemType === 'take_out').map(item => (
                          <div key={item.id} className={styles.itemRow}>
                            <div className={styles.itemInfo}>
                              <span className={styles.itemName}>{item.productName}</span>
                              <span className={styles.itemDetails}>
                                {item.productBrand} {item.productSize && `· ${item.productSize}`}
                              </span>
                            </div>
                            <span className={styles.itemQuantity}>{item.quantity}x</span>
                          </div>
                        ))}
                      </>
                    )}
                    {/* Replace items */}
                    {entry.items.filter(i => i.itemType === 'replace').length > 0 && (
                      <>
                        <div className={`${styles.itemsHeader} ${styles.replaceHeader}`}>
                          <span>Ersetzt durch</span>
                          <span>Menge</span>
                        </div>
                        {entry.items.filter(i => i.itemType === 'replace').map(item => (
                          <div key={item.id} className={`${styles.itemRow} ${styles.replaceRow}`}>
                            <div className={styles.itemInfo}>
                              <span className={styles.itemName}>{item.productName}</span>
                              <span className={styles.itemDetails}>
                                {item.productBrand} {item.productSize && `· ${item.productSize}`}
                              </span>
                            </div>
                            <span className={styles.itemQuantity}>{item.quantity}x</span>
                          </div>
                        ))}
                      </>
                    )}
                    {entry.notes && (
                      <div className={styles.entryNotes}>
                        <strong>Notiz:</strong> {entry.notes}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )))}
          </div>
        )}
      </div>

      {!archive && !isLoading && entries.length === 0 && archives.length > 0 && (
        <ArchiveYearList>
          {segments.map(segment => segment.kind === 'archive' && renderArchiveRow(segment.archive))}
        </ArchiveYearList>
      )}
    </div>
  );
};
