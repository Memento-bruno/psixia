// Calendário de obrigações da psicóloga autônoma (grupo B, 06/11/2026): o DARF do Carnê-Leão todo
// mês, a anuidade do CRP, a declaração do IRPF e o fim de fevereiro para os recibos atrasados do ano
// anterior. São lembretes calculados aqui mesmo, a partir da data e da configuração: nada é buscado
// de fora e nada fica consultando de tempos em tempos (ADR 0024). As datas são estimativas: o último
// dia útil considera os feriados nacionais e os dias sem banco (Carnaval, 31/12).

// Com CNPJ (10/12/2026), no lugar do DARF do Carnê-Leão e dos recibos do Receita Saúde: o DAS e a
// DEFIS do Simples, ou PIS/Cofins e o IRPJ/CSLL trimestral do Lucro Presumido, e o INSS e o IR do
// pró-labore (DCTFWeb) nos dois.

export type TipoObrigacao = 'darf' | 'crp' | 'irpf' | 'recibos' | 'das' | 'empresa';

/** Como a psicóloga atende (o mesmo `Regime` de app/despesas.ts). */
type RegimeObrigacoes = 'pf' | 'simples' | 'presumido';

export type Obrigacao = {
  /** Único e estável (`darf:2026-10`, `crp:2026:2`…): marca o lembrete visto e o evento na agenda. */
  id: string;
  tipo: TipoObrigacao;
  /** `AAAA-MM-DD`. */
  data: string;
  titulo: string;
  detalhe: string;
};

export type ConfigCrp = {
  /** Lembrar da anuidade do CRP. */
  ligado: boolean;
  /** Valor da anuidade (o total, de todas as parcelas). */
  valor_centavos: number | null;
  /** 1 = cota única. A maioria dos conselhos parcela até junho. */
  parcelas: number;
  /** `MM-DD` do primeiro vencimento; as outras parcelas vencem no mesmo dia dos meses seguintes. */
  primeiro: string;
};

export const CRP_PADRAO: ConfigCrp = {
  ligado: true,
  valor_centavos: null,
  parcelas: 1,
  primeiro: '03-31',
};

const MESES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];
export const nomeDoMes = (mes: string) =>
  `${MESES[Number(mes.slice(5, 7)) - 1] ?? mes} de ${mes.slice(0, 4)}`;

const dd = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getUTCFullYear()}-${dd(d.getUTCMonth() + 1)}-${dd(d.getUTCDate())}`;
const utc = (a: number, m: number, d: number) => new Date(Date.UTC(a, m - 1, d));

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
export function pascoa(ano: number): string {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(utc(ano, mes, dia));
}

const somar = (d: string, dias: number) => {
  const x = utc(Number(d.slice(0, 4)), Number(d.slice(5, 7)), Number(d.slice(8, 10)));
  x.setUTCDate(x.getUTCDate() + dias);
  return iso(x);
};

/** Dias sem expediente bancário no ano: feriados nacionais, Carnaval, Corpus Christi e 31/12. */
export function diasSemBanco(ano: number): Set<string> {
  const p = pascoa(ano);
  const fixos = [
    '01-01',
    '04-21',
    '05-01',
    '09-07',
    '10-12',
    '11-02',
    '11-15',
    '11-20',
    '12-25',
    '12-31',
  ];
  return new Set([
    ...fixos.map((f) => `${ano}-${f}`),
    somar(p, -48), // segunda de Carnaval
    somar(p, -47), // terça de Carnaval
    somar(p, -2), // Sexta-feira Santa
    somar(p, 60), // Corpus Christi
  ]);
}

export function diaUtil(d: string): boolean {
  const semana = utc(
    Number(d.slice(0, 4)),
    Number(d.slice(5, 7)),
    Number(d.slice(8, 10)),
  ).getUTCDay();
  return semana !== 0 && semana !== 6 && !diasSemBanco(Number(d.slice(0, 4))).has(d);
}

/** Último dia útil do mês `AAAA-MM`. */
export function ultimoDiaUtil(mes: string): string {
  const a = Number(mes.slice(0, 4));
  const m = Number(mes.slice(5, 7));
  let d = iso(utc(a, m + 1, 0));
  while (!diaUtil(d)) d = somar(d, -1);
  return d;
}

/** O dia `dia` do mês ou, se não for útil, o próximo dia útil (DAS do Simples). */
export function diaOuProximoUtil(mes: string, dia: number): string {
  let d = `${mes}-${dd(dia)}`;
  while (!diaUtil(d)) d = somar(d, 1);
  return d;
}

/** O dia `dia` do mês ou, se não for útil, o dia útil anterior (DCTFWeb, PIS/Cofins). */
export function diaOuUtilAntes(mes: string, dia: number): string {
  let d = `${mes}-${dd(dia)}`;
  while (!diaUtil(d)) d = somar(d, -1);
  return d;
}

const mesAntes = (mes: string) => {
  const a = Number(mes.slice(0, 4));
  const m = Number(mes.slice(5, 7));
  return m === 1 ? `${a - 1}-12` : `${a}-${dd(m - 1)}`;
};

const ultimoDia = (a: number, m: number) => iso(utc(a, m + 1, 0));

/** Os vencimentos da anuidade do CRP no ano. */
export function parcelasCrp(ano: number, crp: ConfigCrp): { data: string; parcela: number }[] {
  const mes0 = Math.min(12, Math.max(1, Number(crp.primeiro.slice(0, 2)) || 3));
  const dia = Math.min(31, Math.max(1, Number(crp.primeiro.slice(3, 5)) || 31));
  const n = Math.min(12 - mes0 + 1, Math.max(1, Math.round(crp.parcelas) || 1));
  return Array.from({ length: n }, (_, i) => {
    const m = mes0 + i;
    const fim = Number(ultimoDia(ano, m).slice(8, 10));
    return { data: `${ano}-${dd(m)}-${dd(Math.min(dia, fim))}`, parcela: i + 1 };
  });
}

const reais = (c: number) =>
  (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/**
 * As obrigações com data entre `de` e `ate` (inclusive), em ordem. `darf`: o valor estimado de cada
 * DARF pelo mês de referência (`AAAA-MM` → centavos), quando a tela já calculou.
 */
export function obrigacoesEntre(
  de: string,
  ate: string,
  crp: ConfigCrp = CRP_PADRAO,
  darf: ReadonlyMap<string, number> = new Map(),
  regime: RegimeObrigacoes = 'pf',
): Obrigacao[] {
  const r: Obrigacao[] = [];
  const anoDe = Number(de.slice(0, 4));
  const anoAte = Number(ate.slice(0, 4));
  for (let ano = anoDe; ano <= anoAte; ano++) {
    if (regime !== 'pf') {
      obrigacoesDaEmpresa(ano, regime, r);
    }
    for (let m = 1; m <= 12 && regime === 'pf'; m++) {
      const mes = `${ano}-${dd(m)}`;
      const ref = mesAntes(mes);
      const valor = darf.get(ref);
      r.push({
        id: `darf:${ref}`,
        tipo: 'darf',
        data: ultimoDiaUtil(mes),
        titulo: `DARF do Carnê-Leão de ${nomeDoMes(ref)}`,
        detalhe:
          valor === undefined
            ? 'Código 0190, sobre o que recebeu de pessoa física no mês.'
            : valor > 0
              ? `Estimativa: ${reais(valor)} (código 0190).`
              : 'Pela estimativa, nada a pagar neste mês.',
      });
    }
    if (regime === 'pf')
      r.push({
        id: `recibos:${ano}`,
        tipo: 'recibos',
        data: ultimoDia(ano, 2),
        titulo: `Recibos atrasados de ${ano - 1}`,
        detalhe: `Fim do prazo para emitir no Receita Saúde os recibos de ${ano - 1} que ficaram para trás.`,
      });
    r.push({
      id: `irpf:${ano}`,
      tipo: 'irpf',
      data: ultimoDiaUtil(`${ano}-05`),
      titulo: `Declaração do IRPF ${ano}`,
      detalhe: 'Último dia para entregar a declaração e pagar a quota única ou a primeira quota.',
    });
    if (crp.ligado) {
      const ps = parcelasCrp(ano, crp);
      for (const p of ps)
        r.push({
          id: `crp:${ano}:${p.parcela}`,
          tipo: 'crp',
          data: p.data,
          titulo:
            ps.length === 1
              ? `Anuidade do CRP ${ano}`
              : `Anuidade do CRP ${ano} (parcela ${p.parcela} de ${ps.length})`,
          detalhe: crp.valor_centavos
            ? `${reais(Math.round(crp.valor_centavos / ps.length))}${ps.length === 1 ? ', cota única' : ' nesta parcela'}.`
            : 'Confira o boleto no site do seu Conselho Regional.',
        });
    }
  }
  return r
    .filter((o) => o.data >= de && o.data <= ate)
    .sort((a, b) => a.data.localeCompare(b.data));
}

/** Os vencimentos do ano de quem atende com CNPJ (datas de pagamento em `ano`). */
function obrigacoesDaEmpresa(ano: number, regime: 'simples' | 'presumido', r: Obrigacao[]) {
  for (let m = 1; m <= 12; m++) {
    const mes = `${ano}-${dd(m)}`;
    const ref = mesAntes(mes);
    if (regime === 'simples')
      r.push({
        id: `das:${ref}`,
        tipo: 'das',
        data: diaOuProximoUtil(mes, 20),
        titulo: `DAS do Simples de ${nomeDoMes(ref)}`,
        detalhe: 'Sobre a receita da empresa no mês. Sai no PGDAS-D, no portal do Simples.',
      });
    r.push({
      id: `prolabore:${ref}`,
      tipo: 'empresa',
      data: diaOuUtilAntes(mes, 20),
      titulo: `INSS e IR do pró-labore de ${nomeDoMes(ref)}`,
      detalhe: 'A guia da DCTFWeb, sobre o pró-labore pago no mês.',
    });
    if (regime === 'presumido' && ref < '2027-01')
      r.push({
        id: `piscofins:${ref}`,
        tipo: 'empresa',
        data: diaOuUtilAntes(mes, 25),
        titulo: `PIS e Cofins de ${nomeDoMes(ref)}`,
        detalhe: 'Sobre a receita da empresa no mês (3,65%). Desde 2027, a CBS entra no lugar.',
      });
    if (regime === 'presumido' && [1, 4, 7, 10].includes(m)) {
      const tri = m === 1 ? 4 : (m - 1) / 3;
      const anoTri = m === 1 ? ano - 1 : ano;
      r.push({
        id: `irpj:${anoTri}-T${tri}`,
        tipo: 'empresa',
        data: ultimoDiaUtil(mes),
        titulo: `IRPJ e CSLL do ${tri}º trimestre de ${anoTri}`,
        detalhe: 'Cota única ou primeira de três cotas, sobre o lucro presumido do trimestre.',
      });
    }
  }
  if (regime === 'simples')
    r.push({
      id: `defis:${ano}`,
      tipo: 'das',
      data: `${ano}-03-31`,
      titulo: `DEFIS ${ano}`,
      detalhe: `A declaração anual do Simples sobre ${ano - 1}, no portal do Simples.`,
    });
}

/** Quantos dias faltam de `hoje` até `data` (negativo: já passou). */
export function diasAte(hoje: string, data: string): number {
  const a = utc(Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7)), Number(hoje.slice(8, 10)));
  const b = utc(Number(data.slice(0, 4)), Number(data.slice(5, 7)), Number(data.slice(8, 10)));
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

export function quandoVence(hoje: string, data: string): string {
  const n = diasAte(hoje, data);
  if (n === 0) return 'vence hoje';
  if (n === 1) return 'vence amanhã';
  if (n < 0) return n === -1 ? 'venceu ontem' : `venceu há ${-n} dias`;
  return `vence em ${n} dias`;
}

/** A marca dos lembretes na agenda de fora, no lugar do id da sessão. */
export const PREFIXO_LEMBRETE = 'psixia-lembrete:';

/**
 * Os lembretes como eventos da agenda "Psixia" do Google ou do Outlook: um evento curto às 9h do
 * dia. Só o título e a explicação, nunca valores em reais (a agenda de fora não é cifrada).
 */
export function eventosDeLembretes(
  de: string,
  ate: string,
  crp: ConfigCrp,
  regime: RegimeObrigacoes = 'pf',
): { sessaoId: string; inicio: string; fim: string; titulo: string; descricao: string }[] {
  return obrigacoesEntre(de, ate, { ...crp, valor_centavos: null }, new Map(), regime).map((o) => ({
    sessaoId: `${PREFIXO_LEMBRETE}${o.id}`,
    inicio: `${o.data}T09:00`,
    fim: `${o.data}T09:15`,
    titulo: o.titulo,
    descricao: `${o.detalhe} Lembrete do Psixia.`,
  }));
}
