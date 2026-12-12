export interface RouteCondition {
  type: "host" | "query" | "header" | "cookie";
  key?: string;
  value?: string;
}
export interface VercelRoute {
  src?: string;
  dest?: string;
  status?: number;
  headers?: Record<string, string>;
  continue?: boolean;
  handle?: string;
  has?: RouteCondition[];
  missing?: RouteCondition[];
}
export interface SeoPageFile {
  path: string;
  query?: [string, string];
  file: string;
}
export const HOME_PATH: "/diu";
export const SITE_HOST: string;
export const PRIVATE_PAGES: string[];
export function routePattern(fullPath: string): string;
export function vercelRoutes(
  csp: string,
  opts?: { appPaths?: string[]; seoPages?: SeoPageFile[] },
): VercelRoute[];
