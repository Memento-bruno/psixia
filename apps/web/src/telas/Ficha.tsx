// Ficha do paciente (redesign, 2026-10-23): no alto, quem é o paciente, o que fazer (nova sessão,
// WhatsApp, cobrar) e os números dele; ao lado, o que relembrar antes de atender (último registro,
// plano terapêutico, contato, documentos); embaixo, as abas com sessões, financeiro, anamnese,
// histórico e dados. No celular, tudo empilhado nessa mesma ordem de uso.
import {
  dataBr,
  fazAniversario,
  formatarCpf,
  formatarReais,
  hojeLocal,
  idade,
  linkWhatsApp,
  mensagemCobranca,
  resumoFinanceiro,
  situacaoFinanceira,
} from '@psieasy/core';
import { Botao, Etiqueta } from '@psieasy/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  CalendarDays,
  Check,
  ChevronRight,
  ClipboardList,
  Clock,
  Download,
  FileText,
  History,
  type LucideIcon,
  MessageCircle,
  Minus,
  Pencil,
  Phone,
  Plus,
  Target,
  Trash2,
  UserRound,
  Wallet,
  X,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { useFicha } from '../app/ficha';
import { textoDosRegistros } from '../app/ia';
import { useSessao } from '../app/sessao';
import { pedir } from '../banco/cliente';
import type { ResumoModelo } from '../banco/modelos';
import type { FichaPaciente } from '../banco/pacientes';
import type { SessaoCompleta } from '../banco/sessoes';
import { Carregando, dataComDia, EtiquetaSituacao, NaoEncontrado, NOME_PRESENCA } from './comum';
import { FinanceiroPaciente } from './FinanceiroPaciente';
import { IANaFicha } from './IA';
import { DocumentosDoPaciente } from './ModelosDocumento';
import { usePlanilha } from './Planilhas';
import { FormularioClinico } from './Prontuario';

type Aba = 'sessoes' | 'financeiro' | 'anamnese' | 'historico' | 'outros' | 'dados';

const NOME_STATUS = { ativo: 'Ativo', inativo: 'Inativo', alta: 'Alta' } as const;
const MESES_CURTOS = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];
const MESES_LONGOS = [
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

/** "Ana Beatriz Lima" → "AL". */
const iniciais = (nome: string) => {
  const p = nome.trim().split(/\s+/);
  return `${p[0]?.[0] ?? ''}${p.length > 1 ? (p.at(-1)?.[0] ?? '') : ''}`.toUpperCase();
};

const diasEntre = (de: string, ate: string) =>
  Math.round(
    (Date.UTC(+ate.slice(0, 4), +ate.slice(5, 7) - 1, +ate.slice(8, 10)) -
      Date.UTC(+de.slice(0, 4), +de.slice(5, 7) - 1, +de.slice(8, 10))) /
      86_400_000,
  );

/** "hoje", "ontem", "há 5 dias", "há 3 semanas", "há 2 meses", "há 1 ano". */
function haQuanto(data: string, hoje: string): string {
  const d = diasEntre(data, hoje);
  if (d <= 0) return 'hoje';
  if (d === 1) return 'ontem';
  if (d < 14) return `há ${d} dias`;
  if (d < 60) return `há ${Math.round(d / 7)} semanas`;
  if (d < 365) return `há ${Math.round(d / 30.4)} meses`;
  const anos = Math.floor(d / 365);
  return `há ${anos} ${anos === 1 ? 'ano' : 'anos'}`;
}

/** "daqui a 3 dias", "amanhã", "hoje". */
function daquiA(data: string, hoje: string): string {
  const d = diasEntre(hoje, data);
  if (d <= 0) return 'hoje';
  if (d === 1) return 'amanhã';
  return `daqui a ${d} dias`;
}

/** O que a ficha conta das sessões: feitas, presença, primeira, última, próxima, último registro. */
function contas(ficha: FichaPaciente, hoje: string) {
  const passadas = ficha.sessoes.filter((s) => s.data !== null && s.data <= hoje);
  const futuras = ficha.sessoes
    .filter((s) => s.data !== null && s.data > hoje)
    .sort((a, b) => `${a.data}${a.hora_inicio}`.localeCompare(`${b.data}${b.hora_inicio}`));
  const marcadas = passadas.filter((s) => s.presenca !== null);
  return {
    feitas: passadas.length,
    presenca: marcadas.length
      ? marcadas.filter((s) => s.presenca === 'presente').length / marcadas.length
      : null,
    primeira: passadas.at(-1),
    ultima: passadas[0],
    proxima: futuras[0],
    ultimoRegistro: ficha.sessoes.find((s) => s.evolucao?.trim()),
    aReceber: resumoFinanceiro(ficha.sessoes).aReceberCentavos,
  };
}

export function TelaFicha({ id }: { id: string }) {
  const { ficha, recarregar } = useFicha(id);
  const [aba, setAba] = useState<Aba>('sessoes');
  const outros = useOutrosFormularios();
  if (ficha === undefined) return <Carregando />;
  if (ficha === null) return <NaoEncontrado />;

  const hoje = hojeLocal();
  const c = contas(ficha, hoje);
  const abrir = (a: Aba) => {
    setAba(a);
    // No celular as abas ficam abaixo dos lembretes: leva a tela até elas.
    requestAnimationFrame(() =>
      document.getElementById('abas-ficha')?.scrollIntoView({ block: 'start', behavior: 'smooth' }),
    );
  };
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-4 pt-3 pb-8 lg:px-6">
      <Link
        to="/pacientes"
        className="-ml-1 inline-flex h-8 w-fit items-center gap-0.5 rounded-ui pr-2 text-sm text-primaria no-underline hover:bg-superficie"
      >
        <ChevronRight size={18} aria-hidden className="rotate-180" />
        Pacientes
      </Link>
      <CabecalhoFicha ficha={ficha} contas={c} hoje={hoje} />
      <NumerosFicha ficha={ficha} contas={c} hoje={hoje} abrir={abrir} />
      {/* No celular: lembretes do caso, abas, contato; no computador, as abas à esquerda. */}
      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_1fr]">
        <aside
          aria-label="Para lembrar antes de atender"
          className="flex min-w-0 flex-col gap-3 lg:col-start-2 lg:row-start-1"
        >
          <Lembretes ficha={ficha} contas={c} abrir={abrir} />
        </aside>
        <section
          id="abas-ficha"
          aria-label="Ficha"
          className="min-w-0 scroll-mt-16 overflow-hidden rounded-2xl border border-borda bg-superficie-elevada lg:col-start-1 lg:row-span-2 lg:row-start-1"
        >
          <Abas<Aba>
            valor={aba}
            aoMudar={setAba}
            opcoes={[
              {
                valor: 'sessoes',
                rotulo: 'Sessões',
                icone: CalendarDays,
                contagem: ficha.sessoes.length,
              },
              { valor: 'financeiro', rotulo: 'Financeiro', icone: Wallet },
              { valor: 'anamnese', rotulo: 'Anamnese', icone: ClipboardList },
              { valor: 'historico', rotulo: 'Histórico', icone: History },
              ...(outros.length > 0
                ? [{ valor: 'outros' as const, rotulo: 'Outros', icone: FileText }]
                : []),
              { valor: 'dados', rotulo: 'Dados', icone: UserRound },
            ]}
          />
          <div role="tabpanel" id={`painel-${aba}`} aria-labelledby={`aba-${aba}`}>
            {aba === 'sessoes' && <AbaSessoes ficha={ficha} hoje={hoje} />}
            {aba === 'financeiro' && <FinanceiroPaciente ficha={ficha} recarregar={recarregar} />}
            {aba === 'anamnese' && (
              <FormularioClinico
                pacienteId={id}
                modelo="anamnese"
                aoSalvar={() => void recarregar()}
              />
            )}
            {aba === 'historico' && <FormularioClinico pacienteId={id} modelo="historico" />}
            {aba === 'outros' && <AbaOutros pacienteId={id} modelos={outros} />}
            {aba === 'dados' && <AbaDados ficha={ficha} />}
          </div>
        </section>
        <aside
          aria-label="Contato e documentos"
          className="flex min-w-0 flex-col gap-3 lg:col-start-2 lg:row-start-2"
        >
          <Contato ficha={ficha} />
        </aside>
      </div>
    </div>
  );
}

type Contas = ReturnType<typeof contas>;

/** Quem é o paciente e o que se faz com ele: nova sessão, WhatsApp, cobrar, editar. */
function CabecalhoFicha({
  ficha,
  contas: c,
  hoje,
}: {
  ficha: FichaPaciente;
  contas: Contas;
  hoje: string;
}) {
  const { pacientes } = useSessao();
  const daLista = pacientes.find((p) => p.id === ficha.id);
  const anos =
    ficha.nascimento && ficha.nascimento_confirmado ? idade(ficha.nascimento, hoje) : null;
  const aniversario =
    ficha.nascimento_confirmado && ficha.nascimento && fazAniversario(ficha.nascimento, hoje);
  const cobranca = mensagemCobranca(ficha.nome, ficha.sessoes);
  const desde = c.primeira?.data
    ? `em terapia desde ${MESES_CURTOS[Number(c.primeira.data.slice(5, 7)) - 1]}/${c.primeira.data.slice(0, 4)}`
    : null;
  return (
    <header className="flex flex-col gap-4 rounded-2xl border border-borda bg-superficie-elevada p-4 md:flex-row md:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-3.5">
        <span
          aria-hidden
          className="flex size-14 shrink-0 items-center justify-center rounded-full bg-info-fundo text-lg font-bold text-primaria"
        >
          {iniciais(ficha.nome)}
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="m-0 text-xl leading-tight font-bold tracking-tight break-words md:text-2xl">
            {ficha.nome}
          </h1>
          <p className="m-0 text-xs text-texto-suave tabular-nums">
            {[ficha.codigo, NOME_STATUS[ficha.status], anos !== null ? `${anos} anos` : null, desde]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {c.aReceber > 0 ? (
              <Etiqueta tom="perigo" titulo="Tem sessão a receber">
                Devendo {formatarReais(c.aReceber)}
              </Etiqueta>
            ) : (
              <Etiqueta tom="sucesso">Em dia</Etiqueta>
            )}
            {aniversario && (
              <Etiqueta tom="aviso" titulo="Faz aniversário hoje">
                🎂 Aniversário hoje
              </Etiqueta>
            )}
            {daLista?.alertas.map((a) => (
              <Etiqueta key={a.campoId} tom="info">
                {a.rotulo}
              </Etiqueta>
            ))}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 md:shrink-0 md:justify-end">
        <Link
          to="/pacientes/$id/sessoes/nova"
          params={{ id: ficha.id }}
          className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-ui bg-primaria px-4 text-sm font-semibold text-sobre-primaria no-underline hover:bg-primaria-forte md:flex-none"
        >
          <Plus size={16} strokeWidth={2.4} aria-hidden />
          Nova sessão
        </Link>
        {ficha.celular_e164 && (
          <a
            href={linkWhatsApp(ficha.celular_e164)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-ui border border-borda bg-superficie-elevada px-3.5 text-sm font-medium text-texto no-underline hover:bg-superficie"
          >
            <MessageCircle size={16} aria-hidden />
            WhatsApp
          </a>
        )}
        {ficha.celular_e164 && cobranca && (
          <a
            href={linkWhatsApp(ficha.celular_e164, cobranca)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-ui bg-perigo-fundo px-3.5 text-sm font-medium text-perigo no-underline"
          >
            <MessageCircle size={16} aria-hidden />
            Cobrar
          </a>
        )}
        <Link
          to="/pacientes/$id/editar"
          params={{ id: ficha.id }}
          aria-label="Editar cadastro"
          title="Editar cadastro"
          className="inline-flex size-10 items-center justify-center rounded-ui border border-borda bg-superficie-elevada text-texto hover:bg-superficie"
        >
          <Pencil size={16} aria-hidden />
        </Link>
      </div>
    </header>
  );
}

/** Os números do paciente numa faixa; tocar leva à aba que explica cada um. */
function NumerosFicha({
  ficha,
  contas: c,
  hoje,
  abrir,
}: {
  ficha: FichaPaciente;
  contas: Contas;
  hoje: string;
  abrir: (a: Aba) => void;
}) {
  const itens: { rotulo: string; valor: string; detalhe?: string; aba: Aba; tom?: 'perigo' }[] = [
    {
      rotulo: 'Sessões',
      valor: String(c.feitas),
      detalhe:
        c.presenca === null ? 'presença a marcar' : `${Math.round(c.presenca * 100)}% de presença`,
      aba: 'sessoes',
    },
    {
      rotulo: 'Última sessão',
      valor: c.ultima?.data ? dataBr(c.ultima.data).slice(0, 5) : '–',
      detalhe: c.ultima?.data ? haQuanto(c.ultima.data, hoje) : 'nenhuma ainda',
      aba: 'sessoes',
    },
    {
      rotulo: 'Próxima sessão',
      valor: c.proxima?.data
        ? `${dataBr(c.proxima.data).slice(0, 5)}${c.proxima.hora_inicio ? ` ${c.proxima.hora_inicio}` : ''}`
        : '–',
      detalhe: c.proxima?.data ? daquiA(c.proxima.data, hoje) : 'nada marcado',
      aba: 'sessoes',
    },
    {
      rotulo: 'A receber',
      valor: formatarReais(c.aReceber),
      detalhe: c.aReceber > 0 ? 'ver no financeiro' : 'em dia',
      aba: 'financeiro',
      ...(c.aReceber > 0 ? { tom: 'perigo' as const } : {}),
    },
    {
      rotulo: 'Valor da sessão',
      valor:
        ficha.valor_sessao_centavos === null ? '–' : formatarReais(ficha.valor_sessao_centavos),
      detalhe: 'muda em Editar',
      aba: 'dados',
    },
  ];
  return (
    <ul
      aria-label="Números do paciente"
      className="m-0 grid list-none snap-x auto-cols-[minmax(9.5rem,1fr)] grid-flow-col gap-3 overflow-x-auto p-0 pb-1 [&>*]:snap-start"
    >
      {itens.map((n) => (
        <li key={n.rotulo}>
          <button
            type="button"
            onClick={() => abrir(n.aba)}
            className="flex h-full w-full min-w-0 flex-col gap-0.5 rounded-2xl border border-borda bg-superficie-elevada px-3 py-2.5 text-left hover:border-primaria/40"
          >
            <span className="truncate text-xs font-medium text-texto-suave">{n.rotulo}</span>
            <span
              className={`truncate text-lg leading-tight font-bold tracking-tight tabular-nums ${n.tom === 'perigo' ? 'text-perigo' : ''}`}
            >
              {n.valor}
            </span>
            {n.detalhe && <span className="truncate text-xs text-texto-fraco">{n.detalhe}</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Caixa da coluna de lembretes. */
function Lembrete({
  titulo,
  icone: Icone,
  acao,
  children,
}: {
  titulo: string;
  icone: LucideIcon;
  acao?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={titulo}
      className="flex min-w-0 flex-col gap-2 rounded-2xl border border-borda bg-superficie-elevada p-4"
    >
      <header className="flex items-center gap-2">
        <Icone size={16} aria-hidden className="shrink-0 text-primaria" />
        <h2 className="m-0 min-w-0 flex-1 text-sm font-semibold">{titulo}</h2>
        {acao}
      </header>
      {children}
    </section>
  );
}

/** Texto longo com "ver tudo": no celular não empurra as abas para longe. */
function TextoRecolhido({ texto }: { texto: string }) {
  const [aberto, setAberto] = useState(false);
  const longo = texto.length > 320 || texto.split('\n').length > 6;
  return (
    <>
      <p
        className={`m-0 text-sm leading-relaxed break-words whitespace-pre-wrap ${aberto ? '' : 'line-clamp-6'}`}
      >
        {texto}
      </p>
      {longo && (
        <button
          type="button"
          onClick={() => setAberto((v) => !v)}
          className="w-fit text-xs font-medium text-primaria"
        >
          {aberto ? 'Mostrar menos' : 'Ver tudo'}
        </button>
      )}
    </>
  );
}

/**
 * O que relembrar antes de atender, sempre à vista (como o topo do app antigo): o registro da
 * última sessão e o plano terapêutico.
 */
function Lembretes({
  ficha,
  contas: c,
  abrir,
}: {
  ficha: FichaPaciente;
  contas: Contas;
  abrir: (a: Aba) => void;
}) {
  const r = c.ultimoRegistro;
  return (
    <>
      <Lembrete
        titulo="Registro da última sessão"
        icone={FileText}
        acao={
          r && (
            <Link
              to="/pacientes/$id/sessoes/$sessao"
              params={{ id: ficha.id, sessao: r.id }}
              className="text-xs font-medium text-primaria no-underline"
            >
              Abrir
            </Link>
          )
        }
      >
        {r ? (
          <>
            <p className="m-0 text-xs text-texto-suave tabular-nums">
              {r.data ? dataComDia(r.data) : 'Sem data'}
              {r.presenca && ` · ${NOME_PRESENCA[r.presenca]}`}
            </p>
            <TextoRecolhido texto={r.evolucao?.trim() ?? ''} />
            {ficha.sessoes.filter((x) => x.evolucao?.trim()).length > 1 && (
              <IANaFicha
                tarefa="resumir"
                rotulo="Resumir as últimas sessões com IA"
                entrada={textoDosRegistros(ficha.sessoes)}
              />
            )}
          </>
        ) : (
          <p className="m-0 text-sm text-texto-suave">Nenhuma sessão com registro escrito ainda.</p>
        )}
      </Lembrete>
      <Lembrete
        titulo="Plano terapêutico"
        icone={Target}
        acao={
          <button
            type="button"
            onClick={() => abrir('anamnese')}
            className="text-xs font-medium text-primaria"
          >
            {ficha.planoTerapeutico ? 'Editar' : 'Escrever'}
          </button>
        }
      >
        {ficha.planoTerapeutico ? (
          <>
            <TextoRecolhido texto={ficha.planoTerapeutico} />
            {r && (
              <IANaFicha
                tarefa="plano"
                rotulo="Revisar o plano com IA"
                entrada={`Plano terapêutico atual:\n${ficha.planoTerapeutico}\n\nRegistros recentes:\n${textoDosRegistros(ficha.sessoes, 4)}`}
              />
            )}
          </>
        ) : (
          <p className="m-0 text-sm text-texto-suave">
            Ainda sem plano. Ele fica na anamnese e aparece aqui.
          </p>
        )}
      </Lembrete>
    </>
  );
}

/** Contato e documentos: no computador abaixo dos lembretes, no celular depois das abas. */
function Contato({ ficha }: { ficha: FichaPaciente }) {
  const contato: [string, string | null][] = [
    ['Celular', ficha.celular],
    ['E-mail', ficha.email],
    [
      'Emergência',
      [ficha.contato_nome, ficha.contato_telefone].filter(Boolean).join(' · ') || null,
    ],
  ];
  return (
    <>
      <Lembrete titulo="Contato" icone={Phone}>
        <dl className="m-0 flex flex-col gap-1.5">
          {contato.map(([rotulo, valor]) => (
            <div key={rotulo} className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2 text-sm">
              <dt className="text-texto-suave">{rotulo}</dt>
              <dd className="m-0 break-words">
                {valor ?? <span className="text-texto-fraco">–</span>}
              </dd>
            </div>
          ))}
        </dl>
      </Lembrete>
      <div className="overflow-hidden rounded-2xl border border-borda bg-superficie-elevada [&>section]:border-t-0">
        <DocumentosDoPaciente ficha={ficha} />
      </div>
    </>
  );
}

/** Abas da ficha: ícone e nome, rolam de lado no celular. */
function Abas<T extends string>({
  valor,
  aoMudar,
  opcoes,
}: {
  valor: T;
  aoMudar: (v: T) => void;
  opcoes: { valor: T; rotulo: string; icone: LucideIcon; contagem?: number }[];
}) {
  function teclas(e: React.KeyboardEvent, i: number) {
    const passo = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!passo) return;
    e.preventDefault();
    const proxima = opcoes[(i + passo + opcoes.length) % opcoes.length];
    if (!proxima) return;
    aoMudar(proxima.valor);
    document.getElementById(`aba-${proxima.valor}`)?.focus();
  }
  return (
    <div
      role="tablist"
      aria-label="Partes da ficha"
      className="flex gap-1 overflow-x-auto border-b border-borda px-2 pt-2"
    >
      {opcoes.map((o, i) => {
        const ativa = o.valor === valor;
        return (
          <button
            key={o.valor}
            id={`aba-${o.valor}`}
            type="button"
            role="tab"
            aria-selected={ativa}
            aria-controls={`painel-${o.valor}`}
            tabIndex={ativa ? 0 : -1}
            onClick={() => aoMudar(o.valor)}
            onKeyDown={(e) => teclas(e, i)}
            className={`-mb-px flex h-11 shrink-0 items-center gap-1.5 border-b-2 px-3 text-sm whitespace-nowrap ${
              ativa
                ? 'border-primaria font-semibold text-texto'
                : 'border-transparent font-medium text-texto-suave hover:text-texto'
            }`}
          >
            <o.icone size={16} aria-hidden className={ativa ? 'text-primaria' : ''} />
            {o.rotulo}
            {o.contagem !== undefined && (
              <span className="rounded-full bg-superficie px-1.5 text-xs text-texto-suave tabular-nums">
                {o.contagem}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Formulários criados pela psicóloga (além da anamnese e do histórico), sem os arquivados. */
function useOutrosFormularios(): ResumoModelo[] {
  const [modelos, setModelos] = useState<ResumoModelo[]>([]);
  useEffect(() => {
    pedir('listarModelos', {}).then((m) => setModelos(m.filter((x) => !x.padrao && !x.arquivado)));
  }, []);
  return modelos;
}

function AbaOutros({ pacienteId, modelos }: { pacienteId: string; modelos: ResumoModelo[] }) {
  const [escolhido, setEscolhido] = useState(modelos[0]?.id ?? '');
  const atual = modelos.find((m) => m.id === escolhido) ?? modelos[0];
  if (!atual) return null;
  return (
    <div className="flex flex-col">
      {modelos.length > 1 && (
        <div className="px-4 pt-4">
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Formulário
            <select
              value={atual.id}
              onChange={(e) => setEscolhido(e.target.value)}
              className="h-11 rounded-ui border border-transparent bg-superficie px-3 text-[15px] text-texto outline-none focus:border-primaria"
            >
              {modelos.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {modelos.length === 1 && (
        <h2 className="m-0 px-4 pt-4 text-base font-semibold">{atual.nome}</h2>
      )}
      <FormularioClinico key={atual.id} pacienteId={pacienteId} modelo={atual.id} />
    </div>
  );
}

const ICONE_PRESENCA = {
  presente: { icone: Check, classe: 'bg-sucesso-fundo text-sucesso' },
  falta: { icone: X, classe: 'bg-perigo-fundo text-perigo' },
  falta_justificada: { icone: Minus, classe: 'bg-superficie text-texto-suave' },
} as const;

/** Sessões em ordem: as marcadas para frente no alto, depois as feitas, mês a mês. */
function AbaSessoes({ ficha, hoje }: { ficha: FichaPaciente; hoje: string }) {
  if (ficha.sessoes.length === 0)
    return (
      <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
        <CalendarDays size={28} aria-hidden className="text-texto-fraco" />
        <p className="m-0 text-sm text-texto-suave">
          Nenhuma sessão ainda. Use “Nova sessão” no alto para registrar a primeira.
        </p>
      </div>
    );
  const futuras = ficha.sessoes.filter((s) => s.data !== null && s.data > hoje).reverse();
  const resto = ficha.sessoes.filter((s) => !(s.data !== null && s.data > hoje));
  const grupos: { titulo: string; sessoes: SessaoCompleta[] }[] = [];
  if (futuras.length) grupos.push({ titulo: 'Próximas', sessoes: futuras });
  for (const s of resto) {
    const titulo = s.data
      ? `${MESES_LONGOS[Number(s.data.slice(5, 7)) - 1]} de ${s.data.slice(0, 4)}`
      : 'Sem data';
    const ultimo = grupos.at(-1);
    if (ultimo && ultimo.titulo === titulo) ultimo.sessoes.push(s);
    else grupos.push({ titulo, sessoes: [s] });
  }
  return (
    <ul className="m-0 list-none p-0 pb-2" aria-label="Sessões">
      {grupos.map((g) => (
        <li key={g.titulo}>
          <h3 className="sticky top-0 m-0 bg-superficie-elevada/95 px-4 pt-3 pb-1 text-xs font-semibold tracking-wide text-texto-suave uppercase backdrop-blur">
            {g.titulo}
          </h3>
          <ul className="m-0 list-none p-0">
            {g.sessoes.map((s) => (
              <LinhaSessao
                key={s.id}
                s={s}
                pacienteId={ficha.id}
                futura={g.titulo === 'Próximas'}
              />
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

function LinhaSessao({
  s,
  pacienteId,
  futura,
}: {
  s: SessaoCompleta;
  pacienteId: string;
  futura: boolean;
}) {
  const p = s.presenca ? ICONE_PRESENCA[s.presenca] : null;
  const Icone = p?.icone ?? Clock;
  const registro = s.evolucao?.trim();
  return (
    <li>
      <Link
        to="/pacientes/$id/sessoes/$sessao"
        params={{ id: pacienteId, sessao: s.id }}
        className="mx-2 flex min-h-14 items-start gap-3 rounded-xl px-2 py-2.5 text-texto no-underline hover:bg-superficie"
      >
        <span
          aria-hidden
          className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full ${p?.classe ?? 'bg-info-fundo text-primaria'}`}
        >
          <Icone size={16} strokeWidth={2.4} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[15px] font-semibold tabular-nums">
            {s.data ? dataComDia(s.data) : 'Sem data'}
            {s.hora_inicio && <span className="font-normal"> · {s.hora_inicio}</span>}
          </span>
          <span className="text-xs font-medium text-texto-suave">
            {s.presenca ? NOME_PRESENCA[s.presenca] : futura ? 'Marcada' : 'Presença não marcada'}
          </span>
          {registro ? (
            <span className="line-clamp-2 text-sm text-texto-suave">{registro}</span>
          ) : (
            !futura && <span className="text-xs text-texto-fraco italic">Sem registro escrito</span>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          {s.valor_centavos !== null && (
            <span className="text-sm tabular-nums">{formatarReais(s.valor_centavos)}</span>
          )}
          <EtiquetaSituacao situacao={situacaoFinanceira(s)} />
        </div>
      </Link>
    </li>
  );
}

function AbaDados({ ficha }: { ficha: FichaPaciente }) {
  const planilha = usePlanilha();
  const navegar = useNavigate();
  const sessao = useSessao();
  const linhas: [string, string | null][] = [
    [
      'Nascimento',
      ficha.nascimento
        ? `${dataBr(ficha.nascimento)}${ficha.nascimento_confirmado ? '' : ' (padrão do app antigo, confira)'}`
        : null,
    ],
    ['CPF', ficha.cpf ? formatarCpf(ficha.cpf) : null],
    ['Celular', ficha.celular],
    ['E-mail', ficha.email],
    ['Sexo', ficha.sexo],
    ['Escolaridade', ficha.escolaridade],
    ['Formação', ficha.formacao],
    ['Profissão', ficha.profissao],
    ['Nacionalidade', ficha.nacionalidade],
    ['Naturalidade', ficha.naturalidade],
    [
      'Valor da sessão',
      ficha.valor_sessao_centavos !== null ? formatarReais(ficha.valor_sessao_centavos) : null,
    ],
    [
      'Contato de emergência',
      [ficha.contato_nome, ficha.contato_telefone].filter(Boolean).join(' · ') || null,
    ],
    ['Cadastrado em', ficha.cadastrado_em ? dataBr(ficha.cadastrado_em) : null],
  ];

  async function mandarParaLixeira() {
    if (!window.confirm(`Mandar ${ficha.nome} para a lixeira? Nada é apagado de verdade.`)) return;
    await pedir('arquivarPaciente', { id: ficha.id });
    await sessao.recarregar();
    await navegar({ to: '/pacientes' });
  }

  return (
    <>
      <dl className="m-0 px-4 py-2">
        {linhas.map(([rotulo, valor]) => (
          <div
            key={rotulo}
            className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 border-b border-borda-suave py-2.5"
          >
            <dt className="text-sm text-texto-suave">{rotulo}</dt>
            <dd className="m-0 text-sm break-words">
              {valor ?? <span className="text-texto-fraco">Não informado</span>}
            </dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-2 px-4 py-4">
        {planilha.aviso}
        <Botao onClick={() => planilha.baixar('sessoes', { pacienteId: ficha.id })}>
          <Download size={16} aria-hidden />
          Sessões em planilha
        </Botao>
        <Botao variante="perigo" onClick={() => void mandarParaLixeira()}>
          <Trash2 size={16} aria-hidden />
          Mandar para a lixeira
        </Botao>
      </div>
    </>
  );
}
