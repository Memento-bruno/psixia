// A agenda (redesign, 2026-10-23: "Hoje" virou "Agenda"). Dia: as sessões com a presença marcada
// num toque e o que ficou para trás sem marcar (sessão sem presença não entra nas contas de "a
// receber"). Semana: a grade de horários, com as sessões que se sobrepõem lado a lado; tocar num
// horário vazio marca uma sessão ali. Mês: quantas sessões em cada dia. As contas ficam em
// app/agenda.ts.
import { dataBr, formatarReais, hojeLocal, linkHttps, type Presenca } from '@psixia/core';
import { Botao, estiloBotao, Info, Segmentado } from '@psixia/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  CalendarClock,
  CalendarX,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Code,
  Globe,
  Inbox,
  NotebookText,
  Plus,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  agendaLembrada,
  andar,
  arrumar,
  type Compromisso,
  compromissos,
  DURACAO_PADRAO,
  diaDaSemana,
  diasDaSemana,
  externosDoDia,
  faixaDeHoras,
  minutos,
  pacienteDoCompromisso,
  pessoaDoCompromisso,
  semanasDoMes,
  type Visao,
} from '../app/agenda';
import {
  cancelarCompromisso,
  PROVEDORES_AGENDA,
  SemPermissaoDeEditar,
  useCompromissosExternos,
  useConferirAgendaAoAbrir,
  useSituacoesAgenda,
} from '../app/agendaExterna';
import { cancelarSessao } from '../app/cancelarSessao';
import { confirmavel } from '../app/confirmacao';
import { horariosLivres, sugestoes } from '../app/listaEspera';
import { gravarPreferencias, usePreferencias } from '../app/preferencias';
import { useSessao } from '../app/sessao';
import { useTelaMedia } from '../app/telaLarga';
import { pedir } from '../banco/cliente';
import { type CompromissoExterno, NOME_AGENDA_EXTERNA } from '../nuvem/calendario';
import { entrarNaNuvem } from '../nuvem/conta';
import { Situacao } from './AgendaExterna';
import { AgendaPublicaConfig } from './AgendaPublica';
import { AgendarSessao, ListaPacientesAtivos } from './AgendarSessao';
import { AntesDaSessao } from './AntesDaSessao';
import { BotoesConfirmar, EtiquetaConfirmada } from './Confirmar';
import { NOME_PRESENCA } from './comum';
import { LembretesAgenda } from './LembretesFiscais';
import { HorarioLivre, useListaEspera } from './ListaEspera';
import {
  type Arrastavel,
  type Arrasto,
  AvisoMover,
  ESTILO_ARRASTAVEL,
  idDe,
  MoverParaDia,
  ondeEsta,
  podeArrastar,
  useArrastar,
  useMover,
} from './MoverNaAgenda';

const DIA_LONGO = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
const DIA_MES = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long' });
const MES_ANO = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });
const SEMANA_CURTA = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
const data = (d: string) =>
  new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
/** Quantas sessões antigas sem presença aparecem (as mais recentes primeiro). */
const MAX_PENDENTES = 30;
/** Altura de uma hora na grade da semana, em pixels. */
const HORA_PX = 52;

// Layout novo (21/12): cada sessão é um cartão de borda inteira. Azul veio, vermelho faltou,
// cinza falta justificada; a marcar fica branco com a borda escura.
const COR: Record<Presenca | 'marcar', string> = {
  presente: 'border-primaria/15 bg-info-fundo text-texto',
  falta: 'border-negativo/35 bg-perigo-fundo text-texto',
  falta_justificada: 'border-borda bg-superficie text-texto-suave',
  marcar: 'border-texto/30 bg-superficie-elevada text-texto',
};
const cor = (c: Compromisso) => COR[c.presenca ?? 'marcar'];
/** Círculo com as iniciais e etiqueta da situação, na lista do dia. */
const COR_AVATAR: Record<Presenca | 'marcar', string> = {
  presente: 'bg-sucesso-fundo text-sucesso',
  falta: 'bg-perigo-fundo text-perigo',
  falta_justificada: 'bg-superficie text-texto-suave',
  marcar: 'bg-info-fundo text-primaria',
};
const COR_SITUACAO = COR_AVATAR;

const lembrado = agendaLembrada;

// A Agenda abre na última visão escolhida no seletor (guardada neste
// aparelho); no primeiro uso, na semana (computador e celular).
const CHAVE_VISAO = 'psixia.agenda.visao';

function visaoInicial(): Visao {
  if (lembrado.visao) return lembrado.visao;
  try {
    const v = localStorage.getItem(CHAVE_VISAO);
    if (v === 'dia' || v === 'semana' || v === 'mes') return v;
  } catch {}
  return 'semana';
}

export function TelaAgenda() {
  const { pacientes } = useSessao();
  useConferirAgendaAoAbrir();
  const hoje = hojeLocal();
  const [dia, setDiaLocal] = useState(lembrado.data ?? hoje);
  const [visao, setVisaoLocal] = useState<Visao>(visaoInicial);
  const [escolher, setEscolher] = useState<{ data: string; hora?: string } | null>(null);
  const [agendar, setAgendar] = useState<{ data: string; hora?: string } | null>(null);
  const setDia = (d: string) => {
    lembrado.data = d;
    setDiaLocal(d);
  };
  // Só a escolha no seletor fica guardada: abrir um dia pelo mês não troca a
  // visão de quem prefere o mês.
  const setVisao = (v: Visao, guardar = true) => {
    setVisaoLocal(v);
    if (!guardar) return;
    lembrado.visao = v;
    try {
      localStorage.setItem(CHAVE_VISAO, v);
    } catch {}
  };

  const titulo =
    visao === 'mes'
      ? MES_ANO.format(data(dia))
      : visao === 'semana'
        ? (() => {
            const [a, , , , , , b] = diasDaSemana(dia) as [string, ...string[]];
            const fim = b ?? a;
            // Semana que vira o mês: "26 de outubro a 1 de novembro de 2026".
            const inicio =
              a.slice(0, 7) === fim.slice(0, 7) ? `${data(a).getDate()}` : DIA_MES.format(data(a));
            return `${inicio} a ${data(fim).getDate()} de ${MES_ANO.format(data(fim))}`;
          })()
        : DIA_LONGO.format(data(dia));

  // O resumo do que está à vista (layout novo, 21/12): sessões, o previsto e o que falta marcar.
  const resumo = useMemo(() => {
    const dias = visao === 'semana' ? diasDaSemana(dia) : null;
    const de = visao === 'mes' ? `${dia.slice(0, 7)}-01` : (dias?.[0] ?? dia);
    const ate = visao === 'mes' ? `${dia.slice(0, 7)}-31` : (dias?.at(-1) ?? dia);
    const cs = compromissos(pacientes, de, ate);
    return {
      sessoes: cs.length,
      previsto: cs
        .filter((c) => c.presenca !== 'falta_justificada')
        .reduce((t, c) => t + (c.valor_centavos ?? 0), 0),
      faltas: cs.filter((c) => c.presenca === 'falta').length,
      aMarcar: cs.filter((c) => c.presenca === null && !!c.data && c.data < hoje).length,
    };
  }, [pacientes, visao, dia, hoje]);

  return (
    <>
      <header className="flex flex-col gap-3 px-4 pt-3 pb-3 lg:px-6">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
          <h1 className="titulo-tela m-0" aria-live="polite">
            <span className="sr-only">Agenda: </span>
            <span className="inline-block text-[clamp(22px,2.4vw,30px)] first-letter:uppercase">
              {titulo}
            </span>
          </h1>
          <dl className="resumo-do-dia m-0 flex flex-wrap items-baseline gap-x-5 gap-y-1 tabular-nums">
            <div>
              <dt>{visao === 'dia' ? 'Dia' : visao === 'semana' ? 'Semana' : 'Mês'}</dt>
              <dd>{resumo.sessoes === 1 ? '1 sessão' : `${resumo.sessoes} sessões`}</dd>
            </div>
            <div>
              <dt>Previsto</dt>
              <dd>{formatarReais(resumo.previsto)}</dd>
            </div>
            {resumo.faltas > 0 && (
              <div>
                <dt>Faltas</dt>
                <dd className="text-perigo">{resumo.faltas}</dd>
              </div>
            )}
            {resumo.aMarcar > 0 && (
              <div>
                <dt>A marcar</dt>
                <dd>{resumo.aMarcar}</dd>
              </div>
            )}
          </dl>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {/* Anterior | Hoje | Próximo num bloco só, como nos calendários de mesa. */}
          <div className="inline-flex h-[42px] items-stretch overflow-hidden rounded-full border border-borda bg-superficie-elevada">
            <button
              type="button"
              onClick={() => setDia(andar(dia, visao, -1))}
              aria-label="Anterior"
              className="flex w-10 items-center justify-center text-texto-suave transition-colors duration-200 ease-curva hover:bg-superficie hover:text-texto"
            >
              <ChevronLeft size={18} aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => setDia(hoje)}
              disabled={dia === hoje}
              className="border-x border-borda px-3.5 text-sm font-semibold text-texto transition-colors duration-200 ease-curva hover:bg-superficie disabled:cursor-default disabled:text-texto-suave disabled:hover:bg-transparent"
            >
              Hoje
            </button>
            <button
              type="button"
              onClick={() => setDia(andar(dia, visao, 1))}
              aria-label="Próximo"
              className="flex w-10 items-center justify-center text-texto-suave transition-colors duration-200 ease-curva hover:bg-superficie hover:text-texto"
            >
              <ChevronRight size={18} aria-hidden />
            </button>
          </div>
          {/* No celular o ⓘ fica na linha do "Hoje" (sozinho numa linha, parecia perdido); no
              computador, depois das visões. */}
          <span className="sm:order-2">
            <Info rotulo="Como ler a agenda">
              {visao === 'semana' &&
                'O + num horário que ainda vem (no celular, o + do dia) agenda uma sessão; num que já passou, registra a sessão. Para mudar de horário, arraste a sessão a marcar ou o compromisso (no toque, segure um instante antes de arrastar). '}
              Cores: branco a marcar, azul veio, vermelho faltou, cinza falta justificada. Listrado:
              ocupado na sua agenda do Google ou do Outlook.
            </Info>
          </span>
          <div className="w-full sm:order-1 sm:w-60">
            <Segmentado<Visao>
              rotulo="Visão da agenda"
              valor={visao}
              aoMudar={(v) => setVisao(v)}
              opcoes={[
                { valor: 'dia', rotulo: 'Dia' },
                { valor: 'semana', rotulo: 'Semana' },
                { valor: 'mes', rotulo: 'Mês' },
              ]}
            />
          </div>
          <div className="flex flex-wrap justify-end gap-2 sm:order-3 sm:ml-auto">
            <LinkPedidos />
            <BotaoAgendaPublica />
            <BotaoAgendaPublica incorporar />
            <Botao
              onClick={() => setAgendar({ data: dia })}
              aria-label="Agendar nova sessão"
              data-tutorial="agenda-agendar"
            >
              <CalendarClock size={16} aria-hidden />
              <span className="sm:hidden">Agendar</span>
              <span className="hidden sm:inline">Agendar nova sessão</span>
            </Botao>
            <Botao
              variante="primaria"
              onClick={() => setEscolher({ data: dia })}
              data-tutorial="agenda-nova"
            >
              <Plus size={16} strokeWidth={2.4} aria-hidden />
              Nova sessão
            </Botao>
          </div>
        </div>
      </header>
      {/* Impostos e CRP que vencem nos dias à vista (grupo B, 06/11/2026). */}
      <LembretesAgenda dia={dia} visao={visao} />
      <div className="agenda-corpo px-4 pb-6 lg:px-6">
        <div className="min-w-0">
          {visao === 'dia' && <VisaoDia dia={dia} hoje={hoje} />}
          {visao === 'semana' && (
            <VisaoSemana
              dia={dia}
              hoje={hoje}
              aoEscolherHorario={(d, hora) => {
                // O + num horário que ainda vem agenda a sessão; no que já passou, registra (pedido do
                // Bruno, 02/11). No celular o + é do dia inteiro: de hoje em diante, agenda.
                const agora = new Date();
                const passou = hora
                  ? d < hoje ||
                    (d === hoje && minutos(hora) + 60 <= agora.getHours() * 60 + agora.getMinutes())
                  : d < hoje;
                if (passou) setEscolher({ data: d, ...(hora ? { hora } : {}) });
                else setAgendar({ data: d, ...(hora ? { hora } : {}) });
              }}
            />
          )}
          {visao === 'mes' && (
            <VisaoMes
              dia={dia}
              hoje={hoje}
              aoAbrirDia={(d) => {
                setDia(d);
                setVisao('dia', false);
              }}
            />
          )}
        </div>
        <aside className="flex min-w-0 flex-col gap-3">
          <PresencaAMarcar hoje={hoje} />
          {visao !== 'mes' && <LivresNoLado dias={visao === 'dia' ? [dia] : diasDaSemana(dia)} />}
          <LigacaoAgenda />
        </aside>
      </div>
      {escolher && (
        <EscolherPaciente
          data={escolher.data}
          {...(escolher.hora ? { hora: escolher.hora } : {})}
          aoFechar={() => setEscolher(null)}
          pacientes={pacientes}
        />
      )}
      {agendar && (
        <AgendarSessao
          data={agendar.data}
          hora={agendar.hora}
          naAgenda
          aoFechar={() => setAgendar(null)}
        />
      )}
    </>
  );
}

// ─── Dia ───────────────────────────────────────────────────────────────────────────────────────

type LinhaDoDia =
  | { tipo: 'sessao'; s: Compromisso }
  | { tipo: 'externo'; e: CompromissoExterno; hora: string };

/** Sessões e compromissos de fora numa lista só, pela hora (os de dia inteiro primeiro). */
function linhasDoDia(
  doDia: readonly Compromisso[],
  externos: ReturnType<typeof externosDoDia>,
): LinhaDoDia[] {
  return [
    ...externos.diaInteiro.map((e) => ({ tipo: 'externo' as const, e, hora: '' })),
    ...[
      ...doDia.map((s) => ({ tipo: 'sessao' as const, s, chave: s.hora_inicio ?? '99' })),
      ...externos.comHora.map((x) => ({
        tipo: 'externo' as const,
        e: x.e,
        hora: horaDeMinutos(x.inicio),
        chave: horaDeMinutos(x.inicio),
      })),
    ]
      .sort((a, b) => a.chave.localeCompare(b.chave))
      .map(({ chave: _, ...l }) => l),
  ];
}

function VisaoDia({ dia, hoje }: { dia: string; hoje: string }) {
  const { pacientes } = useSessao();
  const doDia = useMemo(() => compromissos(pacientes, dia, dia), [pacientes, dia]);
  const externosBrutos = useCompromissosExternos(dia, dia);
  const externos = externosDoDia(externosBrutos, dia);
  const linhas = linhasDoDia(doDia, externos);
  // Grupo F (06/11): horários livres e a lista de espera.
  const [livre, setLivre] = useState<{ data: string; hora: string } | null>(null);
  const espera = useListaEspera();
  return (
    <div className="flex flex-col gap-3">
      <section className="rounded-2xl border border-borda bg-superficie-elevada">
        {linhas.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-info-fundo text-primaria">
              <CalendarClock size={22} aria-hidden />
            </span>
            <p className="m-0 text-sm text-texto-suave">
              Nenhuma sessão {dia === hoje ? 'hoje' : 'neste dia'}. Toque em “Nova sessão” para
              marcar uma.
            </p>
          </div>
        ) : (
          <ol
            className="m-0 list-none p-0"
            aria-label={dia === hoje ? 'Sessões de hoje' : 'Sessões do dia'}
          >
            {linhas.map((l) =>
              l.tipo === 'sessao' ? (
                <LinhaSessao
                  key={l.s.id}
                  sessao={l.s}
                  mostrarData={false}
                  aoCancelar={(data, hora) => {
                    // Só abre o aviso quando alguém da lista de espera aceita aquele horário.
                    if (sugestoes(espera.lista, data, hora).length > 0) setLivre({ data, hora });
                  }}
                />
              ) : (
                <LinhaExterna key={l.e.id} e={l.e} hora={l.hora} />
              ),
            )}
          </ol>
        )}
      </section>
      {livre && (
        <HorarioLivre data={livre.data} hora={livre.hora} aoFechar={() => setLivre(null)} />
      )}
    </div>
  );
}

/** As sessões que já passaram sem presença marcada, com Veio e Faltou num toque (coluna ao lado). */
function PresencaAMarcar({ hoje }: { hoje: string }) {
  const { pacientes, recarregar } = useSessao();
  const [gravando, setGravando] = useState<string | null>(null);
  const [todas, setTodas] = useState(false);
  const pendentes = useMemo(() => {
    const r: Compromisso[] = [];
    for (const p of pacientes)
      for (const s of p.sessoes)
        if (s.presenca === null && s.data !== null && s.data < hoje) r.push({ ...s, paciente: p });
    return r.sort((a, b) => (b.data ?? '').localeCompare(a.data ?? ''));
  }, [pacientes, hoje]);
  if (pendentes.length === 0) return null;
  async function marcar(id: string, presenca: Presenca) {
    setGravando(id);
    try {
      await pedir('marcarPresenca', { ids: [id], presenca });
      await recarregar();
    } finally {
      setGravando(null);
    }
  }
  const visiveis = pendentes.slice(0, todas ? MAX_PENDENTES : 5);
  return (
    <section
      aria-label="Presença a marcar"
      className="rounded-2xl border border-borda bg-superficie-elevada p-4 shadow-ui"
    >
      <div className="flex items-center gap-1.5 pb-1">
        <h2 className="m-0 flex items-center gap-2 text-[15px] font-semibold">
          Presença a marcar
          <span className="rounded-full bg-perigo-fundo px-2 py-px text-xs font-bold text-perigo tabular-nums">
            {pendentes.length}
          </span>
        </h2>
        <Info rotulo="Sobre a presença a marcar">
          Enquanto não marcar, a sessão não conta como recebida nem como a receber.
        </Info>
      </div>
      <ol className="m-0 flex list-none flex-col p-0">
        {visiveis.map((s) => (
          <li
            key={s.id}
            className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-borda-suave py-2.5 first:border-t-0"
          >
            <Link
              to="/pacientes/$id/sessoes/$sessao"
              params={{ id: s.paciente.id, sessao: s.id }}
              className="flex min-w-0 flex-1 basis-32 flex-col text-texto no-underline"
            >
              <span className="truncate text-sm font-semibold">{s.paciente.nome}</span>
              <span className="text-xs text-texto-suave tabular-nums">
                {s.data && dataBr(s.data)}
                {s.hora_inicio && ` · ${s.hora_inicio}`}
                {s.online && ' · online'}
              </span>
            </Link>
            <div className="flex shrink-0 gap-1.5">
              <Botao
                variante="sucesso"
                tamanho="pequeno"
                disabled={gravando === s.id}
                onClick={() => void marcar(s.id, 'presente')}
                aria-label={`${s.paciente.nome}: presente`}
              >
                Veio
              </Botao>
              <Botao
                variante="apagar"
                tamanho="pequeno"
                disabled={gravando === s.id}
                onClick={() => void marcar(s.id, 'falta')}
                aria-label={`${s.paciente.nome}: faltou`}
              >
                Faltou
              </Botao>
            </div>
          </li>
        ))}
      </ol>
      {pendentes.length > visiveis.length && (
        <Botao variante="fantasma" tamanho="pequeno" onClick={() => setTodas(true)}>
          Ver mais {Math.min(pendentes.length, MAX_PENDENTES) - visiveis.length}
        </Botao>
      )}
    </section>
  );
}

/**
 * Grupo F (06/11): os horários vazios dentro do horário de atendimento, com quantos da lista de
 * espera combinam. Tocar abre o "Horário livre" (quem avisar, com o texto pronto). No layout novo
 * fica na coluna ao lado: do dia aberto ou, na semana, dos dias que ainda vêm.
 */
function LivresNoLado({ dias }: { dias: readonly string[] }) {
  const { pacientes } = useSessao();
  const { horario } = usePreferencias();
  const { lista } = useListaEspera();
  const hoje = hojeLocal();
  const agora = useAgora();
  const agoraMin = agora.getHours() * 60 + agora.getMinutes();
  const externos = useCompromissosExternos(dias[0] as string, dias.at(-1) as string);
  const [livre, setLivre] = useState<{ data: string; hora: string } | null>(null);
  const [todos, setTodos] = useState(false);
  const livres = useMemo(
    () =>
      dias.flatMap((d) =>
        horariosLivres(pacientes, externos, horario, d, hoje, agoraMin).map((hora) => ({
          data: d,
          hora,
        })),
      ),
    [pacientes, externos, horario, dias, hoje, agoraMin],
  );
  const naLista = lista.filter((e) => !e.resolvidoEm).length;
  const umDia = dias.length === 1;
  if (!horario) {
    if (!naLista || (dias.at(-1) as string) < hoje) return null;
    return (
      <p className="m-0 flex flex-wrap items-center gap-1 rounded-2xl border border-borda bg-superficie-elevada p-4 text-xs text-texto-suave shadow-ui">
        {naLista} {naLista === 1 ? 'pessoa espera' : 'pessoas esperam'} horário.
        <Link to="/configuracoes/horarios" className="text-primaria">
          Diga seu horário de atendimento
        </Link>
        para a Agenda mostrar os horários livres.
      </p>
    );
  }
  if (!livres.length) return null;
  const visiveis = umDia || todos ? livres : livres.slice(0, 12);
  return (
    <section
      aria-label="Horários livres"
      className="flex flex-col gap-2 rounded-2xl border border-borda bg-superficie-elevada p-4 shadow-ui"
    >
      <h2 className="m-0 flex items-center gap-1.5 text-[15px] font-semibold">
        Horários livres
        <Info rotulo="Sobre os horários livres">
          Os horários vazios dentro do seu horário de atendimento (Configurações › Horários de
          atendimento). O número mostra quantas pessoas da lista de espera aceitam aquele horário.
        </Info>
        <span className="ml-auto text-xs font-normal text-texto-fraco tabular-nums">
          {livres.length} {umDia ? 'no dia' : 'na semana'}
        </span>
      </h2>
      <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
        {visiveis.map(({ data: d, hora: h }) => {
          const n = sugestoes(lista, d, h).length;
          const nome = umDia ? h : `${SEMANA_CURTA[(diaDaSemana(d) + 6) % 7]} ${h}`;
          return (
            <li key={`${d} ${h}`}>
              <button
                type="button"
                onClick={() => setLivre({ data: d, hora: h })}
                aria-label={`${nome}: ${n === 0 ? 'ninguém da lista de espera' : n === 1 ? '1 pessoa da lista de espera' : `${n} pessoas da lista de espera`}`}
                className={estiloBotao({
                  variante: n ? 'suave' : 'secundaria',
                  tamanho: 'pequeno',
                })}
              >
                <span className="tabular-nums first-letter:uppercase">{nome}</span>
                {n > 0 && (
                  <span className="rounded-full bg-primaria px-1.5 text-[11px] font-bold text-sobre-primaria tabular-nums">
                    {n}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {livres.length > visiveis.length && (
        <Botao variante="fantasma" tamanho="pequeno" onClick={() => setTodos(true)}>
          Ver mais {livres.length - visiveis.length}
        </Botao>
      )}
      {livre && (
        <HorarioLivre data={livre.data} hora={livre.hora} aoFechar={() => setLivre(null)} />
      )}
    </section>
  );
}

function LinhaSessao({
  sessao: s,
  mostrarData,
  rotular = false,
  aoSegurar,
  apagado = false,
  aoCancelar,
}: {
  sessao: Compromisso;
  mostrarData: boolean;
  /** Grupo F (06/11): o horário que ficou livre, para sugerir a lista de espera. */
  aoCancelar?: ((data: string, hora: string) => void) | undefined;
  /** Segurar e arrastar muda o horário (semana no celular). */
  aoSegurar?: Segurar | undefined;
  apagado?: boolean;
  /** Nome curto do link, como o bloco da grade da semana ("14:00, Ana, presente"). */
  rotular?: boolean;
}) {
  const { recarregar } = useSessao();
  const [gravando, setGravando] = useState(false);
  // "Antes da sessão" (06/11): o que relembrar, aberto aqui mesmo, só nas sessões que vêm.
  const [antes, setAntes] = useState(false);
  const vem = s.presenca === null && !!s.data && s.data >= hojeLocal();

  async function marcar(presenca: Presenca) {
    setGravando(true);
    try {
      await pedir('marcarPresenca', { ids: [s.id], presenca });
      await recarregar();
    } finally {
      setGravando(false);
    }
  }

  const fim = s.hora_inicio
    ? horaDeMinutos(minutos(s.hora_inicio) + (s.duracao_min ?? DURACAO_PADRAO))
    : null;
  async function cancelar() {
    setGravando(true);
    try {
      if (await cancelarSessao(s, s.paciente.nome)) {
        await recarregar();
        if (s.data && s.hora_inicio) aoCancelar?.(s.data, s.hora_inicio);
      }
    } finally {
      setGravando(false);
    }
  }
  // Agendada para hoje ou depois: dá para cancelar daqui (pedido do Bruno, 31/10).
  const cancelavel = s.presenca === null && !!s.data && s.data >= hojeLocal();
  // Veio/Faltou só a partir do dia da sessão: num dia que ainda não chegou, marcaria sem ter havido.
  const marcavel = s.presenca === null && !(s.data && s.data > hojeLocal());

  return (
    <li
      className={`group flex flex-col gap-3 border-t border-borda-suave px-4 py-3 first:border-t-0 ${apagado ? 'opacity-40' : ''}`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 sm:flex-nowrap">
        <Link
          to="/pacientes/$id/sessoes/$sessao"
          params={{ id: s.paciente.id, sessao: s.id }}
          {...(aoSegurar && podeArrastar({ tipo: 'sessao', c: s })
            ? {
                onPointerDown: (ev: React.PointerEvent<HTMLElement>) =>
                  aoSegurar(ev, { tipo: 'sessao', c: s }),
                draggable: false,
                style: ESTILO_ARRASTAVEL,
              }
            : {})}
          {...(rotular
            ? {
                'aria-label': `${s.hora_inicio ?? 'Sem hora'}, ${s.paciente.nome}, ${(s.presenca ? NOME_PRESENCA[s.presenca] : 'presença a marcar').toLowerCase()}`,
              }
            : {})}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-texto no-underline"
        >
          <span className="flex w-14 shrink-0 flex-col tabular-nums">
            <span className="text-base leading-5 font-bold">{s.hora_inicio ?? '–'}</span>
            {fim && (
              <span className="text-[11px] whitespace-nowrap text-texto-fraco">até {fim}</span>
            )}
          </span>
          <span
            className={`flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${COR_AVATAR[s.presenca ?? 'marcar']}`}
            aria-hidden
          >
            {iniciais(s.paciente.nome)}
          </span>
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate text-[15px] font-semibold group-hover:text-primaria">
              {s.paciente.nome}
            </span>
            <span className="flex flex-wrap items-center gap-1.5 text-xs text-texto-suave tabular-nums">
              {mostrarData && s.data && <span>{dataBr(s.data)}</span>}
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-px text-[11px] font-semibold ${COR_SITUACAO[s.presenca ?? 'marcar']}`}
              >
                <span className="size-1.5 rounded-full bg-current" aria-hidden />
                {s.presenca ? NOME_PRESENCA[s.presenca] : 'Presença a marcar'}
              </span>
              {s.presenca === null && s.confirmada_em && <EtiquetaConfirmada />}
              {s.online && (
                <span className="inline-flex items-center gap-1">
                  <Video size={12} aria-hidden />
                  Online
                </span>
              )}
            </span>
          </span>
        </Link>
        {(s.presenca === null || (s.online && linkHttps(s.link_reuniao))) && (
          <div className="flex shrink-0 flex-wrap gap-1.5 max-sm:w-full max-sm:justify-end">
            {confirmavel(s, hojeLocal()) && (
              <BotoesConfirmar sessao={s} paciente={s.paciente} compacto={marcavel} />
            )}
            {vem && (
              <Botao
                variante={antes ? 'suave' : 'fantasma'}
                tamanho="medio"
                icone
                aria-expanded={antes}
                onClick={() => setAntes((v) => !v)}
                aria-label={`${s.paciente.nome}: antes da sessão`}
                title="Antes da sessão"
              >
                <NotebookText size={16} aria-hidden />
              </Botao>
            )}
            {s.online && linkHttps(s.link_reuniao) && (
              <a
                href={linkHttps(s.link_reuniao) ?? undefined}
                target="_blank"
                rel="noreferrer"
                aria-label={`${s.paciente.nome}: entrar na chamada`}
                title="Entrar na chamada"
                className={estiloBotao({ variante: 'suave', tamanho: 'medio' })}
              >
                <Video size={16} aria-hidden />
                Entrar
              </a>
            )}
            {marcavel && (
              <>
                <Botao
                  variante="sucesso"
                  tamanho="medio"
                  disabled={gravando}
                  onClick={() => void marcar('presente')}
                  aria-label={`${s.paciente.nome}: presente`}
                >
                  <Check size={15} strokeWidth={2.6} aria-hidden />
                  Veio
                </Botao>
                <Botao
                  tamanho="medio"
                  disabled={gravando}
                  onClick={() => void marcar('falta')}
                  aria-label={`${s.paciente.nome}: faltou`}
                >
                  <X size={15} aria-hidden />
                  Faltou
                </Botao>
              </>
            )}
            {cancelavel && (
              <Botao
                variante="apagar"
                tamanho="medio"
                icone
                disabled={gravando}
                onClick={() => void cancelar()}
                aria-label={`${s.paciente.nome}: cancelar sessão`}
                title="Cancelar sessão"
              >
                <CalendarX size={16} aria-hidden />
              </Botao>
            )}
          </div>
        )}
      </div>
      {antes && (
        <AntesDaSessao pacienteId={s.paciente.id} titulo={`Antes da sessão: ${s.paciente.nome}`} />
      )}
    </li>
  );
}

/** Duas iniciais do nome, para o círculo da linha. */
function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/);
  const ultima = partes.length > 1 ? partes.at(-1) : '';
  return `${partes[0]?.[0] ?? ''}${ultima?.[0] ?? ''}`.toUpperCase();
}

/** De qual conta veio o compromisso (pedido do Bruno, 30/10): Google ou Outlook. */
function Conta({ e }: { e: CompromissoExterno }) {
  return (
    <span
      className={`font-semibold ${e.conta === 'Google' ? 'text-primaria' : 'text-[#0f6cbd] dark:text-[#62abf5]'}`}
    >
      {e.conta}
    </span>
  );
}

/** Um compromisso do Google Agenda ou do Outlook: tocar mostra os detalhes e deixa cancelar. */
function LinhaExterna({
  e,
  hora,
  aoSegurar,
  apagado = false,
}: {
  e: CompromissoExterno;
  hora: string;
  aoSegurar?: Segurar | undefined;
  apagado?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const item: Arrastavel = { tipo: 'externo', e };
  return (
    <li className={`border-t border-borda-suave first:border-t-0 ${apagado ? 'opacity-40' : ''}`}>
      <button
        type="button"
        onClick={() => setAberto(true)}
        {...(aoSegurar && podeArrastar(item)
          ? {
              onPointerDown: (ev: React.PointerEvent<HTMLElement>) => aoSegurar(ev, item),
              style: ESTILO_ARRASTAVEL,
            }
          : {})}
        aria-label={`${hora || 'Dia todo'}, ${e.livre ? 'livre' : 'ocupado'}: ${e.titulo} (${e.conta} · ${e.agenda})`}
        className="flex w-full items-center gap-3 px-4 py-3 text-left text-texto-suave transition-colors hover:bg-superficie"
      >
        <span className="w-14 shrink-0 text-sm font-semibold tabular-nums">
          {hora || 'dia todo'}
        </span>
        <span
          className="flex size-10 shrink-0 items-center justify-center rounded-full border border-borda"
          style={{ backgroundImage: LISTRAS }}
          aria-hidden
        >
          <CalendarClock size={16} />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-[15px] font-medium">{e.titulo}</span>
          <span className="truncate text-xs">
            <Conta e={e} /> · {e.agenda}
            {e.diaInteiro ? '' : ` · até ${e.fim.slice(11, 16)}`}
          </span>
        </span>
      </button>
      {aberto && <DetalheCompromisso e={e} aoFechar={() => setAberto(false)} />}
    </li>
  );
}

const quandoCompromisso = (e: CompromissoExterno) => {
  const dia = DIA_LONGO.format(data(e.inicio.slice(0, 10)));
  return e.diaInteiro
    ? `${dia}, dia todo`
    : `${dia}, ${e.inicio.slice(11, 16)} a ${e.fim.slice(11, 16)}`;
};

/**
 * Os detalhes de um compromisso do Google Agenda ou do Outlook, com o cancelar (pedido do Bruno,
 * 31/10). Sempre pergunta antes. No repetido, cancela só esta vez.
 */
function DetalheCompromisso({ e, aoFechar }: { e: CompromissoExterno; aoFechar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const { pacientes } = useSessao();
  const navegar = useNavigate();
  // Grupo F (06/11): "Transformar em sessão" (quem marcou pela página de agendamento, por exemplo).
  const [transformar, setTransformar] = useState(false);
  const achado = useMemo(() => pacienteDoCompromisso(e, pacientes), [e, pacientes]);
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState<string>();
  const [semPermissao, setSemPermissao] = useState(false);
  useEffect(() => {
    dialogo.current?.showModal();
  }, []);

  async function cancelar() {
    const pergunta = `Cancelar “${e.titulo}” (${quandoCompromisso(e)}) no ${e.conta === 'Google' ? 'Google Agenda' : 'Outlook'}?\n\nSe ele se repete, só esta vez é cancelada. Se você convidou alguém, a pessoa recebe o aviso de cancelamento.`;
    if (!window.confirm(pergunta)) return;
    setErro(undefined);
    setSemPermissao(false);
    setGravando(true);
    try {
      await cancelarCompromisso(e);
      dialogo.current?.close();
    } catch (x) {
      setErro((x as Error).message);
      setSemPermissao(x instanceof SemPermissaoDeEditar);
    } finally {
      setGravando(false);
    }
  }

  async function darPermissao() {
    setErro(undefined);
    try {
      // Ainda dentro do toque (o Safari do iPhone bloqueia a janela depois de uma espera).
      await entrarNaNuvem('google', false, 'agenda');
      setSemPermissao(false);
      await cancelar();
    } catch (x) {
      setErro(
        (x as Error).message === 'janela_bloqueada'
          ? 'O navegador não deixou abrir a janela do Google. Libere as janelas do Psixia e tente de novo.'
          : (x as Error).message,
      );
    }
  }

  if (transformar)
    return (
      <AgendarSessao
        data={e.inicio.slice(0, 10)}
        hora={e.inicio.slice(11, 16)}
        pacienteId={achado?.paciente.id}
        naAgenda
        aoAgendado={() => void gravarPreferencias({ convertidos: [e.id] })}
        aoFechar={aoFechar}
      />
    );

  return (
    <dialog
      ref={dialogo}
      onClose={aoFechar}
      aria-label="Compromisso"
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-borda bg-superficie-elevada p-0 text-texto shadow-ui backdrop:bg-black/40"
    >
      <div className="flex flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="m-0 text-base font-semibold break-words">{e.titulo}</h2>
            <p className="m-0 text-sm text-texto-suave first-letter:uppercase">
              {quandoCompromisso(e)}
            </p>
            <p className="m-0 text-sm text-texto-suave">
              <Conta e={e} /> · {e.agenda}
              {e.livre ? ' · livre' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => dialogo.current?.close()}
            aria-label="Fechar"
            className={estiloBotao({ variante: 'fantasma', tamanho: 'pequeno', icone: true })}
          >
            <X size={16} aria-hidden />
          </button>
        </div>
        {!e.diaInteiro && (
          <div className="flex flex-col gap-2 rounded-ui bg-superficie p-3">
            <p className="m-0 flex items-center gap-1.5 text-sm">
              {achado ? (
                <span>
                  Paciente: <strong>{achado.paciente.nome}</strong>
                  {achado.por === 'email' ? ' (pelo e-mail)' : ' (pelo nome)'}
                </span>
              ) : (
                <span>Nenhum paciente com este nome ou e-mail.</span>
              )}
              <Info rotulo="Sobre transformar em sessão">
                Agenda uma sessão no Psixia neste horário e tira o compromisso da Agenda do Psixia,
                para não aparecer duas vezes. Na sua agenda do Google ou do Outlook ele continua: se
                quiser, apague por lá.
              </Info>
            </p>
            <div className="flex flex-wrap gap-2">
              <Botao variante="primaria" onClick={() => setTransformar(true)}>
                <CalendarClock size={16} aria-hidden />
                Transformar em sessão
              </Botao>
              {!achado && (
                <Botao
                  onClick={() => {
                    const p = pessoaDoCompromisso(e);
                    dialogo.current?.close();
                    void navegar({
                      to: '/pacientes/novo',
                      search: {
                        ...(p.nome ? { nome: p.nome } : {}),
                        ...(p.email ? { email: p.email } : {}),
                      },
                    });
                  }}
                >
                  <UserPlus size={16} aria-hidden />
                  Cadastrar paciente
                </Botao>
              )}
            </div>
          </div>
        )}
        {e.podeCancelar ? (
          <button
            type="button"
            disabled={gravando}
            onClick={() => void cancelar()}
            className={estiloBotao({ variante: 'perigo' })}
          >
            <CalendarX size={16} aria-hidden />
            {gravando ? 'Cancelando…' : 'Cancelar compromisso'}
          </button>
        ) : (
          <p className="m-0 text-sm text-texto-suave">
            A agenda “{e.agenda}” é só de leitura: o Psixia não pode cancelar este compromisso.
          </p>
        )}
        {erro && (
          <p role="alert" className="m-0 rounded-ui bg-perigo-fundo px-3 py-2 text-sm text-texto">
            {erro}
          </p>
        )}
        {semPermissao && (
          <button
            type="button"
            onClick={() => void darPermissao()}
            className={estiloBotao({ variante: 'primaria' })}
          >
            Dar a permissão no Google
          </button>
        )}
      </div>
    </dialog>
  );
}

/** Minutos do dia em "HH:MM"; o que passa da meia-noite volta a contar do zero (23:30 + 50 = 00:20). */
const horaDeMinutos = (m: number) => {
  const doDia = ((m % (24 * 60)) + 24 * 60) % (24 * 60);
  return `${String(Math.floor(doDia / 60)).padStart(2, '0')}:${String(doDia % 60).padStart(2, '0')}`;
};

/** Listras cinza: horário ocupado em outra agenda. */
const LISTRAS =
  'repeating-linear-gradient(135deg, transparent 0 6px, color-mix(in oklab, var(--texto-fraco) 14%, transparent) 6px 8px)';

// ─── Semana ────────────────────────────────────────────────────────────────────────────────────

const doisDigitos = (n: number) => String(n).padStart(2, '0');

function useAgora() {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setAgora(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  return agora;
}

function VisaoSemana({
  dia,
  hoje,
  aoEscolherHorario,
}: {
  dia: string;
  hoje: string;
  aoEscolherHorario: (data: string, hora: string) => void;
}) {
  const { pacientes } = useSessao();
  const dias = diasDaSemana(dia);
  const doDomingo = dias[6] as string;
  const daSemana = useMemo(
    () => compromissos(pacientes, dias[0] as string, doDomingo),
    [pacientes, dias[0], doDomingo],
  );
  const externos = useCompromissosExternos(dias[0] as string, doDomingo);
  const externosPorDia = useMemo(
    () => new Map(dias.map((d) => [d, externosDoDia(externos, d)])),
    [externos, dias[0]],
  );
  // Domingo só aparece quando tem sessão ou compromisso.
  const noDomingo = externosPorDia.get(doDomingo);
  const visiveis =
    daSemana.some((c) => c.data === doDomingo) ||
    noDomingo?.comHora.length ||
    noDomingo?.diaInteiro.length
      ? dias
      : dias.slice(0, 6);
  // Compromissos longos (viagem, plantão) não esticam a grade até a madrugada.
  const { de, ate } = faixaDeHoras(
    daSemana,
    visiveis
      .flatMap((d) => externosPorDia.get(d)?.comHora ?? [])
      .filter((x) => x.fim - x.inicio < 12 * 60),
  );
  const horas = Array.from({ length: ate - de }, (_, i) => de + i);
  const agora = useAgora();
  const minutoAgora = agora.getHours() * 60 + agora.getMinutes();
  const largo = useTelaMedia();

  // A grade ocupa a altura que sobra na tela (sem espaço vazio embaixo); nunca menos que HORA_PX por hora.
  const grade = useRef<HTMLDivElement>(null);
  const [horaPx, setHoraPx] = useState(HORA_PX);
  useLayoutEffect(() => {
    const ajustar = () => {
      const topo = grade.current?.getBoundingClientRect().top ?? 0;
      const sobra = window.innerHeight - topo - 64; // legenda e respiro
      setHoraPx(Math.max(HORA_PX, Math.floor(sobra / Math.max(1, ate - de))));
    };
    ajustar();
    window.addEventListener('resize', ajustar);
    return () => window.removeEventListener('resize', ajustar);
  }, [ate, de]);

  // Arrastar para mudar de horário (pedido do Bruno, 02/11).
  const { mover, aviso, fecharAviso } = useMover();
  const [paraDia, setParaDia] = useState<{ item: Arrastavel; data: string } | null>(null);
  const alvoNaGrade = (a: Arrasto): { data: string; inicio: number } | null => {
    const colunas = grade.current?.querySelectorAll<HTMLElement>('[data-dia]') ?? [];
    for (const col of colunas) {
      const r = col.getBoundingClientRect();
      if (a.ponto.x < r.left || a.ponto.x >= r.right) continue;
      const { duracao } = ondeEsta(a.item);
      const bruto = de * 60 + ((a.ponto.y - a.pegouEm - r.top) / horaPx) * 60;
      const teto = Math.min(ate * 60 - 15, 24 * 60 - duracao);
      const inicio = Math.max(de * 60, Math.min(teto, Math.round(bruto / 15) * 15));
      return { data: col.dataset.dia as string, inicio };
    }
    return null;
  };
  const diaNaLista = (p: { x: number; y: number }): string | null => {
    const el = document.elementFromPoint(p.x, p.y)?.closest<HTMLElement>('[data-dia]');
    return el?.dataset.dia ?? null;
  };
  const { arrasto, iniciar } = useArrastar((a) => {
    if (largo) {
      const alvo = alvoNaGrade(a);
      if (alvo) void mover(a.item, alvo.data, alvo.inicio);
      return;
    }
    const d = diaNaLista(a.ponto);
    if (d) setParaDia({ item: a.item, data: d });
  });
  const alvo = arrasto && largo ? alvoNaGrade(arrasto) : null;
  const arrastando = arrasto ? idDe(arrasto.item) : null;
  const extras = (
    <>
      {arrasto && !largo && (
        <div
          aria-hidden
          className="pointer-events-none fixed z-50 max-w-[60vw] -translate-x-1/2 -translate-y-full truncate rounded-full bg-primaria px-3 py-1.5 text-xs font-semibold text-sobre-primaria shadow-ui"
          style={{ left: arrasto.ponto.x, top: arrasto.ponto.y - 12 }}
        >
          {arrasto.item.tipo === 'sessao' ? arrasto.item.c.paciente.nome : arrasto.item.e.titulo}
        </div>
      )}
      {paraDia && (
        <MoverParaDia
          item={paraDia.item}
          data={paraDia.data}
          aoMover={(d, inicio) => void mover(paraDia.item, d, inicio)}
          aoFechar={() => setParaDia(null)}
        />
      )}
      <AvisoMover aviso={aviso} aoFechar={fecharAviso} />
    </>
  );

  // No celular a semana vira uma lista de dias que desce com a tela (pedido do Bruno, 31/10): a
  // grade de 7 colunas não cabe e obrigava a deslizar para o lado.
  if (!largo)
    return (
      <>
        <SemanaEmLista
          dias={visiveis}
          hoje={hoje}
          daSemana={daSemana}
          externosPorDia={externosPorDia}
          aoMarcar={(d) => aoEscolherHorario(d, '')}
          aoSegurar={iniciar}
          arrastando={arrastando}
          diaSobre={arrasto ? diaNaLista(arrasto.ponto) : null}
        />
        {extras}
      </>
    );

  return (
    <div>
      {extras}
      <div className="overflow-x-auto rounded-2xl border border-borda bg-superficie-elevada">
        <div className="min-w-[44rem]">
          <div
            className="grid border-b border-borda"
            style={{ gridTemplateColumns: `3.5rem repeat(${visiveis.length}, minmax(0, 1fr))` }}
          >
            <span />
            {visiveis.map((d, i) => {
              const n = daSemana.filter((c) => c.data === d).length;
              return (
                <div
                  key={d}
                  className={`flex flex-col items-center gap-0.5 border-l border-borda-suave py-2.5 text-xs ${d === hoje ? 'bg-info-fundo/40 text-primaria' : 'text-texto-suave'}`}
                >
                  <span className="text-[11px] font-semibold tracking-wide uppercase">
                    {SEMANA_CURTA[i]}
                  </span>
                  <span
                    className={`flex size-9 items-center justify-center rounded-full text-lg font-bold tabular-nums ${d === hoje ? 'bg-primaria text-sobre-primaria shadow-ui' : 'text-texto'}`}
                  >
                    {Number(d.slice(8, 10))}
                  </span>
                  <span
                    className={`rounded-full px-2 text-[11px] tabular-nums ${n ? 'bg-superficie font-semibold text-texto-suave' : 'text-texto-fraco'}`}
                  >
                    {n ? `${n} ${n === 1 ? 'sessão' : 'sessões'}` : 'livre'}
                  </span>
                </div>
              );
            })}
          </div>
          {(daSemana.some((c) => !c.hora_inicio) ||
            visiveis.some((d) => externosPorDia.get(d)?.diaInteiro.length)) && (
            <div
              className="grid border-b border-borda"
              style={{ gridTemplateColumns: `3.5rem repeat(${visiveis.length}, minmax(0, 1fr))` }}
            >
              <span className="px-1 py-1.5 text-right text-[10px] leading-tight text-texto-fraco">
                dia todo
              </span>
              {visiveis.map((d) => (
                <div key={d} className="flex flex-col gap-1 p-1">
                  {externosPorDia.get(d)?.diaInteiro.map((e) => (
                    <BlocoExterno key={e.id} e={e} />
                  ))}
                  {daSemana
                    .filter((c) => c.data === d && !c.hora_inicio)
                    .map((c) => (
                      <BlocoSessao key={c.id} c={c} />
                    ))}
                </div>
              ))}
            </div>
          )}
          <div
            ref={grade}
            className="relative grid"
            style={{ gridTemplateColumns: `3.5rem repeat(${visiveis.length}, minmax(0, 1fr))` }}
          >
            <div>
              {horas.map((h) => (
                <div
                  key={h}
                  className="relative pr-2 text-right text-[11px] text-texto-fraco tabular-nums"
                  style={{ height: horaPx }}
                >
                  <span className="relative -top-2">{h > de ? `${doisDigitos(h)}:00` : ''}</span>
                </div>
              ))}
            </div>
            {visiveis.map((d) => {
              const naGrade = arrumar<
                { tipo: 'sessao'; c: Compromisso } | { tipo: 'externo'; e: CompromissoExterno }
              >([
                ...daSemana
                  .filter((c) => c.data === d && c.hora_inicio)
                  .map((c) => {
                    const inicio = minutos(c.hora_inicio as string);
                    return {
                      c: { tipo: 'sessao' as const, c },
                      inicio,
                      // A grade vai até a meia-noite: o que passa dela não estica a coluna.
                      fim: Math.min(inicio + (c.duracao_min ?? DURACAO_PADRAO), ate * 60),
                    };
                  }),
                ...(externosPorDia.get(d)?.comHora ?? []).map((x) => ({
                  c: { tipo: 'externo' as const, e: x.e },
                  inicio: Math.max(x.inicio, de * 60),
                  fim: Math.min(x.fim, ate * 60),
                })),
              ]).filter((g) => g.fim > g.inicio);
              return (
                <div
                  key={d}
                  data-dia={d}
                  className={`relative border-l border-borda-suave ${d === hoje ? 'bg-info-fundo/30' : ''}`}
                >
                  {horas.map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => aoEscolherHorario(d, `${doisDigitos(h)}:00`)}
                      aria-label={`Marcar sessão em ${dataBr(d)} às ${doisDigitos(h)}:00`}
                      className="group/hora flex w-full items-start justify-end border-t border-borda-suave p-1 text-primaria transition-colors hover:bg-info-fundo/50"
                      style={{ height: horaPx }}
                    >
                      <Plus
                        size={14}
                        strokeWidth={2.4}
                        aria-hidden
                        className="opacity-0 transition-opacity group-hover/hora:opacity-100"
                      />
                    </button>
                  ))}
                  {naGrade.map((g) => (
                    <div
                      key={g.c.tipo === 'sessao' ? g.c.c.id : g.c.e.id}
                      className="absolute px-0.5"
                      style={{
                        top: ((g.inicio - de * 60) / 60) * horaPx,
                        height: Math.max(22, ((g.fim - g.inicio) / 60) * horaPx - 2),
                        left: `${(g.coluna / g.colunas) * 100}%`,
                        width: `${100 / g.colunas}%`,
                      }}
                    >
                      {g.c.tipo === 'sessao' ? (
                        <BlocoSessao
                          c={g.c.c}
                          cheio
                          aoSegurar={iniciar}
                          apagado={arrastando === g.c.c.id}
                        />
                      ) : (
                        <BlocoExterno
                          e={g.c.e}
                          cheio
                          aoSegurar={iniciar}
                          apagado={arrastando === g.c.e.id}
                        />
                      )}
                    </div>
                  ))}
                  {alvo?.data === d && arrasto && (
                    <div
                      aria-hidden
                      className="pointer-events-none absolute inset-x-0.5 z-20 flex flex-col overflow-hidden rounded-lg border-2 border-dashed border-primaria bg-info-fundo/90 px-2 py-1 text-[11px] leading-tight text-texto shadow-ui"
                      style={{
                        top: ((alvo.inicio - de * 60) / 60) * horaPx,
                        height: Math.max(22, (ondeEsta(arrasto.item).duracao / 60) * horaPx - 2),
                      }}
                    >
                      <span className="truncate text-xs font-semibold">
                        {arrasto.item.tipo === 'sessao'
                          ? arrasto.item.c.paciente.nome
                          : arrasto.item.e.titulo}
                      </span>
                      <span className="font-semibold text-primaria tabular-nums">
                        {horaDeMinutos(alvo.inicio)} a{' '}
                        {horaDeMinutos(
                          Math.min(24 * 60 - 1, alvo.inicio + ondeEsta(arrasto.item).duracao),
                        )}
                      </span>
                    </div>
                  )}
                  {d === hoje && minutoAgora >= de * 60 && minutoAgora <= ate * 60 && (
                    <div
                      aria-hidden
                      className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-perigo"
                      style={{ top: ((minutoAgora - de * 60) / 60) * horaPx }}
                    >
                      <span className="absolute -top-1 -left-1 size-2.5 rounded-full bg-perigo" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-3 text-xs text-texto-suave">
        <span>+ no futuro agenda, no passado registra. Arraste para mudar de horário.</span>
        <ul aria-label="Legenda" className="m-0 flex list-none flex-wrap gap-x-3 gap-y-1 p-0">
          {LEGENDA.map((l) => (
            <li key={l.rotulo} className="inline-flex items-center gap-1.5">
              <span
                className={`size-3 rounded-[4px] border ${l.classe}`}
                style={l.listras ? { backgroundImage: LISTRAS } : undefined}
                aria-hidden
              />
              {l.rotulo}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const DIA_DA_SEMANA = new Intl.DateTimeFormat('pt-BR', { weekday: 'long' });

function SemanaEmLista({
  dias,
  hoje,
  daSemana,
  externosPorDia,
  aoMarcar,
  aoSegurar,
  arrastando,
  diaSobre,
}: {
  dias: readonly string[];
  hoje: string;
  daSemana: readonly Compromisso[];
  externosPorDia: Map<string, ReturnType<typeof externosDoDia>>;
  aoMarcar: (data: string) => void;
  aoSegurar: Segurar;
  arrastando: string | null;
  diaSobre: string | null;
}) {
  return (
    <div className="flex flex-col gap-3">
      {dias.map((d) => {
        const sessoes = daSemana.filter((c) => c.data === d);
        const linhas = linhasDoDia(
          sessoes,
          externosPorDia.get(d) ?? { diaInteiro: [], comHora: [] },
        );
        const ehHoje = d === hoje;
        return (
          <section
            key={d}
            data-dia={d}
            aria-label={DIA_LONGO.format(data(d))}
            className={`rounded-2xl border bg-superficie-elevada transition-shadow ${diaSobre === d ? 'border-primaria ring-2 ring-primaria/40' : ehHoje ? 'border-primaria/40' : 'border-borda'}`}
          >
            <header className="flex items-center gap-3 px-4 py-2.5">
              <span
                className={`flex size-9 shrink-0 items-center justify-center rounded-full text-base font-bold tabular-nums ${ehHoje ? 'bg-primaria text-sobre-primaria' : 'bg-superficie text-texto'}`}
              >
                {Number(d.slice(8, 10))}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-semibold first-letter:uppercase">
                  {DIA_DA_SEMANA.format(data(d))}
                  {ehHoje ? ' · hoje' : ''}
                </span>
                <span className="text-xs text-texto-suave">
                  {sessoes.length
                    ? `${sessoes.length} ${sessoes.length === 1 ? 'sessão' : 'sessões'}`
                    : 'Nenhuma sessão'}
                </span>
              </span>
              <button
                type="button"
                onClick={() => aoMarcar(d)}
                aria-label={`Marcar sessão em ${dataBr(d)}`}
                className={estiloBotao({ tamanho: 'medio', icone: true })}
              >
                <Plus size={18} aria-hidden />
              </button>
            </header>
            {linhas.length > 0 && (
              <ol className="m-0 list-none border-t border-borda-suave p-0">
                {linhas.map((l) =>
                  l.tipo === 'sessao' ? (
                    <LinhaSessao
                      key={l.s.id}
                      sessao={l.s}
                      mostrarData={false}
                      rotular
                      aoSegurar={aoSegurar}
                      apagado={arrastando === l.s.id}
                    />
                  ) : (
                    <LinhaExterna
                      key={l.e.id}
                      e={l.e}
                      hora={l.hora}
                      aoSegurar={aoSegurar}
                      apagado={arrastando === l.e.id}
                    />
                  ),
                )}
              </ol>
            )}
          </section>
        );
      })}
    </div>
  );
}

const LEGENDA = [
  { rotulo: 'A marcar', classe: COR.marcar },
  { rotulo: 'Veio', classe: COR.presente },
  { rotulo: 'Faltou', classe: COR.falta },
  { rotulo: 'Falta justificada', classe: COR.falta_justificada },
  {
    rotulo: 'Ocupado no Google ou Outlook',
    classe: 'border-dashed border-texto-fraco bg-superficie',
    listras: true,
  },
];

type Segurar = (ev: React.PointerEvent<HTMLElement>, item: Arrastavel) => void;

function BlocoSessao({
  c,
  cheio = false,
  aoSegurar,
  apagado = false,
}: {
  c: Compromisso;
  cheio?: boolean;
  aoSegurar?: Segurar;
  apagado?: boolean;
}) {
  const situacao = c.presenca
    ? NOME_PRESENCA[c.presenca]
    : `presença a marcar${c.confirmada_em ? ', confirmada' : ''}`;
  const item: Arrastavel = { tipo: 'sessao', c };
  const arrastavel = !!aoSegurar && podeArrastar(item);
  return (
    <Link
      to="/pacientes/$id/sessoes/$sessao"
      params={{ id: c.paciente.id, sessao: c.id }}
      {...(arrastavel
        ? {
            onPointerDown: (ev: React.PointerEvent<HTMLElement>) => aoSegurar?.(ev, item),
            draggable: false,
            style: ESTILO_ARRASTAVEL,
          }
        : {})}
      aria-label={`${c.hora_inicio ?? 'Sem hora'}, ${c.paciente.nome}, ${situacao.toLowerCase()}`}
      title={`${c.hora_inicio ?? ''} ${c.paciente.nome} · ${situacao}`}
      className={`bloco-agenda flex flex-col overflow-hidden rounded-[10px] border px-2 py-1 text-[11px] leading-tight no-underline ${cor(c)} ${cheio ? 'h-full' : ''} ${arrastavel ? 'cursor-grab active:cursor-grabbing' : ''} ${apagado ? 'opacity-40' : ''}`}
    >
      <span className="truncate text-xs font-semibold">{c.paciente.nome}</span>
      {c.hora_inicio && (
        <span className="flex items-center gap-1 truncate opacity-75 tabular-nums">
          {c.hora_inicio}
          {c.online && <Video size={11} aria-hidden />}
          {!c.presenca && c.confirmada_em && <CheckCheck size={11} aria-hidden />}
        </span>
      )}
    </Link>
  );
}

function BlocoExterno({
  e,
  cheio = false,
  aoSegurar,
  apagado = false,
}: {
  e: CompromissoExterno;
  cheio?: boolean;
  aoSegurar?: Segurar;
  apagado?: boolean;
}) {
  const hora = e.diaInteiro ? 'Dia todo' : `${e.inicio.slice(11, 16)} a ${e.fim.slice(11, 16)}`;
  const [aberto, setAberto] = useState(false);
  const item: Arrastavel = { tipo: 'externo', e };
  const arrastavel = !!aoSegurar && podeArrastar(item);
  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        onPointerDown={arrastavel ? (ev) => aoSegurar?.(ev, item) : undefined}
        aria-label={`${hora}, ${e.livre ? 'livre' : 'ocupado'}: ${e.titulo} (${e.conta} · ${e.agenda})`}
        title={`${hora} · ${e.titulo} · ${e.conta} · ${e.agenda}${e.livre ? ' · livre' : ''}`}
        className={`flex w-full flex-col overflow-hidden rounded-lg border border-l-[3px] border-borda border-l-texto-fraco bg-superficie px-1.5 py-1 text-left text-[11px] leading-tight text-texto-suave hover:brightness-95 ${cheio ? 'h-full' : ''} ${e.livre ? 'border-dashed opacity-80' : ''} ${arrastavel ? 'cursor-grab active:cursor-grabbing' : ''} ${apagado ? 'opacity-40' : ''}`}
        // Listras = ocupado; o marcado como livre no Google ou no Outlook fica liso e tracejado.
        style={{
          ...(e.livre ? {} : { backgroundImage: LISTRAS }),
          ...(arrastavel ? ESTILO_ARRASTAVEL : {}),
        }}
      >
        <span className="truncate font-semibold">{e.titulo}</span>
        <span className="truncate tabular-nums opacity-75">
          <Conta e={e} />
          {e.diaInteiro ? '' : ` · ${hora}`}
        </span>
      </button>
      {aberto && <DetalheCompromisso e={e} aoFechar={() => setAberto(false)} />}
    </>
  );
}

// ─── Mês ───────────────────────────────────────────────────────────────────────────────────────

function VisaoMes({
  dia,
  hoje,
  aoAbrirDia,
}: {
  dia: string;
  hoje: string;
  aoAbrirDia: (d: string) => void;
}) {
  const { pacientes } = useSessao();
  const semanas = semanasDoMes(dia);
  const primeiro = semanas[0]?.[0] ?? dia;
  const ultimo = semanas.at(-1)?.at(-1) ?? dia;
  const porDia = useMemo(() => {
    const m = new Map<string, Compromisso[]>();
    for (const c of compromissos(pacientes, primeiro, ultimo)) {
      const l = m.get(c.data as string);
      if (l) l.push(c);
      else m.set(c.data as string, [c]);
    }
    return m;
  }, [pacientes, primeiro, ultimo]);
  const mes = dia.slice(0, 7);
  const externos = useCompromissosExternos(primeiro, ultimo);

  return (
    <div>
      <div className="overflow-hidden rounded-2xl border border-borda bg-superficie-elevada">
        <div className="grid grid-cols-7 border-b border-borda">
          {SEMANA_CURTA.map((s) => (
            <span
              key={s}
              className="py-2.5 text-center text-[11px] font-semibold tracking-wide text-texto-suave uppercase"
            >
              {s}
            </span>
          ))}
        </div>
        {semanas.map((semana) => (
          <div
            key={semana[0]}
            className="grid grid-cols-7 border-b border-borda-suave last:border-b-0"
          >
            {semana.map((d) => {
              const cs = porDia.get(d) ?? [];
              const ex = externosDoDia(externos, d);
              const deFora = [...ex.diaInteiro, ...ex.comHora.map((x) => x.e)];
              const fora = d.slice(0, 7) !== mes;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => aoAbrirDia(d)}
                  aria-label={`${dataBr(d)}: ${cs.length} ${cs.length === 1 ? 'sessão' : 'sessões'}${
                    deFora.length
                      ? `, ${deFora.length} ${deFora.length === 1 ? 'compromisso' : 'compromissos'} na sua agenda`
                      : ''
                  }`}
                  className={`flex min-h-16 flex-col items-stretch gap-1 border-l border-borda-suave p-1.5 text-left transition-colors first:border-l-0 hover:bg-info-fundo/40 md:min-h-28 ${fora ? 'bg-fundo/60 text-texto-fraco' : ''} ${d === hoje ? 'bg-info-fundo/30' : ''}`}
                >
                  <span
                    className={`flex size-7 items-center justify-center self-start rounded-full text-xs font-semibold tabular-nums ${d === hoje ? 'bg-primaria font-bold text-sobre-primaria shadow-ui' : ''}`}
                  >
                    {Number(d.slice(8, 10))}
                  </span>
                  {/* No celular, só um número; no computador, as três primeiras sessões. */}
                  {cs.length > 0 && (
                    <span className="rounded-full bg-info-fundo px-1.5 text-center text-[11px] font-semibold text-primaria md:hidden">
                      {cs.length}
                    </span>
                  )}
                  {deFora.length > 0 && (
                    <span
                      className="h-1.5 rounded-full md:hidden"
                      style={{ background: 'var(--texto-fraco)', opacity: 0.5 }}
                      aria-hidden
                    />
                  )}
                  <span className="hidden flex-col gap-0.5 md:flex">
                    {cs.slice(0, 3).map((c) => (
                      <span
                        key={c.id}
                        className={`truncate rounded-md border-l-2 px-1.5 py-px text-[11px] leading-4 ${cor(c)}`}
                      >
                        <span className="tabular-nums opacity-75">{c.hora_inicio ?? ''}</span>{' '}
                        {c.paciente.nome.split(' ')[0]}
                      </span>
                    ))}
                    {deFora.slice(0, Math.max(0, 3 - cs.length)).map((e) => (
                      <span
                        key={e.id}
                        title={`${e.titulo} · ${e.conta} · ${e.agenda}`}
                        className="truncate rounded-md border-l-2 border-l-texto-fraco bg-superficie px-1.5 py-px text-[11px] leading-4 text-texto-suave"
                        style={{ backgroundImage: LISTRAS }}
                      >
                        <Conta e={e} />{' '}
                        <span className="tabular-nums opacity-75">
                          {e.diaInteiro ? '' : e.inicio.slice(11, 16)}
                        </span>{' '}
                        {e.titulo}
                      </span>
                    ))}
                    {cs.length + deFora.length > 3 && (
                      <span className="px-1 text-[11px] font-semibold text-primaria">
                        +{cs.length + deFora.length - 3} mais
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Nova sessão: escolher o paciente ──────────────────────────────────────────────────────────

export function EscolherPaciente({
  data: d,
  hora,
  pacientes,
  aoFechar,
}: {
  data: string;
  hora?: string;
  pacientes: ReturnType<typeof useSessao>['pacientes'];
  aoFechar: () => void;
}) {
  const navegar = useNavigate();
  const dialogo = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialogo.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialogo}
      onClose={aoFechar}
      aria-label="Escolher o paciente"
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-borda bg-superficie-elevada p-0 text-texto shadow-ui backdrop:bg-black/40"
    >
      <div className="flex flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="m-0 text-base font-semibold">Nova sessão</h2>
            <p className="m-0 text-sm text-texto-suave">
              {DIA_LONGO.format(data(d))}
              {hora ? ` às ${hora}` : ''}. Para quem?
            </p>
          </div>
          <Botao
            variante="fantasma"
            tamanho="pequeno"
            icone
            onClick={() => dialogo.current?.close()}
            aria-label="Fechar"
          >
            <X size={16} aria-hidden />
          </Botao>
        </div>
        <ListaPacientesAtivos
          pacientes={pacientes}
          aoEscolher={(id) => {
            dialogo.current?.close();
            void navegar({
              to: '/pacientes/$id/sessoes/nova',
              params: { id },
              search: { data: d, ...(hora ? { hora } : {}) },
            });
          }}
        />
      </div>
    </dialog>
  );
}

/** Com o Google Agenda e/ou o Outlook ligados, mostra se estão em dia (e leva às configurações). */
function LigacaoAgenda() {
  const s = useSituacoesAgenda();
  const ligadas = PROVEDORES_AGENDA.filter((p) => s[p].tipo !== 'desligada');
  if (ligadas.length === 0) return null;
  return (
    <>
      {ligadas.map((p) => (
        <Link key={p} to="/configuracoes/agenda" className={estiloBotao({ tamanho: 'medio' })}>
          <span className="font-semibold">{NOME_AGENDA_EXTERNA[p]}</span>
          <Situacao provedor={p} />
        </Link>
      ))}
    </>
  );
}

/** Agenda pública (ADR 0028): o atalho para os pedidos de horário, com quantos estão esperando. */
function LinkPedidos() {
  const [novos, setNovos] = useState<number | null>(null);
  const [tem, setTem] = useState(false);
  useEffect(() => {
    void pedir('obterAgendaPublica', {}).then((c) => setTem(!!c));
    void pedir('contarPedidosNovos', {}).then(setNovos);
  }, []);
  if (!tem && !novos) return null;
  const rotulo = novos
    ? `Pedidos de horário (${novos} novo${novos > 1 ? 's' : ''})`
    : 'Pedidos de horário';
  return (
    <Link to="/agenda/pedidos" aria-label={rotulo} title={rotulo} className={estiloBotao({})}>
      <Inbox size={16} aria-hidden />
      <span className="max-sm:sr-only">Pedidos</span>
      {!!novos && (
        <span className="rounded-full bg-primaria px-1.5 text-xs font-semibold text-white">
          {novos}
        </span>
      )}
    </Link>
  );
}

/** A configuração da agenda pública (link, incorporar no site, WhatsApp) também aqui, na Agenda. */
function BotaoAgendaPublica({ incorporar = false }: { incorporar?: boolean }) {
  const [aberto, setAberto] = useState(false);
  const dialogo = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!aberto) return;
    dialogo.current?.showModal();
    // "Incorporar no site": abre já no código para copiar.
    if (!incorporar) return;
    const t = window.setTimeout(
      () =>
        dialogo.current
          ?.querySelector('[aria-label="Incorporar no seu site"]')
          ?.scrollIntoView({ block: 'start' }),
      300,
    );
    return () => window.clearTimeout(t);
  }, [aberto, incorporar]);
  const nome = incorporar ? 'Incorporar no site' : 'Agenda pública';
  return (
    <>
      <Botao onClick={() => setAberto(true)} aria-label={nome} title={nome}>
        {incorporar ? <Code size={16} aria-hidden /> : <Globe size={16} aria-hidden />}
        <span className="max-sm:sr-only">{nome}</span>
      </Botao>
      {aberto && (
        <dialog
          ref={dialogo}
          onClose={() => setAberto(false)}
          aria-label="Configurar a agenda pública"
          className="m-auto max-h-[calc(100dvh-2rem)] w-[min(40rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-borda bg-superficie-elevada p-0 text-texto shadow-ui backdrop:bg-black/40"
        >
          <div className="flex flex-col gap-3 p-4">
            <div className="flex justify-end">
              <Botao
                variante="fantasma"
                tamanho="pequeno"
                icone
                onClick={() => dialogo.current?.close()}
                aria-label="Fechar"
              >
                <X size={16} aria-hidden />
              </Botao>
            </div>
            <AgendaPublicaConfig />
          </div>
        </dialog>
      )}
    </>
  );
}
