const { chromium } = require("playwright");
const path = require("path");
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1000, height: 1000 } });
  for (const n of [
    "headphones",
    "backpack",
    "laptop",
    "hoodie",
    "stationery",
    "watch",
    "lamp",
    "keyboard",
    "bottle",
    "tote",
    "room",
    "room2",
  ]) {
    await p.goto("file://" + path.resolve(__dirname, "props2.html") + "?n=" + n);
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(100);
    await p.screenshot({ path: `products/${n}.png` });
  }
  await b.close();
})();
