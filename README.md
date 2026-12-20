# MINHA VIDA

Aplicativo pessoal de rotina e funções executivas. App web instalável (PWA), mobile first para iPhone.

- Endereço: https://vgj12345678bmt.github.io/minha-vida/
- No iPhone: abrir no Safari → Compartilhar → **Adicionar à Tela de Início**.

## Privacidade

Este repositório contém **apenas o código**. Todos os registros ficam no armazenamento local do aparelho
(IndexedDB) e só saem dele quando o backup é exportado manualmente. Nenhum servidor, nenhuma conta, nenhuma API paga.

## Desenvolvimento

```
npm ci
npm test          # testes unitários (vitest)
npm run build     # gera dist/
npm run preview   # serve dist/ em localhost:4173/minha-vida/
node e2e/smoke.mjs  # fluxo completo no Chrome (precisa do preview rodando)
```

Publicação: todo push na branch `main` roda testes, build e publica no GitHub Pages (`.github/workflows/deploy.yml`).

Registro de decisões, testes, problemas e ponto de retomada: [docs/REGISTRO.md](docs/REGISTRO.md).
