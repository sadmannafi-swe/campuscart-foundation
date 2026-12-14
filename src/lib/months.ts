/** Month helpers on "YYYY-MM" keys in Bangladesh time (UTC+6, no DST). */
export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
export const dhakaMonthKey = (d = new Date()) => {
  const l = new Date(d.getTime() + 6 * 3600_000);
  return `${l.getUTCFullYear()}-${String(l.getUTCMonth() + 1).padStart(2, "0")}`;
};
export const addMonth = (key: string, n: number) => {
  const [y, m] = key.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
export const isMonthKey = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

/** CampusCart opened in December 2026 (free, like January 2027; fees start February 2027). */
export const FIRST_MONTH = "2026-12";
