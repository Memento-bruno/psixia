// Importação do banco antigo para o Psixia (plano §9.2). Tudo numa transação só: qualquer erro
// desfaz a importação inteira. Cada linha antiga é guardada como estava em `legado_linhas`.
import {
  type Banco,
  emTransacao,
  inserir,
  type Linha,
  schema as s,
  uuidv7,
  type ValorSql,
  valor,
} from '@psixia/db';
import { generateNKeysBetween } from 'fractional-indexing';
import { type Conferencia, conferir } from './conferir';
import * as cv from './converter';
import { MODELOS_PADRAO, type ModeloPadrao } from './formularios';
import { TABELAS_LEGADAS, type TabelaLegada } from './legado';
import { ErroImportacao, type Inspecao, inspecionar, lerTabela, linhaParaJson } from './ler';
import { sha256Hex } from './sha256';

/** Arquivos que o app antigo guardava fora do banco (mapa do banco §9). Todos opcionais. */
export interface ExtrasLegado {
  /** Conteúdo de `data\config.json`. */
  configJson?: string;
  /** Conteúdo de `data\palavras_bolha.txt`. */
  palavrasBolha?: string;
  /** `assets\imagens\logo_cortado.png`. */
  logo?: Uint8Array;
  /** `assets\imagens\assinatura_cortada.png`. */
  assinatura?: Uint8Array;
}

export interface OpcoesImportacao {
  /** SHA-256 do arquivo (ver `hashArquivo`). Identifica a importação. */
  arquivoHash: string;
  /** Nome do arquivo, sem a pasta. */
  nomeArquivo?: string;
  extras?: ExtrasLegado;
  /**
   * Refazer: apaga o que importações anteriores criaram e importa de novo. Sem isso, importar um
   * arquivo diferente por cima de uma importação existente é recusado, para nunca duplicar.
   */
  refazer?: boolean;
  agora?: () => Date;
}

export interface Aviso {
  /** O que precisou de interpretação (ex.: `valor_em_texto`, `nascimento_padrao_01_01_2000`). */
  tipo: string;
  tabela: string;
  /** Chave da linha no banco antigo (código do paciente ou id da sessão). Nunca conteúdo. */
  chave: string;
  coluna?: string;
}

export interface Relatorio {
  arquivo: { nome: string | null; hash: string };
  versaoDetectada: string;
  inspecao: Omit<Inspecao, 'tabelas'> & { colunas: Inspecao['tabelas'] };
  /** Linhas lidas por tabela do banco antigo (inclusive tabelas desconhecidas). */
  linhasLidas: Record<string, number>;
  /** Registros criados no banco novo, por tabela. */
  registrosCriados: Record<string, number>;
  avisos: Aviso[];
  /** Quantos avisos de cada tipo. */
  resumoAvisos: Record<string, number>;
  /** Pacientes criados para guardar sessões ou fichas sem cadastro (código que não existe). */
  pacientesSemCadastro: string[];
  /**
   * Código do arquivo que já era de um paciente do app novo: o importado ganhou um código novo.
   * (Relatórios de antes de 05/11 não têm.)
   */
  codigosNovos?: { antigo: string; novo: string }[];
  /** Paciente importado com o CPF de quem já estava no app novo (código de cada um). */
  cpfsJaCadastrados?: { codigo: string; existente: string }[];
  conferencia: Conferencia;
  duracaoMs: number;
}

export type Resultado =
  | { situacao: 'importado'; importacaoId: string; relatorio: Relatorio }
  | { situacao: 'ja_importado'; importacaoId: string; relatorio: Relatorio };

/** O que coincide entre o arquivo antigo e o consultório, para avisar antes de importar. */
export interface Previa {
  /** Pacientes que já estão no consultório (inclusive na lixeira). */
  pacientesNoBanco: number;
  pacientesNoArquivo: number;
  /** Já houve uma importação: importar de novo é recusado ou não muda nada. */
  jaImportou: boolean;
  /** Pacientes do arquivo com o código de um paciente que já está aqui (vão ganhar código novo). */
  codigosIguais: number;
  /** Pacientes do arquivo com o CPF de um paciente que já está aqui. */
  cpfsIguais: number;
}

/**
 * Antes de importar num consultório que já tem pacientes (cadastrados no app novo, ou os de
 * exemplo): quantos códigos e CPFs do arquivo coincidem com os de lá. Não grava nada.
 */
export function previaImportacao(origem: Banco, destino: Banco): Previa {
  const inspecao = inspecionar(origem);
  const existentes = destino.all<{ codigo: string; cpf: string | null }>(
    'SELECT codigo, cpf FROM pacientes',
  );
  const codigos = new Set(existentes.map((p) => p.codigo));
  const cpfs = new Set(existentes.flatMap((p) => (p.cpf ? [p.cpf] : [])));
  const linhas = inspecao.tabelas.pacientes ? lerTabela(origem, 'pacientes') : [];
  return {
    pacientesNoBanco: existentes.length,
    pacientesNoArquivo: linhas.length,
    jaImportou:
      Number(
        valor(
          destino,
          'SELECT count(*) FROM importacoes_legado WHERE excluido_em IS NULL AND concluida_em IS NOT NULL',
        ) ?? 0,
      ) > 0,
    codigosIguais: linhas.filter(({ chave }) => codigos.has(chave.trim() || chave)).length,
    cpfsIguais: linhas.filter(({ dados }) => {
      const cpf = cv.cpf(dados.cpf).valor;
      return cpf !== null && cpfs.has(cpf);
    }).length,
  };
}

/** SHA-256 do arquivo em hexadecimal: identifica a importação. */
export const hashArquivo = (bytes: Uint8Array) => sha256Hex(bytes);

/** Pseudotabela em `legado_linhas` dos pacientes criados para fichas sem cadastro. */
export const TABELA_SEM_CADASTRO = '(paciente sem cadastro)';

const CHAVE_MODELO = (m: ModeloPadrao['chave']) => `formularios.padrao.${m}`;

/** Tabelas do banco novo que guardam registros vindos diretamente de linhas antigas. */
// Contatos de emergência e valores de resposta saem junto (ON DELETE CASCADE).
const REMOVER_AO_REFAZER = [
  'respostas_formulario',
  'documentos_emitidos',
  'sessoes',
  'agenda_eventos',
  'pacientes',
  'profissionais',
  'arquivos',
] as const;

export function importarLegado(origem: Banco, destino: Banco, opcoes: OpcoesImportacao): Resultado {
  const relogio = opcoes.agora ?? (() => new Date());
  const inicio = relogio();
  const agora = inicio.toISOString();
  const inspecao = inspecionar(origem);

  return emTransacao(destino, () => {
    // ── Idempotência: o mesmo arquivo não é importado duas vezes ─────────────────────────────
    const anteriores = destino.all<{ id: string; arquivo_hash: string; relatorio: string | null }>(
      'SELECT id, arquivo_hash, relatorio FROM importacoes_legado WHERE excluido_em IS NULL AND concluida_em IS NOT NULL ORDER BY iniciada_em',
    );
    if (!opcoes.refazer) {
      const mesma = anteriores.find((a) => a.arquivo_hash === opcoes.arquivoHash);
      if (mesma) {
        return {
          situacao: 'ja_importado',
          importacaoId: mesma.id,
          relatorio: JSON.parse(mesma.relatorio ?? '{}') as Relatorio,
        };
      }
      if (anteriores.length > 0) {
        throw new ErroImportacao(
          'ja_importado_outro',
          'Já existe uma importação de outro arquivo da versão antiga (ou do banco de exemplo). Para trocar por este arquivo, faça um backup e use "Apagar o banco atual" em Configurações › Banco de dados; depois importe de novo.',
        );
      }
    } else {
      for (const a of anteriores) desfazerImportacao(destino, a.id, agora);
    }

    const importacaoId = uuidv7();
    const controle = () => ({ id: uuidv7(), criado_em: agora, atualizado_em: agora });
    inserir(destino, s.importacoes_legado, {
      id: importacaoId,
      criado_em: agora,
      atualizado_em: agora,
      arquivo_hash: opcoes.arquivoHash,
      origem: opcoes.nomeArquivo ?? null,
      versao_detectada: inspecao.versaoDetectada,
      iniciada_em: agora,
    });

    const avisos: Aviso[] = [];
    const avisar = (tipo: string | undefined, tabela: string, chave: string, coluna?: string) => {
      if (tipo) avisos.push({ tipo, tabela, chave, ...(coluna && { coluna }) });
    };
    const criados: Record<string, number> = {};
    const contar = (tabela: string) => {
      criados[tabela] = (criados[tabela] ?? 0) + 1;
    };
    const guardarLinha = (
      tabela: string,
      chave: string,
      dados: Linha,
      registro?: { tabela: string; id: string },
    ) => {
      inserir(destino, s.legado_linhas, {
        ...controle(),
        importacao_id: importacaoId,
        tabela,
        chave_original: chave,
        linha_json: linhaParaJson(dados),
        registro_tabela: registro?.tabela ?? null,
        registro_id: registro?.id ?? null,
      });
    };
    const linhasLidas: Record<string, number> = {};
    const ler = (tabela: TabelaLegada) => {
      const linhas = inspecao.tabelas[tabela] ? lerTabela(origem, tabela) : [];
      linhasLidas[tabela] = linhas.length;
      return linhas;
    };

    // ── Formulários padrão (criados uma vez, reaproveitados depois) ──────────────────────────
    const campos = {
      anamnese: garantirModelo(destino, MODELOS_PADRAO[0], agora),
      historico: garantirModelo(destino, MODELOS_PADRAO[1], agora),
    };

    // ── Pacientes ─────────────────────────────────────────────────────────────────────────────
    const pacientePorCodigo = new Map<string, string>();
    // Quem já está no consultório (inclusive na lixeira: restaurar depois duplicaria o código).
    const existentes = destino.all<{ codigo: string; cpf: string | null }>(
      'SELECT codigo, cpf FROM pacientes',
    );
    const codigosExistentes = new Set(existentes.map((p) => p.codigo));
    const cpfExistente = new Map<string, string>();
    for (const p of existentes)
      if (p.cpf && !cpfExistente.has(p.cpf)) cpfExistente.set(p.cpf, p.codigo);
    const linhasPacientes = ler('pacientes');
    // Sem os espaços das pontas, como o código que as sessões e as fichas citam (`pacienteDe`):
    // "P000001 " no cadastro não pode separar o paciente das sessões dele.
    const codigoDe = (chave: string) => chave.trim() || chave;
    // Código que já é de um paciente daqui: o importado ganha o próximo livre (a regra dos
    // códigos do app novo), sem pegar um código que o próprio arquivo usa.
    const codigosNovos: { antigo: string; novo: string }[] = [];
    const usados = new Set([
      ...codigosExistentes,
      ...linhasPacientes.map((l) => codigoDe(l.chave)),
    ]);
    const atribuidos = new Set<string>();
    let ultimo = [...usados]
      .map((c) => Number(/^P(\d+)$/.exec(c)?.[1] ?? 0))
      .reduce((a, b) => Math.max(a, b), 0);
    const codigoLivre = (codigo: string): string => {
      if (!codigosExistentes.has(codigo) && !atribuidos.has(codigo)) {
        atribuidos.add(codigo);
        return codigo;
      }
      let novo: string;
      do novo = `P${String(++ultimo).padStart(6, '0')}`;
      while (usados.has(novo) || atribuidos.has(novo));
      atribuidos.add(novo);
      codigosNovos.push({ antigo: codigo, novo });
      return novo;
    };
    const cpfsJaCadastrados: { codigo: string; existente: string }[] = [];
    const cpfs = new Map<string, string[]>();
    for (const { chave, dados: d } of linhasPacientes) {
      const codigo = codigoDe(chave);
      const id = uuidv7();
      const nasc = cv.nascimento(d.data_nascimento);
      avisar(nasc.aviso, 'pacientes', codigo, 'data_nascimento');
      const cad = cv.data(d.data_cadastro);
      avisar(cad.aviso, 'pacientes', codigo, 'data_cadastro');
      const cpf = cv.cpf(d.cpf);
      avisar(cpf.aviso, 'pacientes', codigo, 'cpf');
      if (cpf.valor) cpfs.set(cpf.valor, [...(cpfs.get(cpf.valor) ?? []), codigo]);
      const e164 = cv.celularE164(d.celular);
      avisar(e164.aviso, 'pacientes', codigo, 'celular');
      const valorSessao = cv.centavos(d.valor);
      avisar(valorSessao.aviso, 'pacientes', codigo, 'valor');
      const st = cv.status(d.status);
      avisar(st.aviso, 'pacientes', codigo, 'status');
      let nome = cv.texto(d.nome);
      if (nome === null) {
        nome = `(sem nome) ${codigo}`;
        avisar('nome_vazio', 'pacientes', codigo, 'nome');
      }
      if (!/^P\d{6}$/.test(codigo)) avisar('codigo_fora_do_padrao', 'pacientes', codigo, 'id');
      if (codigosExistentes.has(codigo)) avisar('codigo_ja_existe', 'pacientes', codigo, 'id');
      const codigoNovo = codigoLivre(codigo);
      const jaCadastrado = cpf.valor ? cpfExistente.get(cpf.valor) : undefined;
      if (jaCadastrado) {
        avisar('cpf_ja_cadastrado', 'pacientes', codigo, 'cpf');
        cpfsJaCadastrados.push({ codigo: codigoNovo, existente: jaCadastrado });
      }
      inserir(destino, s.pacientes, {
        id,
        criado_em: agora,
        atualizado_em: agora,
        codigo: codigoNovo,
        nome,
        nascimento: nasc.valor,
        nascimento_confirmado: nasc.confirmado,
        sexo: cv.texto(d.sexo),
        escolaridade: cv.texto(d.escolaridade),
        profissao: cv.texto(d.profissao),
        formacao: cv.texto(d.formacao),
        nacionalidade: cv.nacionalidade(d.nacionalidade),
        naturalidade: cv.texto(d.naturalidade),
        cpf: cpf.valor,
        email: cv.texto(d.email),
        celular: cv.texto(d.celular),
        celular_e164: e164.valor,
        valor_sessao_centavos: valorSessao.valor,
        cadastrado_em: cad.valor,
        status: st.valor ?? 'ativo',
      });
      contar('pacientes');
      if (!pacientePorCodigo.has(codigo)) pacientePorCodigo.set(codigo, id);
      const contatoNome = cv.texto(d.nome_contato_emergencia);
      const contatoTel = cv.texto(d.contato_emergencia);
      if (contatoNome !== null || contatoTel !== null) {
        inserir(destino, s.contatos_emergencia, {
          ...controle(),
          paciente_id: id,
          nome: contatoNome,
          telefone: contatoTel,
        });
        contar('contatos_emergencia');
      }
      guardarLinha('pacientes', chave, d, { tabela: 'pacientes', id });
    }
    for (const [, codigos] of cpfs) {
      if (codigos.length > 1)
        for (const c of codigos) avisar('cpf_repetido', 'pacientes', c, 'cpf');
    }

    // Sessão, ficha ou recibo de um código sem cadastro: cria um paciente para não perder nada.
    const pacientesSemCadastro: string[] = [];
    const pacienteDe = (v: ValorSql | undefined, tabela: string, chave: string): string => {
      const codigo = v === null || v === undefined ? '' : String(v).trim();
      const existente = pacientePorCodigo.get(codigo);
      if (existente) return existente;
      const id = uuidv7();
      const rotulo = codigo === '' ? 'sem código' : codigo;
      inserir(destino, s.pacientes, {
        id,
        criado_em: agora,
        atualizado_em: agora,
        codigo: codigoLivre(codigo === '' ? '(sem código)' : codigo),
        nome: `Paciente sem cadastro (${rotulo})`,
        status: 'inativo',
      });
      contar('pacientes');
      pacientePorCodigo.set(codigo, id);
      pacientesSemCadastro.push(rotulo);
      // Linha própria para "refazer importação" saber que este paciente veio daqui.
      guardarLinha(
        TABELA_SEM_CADASTRO,
        codigo || '(sem código)',
        { codigo: codigo || null },
        {
          tabela: 'pacientes',
          id,
        },
      );
      avisar(
        'paciente_sem_cadastro',
        tabela,
        chave,
        tabela === 'historico_medico' ? 'id_paciente' : 'paciente_id',
      );
      return id;
    };

    // ── Sessões ───────────────────────────────────────────────────────────────────────────────
    for (const { chave, dados: d } of ler('sessoes')) {
      const id = uuidv7();
      const dt = cv.data(d.data);
      avisar(dt.aviso, 'sessoes', chave, 'data');
      const h = cv.hora(d.hora);
      avisar(h.aviso, 'sessoes', chave, 'hora');
      const vl = cv.centavos(d.valor);
      avisar(vl.aviso, 'sessoes', chave, 'valor');
      const pr = cv.presenca(d.presenca);
      avisar(pr.aviso, 'sessoes', chave, 'presenca');
      const pg = cv.booleano(d.paga);
      avisar(pg.aviso && 'paga_invalida', 'sessoes', chave, 'paga');
      const legadoId = Number(d.id);
      inserir(destino, s.sessoes, {
        id,
        criado_em: agora,
        atualizado_em: agora,
        legado_id: Number.isSafeInteger(legadoId) ? legadoId : null,
        paciente_id: pacienteDe(d.paciente_id, 'sessoes', chave),
        data: dt.valor,
        hora_inicio: h.inicio,
        duracao_min: h.duracaoMin,
        objetivo: cv.textoLongo(d.objetivo),
        evolucao: cv.textoLongo(d.descricao),
        observacoes: cv.textoLongo(d.observacoes),
        presenca: pr.valor,
        paga: pg.valor,
        valor_centavos: vl.valor,
      });
      contar('sessoes');
      guardarLinha('sessoes', chave, d, { tabela: 'sessoes', id });
    }

    // ── Anamnese e histórico viram respostas de formulário ────────────────────────────────────
    const importarFicha = (
      tabela: 'anamnese' | 'historico_medico',
      modelo: ModeloCriado,
      colunaPaciente: string,
    ) => {
      for (const { chave, dados: d } of ler(tabela)) {
        const id = uuidv7();
        const preenchido = cv.data(tabela === 'anamnese' ? d.data_criacao : null);
        avisar(preenchido.aviso, tabela, chave, 'data_criacao');
        inserir(destino, s.respostas_formulario, {
          id,
          criado_em: agora,
          atualizado_em: agora,
          modelo_id: modelo.id,
          versao_modelo: modelo.versao,
          paciente_id: pacienteDe(d[colunaPaciente], tabela, chave),
          legado_id: d.id === null || d.id === undefined ? null : String(d.id),
          preenchido_em: preenchido.valor,
        });
        contar('respostas_formulario');
        for (const [chaveCampo, campo] of modelo.campos) {
          const bruto = d[chaveCampo];
          let valorTexto: string | null = null;
          let valorBool: boolean | null = null;
          if (campo.tipo === 'sim_nao') {
            const b = cv.booleano(bruto);
            avisar(b.aviso, tabela, chave, chaveCampo);
            valorBool = b.valor;
            // Valor ilegível num sim/não: guarda o texto para o psicólogo ver.
            if (b.aviso) valorTexto = cv.textoLongo(bruto);
          } else {
            valorTexto = cv.textoLongo(bruto);
          }
          if (valorTexto === null && valorBool === null) continue;
          inserir(destino, s.valores_resposta, {
            ...controle(),
            resposta_id: id,
            campo_id: campo.id,
            valor_texto: valorTexto,
            valor_bool: valorBool,
          });
          contar('valores_resposta');
        }
        guardarLinha(tabela, chave, d, { tabela: 'respostas_formulario', id });
      }
    };
    importarFicha('anamnese', campos.anamnese, 'paciente_id');
    importarFicha('historico_medico', campos.historico, 'id_paciente');

    // ── Agenda (tabela nunca usada pelo app antigo, mas pode ter dados em algum banco) ────────
    for (const { chave, dados: d } of ler('eventos')) {
      const id = uuidv7();
      const dt = cv.data(d.data);
      avisar(dt.aviso, 'eventos', chave, 'data');
      const h = cv.hora(d.hora);
      avisar(h.aviso === 'hora_fora_do_padrao' ? undefined : h.aviso, 'eventos', chave, 'hora');
      const du = cv.duracao(d.duracao);
      avisar(du.aviso, 'eventos', chave, 'duracao');
      const legadoId = Number(d.id);
      inserir(destino, s.agenda_eventos, {
        id,
        criado_em: agora,
        atualizado_em: agora,
        legado_id: Number.isSafeInteger(legadoId) ? legadoId : null,
        titulo: cv.texto(d.titulo),
        descricao: cv.textoLongo(d.descricao),
        inicio: dt.valor && (h.inicio ? `${dt.valor}T${h.inicio}` : dt.valor),
        duracao_min: du.valor ?? h.duracaoMin,
        serie_id: cv.texto(d.recorrencia_id),
        paciente_id:
          cv.texto(d.paciente_id) === null ? null : pacienteDe(d.paciente_id, 'eventos', chave),
      });
      contar('agenda_eventos');
      guardarLinha('eventos', chave, d, { tabela: 'agenda_eventos', id });
    }

    // ── Recibos (também nunca usada) ──────────────────────────────────────────────────────────
    for (const { chave, dados: d } of ler('recibos')) {
      const id = uuidv7();
      const ds = cv.data(d.data_sessao);
      avisar(ds.aviso, 'recibos', chave, 'data_sessao');
      const de = cv.data(d.data_emissao);
      avisar(de.aviso, 'recibos', chave, 'data_emissao');
      const vl = cv.centavos(d.valor);
      avisar(vl.aviso, 'recibos', chave, 'valor');
      const legadoId = Number(d.id);
      inserir(destino, s.documentos_emitidos, {
        id,
        criado_em: agora,
        atualizado_em: agora,
        legado_id: Number.isSafeInteger(legadoId) ? legadoId : null,
        paciente_id: pacienteDe(d.paciente_id, 'recibos', chave),
        tipo: 'recibo',
        emitido_em: de.valor,
        dados: JSON.stringify({
          data_sessao: ds.valor,
          hora_sessao: cv.texto(d.hora_sessao),
          valor_centavos: vl.valor,
        }),
      });
      contar('documentos_emitidos');
      guardarLinha('recibos', chave, d, { tabela: 'documentos_emitidos', id });
    }

    // ── Profissional ──────────────────────────────────────────────────────────────────────────
    for (const { chave, dados: d } of ler('profissional_cadastrado')) {
      const id = uuidv7();
      const nasc = cv.data(d.nascimento);
      avisar(nasc.aviso, 'profissional_cadastrado', chave, 'nascimento');
      const soDigitos = (v: ValorSql | undefined) => {
        const t = cv.texto(v);
        return t === null ? null : cv.digitos(t) || t;
      };
      inserir(destino, s.profissionais, {
        id,
        criado_em: agora,
        atualizado_em: agora,
        nome: cv.texto(d.nome),
        nascimento: nasc.valor,
        cpf: soDigitos(d.cpf),
        cnpj: soDigitos(d.cnpj),
        crp: cv.texto(d.crp),
        email: cv.texto(d.email),
        telefone: cv.texto(d.telefone),
        endereco_logradouro: cv.texto(d.logradouro),
        endereco_numero: cv.texto(d.numero),
        endereco_cidade: cv.texto(d.cidade),
        endereco_uf: cv.texto(d.estado),
        endereco_cep: soDigitos(d.cep),
      });
      contar('profissionais');
      guardarLinha('profissional_cadastrado', chave, d, { tabela: 'profissionais', id });
    }

    // ── Tabelas que o app antigo não cria: só a cópia bruta ───────────────────────────────────
    for (const tabela of inspecao.tabelasExtras) {
      const linhas = lerTabela(origem, tabela);
      linhasLidas[tabela] = linhas.length;
      for (const { chave, dados } of linhas) guardarLinha(tabela, chave, dados);
    }

    importarExtras(destino, opcoes.extras ?? {}, agora, importacaoId, contar, avisar);

    // ── Relatório de conferência ──────────────────────────────────────────────────────────────
    const conferencia = conferir(origem, destino, importacaoId, inspecao);
    const resumoAvisos: Record<string, number> = {};
    for (const a of avisos) resumoAvisos[a.tipo] = (resumoAvisos[a.tipo] ?? 0) + 1;
    const { tabelas, ...resto } = inspecao;
    const relatorio: Relatorio = {
      arquivo: { nome: opcoes.nomeArquivo ?? null, hash: opcoes.arquivoHash },
      versaoDetectada: inspecao.versaoDetectada,
      inspecao: { ...resto, colunas: tabelas },
      linhasLidas,
      registrosCriados: criados,
      avisos,
      resumoAvisos,
      pacientesSemCadastro,
      codigosNovos,
      cpfsJaCadastrados,
      conferencia,
      duracaoMs: relogio().getTime() - inicio.getTime(),
    };
    destino.run('UPDATE importacoes_legado SET concluida_em = ?, relatorio = ? WHERE id = ?', [
      relogio().toISOString(),
      JSON.stringify(relatorio),
      importacaoId,
    ]);
    return { situacao: 'importado', importacaoId, relatorio };
  });
}

interface ModeloCriado {
  id: string;
  versao: number;
  /** chave_legado → campo */
  campos: Map<string, { id: string; tipo: string }>;
}

/** Cria o modelo padrão na primeira importação; nas seguintes, reaproveita o mesmo. */
export function garantirModelo(banco: Banco, modelo: ModeloPadrao, agora: string): ModeloCriado {
  const chaveConfig = CHAVE_MODELO(modelo.chave);
  const salvo = valor<string>(
    banco,
    'SELECT valor FROM configuracoes WHERE chave = ? AND excluido_em IS NULL',
    [chaveConfig],
  );
  const base = { criado_em: agora, atualizado_em: agora };
  let modeloId: string;
  if (salvo) {
    modeloId = JSON.parse(salvo) as string;
  } else {
    modeloId = uuidv7();
    inserir(banco, s.modelos_formulario, {
      id: modeloId,
      ...base,
      nome: modelo.nome,
      tipo: modelo.chave,
      versao: 1,
      padrao_psieasy: true,
    });
    const ordensSecoes = generateNKeysBetween(null, null, modelo.secoes.length);
    const idsPorChave = new Map<string, string>();
    modelo.secoes.forEach((secao, i) => {
      const secaoId = uuidv7();
      inserir(banco, s.secoes_formulario, {
        id: secaoId,
        ...base,
        modelo_id: modeloId,
        titulo: secao.titulo,
        ordem: ordensSecoes[i] as string,
      });
      const ordens = generateNKeysBetween(null, null, secao.campos.length);
      secao.campos.forEach((c, j) => {
        const campoId = uuidv7();
        idsPorChave.set(c.chave, campoId);
        const mostrarSe = c.mostrarSe ? idsPorChave.get(c.mostrarSe) : undefined;
        inserir(banco, s.campos_formulario, {
          id: campoId,
          ...base,
          modelo_id: modeloId,
          secao_id: secaoId,
          rotulo: c.rotulo,
          tipo: c.tipo,
          ordem: ordens[j] as string,
          alerta: c.alerta ?? null,
          sensivel: c.sensivel ?? false,
          destacar_no_resumo: c.destacarNoResumo ?? false,
          mostrar_se: mostrarSe ? JSON.stringify({ campo: mostrarSe, igual: true }) : null,
          chave_legado: c.chave,
        });
      });
    });
    inserir(banco, s.configuracoes, {
      id: uuidv7(),
      ...base,
      chave: chaveConfig,
      valor: JSON.stringify(modeloId),
    });
  }
  const versao = Number(
    valor(banco, 'SELECT versao FROM modelos_formulario WHERE id = ?', [modeloId]) ?? 1,
  );
  const campos = new Map<string, { id: string; tipo: string }>();
  for (const c of banco.all<{ id: string; tipo: string; chave_legado: string }>(
    'SELECT id, tipo, chave_legado FROM campos_formulario WHERE modelo_id = ? AND chave_legado IS NOT NULL',
    [modeloId],
  )) {
    campos.set(c.chave_legado, { id: c.id, tipo: c.tipo });
  }
  // Campo do padrão que o psicólogo excluiu de vez: as respostas antigas não podem sumir.
  for (const secao of modelo.secoes) {
    for (const c of secao.campos) {
      if (!campos.has(c.chave)) {
        throw new Error(
          `O modelo "${modelo.nome}" perdeu o campo ${c.chave}; importação cancelada.`,
        );
      }
    }
  }
  return { id: modeloId, versao, campos };
}

function importarExtras(
  banco: Banco,
  extras: ExtrasLegado,
  agora: string,
  importacaoId: string,
  contar: (t: string) => void,
  avisar: (tipo: string, tabela: string, chave: string) => void,
) {
  const base = () => ({ id: uuidv7(), criado_em: agora, atualizado_em: agora });
  const configurar = (chave: string, v: unknown) => {
    banco.run('DELETE FROM configuracoes WHERE chave = ?', [chave]);
    inserir(banco, s.configuracoes, { ...base(), chave, valor: JSON.stringify(v) });
    contar('configuracoes');
  };
  if (extras.configJson !== undefined) {
    try {
      const cfg = JSON.parse(extras.configJson) as { tema?: unknown };
      if (cfg.tema === 'escuro' || cfg.tema === 'claro') configurar('aparencia.tema', cfg.tema);
    } catch {
      avisar('config_json_ilegivel', 'config.json', '-');
    }
  }
  if (extras.palavrasBolha !== undefined) {
    const palavras = extras.palavrasBolha
      .split(/\r?\n/)
      .map((p) => p.trim())
      .filter(Boolean);
    configurar('nuvem.palavras_ignoradas', palavras);
  }
  for (const [tipo, bytes] of [
    ['logo', extras.logo],
    ['assinatura', extras.assinatura],
  ] as const) {
    if (!bytes) continue;
    const id = uuidv7();
    inserir(banco, s.arquivos, {
      id,
      criado_em: agora,
      atualizado_em: agora,
      tipo,
      mime: 'image/png',
      conteudo: bytes as never,
      hash: sha256Hex(bytes),
    });
    inserir(banco, s.legado_linhas, {
      ...base(),
      importacao_id: importacaoId,
      tabela: `arquivo:${tipo}`,
      chave_original: tipo,
      linha_json: JSON.stringify({ bytes: bytes.byteLength }),
      registro_tabela: 'arquivos',
      registro_id: id,
    });
    contar('arquivos');
  }
}

/** Apaga o que uma importação criou (para "refazer importação"). */
function desfazerImportacao(banco: Banco, importacaoId: string, agora: string) {
  for (const tabela of REMOVER_AO_REFAZER) {
    banco.run(
      `DELETE FROM ${tabela} WHERE id IN (SELECT registro_id FROM legado_linhas WHERE importacao_id = ? AND registro_tabela = ?)`,
      [importacaoId, tabela],
    );
  }
  banco.run('DELETE FROM legado_linhas WHERE importacao_id = ?', [importacaoId]);
  banco.run('UPDATE importacoes_legado SET excluido_em = ?, atualizado_em = ? WHERE id = ?', [
    agora,
    agora,
    importacaoId,
  ]);
}

export { TABELAS_LEGADAS };
