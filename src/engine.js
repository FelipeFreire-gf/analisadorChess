// Wrapper simples para o Stockfish (UCI) rodando em um Web Worker.

const ENGINE_URL = `${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.js`;

export class Engine {
  constructor() {
    this.worker = new Worker(ENGINE_URL);
    this.listeners = new Set();
    this.worker.onmessage = (e) => {
      const line = typeof e.data === "string" ? e.data : String(e.data);
      for (const fn of [...this.listeners]) fn(line);
    };
    this.queue = Promise.resolve();
  }

  send(cmd) {
    this.worker.postMessage(cmd);
  }

  waitFor(predicate) {
    return new Promise((resolve) => {
      const fn = (line) => {
        if (predicate(line)) {
          this.listeners.delete(fn);
          resolve(line);
        }
      };
      this.listeners.add(fn);
    });
  }

  async init() {
    this.send("uci");
    await this.waitFor((l) => l === "uciok");
    this.send("setoption name MultiPV value 2");
    this.send("isready");
    await this.waitFor((l) => l === "readyok");
  }

  /**
   * Analisa uma posição. Retorna as 2 melhores linhas com avaliação do
   * ponto de vista das BRANCAS: { lines: [{ cp, mate, pv: [uci...] }], depth }
   */
  analyze(fen, depth) {
    const run = async () => {
      const whiteToMove = fen.split(" ")[1] === "w";
      const lines = [];
      let lastDepth = 0;
      const collect = (line) => {
        if (!line.startsWith("info") || !line.includes(" pv ")) return;
        const d = Number(/ depth (\d+)/.exec(line)?.[1] ?? 0);
        const idx = Number(/ multipv (\d+)/.exec(line)?.[1] ?? 1) - 1;
        const cpM = / score cp (-?\d+)/.exec(line);
        const mateM = / score mate (-?\d+)/.exec(line);
        const pv = line.split(" pv ")[1].trim().split(/\s+/);
        const sign = whiteToMove ? 1 : -1;
        lines[idx] = {
          cp: cpM ? sign * Number(cpM[1]) : null,
          mate: mateM ? sign * Number(mateM[1]) : null,
          pv,
        };
        lastDepth = d;
      };
      this.listeners.add(collect);
      this.send(`position fen ${fen}`);
      this.send(`go depth ${depth}`);
      await this.waitFor((l) => l.startsWith("bestmove"));
      this.listeners.delete(collect);
      return { lines: lines.filter(Boolean), depth: lastDepth };
    };
    // serializa as chamadas
    const p = this.queue.then(run);
    this.queue = p.catch(() => {});
    return p;
  }

  terminate() {
    this.worker.terminate();
  }
}
