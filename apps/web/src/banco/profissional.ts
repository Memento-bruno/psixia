// Dados do profissional (vão no recibo e na declaração), logo e assinatura, e o registro de cada
// documento emitido, com a "foto" do texto para reimprimir igual.
import { cpfValido, digitos, normalizarChavePix } from '@psixia/core';
import { type Banco, emTransacao, inserir, schema, uuidv7, valor } from '@psixia/db';
import { conferirPdfAssinado } from '../app/assinaturaPdf';
import { type DadosCfp, ESPECIES, ehEspecieCfp } from '../documentos/cfp';
import { ehPronto, MODELOS_PRONTOS } from '../documentos/prontos';
import type { DadosDocumento, DadosRelatorio } from '../documentos/textos';
import { ErroValidacao } from './pacientes';

export type DadosProfissional = {
  nome: string;
  crp: string;
  cpf: string | null;
  telefone: string | null;
  email: string | null;
  cidade: string | null;
  uf: string | null;
  cnpj: string | null;
  /** `AAAA-MM-DD`. */
  nascimento: string | null;
  logradouro: string | null;
  numero: string | null;
  cep: string | null;
};

/** `foto`: a foto do profissional, no círculo do alto (31/10). */
export type TipoImagem = 'logo' | 'assinatura' | 'foto';
export type Imagem = { mime: string; bytes: Uint8Array };

const limpo = (s: string | null) => (s?.trim() ? s.trim() : null);

/** O primeiro profissional cadastrado (o app é de uma pessoa só; a clínica chega na Fase 6). */
export function obterProfissional(banco: Banco): DadosProfissional | null {
  const p = banco.all<Record<string, string | null>>(
    `SELECT nome, crp, cpf, telefone, email, endereco_cidade AS cidade, endereco_uf AS uf, cnpj,
            nascimento, endereco_logradouro AS logradouro, endereco_numero AS numero,
            endereco_cep AS cep
       FROM profissionais WHERE excluido_em IS NULL ORDER BY criado_em LIMIT 1`,
  )[0];
  if (!p) return null;
  return {
    nome: p.nome ?? '',
    crp: p.crp ?? '',
    cpf: p.cpf ?? null,
    telefone: p.telefone ?? null,
    email: p.email ?? null,
    cidade: p.cidade ?? null,
    uf: p.uf ?? null,
    cnpj: p.cnpj ?? null,
    nascimento: p.nascimento ?? null,
    logradouro: p.logradouro ?? null,
    numero: p.numero ?? null,
    cep: p.cep ?? null,
  };
}

export function salvarProfissional(banco: Banco, d: DadosProfissional, agora = new Date()): void {
  const erros: Record<string, string> = {};
  const nome = limpo(d.nome);
  const crp = limpo(d.crp);
  const cpf = limpo(d.cpf);
  if (!nome) erros.nome = 'Digite seu nome como vai sair nos documentos.';
  if (!crp) erros.crp = 'Digite o número do CRP. Ex.: 06/123456';
  if (cpf && !cpfValido(cpf)) erros.cpf = 'CPF inválido: confira os números.';
  const cnpj = limpo(d.cnpj);
  if (cnpj && digitos(cnpj).length !== 14) erros.cnpj = 'CNPJ tem 14 números.';
  const cep = limpo(d.cep);
  if (cep && digitos(cep).length !== 8) erros.cep = 'CEP tem 8 números.';
  if (Object.keys(erros).length) throw new ErroValidacao(erros);
  const iso = agora.toISOString();
  const valores = [
    nome,
    crp,
    cpf ? digitos(cpf) : null,
    limpo(d.telefone),
    limpo(d.email),
    limpo(d.cidade),
    limpo(d.uf)?.toUpperCase() ?? null,
    cnpj ? digitos(cnpj) : null,
    limpo(d.nascimento),
    limpo(d.logradouro),
    limpo(d.numero),
    cep ? digitos(cep) : null,
  ];
  const id = valor<string>(
    banco,
    'SELECT id FROM profissionais WHERE excluido_em IS NULL ORDER BY criado_em LIMIT 1',
  );
  if (id) {
    banco.run(
      `UPDATE profissionais SET nome = ?, crp = ?, cpf = ?, telefone = ?, email = ?,
         endereco_cidade = ?, endereco_uf = ?, cnpj = ?, nascimento = ?,
         endereco_logradouro = ?, endereco_numero = ?, endereco_cep = ?, atualizado_em = ?
       WHERE id = ?`,
      [...valores, iso, id],
    );
  } else {
    const [n, c, cp, tel, em, cid, uf, cnpjD, nasc, logr, num, cepD] = valores;
    inserir(banco, schema.profissionais, {
      id: uuidv7(),
      criado_em: iso,
      atualizado_em: iso,
      nome: n,
      crp: c,
      cpf: cp,
      telefone: tel,
      email: em,
      endereco_cidade: cid,
      endereco_uf: uf,
      cnpj: cnpjD,
      nascimento: nasc,
      endereco_logradouro: logr,
      endereco_numero: num,
      endereco_cep: cepD,
    });
  }
}

/** Logo, assinatura e foto em uso (a mais recente de cada tipo; o app antigo também guardava uma só). */
export function obterImagens(banco: Banco): Partial<Record<TipoImagem, Imagem>> {
  const r: Partial<Record<TipoImagem, Imagem>> = {};
  for (const tipo of ['logo', 'assinatura', 'foto'] as const) {
    const a = banco.all<{ mime: string; conteudo: Uint8Array }>(
      `SELECT mime, conteudo FROM arquivos WHERE tipo = ? AND excluido_em IS NULL
        ORDER BY criado_em DESC LIMIT 1`,
      [tipo],
    )[0];
    if (a) r[tipo] = { mime: a.mime, bytes: new Uint8Array(a.conteudo) };
  }
  return r;
}

const TIPOS_ACEITOS = ['image/png', 'image/jpeg'];

async function sha256(bytes: Uint8Array): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource));
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Troca a logo, a assinatura ou a foto. A anterior vai para a lixeira, não some. */
export async function salvarImagem(
  banco: Banco,
  tipo: TipoImagem,
  imagem: Imagem,
  agora = new Date(),
): Promise<void> {
  if (!TIPOS_ACEITOS.includes(imagem.mime)) throw new Error('Use uma imagem PNG ou JPG.');
  if (imagem.bytes.byteLength > 2 * 1024 * 1024)
    throw new Error('Imagem grande demais (máx. 2 MB).');
  const hash = await sha256(imagem.bytes);
  const iso = agora.toISOString();
  emTransacao(banco, () => {
    removerImagem(banco, tipo, agora);
    inserir(banco, schema.arquivos, {
      id: uuidv7(),
      criado_em: iso,
      atualizado_em: iso,
      tipo,
      mime: imagem.mime,
      conteudo: imagem.bytes as never,
      hash,
    });
  });
}

export function removerImagem(banco: Banco, tipo: TipoImagem, agora = new Date()): void {
  const iso = agora.toISOString();
  banco.run(
    'UPDATE arquivos SET excluido_em = ?, atualizado_em = ? WHERE tipo = ? AND excluido_em IS NULL',
    [iso, iso, tipo],
  );
}

export type DadosEmitidos = DadosDocumento | DadosRelatorio | DadosCfp;

/** Para que serve e para quem vai: entra no registro do documento (Res. CFP 06/2019). */
export type RegistroDocumento = { finalidade?: string | null; destinatario?: string | null };

/** O tipo na coluna `tipo`: os do CFP levam o prefixo, para não se confundir com o recibo etc. */
export const tipoDaColuna = (d: DadosEmitidos) => (d.tipo === 'cfp' ? `cfp_${d.especie}` : d.tipo);

/** A finalidade de quando a tela não diz: a do modelo pronto, a do recibo e a da declaração. */
function finalidadePadrao(d: DadosEmitidos): string | null {
  if (d.tipo === 'recibo') return 'Comprovante de pagamento';
  if (d.tipo === 'declaracao') return 'Comprovar o comparecimento';
  if (ehPronto(d.tipo)) return MODELOS_PRONTOS[d.tipo].finalidade;
  return null;
}

/**
 * Guarda o documento emitido e devolve o número, `2026-0001`, sequencial no ano (os do CFP numa
 * sequência só). O registro no prontuário (data, tipo, finalidade, destinatário) sai junto.
 */
export function registrarDocumento(
  banco: Banco,
  pacienteId: string,
  dados: DadosEmitidos,
  agora = new Date(),
  modelo?: { id: string; versao: number },
  registro: RegistroDocumento = {},
): string {
  const iso = agora.toISOString();
  const ano = iso.slice(0, 4);
  const tipo = tipoDaColuna(dados);
  let numero = '';
  emTransacao(banco, () => {
    const ultimo =
      dados.tipo === 'cfp'
        ? valor<string>(
            banco,
            "SELECT max(numero) FROM documentos_emitidos WHERE substr(tipo, 1, 4) = 'cfp_' AND numero LIKE ?",
            [`${ano}-%`],
          )
        : valor<string>(
            banco,
            'SELECT max(numero) FROM documentos_emitidos WHERE tipo = ? AND numero LIKE ?',
            [tipo, `${ano}-%`],
          );
    const seq = ultimo ? Number(ultimo.slice(5)) + 1 : 1;
    numero = `${ano}-${String(seq).padStart(4, '0')}`;
    const finalidade = registro.finalidade?.trim() || finalidadePadrao(dados);
    const destinatario = registro.destinatario?.trim() || null;
    inserir(banco, schema.documentos_emitidos, {
      id: uuidv7(),
      criado_em: iso,
      atualizado_em: iso,
      paciente_id: pacienteId,
      tipo,
      numero,
      emitido_em: iso,
      dados: JSON.stringify(dados),
      ...(modelo ? { modelo_documento_id: modelo.id, modelo_versao: modelo.versao } : {}),
      ...(finalidade ? { finalidade } : {}),
      ...(destinatario ? { destinatario } : {}),
    });
  });
  return numero;
}

export const FORMAS_ENTREGA = {
  maos: 'Em mãos',
  email: 'Por e-mail',
  whatsapp: 'Por WhatsApp',
  correio: 'Pelo correio',
  outro: 'Outra forma',
} as const;
export type FormaEntrega = keyof typeof FORMAS_ENTREGA;

export type DocumentoEmitido = {
  id: string;
  /** `null` nos recibos que vieram do app antigo. */
  numero: string | null;
  tipo: string;
  /** O nome do tipo ("Laudo psicológico", "Recibo"…). */
  nomeTipo: string;
  titulo: string;
  emitido_em: string | null;
  /** Uma linha sobre o conteúdo: as sessões, o formulário… */
  detalhe: string;
  /** Falso nos do app antigo, que não guardavam o texto: não dá para refazer o PDF igual. */
  podeBaixar: boolean;
  finalidade: string | null;
  destinatario: string | null;
  entrega: { em: string; a: string; forma: FormaEntrega } | null;
  /** Relatório, relatório multiprofissional e laudo: a devolutiva é obrigatória (art. 18). */
  pedeDevolutiva: boolean;
  devolutiva: { em: string | null; obs: string | null } | null;
  /** A psicóloga anexou o PDF assinado (gov.br). */
  assinado: boolean;
  /**
   * Quem assinou o PDF anexado e quando, lido do PDF na hora de anexar. Vazio nos anexados antes
   * da conferência (mostram só "Assinado").
   */
  assinaturas: AssinaturaGuardada[];
};

/** O que fica guardado de cada assinatura do PDF (sem o CPF que o certificado pode trazer). */
export type AssinaturaGuardada = { nome: string; em: string | null; govbr: boolean };

function lerAssinaturas(json: string | null): AssinaturaGuardada[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json) as unknown;
    if (!Array.isArray(v)) return [];
    return v
      .filter((a): a is Record<string, unknown> => typeof a === 'object' && a !== null)
      .map((a) => ({
        nome: typeof a.nome === 'string' ? a.nome : '',
        em: typeof a.em === 'string' ? a.em : null,
        govbr: a.govbr === true,
      }));
  } catch {
    return [];
  }
}

const TITULO_TIPO: Record<string, string> = {
  recibo: 'Recibo',
  declaracao: 'Declaração de comparecimento',
  relatorio: 'Relatório do prontuário',
  documento: 'Documento',
};

export function nomeDoTipo(tipo: string): string {
  if (tipo.startsWith('cfp_')) {
    const e = tipo.slice(4);
    return ehEspecieCfp(e) ? ESPECIES[e].nome : 'Documento psicológico';
  }
  if (ehPronto(tipo)) return MODELOS_PRONTOS[tipo].nome;
  return TITULO_TIPO[tipo] ?? tipo;
}

const pedeDevolutiva = (tipo: string) =>
  tipo === 'cfp_relatorio' || tipo === 'cfp_relatorio_multiprofissional' || tipo === 'cfp_laudo';

/** O texto numa linha só, cortado se for comprido. */
function linhaDoTexto(texto: string): string {
  const t = texto.replace(/\s+/g, ' ').trim();
  return t.length > 110 ? `${t.slice(0, 107).trimEnd()}…` : t;
}

type LinhaEmitido = {
  id: string;
  numero: string | null;
  tipo: string;
  emitido_em: string | null;
  dados: string;
  finalidade: string | null;
  destinatario: string | null;
  entregue_em: string | null;
  entregue_a: string | null;
  entrega_forma: string | null;
  devolutiva_em: string | null;
  devolutiva_obs: string | null;
  assinado: number;
  assinaturas: string | null;
};

/** Os documentos emitidos para o paciente, do mais novo para o mais antigo. */
export function listarDocumentosEmitidos(banco: Banco, pacienteId: string): DocumentoEmitido[] {
  return banco
    .all<LinhaEmitido>(
      `SELECT d.id, d.numero, d.tipo, d.emitido_em, d.dados, d.finalidade, d.destinatario,
              d.entregue_em, d.entregue_a, d.entrega_forma, d.devolutiva_em, d.devolutiva_obs,
              (a.id IS NOT NULL) AS assinado, d.assinaturas
         FROM documentos_emitidos d
         LEFT JOIN arquivos a ON a.id = d.assinado_arquivo_id AND a.excluido_em IS NULL
        WHERE d.paciente_id = ? AND d.excluido_em IS NULL
        ORDER BY d.emitido_em DESC, d.numero DESC`,
      [pacienteId],
    )
    .map((d) => {
      let dados: Record<string, unknown> = {};
      try {
        dados = JSON.parse(d.dados) as Record<string, unknown>;
      } catch {
        // Linha estragada: aparece na lista, mas sem o detalhe.
      }
      const podeBaixar = typeof dados.titulo === 'string';
      let detalhe = '';
      if (typeof dados.sobre === 'string') detalhe = dados.sobre;
      else if (typeof dados.texto === 'string') detalhe = linhaDoTexto(dados.texto);
      else if (typeof dados.data_sessao === 'string') {
        const [a, m, dia] = dados.data_sessao.split('-');
        detalhe = `Da versão antiga · sessão de ${dia}/${m}/${a}`;
      }
      return {
        id: d.id,
        numero: d.numero,
        tipo: d.tipo,
        nomeTipo: nomeDoTipo(d.tipo),
        titulo: podeBaixar ? String(dados.titulo) : nomeDoTipo(d.tipo),
        emitido_em: d.emitido_em,
        detalhe,
        podeBaixar,
        finalidade: d.finalidade,
        destinatario: d.destinatario,
        entrega:
          d.entregue_em && d.entregue_a
            ? {
                em: d.entregue_em,
                a: d.entregue_a,
                forma: (d.entrega_forma ?? 'outro') as FormaEntrega,
              }
            : null,
        pedeDevolutiva: pedeDevolutiva(d.tipo),
        devolutiva:
          d.devolutiva_em || d.devolutiva_obs
            ? { em: d.devolutiva_em, obs: d.devolutiva_obs }
            : null,
        assinado: Number(d.assinado) === 1,
        assinaturas: Number(d.assinado) === 1 ? lerAssinaturas(d.assinaturas) : [],
      };
    });
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;

/** Registra (ou apaga, com `null`) a entrega do documento: quando, a quem e como (art. 16). */
export function registrarEntrega(
  banco: Banco,
  id: string,
  entrega: { em: string; a: string; forma: FormaEntrega } | null,
  agora = new Date(),
): void {
  if (entrega) {
    const erros: Record<string, string> = {};
    if (!DATA.test(entrega.em)) erros.em = 'Escolha a data da entrega.';
    if (!entrega.a.trim()) erros.a = 'Diga a quem foi entregue.';
    if (!(entrega.forma in FORMAS_ENTREGA)) erros.forma = 'Escolha como foi entregue.';
    if (Object.keys(erros).length) throw new ErroValidacao(erros);
  }
  banco.run(
    `UPDATE documentos_emitidos SET entregue_em = ?, entregue_a = ?, entrega_forma = ?,
       atualizado_em = ? WHERE id = ?`,
    [
      entrega?.em ?? null,
      entrega?.a.trim() ?? null,
      entrega?.forma ?? null,
      agora.toISOString(),
      id,
    ],
  );
}

/**
 * Registra a entrevista devolutiva (art. 18): a data e o que se conversou. Sem devolutiva, a
 * observação diz por quê (a Resolução pede o motivo). `null` apaga.
 */
export function registrarDevolutiva(
  banco: Banco,
  id: string,
  devolutiva: { em: string | null; obs: string } | null,
  agora = new Date(),
): void {
  if (devolutiva) {
    if (devolutiva.em && !DATA.test(devolutiva.em))
      throw new ErroValidacao({ em: 'Data inválida.' });
    if (!devolutiva.em && !devolutiva.obs.trim())
      throw new ErroValidacao({
        obs: 'Sem a data da devolutiva, escreva por que ela não aconteceu.',
      });
  }
  banco.run(
    'UPDATE documentos_emitidos SET devolutiva_em = ?, devolutiva_obs = ?, atualizado_em = ? WHERE id = ?',
    [devolutiva?.em || null, devolutiva?.obs.trim() || null, agora.toISOString(), id],
  );
}

/** Maior PDF assinado aceito: os do assinador do gov.br têm poucas centenas de KB. */
export const ASSINADO_MAX_MB = 5;

/**
 * Guarda o PDF assinado (gov.br) junto do documento. O anterior, se havia, vai para a lixeira.
 * Antes, confere no aparelho que o PDF tem assinatura digital e que não mudou depois de assinado,
 * e guarda quem assinou e quando (para o selo na lista). Devolve as assinaturas achadas.
 */
export async function anexarAssinado(
  banco: Banco,
  id: string,
  pdf: Uint8Array,
  agora = new Date(),
): Promise<AssinaturaGuardada[]> {
  const cabeca = new TextDecoder().decode(pdf.slice(0, 5));
  if (cabeca !== '%PDF-') throw new Error('Escolha o arquivo PDF assinado.');
  if (pdf.byteLength > ASSINADO_MAX_MB * 1024 * 1024)
    throw new Error(`PDF grande demais (máx. ${ASSINADO_MAX_MB} MB).`);
  const assinaturas: AssinaturaGuardada[] = (await conferirPdfAssinado(pdf)).map((a) => ({
    nome: a.nome,
    em: a.em,
    govbr: a.govbr,
  }));
  const hash = await sha256(pdf);
  const iso = agora.toISOString();
  emTransacao(banco, () => {
    removerAssinado(banco, id, agora);
    const arquivo = uuidv7();
    inserir(banco, schema.arquivos, {
      id: arquivo,
      criado_em: iso,
      atualizado_em: iso,
      tipo: 'documento_assinado',
      mime: 'application/pdf',
      conteudo: pdf as never,
      hash,
    });
    banco.run(
      'UPDATE documentos_emitidos SET assinado_arquivo_id = ?, assinaturas = ?, atualizado_em = ? WHERE id = ?',
      [arquivo, JSON.stringify(assinaturas), iso, id],
    );
  });
  return assinaturas;
}

export function removerAssinado(banco: Banco, id: string, agora = new Date()): void {
  const iso = agora.toISOString();
  banco.run(
    `UPDATE arquivos SET excluido_em = ?, atualizado_em = ? WHERE excluido_em IS NULL
       AND id = (SELECT assinado_arquivo_id FROM documentos_emitidos WHERE id = ?)`,
    [iso, iso, id],
  );
  banco.run(
    `UPDATE documentos_emitidos SET assinado_arquivo_id = NULL, assinaturas = NULL,
       atualizado_em = ? WHERE id = ? AND assinado_arquivo_id IS NOT NULL`,
    [iso, id],
  );
}

/** O PDF assinado de um documento, com um nome de arquivo. */
export function obterAssinado(
  banco: Banco,
  id: string,
): { nome: string; bytes: Uint8Array } | null {
  const l = banco.all<{ numero: string | null; dados: string; conteudo: Uint8Array }>(
    `SELECT d.numero, d.dados, a.conteudo FROM documentos_emitidos d
       JOIN arquivos a ON a.id = d.assinado_arquivo_id AND a.excluido_em IS NULL
      WHERE d.id = ?`,
    [id],
  )[0];
  if (!l) return null;
  let titulo = 'Documento';
  try {
    const t = (JSON.parse(l.dados) as { titulo?: unknown }).titulo;
    if (typeof t === 'string') titulo = t;
  } catch {
    // sem título: fica "Documento"
  }
  return {
    nome: `${[titulo, l.numero, 'assinado'].filter(Boolean).join(' ')}.pdf`,
    bytes: new Uint8Array(l.conteudo),
  };
}

/** A "foto" guardada de um documento, para gerar o mesmo PDF de novo. */
export function obterDocumentoEmitido(
  banco: Banco,
  id: string,
): { numero: string | null; dados: DadosEmitidos } | null {
  const d = banco.all<{ numero: string | null; dados: string }>(
    'SELECT numero, dados FROM documentos_emitidos WHERE id = ? AND excluido_em IS NULL',
    [id],
  )[0];
  if (!d) return null;
  const dados = JSON.parse(d.dados) as DadosEmitidos;
  return typeof dados.titulo === 'string' ? { numero: d.numero, dados } : null;
}

// ─── Pix (grupo fiscal, 06/11) ───────────────────────────────────────────────────────────────

/** A chave Pix e o recebedor que vão no BR Code (copia e cola e QR), gravados com os dados profissionais. */
export type DadosPix = {
  chave: string | null;
  nome: string | null;
  cidade: string | null;
  /** O recibo em PDF leva o QR do Pix (sem valor). */
  noRecibo: boolean;
};

export function obterPix(banco: Banco): DadosPix {
  const [p] = banco.all<{
    pix_chave: string | null;
    pix_nome: string | null;
    pix_cidade: string | null;
    pix_no_recibo: number | null;
  }>(
    `SELECT pix_chave, pix_nome, pix_cidade, pix_no_recibo
       FROM profissionais WHERE excluido_em IS NULL ORDER BY criado_em LIMIT 1`,
  );
  return {
    chave: p?.pix_chave ?? null,
    nome: p?.pix_nome ?? null,
    cidade: p?.pix_cidade ?? null,
    noRecibo: Number(p?.pix_no_recibo) === 1,
  };
}

export function salvarPix(banco: Banco, d: DadosPix, agora = new Date()): void {
  const chave = limpo(d.chave);
  const nome = limpo(d.nome);
  const cidade = limpo(d.cidade);
  const erros: Record<string, string> = {};
  if (chave && !normalizarChavePix(chave))
    erros.chave = 'Chave inválida. Use CPF, CNPJ, celular, e-mail ou a chave aleatória.';
  if (chave && !nome) erros.nome = 'Digite o nome de quem recebe, como está no banco.';
  if (chave && !cidade) erros.cidade = 'Digite a cidade de quem recebe.';
  if (Object.keys(erros).length) throw new ErroValidacao(erros);
  const iso = agora.toISOString();
  const valores = [chave, nome, cidade, d.noRecibo && chave ? 1 : 0, iso];
  const id = valor<string>(
    banco,
    'SELECT id FROM profissionais WHERE excluido_em IS NULL ORDER BY criado_em LIMIT 1',
  );
  if (id)
    banco.run(
      `UPDATE profissionais SET pix_chave = ?, pix_nome = ?, pix_cidade = ?, pix_no_recibo = ?,
         atualizado_em = ? WHERE id = ?`,
      [...valores, id],
    );
  else
    inserir(banco, schema.profissionais, {
      id: uuidv7(),
      criado_em: iso,
      atualizado_em: iso,
      pix_chave: chave,
      pix_nome: nome,
      pix_cidade: cidade,
      pix_no_recibo: !!(d.noRecibo && chave),
    });
}
