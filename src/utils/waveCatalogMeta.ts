export interface WaveCatalogMeta {
  catalogKey?: string | null;
  artikelNr?: string | null;
  catalogVeSize?: number | null;
  catalogOrderPrice?: number | null;
  catalogPriceAvailable?: boolean;
}
export const copyCatalogMeta = (item: WaveCatalogMeta): WaveCatalogMeta => item.catalogKey ? ({
  catalogKey: item.catalogKey, artikelNr: item.artikelNr, catalogVeSize: item.catalogVeSize, catalogOrderPrice: item.catalogOrderPrice,
}) : {};

// What the server reports after saving an existing wave: positions that kept their
// previous article and the pricing of bookings of newly linked positions.
export interface CatalogSaveResult {
  skipped: Array<{ name: string; reason: string }>;
  linked: Array<{ name: string }>;
  pricing: null | { error: string } | { priced: number; kept: number; unresolved: Array<{ name: string | null; reason: string; count: number }> };
}
export function describeCatalogSave(result?: CatalogSaveResult | null): string {
  if (!result) return '';
  const lines: string[] = [];
  const pricing = result.pricing;
  if (pricing && 'error' in pricing) lines.push(pricing.error);
  else if (pricing) {
    lines.push(`${pricing.priced} bisherige ${pricing.priced === 1 ? 'Buchung hat' : 'Buchungen haben'} jetzt den Preis aus der Quartalsliste ihres Buchungsquartals.`);
    if (pricing.kept) lines.push(`${pricing.kept} ${pricing.kept === 1 ? 'Buchung behält ihren' : 'Buchungen behalten ihren'} bisher eingetragenen Preis. Ob er zur Quartalsliste passt, zeigt „Historische Buchungspreise prüfen“ im Quartalskatalog.`);
    if (pricing.unresolved.length) lines.push('', 'Ohne Preis geblieben:',
      ...pricing.unresolved.map(u => `• ${u.name || 'Position'}: ${u.reason} (${u.count} ${u.count === 1 ? 'Buchung' : 'Buchungen'})`));
  }
  if (result.skipped.length) lines.push('', 'Nicht geändert, die Position behält ihren bisherigen Artikel:', ...result.skipped.map(s => `• ${s.name}: ${s.reason}`));
  return lines.join('\n').trim();
}
