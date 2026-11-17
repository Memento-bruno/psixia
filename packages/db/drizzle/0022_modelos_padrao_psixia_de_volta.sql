-- O nome voltou a ser Psixia (Bruno, 17/11/2026, depois de um dia como Solaf). Desfaz a migração
-- anterior: "(padrão Solaf)" volta a "(padrão Psixia)". As duas ficam na lista para os bancos que
-- já passaram pela 0021 não ficarem "mais novos que o app".
UPDATE `modelos_formulario`
SET `nome` = substr(`nome`, 1, length(`nome`) - length('(padrão Solaf)')) || '(padrão Psixia)'
WHERE `nome` GLOB '*(padrão Solaf)';--> statement-breakpoint
UPDATE `modelos_documento`
SET `nome` = substr(`nome`, 1, length(`nome`) - length('(padrão Solaf)')) || '(padrão Psixia)'
WHERE `nome` GLOB '*(padrão Solaf)';
