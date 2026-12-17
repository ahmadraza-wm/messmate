type DutyEntry = { type?: string; cycle?: number };

export function dutyCycleNumber(duty: DutyEntry) {
  return Number.isInteger(duty.cycle) && Number(duty.cycle) > 0 ? Number(duty.cycle) : 1;
}

export function currentDutyCycle(duties: DutyEntry[]) {
  return duties.reduce((latest, duty) => !duty.type || duty.type === 'duty' ? Math.max(latest, dutyCycleNumber(duty)) : latest, 1);
}

export function nextDutyDate(date: string) {
  const next = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(next.getTime())) throw new Error('Invalid duty date');
  do { next.setUTCDate(next.getUTCDate() + 1); } while ([0, 5, 6].includes(next.getUTCDay()));
  return next.toISOString().slice(0, 10);
}

export function dutyDayName(date: string) {
  return new Date(`${date}T00:00:00.000Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
}

export function isDutyDate(date: string): boolean {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}
