# Módulo Recepção — Grupo 9

EXTRA-01 (30/11/2026): desenho e legenda do mapa foram compartilhados em `packages/ui/src/MapaMesas.tsx`. Recepção continua com as mesmas ações/autorização; manutenção bloqueia seleção e mesas excluídas pela Administração não aparecem. Critérios em `docs/historia-extra-mesas.md`.

Leia o `AGENTS.md` da raiz e os contratos da Sprint 1 antes de alterar o app. Consulte `screenshots/` e referências Figma antes de mudanças visuais. Este módulo mantém cadastro, busca, abertura e mapa de mesas da Sprint 1, consumindo a API comum por `api-client`; não importa Prisma, banco, segredos no React nem código interno de outro app.

As US-07–13 não justificam alteração funcional na recepção. Preserve autenticação, credenciais e fluxos existentes. Não implemente funcionalidades da Sprint 2 nesta preparação. Mantenha português, componentes compartilhados e configuração segura do Electron.

Sprint 4: US-25 deve refletir a liberação automática no mapa após pagamento da última comanda ativa, conforme `docs/sprint-04.md`. O caixa é um app separado; não mover cobrança para recepção. Preservar a distinção entre liberação manual legada (não registra pagamento) e quitação. Não usar a liberação manual como atalho no serviço de pagamento.
