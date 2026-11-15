CREATE TABLE `pedidos_horario` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`recebido_em` text NOT NULL,
	`link_id` text NOT NULL,
	`data` text NOT NULL,
	`minuto` integer NOT NULL,
	`duracao_min` integer NOT NULL,
	`para` text NOT NULL,
	`nome` text NOT NULL,
	`cpf` text NOT NULL,
	`email` text NOT NULL,
	`celular` text NOT NULL,
	`menor_nome` text,
	`menor_nascimento` text,
	`consentimento` text NOT NULL,
	`contato_futuro` integer DEFAULT false NOT NULL,
	`guarda_meses` integer DEFAULT 6 NOT NULL,
	`situacao` text DEFAULT 'novo' NOT NULL,
	`paciente_id` text,
	`sessao_id` text,
	`resolvido_em` text,
	FOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `pedidos_horario_recebido` ON `pedidos_horario` (`recebido_em`);