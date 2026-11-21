// Gerado por scripts/embutir-migracoes.mjs a partir de drizzle/. Não editar à mão.
export const MIGRACOES: readonly { versao: number; nome: string; comandos: readonly string[] }[] = [
  {
    "versao": 1,
    "nome": "0000_inicial",
    "comandos": [
      "CREATE TABLE `agenda_eventos` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`legado_id` integer,\n\t`titulo` text,\n\t`descricao` text,\n\t`inicio` text,\n\t`duracao_min` integer,\n\t`serie_id` text,\n\t`regra_recorrencia` text,\n\t`paciente_id` text,\n\tFOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE set null\n);",
      "CREATE INDEX `agenda_eventos_inicio` ON `agenda_eventos` (`inicio`);",
      "CREATE INDEX `agenda_eventos_paciente` ON `agenda_eventos` (`paciente_id`);",
      "CREATE TABLE `alteracoes` (\n\t`hlc` text PRIMARY KEY NOT NULL,\n\t`tabela` text NOT NULL,\n\t`registro_id` text NOT NULL,\n\t`campo` text NOT NULL,\n\t`valor` text,\n\t`bases` text DEFAULT '[]' NOT NULL,\n\t`dispositivo_id` text NOT NULL,\n\t`enviada_em` text\n);",
      "CREATE INDEX `alteracoes_registro` ON `alteracoes` (`tabela`,`registro_id`,`campo`);",
      "CREATE INDEX `alteracoes_pendentes` ON `alteracoes` (`enviada_em`);",
      "CREATE TABLE `arquivos` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`tipo` text NOT NULL,\n\t`mime` text NOT NULL,\n\t`conteudo` blob NOT NULL,\n\t`hash` text NOT NULL\n);",
      "CREATE TABLE `campos_formulario` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`modelo_id` text NOT NULL,\n\t`secao_id` text,\n\t`rotulo` text NOT NULL,\n\t`ajuda` text,\n\t`tipo` text NOT NULL,\n\t`opcoes` text,\n\t`obrigatorio` integer DEFAULT false NOT NULL,\n\t`ordem` text NOT NULL,\n\t`mostrar_se` text,\n\t`alerta` text,\n\t`sensivel` integer DEFAULT false NOT NULL,\n\t`destacar_no_resumo` integer DEFAULT false NOT NULL,\n\t`chave_legado` text,\n\t`arquivado_em` text,\n\tFOREIGN KEY (`modelo_id`) REFERENCES `modelos_formulario`(`id`) ON UPDATE no action ON DELETE cascade,\n\tFOREIGN KEY (`secao_id`) REFERENCES `secoes_formulario`(`id`) ON UPDATE no action ON DELETE set null,\n\tCONSTRAINT \"campos_formulario_obrigatorio_booleano\" CHECK(\"obrigatorio\" IN (0, 1)),\n\tCONSTRAINT \"campos_formulario_sensivel_booleano\" CHECK(\"sensivel\" IN (0, 1)),\n\tCONSTRAINT \"campos_formulario_destacar_no_resumo_booleano\" CHECK(\"destacar_no_resumo\" IN (0, 1)),\n\tCONSTRAINT \"campos_formulario_tipo_valido\" CHECK(\"tipo\" IS NULL OR \"tipo\" IN ('texto_curto', 'texto_longo', 'sim_nao', 'sim_nao_detalhe', 'escolha_unica', 'multipla_escolha', 'data', 'numero', 'escala', 'lista_medicamentos', 'instrucao'))\n);",
      "CREATE INDEX `campos_formulario_modelo` ON `campos_formulario` (`modelo_id`,`ordem`);",
      "CREATE INDEX `campos_formulario_chave_legado` ON `campos_formulario` (`modelo_id`,`chave_legado`);",
      "CREATE TABLE `configuracoes` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`chave` text NOT NULL,\n\t`valor` text NOT NULL\n);",
      "CREATE UNIQUE INDEX `configuracoes_chave` ON `configuracoes` (`chave`);",
      "CREATE TABLE `contatos_emergencia` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`paciente_id` text NOT NULL,\n\t`nome` text,\n\t`telefone` text,\n\t`parentesco` text,\n\tFOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade\n);",
      "CREATE INDEX `contatos_emergencia_paciente` ON `contatos_emergencia` (`paciente_id`);",
      "CREATE TABLE `dispositivos` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`nome` text NOT NULL,\n\t`chave_publica` text NOT NULL,\n\t`pareado_em` text NOT NULL,\n\t`revogado_em` text\n);",
      "CREATE TABLE `documentos_emitidos` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`legado_id` integer,\n\t`paciente_id` text,\n\t`modelo_documento_id` text,\n\t`modelo_versao` integer,\n\t`tipo` text NOT NULL,\n\t`numero` text,\n\t`emitido_em` text,\n\t`dados` text NOT NULL,\n\tFOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE set null,\n\tFOREIGN KEY (`modelo_documento_id`) REFERENCES `modelos_documento`(`id`) ON UPDATE no action ON DELETE no action\n);",
      "CREATE INDEX `documentos_emitidos_paciente` ON `documentos_emitidos` (`paciente_id`);",
      "CREATE TABLE `importacoes_legado` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`arquivo_hash` text NOT NULL,\n\t`origem` text,\n\t`versao_detectada` text,\n\t`iniciada_em` text NOT NULL,\n\t`concluida_em` text,\n\t`relatorio` text\n);",
      "CREATE INDEX `importacoes_legado_hash` ON `importacoes_legado` (`arquivo_hash`);",
      "CREATE TABLE `legado_linhas` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`importacao_id` text NOT NULL,\n\t`tabela` text NOT NULL,\n\t`chave_original` text NOT NULL,\n\t`linha_json` text NOT NULL,\n\t`registro_tabela` text,\n\t`registro_id` text,\n\tFOREIGN KEY (`importacao_id`) REFERENCES `importacoes_legado`(`id`) ON UPDATE no action ON DELETE cascade\n);",
      "CREATE UNIQUE INDEX `legado_linhas_origem` ON `legado_linhas` (`importacao_id`,`tabela`,`chave_original`);",
      "CREATE INDEX `legado_linhas_registro` ON `legado_linhas` (`registro_id`);",
      "CREATE TABLE `modelos_documento` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`nome` text NOT NULL,\n\t`tipo` text NOT NULL,\n\t`conteudo` text NOT NULL,\n\t`versao` integer DEFAULT 1 NOT NULL,\n\t`padrao_psieasy` integer DEFAULT false NOT NULL,\n\t`arquivado_em` text,\n\tCONSTRAINT \"modelos_documento_padrao_psieasy_booleano\" CHECK(\"padrao_psieasy\" IN (0, 1))\n);",
      "CREATE TABLE `modelos_formulario` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`nome` text NOT NULL,\n\t`tipo` text NOT NULL,\n\t`versao` integer DEFAULT 1 NOT NULL,\n\t`padrao_psieasy` integer DEFAULT false NOT NULL,\n\t`arquivado_em` text,\n\tCONSTRAINT \"modelos_formulario_padrao_psieasy_booleano\" CHECK(\"padrao_psieasy\" IN (0, 1)),\n\tCONSTRAINT \"modelos_formulario_tipo_valido\" CHECK(\"tipo\" IS NULL OR \"tipo\" IN ('anamnese', 'historico', 'outro'))\n);",
      "CREATE TABLE `pacientes` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`codigo` text NOT NULL,\n\t`nome` text NOT NULL,\n\t`nascimento` text,\n\t`nascimento_confirmado` integer DEFAULT false NOT NULL,\n\t`sexo` text,\n\t`escolaridade` text,\n\t`profissao` text,\n\t`formacao` text,\n\t`nacionalidade` text,\n\t`naturalidade` text,\n\t`cpf` text,\n\t`email` text,\n\t`celular` text,\n\t`celular_e164` text,\n\t`valor_sessao_centavos` integer,\n\t`cadastrado_em` text,\n\t`status` text DEFAULT 'ativo' NOT NULL,\n\tCONSTRAINT \"pacientes_nascimento_confirmado_booleano\" CHECK(\"nascimento_confirmado\" IN (0, 1)),\n\tCONSTRAINT \"pacientes_status_valido\" CHECK(\"status\" IS NULL OR \"status\" IN ('ativo', 'inativo', 'alta'))\n);",
      "CREATE INDEX `pacientes_codigo` ON `pacientes` (`codigo`);",
      "CREATE INDEX `pacientes_nome` ON `pacientes` (`nome`);",
      "CREATE INDEX `pacientes_cpf` ON `pacientes` (`cpf`);",
      "CREATE TABLE `paineis` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`nome` text NOT NULL,\n\t`layout` text NOT NULL,\n\t`ordem` text NOT NULL\n);",
      "CREATE TABLE `profissionais` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`nome` text,\n\t`nascimento` text,\n\t`cpf` text,\n\t`cnpj` text,\n\t`crp` text,\n\t`email` text,\n\t`telefone` text,\n\t`endereco_logradouro` text,\n\t`endereco_numero` text,\n\t`endereco_cidade` text,\n\t`endereco_uf` text,\n\t`endereco_cep` text\n);",
      "CREATE TABLE `respostas_formulario` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`modelo_id` text NOT NULL,\n\t`versao_modelo` integer NOT NULL,\n\t`paciente_id` text NOT NULL,\n\t`legado_id` text,\n\t`preenchido_em` text,\n\tFOREIGN KEY (`modelo_id`) REFERENCES `modelos_formulario`(`id`) ON UPDATE no action ON DELETE no action,\n\tFOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade\n);",
      "CREATE INDEX `respostas_formulario_paciente` ON `respostas_formulario` (`paciente_id`,`modelo_id`);",
      "CREATE TABLE `schema_migrations` (\n\t`versao` integer PRIMARY KEY NOT NULL,\n\t`nome` text NOT NULL,\n\t`aplicada_em` text NOT NULL\n);",
      "CREATE TABLE `secoes_formulario` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`modelo_id` text NOT NULL,\n\t`titulo` text NOT NULL,\n\t`ordem` text NOT NULL,\n\t`arquivado_em` text,\n\tFOREIGN KEY (`modelo_id`) REFERENCES `modelos_formulario`(`id`) ON UPDATE no action ON DELETE cascade\n);",
      "CREATE INDEX `secoes_formulario_modelo` ON `secoes_formulario` (`modelo_id`,`ordem`);",
      "CREATE TABLE `sessoes` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`legado_id` integer,\n\t`paciente_id` text NOT NULL,\n\t`data` text,\n\t`hora_inicio` text,\n\t`duracao_min` integer,\n\t`objetivo` text,\n\t`evolucao` text,\n\t`observacoes` text,\n\t`presenca` text,\n\t`paga` integer,\n\t`valor_centavos` integer,\n\t`agenda_evento_id` text,\n\tFOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade,\n\tFOREIGN KEY (`agenda_evento_id`) REFERENCES `agenda_eventos`(`id`) ON UPDATE no action ON DELETE set null,\n\tCONSTRAINT \"sessoes_paga_booleano\" CHECK(\"paga\" IS NULL OR \"paga\" IN (0, 1)),\n\tCONSTRAINT \"sessoes_presenca_valido\" CHECK(\"presenca\" IS NULL OR \"presenca\" IN ('presente', 'falta', 'falta_justificada'))\n);",
      "CREATE INDEX `sessoes_paciente_data` ON `sessoes` (`paciente_id`,`data`);",
      "CREATE INDEX `sessoes_data` ON `sessoes` (`data`);",
      "CREATE TABLE `valores_resposta` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`resposta_id` text NOT NULL,\n\t`campo_id` text NOT NULL,\n\t`valor_texto` text,\n\t`valor_numero` real,\n\t`valor_bool` integer,\n\t`valor_data` text,\n\t`valor_json` text,\n\tFOREIGN KEY (`resposta_id`) REFERENCES `respostas_formulario`(`id`) ON UPDATE no action ON DELETE cascade,\n\tFOREIGN KEY (`campo_id`) REFERENCES `campos_formulario`(`id`) ON UPDATE no action ON DELETE no action,\n\tCONSTRAINT \"valores_resposta_valor_bool_booleano\" CHECK(\"valor_bool\" IS NULL OR \"valor_bool\" IN (0, 1))\n);",
      "CREATE UNIQUE INDEX `valores_resposta_campo` ON `valores_resposta` (`resposta_id`,`campo_id`);"
    ]
  },
  {
    "versao": 2,
    "nome": "0001_sincronizacao",
    "comandos": [
      "CREATE TABLE `alteracoes_fila` (\n\t`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,\n\t`tabela` text NOT NULL,\n\t`registro_id` text NOT NULL,\n\t`campo` text NOT NULL,\n\t`valor` text\n);",
      "CREATE TABLE `sync_local` (\n\t`chave` text PRIMARY KEY NOT NULL,\n\t`valor` text NOT NULL\n);",
      "-- A tabela alteracoes nunca foi usada antes da Fase 3 (está vazia em todo banco): recriar é seguro.\nDROP TABLE `alteracoes`;",
      "CREATE TABLE `alteracoes` (\n\t`hlc` text PRIMARY KEY NOT NULL,\n\t`tabela` text NOT NULL,\n\t`registro_id` text NOT NULL,\n\t`campo` text NOT NULL,\n\t`valor` text,\n\t`bases` text DEFAULT '[]' NOT NULL,\n\t`dispositivo_id` text NOT NULL,\n\t`enviada_em` text,\n\t`substituida` integer DEFAULT false NOT NULL,\n\tCONSTRAINT \"alteracoes_substituida_booleano\" CHECK(\"substituida\" IN (0, 1))\n);",
      "CREATE INDEX `alteracoes_registro` ON `alteracoes` (`tabela`,`registro_id`,`campo`);",
      "CREATE INDEX `alteracoes_pendentes` ON `alteracoes` (`dispositivo_id`,`enviada_em`);"
    ]
  },
  {
    "versao": 3,
    "nome": "0002_versoes_formulario",
    "comandos": [
      "CREATE TABLE `versoes_formulario` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`modelo_id` text NOT NULL,\n\t`versao` integer NOT NULL,\n\t`estrutura` text NOT NULL,\n\tFOREIGN KEY (`modelo_id`) REFERENCES `modelos_formulario`(`id`) ON UPDATE no action ON DELETE cascade\n);",
      "CREATE UNIQUE INDEX `versoes_formulario_versao` ON `versoes_formulario` (`modelo_id`,`versao`);"
    ]
  },
  {
    "versao": 4,
    "nome": "0003_convenios",
    "comandos": [
      "CREATE TABLE `convenios` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`nome` text NOT NULL,\n\t`tipo` text NOT NULL,\n\t`mensalidade_centavos` integer,\n\t`desconto_percentual` real,\n\t`inicio` text NOT NULL,\n\t`fim` text\n);",
      "ALTER TABLE `pacientes` ADD `tipo` text;",
      "ALTER TABLE `pacientes` ADD `convenio_id` text;"
    ]
  },
  {
    "versao": 5,
    "nome": "0004_convenio_da_sessao",
    "comandos": [
      "ALTER TABLE `sessoes` ADD `tipo` text;",
      "ALTER TABLE `sessoes` ADD `convenio_id` text;"
    ]
  },
  {
    "versao": 6,
    "nome": "0005_sessao_online",
    "comandos": [
      "ALTER TABLE `sessoes` ADD `online` integer;",
      "ALTER TABLE `sessoes` ADD `link_reuniao` text;",
      "ALTER TABLE `sessoes` ADD `convite_email` text;"
    ]
  },
  {
    "versao": 7,
    "nome": "0006_questionarios",
    "comandos": [
      "CREATE TABLE `aplicacoes_questionario` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`questionario_id` text NOT NULL,\n\t`paciente_id` text NOT NULL,\n\t`aplicado_em` text NOT NULL,\n\t`versao_questionario` integer NOT NULL,\n\t`estrutura` text NOT NULL,\n\t`respostas` text NOT NULL,\n\t`pontuacao` real,\n\t`faixa` text,\n\t`observacoes` text,\n\tFOREIGN KEY (`questionario_id`) REFERENCES `questionarios`(`id`) ON UPDATE no action ON DELETE no action,\n\tFOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade\n);",
      "CREATE INDEX `aplicacoes_questionario_paciente` ON `aplicacoes_questionario` (`paciente_id`,`aplicado_em`);",
      "CREATE TABLE `questionarios` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`nome` text NOT NULL,\n\t`sigla` text,\n\t`estrutura` text NOT NULL,\n\t`versao` integer DEFAULT 1 NOT NULL,\n\t`origem` text,\n\t`arquivado_em` text\n);"
    ]
  },
  {
    "versao": 8,
    "nome": "0007_modelos_padrao_psixia",
    "comandos": [
      "-- O nome PsiEasy é marca registrada de outro programa. Os formulários que vieram do app antigo\n-- (\"Anamnese (padrão PsiEasy)\" e \"Histórico médico e psicológico (padrão PsiEasy)\") passam a se\n-- chamar \"(padrão Psixia)\". Só troca o final do nome: um formulário que a psicóloga renomeou fica\n-- como está. A coluna padrao_psieasy continua com o mesmo nome (mudar quebraria bancos e backups).\nUPDATE `modelos_formulario`\nSET `nome` = substr(`nome`, 1, length(`nome`) - length('(padrão PsiEasy)')) || '(padrão Psixia)'\nWHERE `nome` GLOB '*(padrão PsiEasy)';",
      "UPDATE `modelos_documento`\nSET `nome` = substr(`nome`, 1, length(`nome`) - length('(padrão PsiEasy)')) || '(padrão Psixia)'\nWHERE `nome` GLOB '*(padrão PsiEasy)';"
    ]
  },
  {
    "versao": 9,
    "nome": "0008_transcricao_sessao",
    "comandos": [
      "ALTER TABLE `sessoes` ADD `transcricao` text;"
    ]
  },
  {
    "versao": 10,
    "nome": "0009_clinico_metas_alianca",
    "comandos": [
      "CREATE TABLE `aliancas_sessao` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`paciente_id` text NOT NULL,\n\t`sessao_id` text NOT NULL,\n\t`data` text NOT NULL,\n\t`versao` integer DEFAULT 1 NOT NULL,\n\t`respostas` text NOT NULL,\n\t`media` real NOT NULL,\n\t`respondido_por` text NOT NULL,\n\tFOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade,\n\tFOREIGN KEY (`sessao_id`) REFERENCES `sessoes`(`id`) ON UPDATE no action ON DELETE cascade,\n\tCONSTRAINT \"aliancas_sessao_respondido_por_valido\" CHECK(\"respondido_por\" IS NULL OR \"respondido_por\" IN ('psicologa', 'paciente'))\n);",
      "CREATE UNIQUE INDEX `aliancas_sessao_sessao` ON `aliancas_sessao` (`sessao_id`);",
      "CREATE INDEX `aliancas_sessao_paciente` ON `aliancas_sessao` (`paciente_id`,`data`);",
      "CREATE TABLE `horas_supervisao` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`data` text NOT NULL,\n\t`duracao_min` integer NOT NULL,\n\t`supervisora` text,\n\t`modalidade` text,\n\t`temas` text\n);",
      "CREATE INDEX `horas_supervisao_data` ON `horas_supervisao` (`data`);",
      "CREATE TABLE `metas_terapeuticas` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`paciente_id` text NOT NULL,\n\t`texto` text NOT NULL,\n\t`prazo` text,\n\t`indicador` text,\n\t`status` text DEFAULT 'ativa' NOT NULL,\n\t`ordem` text NOT NULL,\n\t`origem` text,\n\tFOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade,\n\tCONSTRAINT \"metas_terapeuticas_status_valido\" CHECK(\"status\" IS NULL OR \"status\" IN ('ativa', 'alcancada', 'pausada', 'encerrada'))\n);",
      "CREATE INDEX `metas_terapeuticas_paciente` ON `metas_terapeuticas` (`paciente_id`);",
      "CREATE TABLE `progresso_metas` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`meta_id` text NOT NULL,\n\t`sessao_id` text NOT NULL,\n\t`data` text NOT NULL,\n\t`nota` integer NOT NULL,\n\tFOREIGN KEY (`meta_id`) REFERENCES `metas_terapeuticas`(`id`) ON UPDATE no action ON DELETE cascade,\n\tFOREIGN KEY (`sessao_id`) REFERENCES `sessoes`(`id`) ON UPDATE no action ON DELETE cascade,\n\tCONSTRAINT \"progresso_metas_nota_valida\" CHECK(nota BETWEEN 0 AND 10)\n);",
      "CREATE UNIQUE INDEX `progresso_metas_meta_sessao` ON `progresso_metas` (`meta_id`,`sessao_id`);"
    ]
  },
  {
    "versao": 11,
    "nome": "0010_fiscal_pix_pacotes",
    "comandos": [
      "CREATE TABLE `pacotes` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`paciente_id` text NOT NULL,\n\t`tipo` text NOT NULL,\n\t`descricao` text,\n\t`sessoes_total` integer,\n\t`inicio` text NOT NULL,\n\t`fim` text,\n\t`valor_total_centavos` integer NOT NULL,\n\t`encerrado_em` text,\n\tFOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade,\n\tCONSTRAINT \"pacotes_tipo_valido\" CHECK(\"tipo\" IS NULL OR \"tipo\" IN ('sessoes', 'mensal'))\n);",
      "CREATE INDEX `pacotes_paciente` ON `pacotes` (`paciente_id`,`inicio`);",
      "CREATE TABLE `parcelas_pacote` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`pacote_id` text NOT NULL,\n\t`numero` integer NOT NULL,\n\t`vencimento` text NOT NULL,\n\t`valor_centavos` integer NOT NULL,\n\t`paga` integer DEFAULT false NOT NULL,\n\t`pago_em` text,\n\t`receita_saude_em` text,\n\tFOREIGN KEY (`pacote_id`) REFERENCES `pacotes`(`id`) ON UPDATE no action ON DELETE cascade,\n\tCONSTRAINT \"parcelas_pacote_paga_booleano\" CHECK(\"paga\" IN (0, 1))\n);",
      "CREATE INDEX `parcelas_pacote_pacote` ON `parcelas_pacote` (`pacote_id`,`numero`);",
      "ALTER TABLE `pacientes` ADD `pagador_nome` text;",
      "ALTER TABLE `pacientes` ADD `pagador_cpf` text;",
      "ALTER TABLE `profissionais` ADD `pix_chave` text;",
      "ALTER TABLE `profissionais` ADD `pix_nome` text;",
      "ALTER TABLE `profissionais` ADD `pix_cidade` text;",
      "ALTER TABLE `profissionais` ADD `pix_no_recibo` integer;",
      "ALTER TABLE `sessoes` ADD `pago_em` text;",
      "ALTER TABLE `sessoes` ADD `receita_saude_em` text;",
      "ALTER TABLE `sessoes` ADD `pacote_id` text;"
    ]
  },
  {
    "versao": 12,
    "nome": "0011_documentos_cfp",
    "comandos": [
      "CREATE TABLE `rede_contatos` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`nome` text NOT NULL,\n\t`categoria` text NOT NULL,\n\t`registro` text,\n\t`servico` text,\n\t`telefone` text,\n\t`email` text,\n\t`endereco` text,\n\t`observacoes` text,\n\t`arquivado_em` text\n);",
      "ALTER TABLE `documentos_emitidos` ADD `finalidade` text;",
      "ALTER TABLE `documentos_emitidos` ADD `destinatario` text;",
      "ALTER TABLE `documentos_emitidos` ADD `entregue_em` text;",
      "ALTER TABLE `documentos_emitidos` ADD `entregue_a` text;",
      "ALTER TABLE `documentos_emitidos` ADD `entrega_forma` text;",
      "ALTER TABLE `documentos_emitidos` ADD `devolutiva_em` text;",
      "ALTER TABLE `documentos_emitidos` ADD `devolutiva_obs` text;",
      "ALTER TABLE `documentos_emitidos` ADD `assinado_arquivo_id` text REFERENCES arquivos(id);"
    ]
  },
  {
    "versao": 13,
    "nome": "0012_conformidade",
    "comandos": [
      "CREATE TABLE `anexos_restritos` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`paciente_id` text NOT NULL,\n\t`titulo` text NOT NULL,\n\t`data` text,\n\t`observacoes` text,\n\t`nome_arquivo` text,\n\t`mime` text,\n\t`conteudo` blob,\n\tFOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade\n);",
      "CREATE INDEX `anexos_restritos_paciente` ON `anexos_restritos` (`paciente_id`,`data`);",
      "CREATE TABLE `conformidade_pacientes` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`paciente_id` text NOT NULL,\n\t`exclusao_pedida_em` text,\n\t`exclusao_a_partir_de` text,\n\t`online_justificativa` text,\n\t`online_responsavel` integer,\n\t`online_registrado_em` text,\n\tFOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade,\n\tCONSTRAINT \"conformidade_pacientes_online_responsavel_booleano\" CHECK(\"online_responsavel\" IS NULL OR \"online_responsavel\" IN (0, 1))\n);",
      "CREATE UNIQUE INDEX `conformidade_pacientes_paciente` ON `conformidade_pacientes` (`paciente_id`);",
      "CREATE TABLE `registros_apagados` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`tabela` text NOT NULL,\n\t`registro_id` text NOT NULL,\n\t`apagado_em` text NOT NULL\n);",
      "CREATE UNIQUE INDEX `registros_apagados_registro` ON `registros_apagados` (`tabela`,`registro_id`);"
    ]
  },
  {
    "versao": 14,
    "nome": "0013_despesas",
    "comandos": [
      "CREATE TABLE `despesas` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`data` text NOT NULL,\n\t`valor_centavos` integer NOT NULL,\n\t`categoria` text NOT NULL,\n\t`descricao` text,\n\t`dedutivel` integer DEFAULT false NOT NULL,\n\t`rateio` real,\n\t`recorrente` integer DEFAULT false NOT NULL,\n\t`origem_id` text,\n\t`origem` text,\n\t`comprovante_id` text,\n\tCONSTRAINT \"despesas_dedutivel_booleano\" CHECK(\"dedutivel\" IN (0, 1)),\n\tCONSTRAINT \"despesas_recorrente_booleano\" CHECK(\"recorrente\" IN (0, 1))\n);",
      "CREATE INDEX `despesas_data` ON `despesas` (`data`);",
      "CREATE INDEX `despesas_origem` ON `despesas` (`origem`);",
      "CREATE TABLE `formacoes` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`data` text NOT NULL,\n\t`tipo` text NOT NULL,\n\t`titulo` text NOT NULL,\n\t`instituicao` text,\n\t`horas` real,\n\t`valor_centavos` integer,\n\t`despesa_id` text,\n\t`certificado_id` text\n);",
      "CREATE INDEX `formacoes_data` ON `formacoes` (`data`);"
    ]
  },
  {
    "versao": 15,
    "nome": "0014_agenda_whatsapp_convenios",
    "comandos": [
      "CREATE TABLE `autorizacoes_convenio` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`paciente_id` text NOT NULL,\n\t`convenio_id` text NOT NULL,\n\t`numero_guia` text,\n\t`senha` text,\n\t`carteira` text,\n\t`sessoes_autorizadas` integer NOT NULL,\n\t`inicio` text NOT NULL,\n\t`validade` text,\n\t`codigo_procedimento` text,\n\t`valor_centavos` integer,\n\t`observacao` text,\n\tFOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade\n);",
      "CREATE INDEX `autorizacoes_convenio_paciente` ON `autorizacoes_convenio` (`paciente_id`,`inicio`);",
      "CREATE TABLE `lista_espera` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`paciente_id` text,\n\t`nome` text NOT NULL,\n\t`celular` text,\n\t`email` text,\n\t`dias` text,\n\t`turnos` text,\n\t`prioridade` text DEFAULT 'normal' NOT NULL,\n\t`observacao` text,\n\t`entrada` text NOT NULL,\n\t`avisado_em` text,\n\t`resolvido_em` text,\n\tFOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE set null\n);",
      "CREATE INDEX `lista_espera_entrada` ON `lista_espera` (`entrada`);",
      "ALTER TABLE `convenios` ADD `registro_ans` text;",
      "ALTER TABLE `convenios` ADD `codigo_prestador` text;",
      "ALTER TABLE `sessoes` ADD `confirmada_em` text;"
    ]
  },
  {
    "versao": 16,
    "nome": "0015_envelope_paciente",
    "comandos": [
      "CREATE TABLE `diario_humor` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`paciente_id` text NOT NULL,\n\t`data` text NOT NULL,\n\t`humor` integer NOT NULL,\n\t`sono` real,\n\t`nota` text,\n\t`pedido_id` text,\n\tFOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade\n);",
      "CREATE UNIQUE INDEX `diario_humor_dia` ON `diario_humor` (`paciente_id`,`data`);",
      "CREATE TABLE `pedidos_paciente` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`paciente_id` text NOT NULL,\n\t`tipo` text NOT NULL,\n\t`titulo` text NOT NULL,\n\t`conteudo` text NOT NULL,\n\t`referencia` text,\n\t`chave_publica` text NOT NULL,\n\t`chave_privada` text,\n\t`expira_em` text NOT NULL,\n\t`recebido_em` text,\n\t`cancelado_em` text,\n\t`resposta` text,\n\t`envios` text,\n\t`decisoes` text,\n\t`registro_id` text,\n\tFOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade,\n\tCONSTRAINT \"pedidos_paciente_tipo_valido\" CHECK(\"tipo\" IS NULL OR \"tipo\" IN ('cadastro', 'questionario', 'termo', 'tarefa', 'diario'))\n);",
      "CREATE INDEX `pedidos_paciente_paciente` ON `pedidos_paciente` (`paciente_id`,`criado_em`);"
    ]
  },
  {
    "versao": 17,
    "nome": "0016_assinatura_govbr",
    "comandos": [
      "ALTER TABLE `documentos_emitidos` ADD `assinaturas` text;"
    ]
  },
  {
    "versao": 18,
    "nome": "0017_nfse_emitida",
    "comandos": [
      "ALTER TABLE `parcelas_pacote` ADD `nfse_numero` text;",
      "ALTER TABLE `parcelas_pacote` ADD `nfse_em` text;",
      "ALTER TABLE `sessoes` ADD `nfse_numero` text;",
      "ALTER TABLE `sessoes` ADD `nfse_em` text;"
    ]
  },
  {
    "versao": 19,
    "nome": "0018_area_paciente",
    "comandos": [
      "CREATE TABLE `area_paciente` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`paciente_id` text NOT NULL,\n\t`chave_publica` text,\n\t`codigo` text,\n\t`ligado_em` text,\n\t`desligado_em` text,\n\t`convite_id` text,\n\t`convite_chave_publica` text,\n\t`convite_chave_privada` text,\n\t`convite_expira_em` text,\n\tFOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade\n);",
      "CREATE UNIQUE INDEX `area_paciente_paciente` ON `area_paciente` (`paciente_id`);",
      "CREATE TABLE `caixa_saida` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`paciente_id` text NOT NULL,\n\t`envelope` text NOT NULL,\n\t`entregue_em` text,\n\tFOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade\n);",
      "CREATE INDEX `caixa_saida_paciente` ON `caixa_saida` (`paciente_id`,`criado_em`);",
      "ALTER TABLE `pedidos_paciente` ADD `na_area` integer;"
    ]
  },
  {
    "versao": 20,
    "nome": "0019_pedidos_horario",
    "comandos": [
      "CREATE TABLE `pedidos_horario` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`recebido_em` text NOT NULL,\n\t`link_id` text NOT NULL,\n\t`data` text NOT NULL,\n\t`minuto` integer NOT NULL,\n\t`duracao_min` integer NOT NULL,\n\t`para` text NOT NULL,\n\t`nome` text NOT NULL,\n\t`cpf` text NOT NULL,\n\t`email` text NOT NULL,\n\t`celular` text NOT NULL,\n\t`menor_nome` text,\n\t`menor_nascimento` text,\n\t`consentimento` text NOT NULL,\n\t`contato_futuro` integer DEFAULT false NOT NULL,\n\t`guarda_meses` integer DEFAULT 6 NOT NULL,\n\t`situacao` text DEFAULT 'novo' NOT NULL,\n\t`paciente_id` text,\n\t`sessao_id` text,\n\t`resolvido_em` text,\n\tFOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE set null\n);",
      "CREATE INDEX `pedidos_horario_recebido` ON `pedidos_horario` (`recebido_em`);"
    ]
  },
  {
    "versao": 21,
    "nome": "0020_reserva_automatica",
    "comandos": [
      "CREATE TABLE `contas_agenda` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`paciente_id` text NOT NULL,\n\t`situacao` text DEFAULT 'ligada' NOT NULL,\n\t`liberada_em` text,\n\t`revogada_em` text,\n\tFOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE cascade\n);",
      "CREATE INDEX `contas_agenda_paciente` ON `contas_agenda` (`paciente_id`);",
      "CREATE TABLE `reservas_agenda` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`criado_em` text NOT NULL,\n\t`atualizado_em` text NOT NULL,\n\t`excluido_em` text,\n\t`paciente_id` text,\n\t`sessao_id` text,\n\t`data` text NOT NULL,\n\t`minuto` integer NOT NULL,\n\t`duracao_min` integer NOT NULL,\n\t`situacao` text NOT NULL,\n\t`recebida_em` text NOT NULL,\n\t`cancelada_em` text,\n\t`visto_ate` integer DEFAULT 0 NOT NULL,\n\tFOREIGN KEY (`paciente_id`) REFERENCES `pacientes`(`id`) ON UPDATE no action ON DELETE set null\n);",
      "CREATE INDEX `reservas_agenda_data` ON `reservas_agenda` (`data`);",
      "ALTER TABLE `pedidos_horario` ADD `conta_codigo` text;"
    ]
  },
  {
    "versao": 22,
    "nome": "0021_modelos_padrao_solaf",
    "comandos": [
      "-- O app passou a se chamar Solaf (17/11/2026). Os formulários e modelos padrão que se chamavam\n-- \"(padrão Psixia)\" passam a \"(padrão Solaf)\". Só troca o final do nome: um formulário que a\n-- psicóloga renomeou fica como está. A coluna padrao_psieasy continua com o mesmo nome.\nUPDATE `modelos_formulario`\nSET `nome` = substr(`nome`, 1, length(`nome`) - length('(padrão Psixia)')) || '(padrão Solaf)'\nWHERE `nome` GLOB '*(padrão Psixia)';",
      "UPDATE `modelos_documento`\nSET `nome` = substr(`nome`, 1, length(`nome`) - length('(padrão Psixia)')) || '(padrão Solaf)'\nWHERE `nome` GLOB '*(padrão Psixia)';"
    ]
  },
  {
    "versao": 23,
    "nome": "0022_modelos_padrao_psixia_de_volta",
    "comandos": [
      "-- O nome voltou a ser Psixia (Bruno, 17/11/2026, depois de um dia como Solaf). Desfaz a migração\n-- anterior: \"(padrão Solaf)\" volta a \"(padrão Psixia)\". As duas ficam na lista para os bancos que\n-- já passaram pela 0021 não ficarem \"mais novos que o app\".\nUPDATE `modelos_formulario`\nSET `nome` = substr(`nome`, 1, length(`nome`) - length('(padrão Solaf)')) || '(padrão Psixia)'\nWHERE `nome` GLOB '*(padrão Solaf)';",
      "UPDATE `modelos_documento`\nSET `nome` = substr(`nome`, 1, length(`nome`) - length('(padrão Solaf)')) || '(padrão Psixia)'\nWHERE `nome` GLOB '*(padrão Solaf)';"
    ]
  },
  {
    "versao": 24,
    "nome": "0023_conflitos_rapidos",
    "comandos": [
      "CREATE INDEX `alteracoes_vivas` ON `alteracoes` (`tabela`,`campo`,`registro_id`) WHERE substituida = 0;"
    ]
  }
];
