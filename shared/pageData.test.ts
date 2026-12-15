import { describe, expect, it } from "vitest";
import { PAGE_DATA_ID, pageDataScript, withPageData } from "./pageData";

describe("page data in the HTML", () => {
  const page = { kind: "product" as const, university: "diu", slug: "x-1a2b3c4d", at: 1, data: {} };

  it("cannot close its own script tag, whatever a seller writes", () => {
    const tag = pageDataScript({
      ...page,
      data: { name: "</script><script>alert(1)</script>", d: "a b" },
    });
    expect(tag.match(/<\/script>/g)).toHaveLength(1);
    expect(tag).not.toContain(" ");
    const json = tag.slice(tag.indexOf(">") + 1, -"</script>".length);
    expect(JSON.parse(json).data.name).toBe("</script><script>alert(1)</script>");
  });

  it("goes just before </body>", () => {
    const html = withPageData("<html><body><div id=root></div></body></html>", page);
    expect(html).toMatch(
      new RegExp(
        `<div id=root></div><script type="application/json" id="${PAGE_DATA_ID}">.*</script></body></html>$`,
      ),
    );
  });
});
