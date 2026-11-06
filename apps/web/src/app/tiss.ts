// Lote de guias TISS em XML para conferência (Grupo F, pedido do Bruno, 06/11). O padrão TISS da
// ANS é o arquivo que o consultório manda ao convênio para cobrar as sessões. Versão: 4.03.00,
// obrigatória desde 01/07/2026. O app monta só a guia de consulta (uma por sessão em que o paciente
// veio), dentro de um lote "ENVIO_LOTE_GUIAS", com o hash MD5 do epílogo. A SP-SADT, a assinatura
// digital, o recurso de glosa e o demonstrativo ficam de fora. O arquivo é para conferir e enviar
// pelo portal do convênio: cada operadora valida do seu jeito antes de aceitar.
//
// Tudo roda no aparelho, sem servidor. Puro para testar.
import type { PacienteLista } from '../banco/consultas';
import type { UsoAutorizacao } from './autorizacoes';

export const VERSAO_TISS = '4.03.00';
/** CBO do psicólogo clínico (tabela 24 da TISS). */
export const CBO_PSICOLOGO_CLINICO = '251510';
/** Conselho Regional de Psicologia na tabela 26 da TISS. */
export const CONSELHO_CRP = '09';
/** Tabela 22 da TISS: procedimentos e eventos em saúde (TUSS). */
export const TABELA_TUSS = '22';
/** CNES de quem não tem cadastro no CNES, como pedem as operadoras. */
export const CNES_SEM_CADASTRO = '9999999';

/** Código IBGE das UFs (a TISS pede a UF do conselho por esse código). */
export const UF_IBGE: Record<string, string> = {
  RO: '11',
  AC: '12',
  AM: '13',
  RR: '14',
  PA: '15',
  AP: '16',
  TO: '17',
  MA: '21',
  PI: '22',
  CE: '23',
  RN: '24',
  PB: '25',
  PE: '26',
  AL: '27',
  SE: '28',
  BA: '29',
  MG: '31',
  ES: '32',
  RJ: '33',
  SP: '35',
  PR: '41',
  SC: '42',
  RS: '43',
  MS: '50',
  MT: '51',
  GO: '52',
  DF: '53',
};

export type GuiaConsulta = {
  /** Número da guia do consultório (único no lote). */
  numeroGuiaPrestador: string;
  /** Número da guia (ou da autorização) dado pela operadora, quando tem. */
  numeroGuiaOperadora: string | null;
  carteira: string;
  /** `AAAA-MM-DD`. */
  data: string;
  /** 1 = primeira consulta, 2 = seguimento. */
  tipoConsulta: '1' | '2';
  codigoProcedimento: string;
  valorCentavos: number;
  /** Só para a tela (nunca vai no XML). */
  paciente?: string;
};

export type LoteTiss = {
  numeroLote: string;
  /** `AAAA-MM-DD` e `HH:MM:SS`. */
  data: string;
  hora: string;
  registroAns: string;
  codigoPrestador: string;
  profissional: { nome: string; crp: string; uf: string };
  cnes?: string;
  guias: GuiaConsulta[];
};

/** O número do CRP sem a região: `06/123456` → `123456`. */
export const numeroCrp = (crp: string) => {
  const partes = crp.split('/');
  return (partes.length > 1 ? (partes.at(-1) ?? '') : crp).replace(/\D/g, '');
};

/** O que falta ou está errado para o arquivo sair válido, em português. Vazio = pode gerar. */
export function conferirLote(l: LoteTiss): string[] {
  const erros: string[] = [];
  if (!/^\d{6}$/.test(l.registroAns))
    erros.push('Falta o registro do convênio na ANS (6 números), no cadastro do convênio.');
  if (!l.codigoPrestador.trim() || l.codigoPrestador.trim().length > 14)
    erros.push('Falta o seu código de prestador no convênio, no cadastro do convênio.');
  if (!l.profissional.nome.trim()) erros.push('Falta o seu nome em Dados profissionais.');
  if (!numeroCrp(l.profissional.crp)) erros.push('Falta o seu CRP em Dados profissionais.');
  if (!UF_IBGE[l.profissional.uf.toUpperCase()])
    erros.push('Falta o estado (UF) em Dados profissionais.');
  if (!/^\d{1,12}$/.test(l.numeroLote)) erros.push('Número do lote inválido.');
  if (!l.guias.length) erros.push('Nenhuma sessão para cobrar neste período.');
  const numeros = new Set<string>();
  for (const g of l.guias) {
    const quem = g.paciente ? `${g.paciente}, ${g.data.split('-').reverse().join('/')}` : g.data;
    if (!g.carteira.trim()) erros.push(`${quem}: falta o número da carteirinha na autorização.`);
    else if (g.carteira.trim().length > 20) erros.push(`${quem}: carteirinha longa demais.`);
    if (!/^\d{8}$/.test(g.codigoProcedimento))
      erros.push(`${quem}: falta o código TUSS do procedimento na autorização.`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(g.data)) erros.push(`${quem}: data inválida.`);
    if (!Number.isInteger(g.valorCentavos) || g.valorCentavos < 0)
      erros.push(`${quem}: valor inválido.`);
    if ((g.numeroGuiaOperadora ?? '').length > 20)
      erros.push(`${quem}: número da guia longo demais.`);
    if (numeros.has(g.numeroGuiaPrestador))
      erros.push(`Número de guia repetido: ${g.numeroGuiaPrestador}.`);
    numeros.add(g.numeroGuiaPrestador);
  }
  return [...new Set(erros)];
}

// ─── XML ────────────────────────────────────────────────────────────────────────────────────

type No = { nome: string; filhos: No[] } | { nome: string; texto: string };

const el = (nome: string, conteudo: string | (No | null)[]): No =>
  typeof conteudo === 'string'
    ? { nome, texto: conteudo }
    : { nome, filhos: conteudo.filter((x): x is No => x !== null) };

/** Só o que o ISO-8859-1 aceita, sem quebra de linha nem espaço sobrando. */
const limpar = (t: string) =>
  t
    .normalize('NFC')
    .replace(/[^ -~ -ÿ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const escapar = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function serializar(no: No, nivel: number, textos: string[] | null): string {
  const recuo = '  '.repeat(nivel);
  if ('texto' in no) {
    const t = limpar(no.texto);
    textos?.push(t);
    return `${recuo}<ans:${no.nome}>${escapar(t)}</ans:${no.nome}>\n`;
  }
  return `${recuo}<ans:${no.nome}>\n${no.filhos.map((f) => serializar(f, nivel + 1, textos)).join('')}${recuo}</ans:${no.nome}>\n`;
}

const valor = (centavos: number) => (centavos / 100).toFixed(2);

function guia(l: LoteTiss, g: GuiaConsulta): No {
  return el('guiaConsulta', [
    el('cabecalhoConsulta', [
      el('registroANS', l.registroAns),
      el('numeroGuiaPrestador', g.numeroGuiaPrestador),
    ]),
    g.numeroGuiaOperadora ? el('numeroGuiaOperadora', g.numeroGuiaOperadora) : null,
    el('dadosBeneficiario', [el('numeroCarteira', g.carteira), el('atendimentoRN', 'N')]),
    el('contratadoExecutante', [
      el('codigoPrestadorNaOperadora', l.codigoPrestador),
      el('CNES', l.cnes?.trim() || CNES_SEM_CADASTRO),
    ]),
    el('profissionalExecutante', [
      el('nomeProfissional', l.profissional.nome),
      el('conselhoProfissional', CONSELHO_CRP),
      el('numeroConselhoProfissional', numeroCrp(l.profissional.crp)),
      el('UF', UF_IBGE[l.profissional.uf.toUpperCase()] ?? ''),
      el('CBOS', CBO_PSICOLOGO_CLINICO),
    ]),
    // 9 = não acidente.
    el('indicacaoAcidente', '9'),
    el('dadosAtendimento', [
      // 01 = ambulatorial.
      el('regimeAtendimento', '01'),
      el('dataAtendimento', g.data),
      el('tipoConsulta', g.tipoConsulta),
      el('procedimento', [
        el('codigoTabela', TABELA_TUSS),
        el('codigoProcedimento', g.codigoProcedimento),
        el('valorProcedimento', valor(g.valorCentavos)),
      ]),
    ]),
  ]);
}

/**
 * O XML do lote e os bytes em ISO-8859-1 (a codificação que as operadoras pedem). O hash do
 * epílogo é o MD5 dos valores de todos os campos, na ordem, como manda o componente de
 * comunicação da TISS.
 */
export function montarLoteTiss(l: LoteTiss): { xml: string; bytes: Uint8Array; hash: string } {
  const corpo = [
    el('cabecalho', [
      el('identificacaoTransacao', [
        el('tipoTransacao', 'ENVIO_LOTE_GUIAS'),
        el('sequencialTransacao', l.numeroLote),
        el('dataRegistroTransacao', l.data),
        el('horaRegistroTransacao', l.hora),
      ]),
      el('origem', [
        el('identificacaoPrestador', [el('codigoPrestadorNaOperadora', l.codigoPrestador)]),
      ]),
      el('destino', [el('registroANS', l.registroAns)]),
      el('Padrao', VERSAO_TISS),
    ]),
    el('prestadorParaOperadora', [
      el('loteGuias', [
        el('numeroLote', l.numeroLote),
        el(
          'guiasTISS',
          l.guias.map((g) => guia(l, g)),
        ),
      ]),
    ]),
  ];
  const textos: string[] = [];
  const meio = corpo.map((n) => serializar(n, 1, textos)).join('');
  const hash = md5(latin1(textos.join('')));
  const xml = `<?xml version="1.0" encoding="ISO-8859-1"?>\n<ans:mensagemTISS xmlns:ans="http://www.ans.gov.br/padroes/tiss/schemas" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">\n${meio}  <ans:epilogo>\n    <ans:hash>${hash}</ans:hash>\n  </ans:epilogo>\n</ans:mensagemTISS>\n`;
  return { xml, bytes: latin1(xml), hash };
}

/** Texto em ISO-8859-1 (o que não cabe vira "?"). */
export function latin1(t: string): Uint8Array {
  const r = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i);
    r[i] = c < 256 ? c : 63;
  }
  return r;
}

// ─── MD5 (RFC 1321): o navegador não tem MD5 no crypto.subtle ───────────────────────────────

const S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14,
  20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6,
  10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];
const K = Array.from(
  { length: 64 },
  (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0,
);

export function md5(dados: Uint8Array): string {
  const n = dados.length;
  const total = (((n + 8) >>> 6) + 1) * 64;
  const m = new Uint8Array(total);
  m.set(dados);
  m[n] = 0x80;
  const bits = n * 8;
  const v = new DataView(m.buffer);
  v.setUint32(total - 8, bits >>> 0, true);
  v.setUint32(total - 4, Math.floor(bits / 2 ** 32), true);
  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;
  for (let o = 0; o < total; o += 64) {
    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;
    for (let i = 0; i < 64; i++) {
      let f: number;
      let g: number;
      if (i < 16) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = b ^ c ^ d;
        g = (3 * i + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) % 16;
      }
      const t = d;
      d = c;
      c = b;
      const x = (a + f + (K[i] as number) + v.getUint32(o + g * 4, true)) >>> 0;
      const s = S[i] as number;
      b = (b + ((x << s) | (x >>> (32 - s)))) >>> 0;
      a = t;
    }
    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }
  return [a0, b0, c0, d0]
    .map((x) =>
      [0, 8, 16, 24].map((s) => ((x >>> s) & 0xff).toString(16).padStart(2, '0')).join(''),
    )
    .join('');
}

// ─── Das sessões às guias ───────────────────────────────────────────────────────────────────

/** Procedimento sugerido quando a autorização não diz: sessão de psicoterapia individual (TUSS). */
export const TUSS_PSICOTERAPIA_INDIVIDUAL = '50000470';

/**
 * Uma guia de consulta por sessão em que o paciente veio, de `de` a `ate` (inclusive), contada
 * numa autorização deste convênio. O valor é o da autorização (o que o convênio paga) ou, sem ele,
 * o da sessão.
 */
export function guiasDoPeriodo(
  usos: readonly UsoAutorizacao[],
  pacientes: readonly PacienteLista[],
  convenioId: string,
  de: string,
  ate: string,
  numeroLote: string,
): GuiaConsulta[] {
  const guias: Omit<GuiaConsulta, 'numeroGuiaPrestador'>[] = [];
  for (const u of usos) {
    const a = u.autorizacao;
    if (a.convenioId !== convenioId) continue;
    const p = pacientes.find((x) => x.id === a.pacienteId);
    if (!p) continue;
    const primeira = p.sessoes
      .filter((s) => s.presenca === 'presente' && s.data)
      .map((s) => s.data as string)
      .sort()[0];
    for (const id of u.sessoes) {
      const s = p.sessoes.find((x) => x.id === id);
      if (!s?.data || s.data < de || s.data > ate) continue;
      guias.push({
        numeroGuiaOperadora: a.numeroGuia,
        carteira: a.carteira ?? '',
        data: s.data,
        tipoConsulta: s.data === primeira ? '1' : '2',
        codigoProcedimento: a.codigoProcedimento ?? TUSS_PSICOTERAPIA_INDIVIDUAL,
        valorCentavos: a.valorCentavos ?? s.valor_centavos ?? 0,
        paciente: p.nome,
      });
    }
  }
  return guias
    .sort(
      (x, y) => x.data.localeCompare(y.data) || (x.paciente ?? '').localeCompare(y.paciente ?? ''),
    )
    .map((g, i) => ({
      ...g,
      numeroGuiaPrestador: `${numeroLote}${String(i + 1).padStart(3, '0')}`,
    }));
}
