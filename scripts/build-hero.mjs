import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORTRAIT = JSON.parse(readFileSync(resolve(ROOT, 'data/portrait-ascii.json'), 'utf8'));

// Exact pixel-block BREAD wordmark geometry from bread.build/artwork/wordmark/bread-shadow.svg
const WORDMARK_CELLS = [
  // B
  [0,0],[10,0],[20,0],[30,0],[0,10],[40,10],[0,20],[10,20],[20,20],[30,20],[0,30],[40,30],[0,40],[10,40],[20,40],[30,40],
  // R
  [60,0],[70,0],[80,0],[90,0],[60,10],[100,10],[60,20],[70,20],[80,20],[90,20],[60,30],[80,30],[60,40],[90,40],
  // E
  [120,0],[130,0],[140,0],[150,0],[160,0],[120,10],[120,20],[130,20],[140,20],[150,20],[120,30],[120,40],[130,40],[140,40],[150,40],[160,40],
  // A
  [190,0],[200,0],[210,0],[180,10],[220,10],[180,20],[190,20],[200,20],[210,20],[220,20],[180,30],[220,30],[180,40],[220,40],
  // D
  [240,0],[250,0],[260,0],[270,0],[240,10],[280,10],[240,20],[280,20],[240,30],[280,30],[240,40],[250,40],[260,40],[270,40],
];

const THEMES = {
  dark: {
    paper: '#141c17',
    line: '#2e3c33',
    hairline: '#26332b',
    ink: '#ecebe1',
    muted: '#b3baad',
    ascii: '#7a8177',
    shadow: '#3b4a40',
    accent: '#d4a359',
    eyebrow: '#96a091',
  },
  light: {
    paper: '#f7f6f1',
    line: '#d8dbd0',
    hairline: '#e2e4da',
    ink: '#26372c',
    muted: '#555f52',
    ascii: '#8f958b',
    shadow: '#c8cdc2',
    accent: '#a8762d',
    eyebrow: '#687364',
  },
};

const esc = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function toneClass(ch) {
  if (ch === ' ') return 'sp';
  if ('.:-=+'.includes(ch)) return 't1';
  if ('YCIFS'.includes(ch)) return 't2';
  return 't3';
}

function buildPortraitLines(lines, startX, startY, rowHeight) {
  return lines
    .map((line, idx) => {
      const y = (startY + idx * rowHeight).toFixed(1);
      // Group consecutive characters by tone class to keep SVG compact and crisp
      const runs = [];
      let curCls = null;
      let curBuf = '';
      for (const ch of line) {
        const cls = toneClass(ch);
        if (cls === curCls) {
          curBuf += ch;
        } else {
          if (curBuf) runs.push({ cls: curCls, text: curBuf });
          curCls = cls;
          curBuf = ch;
        }
      }
      if (curBuf) runs.push({ cls: curCls, text: curBuf });

      // Trim trailing spaces so we don't emit pointless trailing tspans
      while (runs.length && runs.at(-1).cls === 'sp') runs.pop();
      if (!runs.length) return '';

      const spans = runs
        .map(({ cls, text }) =>
          cls === 'sp'
            ? `<tspan>${esc(text)}</tspan>`
            : `<tspan class="${cls}">${esc(text)}</tspan>`
        )
        .join('');

      return `      <text x="${startX}" y="${y}" xml:space="preserve">${spans}</text>`;
    })
    .filter(Boolean)
    .join('\n');
}

function buildWordmarkRects() {
  return WORDMARK_CELLS.map(
    ([x, y]) => `<rect x="${x}" y="${y}" width="10" height="10" rx="1.2"/>`
  ).join('');
}

function renderHeroSvg(mode) {
  const t = THEMES[mode];
  const wordmarkRects = buildWordmarkRects();
  const portraitSvg = buildPortraitLines(PORTRAIT.lines, 540, 26, 9.65);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="288" viewBox="0 0 880 288" role="img" aria-label="BREAD — 0xBreadguy on GitHub">
  <title>BREAD — 0xBreadguy</title>
  <defs>
    <clipPath id="card-clip">
      <rect x="1" y="1" width="878" height="286" rx="13"/>
    </clipPath>
  </defs>
  <style>
    .eyebrow {
      font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, 'DejaVu Sans Mono', monospace;
      font-size: 11px;
      font-weight: 500;
      letter-spacing: 1.6px;
      fill: ${t.eyebrow};
    }
    .greeting {
      font-family: Georgia, 'Iowan Old Style', 'Palatino Linotype', 'Times New Roman', serif;
      font-size: 24px;
      font-weight: 400;
      fill: ${t.ink};
      letter-spacing: -0.2px;
    }
    .greeting-em {
      font-style: italic;
    }
    .deck {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif;
      font-size: 14.5px;
      font-weight: 400;
      fill: ${t.muted};
    }
    .meta {
      font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, 'DejaVu Sans Mono', monospace;
      font-size: 11px;
      font-weight: 400;
      letter-spacing: 0.7px;
      fill: ${t.ascii};
    }
    .ascii text {
      font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, 'DejaVu Sans Mono', monospace;
      font-size: 8.9px;
      font-weight: 500;
      white-space: pre;
    }
    .t1 { fill: ${t.ascii}; opacity: 0.56; }
    .t2 { fill: ${t.muted}; opacity: 0.82; }
    .t3 { fill: ${t.ink}; opacity: 0.96; }
    .wm-shadow { fill: ${t.shadow}; }
    .wm-front { fill: ${t.ink}; }
    .dot {
      fill: ${t.accent};
      animation: pulse 4.6s ease-in-out infinite;
    }
    .portrait {
      animation: breath 6.4s ease-in-out infinite;
    }
    @keyframes pulse {
      0%, 100% { opacity: 0.95; }
      50% { opacity: 0.45; }
    }
    @keyframes breath {
      0%, 100% { transform: translateY(0px); }
      50% { transform: translateY(-2px); }
    }
    @media (prefers-reduced-motion: reduce) {
      .dot, .portrait { animation: none; }
    }
  </style>

  <!-- Card frame -->
  <rect x="0.5" y="0.5" width="879" height="287" rx="14" fill="${t.paper}" stroke="${t.line}" stroke-width="1"/>

  <g clip-path="url(#card-clip)">
    <!-- Subtle left-column editorial copy -->
    <circle class="dot" cx="50" cy="44" r="3.4"/>
    <text class="eyebrow" x="64" y="48">0XBREADGUY  ·  BREAD.BUILD</text>

    <!-- Exact pixel-block BREAD wordmark -->
    <g transform="translate(46, 68) scale(0.76)">
      <g class="wm-shadow" transform="translate(8, 8)">${wordmarkRects}</g>
      <g class="wm-front">${wordmarkRects}</g>
    </g>

    <!-- Editorial greeting and bio -->
    <text class="greeting" x="46" y="156">Hi, I'm <tspan class="greeting-em">Bread.</tspan></text>
    <text class="deck" x="46" y="185">I build what comes to mind — figure out the product first,</text>
    <text class="deck" x="46" y="206">then work through the underlying structure with my agents.</text>

    <!-- Hairline footer inside left column -->
    <line x1="46" y1="234" x2="466" y2="234" stroke="${t.hairline}" stroke-width="1"/>
    <text class="meta" x="46" y="256">PRODUCT FIRST  ·  BUILT WITH AGENTS</text>

    <!-- Right-side ASCII Bread portrait -->
    <g class="portrait ascii" aria-hidden="true">
${portraitSvg}
    </g>
  </g>
</svg>
`;
}

mkdirSync(resolve(ROOT, 'assets'), { recursive: true });
for (const mode of ['dark', 'light']) {
  const out = resolve(ROOT, `assets/hero-${mode}.svg`);
  writeFileSync(out, renderHeroSvg(mode), 'utf8');
  console.log(`Wrote ${out}`);
}
