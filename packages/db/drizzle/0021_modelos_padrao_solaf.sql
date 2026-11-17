-- O app passou a se chamar Solaf (17/11/2026). Os formulários e modelos padrão que se chamavam
-- "(padrão Psixia)" passam a "(padrão Solaf)". Só troca o final do nome: um formulário que a
-- psicóloga renomeou fica como está. A coluna padrao_psieasy continua com o mesmo nome.
UPDATE `modelos_formulario`
SET `nome` = substr(`nome`, 1, length(`nome`) - length('(padrão Psixia)')) || '(padrão Solaf)'
WHERE `nome` GLOB '*(padrão Psixia)';--> statement-breakpoint
UPDATE `modelos_documento`
SET `nome` = substr(`nome`, 1, length(`nome`) - length('(padrão Psixia)')) || '(padrão Solaf)'
WHERE `nome` GLOB '*(padrão Psixia)';
