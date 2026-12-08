export interface VercelRoute {
  src?: string;
  dest?: string;
  status?: number;
  headers?: Record<string, string>;
  continue?: boolean;
  handle?: string;
}
export const HOME_PATH: "/diu";
export function vercelRoutes(csp: string): VercelRoute[];
