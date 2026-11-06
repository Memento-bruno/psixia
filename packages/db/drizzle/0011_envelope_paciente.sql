CREATE TABLE `diario_humor` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`paciente_id` text NOT NULL,
	`data` text NOT NULL,
	`humor` integer NOT NULL,
	`sono` real,
	`nota` text,
	`pedido_id` text,
	FOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `diario_humor_dia` ON `diario_humor` (`paciente_id`,`data`);--> statement-breakpoint
CREATE TABLE `pedidos_paciente` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`paciente_id` text NOT NULL,
	`tipo` text NOT NULL,
	`titulo` text NOT NULL,
	`conteudo` text NOT NULL,
	`referencia` text,
	`chave_publica` text NOT NULL,
	`chave_privada` text,
	`expira_em` text NOT NULL,
	`recebido_em` text,
	`cancelado_em` text,
	`resposta` text,
	`envios` text,
	`decisoes` text,
	`registro_id` text,
	FOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "pedidos_paciente_tipo_valido" CHECK("tipo" IS NULL OR "tipo" IN ('cadastro', 'questionario', 'termo', 'tarefa', 'diario'))
);
--> statement-breakpoint
CREATE INDEX `pedidos_paciente_paciente` ON `pedidos_paciente` (`paciente_id`,`criado_em`);