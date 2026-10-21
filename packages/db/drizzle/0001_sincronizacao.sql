CREATE TABLE `alteracoes_fila` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`tabela` text NOT NULL,
	`registro_id` text NOT NULL,
	`campo` text NOT NULL,
	`valor` text
);
--> statement-breakpoint
CREATE TABLE `sync_local` (
	`chave` text PRIMARY KEY NOT NULL,
	`valor` text NOT NULL
);
--> statement-breakpoint
-- A tabela alteracoes nunca foi usada antes da Fase 3 (está vazia em todo banco): recriar é seguro.
DROP TABLE `alteracoes`;--> statement-breakpoint
CREATE TABLE `alteracoes` (
	`hlc` text PRIMARY KEY NOT NULL,
	`tabela` text NOT NULL,
	`registro_id` text NOT NULL,
	`campo` text NOT NULL,
	`valor` text,
	`bases` text DEFAULT '[]' NOT NULL,
	`dispositivo_id` text NOT NULL,
	`enviada_em` text,
	`substituida` integer DEFAULT false NOT NULL,
	CONSTRAINT "alteracoes_substituida_booleano" CHECK("substituida" IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `alteracoes_registro` ON `alteracoes` (`tabela`,`registro_id`,`campo`);--> statement-breakpoint
CREATE INDEX `alteracoes_pendentes` ON `alteracoes` (`dispositivo_id`,`enviada_em`);