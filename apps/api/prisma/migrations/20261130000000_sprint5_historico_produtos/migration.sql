ALTER TABLE item_pedido
 ADD COLUMN categoria_historica VARCHAR(32) NULL,
 ADD COLUMN nome_categoria_historica VARCHAR(120) NULL,
 ADD COLUMN setor_historico ENUM('COZINHA','BAR') NULL;
CREATE INDEX ix_pagamento_pago_em ON pagamento(pago_em);
-- Sem backfill: os itens anteriores à migration não têm classificação histórica confiável.
