// Dados do profissional (vão no recibo e na declaração), logo e assinatura, e o registro de cada
// documento emitido, com a "foto" do texto para reimprimir igual.
import { cpfValido, digitos, normalizarChavePix } from '@psixia/core';
import { type Banco, emTransacao, inserir, schema, uuidv7, valor } from '@psixia/db';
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

/** Guarda o documento emitido e devolve o número, `2026-0001`, sequencial no ano. */
export function registrarDocumento(
  banco: Banco,
  pacienteId: string,
  dados: DadosDocumento | DadosRelatorio,
  agora = new Date(),
  modelo?: { id: string; versao: number },
): string {
  const iso = agora.toISOString();
  const ano = iso.slice(0, 4);
  let numero = '';
  emTransacao(banco, () => {
    const ultimo = valor<string>(
      banco,
      `SELECT max(numero) FROM documentos_emitidos WHERE tipo = ? AND numero LIKE ?`,
      [dados.tipo, `${ano}-%`],
    );
    const seq = ultimo ? Number(ultimo.slice(5)) + 1 : 1;
    numero = `${ano}-${String(seq).padStart(4, '0')}`;
    inserir(banco, schema.documentos_emitidos, {
      id: uuidv7(),
      criado_em: iso,
      atualizado_em: iso,
      paciente_id: pacienteId,
      tipo: dados.tipo,
      numero,
      emitido_em: iso,
      dados: JSON.stringify(dados),
      ...(modelo ? { modelo_documento_id: modelo.id, modelo_versao: modelo.versao } : {}),
    });
  });
  return numero;
}

export type DocumentoEmitido = {
  id: string;
  /** `null` nos recibos que vieram do app antigo. */
  numero: string | null;
  tipo: string;
  titulo: string;
  emitido_em: string | null;
  /** Uma linha sobre o conteúdo: as sessões, o formulário… */
  detalhe: string;
  /** Falso nos do app antigo, que não guardavam o texto: não dá para refazer o PDF igual. */
  podeBaixar: boolean;
};

const TITULO_TIPO: Record<string, string> = {
  recibo: 'Recibo',
  declaracao: 'Declaração de comparecimento',
  relatorio: 'Relatório',
  documento: 'Documento',
};

/** O texto numa linha só, cortado se for comprido. */
function linhaDoTexto(texto: string): string {
  const t = texto.replace(/\s+/g, ' ').trim();
  return t.length > 110 ? `${t.slice(0, 107).trimEnd()}…` : t;
}

/** Os documentos emitidos para o paciente, do mais novo para o mais antigo. */
export function listarDocumentosEmitidos(banco: Banco, pacienteId: string): DocumentoEmitido[] {
  return banco
    .all<{
      id: string;
      numero: string | null;
      tipo: string;
      emitido_em: string | null;
      dados: string;
    }>(
      `SELECT id, numero, tipo, emitido_em, dados FROM documentos_emitidos
        WHERE paciente_id = ? AND excluido_em IS NULL
        ORDER BY emitido_em DESC, numero DESC`,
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
        titulo: podeBaixar ? String(dados.titulo) : (TITULO_TIPO[d.tipo] ?? d.tipo),
        emitido_em: d.emitido_em,
        detalhe,
        podeBaixar,
      };
    });
}

/** A "foto" guardada de um documento, para gerar o mesmo PDF de novo. */
export function obterDocumentoEmitido(
  banco: Banco,
  id: string,
): { numero: string | null; dados: DadosDocumento | DadosRelatorio } | null {
  const d = banco.all<{ numero: string | null; dados: string }>(
    'SELECT numero, dados FROM documentos_emitidos WHERE id = ? AND excluido_em IS NULL',
    [id],
  )[0];
  if (!d) return null;
  const dados = JSON.parse(d.dados) as DadosDocumento | DadosRelatorio;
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
