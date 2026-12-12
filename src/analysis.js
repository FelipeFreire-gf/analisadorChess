import { Chess } from "chess.js";

export const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export const CLASSES = {
  brilliant: { label: "Brilhante", symbol: "!!", color: "#1baca6" },
  great: { label: "Ótimo", symbol: "!", color: "#5c8bb0" },
  best: { label: "Melhor", symbol: "★", color: "#81b64c" },
  excellent: { label: "Excelente", symbol: "👍", color: "#81b64c" },
  good: { label: "Bom", symbol: "✓", color: "#95b776" },
  inaccuracy: { label: "Imprecisão", symbol: "?!", color: "#f7c631" },
  mistake: { label: "Erro", symbol: "?", color: "#ffa459" },
  blunder: { label: "Capivarada", symbol: "??", color: "#fa412d" },
};

/** Converte uma PGN em uma lista de posições e lances. */
export function parseGame(pgn) {
  const chess = new Chess();
  chess.loadPgn(pgn.trim());
  const headers = chess.getHeaders();
  const moves = chess.history({ verbose: true });

  const replay = new Chess(headers.FEN || undefined);
  const fens = [replay.fen()];
  for (const m of moves) {
    replay.move(m.san);
    fens.push(replay.fen());
  }
  return { headers, moves, fens };
}

/** Probabilidade de vitória (0-100) a partir de centipeões (fórmula do Lichess). */
export function cpToWin(cp) {
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

/** Probabilidade de vitória das brancas para uma linha da engine. */
export function lineWinWhite(line) {
  if (line.mate != null) return line.mate > 0 ? 100 : 0;
  return cpToWin(line.cp);
}

/** Texto de avaliação, ex: "+1.25", "-M3", "1-0". */
export function evalText(ev) {
  if (!ev) return "…";
  if (ev.terminal) return ev.result;
  const top = ev.lines[0];
  if (!top) return "0.00";
  if (top.mate != null) return `${top.mate > 0 ? "+" : "-"}M${Math.abs(top.mate)}`;
  const v = top.cp / 100;
  return `${v > 0 ? "+" : ""}${v.toFixed(2)}`;
}

/** Avaliação de uma posição terminal (mate, afogamento, etc.) sem a engine. */
function terminalEval(fen) {
  const c = new Chess(fen);
  if (c.isCheckmate()) {
    const whiteLost = c.turn() === "w";
    return { terminal: true, winWhite: whiteLost ? 0 : 100, result: whiteLost ? "0-1" : "1-0", lines: [] };
  }
  if (c.isDraw() || c.isStalemate()) {
    return { terminal: true, winWhite: 50, result: "½-½", lines: [] };
  }
  return null;
}

/**
 * Detecta se o lance entrega material (sacrifício): a peça movida pode ser
 * capturada pelo adversário com perda líquida de material para quem jogou.
 */
function isSacrifice(fenAfter, move) {
  if (move.piece === "p" || move.piece === "k") return false;
  const c = new Chess(fenAfter);
  const me = move.color;
  const opp = me === "w" ? "b" : "w";
  const sq = move.to;
  const movedValue = PIECE_VALUE[move.promotion || move.piece];
  const capturedValue = move.captured ? PIECE_VALUE[move.captured] : 0;

  const attackers = c.attackers(sq, opp);
  if (attackers.length === 0) return false;
  const defenders = c.attackers(sq, me);

  const attackerValues = attackers
    .map((s) => c.get(s))
    .map((p) => (p.type === "k" ? (defenders.length ? Infinity : 0) : PIECE_VALUE[p.type]));
  const minAttacker = Math.min(...attackerValues);
  if (!Number.isFinite(minAttacker)) return false;

  const net = defenders.length
    ? capturedValue - movedValue + minAttacker
    : capturedValue - movedValue;
  return net <= -1;
}

function sameMove(uci, move) {
  if (!uci) return false;
  return uci === move.from + move.to + (move.promotion || "");
}

function uciToSan(fen, uci) {
  try {
    const c = new Chess(fen);
    const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return m.san;
  } catch {
    return uci;
  }
}

/** Converte uma linha principal (PV) em SAN. */
export function pvToSan(fen, pv, max = 6) {
  const c = new Chess(fen);
  const out = [];
  for (const uci of pv.slice(0, max)) {
    try {
      out.push(c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san);
    } catch {
      break;
    }
  }
  return out;
}

export function moveAccuracy(loss) {
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));
}

/**
 * Analisa a partida inteira. onProgress(done, total) é chamado a cada posição.
 */
export async function analyzeGame(engine, game, depth, onProgress) {
  const { fens, moves } = game;
  const evals = [];
  for (let i = 0; i < fens.length; i++) {
    const term = terminalEval(fens[i]);
    if (term) {
      evals.push(term);
    } else {
      const res = await engine.analyze(fens[i], depth);
      evals.push({ ...res, winWhite: res.lines[0] ? lineWinWhite(res.lines[0]) : 50 });
    }
    // onProgress pode retornar false para cancelar a análise
    if (onProgress?.(i + 1, fens.length) === false) throw new Error("cancelada");
  }

  const results = moves.map((move, i) => {
    const before = evals[i];
    const after = evals[i + 1];
    const sign = move.color === "w" ? 1 : -1;
    const toMover = (w) => (sign === 1 ? w : 100 - w);

    const winBefore = toMover(before.winWhite);
    const winAfter = toMover(after.winWhite);
    const loss = Math.max(0, winBefore - winAfter);

    const bestUci = before.lines[0]?.pv[0];
    const isBest = sameMove(bestUci, move) || (after.terminal && after.result !== "½-½");
    const secondWin = before.lines[1] ? toMover(lineWinWhite(before.lines[1])) : null;

    let cls;
    if ((isBest || loss < 2) && winAfter >= 35 && winBefore < 98 && isSacrifice(fens[i + 1], move)) {
      cls = "brilliant";
    } else if (isBest && secondWin != null && winBefore - secondWin >= 15 && winBefore < 98) {
      cls = "great";
    } else if (isBest) cls = "best";
    else if (loss < 2) cls = "excellent";
    else if (loss < 5) cls = "good";
    else if (loss < 10) cls = "inaccuracy";
    else if (loss < 20) cls = "mistake";
    else cls = "blunder";

    return {
      cls,
      loss,
      accuracy: moveAccuracy(loss),
      bestUci,
      bestSan: bestUci ? uciToSan(fens[i], bestUci) : null,
      bestLine: before.lines[0] ? pvToSan(fens[i], before.lines[0].pv) : [],
    };
  });

  return { evals, results };
}

/** Resumo por jogador: precisão e contagem de cada classificação. */
export function summarize(moves, results) {
  const sum = { w: { counts: {}, acc: [] }, b: { counts: {}, acc: [] } };
  results.forEach((r, i) => {
    const s = sum[moves[i].color];
    s.counts[r.cls] = (s.counts[r.cls] || 0) + 1;
    s.acc.push(r.accuracy);
  });
  for (const c of ["w", "b"]) {
    const a = sum[c].acc;
    sum[c].accuracy = a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  }
  return sum;
}
