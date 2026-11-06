CREATE TABLE `autorizacoes_convenio` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`paciente_id` text NOT NULL,
	`convenio_id` text NOT NULL,
	`numero_guia` text,
	`senha` text,
	`carteira` text,
	`sessoes_autorizadas` integer NOT NULL,
	`inicio` text NOT NULL,
	`validade` text,
	`codigo_procedimento` text,
	`valor_centavos` integer,
	`observacao` text,
	FOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `autorizacoes_convenio_paciente` ON `autorizacoes_convenio` (`paciente_id`,`inicio`);--> statement-breakpoint
CREATE TABLE `lista_espera` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`paciente_id` text,
	`nome` text NOT NULL,
	`celular` text,
	`email` text,
	`dias` text,
	`turnos` text,
	`prioridade` text DEFAULT 'normal' NOT NULL,
	`observacao` text,
	`entrada` text NOT NULL,
	`avisado_em` text,
	`resolvido_em` text,
	FOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `lista_espera_entrada` ON `lista_espera` (`entrada`);--> statement-breakpoint
ALTER TABLE `convenios` ADD `registro_ans` text;--> statement-breakpoint
ALTER TABLE `convenios` ADD `codigo_prestador` text;--> statement-breakpoint
ALTER TABLE `sessoes` ADD `confirmada_em` text;