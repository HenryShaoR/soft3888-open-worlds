/** Future timestamps are clamped to now; invalid timestamps never break a feed. */
export function formatRelativeTime(createdAt: string, now = Date.now()): string {
  const timestamp = Date.parse(createdAt);
  if (!Number.isFinite(timestamp)) return "Unknown time";
  const seconds = Math.max(0, (now - timestamp) / 1000);
  if (seconds < 60) return "within 1 minute";
  const units: [number, string][] = [
    [60, "minute"],
    [3600, "hour"],
    [86400, "day"],
    [2592000, "month"],
    [31536000, "year"],
  ];
  let unit = units[0];
  for (const candidate of units) {
    if (seconds >= candidate[0]) unit = candidate;
  }
  const count = Math.floor(seconds / unit[0]);
  return `${count} ${unit[1]}${count === 1 ? "" : "s"} ago`;
}
