// Financeiro do consultório. Redesign (2026-10-23, pedido do Bruno): os números do ano numa linha,
// comparados com o ano anterior até o mesmo dia; receita mês a mês contra o ano anterior; há quanto
// tempo o dinheiro está em aberto; quem deve; quem mais fatura; e a tabela mês a mês. Cada caixa
// baixa a sua planilha. As contas são as mesmas da ficha e da lista (packages/core/src/financeiro.ts).
// 30/10 (pedido do Bruno): gráficos novos (acumulado no ano, faltas em dinheiro, dia da semana e
// tipo de paciente), "Quem está devendo" numa caixa menor e a planilha da contabilidade em cada
// linha da tabela mês a mês.
// 02/11 (pedido do Bruno): tocar num mês da tabela abre o detalhe dele (telas/FinanceiroMes.tsx).
import { formatarReais, hojeLocal, situacaoFinanceira } from '@psixia/core';
import { estiloBotao } from '@psixia/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import { AlertTriangle, ChevronRight, FileSpreadsheet, Receipt, ReceiptText } from 'lucide-react';
import { type CSSProperties, type ReactNode, useMemo, useState } from 'react';
import {
  acumuladoNoAno,
  comparacao,
  concentracao,
  DIAS_SEMANA,
  dividas,
  faltasPorMes,
  faturadoPorDiaDaSemana,
  faturadoPorTipo,
  historicoMensal,
  type Indicadores,
  indicadores,
  mesCorrenteSomado,
  noIntervalo,
  variacao,
} from '../app/analises';
import { agendaDoConsultorio, preverReceita } from '../app/capacidade';
import { custoAquisicao, custoPorMes } from '../app/custoAquisicao';
import { MESES } from '../app/painel';
import { usePix } from '../app/pix';
import { useSessao } from '../app/sessao';
import { useTelaMedia } from '../app/telaLarga';
import { useAnimarAoVer } from './animarAoVer';
import {
  baixarMensal,
  baixarTabela,
  Cartao,
  celulaReais,
  celulaTaxa,
  type Delta,
  Destaque,
  Numero,
  porcento,
  reais,
  reaisCurtos,
  textoDelta,
} from './Blocos';
import { BotaoPix } from './Copiar';
import {
  BarrasDeitadas,
  ColunasPares,
  GraficoMensal,
  Legenda,
  marcaBarra,
  marcaLinha,
} from './GraficosPainel';
import { baixarPlanilha } from './Planilhas';

const dataBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export function TelaFinanceiro() {
  const { pacientes, atendimento } = useSessao();
  const navegar = useNavigate();
  const convenios = atendimento.convenios;
  const temConvenios = convenios.length > 0;
  const hoje = hojeLocal();
  const anoAtual = hoje.slice(0, 4);
  const mesHoje = hoje.slice(0, 7);
  // No celular as tabelas largas viram listas que descem com a tela (pedido do Bruno, 31/10).
  const largo = useTelaMedia();
  const anos = useMemo(() => {
    const a = new Set<string>([anoAtual]);
    for (const p of pacientes) for (const s of p.sessoes) if (s.data) a.add(s.data.slice(0, 4));
    return [...a].sort().reverse();
  }, [pacientes, anoAtual]);
  const [ano, setAno] = useState(anoAtual);
  const pix = usePix();
  const animarIdade = useAnimarAoVer<HTMLUListElement>();

  // ─── As contas (750 pacientes e ~2.000 sessões: tudo memorizado) ───
  const doAno = useMemo(
    () => indicadores(pacientes, null, (d) => !!d?.startsWith(ano), hoje),
    [pacientes, ano, hoje],
  );
  // Ano anterior até o mesmo dia (no ano corrente) ou inteiro (nos anos que já fecharam).
  const comp = useMemo(() => comparacao(ano, null, 'ano_anterior', hoje), [ano, hoje]);
  const lados = useMemo(() => {
    if (!comp) return null;
    return {
      atual: indicadores(pacientes, null, (d) => noIntervalo(d, comp.atual), hoje),
      anterior: indicadores(pacientes, null, (d) => noIntervalo(d, comp.anterior), hoje),
    };
  }, [comp, pacientes, hoje]);
  // Custo de aquisição: mensalidades e descontos dos convênios e plataformas.
  const custoAno = useMemo(
    () => custoAquisicao(pacientes, convenios, (d) => !!d?.startsWith(ano), hoje),
    [pacientes, convenios, ano, hoje],
  );
  const custoLados = useMemo(() => {
    if (!comp) return null;
    return {
      atual: custoAquisicao(pacientes, convenios, (d) => noIntervalo(d, comp.atual), hoje),
      anterior: custoAquisicao(pacientes, convenios, (d) => noIntervalo(d, comp.anterior), hoje),
    };
  }, [comp, pacientes, convenios, hoje]);
  const custoMes = useMemo(
    () => custoPorMes(pacientes, convenios, hoje),
    [pacientes, convenios, hoje],
  );
  const deltaCusto = (
    valor: (i: Indicadores, custo: number) => number,
    subirEBom: boolean,
  ): Delta | null => {
    if (!lados || !custoLados || !comp) return null;
    const v = variacao(
      valor(lados.atual, custoLados.atual.custoCentavos),
      valor(lados.anterior, custoLados.anterior.custoCentavos),
      'quantidade',
    );
    if (v === null) return { texto: 'sem base', bom: null, contra: comp.rotulo };
    const bom = Math.abs(v) < 0.0005 ? null : v > 0 === subirEBom;
    return { texto: textoDelta(v, 'quantidade'), bom, contra: comp.rotulo };
  };

  const delta = (
    valor: (i: Indicadores) => number | null,
    tipo: 'quantidade' | 'taxa',
    subirEBom: boolean,
  ): Delta | null => {
    if (!lados || !comp) return null;
    const v = variacao(valor(lados.atual), valor(lados.anterior), tipo);
    if (v === null) return { texto: 'sem base', bom: null, contra: comp.rotulo };
    const bom = Math.abs(v) < 0.0005 ? null : v > 0 === subirEBom;
    return { texto: textoDelta(v, tipo), bom, contra: comp.rotulo };
  };

  const historico = useMemo(() => historicoMensal(pacientes, null, hoje), [pacientes, hoje]);
  const porMes = useMemo(() => new Map(historico.map((m) => [m.chave, m])), [historico]);
  const { faixas, devedores } = useMemo(() => dividas(pacientes, hoje), [pacientes, hoje]);
  const aReceberTotal = devedores.reduce((t, d) => t + d.centavos, 0);
  const maiores = useMemo(
    () => concentracao(pacientes, (d) => !!d?.startsWith(ano), 8, hoje),
    [pacientes, ano, hoje],
  );
  const aMarcar = useMemo(() => {
    let n = 0;
    for (const p of pacientes)
      for (const s of p.sessoes)
        if (s.data?.startsWith(ano) && s.data < hoje && situacaoFinanceira(s) === 'a_marcar') n++;
    return n;
  }, [pacientes, ano, hoje]);
  const faltas = useMemo(() => faltasPorMes(pacientes, ano, hoje), [pacientes, ano, hoje]);
  const porDia = useMemo(
    () => faturadoPorDiaDaSemana(pacientes, (d) => !!d?.startsWith(ano), hoje),
    [pacientes, ano, hoje],
  );
  const porTipo = useMemo(
    () => faturadoPorTipo(pacientes, (d) => !!d?.startsWith(ano), hoje),
    [pacientes, ano, hoje],
  );

  // Fechamento previsto do ano corrente: o já faturado mais o cenário médio dos meses que faltam.
  const previsto = useMemo(() => {
    if (ano !== anoAtual) return null;
    const p = preverReceita(historico, agendaDoConsultorio(pacientes, hoje), hoje);
    if (!p) return null;
    let total = 0;
    for (const m of historico)
      if (m.chave.startsWith(ano) && m.chave < mesHoje) total += m.faturadoCentavos;
    for (const [k, c] of p.meses) {
      if (!k.startsWith(ano)) continue;
      total +=
        k === mesHoje
          ? mesCorrenteSomado(c, porMes.get(k)?.faturadoCentavos ?? 0, hoje, p.faltaNoMes).medio
          : c.medio;
    }
    return total;
  }, [ano, anoAtual, historico, pacientes, hoje, mesHoje, porMes]);

  const meses = MESES.map((nome, i) => {
    const chave = `${ano}-${String(i + 1).padStart(2, '0')}`;
    const m = porMes.get(chave);
    const anterior = porMes.get(`${Number(ano) - 1}${chave.slice(4)}`);
    // O mês de antes (em janeiro, o dezembro do ano anterior), para ver o crescimento.
    const chaveAntes = i === 0 ? `${Number(ano) - 1}-12` : `${ano}-${String(i).padStart(2, '0')}`;
    const antes = porMes.get(chaveAntes);
    const futuro = chave > mesHoje;
    const c = custoMes.get(chave);
    const custo = (c?.mensalidadesCentavos ?? 0) + (c?.descontosCentavos ?? 0);
    return {
      nome,
      chave,
      futuro,
      sessoes: m?.sessoes ?? 0,
      faturado: m?.faturadoCentavos ?? 0,
      recebido: m?.recebidoCentavos ?? 0,
      aReceber: (m?.faturadoCentavos ?? 0) - (m?.recebidoCentavos ?? 0),
      ticket: m?.ticketMedioCentavos ?? null,
      presenca: m?.presenca ?? null,
      anterior: anterior?.faturadoCentavos ?? null,
      mesAnterior: antes?.faturadoCentavos ?? null,
      custo,
      liquido: (m?.faturadoCentavos ?? 0) - custo,
    };
  });
  const pontos = meses.map((m) => ({
    curto: m.nome.slice(0, 3),
    longo: `${m.nome} de ${ano}`,
    valor: m.futuro ? null : m.faturado,
    pago: m.futuro ? null : m.recebido,
    comparado: m.anterior,
    parcial: m.chave === mesHoje,
  }));

  // Acumulado no ano contra o ano anterior: está à frente ou atrás do ano passado?
  const acumulado = acumuladoNoAno(historico, ano);
  const acumuladoAntes = acumuladoNoAno(historico, String(Number(ano) - 1));
  const pontosAcumulado = meses.map((m, i) => ({
    curto: m.nome.slice(0, 3),
    longo: `${m.nome} de ${ano}`,
    valor: m.futuro ? null : (acumulado[i] ?? 0),
    comparado: acumuladoAntes[11] ? (acumuladoAntes[i] ?? null) : null,
  }));
  const ultimoAcumulado = [...pontosAcumulado].reverse().find((q) => q.valor !== null);
  const frenteAoAnterior =
    ultimoAcumulado?.valor != null && ultimoAcumulado.comparado
      ? variacao(ultimoAcumulado.valor, ultimoAcumulado.comparado, 'quantidade')
      : null;

  const faltasNoAno = faltas.reduce(
    (t, f) => ({
      cobradas: t.cobradas + f.cobradasCentavos,
      naoCobradas: t.naoCobradas + f.naoCobradasCentavos,
      n: t.n + f.faltas,
    }),
    { cobradas: 0, naoCobradas: 0, n: 0 },
  );
  // Segunda a sábado; o domingo só aparece se teve sessão.
  const diasComValor = [1, 2, 3, 4, 5, 6, 0]
    .map((d) => porDia[d])
    .filter((d): d is NonNullable<typeof d> => !!d && (d.dia !== 0 || d.sessoes > 0));
  const mostrarTipos = porTipo.length > 1;

  const nomeTipo = (id: string) => atendimento.tipos.find((t) => t.id === id)?.nome ?? id;

  const baixarDevedores = () =>
    baixarTabela(
      'quem-deve',
      ['Código', 'Paciente', 'Sessões em aberto', 'Em aberto desde', 'A receber (R$)'],
      devedores.map((d) => [
        d.codigo,
        d.nome,
        d.sessoes,
        d.desde ? dataBr(d.desde) : 'sem data',
        celulaReais(d.centavos),
      ]),
    );

  const numeros = [
    <Numero
      key="faturado"
      rotulo="Faturado"
      valor={reais(doAno.faturadoCentavos)}
      delta={delta((i) => i.faturadoCentavos, 'quantidade', true)}
      baixar={() => baixarMensal(`faturado-${ano}`, 'Faturado', pontos, celulaReais)}
    />,
    ...(temConvenios
      ? [
          <Numero
            key="custo"
            rotulo="Custo de aquisição"
            valor={reais(custoAno.custoCentavos)}
            delta={deltaCusto((_, c) => c, false)}
            detalhe={`mensalidades ${reais(custoAno.mensalidadesCentavos)} + descontos ${reais(custoAno.descontosCentavos)}`}
          />,
          <Numero
            key="liquido"
            rotulo="Faturado líquido"
            valor={reais(doAno.faturadoCentavos - custoAno.custoCentavos)}
            delta={deltaCusto((i, c) => i.faturadoCentavos - c, true)}
            detalhe="faturado menos o custo de aquisição"
          />,
        ]
      : []),
    <Numero
      key="recebido"
      rotulo="Recebido"
      valor={reais(doAno.recebidoCentavos)}
      delta={delta((i) => i.recebidoCentavos, 'quantidade', true)}
      {...(doAno.sessoesAdiantadas
        ? {
            detalhe: `Recebido adiantado: ${reais(doAno.adiantadoCentavos)} (${doAno.sessoesAdiantadas} ${doAno.sessoesAdiantadas === 1 ? 'sessão' : 'sessões'} futuras, fora dos totais)`,
          }
        : {})}
      baixar={() =>
        baixarTabela(
          `recebido-${ano}`,
          ['Mês', 'Recebido (R$)'],
          meses.map((m) => [m.nome, celulaReais(m.recebido)]),
        )
      }
    />,
    <Numero
      key="aReceberAno"
      rotulo="A receber"
      valor={reais(doAno.aReceberCentavos)}
      tom={doAno.aReceberCentavos ? 'perigo' : undefined}
      detalhe={`${doAno.sessoesAReceber} ${doAno.sessoesAReceber === 1 ? 'sessão' : 'sessões'}`}
      baixar={() =>
        baixarTabela(
          `a-receber-${ano}`,
          ['Mês', 'A receber (R$)'],
          meses.map((m) => [m.nome, celulaReais(m.aReceber)]),
        )
      }
    />,
    <Numero
      key="inadimplencia"
      rotulo="Inadimplência"
      valor={porcento(doAno.inadimplencia)}
      delta={delta((i) => i.inadimplencia, 'taxa', false)}
      detalhe="do faturado não pago"
    />,
    <Numero
      key="ticket"
      rotulo="Valor médio"
      valor={doAno.ticketMedioCentavos === null ? '–' : reais(doAno.ticketMedioCentavos)}
      delta={delta((i) => i.ticketMedioCentavos, 'quantidade', true)}
    />,
    <Numero
      key="aReceberTotal"
      rotulo="Total a receber"
      valor={reais(aReceberTotal)}
      tom={aReceberTotal ? 'perigo' : undefined}
      detalhe={`${devedores.length} ${devedores.length === 1 ? 'paciente' : 'pacientes'}`}
      baixar={baixarDevedores}
    />,
    ...(previsto === null
      ? []
      : [
          <Numero
            key="previsto"
            rotulo="Previsto no ano"
            valor={reais(previsto)}
            detalhe="faturado, cenário médio"
          />,
        ]),
  ];

  const maiorFaixa = Math.max(1, ...faixas.map((f) => f.centavos));

  // Para a contabilidade (pedido do Bruno, 30/10: na própria tabela mês a mês): cada linha baixa
  // as sessões daquele mês, com data, paciente, CPF, situação e valor, sem nada clínico.
  const [baixando, setBaixando] = useState<string | null>(null);
  const baixarContabilidade = async (chave: string) => {
    setBaixando(chave);
    try {
      await baixarPlanilha('contabilidade', { ano: chave.slice(0, 4), mes: chave.slice(5, 7) });
    } finally {
      setBaixando(null);
    }
  };

  return (
    <>
      {/* Layout novo (22/12): o título diz o período e com o que compara; os atalhos ficam ao lado. */}
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 pt-3 pb-3 lg:px-6">
        <h1 className="titulo-tela titulo-interno m-0 min-w-0 flex-1 basis-72">
          Financeiro{' '}
          <span className="text-texto-fraco">
            · {ano === anoAtual ? `${ano} até hoje` : ano}
            {comp ? `, comparando com ${comp.rotulo}` : ''}
          </span>
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Ano"
            value={ano}
            onChange={(e) => setAno(e.target.value)}
            className="h-[42px] rounded-full border border-borda bg-superficie-elevada px-3 text-sm font-medium"
          >
            {anos.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
          {/* Grupo fiscal (06/11): recibos do Receita Saúde e dados da NFS-e do mês. */}
          <Link
            to="/financeiro/recibos"
            search={{}}
            className={estiloBotao({ variante: 'secundaria' })}
            title="Arquivo do Receita Saúde e dados da NFS-e"
          >
            <ReceiptText size={16} aria-hidden />
            Receita Saúde
          </Link>
        </div>
      </header>
      <div className="@container flex flex-col gap-3 px-4 pb-6 lg:px-6">
        <div className="grid grid-cols-1 gap-3 @4xl:grid-flow-col @4xl:auto-cols-fr">
          {aMarcar > 0 && (
            <p className="anim-abrir m-0 flex items-center gap-2.5 rounded-2xl border border-aviso/30 bg-aviso-fundo px-4 py-2.5 text-[13px] text-aviso">
              <AlertTriangle size={15} aria-hidden className="shrink-0" />
              <span className="min-w-0 flex-1">
                {aMarcar} {aMarcar === 1 ? 'sessão' : 'sessões'} de {ano} sem presença marcada não{' '}
                {aMarcar === 1 ? 'entra' : 'entram'} nas contas.
              </span>
              <Link
                to="/agenda"
                className="alvo-toque shrink-0 rounded-full border border-aviso/40 px-3 py-1 text-xs font-semibold text-aviso no-underline transition-[background-color,transform] duration-200 ease-curva hover:bg-aviso/10 active:scale-[.96]"
              >
                Marcar na Agenda
              </Link>
            </p>
          )}

          {/* Despesas e impostos (grupo B, 06/11/2026): livro-caixa, Carnê-Leão e o pacote do contador. */}
          <Link
            to="/financeiro/despesas"
            className="group flex items-center gap-3 rounded-2xl border border-borda bg-superficie-elevada px-4 py-2.5 text-texto no-underline shadow-ui transition-[border-color,transform] duration-200 ease-curva hover:border-primaria active:scale-[.99]"
          >
            <span
              aria-hidden
              className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-info-fundo text-primaria"
            >
              <Receipt size={16} />
            </span>
            <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
              <span className="text-sm font-semibold">Despesas e impostos</span>
              <span className="text-xs text-texto-suave">
                Livro-caixa, prévia do Carnê-Leão, vencimentos e pacote do contador
              </span>
            </span>
            <ChevronRight
              size={18}
              aria-hidden
              className="shrink-0 text-texto-fraco transition-transform duration-200 ease-curva group-hover:translate-x-0.5"
            />
          </Link>
        </div>

        {/* No computador, os números numa linha só; no celular, duas colunas (nada desliza para o lado). */}
        {/* biome-ignore lint/a11y/useSemanticElements: grupo visual dos números, não um formulário */}
        <div
          role="group"
          aria-label="Números do financeiro"
          className="grid grid-cols-2 gap-3 md:snap-x md:auto-cols-[minmax(9.75rem,1fr)] md:grid-flow-col md:grid-cols-none md:overflow-x-auto md:pb-1 [&>*]:min-w-0 md:[&>*]:snap-start max-md:[&>*:last-child:nth-child(odd)]:col-span-2"
        >
          {numeros}
        </div>

        <div className="grid grid-cols-1 gap-3 @4xl:grid-cols-3">
          <div className="@4xl:col-span-2">
            <Cartao
              titulo="Receita mês a mês"
              sub={`Faturado (barra clara) e pago (barra forte) em ${ano}, contra ${Number(ano) - 1}`}
              baixar={() => baixarMensal(`receita-${ano}`, 'Faturado', pontos, celulaReais)}
              {...(previsto !== null
                ? { destaque: <Destaque valor={reais(previsto)} rotulo="previsto no ano" /> }
                : {})}
            >
              <GraficoMensal
                titulo="Receita mês a mês"
                tipo="barras"
                pontos={pontos}
                formatar={reais}
                formatarEixo={reaisCurtos}
                rotuloComparado={String(Number(ano) - 1)}
              />
              <Legenda
                itens={[
                  { nome: 'Pago', marca: marcaBarra('var(--grafico)') },
                  { nome: 'Faturado', marca: marcaBarra('var(--grafico-suave)') },
                  {
                    nome: `Faturado em ${Number(ano) - 1}`,
                    marca: marcaLinha('var(--texto-fraco)', '1 4'),
                  },
                ]}
              />
            </Cartao>
          </div>

          <Cartao
            titulo="Acumulado no ano"
            sub={`Faturado somado mês a mês em ${ano}, contra ${Number(ano) - 1}`}
            {...(frenteAoAnterior !== null
              ? {
                  destaque: (
                    <Destaque
                      valor={textoDelta(frenteAoAnterior, 'quantidade')}
                      rotulo={`vs. ${Number(ano) - 1} até ${ultimoAcumulado?.curto ?? ''}`}
                    />
                  ),
                }
              : {})}
            baixar={() =>
              baixarTabela(
                `acumulado-${ano}`,
                ['Mês', `Acumulado ${ano} (R$)`, `Acumulado ${Number(ano) - 1} (R$)`],
                pontosAcumulado.map((q) => [
                  q.longo,
                  celulaReais(q.valor),
                  celulaReais(q.comparado),
                ]),
              )
            }
          >
            <GraficoMensal
              titulo="Acumulado no ano"
              tipo="linha"
              pontos={pontosAcumulado}
              formatar={reais}
              formatarEixo={reaisCurtos}
              rotuloComparado={String(Number(ano) - 1)}
            />
            <Legenda
              itens={[
                { nome: ano, marca: marcaLinha('var(--grafico)') },
                { nome: String(Number(ano) - 1), marca: marcaLinha('var(--texto-fraco)', '1 4') },
              ]}
            />
          </Cartao>

          <div className={mostrarTipos ? '' : '@4xl:col-span-2'}>
            <Cartao
              titulo={`Faltas em ${ano}`}
              sub={
                faltasNoAno.n
                  ? `${faltasNoAno.n} ${faltasNoAno.n === 1 ? 'falta' : 'faltas'}: ${reais(faltasNoAno.cobradas)} cobrados e ${reais(faltasNoAno.naoCobradas)} que deixaram de entrar`
                  : 'O que as faltas renderam e o que deixou de entrar'
              }
              baixar={() =>
                baixarTabela(
                  `faltas-${ano}`,
                  ['Mês', 'Faltas', 'Cobradas (R$)', 'Não cobradas (R$)'],
                  faltas.map((f, i) => [
                    MESES[i],
                    f.faltas,
                    celulaReais(f.cobradasCentavos),
                    celulaReais(f.naoCobradasCentavos),
                  ]),
                )
              }
            >
              {faltasNoAno.n === 0 ? (
                <p className="m-0 text-sm text-texto-suave">Nenhuma falta em {ano}.</p>
              ) : (
                <ColunasPares
                  rotulo={`Faltas em ${ano}`}
                  nomes={['Cobradas', 'Não cobradas']}
                  cores={['var(--grafico)', 'var(--negativo)']}
                  apagarOutros={false}
                  formatar={reaisCurtos}
                  pontos={faltas.map((f, i) => ({
                    curto: (MESES[i] ?? '').slice(0, 3),
                    longo: `${MESES[i]} de ${ano}`,
                    a: f.cobradasCentavos,
                    b: f.naoCobradasCentavos,
                    marcado: `${ano}-${String(i + 1).padStart(2, '0')}` === mesHoje,
                  }))}
                />
              )}
            </Cartao>
          </div>

          <Cartao
            titulo="Por dia da semana"
            sub={`Faturado em ${ano} pelo dia da sessão`}
            baixar={() =>
              baixarTabela(
                `dia-da-semana-${ano}`,
                ['Dia', 'Sessões', 'Faturado (R$)'],
                diasComValor.map((d) => [DIAS_SEMANA[d.dia], d.sessoes, celulaReais(d.centavos)]),
              )
            }
          >
            {diasComValor.every((d) => d.sessoes === 0) ? (
              <p className="m-0 text-sm text-texto-suave">Nenhuma sessão em {ano}.</p>
            ) : (
              <BarrasDeitadas
                rotulo={`Faturado por dia da semana em ${ano}`}
                itens={diasComValor.map((d) => ({
                  nome: DIAS_SEMANA[d.dia] ?? '',
                  valor: d.centavos,
                  dica: `${d.sessoes} ${d.sessoes === 1 ? 'sessão' : 'sessões'}`,
                }))}
                formatar={reaisCurtos}
              />
            )}
          </Cartao>

          {mostrarTipos && (
            <Cartao
              titulo="Por tipo de paciente"
              sub={`De onde veio o faturado de ${ano}`}
              baixar={() =>
                baixarTabela(
                  `tipo-de-paciente-${ano}`,
                  ['Tipo', 'Sessões', 'Faturado (R$)', '% do faturado'],
                  porTipo.map((t) => [
                    nomeTipo(t.tipo),
                    t.sessoes,
                    celulaReais(t.centavos),
                    celulaTaxa(doAno.faturadoCentavos ? t.centavos / doAno.faturadoCentavos : null),
                  ]),
                )
              }
            >
              <BarrasDeitadas
                rotulo={`Faturado por tipo de paciente em ${ano}`}
                itens={porTipo.map((t) => ({
                  nome: nomeTipo(t.tipo),
                  valor: t.centavos,
                  dica: `${t.sessoes} ${t.sessoes === 1 ? 'sessão' : 'sessões'} · ${porcento(doAno.faturadoCentavos ? t.centavos / doAno.faturadoCentavos : null)} do faturado`,
                }))}
                formatar={reaisCurtos}
              />
            </Cartao>
          )}

          <Cartao
            titulo="Há quanto tempo está em aberto"
            sub="Tudo o que falta receber, pela data da sessão"
            baixar={() =>
              baixarTabela(
                'idade-do-a-receber',
                ['Em aberto há', 'Sessões', 'A receber (R$)'],
                faixas.map((f) => [f.nome, f.sessoes, celulaReais(f.centavos)]),
              )
            }
          >
            {aReceberTotal === 0 ? (
              <p className="m-0 text-sm text-texto-suave">Nada em aberto.</p>
            ) : (
              <ul
                ref={animarIdade}
                aria-label="A receber pela idade"
                className="m-0 flex list-none flex-col gap-3 p-0"
              >
                {faixas.map((f, i) => (
                  <li key={f.nome} className="flex flex-col gap-1">
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="text-texto-suave">{f.nome}</span>
                      <span className="font-semibold tabular-nums">
                        {f.centavos ? reais(f.centavos) : '–'}
                      </span>
                    </div>
                    <span className="h-2 rounded-full bg-superficie">
                      <span
                        className="anim-barra-deitada block h-2 rounded-full"
                        style={
                          {
                            '--i': i,
                            width: `${(f.centavos / maiorFaixa) * 100}%`,
                            // Quanto mais antigo, mais quente: o que mais corre risco de não entrar.
                            background: [
                              'var(--positivo)',
                              'color-mix(in oklab, var(--positivo) 55%, var(--negativo))',
                              'color-mix(in oklab, var(--positivo) 30%, var(--negativo))',
                              'color-mix(in oklab, var(--positivo) 12%, var(--negativo))',
                              'var(--negativo)',
                              'var(--status-inativo)',
                            ][i],
                          } as CSSProperties
                        }
                      />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Cartao>

          {/* Pedido do Bruno (30/10): caixa do tamanho das outras; a lista rola por dentro. */}
          <div>
            <Cartao
              titulo={`Quem está devendo (${devedores.length})`}
              sub="De todos os anos, do maior valor para o menor"
              baixar={devedores.length ? baixarDevedores : undefined}
            >
              {devedores.length === 0 ? (
                <p className="m-0 text-sm text-texto-suave">Ninguém devendo.</p>
              ) : (
                <ul
                  aria-label="Pacientes com valor a receber"
                  className="-mx-4 m-0 max-h-56 min-h-0 list-none overflow-y-auto p-0"
                >
                  {devedores.map((d) => (
                    <li
                      key={d.id}
                      className="flex items-center gap-1 border-t border-borda-suave pr-2 hover:bg-superficie"
                    >
                      <Link
                        to="/pacientes/$id"
                        params={{ id: d.id }}
                        className="flex min-w-0 flex-1 items-center justify-between gap-3 py-1.5 pl-4 text-texto no-underline"
                      >
                        {/* No celular o nome fica em cima e o resto embaixo, sem cortar o nome. */}
                        <div className="flex min-w-0 flex-col sm:flex-row sm:items-baseline sm:gap-2">
                          <span className="truncate text-sm font-semibold">{d.nome}</span>
                          <span className="shrink-0 text-xs text-texto-suave">
                            {d.sessoes} {d.sessoes === 1 ? 'sessão' : 'sessões'} · desde{' '}
                            {d.desde ? dataBr(d.desde) : 'sem data'}
                          </span>
                        </div>
                        <span className="flex shrink-0 items-center gap-1 text-sm font-bold whitespace-nowrap text-perigo tabular-nums">
                          {formatarReais(d.centavos)}
                          <ChevronRight size={14} aria-hidden className="text-texto-fraco" />
                        </span>
                      </Link>
                      <BotaoPix pix={pix} centavos={d.centavos} nome={d.nome} />
                    </li>
                  ))}
                </ul>
              )}
            </Cartao>
          </div>

          <Cartao
            titulo={`Quem mais faturou em ${ano}`}
            sub={
              maiores.parte === null
                ? undefined
                : `Os ${maiores.maiores.length} maiores somam ${porcento(maiores.parte)} do faturado`
            }
            baixar={
              maiores.maiores.length
                ? () =>
                    baixarTabela(
                      `maiores-${ano}`,
                      ['Paciente', 'Faturado (R$)'],
                      maiores.maiores.map((m) => [m.nome, celulaReais(m.centavos)]),
                    )
                : undefined
            }
          >
            {maiores.maiores.length === 0 ? (
              <p className="m-0 text-sm text-texto-suave">Nenhuma sessão em {ano}.</p>
            ) : (
              <BarrasDeitadas
                rotulo={`Quem mais faturou em ${ano}`}
                itens={maiores.maiores.map((m) => ({
                  nome: m.nome.split(' ')[0] ?? m.nome,
                  valor: m.centavos,
                  dica: m.nome,
                }))}
                formatar={reaisCurtos}
              />
            )}
          </Cartao>

          {temConvenios && (
            <div className="@4xl:col-span-3">
              <Cartao
                titulo={`Convênios e plataformas em ${ano}`}
                sub={
                  <>
                    O custo de aquisição de cada um: mensalidades + descontos sobre as sessões. O
                    total em % é sobre todo o faturado do ano. Para mudar mensalidade ou desconto:{' '}
                    <Link to="/configuracoes/convenios" className="text-primaria">
                      Configurações › Tipos de paciente e convênios
                    </Link>
                    .
                  </>
                }
                baixar={() =>
                  baixarTabela(
                    `convenios-${ano}`,
                    [
                      'Convênio ou plataforma',
                      'Tipo',
                      'Pacientes atendidos',
                      'Pacientes novos',
                      'Sessões',
                      'Faturado (R$)',
                      'Mensalidades (R$)',
                      'Descontos (R$)',
                      'Custo (R$)',
                      'Custo por paciente novo (R$)',
                    ],
                    custoAno.porConvenio.map((c) => [
                      c.nome,
                      nomeTipo(c.tipo),
                      c.pacientes,
                      c.novos,
                      c.sessoes,
                      celulaReais(c.faturadoCentavos),
                      celulaReais(c.mensalidadesCentavos),
                      celulaReais(c.descontosCentavos),
                      celulaReais(c.custoCentavos),
                      celulaReais(c.novos ? Math.round(c.custoCentavos / c.novos) : null),
                    ]),
                  )
                }
              >
                {largo ? (
                  <div className="-mx-4 overflow-x-auto px-4">
                    <table className="w-full min-w-[40rem] border-collapse text-sm tabular-nums">
                      <thead>
                        <tr className="border-b border-borda text-left text-xs text-texto-suave">
                          <th className="py-2 font-medium">Nome</th>
                          <th className="py-2 text-right font-medium">Pacientes</th>
                          <th className="py-2 text-right font-medium">Faturado</th>
                          <th className="py-2 text-right font-medium">Mensalidades</th>
                          <th className="py-2 text-right font-medium">Descontos</th>
                          <th className="py-2 text-right font-medium">Custo</th>
                          <th className="py-2 text-right font-medium" title="Custo ÷ faturado">
                            % do faturado
                          </th>
                          <th
                            className="py-2 text-right font-medium"
                            title="Custo ÷ pacientes que começaram no ano (CAC)"
                          >
                            Por paciente novo
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {custoAno.porConvenio.map((c) => (
                          <tr key={c.id} className="border-b border-borda-suave">
                            <td className="py-2">
                              <span className="font-semibold">{c.nome}</span>
                              <span className="ml-1.5 text-xs text-texto-suave">
                                {nomeTipo(c.tipo)}
                              </span>
                            </td>
                            <td className="py-2 text-right">
                              {c.pacientes}
                              {c.novos ? (
                                <span className="text-xs text-texto-suave">
                                  {' '}
                                  ({c.novos} {c.novos === 1 ? 'novo' : 'novos'})
                                </span>
                              ) : null}
                            </td>
                            <td className="py-2 text-right">
                              {c.faturadoCentavos ? reais(c.faturadoCentavos) : '–'}
                            </td>
                            <td className="py-2 text-right">
                              {c.mensalidadesCentavos ? reais(c.mensalidadesCentavos) : '–'}
                            </td>
                            <td className="py-2 text-right">
                              {c.descontosCentavos ? reais(c.descontosCentavos) : '–'}
                            </td>
                            <td className="py-2 text-right font-semibold">
                              {reais(c.custoCentavos)}
                            </td>
                            <td className="py-2 text-right">
                              {c.faturadoCentavos
                                ? porcento(c.custoCentavos / c.faturadoCentavos)
                                : '–'}
                            </td>
                            <td className="py-2 text-right">
                              {c.novos ? reais(Math.round(c.custoCentavos / c.novos)) : '–'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="font-semibold">
                          <td className="py-2">Total</td>
                          <td className="py-2" />
                          <td className="py-2" />
                          <td className="py-2 text-right">
                            {reais(custoAno.mensalidadesCentavos)}
                          </td>
                          <td className="py-2 text-right">{reais(custoAno.descontosCentavos)}</td>
                          <td className="py-2 text-right">{reais(custoAno.custoCentavos)}</td>
                          <td className="py-2 text-right">
                            {doAno.faturadoCentavos
                              ? porcento(custoAno.custoCentavos / doAno.faturadoCentavos)
                              : '–'}
                          </td>
                          <td className="py-2" />
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                ) : (
                  <ul
                    aria-label="Convênios e plataformas"
                    className="m-0 flex list-none flex-col p-0"
                  >
                    {custoAno.porConvenio.map((c) => (
                      <li
                        key={c.id}
                        className="flex flex-col gap-0.5 border-b border-borda-suave py-2.5 text-sm"
                      >
                        <span className="flex items-baseline gap-2">
                          <span className="min-w-0 flex-1 truncate">
                            <span className="font-semibold">{c.nome}</span>
                            <span className="ml-1.5 text-xs text-texto-suave">
                              {nomeTipo(c.tipo)}
                            </span>
                          </span>
                          <span className="font-semibold tabular-nums">
                            {reais(c.custoCentavos)}
                          </span>
                        </span>
                        <span className="text-xs text-texto-suave tabular-nums">
                          {c.pacientes} {c.pacientes === 1 ? 'paciente' : 'pacientes'}
                          {c.novos ? ` (${c.novos} ${c.novos === 1 ? 'novo' : 'novos'})` : ''}
                          {` · faturado ${c.faturadoCentavos ? reais(c.faturadoCentavos) : '–'}`}
                          {c.mensalidadesCentavos
                            ? ` · mensalidades ${reais(c.mensalidadesCentavos)}`
                            : ''}
                          {c.descontosCentavos ? ` · descontos ${reais(c.descontosCentavos)}` : ''}
                          {c.faturadoCentavos
                            ? ` · ${porcento(c.custoCentavos / c.faturadoCentavos)} do faturado`
                            : ''}
                          {c.novos
                            ? ` · ${reais(Math.round(c.custoCentavos / c.novos))} por paciente novo`
                            : ''}
                        </span>
                      </li>
                    ))}
                    <li className="flex items-baseline justify-between gap-2 pt-2.5 text-sm font-semibold">
                      <span>Total</span>
                      <span className="tabular-nums">
                        {reais(custoAno.custoCentavos)}
                        {doAno.faturadoCentavos ? (
                          <span className="ml-1.5 text-xs font-normal text-texto-suave">
                            {porcento(custoAno.custoCentavos / doAno.faturadoCentavos)} do faturado
                          </span>
                        ) : null}
                      </span>
                    </li>
                  </ul>
                )}
              </Cartao>
            </div>
          )}

          <div className="@4xl:col-span-3">
            <Cartao
              titulo="Mês a mês"
              sub={`Sessões, presença e dinheiro de cada mês de ${ano}. Toque no mês para ver as sessões dele, cobrar quem deve e marcar o que foi pago. "Contabilidade" (no celular, o ícone de planilha) baixa as sessões do mês para o contador: data, paciente, CPF, situação e valor, sem nada clínico.`}
              baixar={() =>
                baixarTabela(
                  `mes-a-mes-${ano}`,
                  [
                    'Mês',
                    'Sessões',
                    'Presença',
                    'Faturado (R$)',
                    'Recebido (R$)',
                    'A receber (R$)',
                    ...(temConvenios ? ['Custo de aquisição (R$)', 'Faturado líquido (R$)'] : []),
                    'Valor médio pago (R$)',
                    'Faturado no mês anterior (R$)',
                    `Faturado em ${Number(ano) - 1} (R$)`,
                  ],
                  meses.map((m) => [
                    m.nome,
                    m.sessoes,
                    celulaTaxa(m.presenca),
                    celulaReais(m.faturado),
                    celulaReais(m.recebido),
                    celulaReais(m.aReceber),
                    ...(temConvenios ? [celulaReais(m.custo), celulaReais(m.liquido)] : []),
                    celulaReais(m.ticket),
                    celulaReais(m.mesAnterior),
                    celulaReais(m.anterior),
                  ]),
                )
              }
            >
              {largo ? (
                <div className="-mx-4 overflow-x-auto px-4">
                  <table className="w-full min-w-[40rem] border-collapse text-sm tabular-nums">
                    <thead>
                      <tr className="border-b border-borda text-left text-xs text-texto-suave">
                        <th className="py-2 font-medium">Mês</th>
                        <th className="py-2 text-right font-medium">Sessões</th>
                        <th className="py-2 text-right font-medium">Presença</th>
                        <th className="py-2 text-right font-medium">Faturado</th>
                        <th className="py-2 text-right font-medium">Recebido</th>
                        <th className="py-2 text-right font-medium">A receber</th>
                        {temConvenios && (
                          <>
                            <th
                              className="py-2 text-right font-medium"
                              title="Mensalidades e descontos dos convênios e plataformas"
                            >
                              Custo aquis.
                            </th>
                            <th className="py-2 text-right font-medium">Líquido</th>
                          </>
                        )}
                        <th
                          className="py-2 text-right font-medium"
                          title="Faturado contra o mês anterior"
                        >
                          vs. mês anterior
                        </th>
                        <th className="hidden py-2 text-right font-medium @3xl:table-cell">
                          vs. {Number(ano) - 1}
                        </th>
                        <th className="py-2 pl-3 text-right font-medium">Contabilidade</th>
                      </tr>
                    </thead>
                    <tbody>
                      {meses.map((m) => {
                        const v = m.futuro ? null : variacao(m.faturado, m.anterior, 'quantidade');
                        const vm = m.futuro
                          ? null
                          : variacao(m.faturado, m.mesAnterior, 'quantidade');
                        return (
                          <tr
                            key={m.nome}
                            // A linha toda abre o mês; o link no nome é o caminho do teclado.
                            onClick={(e) => {
                              if (m.futuro || (e.target as HTMLElement).closest('a,button')) return;
                              void navegar({ to: '/financeiro/$mes', params: { mes: m.chave } });
                            }}
                            className={`border-b border-borda-suave ${m.futuro ? '' : 'cursor-pointer hover:bg-superficie'} ${m.chave === mesHoje ? 'bg-info-fundo/60 font-semibold' : ''} ${m.sessoes === 0 ? 'text-texto-fraco' : ''}`}
                          >
                            <td className="py-2">
                              {m.futuro ? (
                                m.nome
                              ) : (
                                <Link
                                  to="/financeiro/$mes"
                                  params={{ mes: m.chave }}
                                  aria-label={`Abrir ${m.nome} de ${ano}`}
                                  className="alvo-toque inline-flex items-center gap-0.5 text-inherit no-underline hover:text-primaria"
                                >
                                  {m.nome}
                                  <ChevronRight
                                    size={13}
                                    aria-hidden
                                    className="text-texto-fraco"
                                  />
                                </Link>
                              )}
                            </td>
                            <td className="py-2 text-right">{m.sessoes || '–'}</td>
                            <td className="py-2 text-right">{porcento(m.presenca)}</td>
                            <td className="py-2 text-right">
                              {m.faturado ? reais(m.faturado) : '–'}
                            </td>
                            <td className="py-2 text-right">
                              {m.recebido ? reais(m.recebido) : '–'}
                            </td>
                            <td className={`py-2 text-right ${m.aReceber ? 'text-perigo' : ''}`}>
                              {m.aReceber ? reais(m.aReceber) : '–'}
                            </td>
                            {temConvenios && (
                              <>
                                <td className="py-2 text-right">
                                  {m.custo ? reais(m.custo) : '–'}
                                </td>
                                <td className="py-2 text-right">
                                  {m.faturado || m.custo ? reais(m.liquido) : '–'}
                                </td>
                              </>
                            )}
                            <td
                              className={`py-2 text-right text-xs ${vm === null ? 'text-texto-fraco' : vm >= 0 ? 'text-sucesso' : 'text-perigo'}`}
                              title={m.chave === mesHoje ? 'Mês ainda em andamento' : undefined}
                            >
                              {vm === null ? '–' : textoDelta(vm, 'quantidade')}
                            </td>
                            <td
                              className={`hidden py-2 text-right text-xs @3xl:table-cell ${v === null ? 'text-texto-fraco' : v >= 0 ? 'text-sucesso' : 'text-perigo'}`}
                            >
                              {v === null ? '–' : textoDelta(v, 'quantidade')}
                            </td>
                            <td className="py-1 pl-3 text-right">
                              <button
                                type="button"
                                disabled={baixando !== null || m.futuro || m.sessoes === 0}
                                onClick={() => void baixarContabilidade(m.chave)}
                                aria-label={`Baixar para a contabilidade: ${m.nome} de ${ano}`}
                                title="Planilha do mês para a contabilidade"
                                className={estiloBotao({ tamanho: 'pequeno' })}
                              >
                                <FileSpreadsheet size={14} aria-hidden />
                                {baixando === m.chave ? 'Baixando…' : 'Baixar'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="font-semibold">
                        <td className="py-2">Total</td>
                        <td className="py-2 text-right">{doAno.sessoes}</td>
                        <td className="py-2 text-right">{porcento(doAno.presenca)}</td>
                        <td className="py-2 text-right">{reais(doAno.faturadoCentavos)}</td>
                        <td className="py-2 text-right">{reais(doAno.recebidoCentavos)}</td>
                        <td className="py-2 text-right text-perigo">
                          {reais(doAno.aReceberCentavos)}
                        </td>
                        {temConvenios && (
                          <>
                            <td className="py-2 text-right">{reais(custoAno.custoCentavos)}</td>
                            <td className="py-2 text-right">
                              {reais(doAno.faturadoCentavos - custoAno.custoCentavos)}
                            </td>
                          </>
                        )}
                        <td className="py-2" />
                        <td className="hidden py-2 @3xl:table-cell" />
                        <td className="py-2" />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              ) : (
                <ol aria-label="Meses" className="m-0 flex list-none flex-col p-0">
                  {meses.map((m) => {
                    const vm = m.futuro ? null : variacao(m.faturado, m.mesAnterior, 'quantidade');
                    return (
                      <li
                        key={m.nome}
                        className={`flex items-center gap-3 border-b border-borda-suave py-2.5 text-sm ${m.chave === mesHoje ? '-mx-2 rounded-ui bg-info-fundo/60 px-2' : ''} ${m.sessoes === 0 ? 'text-texto-fraco' : ''}`}
                      >
                        <ConteudoMes
                          aberto={!m.futuro}
                          mes={m.chave}
                          rotulo={`Abrir ${m.nome} de ${ano}`}
                        >
                          <span className="flex items-baseline justify-between gap-2">
                            <span className="font-semibold first-letter:uppercase">{m.nome}</span>
                            <span className="font-semibold tabular-nums">
                              {m.faturado ? reais(m.faturado) : '–'}
                            </span>
                          </span>
                          {m.sessoes > 0 && (
                            <span className="text-xs text-texto-suave tabular-nums">
                              {m.sessoes} {m.sessoes === 1 ? 'sessão' : 'sessões'} ·{' '}
                              {porcento(m.presenca)} presença · recebido {reais(m.recebido)}
                              {m.aReceber ? (
                                <span className="text-perigo">
                                  {' '}
                                  · a receber {reais(m.aReceber)}
                                </span>
                              ) : null}
                              {temConvenios && m.custo ? ` · custo ${reais(m.custo)}` : ''}
                              {vm !== null && (
                                <span className={vm >= 0 ? 'text-sucesso' : 'text-perigo'}>
                                  {` · ${textoDelta(vm, 'quantidade')} vs. mês anterior`}
                                </span>
                              )}
                            </span>
                          )}
                        </ConteudoMes>
                        {!m.futuro && m.sessoes > 0 && (
                          <button
                            type="button"
                            disabled={baixando !== null}
                            onClick={() => void baixarContabilidade(m.chave)}
                            aria-label={`Baixar para a contabilidade: ${m.nome} de ${ano}`}
                            title="Planilha do mês para a contabilidade"
                            className={estiloBotao({ tamanho: 'medio', icone: true })}
                          >
                            <FileSpreadsheet size={16} aria-hidden />
                          </button>
                        )}
                      </li>
                    );
                  })}
                  <li className="flex items-baseline justify-between gap-2 pt-2.5 text-sm font-semibold">
                    <span>
                      Total
                      <span className="ml-1.5 text-xs font-normal text-texto-suave">
                        {doAno.sessoes} sessões · {porcento(doAno.presenca)} presença
                      </span>
                    </span>
                    <span className="tabular-nums">{reais(doAno.faturadoCentavos)}</span>
                  </li>
                </ol>
              )}
            </Cartao>
          </div>
        </div>
      </div>
    </>
  );
}

/** No celular, o mês (nome e números) vira um link para o detalhe; os meses futuros não. */
function ConteudoMes({
  aberto,
  mes,
  rotulo,
  children,
}: {
  aberto: boolean;
  mes: string;
  rotulo: string;
  children: ReactNode;
}) {
  const classe = 'flex min-w-0 flex-1 flex-col gap-0.5';
  if (!aberto) return <span className={classe}>{children}</span>;
  return (
    <Link
      to="/financeiro/$mes"
      params={{ mes }}
      aria-label={rotulo}
      className={`${classe} alvo-toque text-inherit no-underline`}
    >
      {children}
    </Link>
  );
}
