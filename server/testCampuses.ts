import { afterAll, beforeAll } from "vitest";
import { UNIVERSITIES } from "../shared/universities";

/**
 * Tests of marketplace separation need a second open campus. At launch only DIU is
 * open, so these files open NSU for their own run and close it again afterwards.
 */
export function openCampusForTests(slug: string) {
  const u = UNIVERSITIES.find((x) => x.slug === slug)!;
  const was = u.is_open;
  beforeAll(() => {
    u.is_open = true;
  });
  afterAll(() => {
    u.is_open = was;
  });
}
