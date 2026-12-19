const SEGMENT_PATTERN = /^[A-Za-z0-9_-]+$/;

export function catchAllBackendPath(base: string, segments: string[] | undefined): string | null {
  if (!segments || segments.length === 0) return base;
  if (!segments.every((segment) => SEGMENT_PATTERN.test(segment))) return null;
  return `${base}/${segments.join('/')}`;
}
