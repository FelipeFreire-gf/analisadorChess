// Busca partidas pela API pública oficial do Chess.com (https://api.chess.com/pub).
// A API não permite buscar uma partida só pelo ID do link; por isso é preciso
// o nome de usuário: procuramos o ID nos arquivos mensais mais recentes.

const API = "https://api.chess.com/pub";

async function getJson(url) {
  const res = await fetch(url);
  if (res.status === 404) throw new Error("Usuário não encontrado no Chess.com.");
  if (!res.ok) throw new Error(`Erro ao acessar o Chess.com (${res.status}).`);
  return res.json();
}

/** Extrai o ID numérico de um link de partida do Chess.com. */
export function gameIdFromLink(link) {
  const m = /chess\.com\/(?:analysis\/)?game\/(?:live|daily)\/(\d+)/i.exec(link || "");
  return m ? m[1] : null;
}

/** Retorna as partidas mais recentes do usuário (mais novas primeiro). */
export async function recentGames(username, months = 2) {
  const user = username.trim().toLowerCase();
  const { archives } = await getJson(`${API}/player/${encodeURIComponent(user)}/games/archives`);
  if (!archives?.length) return [];
  const games = [];
  for (const url of archives.slice(-months).reverse()) {
    const data = await getJson(url);
    games.push(...(data.games || []).filter((g) => g.pgn).reverse());
  }
  return games;
}

/** Procura uma partida específica (pelo ID do link) entre as partidas do usuário. */
export async function findGame(username, gameId, months = 6) {
  const user = username.trim().toLowerCase();
  const { archives } = await getJson(`${API}/player/${encodeURIComponent(user)}/games/archives`);
  for (const url of (archives || []).slice(-months).reverse()) {
    const data = await getJson(url);
    const game = (data.games || []).find((g) => g.url?.endsWith(`/${gameId}`));
    if (game) return game;
  }
  return null;
}
