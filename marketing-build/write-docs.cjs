// Writes 20-Day-Campaign/Day-XX/Captions.md and Publishing-Calendar/20-Day-Calendar.md from captions.cjs + rendered files.
const fs = require("fs");
const path = require("path");
const { imageSize } = (() => {
  // Minimal PNG size reader (IHDR).
  return {
    imageSize: (f) => {
      const b = fs.readFileSync(f);
      return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
    },
  };
})();
const CAP = require("./captions.cjs");
const ROOT = path.join(__dirname, "../CampusCart-Marketing");
const PF = { FB: "Facebook", IG: "Instagram", LI: "LinkedIn" };
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const date = (day) => new Date(Date.UTC(2027, 0, day));
const fmt = (d) => `${DOW[d.getUTCDay()]} ${d.getUTCDate()} Jan 2027`;
const times = (d) => {
  const wk = d.getUTCDay() === 5 || d.getUTCDay() === 6;
  return { FB: "8:30 PM", IG: "9:00 PM", LI: wk ? "11:00 AM" : "10:00 AM" };
};

const cal = [];
let totals = { FB: 0, IG: 0, LI: 0 };
for (const c of CAP) {
  const dd = String(c.day).padStart(2, "0");
  const dir = path.join(ROOT, "20-Day-Campaign", `Day-${dd}`);
  const d = date(c.day),
    t = times(d);
  let md = `# Day ${dd} — ${c.title}\n\n`;
  md += `- **Date:** ${fmt(d)} (Bangladesh time, GMT+6)\n- **Journey stage:** ${c.stage}\n- **Content type:** ${c.type}\n`;
  md += `- **Posting times:** Facebook ${t.FB} · Instagram ${t.IG} · LinkedIn ${t.LI}\n\n`;
  md += `> Images marked "Illustrative demo · Sample stores" show sample data from a local demo, not real customers, orders or sales. Keep that label in the image and the caption.\n\n`;
  const row = { day: c.day, date: fmt(d), title: c.title, stage: c.stage, type: c.type };
  for (const p of ["FB", "IG", "LI"]) {
    const x = c[p];
    const files = fs
      .readdirSync(path.join(dir, PF[p]))
      .filter((f) => /\.(png|jpe?g)$/.test(f))
      .sort();
    if (!files.length) throw new Error(`no images for day ${c.day} ${p}`);
    totals[p] += files.length;
    const dims = [
      ...new Set(
        files.map((f) => {
          const s = imageSize(path.join(dir, PF[p], f));
          return `${s.w}×${s.h}`;
        }),
      ),
    ].join(", ");
    const fmtLabel =
      files.length > 1
        ? `Carousel / multi-image post (${files.length} images)`
        : "Single image post";
    md += `---\n\n## ${PF[p]}\n\n`;
    md += `| Field | Detail |\n|---|---|\n`;
    md += `| Day | ${c.day} |\n| Platform | ${PF[p]} |\n| Objective | ${x.objective} |\n| Publishing format | ${fmtLabel} |\n| Image count | ${files.length} |\n| Image size | ${dims} px |\n| Post at | ${fmt(d)}, ${t[p]} |\n| CTA | ${x.cta} |\n\n`;
    md += `**Carousel / image order:**\n\n${files.map((f, i) => `${i + 1}. \`${PF[p]}/${f}\``).join("\n")}\n\n`;
    md += `**বাংলা Caption:**\n\n${x.bn}\n\n${x.cta}\n\n${x.tags}\n\n`;
    md += `**English Caption:**\n\n${x.en}\n\n${x.cta}\n\n${x.tags}\n\n`;
    md += `**Hashtags:** ${x.tags}\n\n`;
    if (p === "LI")
      md += `_LinkedIn tip: put the website link in the first comment rather than the post body._\n\n`;
    if (p === "IG")
      md += `_Instagram tip: the link goes in the bio; captions cannot hold clickable links._\n\n`;
    row[p] = {
      n: files.length,
      t: t[p],
      format: files.length > 1 ? `Carousel ${files.length}` : "Single",
    };
  }
  fs.writeFileSync(path.join(dir, "Captions.md"), md);
  cal.push(row);
}

let cm = `# 20-Day Publishing Calendar\n\nSuggested start: **Friday 1 January 2027** (Day 1) to **Wednesday 20 January 2027** (Day 20). All times are Bangladesh time (GMT+6).\n\n`;
cm += `The start date is chosen so the "no platform fee in January" copy (Days 14 and 20) is true on the day it is posted. If you start on another date, re-check that copy against the fee rules in force at that time.\n\n`;
cm += `Times follow the research in \`Marketing-Research/Content-Strategy.md\`: evenings for Facebook and Instagram, late morning on working days for LinkedIn (Bangladesh's weekend is Friday–Saturday, so LinkedIn moves to 11:00 AM on those days). After the first week, move posts to the hours your own Page/Account Insights show as best.\n\n`;
cm += `| Day | Date | Theme | Stage | Facebook | Instagram | LinkedIn | Status |\n|---|---|---|---|---|---|---|---|\n`;
for (const r of cal)
  cm += `| ${r.day} | ${r.date} | ${r.title} | ${r.stage} | ${r.FB.t} · ${r.FB.format} | ${r.IG.t} · ${r.IG.format} | ${r.LI.t} · ${r.LI.format} | ☐ |\n`;
cm += `\n**Totals:** Facebook ${totals.FB} images · Instagram ${totals.IG} images · LinkedIn ${totals.LI} images · **${totals.FB + totals.IG + totals.LI} campaign images**.\n\n`;
cm += `## Daily routine\n\n1. Open \`20-Day-Campaign/Day-XX/Captions.md\`.\n2. Upload the images in the listed order.\n3. Paste the Bengali caption, then the English caption, then hashtags (Bengali first, as specified).\n4. LinkedIn: add the link as the first comment.\n5. Reply to comments within the first hour.\n6. Tick the Status column.\n\n## After the 20 days\n\nRecord reach, engagement, saves, shares, link clicks, new followers, sign-ups and new seller applications for each post in a simple sheet, and keep the formats that performed best.\n`;
fs.mkdirSync(path.join(ROOT, "Publishing-Calendar"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "Publishing-Calendar", "20-Day-Calendar.md"), cm);
console.log("totals", totals, "days", cal.length);
