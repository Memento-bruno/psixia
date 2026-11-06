CREATE TABLE `despesas` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`data` text NOT NULL,
	`valor_centavos` integer NOT NULL,
	`categoria` text NOT NULL,
	`descricao` text,
	`dedutivel` integer DEFAULT false NOT NULL,
	`rateio` real,
	`recorrente` integer DEFAULT false NOT NULL,
	`origem_id` text,
	`origem` text,
	`comprovante_id` text,
	CONSTRAINT "despesas_dedutivel_booleano" CHECK("dedutivel" IN (0, 1)),
	CONSTRAINT "despesas_recorrente_booleano" CHECK("recorrente" IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `despesas_data` ON `despesas` (`data`);--> statement-breakpoint
CREATE INDEX `despesas_origem` ON `despesas` (`origem`);--> statement-breakpoint
CREATE TABLE `formacoes` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`data` text NOT NULL,
	`tipo` text NOT NULL,
	`titulo` text NOT NULL,
	`instituicao` text,
	`horas` real,
	`valor_centavos` integer,
	`despesa_id` text,
	`certificado_id` text
);
--> statement-breakpoint
CREATE INDEX `formacoes_data` ON `formacoes` (`data`);