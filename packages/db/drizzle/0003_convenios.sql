CREATE TABLE `convenios` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`nome` text NOT NULL,
	`tipo` text NOT NULL,
	`mensalidade_centavos` integer,
	`desconto_percentual` real,
	`inicio` text NOT NULL,
	`fim` text
);
--> statement-breakpoint
ALTER TABLE `pacientes` ADD `tipo` text;--> statement-breakpoint
ALTER TABLE `pacientes` ADD `convenio_id` text;