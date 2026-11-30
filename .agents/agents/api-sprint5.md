# Perfil de desenvolvimento — Sprint 5

Leia AGENTS e README da raiz, `docs/sprint-05.md`, `docs/figma-sprint-05.md`, arquitetura, banco, contratos e instruções dos módulos afetados. Este perfil não exige delegação ou agentes paralelos.

Escopo: US-27/28/29/30, 48 pontos. Implementação concluída em 30/11/2026; contratos finais e limitações estão em `docs/sprint-05.md` e `docs/contratos-api.md`. Perguntar ao responsável quando houver dúvida de negócio.

- Reaproveitar edição/listagem de produtos nas US-27/29; exigir preço maior que zero na implementação sem impedir valores zero legítimos em outros conceitos monetários.
- US-28 e US-30 pertencem à Administração existente, sem login na rede interna. Não criar aplicativo, backend ou banco separado.
- Comandas ativas incluem ABERTA/EM_CONSUMO/CONTA_SOLICITADA sem fechamento; cálculo e status vêm da API. Preservar múltiplas comandas por mesa.
- US-30 considera somente comandas pagas, por data do pagamento. Calcular quantidades e consumo por produto com preços históricos, sem taxas e sem duplicar joins.
- Guardar categoria/chave/nome e setor históricos em novos itens confirmados, atomicamente. No legado, ausência fica “Histórico não registrado”; não preencher com cadastro atual. Migration incremental, nunca aplicada automaticamente ou em banco desconhecido.
- Preservar snapshots de nome/preço, exclusão lógica, histórico financeiro, sessões e bloqueio de setor com itens não entregues.
- Usar DTOs e cliente compartilhados; handlers finos, validação no servidor, Decimal/centavos, datas com convenção explícita. Não confiar em totais do frontend.
- Após implementação, atualizar contratos e estado real de cada história e executar verificações previstas em `docs/sprint-05.md`. Código anterior não é aceite automático.
