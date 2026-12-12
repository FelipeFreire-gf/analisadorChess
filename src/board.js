import { CLASSES } from "./analysis.js";

const GLYPH = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
const FILES = "abcdefgh";

/** Converte o campo de peças da FEN em um mapa { "e4": { type, color } }. */
function piecesFromFen(fen) {
  const map = {};
  const rows = fen.split(" ")[0].split("/");
  rows.forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        f += Number(ch);
      } else {
        const color = ch === ch.toUpperCase() ? "w" : "b";
        map[FILES[f] + (8 - r)] = { type: ch.toLowerCase(), color };
        f++;
      }
    }
  });
  return map;
}

export class Board {
  constructor(el) {
    this.el = el;
    this.flipped = false;
  }

  /** Coordenadas (0-7) na tela para uma casa, considerando a orientação. */
  coords(square) {
    const f = FILES.indexOf(square[0]);
    const r = Number(square[1]) - 1;
    return this.flipped ? { x: 7 - f, y: r } : { x: f, y: 7 - r };
  }

  render({ fen, lastMove, arrows = [], badge }) {
    const pieces = piecesFromFen(fen);
    const html = [];
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const f = this.flipped ? 7 - x : x;
        const r = this.flipped ? y : 7 - y;
        const sq = FILES[f] + (r + 1);
        const light = (f + r) % 2 === 1;
        const classes = ["sq", light ? "light" : "dark"];
        if (lastMove && (sq === lastMove.from || sq === lastMove.to)) classes.push("last");
        const p = pieces[sq];
        let inner = "";
        if (p) inner += `<span class="piece ${p.color}">${GLYPH[p.type]}</span>`;
        if (x === 0) inner += `<span class="coord rank">${r + 1}</span>`;
        if (y === 7) inner += `<span class="coord file">${FILES[f]}</span>`;
        if (badge && badge.square === sq) {
          const c = CLASSES[badge.cls];
          inner += `<span class="badge" style="background:${c.color}" title="${c.label}">${c.symbol}</span>`;
        }
        html.push(`<div class="${classes.join(" ")}">${inner}</div>`);
      }
    }
    html.push(this.arrowsSvg(arrows));
    this.el.innerHTML = html.join("");
  }

  arrowsSvg(arrows) {
    const parts = arrows.map(({ from, to, color }, i) => {
      const a = this.coords(from);
      const b = this.coords(to);
      const x1 = a.x + 0.5, y1 = a.y + 0.5, x2 = b.x + 0.5, y2 = b.y + 0.5;
      const len = Math.hypot(x2 - x1, y2 - y1);
      // encurta a linha para a ponta da seta não passar do centro da casa
      const ex = x2 - ((x2 - x1) / len) * 0.3;
      const ey = y2 - ((y2 - y1) / len) * 0.3;
      return `
        <defs><marker id="ah${i}" markerWidth="3" markerHeight="3" refX="1.2" refY="1.5" orient="auto">
          <path d="M0,0 L3,1.5 L0,3 z" fill="${color}"/></marker></defs>
        <line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" stroke="${color}" stroke-width="0.17"
          stroke-linecap="round" marker-end="url(#ah${i})" opacity="0.85"/>`;
    });
    return `<svg class="arrows" viewBox="0 0 8 8">${parts.join("")}</svg>`;
  }
}
