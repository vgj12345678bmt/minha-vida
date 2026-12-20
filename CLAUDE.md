# Instruções permanentes do repositório

- Leia `docs/REGISTRO.md` primeiro e atualize-o ao terminar.
- Custo zero: nenhum serviço pago, teste gratuito com cobrança ou API paga.
- Repositório PÚBLICO: nunca commitar dados pessoais, de saúde, financeiros ou de pacientes; nenhum dado de exemplo misturado aos registros reais.
- Adesão acima de tudo: um toque para ações frequentes, botões antes de formulários, nada obrigatório além do mínimo, desfazer em vez de confirmar.
- Sem culpa, punição, sequências que zeram ou nota do dia. Nada de botões que não funcionam.
- Nunca alterar doses/horários de medicação, sugerir compensar doses, inventar tratamentos ou diagnósticos.
- Escritas só via `src/db/actions.ts`; lógica nova testável em `src/core/`.
- Antes de publicar: `npm test`, `npm run build` e `node e2e/smoke.mjs` passando.
