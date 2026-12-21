# Registro do projeto (retomada)

Leia este arquivo antes de qualquer trabalho novo. Atualize-o ao fim de cada etapa.

## Ponto exato de retomada

- **Fase atual:** versão 3 (reorganização aprovada pela usuária em 21/12, proposta visual: https://claude.ai/artifact/RR8NXBdHeMMzMtvyifqc2t).
  - Tema sempre claro (sem modo escuro).
  - 4 abas: Hoje · Semana · Objetivos · Mais. O antigo Piloto virou "Fazendo agora" dentro de Hoje.
  - Hoje: prioridade, relógio de 12 h colorido, cartão grande do agora, água/remédio, um único "+".
  - Semana: linha do dia com arrastar (segurar ~0,3 s no iPhone) e redimensionar; só compromissos e sono travados; "Estou atrasada".
  - Objetivos: objetivo no centro → ações todo dia / toda semana / todo mês, que viram atividades na agenda (`Objective.actions`, `insertObjectiveBlocks`, `syncObjectiveBlocks`).
  - "Percebi" agora fica em Preciso de ajuda › Estou mexendo na pele. "Apertei sem querer" saiu da tela: o aviso tem Desfazer (e a folha da atividade ainda permite apagar o início).
- **Próximo passo:** retorno da usuária no iPhone real (arrastar no Safari, relógio). Depois: passkey/bloqueio, refeições da semana dentro do backup.
- Antes de começar: `npm ci && npm test && npm run build && node e2e/smoke.mjs` (precisa de `npx vite preview --port 4173`).

## Lições da v1 (não repetir)

- Testar SEMPRE em tela de iPhone (390×844) e de Mac (1440×900) e olhar as capturas antes de publicar.
- Toda ação precisa de saída: "Apertei sem querer", corrigir horário, desmarcar, apagar, desfazer no aviso.
- Nenhuma tela sem estilo próprio; nada de texto sobreposto; line-height explícito.
- Não publicar base parcial como se fosse o app: cobrir o briefing inteiro antes.

## Arquitetura (decidida)

- Vite + React + TypeScript, Dexie (IndexedDB), vite-plugin-pwa. Base `/minha-vida/`.
- `src/core/` lógica pura sem React nem banco (portável para app nativo).
- `src/db/actions.ts` é a **única** porta de escrita. Telas e futuro assistente chamam só ações daqui.
- Tempo real vem de eventos com hora (`start/pause/resume/finish/...`); desfazer marca `undone`, nada é apagado.
- Dia lógico vira às `dayStartHour` (padrão 4h). Madrugada conta no dia anterior.
- Plano do dia = cópia do modelo (template) para aquela data; mudar o dia não altera o modelo.
- Backup = JSON versionado (`schema`), exportado por Web Share/download; importação substitui tudo após validação.

## Decisões tomadas (D1–D10, aprovadas)

| # | Decisão | Estado |
|---|---|---|
| D1 | Comecei, Tomei, Água e Percebi mínimos já na P1 | Feito |
| D2 | 4 abas; Piloto sem atividade mostra a próxima com Comecei | Feito |
| D3 | React + TypeScript + banco local | Feito |
| D4 | GitHub Pages gratuito | Feito |
| D5 | Lembretes em 3 camadas | Camada 1 (no app) e 3 (alarmes via Calendário .ics) feitas; push adiado |
| D6 | Backup | Exportação/restauração manual feita; backup cifrado na nuvem adiado |
| D7 | Face ID (passkey) nas áreas sensíveis | Adiado (sem área sensível ainda; finanças na P5) |
| D8 | Dia vira às 4h | Feito |
| D9 | Revisão semanal unificada | Lembrete de backup semanal feito; revisão completa na P2/P5 |
| D10 | IA | Sem gasto. Arquitetura pronta (ações centralizadas); nenhuma API |

Outras decisões de construção:
- Captura por voz = ditado do teclado do iPhone (gratuito, offline em iOS recentes). Web Speech não usado (instável em PWA no iOS).
- Botão flutuante de captura só em Agenda e Minha Vida; Hoje e Piloto têm o botão no topo (o flutuante cobria os botões rápidos).
- Títulos dos alarmes .ics são neutros ("Autocuidado · 21:15"); nada clínico na tela bloqueada.
- Nomes padrão de modelos são genéricos por o repositório ser público; detalhes pessoais vão só nos dados locais.

## Limitações conhecidas do app web no iPhone

- Sem lembretes agendados pelo próprio app (precisaria de push com servidor). Compensação: alarmes no Calendário via .ics na revisão noturna.
- Sem alarme que toque no silencioso; sem cronômetro na tela bloqueada (o tempo continua certo ao reabrir).
- O iOS pode apagar dados de sites pouco usados: pedimos `storage.persist()` e lembramos do backup semanal.
- Importação de .ics a partir do app instalado: **testar no iPhone real** (no Safari funciona).

## Testes

- `npm test`: 24 testes unitários (v2: apagar início, compra única, finanças; v3: ações de objetivo na agenda, Estou atrasada).
- `e2e/smoke.mjs`: 21 fluxos da v3 (Desfazer no Comecei, Fazendo agora, Semana com arrastar no Mac, Estou atrasada, objetivos → agenda), antes 23 fluxos em tela de iPhone + layout de Mac (onboarding, Tomei, água, Comecei/Pausar/Voltei/Concluí, Apertei sem querer, captura, Percebi, desafios, Recomeçar, Agenda + compromisso com preparo, revisão noturna, mapa e alinhamento, finanças, estoque, sobrancelha → agenda, backup, persistência). Último resultado: sem erros.
- Limitação: o WebKit do Playwright não pode ser baixado neste ambiente; o teste visual usa Chrome. Safari real só no iPhone dela.

## Problemas abertos

- Avisos do oxlint (pureza/set-state-in-effect/only-export-components): não bloqueiam; revisar na P2.
- Push (D5 camada 2) e backup na nuvem (D6) exigem servidor gratuito com conta da usuária: só se ela quiser.

## Pendências

- Notificações push (exigem servidor) e backup cifrado na nuvem: adiados; lembretes usam o Calendário do iPhone (.ics) e alarmes.
- Passkey/bloqueio do app.
- Plano semanal de refeições fica no localStorage (fora do backup) — mover para o banco.
- Assistente com IA: só se houver opção gratuita aprovada. Apple Watch/Saúde só no nativo.
