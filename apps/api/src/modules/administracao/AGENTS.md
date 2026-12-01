# Categorias — US-19

EXTRA-01 autorizada em 30/11/2026: `mesas.ts` centraliza cadastro, renumeração, manutenção e exclusão lógica de mesas. Consultar `docs/historia-extra-mesas.md`. Usar lock da mesa compartilhado com abertura, rejeitar qualquer comanda ativa e preservar histórico; não remover fisicamente mesas nem reutilizar número excluído.

## Sprint 5 — implementada

Consultar `docs/sprint-05.md` na raiz antes de trabalhar em US-27/28/29/30. `produtos.ts` já implementa gestão completa; reaproveitar. Comandas abertas e desempenho são consultas da administração em `produtos.ts`. Classificação de relatório vem de snapshots históricos de novos itens; não reconstruir legado pelo Produto. Rotas e validações estão implementadas; consultar a seção de entrega da sprint. Decisões de Sprint 5 e ajustes de 26/11 prevalecem sobre restrições históricas abaixo.

**Estado em 25/11/2026:** US-20/22/23/24/25/26 implementadas. O estado e contratos finais ao fim de `docs/sprint-04.md` (na raiz) prevalecem sobre as notas históricas de preparação abaixo. Preservar as regras e restrições de escopo.

API comum, sem login, somente na rede interna. IDs de categorias são textos estáveis; nome editável obrigatório e aparado, com unicidade protegida pela collation `utf8mb4_unicode_ci` no banco. Não excluir categorias/produtos/histórico. Inativação deve continuar impedindo catálogo e confirmação de novos itens. Preserve a serialização com a confirmação de pedidos.

Sprint 4: US-20/26 acrescentarão setor/cadastro de produtos neste módulo quando solicitadas. Ler `docs/sprint-04.md` na raiz. Usar campos existentes de Produto e Categoria; alinhar DTOs e validação entre as histórias. Não incluir upload nem edição de preço da US-27. Bloquear alteração de setor com itens ainda não entregues, conforme decisão do responsável, incluindo proteção contra confirmação concorrente de pedidos.

## Ajustes solicitados em 26/11/2026

O responsável autorizou edição completa e exclusão de produtos, envio de fotos, exclusão de categorias e consulta do histórico de pagamentos. Estas decisões substituem as restrições anteriores sobre esse escopo. ItemPedido preserva nome/preço no momento da confirmação; não voltar a recalcular pedidos pelo preço atual do cadastro. A migration incremental `20261126000000_gestao_produtos` registra os valores disponíveis dos itens existentes. Produtos excluídos ficam fora da gestão e do cardápio, mantendo relações históricas. Categorias com produtos vinculados não podem ser excluídas. Conta com consumo zero não pode ser solicitada, emitida ou paga.
