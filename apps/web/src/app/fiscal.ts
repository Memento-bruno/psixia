// Os pagamentos de um mês, para o Receita Saúde (pessoa física) e para a NFS-e (PJ). Grupo fiscal,
// 06/11. Tudo puro: recebe os pacientes da lista e devolve o que a tela mostra.
//
// Um PAGAMENTO é o que gera um recibo: as sessões de um paciente pagas no mesmo dia (um Pix de 4
// sessões = um recibo), ou uma parcela de pacote. A data é a do pagamento (`pago_em`); as sessões
// antigas, de antes dessa data existir, usam a data da própria sessão (e a tela avisa).
import {
  codigoPix,
  cpfValido,
  dataBr,
  digitos,
  formatarCpf,
  type ProfissionalReceitaSaude,
  problemasProfissional,
  problemasRecibo,
  type RecebedorPix,
  type ReciboReceitaSaude,
  situacaoFinanceira,
} from '@psixia/core';
import type { PacienteLista, SessaoResumo } from '../banco/consultas';
import type { IdsPagamento } from '../banco/fiscal';
import type { ParcelaResumo } from '../banco/pacotes';

export type Pagamento = {
  /** Única no mês: `s:<paciente>:<data>` ou `p:<parcela>`. */
  chave: string;
  paciente: PacienteLista;
  /** `AAAA-MM-DD`. */
  data: string;
  /** A data veio da sessão (pagamento marcado antes de o app guardar o dia do pagamento). */
  dataDaSessao: boolean;
  valorCentavos: number;
  sessoes: SessaoResumo[];
  parcela: ParcelaResumo | null;
  descricao: string;
  /** Quando foi lançado no Receita Saúde (todas as partes lançadas), ou `null`. */
  lancadoEm: string | null;
  /** A NFS-e emitida (todas as partes com número), ou `null` = falta emitir. */
  nfse: NfseEmitida | null;
  ids: IdsPagamento;
};

export type NfseEmitida = { numero: string; em: string | null };

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** "Sessão de psicologia em 03/11/2026" ou "Sessões de psicologia em 03/11 e 10/11/2026". */
export function descricaoSessoes(datas: readonly string[]): string {
  const d = [...datas].sort();
  if (d.length === 0) return 'Atendimento psicológico';
  if (d.length === 1) return `Sessão de psicologia em ${dataBr(d[0] as string)}`;
  const ultima = d.at(-1) as string;
  const mesmoAno = d.every((x) => x.slice(0, 4) === ultima.slice(0, 4));
  const curtas = d.slice(0, -1).map((x) => (mesmoAno ? ddmm(x) : dataBr(x)));
  return `Sessões de psicologia em ${curtas.join(', ')} e ${dataBr(ultima)}`;
}

export function descricaoParcela(p: ParcelaResumo): string {
  return p.de > 1
    ? `${p.pacote_nome} de psicologia, parcela ${p.numero} de ${p.de}`
    : `${p.pacote_nome} de psicologia`;
}

/** O dia do pagamento de uma sessão paga: o gravado, ou o da sessão. */
const diaPago = (s: SessaoResumo) => s.pago_em ?? s.data;

/**
 * Os pagamentos com data no mês (`2026-10`), por data e nome. Sessões que consomem pacote não
 * entram (o dinheiro delas é a parcela), nem sessões pagas com valor zero.
 */
export function pagamentosDoMes(pacientes: readonly PacienteLista[], mes: string): Pagamento[] {
  const r: Pagamento[] = [];
  for (const p of pacientes) {
    const grupos = new Map<string, SessaoResumo[]>();
    for (const s of p.sessoes) {
      if (situacaoFinanceira(s) !== 'recebido') continue;
      const dia = diaPago(s);
      if (!dia?.startsWith(mes) || !(s.valor_centavos ?? 0)) continue;
      const g = grupos.get(dia);
      if (g) g.push(s);
      else grupos.set(dia, [s]);
    }
    for (const [dia, ss] of grupos) {
      const lancados = ss.map((s) => s.receita_saude_em ?? null);
      const notas = ss.map((s) => s.nfse_numero ?? null);
      r.push({
        chave: `s:${p.id}:${dia}`,
        paciente: p,
        data: dia,
        dataDaSessao: ss.some((s) => !s.pago_em),
        valorCentavos: ss.reduce((t, s) => t + (s.valor_centavos ?? 0), 0),
        sessoes: ss,
        parcela: null,
        descricao: descricaoSessoes(ss.map((s) => s.data ?? dia)),
        lancadoEm: lancados.every(Boolean) ? (lancados.sort()[0] ?? null) : null,
        nfse: notas.every(Boolean)
          ? { numero: notas[0] as string, em: ss[0]?.nfse_em ?? null }
          : null,
        ids: { sessoes: ss.map((s) => s.id), parcelas: [] },
      });
    }
    for (const x of p.parcelas ?? []) {
      if (!x.paga) continue;
      const dia = x.pago_em ?? x.vencimento;
      if (!dia.startsWith(mes)) continue;
      r.push({
        chave: `p:${x.id}`,
        paciente: p,
        data: dia,
        dataDaSessao: false,
        valorCentavos: x.valor_centavos,
        sessoes: [],
        parcela: x,
        descricao: descricaoParcela(x),
        lancadoEm: x.receita_saude_em,
        nfse: x.nfse_numero ? { numero: x.nfse_numero, em: x.nfse_em ?? null } : null,
        ids: { sessoes: [], parcelas: [x.id] },
      });
    }
  }
  return r.sort(
    (a, b) =>
      a.data.localeCompare(b.data) || a.paciente.nome.localeCompare(b.paciente.nome, 'pt-BR'),
  );
}

/** O CPF de quem paga, quando é outra pessoa (o responsável). */
export function cpfPagador(p: PacienteLista): string | null {
  const c = p.pagador_cpf ? digitos(p.pagador_cpf) : '';
  return c && c !== digitos(p.cpf ?? '') ? c : null;
}

export function reciboDe(pg: Pagamento): ReciboReceitaSaude {
  return {
    dataPagamento: pg.data,
    valorCentavos: pg.valorCentavos,
    descricao: pg.descricao,
    cpfPagador: cpfPagador(pg.paciente),
    cpfBeneficiario: pg.paciente.cpf ? digitos(pg.paciente.cpf) : null,
  };
}

export type ConferenciaReceitaSaude = {
  /** Problemas da profissional (CPF, CRP): sem resolver, nenhum arquivo sai. */
  profissional: string[];
  /** Cada pagamento com o que falta corrigir (vazio = pronto). */
  pagamentos: { pagamento: Pagamento; problemas: string[] }[];
  prontos: number;
  comProblema: number;
};

/** Confere tudo antes de gerar o arquivo. `soPendentes`: deixa de fora os já lançados. */
export function conferirReceitaSaude(
  pagamentos: readonly Pagamento[],
  profissional: ProfissionalReceitaSaude,
): ConferenciaReceitaSaude {
  const lista = pagamentos.map((pagamento) => ({
    pagamento,
    problemas: problemasRecibo(reciboDe(pagamento)),
  }));
  return {
    profissional: problemasProfissional(profissional),
    pagamentos: lista,
    prontos: lista.filter((l) => l.problemas.length === 0).length,
    comProblema: lista.filter((l) => l.problemas.length > 0).length,
  };
}

// ─── NFS-e (Emissor Nacional) ─────────────────────────────────────────────────────────────────

export const EMISSOR_NACIONAL = 'https://www.nfse.gov.br/EmissorNacional';

/**
 * Item 4.16 da lista de serviços da LC 116/2003 ("Psicologia e psicanálise"); no Emissor Nacional,
 * o código de tributação nacional 04.16.01. A confirmar com o contador e a prefeitura.
 */
export const CODIGO_SERVICO_SUGERIDO = '04.16.01 - Psicologia e psicanálise';

export type CampoNfse = { rotulo: string; valor: string };

/** Os dados de um pagamento na ordem em que o Emissor Nacional pede, prontos para copiar. */
export function dadosNfse(pg: Pagamento): CampoNfse[] {
  const p = pg.paciente;
  const pagador = cpfPagador(p);
  const tomadorNome = pagador ? (p.pagador_nome ?? '') : p.nome;
  const tomadorCpf = pagador ?? (p.cpf ? digitos(p.cpf) : '');
  const descricao = pagador
    ? `${pg.descricao}. Paciente: ${p.nome}${p.cpf && cpfValido(p.cpf) ? `, CPF ${formatarCpf(p.cpf)}` : ''}.`
    : `${pg.descricao}.`;
  return [
    { rotulo: 'Tomador (nome)', valor: tomadorNome },
    { rotulo: 'CPF do tomador', valor: tomadorCpf ? formatarCpf(tomadorCpf) : '' },
    { rotulo: 'Valor do serviço', valor: (pg.valorCentavos / 100).toFixed(2).replace('.', ',') },
    { rotulo: 'Data da competência', valor: dataBr(pg.data) },
    { rotulo: 'Descrição do serviço', valor: descricao },
    { rotulo: 'Código do serviço (a confirmar)', valor: CODIGO_SERVICO_SUGERIDO },
  ];
}

// ─── NFS-e: primeira vez, tomadores e o que falta emitir (grupo meet-nfse, 06/11) ─────────────

export type FiltroNfse = 'falta' | 'emitidas' | 'todas';

export function filtrarNfse(pagamentos: readonly Pagamento[], filtro: FiltroNfse): Pagamento[] {
  if (filtro === 'todas') return [...pagamentos];
  return pagamentos.filter((p) => (filtro === 'falta' ? !p.nfse : !!p.nfse));
}

export type ContagemNfse = {
  total: number;
  emitidas: number;
  falta: number;
  faltaCentavos: number;
};

export function contarNfse(pagamentos: readonly Pagamento[]): ContagemNfse {
  const falta = pagamentos.filter((p) => !p.nfse);
  return {
    total: pagamentos.length,
    emitidas: pagamentos.length - falta.length,
    falta: falta.length,
    faltaCentavos: falta.reduce((t, p) => t + p.valorCentavos, 0),
  };
}

/**
 * O "serviço favorito" para cadastrar uma vez no Emissor Nacional: assim cada nota só pede o
 * tomador, o valor e a data. Os códigos são sugestão: confirmar com o contador e a prefeitura.
 */
export function servicoFavoritoNfse(): CampoNfse[] {
  return [
    { rotulo: 'Nome do favorito', valor: 'Sessão de psicologia' },
    { rotulo: 'Código de tributação nacional', valor: CODIGO_SERVICO_SUGERIDO },
    { rotulo: 'Descrição do serviço', valor: 'Atendimento psicológico (sessão de psicologia).' },
  ];
}

export type TomadorNfse = {
  chave: string;
  nome: string;
  cpf: string;
  email: string;
  paciente: string;
};

/**
 * Quem recebe as notas do mês (o paciente, ou quem paga por ele), um por CPF, para cadastrar como
 * cliente no Emissor Nacional. Sem CPF no cadastro, o CPF vem vazio (a tela avisa).
 */
export function tomadoresNfse(pagamentos: readonly Pagamento[]): TomadorNfse[] {
  const vistos = new Map<string, TomadorNfse>();
  for (const pg of pagamentos) {
    const p = pg.paciente;
    const pagador = cpfPagador(p);
    const cpf = pagador ?? (p.cpf ? digitos(p.cpf) : '');
    const chave = cpf || `p:${p.id}`;
    if (vistos.has(chave)) continue;
    vistos.set(chave, {
      chave,
      nome: pagador ? (p.pagador_nome ?? '') : p.nome,
      cpf: cpf ? formatarCpf(cpf) : '',
      email: pagador ? '' : (p.email ?? ''),
      paciente: p.nome,
    });
  }
  return [...vistos.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

// ─── Pix da cobrança ──────────────────────────────────────────────────────────────────────────

/** O Pix copia e cola de um valor (ou sem valor), ou `null` sem Pix configurado. */
export function pixDaCobranca(
  recebedor: RecebedorPix | null,
  centavos: number | null,
  txid?: string,
): string | null {
  if (!recebedor) return null;
  try {
    return codigoPix(recebedor, {
      valorCentavos: centavos && centavos > 0 ? centavos : null,
      txid: txid ?? null,
    });
  } catch {
    return null;
  }
}
