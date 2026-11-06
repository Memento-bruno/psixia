// Custo de aquisição de cliente (pedido do Bruno, 28/10): o que a psicóloga paga aos convênios e às
// plataformas para receber pacientes. Duas partes:
// - a mensalidade de cada convênio, em cada mês entre o início e o fim dele;
// - o desconto sobre cada sessão faturada (paga ou a receber) de paciente ligado ao convênio, quando
//   a sessão cai entre o início e o fim do convênio.
// O faturado continua o valor cheio das sessões; o custo sai dele e dá o líquido.
import { situacaoFinanceira } from '@psixia/core';
import type { PacienteLista, SessaoResumo } from '../banco/consultas';
import type { DadosConvenio } from '../banco/convenios';
import { jaAconteceu, somarMeses } from './analises';

export type ConvenioCusto = Pick<
  DadosConvenio,
  'nome' | 'tipo' | 'mensalidade_centavos' | 'desconto_percentual' | 'inicio' | 'fim'
> & { id: string };

export type CustoConvenio = {
  id: string;
  nome: string;
  tipo: string;
  mensalidadesCentavos: number;
  descontosCentavos: number;
  /** Mensalidades + descontos. */
  custoCentavos: number;
  /** Faturado das sessões dos pacientes do convênio no período. */
  faturadoCentavos: number;
  sessoes: number;
  /** Pacientes do convênio com sessão faturada no período. */
  pacientes: number;
  /** Pacientes cuja primeira sessão (de todos os tempos) caiu no período. */
  novos: number;
};

export type CustoAquisicao = {
  mensalidadesCentavos: number;
  descontosCentavos: number;
  custoCentavos: number;
  porConvenio: CustoConvenio[];
};

const faturada = (s: SessaoResumo) => {
  const sit = situacaoFinanceira(s);
  return sit === 'recebido' || sit === 'a_receber';
};

/**
 * O convênio de uma sessão: o escolhido nela (pedido do Bruno, 29/10) ou, nas sessões sem escolha
 * (as futuras e as que ainda não foram carimbadas), o do paciente. Ao mudar o tipo ou o convênio do
 * paciente, as sessões já feitas sem escolha recebem a origem anterior (banco/pacientes.ts), então
 * mudar o paciente não reescreve o passado. Particular escolhido na sessão = nenhum.
 */
export const convenioDaSessao = (p: PacienteLista, s: SessaoResumo): string | null =>
  s.tipo ? (s.convenio_id ?? null) : (p.convenio_id ?? null);

/** O convênio vale nesta data (`AAAA-MM-DD`)? */
export const vigente = (c: ConvenioCusto, data: string) =>
  data >= c.inicio && (!c.fim || data <= c.fim);

/** Desconto do convênio sobre uma sessão, em centavos (0 fora da vigência ou sem desconto). */
export function descontoDaSessao(c: ConvenioCusto, s: SessaoResumo): number {
  if (!c.desconto_percentual || !s.data || !s.valor_centavos) return 0;
  if (!vigente(c, s.data) || !faturada(s)) return 0;
  return Math.round((s.valor_centavos * c.desconto_percentual) / 100);
}

/** Os meses (`AAAA-MM`) em que a mensalidade do convênio é paga, até o mês de hoje. */
export function mesesDaMensalidade(c: ConvenioCusto, hoje: string): string[] {
  if (!c.mensalidade_centavos) return [];
  const ultimo = (c.fim && c.fim < hoje ? c.fim : hoje).slice(0, 7);
  const r: string[] = [];
  for (let k = c.inicio.slice(0, 7); k <= ultimo; k = somarMeses(`${k}-01`, 1).slice(0, 7))
    r.push(k);
  return r;
}

/**
 * O custo de aquisição num período. `noPeriodo` escolhe as sessões pela data; a mensalidade de um
 * mês entra quando o dia 1 do mês está no período.
 */
export function custoAquisicao(
  pacientes: readonly PacienteLista[],
  convenios: readonly ConvenioCusto[],
  noPeriodo: (data: string | null) => boolean,
  hoje: string,
  pacienteId: string | null = null,
): CustoAquisicao {
  const porId = new Map<string, CustoConvenio>();
  for (const c of convenios) {
    // Com um paciente só no filtro, a mensalidade (que é do consultório) não entra.
    const mensalidades = pacienteId
      ? 0
      : mesesDaMensalidade(c, hoje).filter((k) => noPeriodo(`${k}-01`)).length *
        (c.mensalidade_centavos ?? 0);
    porId.set(c.id, {
      id: c.id,
      nome: c.nome,
      tipo: c.tipo,
      mensalidadesCentavos: mensalidades,
      descontosCentavos: 0,
      custoCentavos: mensalidades,
      faturadoCentavos: 0,
      sessoes: 0,
      pacientes: 0,
      novos: 0,
    });
  }
  const conv = new Map(convenios.map((c) => [c.id, c]));
  for (const p of pacientes) {
    if (pacienteId && p.id !== pacienteId) continue;
    const atendidoPor = new Set<CustoConvenio>();
    let primeira: SessaoResumo | null = null;
    for (const s of p.sessoes) {
      if (s.data && jaAconteceu(s.data, hoje) && (!primeira?.data || s.data < primeira.data))
        primeira = s;
      if (!jaAconteceu(s.data, hoje) || !noPeriodo(s.data) || !faturada(s)) continue;
      const id = convenioDaSessao(p, s);
      const c = id ? conv.get(id) : undefined;
      const linha = c ? porId.get(c.id) : undefined;
      if (!c || !linha) continue;
      atendidoPor.add(linha);
      linha.sessoes++;
      linha.faturadoCentavos += s.valor_centavos ?? 0;
      const d = descontoDaSessao(c, s);
      linha.descontosCentavos += d;
      linha.custoCentavos += d;
    }
    for (const linha of atendidoPor) linha.pacientes++;
    // Paciente novo conta para o convênio por onde veio a primeira sessão dele.
    if (primeira && noPeriodo(primeira.data)) {
      const id = convenioDaSessao(p, primeira);
      const linha = id ? porId.get(id) : undefined;
      if (linha) linha.novos++;
    }
  }
  const porConvenio = [...porId.values()].sort(
    (a, b) => b.custoCentavos - a.custoCentavos || a.nome.localeCompare(b.nome, 'pt-BR'),
  );
  const mensalidadesCentavos = porConvenio.reduce((t, c) => t + c.mensalidadesCentavos, 0);
  const descontosCentavos = porConvenio.reduce((t, c) => t + c.descontosCentavos, 0);
  return {
    mensalidadesCentavos,
    descontosCentavos,
    custoCentavos: mensalidadesCentavos + descontosCentavos,
    porConvenio,
  };
}

/** Custo de cada mês (`AAAA-MM`), do consultório inteiro. */
export function custoPorMes(
  pacientes: readonly PacienteLista[],
  convenios: readonly ConvenioCusto[],
  hoje: string,
): Map<string, { mensalidadesCentavos: number; descontosCentavos: number }> {
  const r = new Map<string, { mensalidadesCentavos: number; descontosCentavos: number }>();
  const mes = (k: string) => {
    let m = r.get(k);
    if (!m) {
      m = { mensalidadesCentavos: 0, descontosCentavos: 0 };
      r.set(k, m);
    }
    return m;
  };
  for (const c of convenios)
    for (const k of mesesDaMensalidade(c, hoje))
      mes(k).mensalidadesCentavos += c.mensalidade_centavos ?? 0;
  const conv = new Map(convenios.map((c) => [c.id, c]));
  for (const p of pacientes)
    for (const s of p.sessoes) {
      if (!jaAconteceu(s.data, hoje)) continue;
      const id = convenioDaSessao(p, s);
      const c = id ? conv.get(id) : undefined;
      const d = c ? descontoDaSessao(c, s) : 0;
      if (d && s.data) mes(s.data.slice(0, 7)).descontosCentavos += d;
    }
  return r;
}

/** Os três números do custo, para somar aos indicadores do período. */
export const custoDoPeriodo = (c: CustoAquisicao) => ({
  custo: c.custoCentavos,
  mensalidades: c.mensalidadesCentavos,
  descontos: c.descontosCentavos,
});
