import {
  buscarPacientes,
  fazAniversario,
  formatarReais,
  resumoFinanceiro,
  situacaoFinanceira,
} from '@psieasy/core';
import { Botao, Cabecalho, CampoBusca, Etiqueta, FaixaDeNumeros, Segmentado } from '@psieasy/ui';
import { Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { hoje, PACIENTES_EXEMPLO, type StatusPaciente } from '../dados/exemplo';
import { AvisoExemplo } from './AvisoExemplo';

type Filtro = StatusPaciente | 'todos';

const NOME_STATUS: Record<StatusPaciente, string> = {
  ativo: 'Ativo',
  inativo: 'Inativo',
  alta: 'Alta',
};
const COR_STATUS: Record<StatusPaciente, string> = {
  ativo: 'bg-status-ativo',
  inativo: 'bg-status-inativo',
  alta: 'bg-status-alta',
};

const dataCurta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export function TelaPacientes() {
  const [termo, setTermo] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('ativo');

  const linhas = useMemo(
    () =>
      PACIENTES_EXEMPLO.map((p) => {
        const resumo = resumoFinanceiro(p.sessoes);
        const deHoje = p.sessoes.find((s) => s.data === hoje);
        const ultima = p.sessoes
          .filter((s) => s.data < hoje)
          .map((s) => s.data)
          .sort()
          .at(-1);
        return {
          ...p,
          aReceber: resumo.aReceberCentavos,
          aniversario: p.nascimento !== null && fazAniversario(p.nascimento, hoje),
          info: deHoje
            ? `hoje ${deHoje.hora_inicio ?? ''}`.trim()
            : ultima
              ? `últ. ${dataCurta(ultima)}`
              : 'sem sessões',
        };
      }),
    [],
  );

  const contagem = (s: StatusPaciente) => linhas.filter((p) => p.status === s).length;
  const visiveis = buscarPacientes(
    filtro === 'todos' ? linhas : linhas.filter((p) => p.status === filtro),
    termo,
  );

  const sessoesHoje = linhas.flatMap((p) => p.sessoes).filter((s) => s.data === hoje).length;
  const aReceber = linhas
    .flatMap((p) => p.sessoes)
    .filter((s) => situacaoFinanceira(s) === 'a_receber')
    .reduce((t, s) => t + (s.valor_centavos ?? 0), 0);

  return (
    <>
      <Cabecalho
        titulo="Pacientes"
        acao={
          <Botao variante="primaria" disabled title="Chega no próximo passo">
            <Plus size={16} strokeWidth={2.4} aria-hidden />
            Novo
          </Botao>
        }
      >
        <CampoBusca
          rotulo="Buscar paciente"
          placeholder="Buscar por nome, CPF ou P000123"
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
        />
        <Segmentado<Filtro>
          rotulo="Situação"
          valor={filtro}
          aoMudar={setFiltro}
          opcoes={[
            { valor: 'ativo', rotulo: 'Ativos', contagem: contagem('ativo') },
            { valor: 'inativo', rotulo: 'Inativos', contagem: contagem('inativo') },
            { valor: 'alta', rotulo: 'Alta', contagem: contagem('alta') },
            { valor: 'todos', rotulo: 'Todos' },
          ]}
        />
      </Cabecalho>
      <FaixaDeNumeros
        itens={[
          { rotulo: 'Hoje', valor: `${sessoesHoje} ${sessoesHoje === 1 ? 'sessão' : 'sessões'}` },
          {
            rotulo: 'A receber',
            valor: formatarReais(aReceber),
            tom: aReceber ? 'perigo' : 'normal',
          },
          { rotulo: 'Aniversário', valor: linhas.filter((p) => p.aniversario).length },
        ]}
      />
      <AvisoExemplo />
      {visiveis.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-texto-suave">
          Nenhum paciente encontrado.
        </p>
      ) : (
        <ul className="m-0 list-none p-0" aria-label="Lista de pacientes">
          {visiveis.map((p) => (
            <li
              key={p.id}
              className="flex min-h-11 items-center gap-2.5 border-b border-borda-suave px-4 py-2.5"
            >
              <span
                aria-hidden
                className={`size-2 shrink-0 rounded-full ${COR_STATUS[p.status]}`}
              />
              <div className="flex min-w-0 flex-1 flex-col gap-px">
                <span className="truncate text-[15px] font-semibold">{p.nome}</span>
                <span className="text-xs text-texto-suave tabular-nums">
                  {p.codigo} · {NOME_STATUS[p.status]} · {p.info}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {p.aniversario && (
                  <Etiqueta tom="aviso" titulo="Faz aniversário hoje">
                    Aniv.
                  </Etiqueta>
                )}
                {p.tomaMedicacao && (
                  <Etiqueta tom="info" titulo="Toma medicação">
                    Med.
                  </Etiqueta>
                )}
                {p.aReceber > 0 && (
                  <Etiqueta tom="perigo" titulo="Valor a receber">
                    {formatarReais(p.aReceber).replace(',00', '')}
                  </Etiqueta>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
