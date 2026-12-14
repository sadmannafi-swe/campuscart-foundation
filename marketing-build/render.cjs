// node render.cjs <spec.cjs> [filter]  — renders each {file,w,h,html,transparent,jpg} to CampusCart-Marketing/.
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..", "CampusCart-Marketing");
(async () => {
  const specs = require(path.resolve(process.argv[2]));
  const filter = process.argv[3];
  const b = await chromium.launch();
  const tmp = path.join(__dirname, "_render.html");
  let n = 0;
  for (const s of specs) {
    if (filter && !s.file.includes(filter)) continue;
    const out = path.join(ROOT, s.file);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(tmp, s.html);
    const p = await b.newPage({
      viewport: { width: s.w, height: s.h },
      deviceScaleFactor: s.scale || 1,
    });
    await p.goto("file://" + tmp);
    await p.evaluate(() => document.fonts.ready);
    await p.waitForFunction(() => [...document.images].every((i) => i.complete));
    await p.waitForTimeout(80);
    const bad = await p.evaluate(() =>
      [...document.images].filter((i) => !i.naturalWidth).map((i) => i.src),
    );
    if (bad.length) console.log("MISSING IMG", s.file, bad);
    await p.screenshot({
      path: out,
      omitBackground: !!s.transparent,
      type: s.file.endsWith(".jpg") ? "jpeg" : "png",
      ...(s.file.endsWith(".jpg") ? { quality: 92 } : {}),
    });
    await p.close();
    n++;
  }
  await b.close();
  fs.rmSync(tmp, { force: true });
  console.log("rendered", n);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
