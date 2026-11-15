CREATE TABLE `contas_agenda` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`paciente_id` text NOT NULL,
	`situacao` text DEFAULT 'ligada' NOT NULL,
	`liberada_em` text,
	`revogada_em` text,
	FOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `contas_agenda_paciente` ON `contas_agenda` (`paciente_id`);--> statement-breakpoint
CREATE TABLE `reservas_agenda` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`paciente_id` text,
	`sessao_id` text,
	`data` text NOT NULL,
	`minuto` integer NOT NULL,
	`duracao_min` integer NOT NULL,
	`situacao` text NOT NULL,
	`recebida_em` text NOT NULL,
	`cancelada_em` text,
	`visto_ate` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `reservas_agenda_data` ON `reservas_agenda` (`data`);--> statement-breakpoint
ALTER TABLE `pedidos_horario` ADD `conta_codigo` text;