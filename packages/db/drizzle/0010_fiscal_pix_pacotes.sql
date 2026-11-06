CREATE TABLE `pacotes` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`paciente_id` text NOT NULL,
	`tipo` text NOT NULL,
	`descricao` text,
	`sessoes_total` integer,
	`inicio` text NOT NULL,
	`fim` text,
	`valor_total_centavos` integer NOT NULL,
	`encerrado_em` text,
	FOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "pacotes_tipo_valido" CHECK("tipo" IS NULL OR "tipo" IN ('sessoes', 'mensal'))
);
--> statement-breakpoint
CREATE INDEX `pacotes_paciente` ON `pacotes` (`paciente_id`,`inicio`);--> statement-breakpoint
CREATE TABLE `parcelas_pacote` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`pacote_id` text NOT NULL,
	`numero` integer NOT NULL,
	`vencimento` text NOT NULL,
	`valor_centavos` integer NOT NULL,
	`paga` integer DEFAULT false NOT NULL,
	`pago_em` text,
	`receita_saude_em` text,
	FOREIGN KEY (`pacote_id`) REFERENCES `pacotes`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "parcelas_pacote_paga_booleano" CHECK("paga" IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `parcelas_pacote_pacote` ON `parcelas_pacote` (`pacote_id`,`numero`);--> statement-breakpoint
ALTER TABLE `pacientes` ADD `pagador_nome` text;--> statement-breakpoint
ALTER TABLE `pacientes` ADD `pagador_cpf` text;--> statement-breakpoint
ALTER TABLE `profissionais` ADD `pix_chave` text;--> statement-breakpoint
ALTER TABLE `profissionais` ADD `pix_nome` text;--> statement-breakpoint
ALTER TABLE `profissionais` ADD `pix_cidade` text;--> statement-breakpoint
ALTER TABLE `profissionais` ADD `pix_no_recibo` integer;--> statement-breakpoint
ALTER TABLE `sessoes` ADD `pago_em` text;--> statement-breakpoint
ALTER TABLE `sessoes` ADD `receita_saude_em` text;--> statement-breakpoint
ALTER TABLE `sessoes` ADD `pacote_id` text;