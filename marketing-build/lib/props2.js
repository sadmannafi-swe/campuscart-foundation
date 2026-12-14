// More studio-style product renders for the marketing demo (1000x1000 unless noted).
(function (g) {
  const sh = (cx, cy, w, h, o = 0.3) =>
    `<ellipse cx="${cx}" cy="${cy}" rx="${w}" ry="${h}" fill="url(#sh)" opacity="${o}"/>`;
  const defs = `<defs>
    <radialGradient id="sh"><stop offset="0" stop-color="#1b2440"/><stop offset="1" stop-color="#1b2440" stop-opacity="0"/></radialGradient>
    <linearGradient id="navy" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#34406a"/><stop offset="1" stop-color="#151d36"/></linearGradient>
    <linearGradient id="navy2" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#2a3558"/><stop offset="1" stop-color="#121a30"/></linearGradient>
    <linearGradient id="gold" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#ffd86a"/><stop offset="1" stop-color="#e0a419"/></linearGradient>
    <linearGradient id="silver" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#f3f5f9"/><stop offset=".6" stop-color="#d3d8e2"/><stop offset="1" stop-color="#aeb5c4"/></linearGradient>
    <linearGradient id="screenG" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#1d2a4f"/><stop offset="1" stop-color="#0c1226"/></linearGradient>
    <linearGradient id="leather" x1="0" x2="1"><stop offset="0" stop-color="#7a4a2a"/><stop offset="1" stop-color="#4c2b16"/></linearGradient>
    <linearGradient id="cream" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#fbf6ea"/><stop offset="1" stop-color="#e6dcc6"/></linearGradient>
    <linearGradient id="green" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#3f9a6b"/><stop offset="1" stop-color="#226245"/></linearGradient>
    <linearGradient id="wall" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#f4efe6"/><stop offset="1" stop-color="#e8e0d2"/></linearGradient>
    <linearGradient id="floor" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#c89a6a"/><stop offset="1" stop-color="#a8784c"/></linearGradient>
    <linearGradient id="sky" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#a8d3f2"/><stop offset="1" stop-color="#e3f1fb"/></linearGradient>
  </defs>`;
  const items = {
    headphones: {
      bg: "radial-gradient(120% 90% at 30% 20%,#eef2fb,#cfd8ea)",
      svg: `${sh(500, 820, 300, 40)}
      <path d="M260 560 C 250 300, 750 300, 740 560" fill="none" stroke="url(#navy)" stroke-width="46" stroke-linecap="round"/>
      <path d="M300 520 C 300 340, 700 340, 700 520" fill="none" stroke="#e7b43c" stroke-width="10" stroke-linecap="round" opacity=".9"/>
      <rect x="200" y="520" width="150" height="250" rx="70" fill="url(#navy2)"/>
      <rect x="650" y="520" width="150" height="250" rx="70" fill="url(#navy2)"/>
      <rect x="320" y="545" width="46" height="200" rx="22" fill="#0e1428"/>
      <rect x="634" y="545" width="46" height="200" rx="22" fill="#0e1428"/>
      <circle cx="275" cy="645" r="28" fill="#e7b43c"/><circle cx="725" cy="645" r="28" fill="#e7b43c"/>
      <path d="M230 560 C 240 540, 280 530, 300 540" stroke="#ffffff" stroke-opacity=".25" stroke-width="8" fill="none" stroke-linecap="round"/>`,
    },
    backpack: {
      bg: "radial-gradient(120% 90% at 70% 15%,#fff6dc,#f0d99a)",
      svg: `${sh(500, 860, 260, 40)}
      <path d="M380 250 C 380 160, 620 160, 620 250" fill="none" stroke="#141b33" stroke-width="30"/>
      <path d="M300 330 C 300 250, 700 250, 700 330 L 720 780 C 720 830, 280 830, 280 780 Z" fill="url(#navy)"/>
      <path d="M330 360 C 330 300, 670 300, 670 360 L 670 470 L 330 470 Z" fill="#2d3961"/>
      <path d="M340 560 L 660 560 L 650 770 C 650 790, 350 790, 350 770 Z" fill="#1f2846"/>
      <rect x="340" y="556" width="320" height="16" rx="8" fill="#e7b43c"/>
      <rect x="480" y="600" width="40" height="70" rx="12" fill="#e7b43c"/>
      <path d="M280 420 L 240 760" stroke="#0e1428" stroke-width="22" stroke-linecap="round"/>
      <path d="M720 420 L 760 760" stroke="#0e1428" stroke-width="22" stroke-linecap="round"/>
      <path d="M320 330 C 340 300, 400 290, 440 295" stroke="#fff" stroke-opacity=".18" stroke-width="10" fill="none" stroke-linecap="round"/>`,
    },
    laptop: {
      bg: "radial-gradient(120% 90% at 30% 20%,#f2f4f8,#d4d9e3)",
      svg: `${sh(500, 790, 400, 44)}
      <rect x="210" y="240" width="580" height="380" rx="22" fill="#2a2f3a"/>
      <rect x="230" y="260" width="540" height="340" rx="8" fill="url(#screenG)"/>
      <circle cx="500" cy="250" r="5" fill="#555"/>
      <g transform="translate(500 430)"><g fill="#F4B400">${[0, 60, 120, 180, 240, 300].map((r) => `<path transform="rotate(${r}) scale(2.6)" d="M0 -4 C 6 -9, 7 -17, 0 -22 C -7 -17, -6 -9, 0 -4 Z"/>`).join("")}</g><circle r="19" fill="#B7790A"/><circle r="10" fill="#14213D"/></g>
      <path d="M140 640 L 860 640 L 820 720 C 815 735, 185 735, 180 720 Z" fill="url(#silver)"/>
      <rect x="210" y="620" width="580" height="24" rx="6" fill="#c2c8d4"/>
      <rect x="430" y="690" width="140" height="18" rx="9" fill="#b7bdca"/>`,
    },
    hoodie: {
      bg: "radial-gradient(120% 90% at 70% 15%,#eef7f1,#c9e2d3)",
      svg: `${sh(500, 880, 300, 40)}
      <path d="M380 200 C 400 140, 600 140, 620 200 L 640 260 L 360 260 Z" fill="#232d4f"/>
      <path d="M300 250 L 380 210 C 420 290, 580 290, 620 210 L 700 250 L 860 560 L 770 610 L 700 470 L 700 820 C 700 845, 300 845, 300 820 L 300 470 L 230 610 L 140 560 Z" fill="url(#navy)"/>
      <path d="M410 230 C 430 300, 570 300, 590 230" fill="none" stroke="#141b33" stroke-width="14"/>
      <path d="M470 300 L 465 400 M530 300 L 535 400" stroke="#e7b43c" stroke-width="7" stroke-linecap="round"/>
      <circle cx="465" cy="408" r="9" fill="#e7b43c"/><circle cx="535" cy="408" r="9" fill="#e7b43c"/>
      <path d="M380 640 L 620 640 L 640 760 L 360 760 Z" fill="#1d2645"/>
      <text x="500" y="560" text-anchor="middle" font-family="Bricolage Grotesque" font-weight="800" font-size="50" fill="#e7b43c" letter-spacing="3">CLASS OF 27</text>`,
    },
    stationery: {
      bg: "radial-gradient(120% 90% at 30% 20%,#fff5ef,#f2d6c8)",
      svg: `${sh(470, 820, 320, 40)}
      <g transform="rotate(-8 450 560)">
        <rect x="230" y="300" width="420" height="500" rx="20" fill="url(#green)"/>
        <rect x="230" y="300" width="60" height="500" rx="12" fill="#1a4a33"/>
        ${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<circle cx="260" cy="${340 + i * 58}" r="9" fill="#e9eef3"/>`).join("")}
        <rect x="340" y="380" width="250" height="70" rx="10" fill="#f6f1e5"/>
        <rect x="360" y="404" width="160" height="10" rx="5" fill="#2a3a30"/><rect x="360" y="426" width="110" height="8" rx="4" fill="#8aa596"/>
      </g>
      <g transform="rotate(14 640 560)">
        <rect x="600" y="300" width="34" height="460" rx="12" fill="#e7b43c"/><path d="M600 760 L 617 820 L 634 760 Z" fill="#f2d3a0"/><path d="M611 800 L 617 820 L 623 800 Z" fill="#222"/>
        <rect x="660" y="320" width="34" height="440" rx="12" fill="#20294a"/><path d="M660 760 L 677 820 L 694 760 Z" fill="#c9cfdc"/>
        <rect x="720" y="340" width="34" height="420" rx="12" fill="#c63a3a"/><path d="M720 760 L 737 820 L 754 760 Z" fill="#f2d3a0"/>
      </g>`,
    },
    watch: {
      bg: "radial-gradient(120% 90% at 70% 20%,#f3f1ec,#dcd5c8)",
      svg: `${sh(500, 840, 220, 34)}
      <rect x="425" y="120" width="150" height="260" rx="30" fill="url(#leather)"/>
      <rect x="425" y="620" width="150" height="240" rx="30" fill="url(#leather)"/>
      ${[0, 1, 2, 3].map((i) => `<rect x="${492}" y="${680 + i * 40}" width="16" height="16" rx="8" fill="#2b170b"/>`).join("")}
      <circle cx="500" cy="500" r="185" fill="url(#gold)"/>
      <circle cx="500" cy="500" r="160" fill="#f9f7f1"/>
      <circle cx="500" cy="500" r="150" fill="none" stroke="#e5dfcf" stroke-width="2"/>
      ${Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return `<rect x="496" y="360" width="8" height="${i % 3 === 0 ? 30 : 16}" rx="3" fill="#20294a" transform="rotate(${i * 30} 500 500)"/>`;
      }).join("")}
      <path d="M500 500 L 500 400" stroke="#20294a" stroke-width="12" stroke-linecap="round"/>
      <path d="M500 500 L 590 540" stroke="#20294a" stroke-width="9" stroke-linecap="round"/>
      <path d="M500 520 L 500 380" stroke="#d9a12a" stroke-width="4" stroke-linecap="round" transform="rotate(130 500 500)"/>
      <circle cx="500" cy="500" r="14" fill="#20294a"/><rect x="680" y="480" width="34" height="40" rx="8" fill="#d39e2c"/>`,
    },
    lamp: {
      bg: "radial-gradient(90% 80% at 62% 32%,#fff3c9,#e9d7a8 70%,#d7c290)",
      svg: `${sh(470, 830, 250, 36)}
      <ellipse cx="470" cy="800" rx="170" ry="34" fill="url(#navy2)"/>
      <path d="M470 790 L 430 520 L 620 330" fill="none" stroke="url(#navy)" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="430" cy="520" r="24" fill="#e7b43c"/><circle cx="620" cy="330" r="20" fill="#e7b43c"/>
      <path d="M560 300 L 760 250 L 820 420 L 600 430 Z" fill="url(#navy)"/>
      <ellipse cx="712" cy="428" rx="110" ry="22" fill="#fff6c8"/>
      <path d="M610 432 L 520 760 L 930 760 L 820 426 Z" fill="#fff3b0" opacity=".35"/>`,
    },
    keyboard: {
      bg: "radial-gradient(120% 90% at 30% 20%,#eef1f7,#cdd4e2)",
      svg: `${sh(500, 760, 420, 40)}
      <g transform="skewX(-12) translate(110 0)">
      <rect x="120" y="360" width="700" height="330" rx="34" fill="url(#navy)"/>
      ${Array.from({ length: 4 }, (_, r) => Array.from({ length: 12 }, (_, c) => `<rect x="${150 + c * 54}" y="${392 + r * 64}" width="44" height="52" rx="10" fill="${(r === 0 && c === 0) || (r === 3 && c > 3 && c < 8) ? "#e7b43c" : "#e9edf5"}"/>`).join("")).join("")}
      </g>`,
    },
    bottle: {
      bg: "radial-gradient(120% 90% at 70% 15%,#eaf6fb,#bfe0ee)",
      svg: `${sh(500, 860, 160, 30)}
      <rect x="440" y="130" width="120" height="70" rx="20" fill="#20294a"/>
      <rect x="455" y="190" width="90" height="40" rx="10" fill="#c9cfdc"/>
      <path d="M390 300 C 390 230, 610 230, 610 300 L 610 800 C 610 850, 390 850, 390 800 Z" fill="url(#green)"/>
      <rect x="390" y="430" width="220" height="170" fill="#f7f3e8"/>
      <g transform="translate(500 515)"><g fill="#F4B400">${[0, 60, 120, 180, 240, 300].map((r) => `<path transform="rotate(${r}) scale(2.2)" d="M0 -4 C 6 -9, 7 -17, 0 -22 C -7 -17, -6 -9, 0 -4 Z"/>`).join("")}</g><circle r="16" fill="#B7790A"/><circle r="8" fill="#14213D"/></g>
      <path d="M410 320 L 410 780" stroke="#fff" stroke-opacity=".25" stroke-width="16" stroke-linecap="round"/>`,
    },
    tote: {
      bg: "radial-gradient(120% 90% at 30% 20%,#fdf2f4,#efcfd6)",
      svg: `${sh(500, 870, 270, 36)}
      <path d="M390 380 C 390 200, 610 200, 610 380" fill="none" stroke="#d8c7a4" stroke-width="26"/>
      <path d="M270 360 L 730 360 L 760 840 L 240 840 Z" fill="url(#cream)"/>
      <text x="500" y="560" text-anchor="middle" font-family="Anek Bangla" font-weight="800" font-size="120" fill="#20294a">ক্যাম্পাস</text>
      <text x="500" y="690" text-anchor="middle" font-family="Anek Bangla" font-weight="700" font-size="92" fill="#c84a3a">জীবন</text>
      <path d="M330 730 C 420 760, 580 760, 670 730" stroke="#e7b43c" stroke-width="12" fill="none" stroke-linecap="round"/>`,
    },
    room: {
      bg: "#efe7da",
      svg: `<rect width="1000" height="1000" fill="url(#wall)"/>
      <rect y="700" width="1000" height="300" fill="url(#floor)"/>
      <rect x="560" y="150" width="330" height="300" rx="8" fill="#fff"/><rect x="580" y="170" width="290" height="260" fill="url(#sky)"/>
      <path d="M725 170 L725 430 M580 300 L870 300" stroke="#fff" stroke-width="10"/>
      <path d="M560 140 L 600 470 L 520 470 Z" fill="#f1c76a" opacity=".85"/><path d="M890 140 L 850 470 L 930 470 Z" fill="#f1c76a" opacity=".85"/>
      <rect x="60" y="520" width="440" height="200" rx="18" fill="#7a5a3c"/>
      <rect x="70" y="500" width="420" height="120" rx="22" fill="#f7f4ee"/>
      <rect x="90" y="470" width="150" height="70" rx="26" fill="#ffffff"/>
      <rect x="230" y="540" width="270" height="90" rx="14" fill="#3e5a8f"/>
      <rect x="40" y="360" width="30" height="360" rx="10" fill="#6b4c31"/>
      <rect x="600" y="560" width="320" height="22" rx="6" fill="#8b6542"/>
      <rect x="620" y="580" width="18" height="150" fill="#6b4c31"/><rect x="882" y="580" width="18" height="150" fill="#6b4c31"/>
      <rect x="700" y="470" width="120" height="90" rx="8" fill="#2a2f3a"/><rect x="708" y="478" width="104" height="70" fill="#1d2a4f"/>
      <rect x="640" y="520" width="40" height="40" rx="6" fill="#3f9a6b"/><path d="M660 520 C 640 470, 680 470, 660 520" fill="#3f9a6b"/>
      <ellipse cx="500" cy="860" rx="260" ry="60" fill="#e9d8bf" opacity=".7"/>`,
    },
    room2: {
      bg: "#e9eef3",
      svg: `<rect width="1000" height="1000" fill="#eef1f4"/>
      <rect y="680" width="1000" height="320" fill="#d7dbe2"/>
      ${[0, 1, 2, 3, 4, 5, 6].map((i) => `<rect x="${i * 150}" y="680" width="2" height="320" fill="#c4c9d2"/>`).join("")}
      <rect x="380" y="140" width="240" height="280" rx="8" fill="#fff"/><rect x="398" y="158" width="204" height="244" fill="url(#sky)"/><path d="M500 158 L500 402" stroke="#fff" stroke-width="8"/>
      ${[
        [60, "#c84a3a"],
        [600, "#3e5a8f"],
      ]
        .map(
          ([x, c]) => `
        <rect x="${x}" y="540" width="340" height="170" rx="14" fill="#9aa3b2"/>
        <rect x="${x + 10}" y="510" width="320" height="110" rx="20" fill="#fbfbfd"/>
        <rect x="${x + 25}" y="485" width="120" height="58" rx="22" fill="#fff"/>
        <rect x="${x + 140}" y="560" width="190" height="70" rx="12" fill="${c}"/>
        <rect x="${x}" y="400" width="22" height="310" rx="8" fill="#8a93a3"/>`,
        )
        .join("")}
      <rect x="455" y="600" width="90" height="110" rx="8" fill="#b88a5c"/><rect x="465" y="615" width="70" height="8" rx="4" fill="#8b6542"/>
      <circle cx="500" cy="585" r="22" fill="#fff6c8"/>`,
    },
  };
  g.PropArt2 = {
    names: Object.keys(items),
    photo(name, size = 1000) {
      const it = items[name];
      return `<div style="width:${size}px;height:${size}px;background:${it.bg};position:relative;overflow:hidden">
        <svg viewBox="0 0 1000 1000" width="${size}" height="${size}" style="position:absolute;inset:0">${defs}${it.svg}</svg></div>`;
    },
  };
})(window);
