// Despesas, impostos e formação no banco (grupo B, 06/11/2026): o livro-caixa, os comprovantes e
// certificados (na tabela `arquivos`, como a logo e a assinatura), a supervisão e os cursos, a
// configuração fiscal e o pacote do contador (um .zip feito aqui mesmo, no aparelho).

import type { PlanoInss } from '@psixia/core';
import { dataBr, formatarReais } from '@psixia/core';
import { type Banco, emTransacao, inserir, type Linha, schema, uuidv7, valor } from '@psixia/db';
import {
  type ConfigSala,
  carneLeaoDoAno,
  categoriaDe,
  type Despesa,
  dedutivelPorMes,
  impostosDaEmpresa,
  mesmoDiaEm,
  NOME_REGIME,
  parametrosEmpresa,
  previdenciaPorMes,
  type Regime,
  receita12Meses,
  receitasPorMes,
  recorrentesPendentes,
  TIPOS_FORMACAO,
  textoRateio,
  valorDedutivel,
} from '../app/despesas';
import { type ConfigCrp, CRP_PADRAO, nomeDoMes } from '../app/obrigacoes';
import { type ArquivoZip, montarZip } from '../app/zip';
import { listarPacientes } from './consultas';
import { listarTipos } from './convenios';
import { exportarPlanilha, montarCsv } from './exportar';
import { ErroValidacao } from './pacientes';

// ─── Arquivos (comprovantes e certificados) ──────────────────────────────────────────────────

export type ArquivoEnviado = { mime: string; bytes: Uint8Array; nome?: string };

export const MIMES_ACEITOS = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
/** Os arquivos sincronizam pela nuvem da psicóloga: fotos grandes são reduzidas antes, na tela. */
export const TAMANHO_MAXIMO = 3 * 1024 * 1024;

async function sha256(bytes: Uint8Array): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource));
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function conferirArquivo(a: ArquivoEnviado, campo: string) {
  if (!MIMES_ACEITOS.includes(a.mime))
    throw new ErroValidacao({ [campo]: 'Use uma foto (JPG, PNG) ou um PDF.' });
  if (a.bytes.byteLength > TAMANHO_MAXIMO)
    throw new ErroValidacao({ [campo]: 'Arquivo grande demais (máx. 3 MB).' });
}

/** Guarda o arquivo e devolve o id. Quem chama já conferiu e está numa transação. */
function gravarArquivo(banco: Banco, tipo: string, a: ArquivoEnviado, hash: string, iso: string) {
  const id = uuidv7();
  inserir(banco, schema.arquivos, {
    id,
    criado_em: iso,
    atualizado_em: iso,
    tipo,
    mime: a.mime,
    conteudo: a.bytes as never,
    hash,
  });
  return id;
}

function apagarArquivo(banco: Banco, id: string | null, iso: string) {
  if (!id) return;
  banco.run('UPDATE arquivos SET excluido_em = ?, atualizado_em = ? WHERE id = ?', [iso, iso, id]);
}

export function obterArquivo(banco: Banco, id: string): { mime: string; bytes: Uint8Array } | null {
  const a = banco.all<{ mime: string; conteudo: Uint8Array }>(
    'SELECT mime, conteudo FROM arquivos WHERE id = ? AND excluido_em IS NULL',
    [id],
  )[0];
  return a ? { mime: a.mime, bytes: new Uint8Array(a.conteudo) } : null;
}

// ─── Despesas ────────────────────────────────────────────────────────────────────────────────

export type DadosDespesa = {
  data: string;
  valor_centavos: number;
  categoria: string;
  descricao: string | null;
  dedutivel: boolean;
  rateio: number | null;
  recorrente: boolean;
};

const DATA = /^\d{4}-\d{2}-\d{2}$/;

function validarDespesa(d: DadosDespesa): DadosDespesa {
  const erros: Record<string, string> = {};
  if (!DATA.test(d.data)) erros.data = 'Escolha a data do pagamento.';
  if (!Number.isInteger(d.valor_centavos) || d.valor_centavos <= 0)
    erros.valor_centavos = 'Digite o valor. Ex.: 120,00';
  if (!d.categoria) erros.categoria = 'Escolha a categoria.';
  if (d.rateio !== null && !(d.rateio > 0 && d.rateio <= 1))
    erros.rateio = 'A parte do consultório vai de 1% a 100%.';
  if (Object.keys(erros).length) throw new ErroValidacao(erros);
  const descricao = d.descricao?.replace(/\s+/g, ' ').trim() || null;
  return { ...d, descricao, rateio: d.rateio !== null && d.rateio >= 1 ? null : d.rateio };
}

const linhaDespesa = (l: Linha): Despesa => ({
  id: String(l.id),
  data: String(l.data),
  valor_centavos: Number(l.valor_centavos),
  categoria: String(l.categoria),
  descricao: (l.descricao as string | null) ?? null,
  dedutivel: Number(l.dedutivel) === 1,
  rateio: l.rateio === null ? null : Number(l.rateio),
  recorrente: Number(l.recorrente) === 1,
  origem_id: (l.origem_id as string | null) ?? null,
  origem: (l.origem as string | null) ?? null,
  comprovante_id: (l.comprovante_id as string | null) ?? null,
  comprovante_mime: (l.comprovante_mime as string | null) ?? null,
});

/** As despesas (fora da lixeira), da mais recente para a mais antiga. `ano`: só desse ano. */
export function listarDespesas(banco: Banco, ano?: string): Despesa[] {
  return banco
    .all<Linha>(
      `SELECT d.*, a.mime AS comprovante_mime FROM despesas d
         LEFT JOIN arquivos a ON a.id = d.comprovante_id AND a.excluido_em IS NULL
        WHERE d.excluido_em IS NULL ${ano ? 'AND d.data LIKE ?' : ''}
        ORDER BY d.data DESC, d.criado_em DESC`,
      ano ? [`${ano}-%`] : [],
    )
    .map(linhaDespesa);
}

export type PedidoDespesa = {
  id: string | null;
  dados: DadosDespesa;
  /** Novo comprovante; `null` tira o que havia; ausente mantém. */
  comprovante?: ArquivoEnviado | null;
  /** Só ao criar: de onde veio (`sala:AAAA-MM`). */
  origem?: string;
};

export async function salvarDespesa(
  banco: Banco,
  p: PedidoDespesa,
  agora = new Date(),
): Promise<string> {
  const d = validarDespesa(p.dados);
  if (p.comprovante) conferirArquivo(p.comprovante, 'comprovante');
  const hash = p.comprovante ? await sha256(p.comprovante.bytes) : '';
  const iso = agora.toISOString();
  return emTransacao(banco, () => {
    if (p.origem && !p.id) {
      const ja = valor<string>(
        banco,
        'SELECT id FROM despesas WHERE origem = ? AND excluido_em IS NULL',
        [p.origem],
      );
      if (ja) throw new ErroValidacao({ origem: 'Esta despesa já foi lançada no livro-caixa.' });
    }
    let comprovante: string | null | undefined;
    if (p.comprovante !== undefined) {
      if (p.id)
        apagarArquivo(
          banco,
          valor<string>(banco, 'SELECT comprovante_id FROM despesas WHERE id = ?', [p.id]) ?? null,
          iso,
        );
      comprovante = p.comprovante
        ? gravarArquivo(banco, 'comprovante', p.comprovante, hash, iso)
        : null;
    }
    if (p.id) {
      banco.run(
        `UPDATE despesas SET data = ?, valor_centavos = ?, categoria = ?, descricao = ?, dedutivel = ?,
           rateio = ?, recorrente = ?, atualizado_em = ?
           ${comprovante !== undefined ? ', comprovante_id = ?' : ''}
         WHERE id = ? AND excluido_em IS NULL`,
        [
          d.data,
          d.valor_centavos,
          d.categoria,
          d.descricao,
          d.dedutivel ? 1 : 0,
          d.rateio,
          d.recorrente ? 1 : 0,
          iso,
          ...(comprovante !== undefined ? [comprovante] : []),
          p.id,
        ],
      );
      return p.id;
    }
    const id = uuidv7();
    inserir(banco, schema.despesas, {
      id,
      criado_em: iso,
      atualizado_em: iso,
      ...d,
      origem: p.origem ?? null,
      comprovante_id: comprovante ?? null,
    });
    return id;
  });
}

/** Para a lixeira, com o comprovante. A formação ligada perde o vínculo (o gasto continua lá). */
export function excluirDespesa(banco: Banco, id: string, agora = new Date()) {
  const iso = agora.toISOString();
  emTransacao(banco, () => {
    apagarArquivo(
      banco,
      valor<string>(banco, 'SELECT comprovante_id FROM despesas WHERE id = ?', [id]) ?? null,
      iso,
    );
    banco.run('UPDATE despesas SET excluido_em = ?, atualizado_em = ? WHERE id = ?', [
      iso,
      iso,
      id,
    ]);
    banco.run(
      'UPDATE formacoes SET despesa_id = NULL, atualizado_em = ? WHERE despesa_id = ? AND excluido_em IS NULL',
      [iso, id],
    );
  });
}

/** Lança no mês as recorrentes que faltam (mesmo valor e mesmo dia). Devolve quantas. */
export function lancarRecorrentes(banco: Banco, mes: string, agora = new Date()): number {
  const iso = agora.toISOString();
  const pendentes = recorrentesPendentes(listarDespesas(banco), mes);
  emTransacao(banco, () => {
    for (const d of pendentes)
      inserir(banco, schema.despesas, {
        id: uuidv7(),
        criado_em: iso,
        atualizado_em: iso,
        data: mesmoDiaEm(d.data, mes),
        valor_centavos: d.valor_centavos,
        categoria: d.categoria,
        descricao: d.descricao,
        dedutivel: d.dedutivel,
        rateio: d.rateio,
        recorrente: true,
        origem_id: d.origem_id ?? d.id,
      });
  });
  return pendentes.length;
}

// ─── Supervisão e formação ───────────────────────────────────────────────────────────────────

export type DadosFormacao = {
  data: string;
  tipo: string;
  titulo: string;
  instituicao: string | null;
  horas: number | null;
  valor_centavos: number | null;
};

export type Formacao = DadosFormacao & {
  id: string;
  despesa_id: string | null;
  certificado_id: string | null;
  certificado_mime: string | null;
};

export function listarFormacoes(banco: Banco): Formacao[] {
  return banco
    .all<Linha>(
      `SELECT f.*, a.mime AS certificado_mime FROM formacoes f
         LEFT JOIN arquivos a ON a.id = f.certificado_id AND a.excluido_em IS NULL
        WHERE f.excluido_em IS NULL ORDER BY f.data DESC, f.criado_em DESC`,
    )
    .map((l) => ({
      id: String(l.id),
      data: String(l.data),
      tipo: String(l.tipo),
      titulo: String(l.titulo),
      instituicao: (l.instituicao as string | null) ?? null,
      horas: l.horas === null ? null : Number(l.horas),
      valor_centavos: l.valor_centavos === null ? null : Number(l.valor_centavos),
      despesa_id: (l.despesa_id as string | null) ?? null,
      certificado_id: (l.certificado_id as string | null) ?? null,
      certificado_mime: (l.certificado_mime as string | null) ?? null,
    }));
}

export type PedidoFormacao = {
  id: string | null;
  dados: DadosFormacao;
  certificado?: ArquivoEnviado | null;
};

/**
 * Salva a formação. Com valor, o gasto vira (ou atualiza) uma despesa no livro-caixa, na categoria
 * do tipo (supervisão ou cursos e congressos); sem valor, a despesa ligada sai.
 */
export async function salvarFormacao(
  banco: Banco,
  p: PedidoFormacao,
  agora = new Date(),
): Promise<string> {
  const d = p.dados;
  const erros: Record<string, string> = {};
  if (!DATA.test(d.data)) erros.data = 'Escolha a data.';
  const titulo = d.titulo.replace(/\s+/g, ' ').trim();
  if (!titulo) erros.titulo = 'Diga o que foi (ex.: Supervisão clínica, Curso de TCC).';
  const tipo = TIPOS_FORMACAO.find((t) => t.id === d.tipo);
  if (!tipo) erros.tipo = 'Escolha o tipo.';
  if (d.horas !== null && !(d.horas >= 0 && d.horas < 10_000)) erros.horas = 'Horas inválidas.';
  if (d.valor_centavos !== null && !(Number.isInteger(d.valor_centavos) && d.valor_centavos >= 0))
    erros.valor_centavos = 'Valor inválido.';
  if (Object.keys(erros).length || !tipo) throw new ErroValidacao(erros);
  if (p.certificado) conferirArquivo(p.certificado, 'certificado');
  const hash = p.certificado ? await sha256(p.certificado.bytes) : '';
  const iso = agora.toISOString();
  const instituicao = d.instituicao?.replace(/\s+/g, ' ').trim() || null;
  return emTransacao(banco, () => {
    const antes = p.id
      ? banco.all<{ despesa_id: string | null; certificado_id: string | null }>(
          'SELECT despesa_id, certificado_id FROM formacoes WHERE id = ?',
          [p.id],
        )[0]
      : undefined;
    let certificado = antes?.certificado_id ?? null;
    if (p.certificado !== undefined) {
      apagarArquivo(banco, certificado, iso);
      certificado = p.certificado
        ? gravarArquivo(banco, 'certificado', p.certificado, hash, iso)
        : null;
    }
    const id = p.id ?? uuidv7();
    // O gasto no livro-caixa.
    let despesa = antes?.despesa_id ?? null;
    const descricao = [titulo, instituicao].filter(Boolean).join(' · ');
    if (d.valor_centavos) {
      const cat = categoriaDe(tipo.categoria);
      if (despesa)
        banco.run(
          `UPDATE despesas SET data = ?, valor_centavos = ?, categoria = ?, descricao = ?,
             atualizado_em = ? WHERE id = ?`,
          [d.data, d.valor_centavos, cat.id, descricao, iso, despesa],
        );
      else {
        despesa = uuidv7();
        inserir(banco, schema.despesas, {
          id: despesa,
          criado_em: iso,
          atualizado_em: iso,
          data: d.data,
          valor_centavos: d.valor_centavos,
          categoria: cat.id,
          descricao,
          dedutivel: cat.dedutivel,
          origem: `formacao:${id}`,
        });
      }
    } else if (despesa) {
      banco.run('UPDATE despesas SET excluido_em = ?, atualizado_em = ? WHERE id = ?', [
        iso,
        iso,
        despesa,
      ]);
      despesa = null;
    }
    const linha = {
      data: d.data,
      tipo: tipo.id,
      titulo,
      instituicao,
      horas: d.horas,
      valor_centavos: d.valor_centavos,
      despesa_id: despesa,
      certificado_id: certificado,
    };
    if (p.id)
      banco.run(
        `UPDATE formacoes SET data = ?, tipo = ?, titulo = ?, instituicao = ?, horas = ?,
           valor_centavos = ?, despesa_id = ?, certificado_id = ?, atualizado_em = ? WHERE id = ?`,
        [
          linha.data,
          linha.tipo,
          linha.titulo,
          linha.instituicao,
          linha.horas,
          linha.valor_centavos,
          linha.despesa_id,
          linha.certificado_id,
          iso,
          id,
        ],
      );
    else inserir(banco, schema.formacoes, { id, criado_em: iso, atualizado_em: iso, ...linha });
    return id;
  });
}

/** Para a lixeira, com o certificado e a despesa que ela lançou. */
export function excluirFormacao(banco: Banco, id: string, agora = new Date()) {
  const iso = agora.toISOString();
  const f = banco.all<{ despesa_id: string | null; certificado_id: string | null }>(
    'SELECT despesa_id, certificado_id FROM formacoes WHERE id = ?',
    [id],
  )[0];
  if (!f) return;
  emTransacao(banco, () => {
    apagarArquivo(banco, f.certificado_id, iso);
    if (f.despesa_id)
      banco.run('UPDATE despesas SET excluido_em = ?, atualizado_em = ? WHERE id = ?', [
        iso,
        iso,
        f.despesa_id,
      ]);
    banco.run('UPDATE formacoes SET excluido_em = ?, atualizado_em = ? WHERE id = ?', [
      iso,
      iso,
      id,
    ]);
  });
}

// ─── Configuração fiscal ─────────────────────────────────────────────────────────────────────

export const CHAVE_FISCAL = 'fiscal.config';

export type ConfigFiscal = {
  crp: ConfigCrp;
  /** A sala sublocada; `null` = não usa. */
  sala: ConfigSala | null;
  /** Convênios e plataformas entram na prévia do Carnê-Leão (em geral pagam como empresa). */
  incluirConvenios: boolean;
  /** Lembrar das obrigações no Início e na Agenda. */
  lembretes: boolean;
  /** Copiar os lembretes para a agenda "Psixia" do Google ou do Outlook (quando ligada). */
  copiarAgenda: boolean;
  /** Como atende (10/12/2026): pessoa física (Carnê-Leão) ou empresa no Simples ou no Presumido. */
  regime: Regime;
  /** Dependentes no IR (R$ 189,59 por mês cada). */
  dependentes: number;
  /** O plano de INSS de autônoma (para a estimativa, quando o INSS do mês não foi lançado). */
  inssPlano: PlanoInss;
  /** ISS fixo de autônoma por ano, da prefeitura; `null` = não sabe ou não paga. */
  issFixoAnual_centavos: number | null;
  /** Com CNPJ: pró-labore mensal da sócia; `null` = um salário mínimo. */
  proLabore_centavos: number | null;
  /** Lucro Presumido: alíquota do ISS da prefeitura (de 2% a 5%). */
  issAliquota: number;
  /** Com CNPJ: o contador por mês (entra no total). */
  contador_centavos: number | null;
};

export const REGIMES: readonly Regime[] = ['pf', 'simples', 'presumido'];

export const FISCAL_PADRAO: ConfigFiscal = {
  crp: CRP_PADRAO,
  sala: null,
  incluirConvenios: false,
  lembretes: true,
  copiarAgenda: false,
  regime: 'pf',
  dependentes: 0,
  inssPlano: 'normal',
  issFixoAnual_centavos: null,
  proLabore_centavos: null,
  issAliquota: 0.05,
  contador_centavos: null,
};

const centavosOuNull = (v: unknown) => (typeof v === 'number' && v > 0 ? Math.round(v) : null);

export function obterFiscal(banco: Banco): ConfigFiscal {
  const v = valor<string>(
    banco,
    'SELECT valor FROM configuracoes WHERE chave = ? AND excluido_em IS NULL',
    [CHAVE_FISCAL],
  );
  if (!v) return { ...FISCAL_PADRAO, crp: { ...CRP_PADRAO } };
  try {
    const c = JSON.parse(v) as Partial<ConfigFiscal>;
    const crp: Partial<ConfigCrp> = c.crp ?? {};
    const sala = c.sala;
    return {
      crp: {
        ligado: crp.ligado !== false,
        valor_centavos: typeof crp.valor_centavos === 'number' ? crp.valor_centavos : null,
        parcelas: typeof crp.parcelas === 'number' ? crp.parcelas : 1,
        primeiro:
          typeof crp.primeiro === 'string' && /^\d{2}-\d{2}$/.test(crp.primeiro)
            ? crp.primeiro
            : CRP_PADRAO.primeiro,
      },
      sala:
        sala && ['hora', 'turno', 'mensal'].includes(sala.modo) && sala.valor_centavos > 0
          ? {
              modo: sala.modo,
              valor_centavos: Number(sala.valor_centavos),
              descricao: String(sala.descricao ?? ''),
            }
          : null,
      incluirConvenios: c.incluirConvenios === true,
      lembretes: c.lembretes !== false,
      copiarAgenda: c.copiarAgenda === true,
      regime: REGIMES.includes(c.regime as Regime) ? (c.regime as Regime) : 'pf',
      dependentes:
        typeof c.dependentes === 'number' && c.dependentes > 0
          ? Math.min(20, Math.floor(c.dependentes))
          : 0,
      inssPlano: (['normal', 'simplificado', 'nenhum'] as const).includes(c.inssPlano as PlanoInss)
        ? (c.inssPlano as PlanoInss)
        : 'normal',
      issFixoAnual_centavos: centavosOuNull(c.issFixoAnual_centavos),
      proLabore_centavos: centavosOuNull(c.proLabore_centavos),
      issAliquota:
        typeof c.issAliquota === 'number' && c.issAliquota >= 0.02 && c.issAliquota <= 0.05
          ? c.issAliquota
          : FISCAL_PADRAO.issAliquota,
      contador_centavos: centavosOuNull(c.contador_centavos),
    };
  } catch {
    return { ...FISCAL_PADRAO, crp: { ...CRP_PADRAO } };
  }
}

export function salvarFiscal(banco: Banco, c: ConfigFiscal, agora = new Date()) {
  const erros: Record<string, string> = {};
  if (!(c.crp.parcelas >= 1 && c.crp.parcelas <= 12)) erros.parcelas = 'De 1 a 12 parcelas.';
  if (!/^\d{2}-\d{2}$/.test(c.crp.primeiro)) erros.primeiro = 'Escolha a data do vencimento.';
  if (c.sala && !(c.sala.valor_centavos > 0)) erros.sala = 'Digite o valor da sala.';
  if (!REGIMES.includes(c.regime)) erros.regime = 'Escolha como você atende.';
  if (!(Number.isInteger(c.dependentes) && c.dependentes >= 0 && c.dependentes <= 20))
    erros.dependentes = 'De 0 a 20 dependentes.';
  if (!(c.issAliquota >= 0.02 && c.issAliquota <= 0.05))
    erros.issAliquota = 'O ISS vai de 2% a 5%.';
  if (Object.keys(erros).length) throw new ErroValidacao(erros);
  const iso = agora.toISOString();
  banco.run(
    `INSERT INTO configuracoes (id, criado_em, atualizado_em, chave, valor) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em,
       excluido_em = NULL`,
    [uuidv7(), iso, iso, CHAVE_FISCAL, JSON.stringify(c)],
  );
}

/** Tipos de atendimento que ficam fora do Carnê-Leão (os com cadastro: convênios e plataformas). */
export function tiposForaDoCarneLeao(banco: Banco, c: ConfigFiscal): Set<string> {
  return c.incluirConvenios
    ? new Set()
    : new Set(
        listarTipos(banco)
          .filter((t) => t.cadastro)
          .map((t) => t.id),
      );
}

// ─── Pacote do contador ──────────────────────────────────────────────────────────────────────

const reais = (c: number) =>
  (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const EXTENSAO: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

/** Nome de arquivo sem barras e caracteres que o Windows recusa. */
const limparNome = (t: string) =>
  t
    // biome-ignore lint/suspicious/noControlCharactersInRegex: é justamente o que se quer tirar.
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);

const texto = (s: string) => new TextEncoder().encode(s);

/**
 * O .zip para o contador: do mês (`mes` = `01`…`12`) ou do ano inteiro. Leva a planilha de
 * receitas (a mesma "contabilidade" do Financeiro, uma por mês), a de despesas (o livro-caixa), a
 * prévia do Carnê-Leão, a de formação e os comprovantes. Nenhum texto clínico.
 */
export function pacoteContador(
  banco: Banco,
  ano: string,
  mes?: string,
  agora = new Date(),
): { nome: string; bytes: Uint8Array } {
  const periodo = mes ? `${ano}-${mes}` : ano;
  const arquivos: ArquivoZip[] = [];
  const meses = mes ? [mes] : Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
  for (const m of meses) {
    const r = exportarPlanilha(banco, 'contabilidade', { ano, mes: m });
    if (r.linhas || mes)
      arquivos.push({ nome: `receitas/receitas ${ano}-${m}.csv`, bytes: texto(r.csv) });
  }

  const todas = listarDespesas(banco, ano);
  const doPeriodo = todas.filter((d) => d.data.startsWith(periodo)).reverse();
  const comprovantes = new Map<string, string>();
  for (const d of doPeriodo) {
    if (!d.comprovante_id) continue;
    const a = obterArquivo(banco, d.comprovante_id);
    if (!a) continue;
    const nome = `comprovantes/${d.data} ${limparNome(categoriaDe(d.categoria).nome)} ${reais(d.valor_centavos)}.${EXTENSAO[a.mime] ?? 'bin'}`;
    comprovantes.set(d.id, nome.slice('comprovantes/'.length));
    arquivos.push({ nome, bytes: a.bytes });
  }
  const linhas = doPeriodo.map((d) => [
    dataBr(d.data),
    categoriaDe(d.categoria).nome,
    d.descricao ?? '',
    reais(d.valor_centavos),
    textoRateio(d.rateio),
    d.dedutivel ? 'Sim' : 'Não',
    reais(valorDedutivel(d)),
    comprovantes.get(d.id) ?? '',
  ]);
  const totalDed = doPeriodo.reduce((t, d) => t + valorDedutivel(d), 0);
  const total = doPeriodo.reduce((t, d) => t + d.valor_centavos, 0);
  arquivos.push({
    nome: `despesas ${periodo}.csv`,
    bytes: texto(
      montarCsv(
        [
          'Data do pagamento',
          'Categoria',
          'Descrição',
          'Valor (R$)',
          'Parte do consultório',
          'Dedutível',
          'Livro-caixa (R$)',
          'Comprovante',
        ],
        [...linhas, [], ['Total', '', '', reais(total), '', '', reais(totalDed), '']],
      ),
    ),
  });

  // A prévia dos impostos (estimativa) com as mesmas contas da tela: o Carnê-Leão de quem atende
  // como pessoa física, ou os impostos da empresa de quem tem CNPJ.
  const config = obterFiscal(banco);
  if (config.regime === 'pf') {
    const receitas = receitasPorMes(listarPacientes(banco), tiposForaDoCarneLeao(banco, config));
    const previa = carneLeaoDoAno(ano, receitas, dedutivelPorMes(todas), {
      previdencia: previdenciaPorMes(todas),
      dependentes: config.dependentes,
    }).filter((m) => !mes || m.mes === periodo);
    arquivos.push({
      nome: `carne-leao ${periodo} (estimativa).csv`,
      bytes: texto(
        montarCsv(
          [
            'Mês',
            'Receitas de pessoa física (R$)',
            'Livro-caixa do mês (R$)',
            'Saldo de meses anteriores (R$)',
            'INSS pago (R$)',
            'Dependentes (R$)',
            'Dedução usada (R$)',
            'Base de cálculo (R$)',
            'Imposto pela tabela (R$)',
            'Redução da Lei 15.270 (R$)',
            'DARF 0190 estimado (R$)',
            'Vencimento',
          ],
          [
            ...previa.map((m) => [
              nomeDoMes(m.mes),
              reais(m.receita),
              reais(m.livroCaixa),
              reais(m.saldoAnterior),
              reais(m.previdencia),
              reais(m.dependentes),
              `${reais(m.deducao)}${m.simplificado ? ' (desconto simplificado)' : ''}`,
              reais(m.base),
              reais(m.imposto.pelaTabela),
              reais(m.imposto.reducao),
              reais(m.darf),
              dataBr(m.vencimento),
            ]),
            [],
            ['Estimativa feita pelo Psixia. Confira com seu contador antes de pagar.'],
          ],
        ),
      ),
    });
  } else {
    const receitas = receitasPorMes(listarPacientes(banco));
    const meses = mes
      ? [periodo]
      : Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, '0')}`);
    const linhas: string[][] = [];
    for (const m of meses) {
      const x = impostosDaEmpresa(
        config.regime,
        m,
        receitas.get(m) ?? 0,
        receita12Meses(receitas, m),
        parametrosEmpresa(config),
      );
      for (const l of x.linhas)
        linhas.push([nomeDoMes(m), reais(x.receita), l.rotulo, reais(l.valor), l.detalhe ?? '']);
      linhas.push([nomeDoMes(m), reais(x.receita), 'Total', reais(x.total), '']);
    }
    arquivos.push({
      nome: `impostos da empresa ${periodo} (estimativa).csv`,
      bytes: texto(
        montarCsv(
          ['Mês', 'Receita (R$)', 'Imposto', 'Valor (R$)', 'Detalhe'],
          [
            ...linhas,
            [],
            [
              `${NOME_REGIME[config.regime]}. Estimativa feita pelo Psixia: confira com seu contador.`,
            ],
          ],
        ),
      ),
    });
  }

  const formacoes = listarFormacoes(banco)
    .filter((f) => f.data.startsWith(periodo))
    .reverse();
  if (formacoes.length) {
    const certificados = new Map<string, string>();
    for (const f of formacoes) {
      if (!f.certificado_id) continue;
      const a = obterArquivo(banco, f.certificado_id);
      if (!a) continue;
      const nome = `${f.data} ${limparNome(f.titulo)}.${EXTENSAO[a.mime] ?? 'bin'}`;
      certificados.set(f.id, nome);
      arquivos.push({ nome: `certificados/${nome}`, bytes: a.bytes });
    }
    arquivos.push({
      nome: `formacao ${periodo}.csv`,
      bytes: texto(
        montarCsv(
          [
            'Data',
            'Tipo',
            'O quê',
            'Supervisora ou instituição',
            'Horas',
            'Valor (R$)',
            'Certificado',
          ],
          formacoes.map((f) => [
            dataBr(f.data),
            TIPOS_FORMACAO.find((t) => t.id === f.tipo)?.nome ?? f.tipo,
            f.titulo,
            f.instituicao ?? '',
            f.horas === null ? '' : String(f.horas).replace('.', ','),
            f.valor_centavos === null ? '' : reais(f.valor_centavos),
            certificados.get(f.id) ?? '',
          ]),
        ),
      ),
    });
  }

  arquivos.push({
    nome: 'LEIA-ME.txt',
    bytes: texto(
      [
        `Pacote do contador: ${mes ? nomeDoMes(periodo) : `ano de ${ano}`}`,
        `Gerado pelo Psixia em ${dataBr(agora.toISOString().slice(0, 10))}.`,
        '',
        '- receitas: as sessões de cada mês, com o CPF do paciente e a situação do pagamento.',
        '- despesas: o livro-caixa, com a parte do consultório e o que é dedutível.',
        '- carne-leao: a prévia do imposto mês a mês. É uma ESTIMATIVA.',
        '- comprovantes e certificados: as fotos e PDFs guardados no app.',
        '',
        `Total de despesas no período: ${formatarReais(total)}; dedutível: ${formatarReais(totalDed)}.`,
      ].join('\r\n'),
    ),
  });
  return { nome: `Psixia contador ${periodo}.zip`, bytes: montarZip(arquivos, agora) };
}
