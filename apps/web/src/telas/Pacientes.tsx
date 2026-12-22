// Pacientes, em cartões (cada um com o resumo do paciente) ou em lista, à escolha de quem usa. A mesma lista, compacta, fica na gaveta de pacientes, aberta em qualquer tela.
import {
  buscarPacientes,
  fazAniversario,
  formatarReais,
  hojeLocal,
  resumoFinanceiro,
} from '@psixia/core';
import { CampoBusca, Etiqueta, estiloBotao, Segmentado } from '@psixia/ui';
import { Link, useParams } from '@tanstack/react-router';
import {
  ChevronRight,
  GraduationCap,
  Hourglass,
  Inbox,
  LayoutGrid,
  List,
  Plus,
} from 'lucide-react';
import { memo, type ReactNode, useDeferredValue, useMemo, useState } from 'react';
import { DIAS_PARA_INATIVAR } from '../app/regras';
import { useSessao } from '../app/sessao';
import type { PacienteLista, StatusPaciente } from '../banco/consultas';
import { CartoesPacientes } from './CartoesPacientes';
import { IconeAlerta } from './comum';
import { PrimeirosPassos, ResultadoImportacao } from './Importar';
import { NumerosPacientes } from './NumerosPacientes';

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

const BOTAO_NOVO = estiloBotao({ variante: 'primaria' });

type Exibicao = 'cartoes' | 'lista';

// Cartões ou lista, à escolha (pedido do Bruno, 02/11): cartões no primeiro uso; depois, a
// última escolha, guardada neste aparelho (como a visão da Agenda). A gaveta lateral segue em lista.
const CHAVE_EXIBICAO = 'psixia.pacientes.exibicao';

function exibicaoInicial(): Exibicao {
  try {
    if (localStorage.getItem(CHAVE_EXIBICAO) === 'lista') return 'lista';
  } catch {}
  return 'cartoes';
}

export function TelaPacientes() {
  const [exibicao, setExibicaoLocal] = useState<Exibicao>(exibicaoInicial);
  const setExibicao = (e: Exibicao) => {
    setExibicaoLocal(e);
    try {
      localStorage.setItem(CHAVE_EXIBICAO, e);
    } catch {}
  };
  return (
    <ListaPacientes
      cartoes={exibicao === 'cartoes'}
      seletor={<SeletorExibicao valor={exibicao} aoMudar={setExibicao} />}
    />
  );
}

const OPCOES_EXIBICAO = [
  { valor: 'cartoes', rotulo: 'Cartões', Icone: LayoutGrid },
  { valor: 'lista', rotulo: 'Lista', Icone: List },
] as const;

/** Dois botões só com ícone (o nome aparece ao passar o mouse e é lido pelo leitor de tela). */
function SeletorExibicao({ valor, aoMudar }: { valor: Exibicao; aoMudar: (e: Exibicao) => void }) {
  return (
    <div
      role="radiogroup"
      aria-label="Ver pacientes em"
      className="flex shrink-0 gap-0.5 rounded-full border border-borda bg-superficie-elevada p-[3px]"
    >
      {OPCOES_EXIBICAO.map(({ valor: v, rotulo, Icone }) => {
        const ativo = v === valor;
        return (
          // biome-ignore lint/a11y/useSemanticElements: botões de rádio estilizados como segmento
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={ativo}
            aria-label={rotulo}
            title={rotulo}
            onClick={() => aoMudar(v)}
            className={`grid size-9 place-items-center rounded-full transition-colors duration-200 ease-curva ${
              ativo ? 'bg-primaria text-sobre-primaria' : 'text-texto-suave hover:text-texto'
            }`}
          >
            <Icone size={16} strokeWidth={2.2} aria-hidden />
          </button>
        );
      })}
    </div>
  );
}

/**
 * Busca, filtro e lista. `lateral`: a gaveta de pacientes, mais compacta. `cartoes`: no
 * computador, os pacientes viram cartões com o resumo.
 */
export function ListaPacientes({
  lateral = false,
  cartoes = false,
  seletor,
}: {
  lateral?: boolean;
  cartoes?: boolean;
  /** Na tela de Pacientes: a escolha entre cartões e lista, ao lado do "Novo". */
  seletor?: ReactNode;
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

  const campoBusca = (
    <CampoBusca
      rotulo="Buscar paciente"
      placeholder={lateral ? 'Nome, CPF ou P000123' : 'Buscar por nome, CPF ou P000123'}
      value={termo}
      onChange={(e) => setTermo(e.target.value)}
    />
  );
  const situacao = (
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
            <Link
              to="/pacientes/novo"
              className={estiloBotao({ variante: 'primaria', tamanho: 'pequeno' })}
            >
              <Plus size={14} strokeWidth={2.4} aria-hidden />
              Novo
            </Link>
          </div>
          {campoBusca}
          {situacao}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{lista}</div>
      </div>
    );

  // Quem começou neste mês (a primeira sessão cai nele), para o resumo do alto.
  const mes = hojeLocal().slice(0, 7);
  const novosNoMes = linhas.filter((p) => {
    let primeira: string | null = null;
    for (const s of p.sessoes) if (s.data && (!primeira || s.data < primeira)) primeira = s.data;
    return primeira?.startsWith(mes);
  }).length;

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2 px-4 pt-3 pb-1 lg:px-6">
        <h1 className="titulo-tela m-0">Pacientes</h1>
        {carregado && pacientes.length > 0 && (
          <dl className="resumo-do-dia m-0 flex flex-wrap items-baseline gap-x-5 gap-y-1 tabular-nums">
            <div>
              <dt>Ativos</dt>
              <dd>{contagem('ativo')}</dd>
            </div>
            <div>
              <dt>Inativos</dt>
              <dd>{contagem('inativo')}</dd>
            </div>
            <div>
              <dt>Alta</dt>
              <dd>{contagem('alta')}</dd>
            </div>
            <div>
              <dt>Novos no mês</dt>
              <dd>{novosNoMes}</dd>
            </div>
          </dl>
        )}
      </header>
      {/* Sem nenhum paciente, os cartões só mostrariam zeros. */}
      {carregado && pacientes.length === 0 ? null : <NumerosPacientes linhas={linhas} />}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 pt-3 pb-3 lg:px-6">
        <div className="min-w-0 flex-1 basis-64">{campoBusca}</div>
        <div className="w-full md:w-[25rem]">{situacao}</div>
        {seletor}
        <div className="flex flex-wrap items-center justify-end gap-2 xl:ml-auto">
          {/* Grupo F (06/11): a lista de espera fica junto dos pacientes. */}
          <Link
            to="/pacientes/espera"
            aria-label="Lista de espera"
            title="Lista de espera"
            className={estiloBotao({})}
          >
            <Hourglass size={16} aria-hidden />
            <span className="max-sm:sr-only">Lista de espera</span>
          </Link>
          <Link
            to="/receber"
            aria-label="Receber respostas"
            title="Receber respostas dos pacientes"
            // No celular não cabe na fileira; lá ele fica na aba "De casa" da ficha.
            className={`${estiloBotao({ variante: 'secundaria' })} max-sm:hidden`}
          >
            <Inbox size={16} aria-hidden />
            <span className="hidden sm:inline">Receber respostas</span>
          </Link>
          <Link
            to="/pacientes/supervisao"
            className={estiloBotao({})}
            title="Pacote para supervisão e horas de supervisão"
          >
            <GraduationCap size={16} aria-hidden />
            <span className="max-sm:sr-only">Supervisão</span>
          </Link>
          <Link to="/pacientes/novo" className={BOTAO_NOVO} data-tutorial="novo-paciente">
            <Plus size={16} strokeWidth={2.4} aria-hidden />
            Novo
          </Link>
        </div>
      </div>
      <AvisoImportacao />
      <AvisoInativados aoVer={() => setFiltro('inativo')} />
      {/* Antes da lista chegar, não oferecer a importação para quem já tem pacientes. */}
      {!carregado ? null : pacientes.length === 0 ? <PrimeirosPassos /> : lista}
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

/** A regra dos 90 dias mudou alguém de ativo para inativo ao abrir o app: avisa uma vez. */
function AvisoInativados({ aoVer }: { aoVer: () => void }) {
  const { inativadosAgora } = useSessao();
  const [fechado, setFechado] = useState(false);
  if (inativadosAgora === 0 || fechado) return null;
  const um = inativadosAgora === 1;
  return (
    <div
      role="status"
      className="mx-4 mb-3 flex flex-wrap items-center gap-2 rounded-2xl bg-info-fundo px-4 py-2.5 text-sm lg:mx-6"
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
