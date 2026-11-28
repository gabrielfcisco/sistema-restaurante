# Referências visuais — Sprint 5

Em 28/11/2026 foram consultados a captura versionada `apps/administracao/screenshots/figma-administracao.png` e os metadados atuais do [nó Administração 4:1702](https://www.figma.com/design/d4bhW06MzSoifev04TyKF2/Sem-t%C3%ADtulo?node-id=4-1702), pelo conector Figma. Não foi criada uma nova captura nem alterado o arquivo Figma.

A referência apresenta menu lateral, indicadores de comandas abertas/mesas ocupadas/valores parciais, exemplo de comanda com mesa e horário, gestão de produtos e resumo de relatório com período, categoria, setor, quantidade e total por produto. É uma composição geral; não detalha todos os formulários e estados.

O responsável confirmou em 28/11 que US-28/30 ficam no app Administração existente e que lacunas do Figma podem ser adaptadas ao padrão atual. Reutilizar cores, tipografia, menu, tabelas e controles existentes. US-27/29 reutilizam `src/Produtos.tsx` e sua persistência real.

Preparação das futuras telas:
- Comandas: indicadores e lista com identificação, mesa, abertura, status e consumo parcial; carregamento, ausência de comandas, atualização e falha de conexão visíveis.
- Relatórios: período, categoria histórica e setor histórico; tabela de produtos com quantidade e total de consumo; estados vazio/erro e classificação “Histórico não registrado” para legado.
- Produtos: manter edição existente; ajustar preço mínimo na implementação e refletir alterações no cliente.

Valores ilustrativos do Figma não são dados de produção ou seeds. Não usar a captura como fundo da aplicação nem declarar funcionamento com números fixos. Consultar contexto de design e captura novamente antes da implementação visual, sobretudo se o arquivo mudar. Regras de cálculo e decisões prevalecentes estão em [sprint-05.md](sprint-05.md).
