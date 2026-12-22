// O dia de hoje no alto do Início (layout novo, aprovado pelo Bruno em 21/12/2026): a data com o
// resumo do dia numa linha, a régua das sessões de hoje (no celular, uma lista), a próxima sessão
// com "Entrar no Meet" e o que pede atenção. Nada de consulta nova: usa a lista de pacientes que
// o app já tem; o relógio anda sozinho e ao voltar para a tela.
import { formatarReais, hojeLocal, type Presenca } from '@psixia/core';
import { Botao, estiloBotao, Info } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import { ArrowUpRight, Cake, Check, CircleCheck, MessageCircle, Video, X } from 'lucide-react';
import { type CSSProperties, type ReactNode, useEffect, useMemo, useState } from 'react';
import {
  arrumar,
  type Compromisso,
  compromissos,
  DURACAO_PADRAO,
  externosDoDia,
  faixaDeHoras,
  minutos,
} from '../app/agenda';
import { useCompromissosExternos } from '../app/agendaExterna';
import { aniversariosProximos } from '../app/analises';
import { naJanela, onlineDeHoje, quandoTexto } from '../app/meet';
import { linkWhatsApp } from '../app/mensagens';
import { useSessao } from '../app/sessao';
import { pedir } from '../banco/cliente';
import type { PacienteLista } from '../banco/consultas';
import type { CompromissoExterno } from '../nuvem/calendario';
import { useLembretesInicio } from './LembretesFiscais';

const DIA_LONGO = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
const doisDigitos = (n: number) => String(n).padStart(2, '0');
const hhmm = (d: Date) => `${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`;
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Na régua o bloco é estreito: o primeiro nome e a inicial do último ("Ana P."). */
function primeiroNome(nome: string) {
  const p = nome.trim().split(/\s+/);
  return p.length > 1 ? `${p[0]} ${p.at(-1)?.[0] ?? ''}.` : (p[0] ?? '');
}

function iniciais(nome: string) {
  const p = nome.trim().split(/\s+/);
  return ((p[0]?.[0] ?? '') + (p.length > 1 ? (p.at(-1)?.[0] ?? '') : '')).toUpperCase();
}

/** O relógio da tela: anda a cada meio minuto e ao voltar para o app. */
export function useAgora() {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const atualizar = () => {
      if (document.visibilityState === 'visible') setAgora(new Date());
    };
    const t = setInterval(atualizar, 30_000);
    document.addEventListener('visibilitychange', atualizar);
    window.addEventListener('focus', atualizar);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', atualizar);
      window.removeEventListener('focus', atualizar);
    };
  }, []);
  return agora;
}

type NoDia = { c: Compromisso; inicio: number; fim: number };

function comHora(cs: readonly Compromisso[]): NoDia[] {
  return cs
    .filter((c) => c.hora_inicio)
    .map((c) => {
      const inicio = minutos(c.hora_inicio as string);
      return { c, inicio, fim: inicio + (c.duracao_min || DURACAO_PADRAO) };
    });
}

const SITUACAO: Record<Presenca | 'marcar', string> = {
  presente: 'Veio',
  falta: 'Faltou',
  falta_justificada: 'Justificou',
  marcar: 'a marcar',
};

/** O que a sessão diz de si em poucas palavras: "Veio · pago", "a marcar · confirmou · online". */
function resumoDaSessao(c: Compromisso): string {
  const partes = [SITUACAO[c.presenca ?? 'marcar']];
  if (c.presenca === null && c.confirmada_em) partes.push('confirmou');
  if (c.presenca === 'presente' && c.paga) partes.push('pago');
  if (c.online) partes.push('online');
  return partes.join(' · ');
}

const COR_BLOCO: Record<Presenca | 'marcar', string> = {
  presente: 'border-primaria/15 bg-info-fundo text-texto',
  falta: 'border-negativo/30 bg-perigo-fundo text-texto',
  falta_justificada: 'border-borda bg-superficie text-texto-suave',
  marcar: 'border-borda bg-superficie text-texto',
};

// ─── A linha do dia ────────────────────────────────────────────────────────────────────────────

/** A data, a hora e o resumo do dia, numa linha só (pedido do Bruno, 21/12). */
export function LinhaDoDia({ titulo }: { titulo: string }) {
  const { pacientes, carregado } = useSessao();
  const agora = useAgora();
  const hoje = hojeLocal(agora);
  const r = useMemo(() => {
    const doDia = compromissos(pacientes, hoje, hoje);
    let recebido = 0;
    for (const p of pacientes)
      for (const s of p.sessoes)
        if (s.paga && (s.pago_em ? s.pago_em === hoje : s.data === hoje))
          recebido += s.valor_centavos ?? 0;
    return {
      sessoes: doDia.length,
      recebido,
      previsto: doDia
        .filter((c) => c.presenca !== 'falta_justificada')
        .reduce((t, c) => t + (c.valor_centavos ?? 0), 0),
      faltas: doDia.filter((c) => c.presenca === 'falta').length,
    };
  }, [pacientes, hoje]);
  return (
    <header
      data-tutorial="dia"
      className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2 px-4 pt-3 pb-3 lg:px-6"
    >
      <h1 className="titulo-tela m-0 flex flex-wrap items-baseline gap-x-3">
        <span className="sr-only">{titulo}. </span>
        <span className="text-[clamp(22px,2.4vw,30px)]">
          {maiuscula(DIA_LONGO.format(agora).replace('-feira', ''))}
        </span>
        <span className="text-base font-normal tracking-normal text-texto-fraco tabular-nums">
          {hhmm(agora)}
        </span>
      </h1>
      {carregado && (
        <dl className="resumo-do-dia m-0 flex flex-wrap items-baseline gap-x-5 gap-y-1 tabular-nums">
          <div>
            <dt>Hoje</dt>
            <dd>{r.sessoes === 1 ? '1 sessão' : `${r.sessoes} sessões`}</dd>
          </div>
          <div>
            <dt>Recebido hoje</dt>
            <dd>{formatarReais(r.recebido)}</dd>
          </div>
          <div>
            <dt>Previsto hoje</dt>
            <dd>{formatarReais(r.previsto)}</dd>
          </div>
          {r.faltas > 0 && (
            <div>
              <dt>Faltou</dt>
              <dd className="text-perigo">{r.faltas}</dd>
            </div>
          )}
        </dl>
      )}
    </header>
  );
}

// ─── A régua das sessões ───────────────────────────────────────────────────────────────────────

const LISTRAS =
  'repeating-linear-gradient(135deg, transparent 0 6px, color-mix(in oklab, var(--texto-fraco) 12%, transparent) 6px 8px)';

type NaRegua =
  | { tipo: 'sessao'; s: NoDia; proxima: boolean }
  | { tipo: 'fora'; e: CompromissoExterno; inicio: number; fim: number };

/** As sessões de hoje ao longo das horas; a linha vermelha é o agora. */
export function ReguaDoDia() {
  const { pacientes, carregado } = useSessao();
  const agora = useAgora();
  const hoje = hojeLocal(agora);
  const doDia = useMemo(() => compromissos(pacientes, hoje, hoje), [pacientes, hoje]);
  const externos = externosDoDia(useCompromissosExternos(hoje, hoje), hoje);
  const agoraMin = agora.getHours() * 60 + agora.getMinutes();
  const sessoes = comHora(doDia);
  const semHora = doDia.filter((c) => !c.hora_inicio);
  const proxima = sessoes
    .filter((s) => s.c.presenca === null && s.fim > agoraMin)
    .sort((a, b) => a.inicio - b.inicio)[0];
  const itens: (NaRegua & { inicio: number; fim: number })[] = [
    ...sessoes.map((s) => ({
      tipo: 'sessao' as const,
      s,
      proxima: s === proxima,
      inicio: s.inicio,
      fim: s.fim,
    })),
    ...externos.comHora.map((x) => ({ tipo: 'fora' as const, ...x })),
  ];
  const faixa = faixaDeHoras(doDia, externos.comHora);
  const de = faixa.de * 60;
  const total = Math.max(60, faixa.ate * 60 - de);
  const horas = Array.from({ length: faixa.ate - faixa.de }, (_, i) => faixa.de + i);
  const arrumados = arrumar(itens.map((c) => ({ c, inicio: c.inicio, fim: c.fim })));
  const faixas = Math.max(1, ...arrumados.map((a) => a.colunas));
  const agoraNaRegua = agoraMin >= de && agoraMin <= de + total;
  const lista = [...itens].sort((a, b) => a.inicio - b.inicio);
  const vazio = carregado && itens.length === 0 && semHora.length === 0;

  const bloco = (x: NaRegua, estilo: CSSProperties | undefined, emLista: boolean, i: number) => {
    const atraso = { '--i': i } as CSSProperties;
    if (x.tipo === 'fora')
      return (
        <div
          key={`fora-${x.e.id}-${emLista}`}
          className="bloco-do-dia border-dashed border-borda text-texto-suave"
          style={{ ...estilo, ...atraso, backgroundImage: LISTRAS }}
          title={`${x.e.titulo || 'Ocupado'} (de outra agenda)`}
        >
          <span className="nome">{x.e.titulo || 'Ocupado'}</span>
          <span className="quando">{x.e.inicio.slice(11, 16)} · ocupado</span>
        </div>
      );
    const c = x.s.c;
    return (
      <Link
        key={`${c.id}-${emLista}`}
        to="/pacientes/$id/sessoes/$sessao"
        params={{ id: c.paciente.id, sessao: c.id }}
        aria-label={`${c.hora_inicio}, ${c.paciente.nome}, ${resumoDaSessao(c)}`}
        title={`${c.hora_inicio} · ${c.paciente.nome} · ${resumoDaSessao(c)}`}
        className={`bloco-do-dia no-underline ${
          x.proxima
            ? 'proximo border-transparent bg-primaria text-sobre-primaria'
            : COR_BLOCO[c.presenca ?? 'marcar']
        }`}
        style={{ ...estilo, ...atraso }}
      >
        <span className="nome">{emLista ? c.paciente.nome : primeiroNome(c.paciente.nome)}</span>
        <span className="quando">
          {c.hora_inicio} · {emLista ? resumoDaSessao(c) : SITUACAO[c.presenca ?? 'marcar']}
        </span>
      </Link>
    );
  };

  return (
    <section aria-label="Sessões de hoje" className="px-4 lg:px-6">
      <div className="rounded-2xl border border-borda bg-superficie-elevada shadow-ui">
        {vazio ? (
          <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-4 text-sm text-texto-suave">
            Nenhuma sessão hoje.
            <Link to="/agenda" className="font-semibold text-texto">
              Abrir a agenda
            </Link>
          </p>
        ) : (
          <>
            {/* Computador: a régua das horas. */}
            <div className="relative hidden px-3 pt-2 pb-3 md:block" aria-hidden={!carregado}>
              <div className="flex text-[11px] text-texto-fraco tabular-nums">
                {horas.map((h) => (
                  <span key={h} className="flex-1 border-l border-borda-suave pl-1.5">
                    {doisDigitos(h)}
                  </span>
                ))}
              </div>
              <div
                className="relative mt-1"
                style={{ height: `${Math.min(3, faixas) * 62 + (Math.min(3, faixas) - 1) * 4}px` }}
              >
                <div className="absolute inset-0 flex" aria-hidden>
                  {horas.map((h) => (
                    <span key={h} className="flex-1 border-l border-borda-suave" />
                  ))}
                </div>
                {arrumados.map((a, i) =>
                  bloco(
                    a.c,
                    {
                      position: 'absolute',
                      left: `calc(${((a.inicio - de) / total) * 100}% + 2px)`,
                      width: `calc(${((a.fim - a.inicio) / total) * 100}% - 4px)`,
                      top: `${(a.coluna / a.colunas) * 100}%`,
                      height: `calc(${100 / a.colunas}% - ${a.colunas > 1 ? 3 : 0}px)`,
                    },
                    false,
                    i,
                  ),
                )}
                {agoraNaRegua && (
                  <span
                    className="agora-na-regua"
                    style={{ left: `${((agoraMin - de) / total) * 100}%` }}
                    aria-hidden
                  >
                    <b>{hhmm(agora)}</b>
                  </span>
                )}
              </div>
            </div>
            {/* Celular: a lista do dia, com a linha do agora entre as sessões. */}
            <div className="flex flex-col gap-1.5 p-2.5 md:hidden">
              {lista.map((x, i) => {
                const antes = lista[i - 1];
                const linha =
                  agoraNaRegua && x.inicio > agoraMin && (!antes || antes.inicio <= agoraMin);
                return (
                  <div key={x.tipo === 'fora' ? `f${x.e.id}` : x.s.c.id} className="contents">
                    {linha && (
                      <span className="agora-na-lista" aria-hidden>
                        <b>{hhmm(agora)}</b>
                      </span>
                    )}
                    {bloco(x, undefined, true, i)}
                  </div>
                );
              })}
            </div>
            {semHora.length > 0 && (
              <p className="m-0 border-t border-borda-suave px-4 py-2 text-xs text-texto-suave">
                Sem hora marcada:{' '}
                {semHora.map((c, i) => (
                  <span key={c.id}>
                    {i > 0 && ', '}
                    <Link
                      to="/pacientes/$id/sessoes/$sessao"
                      params={{ id: c.paciente.id, sessao: c.id }}
                      className="text-texto"
                    >
                      {c.paciente.nome}
                    </Link>
                  </span>
                ))}
              </p>
            )}
          </>
        )}
      </div>
    </section>
  );
}

// ─── A próxima sessão ──────────────────────────────────────────────────────────────────────────

type Proxima = {
  c: Compromisso;
  inicio: Date;
  fim: Date;
  /** Hoje ou em outro dia. */
  hoje: boolean;
};

function inicioDe(c: Compromisso): Date | null {
  if (!c.data || !c.hora_inicio) return null;
  const [a, m, d] = c.data.split('-').map(Number) as [number, number, number];
  const min = minutos(c.hora_inicio);
  return new Date(a, m - 1, d, Math.floor(min / 60), min % 60);
}

const somarDias = (d: string, n: number) => {
  const x = new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)) + n);
  return hojeLocal(x);
};

/**
 * A sessão do cartão: a online que está na hora de entrar; sem ela, a próxima de hoje que ainda
 * não acabou; sem nenhuma hoje, a primeira dos próximos 30 dias.
 */
function proximaSessao(pacientes: readonly PacienteLista[], agora: Date): Proxima | null {
  const hoje = hojeLocal(agora);
  const vai = (c: Compromisso) => c.presenca !== 'falta' && c.presenca !== 'falta_justificada';
  const comData = (cs: Compromisso[], ehHoje: boolean) =>
    cs.filter(vai).flatMap((c) => {
      const inicio = inicioDe(c);
      if (!inicio) return [];
      const fim = new Date(inicio.getTime() + (c.duracao_min || DURACAO_PADRAO) * 60_000);
      return fim > agora ? [{ c, inicio, fim, hoje: ehHoje }] : [];
    });
  const deHoje = comData(compromissos(pacientes, hoje, hoje), true);
  const naHora = onlineDeHoje(pacientes, agora).find((s) => naJanela(s, agora));
  if (naHora) {
    const s = deHoje.find((x) => x.c.id === naHora.sessao.id);
    if (s) return s;
  }
  if (deHoje[0]) return deHoje[0];
  return (
    comData(compromissos(pacientes, somarDias(hoje, 1), somarDias(hoje, 30)), false)[0] ?? null
  );
}

const DIA_CURTO = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
});

/** "Entrar no Meet" quando o link é do Google Meet; para outra sala, "Entrar na chamada". */
const rotuloEntrar = (link: string) =>
  /^https:\/\/meet\.google\.com\//.test(link) ? 'Entrar no Meet' : 'Entrar na chamada';

/** A próxima sessão, com o botão de entrar na chamada 15 minutos antes (grupo meet-nfse). */
export function ProximaSessao() {
  const { pacientes } = useSessao();
  const agora = useAgora();
  const s = useMemo(() => proximaSessao(pacientes, agora), [pacientes, agora]);
  if (!s) return null;
  const { c } = s;
  const online = s.hoje
    ? onlineDeHoje(pacientes, agora).find((o) => o.sessao.id === c.id)
    : undefined;
  const aberto = !!online && naJanela(online, agora);
  const quando = s.hoje
    ? quandoTexto(s, agora)
    : `${c.data === somarDias(hojeLocal(agora), 1) ? 'Amanhã' : maiuscula(DIA_CURTO.format(s.inicio).replace('.', ''))} às ${hhmm(s.inicio)}`;
  const ordem = c.paciente.sessoes.filter(
    (x) =>
      x.presenca !== 'falta_justificada' &&
      x.data !== null &&
      `${x.data} ${x.hora_inicio ?? ''}` <= `${c.data} ${c.hora_inicio ?? ''}`,
  ).length;
  const detalhes = [
    `${ordem}ª sessão`,
    c.online ? 'online' : null,
    c.confirmada_em ? 'confirmou' : null,
    c.valor_centavos ? formatarReais(c.valor_centavos) : null,
  ].filter(Boolean);
  return (
    <section
      aria-label={c.online ? 'Próxima sessão online' : 'Próxima sessão'}
      className={`cartao-noite flex flex-col gap-3 rounded-2xl p-4 ${aberto ? 'anim-pulso' : ''}`}
    >
      <h2 className="rotulo-miudo m-0 flex items-center gap-1.5">
        Próxima sessão
        {c.online && (
          <Info rotulo="Sobre o botão Entrar no Meet">
            O botão aparece 15 minutos antes da sessão e fica até o fim dela. O link é o da sessão
            na Agenda (o Google cria o do Meet quando o Google Agenda está ligado).
          </Info>
        )}
      </h2>
      <div className="flex min-w-0 items-center gap-3">
        <span className="avatar-perfil flex size-12 shrink-0 items-center justify-center rounded-full text-sm font-bold">
          {iniciais(c.paciente.nome)}
        </span>
        {/* A hora e o nome são um link só para a ficha: um alvo de toque de 44 px ou mais. */}
        <Link
          to="/pacientes/$id"
          params={{ id: c.paciente.id }}
          className="group flex min-h-11 min-w-0 flex-col justify-center text-inherit no-underline"
        >
          <span className="numero-leve text-[30px] leading-none tabular-nums">
            {hhmm(s.inicio)}
          </span>
          <span className="truncate text-[15px] font-semibold group-hover:underline">
            {c.paciente.nome}
          </span>
        </Link>
      </div>
      <p className="m-0 text-[13px] opacity-75 tabular-nums">
        <span role="status">{quando}</span>
        {` · ${detalhes.join(' · ')}`}
      </p>
      <div className="flex flex-wrap gap-2">
        {aberto &&
          (online?.link ? (
            <a href={online.link} target="_blank" rel="noreferrer" className="botao-noite cheio">
              <Video size={16} aria-hidden />
              {rotuloEntrar(online.link)}
            </a>
          ) : (
            <Link
              to="/pacientes/$id/sessoes/$sessao"
              params={{ id: c.paciente.id, sessao: c.id }}
              className="botao-noite cheio"
            >
              Pôr o link da chamada
            </Link>
          ))}
        <Link
          to="/pacientes/$id/sessoes/$sessao"
          params={{ id: c.paciente.id, sessao: c.id }}
          className={`botao-noite ${aberto ? '' : 'cheio'}`}
        >
          <ArrowUpRight size={16} aria-hidden />
          Abrir a sessão
        </Link>
        {c.paciente.celular && (
          <a
            href={linkWhatsApp(c.paciente.celular, '')}
            target="_blank"
            rel="noreferrer"
            aria-label="Conversar no WhatsApp"
            title="Conversar no WhatsApp"
            className="botao-noite so-icone"
          >
            <MessageCircle size={16} aria-hidden />
          </a>
        )}
      </div>
    </section>
  );
}

// ─── O que pede atenção ────────────────────────────────────────────────────────────────────────

const MAX_ATENCAO = 6;

/** Faltas de hoje a cobrar, sessões sem presença, aniversários e vencimentos: o que resolver hoje. */
export function PedemAtencao() {
  const { pacientes, recarregar } = useSessao();
  const agora = useAgora();
  const hoje = hojeLocal(agora);
  const [gravando, setGravando] = useState<string | null>(null);
  const lembretes = useLembretesInicio();
  const agoraMin = agora.getHours() * 60 + agora.getMinutes();

  const { semPresenca, faltas, atrasadas, aniversarios } = useMemo(() => {
    const doDia = compromissos(pacientes, hoje, hoje);
    let atrasadas = 0;
    for (const p of pacientes)
      for (const s of p.sessoes)
        if (s.presenca === null && s.data !== null && s.data < hoje) atrasadas++;
    return {
      semPresenca: comHora(doDia).filter((s) => s.c.presenca === null && s.fim <= agoraMin),
      faltas: doDia.filter((c) => c.presenca === 'falta' && !c.paga && (c.valor_centavos ?? 0) > 0),
      atrasadas,
      aniversarios: aniversariosProximos(pacientes, hoje, 0),
    };
  }, [pacientes, hoje, agoraMin]);

  async function marcar(id: string, presenca: Presenca) {
    setGravando(id);
    try {
      await pedir('marcarPresenca', { ids: [id], presenca });
      await recarregar();
    } finally {
      setGravando(null);
    }
  }

  const celularDe = (id: string) => pacientes.find((p) => p.id === id)?.celular ?? null;
  const pequeno = estiloBotao({ tamanho: 'pequeno' });
  const linhas: { chave: string; nome: ReactNode; sub: string; acao: ReactNode }[] = [];
  for (const s of semPresenca)
    linhas.push({
      chave: `p${s.c.id}`,
      nome: (
        <Link
          to="/pacientes/$id/sessoes/$sessao"
          params={{ id: s.c.paciente.id, sessao: s.c.id }}
          className="text-texto no-underline hover:underline"
        >
          {s.c.paciente.nome}
        </Link>
      ),
      sub: `${s.c.hora_inicio} sem presença marcada`,
      acao: (
        <>
          <Botao
            variante="sucesso"
            tamanho="pequeno"
            disabled={gravando === s.c.id}
            onClick={() => void marcar(s.c.id, 'presente')}
            aria-label={`${s.c.paciente.nome}: presente`}
          >
            <Check size={14} strokeWidth={2.6} aria-hidden />
            Veio
          </Botao>
          <Botao
            tamanho="pequeno"
            disabled={gravando === s.c.id}
            onClick={() => void marcar(s.c.id, 'falta')}
            aria-label={`${s.c.paciente.nome}: faltou`}
          >
            <X size={14} aria-hidden />
            Faltou
          </Botao>
        </>
      ),
    });
  for (const c of faltas)
    linhas.push({
      chave: `f${c.id}`,
      nome: c.paciente.nome,
      sub: `Faltou às ${c.hora_inicio ?? '–'} · ${formatarReais(c.valor_centavos ?? 0)}`,
      acao: (
        <Link
          to="/pacientes/$id"
          params={{ id: c.paciente.id }}
          search={{ secao: 'financeiro' }}
          aria-label={`Cobrar ${c.paciente.nome}`}
          className={estiloBotao({ variante: 'apagar', tamanho: 'pequeno' })}
        >
          Cobrar
        </Link>
      ),
    });
  if (atrasadas > 0)
    linhas.push({
      chave: 'atrasadas',
      nome: atrasadas === 1 ? '1 sessão sem presença' : `${atrasadas} sessões sem presença`,
      sub: 'De dias anteriores: sem marcar, não entram nas contas',
      acao: (
        <Link to="/agenda" className={pequeno}>
          Marcar
        </Link>
      ),
    });
  for (const a of aniversarios) {
    const celular = celularDe(a.id);
    linhas.push({
      chave: `a${a.id}`,
      nome: a.nome,
      sub: `Aniversário hoje · faz ${a.idade} anos`,
      acao: celular ? (
        <a
          href={linkWhatsApp(celular, `Feliz aniversário, ${a.nome.split(' ')[0]}!`)}
          target="_blank"
          rel="noreferrer"
          aria-label={`Dar os parabéns a ${a.nome} no WhatsApp`}
          className={pequeno}
        >
          <Cake size={14} aria-hidden />
          Parabéns
        </a>
      ) : (
        <Link to="/pacientes/$id" params={{ id: a.id }} className={pequeno}>
          Abrir a ficha
        </Link>
      ),
    });
  }
  for (const o of lembretes.visiveis)
    linhas.push({
      chave: `o${o.id}`,
      nome: (
        <Link
          to="/financeiro/despesas"
          search={{ aba: o.tipo === 'darf' ? 'carne' : 'obrigacoes' }}
          className="text-texto no-underline hover:underline"
        >
          {o.titulo}
        </Link>
      ),
      sub: `${maiuscula(lembretes.quando(o.data))} · ${o.detalhe}`,
      acao: (
        <button
          type="button"
          aria-label={`Dispensar: ${o.titulo}`}
          onClick={() => lembretes.dispensar(o.id)}
          className={pequeno}
        >
          Dispensar
        </button>
      ),
    });

  const visiveis = linhas.slice(0, MAX_ATENCAO);
  return (
    <section
      aria-label="Pedem atenção hoje"
      className="flex min-h-0 flex-1 flex-col rounded-2xl border border-borda bg-superficie-elevada p-4 shadow-ui"
    >
      <h2 className="m-0 flex items-center gap-1.5 text-[15px] font-semibold">
        Pedem atenção hoje
        <Info rotulo="Sobre esta lista">
          Sessões de hoje sem presença marcada, faltas a cobrar, aniversários e os impostos que
          vencem nos próximos dias (estimativas do Psixia: confira com seu contador).
        </Info>
        {linhas.length > 0 && (
          <span className="ml-auto text-sm font-normal text-texto-fraco tabular-nums">
            {linhas.length}
          </span>
        )}
      </h2>
      {linhas.length === 0 ? (
        <p className="m-0 flex items-center gap-2 pt-3 text-sm text-texto-suave">
          <CircleCheck size={18} className="text-positivo" aria-hidden />
          Nada pendente por hoje.
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {visiveis.map((l) => (
            <li
              key={l.chave}
              className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-borda-suave py-2.5 first:border-t-0"
            >
              <div className="flex min-w-0 flex-1 basis-40 flex-col">
                <span className="truncate text-sm font-semibold">{l.nome}</span>
                <span className="text-xs text-texto-suave tabular-nums">{l.sub}</span>
              </div>
              <div className="flex shrink-0 gap-1.5">{l.acao}</div>
            </li>
          ))}
        </ul>
      )}
      {linhas.length > visiveis.length && (
        <p className="m-0 pt-1 text-xs text-texto-suave">
          e mais {linhas.length - visiveis.length}
        </p>
      )}
    </section>
  );
}
