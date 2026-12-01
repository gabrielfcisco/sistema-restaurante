# EXTRA-01 — Gerenciar mesas

História extra solicitada em 30/11/2026, fora das US-01–30 e dos 48 pontos da Sprint 5. Pontuação a definir. Cartão acrescentado à planilha `cartoes_UNICA_PLANILHA_DUPLEX.xlsx`, aba `Imprimir`, frente A388:F399 e verso H413:M424.

Como administrador, quero gerenciar as mesas em um mapa para organizar sua numeração e disponibilidade.

## Critérios e decisões

- Administração habilita Mesas e usa o mesmo componente visual da recepção, com número, estado e quantidade de comandas abertas.
- Permite cadastrar uma mesa livre e alterar seu número para um inteiro positivo disponível. Não inclui inversão entre duas mesas.
- Permite colocar em manutenção e retirar da manutenção, voltando a livre. Uma edição de número mantém o estado e o identificador da mesa.
- Renumeração, manutenção e exclusão são bloqueadas enquanto existir qualquer comanda ABERTA, EM_CONSUMO ou CONTA_SOLICITADA. Bloqueio é transacional no servidor, usando o mesmo lock de mesa da abertura de atendimento.
- Exclusão exige confirmação na interface e é lógica. A mesa sai dos mapas de atendimento e da busca do garçom; relações com comandas, pedidos e pagamentos continuam existentes. Dispositivo vinculado a mesa excluída não pode abrir acesso; sua configuração pode ser alterada para outra mesa pelo fluxo administrativo já existente.
- Números de mesas excluídas permanecem reservados pela unicidade existente, com mensagem explícita ao tentar reutilizá-los. Não há restauração ou troca de números nesta história.
- Pré-contas e pagamentos mantêm o documento histórico já persistido. Renumeração não modifica documentos financeiros. Consultas operacionais usam a numeração atual da mesa.
- Administração reconcilia o mapa a cada 5 segundos e recepção mantém seu intervalo de 15 segundos. Há atualização manual, estados de carregamento, vazio, falha e confirmação de gravação.

## Implementação

API comum em `apps/api/src/modules/administracao/mesas.ts`; DTOs em contracts e chamadas em api-client. `packages/ui/src/MapaMesas.tsx` e `mesas.css` compartilham desenho/legenda entre Recepção e Administração. Não são importados arquivos internos de um app pelo outro.

Rotas internas, sem login como as demais rotas da Administração:

| Método/rota | Corpo e resposta |
|---|---|
| GET `/administracao/mesas` | `MesaDto[]`, sem mesas excluídas, ordenadas por número |
| POST `/administracao/mesas` | `{numero}` → 201 `MesaDto`, inicialmente LIVRE |
| PATCH `/administracao/mesas/:idMesa` | `{numero}` ou `{manutencao:boolean}` → 200 `MesaDto` |
| DELETE `/administracao/mesas/:idMesa` | Sem corpo → 204, exclusão lógica |

400 para número/status/corpo inválidos; 404 para mesa ausente/excluída; 409 para mesa com comandas ou número duplicado. Unicidade do banco também protege alterações simultâneas. Não aceitar estado OCUPADA nem liberação manual pelo formulário de gestão.

Migration incremental `20261130010000_gestao_mesas_extra` adiciona apenas `mesa.excluida_em` anulável, sem excluir dados. Aplicada no banco local conhecido `gerenciamento_restaurante` em 30/11/2026. Outros ambientes devem conferir o destino, executar `npm run db:deploy` e `npm run db:generate` e reiniciar a API.

## Verificação

- `npm run check`: lint, tipos, 32 testes sem banco, builds e validação Prisma passaram. Cinco suítes MySQL são opcionais nesse comando.
- `tests/mesas-extra-mysql.test.ts`: banco descartável; cadastro, duplicidade, dispositivo após renumeração, manutenção, bloqueio de todos os status ativos, preservação de pedido/pagamento, exclusão dos mapas e concorrência com abertura passaram (4 testes).
- `scripts/test-mesas-desktop.mjs`: passou contra API/banco descartáveis. Electron oculto confirmou cadastro, duplicidade, renumeração, manutenção, bloqueio de ocupadas, cancelamento e confirmação de exclusão. Mapa da recepção e registro excluído conferidos na API/MySQL. Revisão visual em 1440 px e 760 px, sem overflow horizontal. Exige `TEST_DATABASE_URL` local.
- Excel: frente e verso da EXTRA-01 renderizados e conferidos; células, estilos e mesclagens originais preservados. Sem pontuação inventada.

Referências: mapa existente da recepção, captura `apps/administracao/screenshots/figma-administracao.png` e metadados consultados do nó Administração 4:1702 em 30/11/2026. A referência não detalha gestão de mesas; os controles seguem os formulários já usados na Administração e as decisões do responsável.
