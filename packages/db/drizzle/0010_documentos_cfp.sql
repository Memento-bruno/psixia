CREATE TABLE `rede_contatos` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`nome` text NOT NULL,
	`categoria` text NOT NULL,
	`registro` text,
	`servico` text,
	`telefone` text,
	`email` text,
	`endereco` text,
	`observacoes` text,
	`arquivado_em` text
);
--> statement-breakpoint
ALTER TABLE `documentos_emitidos` ADD `finalidade` text;--> statement-breakpoint
ALTER TABLE `documentos_emitidos` ADD `destinatario` text;--> statement-breakpoint
ALTER TABLE `documentos_emitidos` ADD `entregue_em` text;--> statement-breakpoint
ALTER TABLE `documentos_emitidos` ADD `entregue_a` text;--> statement-breakpoint
ALTER TABLE `documentos_emitidos` ADD `entrega_forma` text;--> statement-breakpoint
ALTER TABLE `documentos_emitidos` ADD `devolutiva_em` text;--> statement-breakpoint
ALTER TABLE `documentos_emitidos` ADD `devolutiva_obs` text;--> statement-breakpoint
ALTER TABLE `documentos_emitidos` ADD `assinado_arquivo_id` text REFERENCES arquivos(id);