# Analisador de Partidas de Xadrez

App web para revisar partidas com o Stockfish 19 rodando direto no navegador (sem servidor).

- Tabuleiro com navegação (botões ou setas ← → Home End; `F` gira o tabuleiro)
- Classificação de cada lance: Brilhante, Ótimo, Melhor, Excelente, Bom, Imprecisão, Erro, Capivarada
- Melhor lance sugerido (seta verde) e melhor lance da posição atual (seta azul)
- Barra de avaliação, gráfico da partida e precisão de cada jogador

## Como usar

```bash
npm install
npm run dev
```

Abra o endereço mostrado (normalmente http://localhost:5173) e:

- **Aba PGN:** cole a PGN (no Chess.com: Compartilhar → PGN → Copiar) e clique em *Analisar*; ou
- **Aba Chess.com:** informe seu usuário (e opcionalmente o link da partida). O app usa a API pública
  oficial do Chess.com para buscar a partida.

## App desktop (Windows e Linux)

Baixe o instalador na página de [Releases](https://github.com/FelipeFreire-gf/analisadorChess/releases):

- **Windows:** `AnalisadorXadrez-<versão>-win-x64.exe` (instalador; cria atalhos no menu Iniciar e na área de trabalho)
- **Linux:** `AnalisadorXadrez-<versão>-linux-amd64.deb` (Debian/Ubuntu: `sudo apt install ./arquivo.deb`)
  ou `AnalisadorXadrez-<versão>-linux-x86_64.AppImage` (qualquer distro: `chmod +x` e execute)

Para gerar os instaladores (saem em `release/`):

```bash
npm run app          # abre o app desktop sem empacotar
npm run dist:win     # instalador .exe (NSIS)
npm run dist:linux   # .AppImage e .deb (rodar no Linux, ou via Docker no Windows)
```

## Créditos

Projeto modelado com a ajuda do [Claude](https://claude.ai), assistente de IA da Anthropic.
