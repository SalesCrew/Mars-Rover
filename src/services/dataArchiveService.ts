import { useEffect, useState } from 'react';
import { API_BASE_URL } from '../config/database';

// Jahresabschluss: closed years whose data the admin pages load only on demand.
export interface DataArchive {
  id: string;
  label: string;
  period_start: string;
  period_end: string;
  summary?: Record<string, number>;
  created_at?: string;
  created_by?: string;
}

export interface DataArchiveHistoryEntry extends DataArchive {
  restored_at: string | null;
  restored_by: string | null;
  created_by_name: string | null;
  restored_by_name: string | null;
}

export interface DataArchivePreview {
  label: string;
  period_start: string;
  period_end: string;
  counts: Record<string, number>;
  existing_archive_id: string | null;
  existing_period_end: string | null;
}

export const ARCHIVE_COUNT_LABELS: Array<[string, string]> = [
  ['wellen', 'Wellen'],
  ['wellen_submissions', 'Vorbestellungen'],
  ['wellen_photos', 'Wellen-Fotos'],
  ['vorverkauf_entries', 'Vorverkauf / Produktersatz'],
  ['nara_incentive_submissions', 'NaRa-Incentive-Einträge'],
  ['fb_responses', 'Fragebogen-Antworten'],
  ['fb_zeiterfassung_submissions', 'Marktbesuche (Zeiterfassung)'],
  ['fb_zusatz_zeiterfassung', 'Zusatz-Zeiteinträge'],
  ['fb_day_tracking', 'Arbeitstage'],
];

const BASE = `${API_BASE_URL}/data-archives`;

async function readJson<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((body as any)?.error || 'Die Anfrage ist fehlgeschlagen.');
  return body as T;
}

let cache: Promise<DataArchive[]> | null = null;
const listeners = new Set<() => void>();

export const dataArchiveService = {
  async list(): Promise<{ archives: DataArchive[]; history?: DataArchiveHistoryEntry[] }> {
    return readJson(await fetch(BASE));
  },
  /** Active archives, shared by all pages of one session. */
  active(): Promise<DataArchive[]> {
    if (!cache) {
      cache = this.list().then(r => r.archives || []);
      cache.catch(() => { cache = null; });
    }
    return cache;
  },
  invalidate() {
    cache = null;
    listeners.forEach(listener => listener());
  },
  async preview(year: number, periodEnd: string): Promise<DataArchivePreview> {
    return readJson(await fetch(`${BASE}/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ year, period_end: periodEnd }),
    }));
  },
  async create(input: { year: number; periodEnd: string; confirmation: string; expected: Record<string, number> }): Promise<DataArchive> {
    const result = await readJson<DataArchive>(await fetch(BASE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ year: input.year, period_end: input.periodEnd, confirmation: input.confirmation, expected: input.expected }),
    }));
    this.invalidate();
    return result;
  },
  async restore(id: string, confirmation: string): Promise<DataArchive> {
    const result = await readJson<DataArchive>(await fetch(`${BASE}/${id}/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmation }),
    }));
    this.invalidate();
    return result;
  },
};

/** Fetches an archive-scoped list endpoint (?archive=<id>) and parses JSON. */
export async function fetchArchived<T>(url: string, archiveId: string): Promise<T> {
  const separator = url.includes('?') ? '&' : '?';
  return readJson<T>(await fetch(`${url}${separator}archive=${encodeURIComponent(archiveId)}`));
}

export function useDataArchives(): DataArchive[] {
  const [archives, setArchives] = useState<DataArchive[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () => {
      dataArchiveService.active().then(list => { if (alive) setArchives(list); }).catch(() => {
        // Without the list the page simply shows no archive rows.
        if (alive) setArchives([]);
      });
    };
    load();
    listeners.add(load);
    return () => { alive = false; listeners.delete(load); };
  }, []);
  return archives;
}

export const formatArchiveDate = (date: string) => {
  const [y, m, d] = date.split('-');
  return `${d}.${m}.${y}`;
};

export const formatArchivePeriod = (archive: Pick<DataArchive, 'period_start' | 'period_end'>) =>
  `${formatArchiveDate(archive.period_start)} – ${formatArchiveDate(archive.period_end)}`;


export { archiveDayOf, splitByArchives, type ArchiveTimelineSegment } from '../utils/archiveTimeline';
