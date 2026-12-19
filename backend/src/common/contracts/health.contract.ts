/** Provider-neutral health result shared by infrastructure checks and health modules. */
export interface DependencyHealthResult {
  status: 'up' | 'down';
  responseTimeMs: number;
  error?: string;
}
