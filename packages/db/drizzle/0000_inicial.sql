CREATE TABLE `agenda_eventos` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`legado_id` integer,
	`titulo` text,
	`descricao` text,
	`inicio` text,
	`duracao_min` integer,
	`serie_id` text,
	`regra_recorrencia` text,
	`paciente_id` text,
	FOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `agenda_eventos_inicio` ON `agenda_eventos` (`inicio`);--> statement-breakpoint
CREATE INDEX `agenda_eventos_paciente` ON `agenda_eventos` (`paciente_id`);--> statement-breakpoint
CREATE TABLE `alteracoes` (
	`hlc` text PRIMARY KEY NOT NULL,
	`tabela` text NOT NULL,
	`registro_id` text NOT NULL,
	`campo` text NOT NULL,
	`valor` text,
	`bases` text DEFAULT '[]' NOT NULL,
	`dispositivo_id` text NOT NULL,
	`enviada_em` text
);
--> statement-breakpoint
CREATE INDEX `alteracoes_registro` ON `alteracoes` (`tabela`,`registro_id`,`campo`);--> statement-breakpoint
CREATE INDEX `alteracoes_pendentes` ON `alteracoes` (`enviada_em`);--> statement-breakpoint
CREATE TABLE `arquivos` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`tipo` text NOT NULL,
	`mime` text NOT NULL,
	`conteudo` blob NOT NULL,
	`hash` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `campos_formulario` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`modelo_id` text NOT NULL,
	`secao_id` text,
	`rotulo` text NOT NULL,
	`ajuda` text,
	`tipo` text NOT NULL,
	`opcoes` text,
	`obrigatorio` integer DEFAULT false NOT NULL,
	`ordem` text NOT NULL,
	`mostrar_se` text,
	`alerta` text,
	`sensivel` integer DEFAULT false NOT NULL,
	`destacar_no_resumo` integer DEFAULT false NOT NULL,
	`chave_legado` text,
	`arquivado_em` text,
	FOREIGN KEY (`modelo_id`) REFERENCES `modelos_formulario`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`secao_id`) REFERENCES `secoes_formulario`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "campos_formulario_obrigatorio_booleano" CHECK("obrigatorio" IN (0, 1)),
	CONSTRAINT "campos_formulario_sensivel_booleano" CHECK("sensivel" IN (0, 1)),
	CONSTRAINT "campos_formulario_destacar_no_resumo_booleano" CHECK("destacar_no_resumo" IN (0, 1)),
	CONSTRAINT "campos_formulario_tipo_valido" CHECK("tipo" IS NULL OR "tipo" IN ('texto_curto', 'texto_longo', 'sim_nao', 'sim_nao_detalhe', 'escolha_unica', 'multipla_escolha', 'data', 'numero', 'escala', 'lista_medicamentos', 'instrucao'))
);
--> statement-breakpoint
CREATE INDEX `campos_formulario_modelo` ON `campos_formulario` (`modelo_id`,`ordem`);--> statement-breakpoint
CREATE INDEX `campos_formulario_chave_legado` ON `campos_formulario` (`modelo_id`,`chave_legado`);--> statement-breakpoint
CREATE TABLE `configuracoes` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`chave` text NOT NULL,
	`valor` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `configuracoes_chave` ON `configuracoes` (`chave`);--> statement-breakpoint
CREATE TABLE `contatos_emergencia` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`paciente_id` text NOT NULL,
	`nome` text,
	`telefone` text,
	`parentesco` text,
	FOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `contatos_emergencia_paciente` ON `contatos_emergencia` (`paciente_id`);--> statement-breakpoint
CREATE TABLE `dispositivos` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`nome` text NOT NULL,
	`chave_publica` text NOT NULL,
	`pareado_em` text NOT NULL,
	`revogado_em` text
);
--> statement-breakpoint
CREATE TABLE `documentos_emitidos` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`legado_id` integer,
	`paciente_id` text,
	`modelo_documento_id` text,
	`modelo_versao` integer,
	`tipo` text NOT NULL,
	`numero` text,
	`emitido_em` text,
	`dados` text NOT NULL,
	FOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`modelo_documento_id`) REFERENCES `modelos_documento`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `documentos_emitidos_paciente` ON `documentos_emitidos` (`paciente_id`);--> statement-breakpoint
CREATE TABLE `importacoes_legado` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`arquivo_hash` text NOT NULL,
	`origem` text,
	`versao_detectada` text,
	`iniciada_em` text NOT NULL,
	`concluida_em` text,
	`relatorio` text
);
--> statement-breakpoint
CREATE INDEX `importacoes_legado_hash` ON `importacoes_legado` (`arquivo_hash`);--> statement-breakpoint
CREATE TABLE `legado_linhas` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`importacao_id` text NOT NULL,
	`tabela` text NOT NULL,
	`chave_original` text NOT NULL,
	`linha_json` text NOT NULL,
	`registro_tabela` text,
	`registro_id` text,
	FOREIGN KEY (`importacao_id`) REFERENCES `importacoes_legado`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `legado_linhas_origem` ON `legado_linhas` (`importacao_id`,`tabela`,`chave_original`);--> statement-breakpoint
CREATE INDEX `legado_linhas_registro` ON `legado_linhas` (`registro_id`);--> statement-breakpoint
CREATE TABLE `modelos_documento` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`nome` text NOT NULL,
	`tipo` text NOT NULL,
	`conteudo` text NOT NULL,
	`versao` integer DEFAULT 1 NOT NULL,
	`padrao_psieasy` integer DEFAULT false NOT NULL,
	`arquivado_em` text,
	CONSTRAINT "modelos_documento_padrao_psieasy_booleano" CHECK("padrao_psieasy" IN (0, 1))
);
--> statement-breakpoint
CREATE TABLE `modelos_formulario` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`nome` text NOT NULL,
	`tipo` text NOT NULL,
	`versao` integer DEFAULT 1 NOT NULL,
	`padrao_psieasy` integer DEFAULT false NOT NULL,
	`arquivado_em` text,
	CONSTRAINT "modelos_formulario_padrao_psieasy_booleano" CHECK("padrao_psieasy" IN (0, 1)),
	CONSTRAINT "modelos_formulario_tipo_valido" CHECK("tipo" IS NULL OR "tipo" IN ('anamnese', 'historico', 'outro'))
);
--> statement-breakpoint
CREATE TABLE `pacientes` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`codigo` text NOT NULL,
	`nome` text NOT NULL,
	`nascimento` text,
	`nascimento_confirmado` integer DEFAULT false NOT NULL,
	`sexo` text,
	`escolaridade` text,
	`profissao` text,
	`formacao` text,
	`nacionalidade` text,
	`naturalidade` text,
	`cpf` text,
	`email` text,
	`celular` text,
	`celular_e164` text,
	`valor_sessao_centavos` integer,
	`cadastrado_em` text,
	`status` text DEFAULT 'ativo' NOT NULL,
	CONSTRAINT "pacientes_nascimento_confirmado_booleano" CHECK("nascimento_confirmado" IN (0, 1)),
	CONSTRAINT "pacientes_status_valido" CHECK("status" IS NULL OR "status" IN ('ativo', 'inativo', 'alta'))
);
--> statement-breakpoint
CREATE INDEX `pacientes_codigo` ON `pacientes` (`codigo`);--> statement-breakpoint
CREATE INDEX `pacientes_nome` ON `pacientes` (`nome`);--> statement-breakpoint
CREATE INDEX `pacientes_cpf` ON `pacientes` (`cpf`);--> statement-breakpoint
CREATE TABLE `paineis` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`nome` text NOT NULL,
	`layout` text NOT NULL,
	`ordem` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `profissionais` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`nome` text,
	`nascimento` text,
	`cpf` text,
	`cnpj` text,
	`crp` text,
	`email` text,
	`telefone` text,
	`endereco_logradouro` text,
	`endereco_numero` text,
	`endereco_cidade` text,
	`endereco_uf` text,
	`endereco_cep` text
);
--> statement-breakpoint
CREATE TABLE `respostas_formulario` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`modelo_id` text NOT NULL,
	`versao_modelo` integer NOT NULL,
	`paciente_id` text NOT NULL,
	`legado_id` text,
	`preenchido_em` text,
	FOREIGN KEY (`modelo_id`) REFERENCES `modelos_formulario`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `respostas_formulario_paciente` ON `respostas_formulario` (`paciente_id`,`modelo_id`);--> statement-breakpoint
CREATE TABLE `schema_migrations` (
	`versao` integer PRIMARY KEY NOT NULL,
	`nome` text NOT NULL,
	`aplicada_em` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `secoes_formulario` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`modelo_id` text NOT NULL,
	`titulo` text NOT NULL,
	`ordem` text NOT NULL,
	`arquivado_em` text,
	FOREIGN KEY (`modelo_id`) REFERENCES `modelos_formulario`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `secoes_formulario_modelo` ON `secoes_formulario` (`modelo_id`,`ordem`);--> statement-breakpoint
CREATE TABLE `sessoes` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`legado_id` integer,
	`paciente_id` text NOT NULL,
	`data` text,
	`hora_inicio` text,
	`duracao_min` integer,
	`objetivo` text,
	`evolucao` text,
	`observacoes` text,
	`presenca` text,
	`paga` integer,
	`valor_centavos` integer,
	`agenda_evento_id` text,
	FOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`agenda_evento_id`) REFERENCES `agenda_eventos`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "sessoes_paga_booleano" CHECK("paga" IS NULL OR "paga" IN (0, 1)),
	CONSTRAINT "sessoes_presenca_valido" CHECK("presenca" IS NULL OR "presenca" IN ('presente', 'falta', 'falta_justificada'))
);
--> statement-breakpoint
CREATE INDEX `sessoes_paciente_data` ON `sessoes` (`paciente_id`,`data`);--> statement-breakpoint
CREATE INDEX `sessoes_data` ON `sessoes` (`data`);--> statement-breakpoint
CREATE TABLE `valores_resposta` (
	`id` text PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`atualizado_em` text NOT NULL,
	`excluido_em` text,
	`resposta_id` text NOT NULL,
	`campo_id` text NOT NULL,
	`valor_texto` text,
	`valor_numero` real,
	`valor_bool` integer,
	`valor_data` text,
	`valor_json` text,
	FOREIGN KEY (`resposta_id`) REFERENCES `respostas_formulario`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`campo_id`) REFERENCES `campos_formulario`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "valores_resposta_valor_bool_booleano" CHECK("valor_bool" IS NULL OR "valor_bool" IN (0, 1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `valores_resposta_campo` ON `valores_resposta` (`resposta_id`,`campo_id`);