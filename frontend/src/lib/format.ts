export function label(value: string): string {
  return value.replaceAll('_', ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

export function absoluteTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unknown time';
  return date.toLocaleString();
}

export function relativeTime(value: string, now = Date.now()): string {
  const timestamp = new Date(value).getTime();
  if (Number.isNaN(timestamp)) return 'Unknown time';
  const seconds = Math.round((now - timestamp) / 1000);
  if (seconds < 45) return 'just now';
  const units: Array<{ seconds: number; label: string }> = [
    { seconds: 31_536_000, label: 'year' },
    { seconds: 2_592_000, label: 'month' },
    { seconds: 604_800, label: 'week' },
    { seconds: 86_400, label: 'day' },
    { seconds: 3_600, label: 'hour' },
    { seconds: 60, label: 'minute' },
  ];
  for (const unit of units) {
    if (Math.abs(seconds) >= unit.seconds) {
      const amount = Math.round(seconds / unit.seconds);
      const word = `${unit.label}${Math.abs(amount) === 1 ? '' : 's'}`;
      return amount < 0 ? `in ${Math.abs(amount)} ${word}` : `${amount} ${word} ago`;
    }
  }
  return 'just now';
}

/** Only in-app paths are navigable, even if the API payload is malformed. */
export function notificationActionHref(actionUrl: string, fallback = '/notifications'): string {
  if (!actionUrl.startsWith('/') || actionUrl.startsWith('//') || actionUrl.startsWith('/\\')) {
    return fallback;
  }
  return actionUrl;
}
