import "./style.css";
import { Board } from "./board.js";
import { Engine } from "./engine.js";
import { parseGame, analyzeGame, summarize, evalText, pvToSan, CLASSES } from "./analysis.js";
import { gameIdFromLink, recentGames, findGame } from "./chesscom.js";

const $ = (id) => document.getElementById(id);

const board = new Board($("board"));
let engine = null;
let game = null; // { headers, moves, fens }
let analysis = null; // { evals, results }
let ply = 0; // 0 = posição inicial; n = depois do lance n
let analysisRun = 0; // invalida análises antigas quando uma nova começa

// ---------- Navegação / renderização ----------

function goTo(n) {
  if (!game) return;
  ply = Math.max(0, Math.min(game.moves.length, n));
  render();
}

function render() {
  if (!game) {
    board.render({ fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" });
    return;
  }
  const fen = game.fens[ply];
  const move = ply > 0 ? game.moves[ply - 1] : null;
  const result = ply > 0 && analysis ? analysis.results[ply - 1] : null;
  const ev = analysis?.evals[ply];

  const arrows = [];
  // seta verde: o que deveria ter sido jogado no lugar do último lance
  if (result && result.bestUci && !["best", "great", "brilliant"].includes(result.cls)) {
    arrows.push({ from: result.bestUci.slice(0, 2), to: result.bestUci.slice(2, 4), color: "#81b64c" });
  }
  // seta azul: melhor lance na posição atual
  if ($("show-engine").checked && ev?.lines?.[0]) {
    const u = ev.lines[0].pv[0];
    arrows.push({ from: u.slice(0, 2), to: u.slice(2, 4), color: "#4a90d9" });
  }

  board.render({
    fen,
    lastMove: move,
    arrows,
    badge: result ? { square: move.to, cls: result.cls } : null,
  });

  renderPlayers();
  renderEvalBar(ev);
  renderMoveInfo(move, result, ev);
  renderMoveList();
  renderGraph();
}

function renderPlayers() {
  const h = game.headers;
  const white = `<span class="dot w"></span>${h.White || "Brancas"} ${h.WhiteElo ? `(${h.WhiteElo})` : ""}`;
  const black = `<span class="dot b"></span>${h.Black || "Pretas"} ${h.BlackElo ? `(${h.BlackElo})` : ""}`;
  const sum = analysis ? summarize(game.moves, analysis.results) : null;
  const acc = (c) => (sum?.[c].accuracy != null ? `<span class="acc">${sum[c].accuracy.toFixed(1)}%</span>` : "");
  const top = board.flipped ? white + acc("w") : black + acc("b");
  const bottom = board.flipped ? black + acc("b") : white + acc("w");
  $("player-top").innerHTML = top;
  $("player-bottom").innerHTML = bottom;
}

function renderEvalBar(ev) {
  const win = ev ? ev.winWhite : 50;
  $("evalbar-white").style.height = `${win}%`;
  $("evalbar").classList.toggle("flipped", board.flipped);
  $("evalbar-text").textContent = evalText(ev);
}

function renderMoveInfo(move, result, ev) {
  const el = $("move-info");
  if (!move) {
    el.innerHTML = `<p class="muted">Posição inicial. Use ▶ ou a seta → para avançar.</p>` + engineLineHtml(ev);
    return;
  }
  const num = `${Math.ceil(ply / 2)}${move.color === "w" ? "." : "..."}`;
  if (!result) {
    el.innerHTML = `<p><b>${num} ${move.san}</b></p><p class="muted">${analysis ? "" : "Aguardando análise…"}</p>`;
    return;
  }
  const c = CLASSES[result.cls];
  let html = `<div class="cls-head" style="color:${c.color}">
      <span class="badge big" style="background:${c.color}">${c.symbol}</span>
      <b>${num} ${move.san}</b>&nbsp;é ${c.label.toLowerCase()}
    </div>`;
  if (["best", "great", "brilliant"].includes(result.cls)) {
    if (result.cls === "brilliant") html += `<p>Sacrifício forte! Você entregou material e a posição continuou boa.</p>`;
    else if (result.cls === "great") html += `<p>Único lance bom da posição — as alternativas eram bem piores.</p>`;
    else html += `<p>Era o melhor lance segundo a engine.</p>`;
  } else if (result.bestSan) {
    html += `<p>Melhor era <b class="best">${result.bestSan}</b>
      <span class="muted">(${result.bestLine.join(" ")})</span></p>`;
  }
  html += `<p class="muted">Perda de chance de vitória: ${result.loss.toFixed(1)}% · Avaliação: ${evalText(ev)}</p>`;
  html += engineLineHtml(ev);
  el.innerHTML = html;
}

function engineLineHtml(ev) {
  if (!ev?.lines?.length) return "";
  const lines = ev.lines
    .map((l) => {
      const text = evalText({ lines: [l] });
      return `<div class="eng-line"><span class="eng-eval">${text}</span> ${pvToSan(game.fens[ply], l.pv, 8).join(" ")}</div>`;
    })
    .join("");
  return `<div class="eng"><div class="muted small">Melhores lances agora:</div>${lines}</div>`;
}

function renderMoveList() {
  const rows = [];
  for (let i = 0; i < game.moves.length; i += 2) {
    const cell = (j) => {
      const m = game.moves[j];
      if (!m) return `<span></span>`;
      const r = analysis?.results[j];
      const c = r ? CLASSES[r.cls] : null;
      const sym = c ? `<span class="sym" style="color:${c.color}" title="${c.label}">${c.symbol}</span>` : "";
      return `<span class="mv ${ply === j + 1 ? "current" : ""}" data-ply="${j + 1}">${m.san}${sym}</span>`;
    };
    rows.push(`<div class="row"><span class="num">${i / 2 + 1}.</span>${cell(i)}${cell(i + 1)}</div>`);
  }
  $("moves").innerHTML = rows.join("");
  $("moves").querySelector(".current")?.scrollIntoView({ block: "nearest" });

  const sum = analysis ? summarize(game.moves, analysis.results) : null;
  if (!sum) {
    $("summary").innerHTML = "";
    return;
  }
  const h = game.headers;
  const rowsSum = Object.entries(CLASSES)
    .map(
      ([k, c]) => `<tr><td>${sum.w.counts[k] || 0}</td>
        <td style="color:${c.color}"><span class="badge" style="background:${c.color}">${c.symbol}</span> ${c.label}</td>
        <td>${sum.b.counts[k] || 0}</td></tr>`
    )
    .join("");
  $("summary").innerHTML = `<table>
      <tr><th>${h.White || "Brancas"}</th><th></th><th>${h.Black || "Pretas"}</th></tr>
      <tr class="acc-row"><td>${sum.w.accuracy.toFixed(1)}%</td><td>Precisão</td><td>${sum.b.accuracy?.toFixed(1) ?? "-"}%</td></tr>
      ${rowsSum}</table>`;
}

function renderGraph() {
  const svg = $("graph");
  if (!analysis) {
    svg.innerHTML = "";
    return;
  }
  const n = analysis.evals.length - 1 || 1;
  const pts = analysis.evals.map((e, i) => `${(i / n) * 100},${30 - (e.winWhite / 100) * 30}`);
  const x = (ply / n) * 100;
  svg.innerHTML = `
    <rect width="100" height="30" fill="#2b2a27"/>
    <polygon points="0,30 ${pts.join(" ")} 100,30" fill="#e8e6e1"/>
    <line x1="0" y1="15" x2="100" y2="15" stroke="#888" stroke-width="0.2"/>
    <line x1="${x}" y1="0" x2="${x}" y2="30" stroke="#4a90d9" stroke-width="0.6"/>`;
}

// ---------- Carregar e analisar ----------

function setStatus(msg, isError = false) {
  $("status").textContent = msg;
  $("status").classList.toggle("error", isError);
}

async function loadAndAnalyze(pgn) {
  let parsed;
  try {
    parsed = parseGame(pgn);
  } catch (e) {
    setStatus("PGN inválida: " + e.message, true);
    return;
  }
  if (!parsed.moves.length) {
    setStatus("A PGN não tem lances.", true);
    return;
  }
  game = parsed;
  analysis = null;
  // vira o tabuleiro se o usuário estiver de pretas
  const user = $("username").value.trim().toLowerCase();
  board.flipped = !!user && (game.headers.Black || "").toLowerCase() === user;
  goTo(0);

  const run = ++analysisRun;
  setStatus("Carregando engine…");
  $("progress").classList.remove("hidden");
  try {
    if (!engine) {
      engine = new Engine();
      await engine.init();
    }
    const depth = Number($("depth").value);
    const res = await analyzeGame(engine, game, depth, (done, total) => {
      if (run !== analysisRun) return false;
      $("progress-bar").style.width = `${(done / total) * 100}%`;
      setStatus(`Analisando… ${done}/${total} posições`);
    });
    if (run !== analysisRun) return;
    analysis = res;
    setStatus("Análise concluída ✔");
    render();
  } catch (e) {
    if (run === analysisRun) setStatus("Erro na análise: " + e.message, true);
  } finally {
    if (run === analysisRun) $("progress").classList.add("hidden");
  }
}

$("analyze-pgn").onclick = () => loadAndAnalyze($("pgn").value);

$("fetch-games").onclick = async () => {
  const user = $("username").value.trim();
  const link = $("link").value.trim();
  const list = $("game-list");
  list.innerHTML = "";
  if (!user) return setStatus("Informe seu usuário do Chess.com.", true);
  localStorage.setItem("chesscom-user", user);
  try {
    if (link) {
      const id = gameIdFromLink(link);
      if (!id) return setStatus("Link inválido.", true);
      setStatus("Procurando a partida…");
      const g = await findGame(user, id);
      if (!g) return setStatus("Partida não encontrada nos últimos 6 meses desse usuário.", true);
      $("pgn").value = g.pgn;
      return loadAndAnalyze(g.pgn);
    }
    setStatus("Buscando partidas recentes…");
    const games = await recentGames(user);
    if (!games.length) return setStatus("Nenhuma partida encontrada.", true);
    setStatus(`${games.length} partidas encontradas. Clique em uma para analisar.`);
    list.innerHTML = games
      .slice(0, 50)
      .map((g, i) => {
        const date = new Date(g.end_time * 1000).toLocaleDateString("pt-BR");
        const res = g.white.result === "win" ? "1-0" : g.black.result === "win" ? "0-1" : "½-½";
        return `<li data-i="${i}"><b>${g.white.username}</b> vs <b>${g.black.username}</b>
          <span class="muted">${res} · ${g.time_class} · ${date}</span></li>`;
      })
      .join("");
    list.onclick = (e) => {
      const li = e.target.closest("li");
      if (!li) return;
      const g = games[Number(li.dataset.i)];
      $("pgn").value = g.pgn;
      loadAndAnalyze(g.pgn);
    };
  } catch (e) {
    setStatus(e.message, true);
  }
};

// ---------- Eventos ----------

document.querySelectorAll(".tab").forEach((t) => {
  t.onclick = () => {
    document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === t));
    document.querySelectorAll(".tab-body").forEach((b) => b.classList.toggle("hidden", b.id !== `tab-${t.dataset.tab}`));
  };
});

$("btn-first").onclick = () => goTo(0);
$("btn-prev").onclick = () => goTo(ply - 1);
$("btn-next").onclick = () => goTo(ply + 1);
$("btn-last").onclick = () => goTo(Infinity);
$("btn-flip").onclick = () => {
  board.flipped = !board.flipped;
  render();
};
$("show-engine").onchange = render;
$("moves").onclick = (e) => {
  const mv = e.target.closest(".mv");
  if (mv) goTo(Number(mv.dataset.ply));
};
$("graph").onclick = (e) => {
  if (!game) return;
  const rect = e.currentTarget.getBoundingClientRect();
  goTo(Math.round(((e.clientX - rect.left) / rect.width) * game.moves.length));
};

document.addEventListener("keydown", (e) => {
  if (["TEXTAREA", "INPUT", "SELECT"].includes(e.target.tagName)) return;
  if (e.key === "ArrowLeft") goTo(ply - 1);
  else if (e.key === "ArrowRight") goTo(ply + 1);
  else if (e.key === "Home") goTo(0);
  else if (e.key === "End") goTo(Infinity);
  else if (e.key === "f") $("btn-flip").click();
  else return;
  e.preventDefault();
});

$("username").value = localStorage.getItem("chesscom-user") || "";
render();
