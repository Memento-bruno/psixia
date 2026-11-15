CREATE TABLE `area_paciente` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`paciente_id` text NOT NULL,
	`chave_publica` text,
	`codigo` text,
	`ligado_em` text,
	`desligado_em` text,
	`convite_id` text,
	`convite_chave_publica` text,
	`convite_chave_privada` text,
	`convite_expira_em` text,
	FOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `area_paciente_paciente` ON `area_paciente` (`paciente_id`);--> statement-breakpoint
CREATE TABLE `caixa_saida` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`paciente_id` text NOT NULL,
	`envelope` text NOT NULL,
	`entregue_em` text,
	FOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `caixa_saida_paciente` ON `caixa_saida` (`paciente_id`,`criado_em`);--> statement-breakpoint
ALTER TABLE `pedidos_paciente` ADD `na_area` integer;