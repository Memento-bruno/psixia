// Pacientes. No computador, cada paciente é um cartão com o resumo dele (redesign, 2026-10-23); no
// celular, a lista. A mesma lista, compacta, fica na gaveta de pacientes, aberta em qualquer tela.
import {
  buscarPacientes,
  fazAniversario,
  formatarReais,
  hojeLocal,
  resumoFinanceiro,
  situacaoFinanceira,
} from '@psieasy/core';
import { Cabecalho, CampoBusca, Etiqueta, FaixaDeNumeros, Segmentado } from '@psieasy/ui';
import { Link, useParams } from '@tanstack/react-router';
import { ChevronRight, Megaphone, Plus } from 'lucide-react';
import { memo, useDeferredValue, useMemo, useState } from 'react';
import { DIAS_PARA_INATIVAR } from '../app/regras';
import { useSessao } from '../app/sessao';
import { useTelaLarga } from '../app/telaLarga';
import type { PacienteLista, StatusPaciente } from '../banco/consultas';
import { CartoesPacientes } from './CartoesPacientes';
import { IconeAlerta } from './comum';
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

export type LinhaPaciente = PacienteLista & {
  aReceber: number;
  aniversario: boolean;
  info: string;
};

function useLinhasPacientes(): LinhaPaciente[] {
  const { pacientes } = useSessao();
  const hoje = hojeLocal();
  return useMemo(
    () =>
      pacientes.map((p) => {
        const resumo = resumoFinanceiro(p.sessoes);
        const deHoje = p.sessoes.find((s) => s.data === hoje);
        let ultima: string | undefined;
        for (const s of p.sessoes)
          if (s.data !== null && s.data < hoje && (!ultima || s.data > ultima)) ultima = s.data;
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
}

// A busca e o filtro sobrevivem à troca de tela (abrir uma ficha e voltar não apaga o que foi digitado).
const lembrado = { termo: '', filtro: 'ativo' as Filtro };

const BOTAO_NOVO =
  'inline-flex h-10 items-center justify-center gap-1.5 rounded-ui bg-primaria px-3.5 text-sm font-semibold text-sobre-primaria no-underline hover:bg-primaria-forte';

// Cartões no computador e no celular (pedido do Bruno, 26/10); a gaveta lateral segue em lista.
export function TelaPacientes() {
  return <ListaPacientes cartoes />;
}

/**
 * Busca, filtro e lista. `lateral`: a gaveta de pacientes, mais compacta. `cartoes`: no
 * computador, os pacientes viram cartões com o resumo.
 */
export function ListaPacientes({
  lateral = false,
  cartoes = false,
}: {
  lateral?: boolean;
  cartoes?: boolean;
}) {
  const { pacientes, carregado } = useSessao();
  const linhas = useLinhasPacientes();
  const selecionado = (useParams({ strict: false }) as { id?: string }).id;
  const [termo, setTermoLocal] = useState(lembrado.termo);
  const [filtro, setFiltroLocal] = useState<Filtro>(lembrado.filtro);
  const setTermo = (t: string) => {
    lembrado.termo = t;
    setTermoLocal(t);
  };
  const setFiltro = (f: Filtro) => {
    lembrado.filtro = f;
    setFiltroLocal(f);
  };

  const contagem = (s: StatusPaciente) => linhas.filter((p) => p.status === s).length;
  // Com 750 pacientes, refazer a lista a cada letra trava o celular: o campo responde na hora e a
  // lista acompanha logo depois.
  const termoAdiado = useDeferredValue(termo);
  const visiveis = useMemo(
    () =>
      buscarPacientes(
        filtro === 'todos' ? linhas : linhas.filter((p) => p.status === filtro),
        termoAdiado,
      ),
    [linhas, filtro, termoAdiado],
  );

  const busca = (
    <>
      <CampoBusca
        rotulo="Buscar paciente"
        placeholder={lateral ? 'Nome, CPF ou P000123' : 'Buscar por nome, CPF ou P000123'}
        value={termo}
        onChange={(e) => setTermo(e.target.value)}
      />
      <Segmentado<Filtro>
        rotulo="Situação"
        valor={filtro}
        aoMudar={setFiltro}
        opcoes={[
          // Na gaveta (300 px) os números não cabem ao lado dos nomes.
          { valor: 'ativo', rotulo: 'Ativos', ...(lateral ? {} : { contagem: contagem('ativo') }) },
          {
            valor: 'inativo',
            rotulo: 'Inativos',
            ...(lateral ? {} : { contagem: contagem('inativo') }),
          },
          { valor: 'alta', rotulo: 'Alta', ...(lateral ? {} : { contagem: contagem('alta') }) },
          { valor: 'todos', rotulo: 'Todos' },
        ]}
      />
    </>
  );

  const lista =
    pacientes.length === 0 ? null : visiveis.length === 0 ? (
      <p className="px-4 py-8 text-center text-sm text-texto-suave">Nenhum paciente encontrado.</p>
    ) : cartoes ? (
      <CartoesPacientes linhas={visiveis} />
    ) : (
      <ul className="m-0 list-none p-0" aria-label="Lista de pacientes">
        {visiveis.map((p) => (
          <LinhaLista key={p.id} p={p} ativo={p.id === selecionado} lateral={lateral} />
        ))}
      </ul>
    );

  if (lateral)
    return (
      <div className="flex h-full flex-col">
        <div className="flex flex-col gap-2 border-b border-borda px-3 pt-4 pb-3">
          <div className="flex items-center justify-between gap-2">
            <Link
              to="/pacientes"
              className="text-base font-bold tracking-tight text-texto no-underline"
            >
              Pacientes
            </Link>
            <Link to="/pacientes/novo" className={`${BOTAO_NOVO} h-8 px-2.5`}>
              <Plus size={14} strokeWidth={2.4} aria-hidden />
              Novo
            </Link>
          </div>
          {busca}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{lista}</div>
      </div>
    );

  return (
    <>
      <Cabecalho
        titulo="Pacientes"
        acao={
          <div className="flex items-center gap-2">
            {/* No celular a barra de baixo não tem Campanhas: ela abre por aqui. */}
            <Link
              to="/campanhas"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-ui bg-superficie px-3 text-sm font-medium text-texto no-underline hover:bg-borda md:hidden"
            >
              <Megaphone size={16} aria-hidden />
              Campanhas
            </Link>
            <Link to="/pacientes/novo" className={BOTAO_NOVO}>
              <Plus size={16} strokeWidth={2.4} aria-hidden />
              Novo
            </Link>
          </div>
        }
      >
        {busca}
      </Cabecalho>
      <NumerosPacientes linhas={linhas} />
      <AvisoImportacao />
      <AvisoInativados aoVer={() => setFiltro('inativo')} />
      {/* Antes da lista chegar, não oferecer a importação para quem já tem pacientes. */}
      {!carregado ? null : pacientes.length === 0 ? <ImportarDados /> : lista}
    </>
  );
}

const LinhaLista = memo(function LinhaLista({
  p,
  ativo,
  lateral,
}: {
  p: LinhaPaciente;
  ativo: boolean;
  lateral: boolean;
}) {
  return (
    // content-visibility: o navegador só desenha as linhas que estão na tela.
    <li className="border-b border-borda-suave [contain-intrinsic-size:auto_56px] [content-visibility:auto]">
      <Link
        to="/pacientes/$id"
        params={{ id: p.id }}
        aria-current={ativo ? 'page' : undefined}
        className={`flex items-center gap-2.5 text-texto no-underline hover:bg-superficie ${
          lateral ? 'min-h-10 px-3 py-2' : 'min-h-11 px-4 py-2.5'
        } ${ativo ? 'bg-superficie shadow-[inset_3px_0_0_var(--color-primaria)]' : ''}`}
      >
        <span aria-hidden className={`size-2 shrink-0 rounded-full ${COR_STATUS[p.status]}`} />
        <div className="flex min-w-0 flex-1 flex-col gap-px">
          <span className={`truncate font-semibold ${lateral ? 'text-sm' : 'text-[15px]'}`}>
            {p.nome}
          </span>
          <span className="truncate text-xs text-texto-suave tabular-nums">
            {p.codigo} · {lateral ? '' : `${NOME_STATUS[p.status]} · `}
            {p.info}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {p.aniversario && (
            <Etiqueta tom="aviso" titulo="Faz aniversário hoje">
              Aniv.
            </Etiqueta>
          )}
          {p.alertas.slice(0, 3).map((a) => (
            <Etiqueta key={a.campoId} tom="info" titulo={a.rotulo}>
              <IconeAlerta alerta={a.alerta} />
              {a.curto}
            </Etiqueta>
          ))}
          {p.alertas.length > 3 && (
            <Etiqueta
              tom="info"
              titulo={p.alertas
                .slice(3)
                .map((a) => a.rotulo)
                .join(', ')}
            >
              +{p.alertas.length - 3}
            </Etiqueta>
          )}
          {p.aReceber > 0 && (
            <Etiqueta tom="perigo" titulo="Valor a receber">
              {formatarReais(p.aReceber).replace(',00', '')}
            </Etiqueta>
          )}
        </div>
        {!lateral && <ChevronRight size={16} aria-hidden className="shrink-0 text-texto-fraco" />}
      </Link>
    </li>
  );
});

function NumerosPacientes({ linhas }: { linhas: LinhaPaciente[] }) {
  const hoje = hojeLocal();
  const sessoesHoje = linhas.flatMap((p) => p.sessoes).filter((s) => s.data === hoje).length;
  const aReceber = linhas
    .flatMap((p) => p.sessoes)
    .filter((s) => situacaoFinanceira(s) === 'a_receber')
    .reduce((t, s) => t + (s.valor_centavos ?? 0), 0);
  return (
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
  );
}

/** A regra dos 90 dias mudou alguém de ativo para inativo ao abrir o app: avisa uma vez. */
function AvisoInativados({ aoVer }: { aoVer: () => void }) {
  const { inativadosAgora } = useSessao();
  const [fechado, setFechado] = useState(false);
  if (inativadosAgora === 0 || fechado) return null;
  const um = inativadosAgora === 1;
  return (
    <div
      role="status"
      className="mx-4 mb-3 flex flex-wrap items-center gap-2 rounded-ui bg-info-fundo px-3 py-2 text-sm lg:mx-6"
    >
      <span className="flex-1">
        {inativadosAgora} {um ? 'paciente passou' : 'pacientes passaram'} para Inativos por não
        {um ? ' vir' : ' virem'} há mais de {DIAS_PARA_INATIVAR} dias.
      </span>
      <button
        type="button"
        className="font-semibold text-primaria"
        onClick={() => {
          aoVer();
          setFechado(true);
        }}
      >
        Ver
      </button>
      <button type="button" className="text-texto-suave" onClick={() => setFechado(true)}>
        Fechar
      </button>
    </div>
  );
}

function AvisoImportacao() {
  const { pacientes, ultimaImportacao, definirUltimaImportacao } = useSessao();
  if (!ultimaImportacao || pacientes.length === 0) return null;
  return (
    <div className="border-b border-borda px-4 py-3">
      <ResultadoImportacao
        resumo={ultimaImportacao}
        aoFechar={() => definirUltimaImportacao(undefined)}
      />
    </div>
  );
}
