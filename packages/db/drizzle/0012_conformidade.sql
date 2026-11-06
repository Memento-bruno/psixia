CREATE TABLE `anexos_restritos` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`paciente_id` text NOT NULL,
	`titulo` text NOT NULL,
	`data` text,
	`observacoes` text,
	`nome_arquivo` text,
	`mime` text,
	`conteudo` blob,
	FOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `anexos_restritos_paciente` ON `anexos_restritos` (`paciente_id`,`data`);--> statement-breakpoint
CREATE TABLE `conformidade_pacientes` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`paciente_id` text NOT NULL,
	`exclusao_pedida_em` text,
	`exclusao_a_partir_de` text,
	`online_justificativa` text,
	`online_responsavel` integer,
	`online_registrado_em` text,
	FOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "conformidade_pacientes_online_responsavel_booleano" CHECK("online_responsavel" IS NULL OR "online_responsavel" IN (0, 1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `conformidade_pacientes_paciente` ON `conformidade_pacientes` (`paciente_id`);--> statement-breakpoint
CREATE TABLE `registros_apagados` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`tabela` text NOT NULL,
	`registro_id` text NOT NULL,
	`apagado_em` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `registros_apagados_registro` ON `registros_apagados` (`tabela`,`registro_id`);