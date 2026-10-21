import { formatarReais, resumoFinanceiro } from '@psieasy/core';
import { Cabecalho, FaixaDeNumeros } from '@psieasy/ui';
import { PACIENTES_EXEMPLO } from '../dados/exemplo';
import { AvisoExemplo } from './AvisoExemplo';

export function TelaFinanceiro() {
  const geral = resumoFinanceiro(PACIENTES_EXEMPLO.flatMap((p) => p.sessoes));
  const devendo = PACIENTES_EXEMPLO.map((p) => ({ p, r: resumoFinanceiro(p.sessoes) }))
    .filter(({ r }) => r.aReceberCentavos > 0)
    .sort((a, b) => b.r.aReceberCentavos - a.r.aReceberCentavos);

  return (
    <>
      <Cabecalho titulo="Financeiro" />
      <FaixaDeNumeros
        itens={[
          { rotulo: 'Recebido', valor: formatarReais(geral.recebidoCentavos) },
          {
            rotulo: 'A receber',
            valor: formatarReais(geral.aReceberCentavos),
            tom: geral.aReceberCentavos ? 'perigo' : 'normal',
          },
        ]}
      />
      <AvisoExemplo />
      <h2 className="m-0 px-4 pt-4 pb-2 text-sm font-semibold text-texto-suave">
        Pacientes com valor a receber
      </h2>
      <ul className="m-0 list-none p-0">
        {devendo.map(({ p, r }) => (
          <li
            key={p.id}
            className="flex items-center justify-between gap-3 border-b border-borda-suave px-4 py-3"
          >
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-[15px] font-semibold">{p.nome}</span>
              <span className="text-xs text-texto-suave">
                {r.sessoesAReceber} {r.sessoesAReceber === 1 ? 'sessão' : 'sessões'}
              </span>
            </div>
            <span className="font-bold text-perigo tabular-nums">
              {formatarReais(r.aReceberCentavos)}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
