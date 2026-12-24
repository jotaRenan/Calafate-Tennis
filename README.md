# 🎾 Confraternização Fast Calafate — Placar ao Vivo & Mesa de Controle

Aplicação web em tempo real para acompanhamento de torneios de tênis em duplas com identidade visual inspirada em **Roland-Garros / Court Philippe-Chatrier**, projetada para operar em **dois monitores** (Mesa de Controle no Monitor 1 + Placar Broadcast na TV/Projetor no Monitor 2).

## ✨ Recursos

- **Sincronização em Tempo Real (2 Monitores + Wi-Fi Local):** servidor leve em Python 3 sem dependências externas (`server.py`) usando Server-Sent Events (SSE) + fallback automático via `BroadcastChannel`/`localStorage` e persistência em disco (`data/tournament-state.json`).
- **Monitor 1 — Mesa de Controle (`/`):**
  - **Controle ao Vivo:** pontuação ponto a ponto (`0 → 15 → 30 → 40 → Game`, atalhos `Q` / `P` / `Z`) com alerta automático de **Ponto Decisivo (40×40 NO-AD)** e **Match Point**, além de cronômetro de 40 min e substituição rápida de jogadores.
  - **Resultado em 2 Cliques:** botões `🏆 Venceu` e `⚡ Resultado` em cada jogo da Programação para registrar placar final (`6×0` a `6×5`), `W.O.`, placar manual ou `Só Vencedor` sem precisar marcar ponto a ponto.
  - **Grupos & Elenco (Admin):** edição completa de grupos, cores, capitães, nomes/classes de jogadores, marcação de ausentes e transferência entre grupos em tempo real.
  - **Classificação & Estatísticas:** tabela geral (`1 ponto por vitória`, desempate por **Saldo de Games** + modos alternativos selecionáveis), matriz de confronto direto e ranking individual (MVP).
  - **Direção do Placar:** controle remoto das cenas da TV, avisos ao vivo com sinal sonoro estilo aeroporto + sintetizador de voz, backup/restauração JSON e link de rede local (Wi-Fi).
- **Monitor 2 — Placar Broadcast (`/scoreboard.html`):**
  - 4 cenas controladas remotamente: **Ao Vivo + Classificação**, **Classificação Completa & MVP**, **Programação Geral** e **Intervalo / Regras**.
  - Animação de vitória com confete, ticker inferior de *A Seguir* e *Últimos Resultados* e modo **Tela Cheia**.

## 📋 Regras do Torneio

- Partidas disputadas em **6 games**.
- **Sem vantagem (NO-AD):** em `40×40`, o próximo ponto fecha o game.
- **Sem tiebreak:** a primeira dupla a completar 6 games vence.
- **Pontuação:** `1 ponto` por vitória do grupo (desempate: **Saldo de Games** → **Games Pró**).

## 🌐 Acesso Online (GitHub Pages)

- **Monitor 1 (Admin):** https://jotarenan.github.io/Calafate-Tennis/
- **Monitor 2 (Placar TV):** https://jotarenan.github.io/Calafate-Tennis/scoreboard.html

No GitHub Pages, todos os dados ficam salvos automaticamente no `localStorage` do dispositivo e sincronizam em tempo real entre as abas/janelas dos dois monitores via `BroadcastChannel`.

## 🚀 Como Executar Localmente (Opcional — Multi-dispositivo no Wi-Fi)

Requisitos: apenas **Python 3** (nativo no macOS/Linux).

```bash
./start.sh
# ou
python3 server.py
```

Depois abra no navegador:

- **Monitor 1 (Admin):** `http://localhost:8080/`
- **Monitor 2 (Placar TV):** `http://localhost:8080/scoreboard.html`
