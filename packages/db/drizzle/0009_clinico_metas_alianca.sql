CREATE TABLE `aliancas_sessao` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`paciente_id` text NOT NULL,
	`sessao_id` text NOT NULL,
	`data` text NOT NULL,
	`versao` integer DEFAULT 1 NOT NULL,
	`respostas` text NOT NULL,
	`media` real NOT NULL,
	`respondido_por` text NOT NULL,
	FOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sessao_id`) REFERENCES `sessoes`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "aliancas_sessao_respondido_por_valido" CHECK("respondido_por" IS NULL OR "respondido_por" IN ('psicologa', 'paciente'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `aliancas_sessao_sessao` ON `aliancas_sessao` (`sessao_id`);--> statement-breakpoint
CREATE INDEX `aliancas_sessao_paciente` ON `aliancas_sessao` (`paciente_id`,`data`);--> statement-breakpoint
CREATE TABLE `horas_supervisao` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`data` text NOT NULL,
	`duracao_min` integer NOT NULL,
	`supervisora` text,
	`modalidade` text,
	`temas` text
);
--> statement-breakpoint
CREATE INDEX `horas_supervisao_data` ON `horas_supervisao` (`data`);--> statement-breakpoint
CREATE TABLE `metas_terapeuticas` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`paciente_id` text NOT NULL,
	`texto` text NOT NULL,
	`prazo` text,
	`indicador` text,
	`status` text DEFAULT 'ativa' NOT NULL,
	`ordem` text NOT NULL,
	`origem` text,
	FOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "metas_terapeuticas_status_valido" CHECK("status" IS NULL OR "status" IN ('ativa', 'alcancada', 'pausada', 'encerrada'))
);
--> statement-breakpoint
CREATE INDEX `metas_terapeuticas_paciente` ON `metas_terapeuticas` (`paciente_id`);--> statement-breakpoint
CREATE TABLE `progresso_metas` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`meta_id` text NOT NULL,
	`sessao_id` text NOT NULL,
	`data` text NOT NULL,
	`nota` integer NOT NULL,
	FOREIGN KEY (`meta_id`) REFERENCES `metas_terapeuticas`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sessao_id`) REFERENCES `sessoes`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "progresso_metas_nota_valida" CHECK(nota BETWEEN 0 AND 10)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `progresso_metas_meta_sessao` ON `progresso_metas` (`meta_id`,`sessao_id`);