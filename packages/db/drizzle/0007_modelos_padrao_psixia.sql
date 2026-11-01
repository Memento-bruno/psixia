-- O nome PsiEasy é marca registrada de outro programa. Os formulários que vieram do app antigo
-- ("Anamnese (padrão PsiEasy)" e "Histórico médico e psicológico (padrão PsiEasy)") passam a se
-- chamar "(padrão Psixia)". Só troca o final do nome: um formulário que a psicóloga renomeou fica
-- como está. A coluna padrao_psieasy continua com o mesmo nome (mudar quebraria bancos e backups).
UPDATE `modelos_formulario`
SET `nome` = substr(`nome`, 1, length(`nome`) - length('(padrão PsiEasy)')) || '(padrão Psixia)'
WHERE `nome` GLOB '*(padrão PsiEasy)';--> statement-breakpoint
UPDATE `modelos_documento`
SET `nome` = substr(`nome`, 1, length(`nome`) - length('(padrão PsiEasy)')) || '(padrão Psixia)'
WHERE `nome` GLOB '*(padrão PsiEasy)';
