import {
  buscarPacientes,
  fazAniversario,
  formatarReais,
  hojeLocal,
  resumoFinanceiro,
  situacaoFinanceira,
} from '@psieasy/core';
import { Cabecalho, CampoBusca, Etiqueta, FaixaDeNumeros, Segmentado } from '@psieasy/ui';
import { Link } from '@tanstack/react-router';
import { ChevronRight, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSessao } from '../app/sessao';
import type { StatusPaciente } from '../banco/consultas';
import { ImportarDados, ResultadoImportacao } from './Importar';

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
  const { pacientes, ultimaImportacao, definirUltimaImportacao } = useSessao();
  const hoje = hojeLocal();
  const [termo, setTermo] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('ativo');

  const linhas = useMemo(
    () =>
      pacientes.map((p) => {
        const resumo = resumoFinanceiro(p.sessoes);
        const deHoje = p.sessoes.find((s) => s.data === hoje);
        const ultima = p.sessoes
          .map((s) => s.data)
          .filter((d): d is string => d !== null && d < hoje)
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
    [pacientes, hoje],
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
          <Link
            to="/pacientes/novo"
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-ui bg-primaria px-3.5 text-sm font-semibold text-sobre-primaria no-underline hover:bg-primaria-forte"
          >
            <Plus size={16} strokeWidth={2.4} aria-hidden />
            Novo
          </Link>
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
      {ultimaImportacao && pacientes.length > 0 && (
        <div className="border-b border-borda px-4 py-3">
          <ResultadoImportacao
            resumo={ultimaImportacao}
            aoFechar={() => definirUltimaImportacao(undefined)}
          />
        </div>
      )}
      {pacientes.length === 0 ? (
        <ImportarDados />
      ) : visiveis.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-texto-suave">
          Nenhum paciente encontrado.
        </p>
      ) : (
        <ul className="m-0 list-none p-0" aria-label="Lista de pacientes">
          {visiveis.map((p) => (
            <li key={p.id} className="border-b border-borda-suave">
              <Link
                to="/pacientes/$id"
                params={{ id: p.id }}
                className="flex min-h-11 items-center gap-2.5 px-4 py-2.5 text-texto no-underline hover:bg-superficie"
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
                  {p.alertas.medicacao && (
                    <Etiqueta tom="info" titulo="Toma medicação">
                      Med.
                    </Etiqueta>
                  )}
                  {p.alertas.deficiencia && (
                    <Etiqueta tom="info" titulo="Pessoa com deficiência">
                      PcD
                    </Etiqueta>
                  )}
                  {p.alertas.doencaCronica && (
                    <Etiqueta tom="info" titulo="Doença crônica">
                      Crôn.
                    </Etiqueta>
                  )}
                  {p.aReceber > 0 && (
                    <Etiqueta tom="perigo" titulo="Valor a receber">
                      {formatarReais(p.aReceber).replace(',00', '')}
                    </Etiqueta>
                  )}
                </div>
                <ChevronRight size={16} aria-hidden className="shrink-0 text-texto-fraco" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
