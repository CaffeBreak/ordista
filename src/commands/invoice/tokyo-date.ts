export const toTokyoDate = (date: Date): string => {
  const parts = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const { year, month, day } = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );

  return `${year}-${month}-${day}`;
};
