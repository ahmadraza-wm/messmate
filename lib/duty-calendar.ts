type DutyEntry = { type?: string; cycle?: number; date?: string };
export type HolidayCountry = 'IE' | 'US' | 'PK';
export type PublicHoliday = { date: string; name: string };

function dateKey(year: number, month: number, day: number) { return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`; }
function nthWeekday(year: number, month: number, weekday: number, nth: number) {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  return 1 + (weekday - first + 7) % 7 + (nth - 1) * 7;
}
function lastWeekday(year: number, month: number, weekday: number) {
  const last = new Date(Date.UTC(year, month, 0));
  return last.getUTCDate() - (last.getUTCDay() - weekday + 7) % 7;
}
function easterSunday(year: number) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = (h + l - 7 * m + 114) % 31 + 1;
  return new Date(Date.UTC(year, month - 1, day));
}
function offsetDate(date: Date, offset: number) { const next = new Date(date); next.setUTCDate(next.getUTCDate() + offset); return dateKey(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate()); }
function observedUS(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCDay() === 6) date.setUTCDate(date.getUTCDate() - 1);
  if (date.getUTCDay() === 0) date.setUTCDate(date.getUTCDate() + 1);
  return dateKey(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

export function publicHolidays(year: number, country: HolidayCountry = 'IE'): PublicHoliday[] {
  if (country === 'PK') return [
    { date: dateKey(year, 2, 5), name: 'Kashmir Solidarity Day' },
    { date: dateKey(year, 3, 23), name: 'Pakistan Day' },
    { date: dateKey(year, 5, 1), name: 'Labour Day' },
    { date: dateKey(year, 5, 28), name: 'Youm-e-Takbeer' },
    { date: dateKey(year, 8, 14), name: 'Independence Day' },
    { date: dateKey(year, 11, 9), name: 'Allama Iqbal Day' },
    { date: dateKey(year, 12, 25), name: 'Quaid-e-Azam Day / Christmas' },
    { date: dateKey(year, 12, 26), name: 'Day after Christmas (Christian community)' },
  ];
  if (country === 'US') {
    return [
      { date: observedUS(year, 1, 1), name: "New Year's Day" },
      { date: dateKey(year, 1, nthWeekday(year, 1, 1, 3)), name: 'Martin Luther King Jr. Day' },
      { date: dateKey(year, 2, nthWeekday(year, 2, 1, 3)), name: "Washington's Birthday" },
      { date: dateKey(year, 5, lastWeekday(year, 5, 1)), name: 'Memorial Day' },
      { date: observedUS(year, 6, 19), name: 'Juneteenth' },
      { date: observedUS(year, 7, 4), name: 'Independence Day' },
      { date: dateKey(year, 9, nthWeekday(year, 9, 1, 1)), name: 'Labor Day' },
      { date: dateKey(year, 10, nthWeekday(year, 10, 1, 2)), name: 'Columbus Day' },
      { date: observedUS(year, 11, 11), name: 'Veterans Day' },
      { date: dateKey(year, 11, nthWeekday(year, 11, 4, 4)), name: 'Thanksgiving Day' },
      { date: observedUS(year, 12, 25), name: 'Christmas Day' },
    ];
  }
  const febFirstWeekday = new Date(Date.UTC(year, 1, 1)).getUTCDay();
  const brigidDate = febFirstWeekday === 5 ? 1 : nthWeekday(year, 2, 1, 1);
  const easterMonday = offsetDate(easterSunday(year), 1);
  return [
    { date: dateKey(year, 1, 1), name: "New Year's Day" },
    { date: dateKey(year, 2, brigidDate), name: "St Brigid's Day" },
    { date: dateKey(year, 3, 17), name: "St Patrick's Day" },
    { date: easterMonday, name: 'Easter Monday' },
    { date: dateKey(year, 5, nthWeekday(year, 5, 1, 1)), name: 'May Day' },
    { date: dateKey(year, 6, nthWeekday(year, 6, 1, 1)), name: 'June Bank Holiday' },
    { date: dateKey(year, 8, nthWeekday(year, 8, 1, 1)), name: 'August Bank Holiday' },
    { date: dateKey(year, 10, lastWeekday(year, 10, 1)), name: 'October Bank Holiday' },
    { date: dateKey(year, 12, 25), name: 'Christmas Day' },
    { date: dateKey(year, 12, 26), name: "St Stephen's Day" },
  ];
}

export function isPublicHoliday(date: string, country: HolidayCountry = 'IE') {
  const year = Number(date.slice(0, 4));
  return [year - 1, year, year + 1].some(holidayYear => publicHolidays(holidayYear, country).some(holiday => holiday.date === date));
}

export function dutyCycleNumber(duty: DutyEntry) {
  return Number.isInteger(duty.cycle) && Number(duty.cycle) > 0 ? Number(duty.cycle) : 1;
}

export function currentDutyCycle(duties: DutyEntry[]) {
  return duties.reduce((latest, duty) => !duty.type || duty.type === 'duty' ? Math.max(latest, dutyCycleNumber(duty)) : latest, 1);
}

export function blockedDutyDates(duties: DutyEntry[]) {
  return new Set(duties.filter(duty => (duty.type === 'holiday' || duty.type === 'public-holiday') && duty.date).map(duty => duty.date!));
}

export function nextDutyDate(date: string, holidays: ReadonlySet<string> = new Set(), country: HolidayCountry = 'IE') {
  const next = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(next.getTime())) throw new Error('Invalid duty date');
  do { next.setUTCDate(next.getUTCDate() + 1); } while ([0, 5, 6].includes(next.getUTCDay()) || holidays.has(next.toISOString().slice(0, 10)) || isPublicHoliday(next.toISOString().slice(0, 10), country));
  return next.toISOString().slice(0, 10);
}

export function dutyDayName(date: string) {
  return new Date(`${date}T00:00:00.000Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
}

export function isDutyDate(date: string): boolean {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}
