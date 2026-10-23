CREATE TABLE `versoes_formulario` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`modelo_id` text NOT NULL,
	`versao` integer NOT NULL,
	`estrutura` text NOT NULL,
	FOREIGN KEY (`modelo_id`) REFERENCES `modelos_formulario`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `versoes_formulario_versao` ON `versoes_formulario` (`modelo_id`,`versao`);