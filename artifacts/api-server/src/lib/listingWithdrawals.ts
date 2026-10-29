/** UTC calendar periods with exclusive upper bounds prevent boundary double counts. */
export function withdrawalPeriod(year: number, quarter?: number) {
  if (!Number.isInteger(year) || year < 2020 || year > 2100 ||
      (quarter !== undefined && (!Number.isInteger(quarter) || quarter < 1 || quarter > 4))) {
    throw new Error("Choose a year from 2020–2100 and a quarter from 1–4, or the full year.");
  }
  const month = quarter === undefined ? 0 : (quarter - 1) * 3;
  return {
    start: new Date(Date.UTC(year, month, 1)),
    end: new Date(Date.UTC(year, quarter === undefined ? 12 : month + 3, 1)),
  };
}
