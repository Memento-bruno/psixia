// Financeiro do consultório: o ano mês a mês (o que entrou, o que falta receber, presença) e quem
// está devendo. As contas são as mesmas da ficha e da lista (packages/core/src/financeiro.ts).
import { formatarReais, hojeLocal, resumoFinanceiro, situacaoFinanceira } from '@psieasy/core';
import { Cabecalho, FaixaDeNumeros } from '@psieasy/ui';
import { Link } from '@tanstack/react-router';
import { ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSessao } from '../app/sessao';

const MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export function TelaFinanceiro() {
  const { pacientes } = useSessao();
  const hoje = hojeLocal();
  const todas = useMemo(() => pacientes.flatMap((p) => p.sessoes), [pacientes]);
  const anos = useMemo(() => {
    const a = new Set(todas.map((s) => s.data?.slice(0, 4)).filter((x): x is string => !!x));
    a.add(hoje.slice(0, 4));
    return [...a].sort().reverse();
  }, [todas, hoje]);
  const [ano, setAno] = useState(hoje.slice(0, 4));

  const doAno = todas.filter((s) => s.data?.startsWith(ano));
  const resumoAno = resumoFinanceiro(doAno);
  const geral = resumoFinanceiro(todas);
  const meses = MESES.map((nome, i) => {
    const prefixo = `${ano}-${String(i + 1).padStart(2, '0')}`;
    const doMes = doAno.filter((s) => s.data?.startsWith(prefixo));
    return { nome, prefixo, sessoes: doMes.length, ...resumoFinanceiro(doMes) };
  });
  const devendo = pacientes
    .map((p) => ({ p, r: resumoFinanceiro(p.sessoes) }))
    .filter(({ r }) => r.aReceberCentavos > 0)
    .sort((a, b) => b.r.aReceberCentavos - a.r.aReceberCentavos);
  const mesAtual = hoje.slice(0, 7);
  const aMarcar = doAno.filter(
    (s) => situacaoFinanceira(s) === 'a_marcar' && (s.data ?? '') < hoje,
  );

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
      <FaixaDeNumeros
        itens={[
          { rotulo: `Recebido em ${ano}`, valor: formatarReais(resumoAno.recebidoCentavos) },
          {
            rotulo: 'A receber (todos os anos)',
            valor: formatarReais(geral.aReceberCentavos),
            tom: geral.aReceberCentavos ? 'perigo' : 'normal',
          },
          { rotulo: `Sessões em ${ano}`, valor: doAno.length },
          {
            rotulo: 'Valor médio pago',
            valor:
              resumoAno.ticketMedioCentavos === null
                ? '–'
                : formatarReais(resumoAno.ticketMedioCentavos),
          },
        ]}
      />
      {aMarcar.length > 0 && (
        <p className="m-0 border-b border-borda bg-aviso-fundo px-4 py-2 text-xs text-aviso">
          {aMarcar.length} {aMarcar.length === 1 ? 'sessão' : 'sessões'} de {ano} sem presença
          marcada não {aMarcar.length === 1 ? 'entra' : 'entram'} nas contas.{' '}
          <Link to="/hoje" className="font-semibold text-aviso">
            Marcar no Hoje
          </Link>
        </p>
      )}

      <div className="lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
        <section aria-label={`Mês a mês em ${ano}`} className="overflow-x-auto px-4 pt-4">
          <h2 className="m-0 pb-2 text-sm font-semibold text-texto-suave">Mês a mês</h2>
          <table className="w-full border-collapse text-sm tabular-nums">
            <thead>
              <tr className="border-b border-borda text-left text-xs text-texto-suave">
                <th className="py-2 font-normal">Mês</th>
                <th className="py-2 text-right font-normal">Sessões</th>
                <th className="py-2 text-right font-normal">Presença</th>
                <th className="py-2 text-right font-normal">Recebido</th>
                <th className="py-2 text-right font-normal">A receber</th>
              </tr>
            </thead>
            <tbody>
              {meses.map((m) => (
                <tr
                  key={m.nome}
                  className={`border-b border-borda-suave ${m.prefixo === mesAtual ? 'bg-superficie font-semibold' : ''} ${m.sessoes === 0 ? 'text-texto-fraco' : ''}`}
                >
                  <td className="py-2">{m.nome}</td>
                  <td className="py-2 text-right">{m.sessoes || '–'}</td>
                  <td className="py-2 text-right">
                    {m.presenca === null ? '–' : `${Math.round(m.presenca * 100)}%`}
                  </td>
                  <td className="py-2 text-right">
                    {m.recebidoCentavos ? formatarReais(m.recebidoCentavos) : '–'}
                  </td>
                  <td className={`py-2 text-right ${m.aReceberCentavos ? 'text-perigo' : ''}`}>
                    {m.aReceberCentavos ? formatarReais(m.aReceberCentavos) : '–'}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td className="py-2">Total</td>
                <td className="py-2 text-right">{doAno.length}</td>
                <td className="py-2 text-right">
                  {resumoAno.presenca === null ? '–' : `${Math.round(resumoAno.presenca * 100)}%`}
                </td>
                <td className="py-2 text-right">{formatarReais(resumoAno.recebidoCentavos)}</td>
                <td className="py-2 text-right text-perigo">
                  {formatarReais(resumoAno.aReceberCentavos)}
                </td>
              </tr>
            </tfoot>
          </table>
        </section>

        <section
          aria-label="Pacientes com valor a receber"
          className="pt-4 lg:border-l lg:border-borda"
        >
          <h2 className="m-0 px-4 pb-2 text-sm font-semibold text-texto-suave">
            Pacientes com valor a receber ({devendo.length})
          </h2>
          {devendo.length === 0 ? (
            <p className="px-4 py-6 text-sm text-texto-suave">Ninguém devendo.</p>
          ) : (
            <ul className="m-0 list-none border-t border-borda p-0">
              {devendo.map(({ p, r }) => (
                <li key={p.id} className="border-b border-borda-suave">
                  <Link
                    to="/pacientes/$id"
                    params={{ id: p.id }}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-texto no-underline hover:bg-superficie"
                  >
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate text-[15px] font-semibold">{p.nome}</span>
                      <span className="text-xs text-texto-suave">
                        {p.codigo} · {r.sessoesAReceber}{' '}
                        {r.sessoesAReceber === 1 ? 'sessão' : 'sessões'}
                      </span>
                    </div>
                    <span className="flex items-center gap-1 font-bold text-perigo tabular-nums">
                      {formatarReais(r.aReceberCentavos)}
                      <ChevronRight size={16} aria-hidden className="text-texto-fraco" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
