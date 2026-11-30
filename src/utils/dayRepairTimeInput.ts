// Keep partial/invalid input visible; never truncate an invalid pasted time.
export function formatDayRepairTimeInput(value: string): string {
  const input = value.trim();
  return /^\d{3,4}$/.test(input) ? `${input.slice(0, 2)}:${input.slice(2)}` : input;
}

export function validDayRepairTime(value: string): boolean {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}
