// Painel do consultório (a Home do app antigo, §6.2): os números de sempre, o ano mês a mês e as
// palavras que mais aparecem nas evoluções. As contas vêm de packages/core, como no resto do app;
// o antigo somava sessões não pagas em "Ganhos totais" e pulava valores "150,00" nos gráficos.
import { formatarReais, hojeLocal, resumoFinanceiro } from '@psieasy/core';
import { Cabecalho } from '@psieasy/ui';
import { useEffect, useMemo, useState } from 'react';
import { useSessao } from '../app/sessao';
import { pedir } from '../banco/cliente';
import { ColunasMensais, NuvemPalavras } from './Graficos';

const reaisCurtos = (c: number) =>
  c >= 100_000
    ? `${(c / 100_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`
    : String(Math.round(c / 100));

function Numero({
  rotulo,
  valor,
  tom,
}: {
  rotulo: string;
  valor: string | number;
  tom?: 'perigo';
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-ui border border-borda px-3 py-2.5">
      <span className="truncate text-xs text-texto-suave">{rotulo}</span>
      <span
        className={`truncate text-lg font-bold tabular-nums ${tom === 'perigo' ? 'text-perigo' : ''}`}
      >
        {valor}
      </span>
    </div>
  );
}

export function Painel({ titulo = 'Painel' }: { titulo?: string }) {
  const { pacientes } = useSessao();
  const hoje = hojeLocal();
  const todas = useMemo(() => pacientes.flatMap((p) => p.sessoes), [pacientes]);
  const anos = useMemo(() => {
    const a = new Set(todas.map((s) => s.data?.slice(0, 4)).filter((x): x is string => !!x));
    a.add(hoje.slice(0, 4));
    return [...a].sort().reverse();
  }, [todas, hoje]);
  const [ano, setAno] = useState(hoje.slice(0, 4));
  const [palavras, setPalavras] = useState<{ palavra: string; sessoes: number }[]>();

  useEffect(() => {
    setPalavras(undefined);
    pedir('palavrasFrequentes', { ano }).then(setPalavras);
  }, [ano]);

  const mes = hoje.slice(0, 7);
  const geral = resumoFinanceiro(todas);
  const doMes = resumoFinanceiro(todas.filter((s) => s.data?.startsWith(mes)));
  const doAnoAtual = resumoFinanceiro(todas.filter((s) => s.data?.startsWith(hoje.slice(0, 4))));
  const sessoesNoMes = todas.filter((s) => s.data?.startsWith(mes)).length;

  const porMes = Array.from({ length: 12 }, (_, i) => {
    const prefixo = `${ano}-${String(i + 1).padStart(2, '0')}`;
    const sessoes = todas.filter((s) => s.data?.startsWith(prefixo));
    return { sessoes: sessoes.length, ...resumoFinanceiro(sessoes) };
  });
  const destaque = ano === hoje.slice(0, 4) ? Number(hoje.slice(5, 7)) - 1 : undefined;

  return (
    <>
      <Cabecalho
        titulo={titulo}
        acao={
          <label className="flex items-center gap-2 text-sm">
            <span className="text-texto-suave">Gráficos de</span>
            <select
              value={ano}
              onChange={(e) => setAno(e.target.value)}
              className="h-10 rounded-ui border border-borda bg-superficie px-2 text-sm"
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
      <section
        aria-label="Números do consultório"
        className="grid grid-cols-2 gap-2 px-4 pt-4 sm:grid-cols-3 xl:grid-cols-5"
      >
        <Numero rotulo="Pacientes" valor={pacientes.length} />
        <Numero rotulo="Ativos" valor={pacientes.filter((p) => p.status === 'ativo').length} />
        <Numero rotulo="Sessões no mês" valor={sessoesNoMes} />
        <Numero rotulo="Sessões (todas)" valor={todas.length} />
        <Numero
          rotulo="Presença (todas)"
          valor={
            geral.presenca === null
              ? '–'
              : `${(Math.round(geral.presenca * 1000) / 10).toLocaleString('pt-BR')}%`
          }
        />
        <Numero rotulo="Recebido no mês" valor={formatarReais(doMes.recebidoCentavos)} />
        <Numero rotulo="Recebido no ano" valor={formatarReais(doAnoAtual.recebidoCentavos)} />
        <Numero rotulo="Recebido (todos os anos)" valor={formatarReais(geral.recebidoCentavos)} />
        <Numero
          rotulo={`A receber · ${geral.sessoesAReceber} ${geral.sessoesAReceber === 1 ? 'sessão' : 'sessões'}`}
          valor={formatarReais(geral.aReceberCentavos)}
          {...(geral.aReceberCentavos ? { tom: 'perigo' as const } : {})}
        />
        <Numero
          rotulo="Valor médio pago"
          valor={
            geral.ticketMedioCentavos === null ? '–' : formatarReais(geral.ticketMedioCentavos)
          }
        />
      </section>
      <section
        aria-label={`Gráficos de ${ano}`}
        className="grid grid-cols-1 gap-6 px-4 pt-6 pb-4 md:grid-cols-2 xl:grid-cols-3 [&>*]:min-w-0"
      >
        <ColunasMensais
          titulo={`Recebido por mês em ${ano}`}
          valores={porMes.map((m) => (m.sessoes ? m.recebidoCentavos : null))}
          formatar={formatarReais}
          formatarEixo={reaisCurtos}
          {...(destaque !== undefined ? { destaque } : {})}
        />
        <ColunasMensais
          titulo={`Sessões por mês em ${ano}`}
          valores={porMes.map((m) => m.sessoes)}
          formatar={(v) => `${v} ${v === 1 ? 'sessão' : 'sessões'}`}
          formatarEixo={(v) => String(v)}
          {...(destaque !== undefined ? { destaque } : {})}
        />
        <ColunasMensais
          titulo={`Presença por mês em ${ano}`}
          valores={porMes.map((m) => (m.presenca === null ? null : Math.round(m.presenca * 100)))}
          formatar={(v) => `${v}%`}
          {...(destaque !== undefined ? { destaque } : {})}
        />
        <figure className="m-0 flex flex-col gap-2 md:col-span-2 xl:col-span-3">
          <figcaption className="text-sm font-semibold">
            Palavras mais frequentes nas evoluções de {ano}
          </figcaption>
          {palavras === undefined ? (
            <p className="m-0 text-sm text-texto-suave">Contando…</p>
          ) : (
            <NuvemPalavras palavras={palavras} />
          )}
          <p className="m-0 text-xs text-texto-fraco">
            Cada palavra conta uma vez por sessão. Palavras comuns ("que", "para") ficam de fora;
            outras podem ser ignoradas em Mais.
          </p>
        </figure>
      </section>
    </>
  );
}
