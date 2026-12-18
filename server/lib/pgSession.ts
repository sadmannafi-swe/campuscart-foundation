/**
 * Every PostgreSQL session CampusCart opens runs in UTC.
 *
 * Why: Prisma's pg driver adapter (@prisma/adapter-pg 7.x) assumes the session is in UTC.
 * It sends dates without an offset (so a session in another zone stores them that zone's
 * offset too early) and reads `timestamptz` values by replacing the offset PostgreSQL
 * sends with "+00:00" (so correct values come back that offset too late). Prisma's own
 * round trips then look consistent while the stored instants are wrong, and anything
 * written correctly — `now()` defaults, raw SQL, the MongoDB copy — reads back shifted
 * (Asia/Dhaka: six hours), including session expiry and admin sign-in age.
 *
 * How: the session time zone is set as a connection startup parameter
 * (`options=-c TimeZone=UTC`). Direct connections and Neon's pooler (PgBouncer) both
 * honour it, so pooled and direct connections behave the same. `isUtcTimeZone` lets the
 * app refuse to serve if a session ever reports another zone.
 */
import type pg from "pg";

export const SESSION_TIME_ZONE = "UTC";
const PIN = `-c TimeZone=${SESSION_TIME_ZONE}`;

/** Zone names PostgreSQL reports for UTC (all offset 0, no daylight saving). */
const UTC_NAMES = new Set(
  ["utc", "uct", "gmt", "gmt0", "gmt+0", "gmt-0", "greenwich", "universal", "zulu"].flatMap((n) => [
    n,
    `etc/${n}`,
  ]),
);

/** True for UTC and its aliases (as reported by `current_setting('TimeZone')`). */
export function isUtcTimeZone(name: string): boolean {
  return UTC_NAMES.has(name.trim().toLowerCase());
}

/**
 * `pg` connection settings for a postgres:// URL with the session pinned to UTC.
 *
 * `pg` lets an `options` parameter inside the URL override the `options` setting, so the
 * URL's own value (if any) is moved out of the URL and kept next to the pin.
 */
export function pgConfig<T extends pg.ClientConfig>(
  url: string,
  extra?: Omit<T, "connectionString" | "options">,
): T {
  let connectionString = url;
  let fromUrl = "";
  try {
    const u = new URL(url);
    fromUrl = u.searchParams.get("options") ?? "";
    if (u.searchParams.has("options")) {
      u.searchParams.delete("options");
      connectionString = u.toString();
    }
  } catch {
    // Not a URL pg can be given with extra options (e.g. a socket path): pin anyway.
  }
  const options = [fromUrl.trim(), PIN].filter(Boolean).join(" ");
  return { ...(extra ?? {}), connectionString, options } as T;
}
