# Registro do projeto (retomada)

Leia este arquivo antes de qualquer trabalho novo. Atualize-o ao fim de cada etapa.

## Ponto exato de retomada

- **Fase atual:** versão 5 (abaixo). Versão 4 (21/12, depois da avaliação detalhada "MELHORE O APP" da usuária).
  - Skin picking retirado do plano por decisão dela: sem Percebi, gatilhos ou alternativas (eventos antigos 'percebi' ficam no banco, invisíveis).
  - Três regras permanentes: (1) o app funciona mesmo sem planejamento; (2) quanto mais caótico o momento, mais simples a tela; (3) saber o que fazer agora em menos de 5 s.
  - Hoje com contexto de horário (`currentFocus` em core/plan.ts): atividade muito atrasada (`missedAfter`) sai do "agora" e vai para o cartão **Vamos retomar?**; a partir de 30 min antes de dormir entra o **fim do dia** (só cuidados da noite + Vou dormir); logo depois de **Acordei** o banho vem primeiro, seguido da sequência da manhã.
  - Cartão do agora: Comecei + **Já fiz** + Versão curta + **Mudar horário** (folha rápida `MoveSheet`: Agora/+15/+30/+1 h/Escolher, com prévia de conflito). Lista **Depois** com as 3 próximas.
  - Relógio de 12 h: só fatos de tempo (quanto falta, se começar agora termina às, próximo compromisso, arrumar-se/sair, dormir). Ponto escuro = próximo compromisso.
  - Consultar dia passado não cria plano (`ensurePlan` devolve prévia não guardada; `isRetroactive` tira do "planejado").
  - Revisão da noite = "Conferir amanhã": resumo, prioridade sugerida, "Alguma coisa diferente?" (Plantão/Compromisso/Pouca energia/Nada) e **Confirmar meu dia**. `dayWord` evita "amanhã" em datas que não são amanhã.
  - Modelos novos (acrescentados uma vez a quem já usa, `upgradeTemplates`): Plantão diurno 12 h, noturno 12 h, 24 h, Pós-plantão, Dia de procedimentos, Dia de descanso, Compromisso pela manhã. `inside: true` = comer durante o plantão (não é conflito). Semana mostra conflitos reais (`findConflicts`).
  - Validação imediata (core/validate.ts) em medicação, onboarding, medidas, cardio, objetivo (com análise de viabilidade ao vivo), compras, despesas fixas, tipos de trabalho. Rascunhos de cardio e medidas sobrevivem à troca de tela; "Voltar" volta para a página anterior (pilha em `mv:pageStack`).
  - Finanças: "+ Adicionar saldo" e "+ Adicionar despesa fixa". Aviso de backup na tela Hoje se nunca feito ou com mais de 7 dias.
- **Versão 5 (22/12): plano de estudos importado.**
  - O plano real NUNCA entra no repositório (é público). Ele chega por um arquivo JSON privado (`format: 'minha-vida-estudos'`) que a usuária importa em Mais › Estudos. Testes usam só dados sintéticos.
  - `core/study.ts` (puro) + `db/study.ts` (ações com desfazer). Tabelas novas no Dexie v3: `studyItems`, `studyMeta` (entram no backup; `SCHEMA_VERSION = 3`).
  - Tipos de tarefa: `aula` (curso + `seq`), `avulso` (`group` = classificação), `projeto` (etapas planejar/aplicar/executar) e `revisao`. Só aula e avulso contam como "tema".
  - Nada é concluído sozinho. "Não fiz" só tira do destaque de hoje (`skippedOn`). "Parei aqui" guarda `stoppedAt` + `minutesLeft`.
  - Fechar o dia (`closeDay`): cada pendência até a data vai uma vez para o dia viável de menor carga até o prazo (sem feriados nem semana protegida), guardando `originalDate` e `moves`. Itens em sequência (aulas; cada etapa do projeto) só podem ir até a data da próxima tarefa da mesma sequência; `enforceSequence` garante a ordem. Dias acima de `overloadMin` (padrão 6 h) aparecem como cheios. Sem dia viável: fica no último dia, visível (`leftover`).
  - Reimportar junta por código e preserva progresso e datas remarcadas.
  - Telas: cartão na Hoje (uma tarefa, Feito / Parei aqui / Não fiz, resto do dia recolhido, "Reorganizar pendências" de dias anteriores); o mesmo cartão aparece em "Fazendo agora" quando o bloco é de estudo; Estudos com Cursos / Avulsos / Projeto / Dias, filtros e busca; mapa das metas em Objetivos; "Copiar meu progresso" gera a tabela portátil pedida no plano dela.
- **v5.1 (22/12):** tarefas do projeto com o mesmo nome ganham o assunto (`taskTitle`, ex.: "Área: Assunto", calculado a partir do texto: não precisa reimportar); passos marcáveis (`subtasks`/`toggleSubtask`: marcar deixa "parcial", nunca conclui sozinho); horário opcional por tarefa (`time`, ordena o dia). Corrigido: a classe `.ghost` do arrastar da Semana deixava o "Fechar" das folhas por cima do título (agora `.dragghost`).
- **v5.2 (22/12):** `e2e/layout.mjs` varre todas as telas e folhas (iPhone SE, iPhone, Mac) procurando texto sobreposto e botões fora da tela; faixa fixa na área da hora/bateria. O visual novo está sendo escolhido em outra conversa (só desenhos); só entra no app depois da escolha dela.
- **v6 (22/12): visual "livro leve" aprovado.** Fontes EB Garamond e IM Fell English embutidas (@fontsource, cache offline). Hora sempre em 12 h na tela (`h12`, `t12`, `clock12` em core/dates; banco continua HH:MM). Barra com + no meio ("Tirar da cabeça"). Hoje: relógio de 12 h que começa vazio às 6 (e às 18 h a volta da noite), tempo livre, degraus "Você está aqui" / próximo degrau (remédio vira o degrau na hora), plaquinha fixa, cartão com linha reta do tempo, "Sente na cama / Levantei" (sem "Dormi mal"); "Ver o dia inteiro" = índice com pontinhos, remédio e água. Fazendo agora: degraus de minutos, linha reta, uma frase do momento (core/phrases, sem repetir até passar todas). Semana: faixas por dia, dia aberto em cartão branco com contorno dourado, "Reorganizar este dia" abre a linha editável. Estudos: estante (cada curso um livro que enche). Objetivos: cena do pôr do sol (ui/art/sunset.ts), estudo/trabalho pela rua, autocuidado pela areia; nome do destino vem só do arquivo privado (`hospital`). Ajustes › Minhas frases. Arquivo privado aceita `hospital` e `frases` (privadas). Testes e2e atualizados.
- **v7 (22–23/12):** navegação refeita a pedido dela. Barra: Hoje, Semana, +, Objetivos, Estudos ("Mais" saiu). Faixa no alto com Menu + onde ela está; menu lateral em níveis (SideDrawer) com "você está aqui" e "Ver tudo em quadros" (a grade antiga). "+" abre no alto (QuickSheet): tirar da cabeça, falar, água, refeição com itens frequentes, treino, remédio, ideia, pendência, me devem. "Um dia eu faço" → Pendências; nova tabela debts (schema 4) e página Quem me deve. Mapa das aulas (StudyPlanMap) em Objetivos. Semana marca feito e risca. Cartões brancos com borda; uma variável de cor por seção (--sec-*) para o estilo vintage que ela ainda vai escolher.
- **v8 (23/12):** visual JORNAL aprovado por ela (substitui o livro leve). Fontes League Gothic + Source Serif 4 (embutidas). Cabeçalho de jornal (Menu | título vermelho | página do ano) com subtítulo por tela via setMastheadSub; barra de baixo só texto, + vermelho; Hoje em primeira página (relógio/tempo livre/retomar à esquerda, manchete do agora à direita, escada embaixo); Semana em tabela manhã/tarde/noite com o dia aberto em faixa vermelha (hoje) ou preta; Estudos com manchete da aula, Hoje/Semana/Mês e "Meus cursos" em barras; Objetivos com quadradinhos de %; menu "Nesta edição" numerado com pontinhos. Regras: /mnt/project-files/minha-vida-visuais/meu-jornal/LEIA-PARA-CONSTRUIR.md.
- **v9 (23/12):** visual POTE, definitivo por ela (substitui o jornal). Hoje = pote do tempo (core/jar.ts: projeção sem gravar, Enrolando por horários desde o maior entre previsto, fim da anterior, levantar e primeira abertura do dia; remédio fixo; o que não cabe passa da borda). Semana = pilhas de livros + lista do dia. Objetivos/Estudos = "Nesse ritmo, você chega em" só com histórico real (paceFinish). Dinheiro: "A receber" (ex-Quem me deve), + Dinheiro (Gastei | A receber), tabela expenses (schema 5) e página Gastos. Figtree. Regras: /mnt/project-files/minha-vida-visuais/pote/LEIA-PARA-CONSTRUIR.md.
- **Próximo passo:** a usuária vai responder sobre rotina/horários (o coordenador pergunta) e a cidade dos feriados. Depois, da lista de 22/12: editar tudo / dia em branco / objetivo com data exata; tempo real aprendido; desafios 1 principal + 2 secundários; aba Progresso só com conquistas; ritmo esperado × real nos objetivos; revisões programadas 7/14/30 dias. Ainda da avaliação de 21/12: objetivos guiando a agenda (progresso esperado × real, sugerir prioridade); plantão na agenda ↔ finanças como registro único + "quantos plantões preciso"; autocuidado periódico na tela Hoje (sobrancelha com WhatsApp e "Aguardando resposta"); "Tenho pouco tempo"; detecção de dia impossível; durações aprendidas; captura por voz com regras locais; água/medidas com "sem registro" × 0; revisão semanal com perguntas.
- Antes de começar: `npm ci && npm test && npm run build && node e2e/smoke.mjs` (precisa de `npx vite preview --port 4173`).

- **v18.1 (27/12):** Estudos › Hoje com os mesmos cartões da Hoje (toque abre Feito / Parei aqui / Mudar data); celular estreito mantém o horário das partes e esconde a contagem; Semana mostra "sem registro" / "N feitas" nos dias passados; Montar depois da hora leva o que estava preso a um horário passado (banho) para agora, então Semana e Hoje batem; sem a alça azul do menu; menos espaço no topo; Mac (≥1100 px) com Manhã, Tarde, Noite e Não cabe lado a lado, todas abertas.
- **v18.2 (27/12):** testes usam o dia do próprio app (passam em qualquer fuso).
- **v18.3 (27/12):** projeto sem cronograma. Se a meta "projeto" existe no arquivo mas não há tarefa pendente dela, some a aba em Estudos, o bloco no mapa e a bandeira nos Objetivos; no Montar meu dia (passo 3) aparece "Nome · N etapas" com − e + (30 min por etapa; N lembrado em mv:projSteps; bloco com `projSteps`), que entra antes dos temas complementares. Teste: e2e/projeto.mjs.
- **v18.4 (27/12):** cronograma curto. Itens com `due` (vencimento fixo) ou `noReflow` nunca são redistribuídos (fechar o dia, passar para outros dias, recomeçar); o não feito aparece primeiro nos dias seguintes, em ordem, e nada passa do vencimento. Itens `undated` ficam só no checklist (data 9999-12-31). Ao importar, o que saiu do arquivo mas tinha registro fica guardado com `outOfPlan` (fora das telas e do progresso; toast diz quantos). Aba do projeto com checklist: total, por dia, por categoria, atrasados, Hoje/Pendentes/Concluídos. Montar meu dia separa estudo e entregas do projeto. Estudos › Hoje mostra só estudo. Aba Cursos some sem aulas. Entregas relacionadas (`linkProj`) aparecem na folha do tema.
- **v18.5 (27/12):** sem tempo previsto para casos do cronograma curto (`noReflow`) e entregas do checklist do projeto (`noTime` em core/study.ts; para voltar, basta essa função devolver false). Bloco com duração 0: não soma no dia, não tem "Passou do previsto", o cronômetro conta o tempo; +5 põe tempo, −5 a partir de 5 volta a 0. Na sincronização do dia, bloco dessas tarefas com a estimativa antiga perde o tempo. No dia, o caso mostra só o nome e "Ver os subtópicos".
- **v18.6 (27/12):** (1) Plano antigo voltando pela sincronização: o aparelho com o plano antigo mexia nas aulas (enforceCourseOrder ao abrir o dia) e o merge3 mantém o que um lado mudou e o outro apagou. Agora a importação guarda `itemIds` em studyMeta e `enforcePlan()` (db/study.ts) tira o que não é do arquivo (com registro fica `outOfPlan`) ao abrir o dia e depois de cada sincronização que traz mudança de estudos; o resultado volta para a nuvem. Teste em e2e/sync.mjs. Só vale depois de uma importação nesta versão. (2) Limpeza de textos pedida por ela: sem faixas de horário nos períodos, só o número de atividades, sem "O dia ainda é seu", sem "Acaba às" (fica só "Atraso"), Semana sem "sem registro/feitas/livres" e com botões (Montar, Reorganizar, Conferir, Anterior/Mês/Próxima), explicações retiradas de Montar, Estudos, Objetivos, Cuidar de mim, Saúde, Ajustes. Mais espaço embaixo da Hoje para "Preciso de ajuda" não ficar atrás do desafio.
- **v18 (27/12): visual "Livro com carimbo" + Montar meu dia + cronograma novo.** Fontes DM Serif Display, DM Sans e Courier Prime (embutidas). Cantos retos (só os círculos de marcar e o + são redondos), tudo um pouco menor (atividade 14,5 px; campos 16 px para o iPhone não dar zoom). Hoje (`HojeLivro`, `HojeExtras`): mês + "Parte N" da semana (nomes dela em `settings.bookNames`), cartões Manhã 6–12, Tarde 12–18, Noite 18–24 e Não cabe (0–6 da madrugada seguinte) que esvaziam da direita para a esquerda; atividade só ganha cor depois de Comecei; Comecei/Já fiz/Terminei estreitos ao lado; remédio com Tomei (aparece até 3 h depois do horário); tocar abre Fazer agora/depois, Já fiz, Outro dia, −5/+5; segurar arrasta entre as partes; abrir não move o título (`Collapse`). Faixa fixa do desafio. Nada entra sozinho: dia novo só tem compromissos; "Montar meu dia" em 6 passos (compromisso, marcar, objetivos, estudos em ordem com as aulas anteriores do curso, desafio, seu dia); o que passa da meia-noite aparece em "Não cabe". "Passar para outros dias" mostra a prévia (`previewPassOn`) e só muda com Aprovar (`applyPassOn`/`cascadeDay`: estudo é sequência). Semana: segunda a domingo em cartões, hoje aberto e colorido, marcar e riscar. Estudos: abas Hoje, Cursos, Avulsos, Projeto; "Passar o que falta". Menu: Cuidar de mim, Guardados, Ajustes (saiu "Ver tudo em quadros"). Barra: Hoje, Semana, +, Estudos, Objetivos. Importar arquivo com `generatedAt` mais novo troca as datas do que não foi feito e guarda o que tem registro (`mergeStudy(newDates)`). Testado: migração de dados da v17 (marcas preservadas, 0 pendências com data antiga), smoke, estudos, sincronização, varredura de layout (SE, iPhone, Mac). Volta: v17 = d6f0103.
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

- `npm test`: 52 testes unitários (v5: importar, reimportar sem perder progresso, ordem do dia, parei aqui, dias viáveis, fechar o dia sem duplicar e sem empurrar o curso, prazo final, desfazer). `e2e/study.mjs`: fluxo do plano com dados sintéticos no iPhone e no Mac (`STUDY_FILE`/`STUDY_TIME` permitem conferir um arquivo local sem versionar). Antes: 39 testes unitários (v4: contexto de horário, Acordei, prévia de dia passado, validação, modelos sem conflito, recomeçar à noite). Antes: 24 testes unitários (v2: apagar início, compra única, finanças; v3: ações de objetivo na agenda, Estou atrasada).
- `e2e/smoke.mjs` (v4): Acordei → banho, Mudar horário +30, Já fiz, fim do dia com Vou dormir, Conferir amanhã com Plantão diurno, objetivo com viabilidade ao vivo e 51 de 50 bloqueado, 25:69 bloqueado na medicação. Antes: 21 fluxos da v3 (Desfazer no Comecei, Fazendo agora, Semana com arrastar no Mac, Estou atrasada, objetivos → agenda), antes 23 fluxos em tela de iPhone + layout de Mac (onboarding, Tomei, água, Comecei/Pausar/Voltei/Concluí, Apertei sem querer, captura, Percebi, desafios, Recomeçar, Agenda + compromisso com preparo, revisão noturna, mapa e alinhamento, finanças, estoque, sobrancelha → agenda, backup, persistência). Último resultado: sem erros.
- Limitação: o WebKit do Playwright não pode ser baixado neste ambiente; o teste visual usa Chrome. Safari real só no iPhone dela.

## Problemas abertos

- Avisos do oxlint (pureza/set-state-in-effect/only-export-components): não bloqueiam; revisar na P2.
- Push (D5 camada 2) e backup na nuvem (D6) exigem servidor gratuito com conta da usuária: só se ela quiser.

## Pendências

- Notificações push (exigem servidor) e backup cifrado na nuvem: adiados; lembretes usam o Calendário do iPhone (.ics) e alarmes.
- Passkey/bloqueio do app.
- Plano semanal de refeições fica no localStorage (fora do backup) — mover para o banco.
- Assistente com IA: só se houver opção gratuita aprovada. Apple Watch/Saúde só no nativo.

## v10 (23/12)
- Dia do zero (padrão, `dayMode: 'zero'`): cada dia novo vem só com banho da manhã, dormir e as aulas/temas do dia (cada um com nome e tempo, `studyId`). Dias futuros intocados feitos por modelo viram dia do zero. Modelos continuam com `dayMode: 'modelo'`.
- Montar o dia (folha `montar`): horários de acordar/dormir, sugestões saudáveis, itens usados nos modelos, "Outra coisa", Arrumar os horários (arrastar), avisos no Calendário (10 min antes de cada coisa, 45 min antes de dormir). Entradas: Hoje (Montar hoje/amanhã e cartão "Amanhã"), menu, Semana.
- Recomeçar o plano de estudos (`restartPlan`) com desfazer; dias de hoje em diante acompanham o plano (`resyncStudyDays`) e marcar feito liga atividade e tarefa.
- Dia vira à meia-noite (`dayStartHour: 0`, migração única `midnightDay`).
- Campos de número com `NumInput` (o 0 sai; toque seleciona). Esticar duração só depois de segurar (toque).
- Semana: livros em pé por tipo de atividade. Ícone: colina com bandeira.
- Próximo: mapa mental nos Objetivos com sugestões por tipo de objetivo; Estudos com abas Projeto, Dias, Cursos, Avulsos; "Falta completar" no fim da Hoje; ordem do mais usado ao menos usado.

## v10.1 (23/12)
- Nome do app: FAROL ("O caminho é seu. A luz te acompanha."). Ícone: caminho até o farol. Formatos internos (minha-vida, minha-vida-estudos, backups) e o endereço do site não mudam, para não perder dados.

- **v11 (23/12):** Objetivos com mapa mental de verdade (centro, ramos Todo dia / Toda semana / Todo mês com as ações) e sugestões prontas por tipo de objetivo (src/core/suggestions.ts) para tocar. Estudos: abas Projeto, Dias, Cursos, Avulsos com uma linha explicando cada. Hoje: cartão "Falta completar" depois de Preciso de ajuda. Menu e + na ordem do uso diário.

- **v12 (23/12):** "Já terminei" e "Registrar tempo" (começa no previsto; −5/+5/+15/+30). Pote mostra "Passou do previsto". "Tempo de atraso hoje" = Enrolando agora + Enrolando que já passou + o que as atividades passaram do previsto. Pergunta "O que você está fazendo?" (Enrolando 10–90 min ou 5 min além do previsto). Calendário: aviso no fim de cada atividade ≥15 min e, no app instalado, abre pelo menu Compartilhar (baixar não funciona em app de Tela de Início no iPhone). Hoje: um cartão só; a aula aparece dentro da atividade de agora; Estudo de hoje completo fica em Estudos.

- **v12.1:** horários de remédio só por toque (TimesPicker: momentos do dia + roda do iPhone).
- **v13 (23/12):** Dinheiro: atalhos no topo (anotar, gastos do mês, a receber de pessoas); "Contas" com Todo mês / Por ano (pago todo mês = ano÷12, ou uma vez num mês) / Parcelada (parcela k de n); gasto rápido na página Gastos; "Colar lista de gastos" (formato `DD/MM/AAAA; descrição; valor`, 1ª linha opcional `FAROL-GASTOS`), confere antes, marca o que já foi registrado, desfazer apaga todos. Menu Dinheiro: Gastos, A receber, Contas e resumo.

## v14 — iPhone e Mac sincronizados + avisos com o app fechado (23/12)
- Servidor em `worker/` (Cloudflare Workers, plano gratuito, conta dela): um Durable Object por senha guarda só um bloco cifrado (AES-GCM + gzip feito no aparelho; chave e token derivados da senha por PBKDF2 600k) e manda os avisos (Web Push, chaves VAPID criadas e guardadas lá dentro, nada de segredo no repositório).
- Publicado pelo workflow (job `worker`) quando existe o segredo `CLOUDFLARE_API_TOKEN`. Endereço: https://farol-sync.farol-k7q2.workers.dev (`VITE_SYNC_URL`).
- App: Ajustes › "iPhone, Mac e avisos". "Começar neste aparelho" (iPhone, envia) e "Conectar este aparelho" (Mac, guarda cópia do que havia e baixa tudo). Depois, junção registro a registro em 3 vias (`src/core/syncMerge.ts`): nada que um lado mudou se perde; apagar nunca vence uma mudança; os dois mudaram, fica o do aparelho.
- Sincroniza ao abrir, ao voltar ao app, ao sair, 8 s depois de cada mudança e a cada 3 min aberto. Estado do aparelho na tabela `kv` (schema Dexie 6), fora do backup.
- Avisos (`src/core/pushPlan.ts`): 10 min antes de cada coisa, 45 min antes de dormir, hora de terminar a atividade, 15 min depois do previsto, 15 min sem começar nada. A lista inteira é trocada a cada mudança. Botão de aviso de teste.
- Testes: unitários (merge, cifra, avisos), e2e/sync.mjs (dois aparelhos contra `wrangler dev`), smoke, estudos, layout.
- v14.1: o 2º aviso de teste não chegava. Causa: ao fechar o app, a atualização automática trocava a lista de avisos no servidor e apagava o teste (que não fazia parte da lista do dia). Agora avisos avulsos ficam guardados (`kv.pushExtra`) até a hora deles. Também: cada aviso tem etiqueta única (com a mesma etiqueta o iPhone troca o anterior em silêncio), sem `topic`, `renotify`, até 3 avisos vencidos por vez; script do SW renomeado para `push-sw-2.js` para forçar atualização.
- v14.2: o Enrolando recomeçava no Mac. Causa: a "primeira abertura do dia" ficava só no localStorage de cada aparelho. Agora cada aparelho grava um evento `seen` (id `seen-<dia>-<aparelho>`, sincronizado) e vale o mais cedo. Eventos `seen` não contam como "dia já usado" (ensurePlan, Hoje). Atividade em andamento, passou do previsto e atraso já vinham dos eventos sincronizados.
- v14.3/14.4: versão e fuso visíveis em Ajustes › iPhone, Mac e avisos; ao voltar ao app o service worker procura versão nova na hora (antes ela precisava recarregar duas vezes).

## v15 — Hoje limpa e cursos sempre em ordem (23/12)
- Ordem dos cursos (`enforceCourseOrder`, `blockedByCourseOrder` em core/study.ts, aplicados em syncStudyBlocks): as aulas pendentes de um curso trocam datas entre si para seguir o número; a aula atrasada mais antiga pega o lugar de hoje e as que ela empurrou ficam "de ontem" para a reorganização; uma aula não aparece se a anterior ficou para outro dia ou "Depois". No mesmo dia, a de número menor vem antes.
- Título de aula: "Curso · Aula N · nome" (taskTitle). Os blocos já criados são renomeados. Códigos soltos (A03) saíram das telas.
- Hoje: cartão branco "Agora/Em andamento" com curso e aula em cima e o nome grande; tópicos, pergunta e "Parei aqui" só depois de "Comecei"; links Já fiz · Ver a aula · Mudar horário · Tá difícil. "Montar hoje/amanhã" saiu da Hoje e do Menu: fica na Semana, dentro do dia. Aviso de cópia de segurança entrou no "Falta completar", que agora mostra um item por vez e alterna a cada 7 s.
- v15.1: nome curto do curso ("Curso · Aula 1 · nome") para o número nunca ser cortado no pote. Os nomes curtos vêm só do arquivo privado (`courseShort`, guardado em studyMeta ao importar de novo, que mantém datas e marcações); sem eles, nome até 12 letras, senão primeira palavra, senão corte.

## v16 — Laranjeira na Hoje (23/12, ideia dela)
- `components/OrangeTree.tsx` (lógica) + `components/treeArt.ts` (desenho final copiado da prévia aprovada; trocar o desenho só ali). Usa o mesmo `computeJar`; nada é gravado além do que já era.
- Uma laranja por atividade: do acordar (embaixo à esquerda) sobe, vira e desce até Dormir (embaixo à direita). Agora = cartão branco com contorno; minhoca só na de agora enquanto enrola (furos/entrada/saída por minutos); podre = só as do fim do dia, pelos últimos 45 min de folga das que ainda cabem (`rotOf`); caídas = `over`, no chão com o nome; cesto com as colhidas e "Já feito". Remédio com cápsula, nunca apodrece nem se move.
- Toque: Mudar de lugar (toca em quem vem depois; Dormir = por último; grava com moveBlockTo em planned−1), Já fiz, Mudar horário/outro dia, Mais opções. Caída: Pôr de volta, Plantar em outro dia. Hora marcada (kind fixed) não muda de lugar.
- Pote continua: Ajustes › Preferências › Tela Hoje (Laranjeira | Pote), `settings.hojeView`.
- Pendente: furos depois de "Comecei" (hoje somem junto com a minhoca).

## v17 (24/12) — app simples
- Hoje vira lista normal: horário, nome, duração; o que não cabe mais no dia fica cinza ("Não cabe mais hoje"). Enrolando, Passou do previsto, tempo de atraso e cronômetros continuam.
- Botão "Reorganizar": "Hoje, a partir de agora" (grava os horários na ordem) ou "Deixar o resto para outros dias" (fecha o dia de estudo: redistribui até o prazo, na ordem dos cursos, dias mais leves primeiro; o resto do dia é pulado). Tudo com desfazer.
- Laranjeira removida (OrangeTree/treeArt apagados) e a opção "Tela Hoje" sai de Ajustes. Semana sem livros (contagem feito/total). Estudos sem estante (lista de cursos).
- Dinheiro sai do menu, do +, do Falta completar, de Ver tudo e de Ajustes. Os dados e as páginas continuam guardados.
- Cores clean: cartões brancos com borda fina.
- **v18.7 (27/12):** segunda passada de limpeza: casos sem subtítulo na Hoje e em Estudos; entregas do projeto sem a categoria em cada linha (ela já é o título do grupo); Estudos com "Importar de novo" e "Mais" (contagens, Copiar meu progresso, tempo de estudo, cursos; Dúvidas só quando houver); "Escolher todos" e "Categorias" viraram botões; dica do Safari só no iPhone fora do app instalado.
- **v18.8 (27/12):** "Pendência" sem quebrar no +; "+ Curso" virou o botão "Novo curso". Conferido que "Preciso de ajuda" aparece inteiro ao rolar até o fim (iPhone SE e 13).
