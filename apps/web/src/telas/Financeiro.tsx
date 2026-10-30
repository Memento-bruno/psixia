// Financeiro do consultório. Redesign (2026-10-23, pedido do Bruno): os números do ano numa linha,
// comparados com o ano anterior até o mesmo dia; receita mês a mês contra o ano anterior; há quanto
// tempo o dinheiro está em aberto; quem deve; quem mais fatura; e a tabela mês a mês. Cada caixa
// baixa a sua planilha. As contas são as mesmas da ficha e da lista (packages/core/src/financeiro.ts).
import { formatarReais, hojeLocal, situacaoFinanceira } from '@psieasy/core';
import { Cabecalho } from '@psieasy/ui';
import { Link } from '@tanstack/react-router';
import { AlertTriangle, ChevronRight, Download } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  comparacao,
  concentracao,
  dividas,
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
import { useSessao } from '../app/sessao';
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
import { BarrasDeitadas, GraficoMensal, Legenda, marcaBarra, marcaLinha } from './GraficosPainel';
import { baixarPlanilha } from './Planilhas';

const dataBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export function TelaFinanceiro() {
  const { pacientes, atendimento } = useSessao();
  const convenios = atendimento.convenios;
  const temConvenios = convenios.length > 0;
  const hoje = hojeLocal();
  const anoAtual = hoje.slice(0, 4);
  const mesHoje = hoje.slice(0, 7);
  const anos = useMemo(() => {
    const a = new Set<string>([anoAtual]);
    for (const p of pacientes) for (const s of p.sessoes) if (s.data) a.add(s.data.slice(0, 4));
    return [...a].sort().reverse();
  }, [pacientes, anoAtual]);
  const [ano, setAno] = useState(anoAtual);

  // ─── As contas (750 pacientes e ~2.000 sessões: tudo memorizado) ───
  const doAno = useMemo(
    () => indicadores(pacientes, null, (d) => !!d?.startsWith(ano)),
    [pacientes, ano],
  );
  // Ano anterior até o mesmo dia (no ano corrente) ou inteiro (nos anos que já fecharam).
  const comp = useMemo(() => comparacao(ano, null, 'ano_anterior', hoje), [ano, hoje]);
  const lados = useMemo(() => {
    if (!comp) return null;
    return {
      atual: indicadores(pacientes, null, (d) => noIntervalo(d, comp.atual)),
      anterior: indicadores(pacientes, null, (d) => noIntervalo(d, comp.anterior)),
    };
  }, [comp, pacientes]);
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
    () => concentracao(pacientes, (d) => !!d?.startsWith(ano), 8),
    [pacientes, ano],
  );
  const aMarcar = useMemo(() => {
    let n = 0;
    for (const p of pacientes)
      for (const s of p.sessoes)
        if (s.data?.startsWith(ano) && s.data < hoje && situacaoFinanceira(s) === 'a_marcar') n++;
    return n;
  }, [pacientes, ano, hoje]);

  // Fechamento previsto do ano corrente: o já faturado mais o cenário médio dos meses que faltam.
  const previsto = useMemo(() => {
    if (ano !== anoAtual) return null;
    const p = preverReceita(historico, agendaDoConsultorio(pacientes, hoje), hoje);
    if (!p) return null;
    let total = 0;
    for (const m of historico)
      if (m.chave.startsWith(ano) && m.chave < mesHoje) total += m.faturadoCentavos;
    for (const [k, c] of p.meses)
      total +=
        k === mesHoje
          ? mesCorrenteSomado(c, porMes.get(k)?.faturadoCentavos ?? 0, hoje, p.faltaNoMes).medio
          : c.medio;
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

  const nomeTipo = (id: string) => atendimento.tipos.find((t) => t.id === id)?.nome ?? id;

  const baixarDevedores = () =>
    baixarTabela(
      'quem-deve',
      ['Código', 'Paciente', 'Sessões em aberto', 'Em aberto desde', 'A receber (R$)'],
      devedores.map((d) => [d.codigo, d.nome, d.sessoes, dataBr(d.desde), celulaReais(d.centavos)]),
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

  // Para a contabilidade (pedido do Bruno): abre sempre no mês mais recente do ano escolhido
  // (o mês atual, no ano corrente); a psicóloga troca de mês se quiser.
  const mesesDoAno = MESES.map((_, i) => `${ano}-${String(i + 1).padStart(2, '0')}`).filter(
    (k) => k <= mesHoje,
  );
  const mesPadrao = mesesDoAno.at(-1) ?? mesHoje;
  const [mesContador, setMesContador] = useState<string>();
  const mesEscolhido = mesContador && mesesDoAno.includes(mesContador) ? mesContador : mesPadrao;
  const doMes = useMemo(
    () => indicadores(pacientes, null, (d) => !!d?.startsWith(mesEscolhido)),
    [pacientes, mesEscolhido],
  );
  const [baixando, setBaixando] = useState(false);
  const baixarContabilidade = async () => {
    setBaixando(true);
    try {
      await baixarPlanilha('contabilidade', {
        ano: mesEscolhido.slice(0, 4),
        mes: mesEscolhido.slice(5, 7),
      });
    } finally {
      setBaixando(false);
    }
  };

  return (
    <>
      <Cabecalho
        titulo="Financeiro"
        acao={
          <label className="flex items-center gap-2 text-sm">
            <span className="text-texto-suave">Ano</span>
            <select
              value={ano}
              onChange={(e) => setAno(e.target.value)}
              className="h-10 rounded-ui border border-borda bg-superficie-elevada px-2 text-sm"
            >
              {anos.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>
        }
      />
      <div className="@container flex flex-col gap-3 px-4 pb-6 lg:px-6">
        {aMarcar > 0 && (
          <p className="m-0 flex items-center gap-2 rounded-2xl border border-aviso/30 bg-aviso-fundo px-3 py-2 text-xs text-aviso">
            <AlertTriangle size={14} aria-hidden className="shrink-0" />
            <span>
              {aMarcar} {aMarcar === 1 ? 'sessão' : 'sessões'} de {ano} sem presença marcada não{' '}
              {aMarcar === 1 ? 'entra' : 'entram'} nas contas.{' '}
              <Link to="/agenda" className="font-semibold text-aviso">
                Marcar na Agenda
              </Link>
            </span>
          </p>
        )}

        {/* Os números numa linha só: no celular, desliza para o lado. */}
        {/* biome-ignore lint/a11y/useSemanticElements: grupo visual dos números, não um formulário */}
        <div
          role="group"
          aria-label="Números do financeiro"
          className="grid snap-x auto-cols-[minmax(9.75rem,1fr)] grid-flow-col gap-3 overflow-x-auto pb-1 [&>*]:snap-start"
        >
          {numeros}
        </div>

        <section
          aria-label="Para a contabilidade"
          className="flex flex-wrap items-center gap-3 rounded-2xl border border-borda bg-superficie-elevada px-4 py-3"
        >
          <div className="min-w-0 flex-1">
            <h2 className="m-0 text-[15px] font-semibold">Para a contabilidade</h2>
            <p className="m-0 text-xs text-texto-suave">
              As sessões de um mês: data, paciente, CPF, situação e valor, com os totais. Sem
              evolução nem nada clínico.
            </p>
          </div>
          <select
            aria-label="Mês para a contabilidade"
            value={mesEscolhido}
            onChange={(e) => setMesContador(e.target.value)}
            className="h-10 rounded-ui border border-borda bg-superficie px-2 text-sm"
          >
            {mesesDoAno.map((k) => {
              const nome = MESES[Number(k.slice(5, 7)) - 1] ?? '';
              return (
                <option key={k} value={k}>
                  {nome.charAt(0).toUpperCase() + nome.slice(1)} de {ano}
                </option>
              );
            })}
          </select>
          <span className="text-xs text-texto-suave tabular-nums" aria-live="polite">
            {doMes.sessoes} {doMes.sessoes === 1 ? 'sessão' : 'sessões'} · recebido{' '}
            {formatarReais(doMes.recebidoCentavos)}
            {doMes.aReceberCentavos ? ` · a receber ${formatarReais(doMes.aReceberCentavos)}` : ''}
          </span>
          <button
            type="button"
            disabled={baixando || doMes.sessoes === 0}
            onClick={() => void baixarContabilidade()}
            className="inline-flex h-10 items-center gap-1.5 rounded-ui bg-primaria px-3.5 text-sm font-semibold text-sobre-primaria hover:bg-primaria-forte disabled:opacity-50"
          >
            <Download size={16} aria-hidden />
            Baixar planilha do mês
          </button>
        </section>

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
                  { nome: 'Pago', marca: marcaBarra('var(--primaria)') },
                  { nome: 'Faturado', marca: marcaBarra('var(--primaria)', 0.35) },
                  {
                    nome: `Faturado em ${Number(ano) - 1}`,
                    marca: marcaLinha('var(--texto-fraco)', '1 4'),
                  },
                ]}
              />
            </Cartao>
          </div>

          {/* No computador, a lista ocupa a altura das duas linhas e rola por dentro. */}
          <div className="@4xl:row-span-2 @4xl:h-0 @4xl:min-h-full">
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
                  className="-mx-4 m-0 max-h-[26rem] min-h-0 flex-1 list-none overflow-y-auto p-0 @4xl:max-h-none"
                >
                  {devedores.map((d) => (
                    <li key={d.id} className="border-t border-borda-suave">
                      <Link
                        to="/pacientes/$id"
                        params={{ id: d.id }}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 text-texto no-underline hover:bg-superficie"
                      >
                        <div className="flex min-w-0 flex-col">
                          <span className="truncate text-sm font-semibold">{d.nome}</span>
                          <span className="text-xs text-texto-suave">
                            {d.sessoes} {d.sessoes === 1 ? 'sessão' : 'sessões'} · desde{' '}
                            {dataBr(d.desde)}
                          </span>
                        </div>
                        <span className="flex items-center gap-1 text-sm font-bold text-perigo tabular-nums">
                          {formatarReais(d.centavos)}
                          <ChevronRight size={14} aria-hidden className="text-texto-fraco" />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Cartao>
          </div>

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
                        className="block h-2 rounded-full"
                        style={{
                          width: `${(f.centavos / maiorFaixa) * 100}%`,
                          // Quanto mais antigo, mais quente: o que mais corre risco de não entrar.
                          background: ['#3b82f6', '#6366f1', '#d97706', '#ea580c', '#dc2626'][i],
                        }}
                      />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Cartao>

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
                sub="O custo de aquisição de cada um: mensalidades + descontos sobre as sessões"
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
                        <td className="py-2 text-right">{reais(custoAno.mensalidadesCentavos)}</td>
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
                <p className="m-0 text-xs text-texto-suave">
                  O total em % é sobre todo o faturado do ano. Para mudar mensalidade ou desconto:{' '}
                  <Link to="/configuracoes/convenios" className="text-primaria">
                    Configurações › Tipos de paciente e convênios
                  </Link>
                  .
                </p>
              </Cartao>
            </div>
          )}

          <div className="@4xl:col-span-3">
            <Cartao
              titulo="Mês a mês"
              sub={`Sessões, presença e dinheiro de cada mês de ${ano}`}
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
                          className={`border-b border-borda-suave ${m.chave === mesHoje ? 'bg-info-fundo/60 font-semibold' : ''} ${m.sessoes === 0 ? 'text-texto-fraco' : ''}`}
                        >
                          <td className="py-2">{m.nome}</td>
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
                              <td className="py-2 text-right">{m.custo ? reais(m.custo) : '–'}</td>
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
                    </tr>
                  </tfoot>
                </table>
              </div>
            </Cartao>
          </div>
        </div>
      </div>
    </>
  );
}
