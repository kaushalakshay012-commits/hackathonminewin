const dayFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
export const dayMS = 86400000;
export const dayNumber = (s: string) => Date.parse(s + "T00:00:00Z") / dayMS;
export const isoDay = (n: number) =>
  new Date(n * dayMS).toISOString().slice(0, 10);
export function validDate(s: string) {
  const n = dayNumber(s);
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isInteger(n) && isoDay(n) === s
  );
}
export const displayDate = (s: string) =>
  dayFormatter.format(dayNumber(s) * dayMS);
export const localDate = (d = new Date()) =>
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
export const pluralize = (n: number, s: string, p: string) =>
  n.toLocaleString("en-IN") + " " + (n === 1 ? s : p);
export const units = (n: number) => Math.round(n).toLocaleString("en-IN");
export const money = (n: number, c = "INR") =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: c,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(n);
export const greeting = (hour: number) =>
  hour >= 4 && hour < 12
    ? "Good morning, planner."
    : hour >= 12 && hour < 17
      ? "Good afternoon, planner."
      : "Good evening, planner.";
