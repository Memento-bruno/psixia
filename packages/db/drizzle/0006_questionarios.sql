CREATE TABLE `aplicacoes_questionario` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`questionario_id` text NOT NULL,
	`paciente_id` text NOT NULL,
	`aplicado_em` text NOT NULL,
	`versao_questionario` integer NOT NULL,
	`estrutura` text NOT NULL,
	`respostas` text NOT NULL,
	`pontuacao` real,
	`faixa` text,
	`observacoes` text,
	FOREIGN KEY (`questionario_id`) REFERENCES `questionarios`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `aplicacoes_questionario_paciente` ON `aplicacoes_questionario` (`paciente_id`,`aplicado_em`);--> statement-breakpoint
CREATE TABLE `questionarios` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`nome` text NOT NULL,
	`sigla` text,
	`estrutura` text NOT NULL,
	`versao` integer DEFAULT 1 NOT NULL,
	`origem` text,
	`arquivado_em` text
);
