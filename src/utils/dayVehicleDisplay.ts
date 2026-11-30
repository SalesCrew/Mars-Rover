// Day-level car use may begin after a no-car morning.
export function carTravelStart(time: string | null | undefined, anchor?: string | null): string {
  if (!time) return anchor || '';
  return anchor && anchor.slice(0,5) > time.slice(0,5) ? anchor : time;
}
