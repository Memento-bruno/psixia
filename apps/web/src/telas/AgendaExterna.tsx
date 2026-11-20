// Configurações › Google Agenda e Outlook (redesign, 2026-10-23): liga a Agenda do Psixia a uma
// agenda "Psixia" na conta Google e/ou Microsoft da psicóloga (as duas ao mesmo tempo desde 28/10).
// Só sai "Sessão" e, se ela quiser, as iniciais do paciente; a agenda de fora não é cifrada.

import { hojeLocal } from '@psixia/core';
import { Botao, estiloBotao, Info, Segmentado } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import { CalendarDays, RefreshCw, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  esquecerCompromissos,
  PROVEDORES_AGENDA,
  sincronizarAgenda,
  useCompromissosExternos,
  useLeituraAgendas,
  useSituacaoAgenda,
} from '../app/agendaExterna';
import { somarDias } from '../app/analises';
import { dispensarAvisoAgenda, useAvisoAgendaLigada } from '../app/conta';
import { useSessao } from '../app/sessao';
import type { AgendaExterna, TituloEvento } from '../banco/agendaExterna';
import { pedir } from '../banco/cliente';
import type { Provedor } from '../banco/protocolo';
import { NOME_AGENDA_EXTERNA } from '../nuvem/calendario';
import {
  AVISO_GOOGLE_NAO_VERIFICADO,
  entrarNaNuvem,
  entrarNestaJanela,
  esquecerAcesso,
  GOOGLE_VERIFICADO,
} from '../nuvem/conta';
import { PreferenciasAgenda } from './AgendamentoPaciente';
import { CabecalhoInterno } from './comum';

const HORA = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

export function TelaAgendaExterna() {
  const [configs, setConfigs] = useState<AgendaExterna[]>();
  const [abrindo, setAbrindo] = useState<Provedor>();
  const [bloqueada, setBloqueada] = useState<Provedor>();
  const [erro, setErro] = useState<string>();
  const { pacientes } = useSessao();

  const recarregar = useCallback(() => pedir('obterAgendasExternas', {}).then(setConfigs), []);
  useEffect(() => {
    void recarregar();
  }, [recarregar]);
  // Chegou aqui: já vê o que sai no evento, o aviso do login não precisa mais aparecer.
  useEffect(() => dispensarAvisoAgenda(), []);

  /** Entra na conta (e liga a agenda dela, se ainda não estava ligada). */
  async function entrar(p: Provedor) {
    setErro(undefined);
    setBloqueada(undefined);
    setAbrindo(p);
    try {
      const atual = configs?.find((c) => c.provedor === p);
      // O login primeiro, ainda dentro do toque (senão o Safari do iPhone bloqueia a janela).
      const login = entrarNaNuvem(p, !!atual, 'agenda');
      const nova: AgendaExterna = {
        provedor: p,
        calendarioId: null,
        // A agenda de fora não é cifrada: começa sem as iniciais (06/11).
        titulo: configs?.[0]?.titulo ?? 'sessao',
        sessoes: true,
        compromissos: true,
      };
      await Promise.all([login, atual ? null : pedir('salvarAgendaExterna', { agenda: nova })]);
      esquecerCompromissos();
      await sincronizarAgenda(pacientes);
      await recarregar();
    } catch (e) {
      if ((e as Error).message === 'janela_bloqueada') setBloqueada(p);
      else setErro((e as Error).message);
    } finally {
      setAbrindo(undefined);
    }
  }

  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Configurações', link: { to: '/configuracoes' } }}
        titulo="Google Agenda e Outlook"
      />
      <div className="flex flex-col gap-4 px-4 pt-4 pb-8 lg:px-6">
        <p className="m-0 text-sm text-texto-suave">
          O Psixia cria na sua conta uma agenda chamada <strong>Psixia</strong> e mantém nela as
          sessões com horário, do último mês até seis meses à frente. Assim elas aparecem no
          celular, no relógio e onde mais você usa a agenda. O que muda no Psixia muda lá também. E
          o caminho contrário: os seus compromissos das outras agendas da conta aparecem na Agenda
          do Psixia, listrados, para você saber quando não dá para marcar sessão. Eles só são lidos,
          nunca mudados, e não ficam guardados no Psixia. Dá para ligar o Google e o Outlook ao
          mesmo tempo: os compromissos dos dois aparecem juntos.
        </p>
        <p className="m-0 rounded-ui bg-info-fundo px-3 py-2 text-sm text-texto">
          A agenda do Google e a do Outlook <strong>não são cifradas</strong>. Por isso o evento sai
          só como “Sessão” e, se você quiser, as iniciais do paciente. Nome completo, evolução e
          valores nunca saem do Psixia.
        </p>

        {configs &&
          PROVEDORES_AGENDA.map((p) => {
            const config = configs.find((c) => c.provedor === p);
            return config ? (
              <CartaoAgenda
                key={p}
                config={config}
                entrando={abrindo === p}
                ocupado={abrindo !== undefined}
                aoEntrar={() => void entrar(p)}
                aoMudar={() => void recarregar()}
              />
            ) : (
              <section
                key={p}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4"
              >
                <h2 className="m-0 text-[15px] font-semibold">{NOME_AGENDA_EXTERNA[p]}</h2>
                <Botao
                  variante="primaria"
                  disabled={abrindo !== undefined}
                  onClick={() => void entrar(p)}
                >
                  <CalendarDays size={16} aria-hidden />
                  {abrindo === p ? 'Esperando o login…' : `Ligar ${NOME_AGENDA_EXTERNA[p]}`}
                </Botao>
                {p === 'google' && !GOOGLE_VERIFICADO && (
                  <p className="m-0 basis-full text-xs text-texto-suave">
                    {AVISO_GOOGLE_NAO_VERIFICADO}
                  </p>
                )}
              </section>
            );
          })}

        {abrindo && (
          <p className="m-0 text-xs text-texto-suave">
            O login abriu numa janela. Entre na conta e autorize o acesso à agenda; depois volte
            aqui.
          </p>
        )}
        {bloqueada && (
          <div className="flex flex-col gap-2 rounded-ui bg-aviso-fundo p-3 text-sm text-aviso">
            <p className="m-0">
              O navegador não deixou abrir a janela de login. Você pode entrar nesta mesma janela: o
              Psixia volta sozinho e pede para abrir de novo.
            </p>
            <Botao
              className="w-fit"
              onClick={() =>
                entrarNestaJanela(bloqueada, false, 'agenda').catch((e: Error) =>
                  setErro(e.message),
                )
              }
            >
              Entrar nesta janela
            </Botao>
          </div>
        )}
        {erro && (
          <p className="m-0 text-sm text-perigo" role="alert">
            {erro}
          </p>
        )}
        {/* Grupo F (06/11): horário de atendimento e link de agendamento. */}
        <PreferenciasAgenda />
      </div>
    </>
  );
}

/** Uma conta ligada: situação, o que vai no evento, o que mostrar, atualizar e desligar. */
function CartaoAgenda({
  config,
  entrando,
  ocupado,
  aoEntrar,
  aoMudar,
}: {
  config: AgendaExterna;
  entrando: boolean;
  ocupado: boolean;
  aoEntrar: () => void;
  aoMudar: () => void;
}) {
  const { pacientes } = useSessao();
  const p = config.provedor;
  const situacao = useSituacaoAgenda(p);
  const conectado = situacao.tipo === 'ok' || situacao.tipo === 'sincronizando';
  const nome = NOME_AGENDA_EXTERNA[p];

  async function salvar(c: AgendaExterna) {
    await pedir('salvarAgendaExterna', { agenda: c });
    aoMudar();
  }

  async function mudarTitulo(t: TituloEvento) {
    await salvar({ ...config, titulo: t });
    await sincronizarAgenda(pacientes);
  }

  async function mudarSessoes(copiar: boolean) {
    await salvar({ ...config, sessoes: copiar });
    await sincronizarAgenda(pacientes);
  }

  async function mudarCompromissos(mostrar: boolean) {
    esquecerCompromissos();
    await salvar({ ...config, compromissos: mostrar });
  }

  async function desligar() {
    esquecerAcesso('agenda', p);
    esquecerCompromissos();
    await pedir('desligarAgendaExterna', { provedor: p });
    aoMudar();
    await sincronizarAgenda(pacientes);
  }

  return (
    <section
      aria-label={nome}
      className="flex flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 text-[15px] font-semibold">{nome}</h2>
        <Situacao provedor={p} />
      </div>
      {!conectado && (
        <div className="flex flex-col gap-2">
          <p className="m-0 text-sm text-texto-suave">
            {situacao.tipo === 'erro'
              ? 'Entre de novo para tentar outra vez.'
              : 'Para atualizar a agenda neste aparelho, entre na conta (o acesso vale por um tempo e depois pede de novo).'}
          </p>
          <Botao variante="primaria" className="w-fit" disabled={ocupado} onClick={aoEntrar}>
            <CalendarDays size={16} aria-hidden />
            {entrando ? 'Esperando o login…' : `Entrar no ${nome}`}
          </Botao>
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Sessões do Psixia nesta agenda</span>
        <Segmentado<'sim' | 'nao'>
          rotulo={`Sessões do Psixia no ${nome}`}
          valor={config.sessoes ? 'sim' : 'nao'}
          aoMudar={(v) => void mudarSessoes(v === 'sim')}
          opcoes={[
            { valor: 'sim', rotulo: 'Copiar' },
            { valor: 'nao', rotulo: 'Não copiar' },
          ]}
        />
      </div>
      {config.sessoes && (
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">O que aparece no evento</span>
          <Segmentado<TituloEvento>
            rotulo={`O que aparece no evento do ${nome}`}
            valor={config.titulo}
            aoMudar={(t) => void mudarTitulo(t)}
            opcoes={[
              { valor: 'iniciais', rotulo: 'Sessão · iniciais' },
              { valor: 'sessao', rotulo: 'Só “Sessão”' },
            ]}
          />
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Meus compromissos na Agenda do Psixia</span>
        <Segmentado<'sim' | 'nao'>
          rotulo={`Meus compromissos do ${nome} na Agenda do Psixia`}
          valor={config.compromissos ? 'sim' : 'nao'}
          aoMudar={(v) => void mudarCompromissos(v === 'sim')}
          opcoes={[
            { valor: 'sim', rotulo: 'Mostrar' },
            { valor: 'nao', rotulo: 'Não mostrar' },
          ]}
        />
        {config.compromissos && conectado && <LeituraCompromissos provedor={p} />}
      </div>
      <div className="flex flex-wrap gap-2">
        {conectado && (
          <Botao
            disabled={situacao.tipo === 'sincronizando'}
            onClick={() => void sincronizarAgenda(pacientes)}
          >
            <RefreshCw size={16} aria-hidden />
            Atualizar agora
          </Botao>
        )}
        <Botao onClick={() => void desligar()}>Desligar o {nome}</Botao>
        <Info rotulo="Sobre desligar">
          Desligar só para de atualizar: a agenda Psixia continua na sua conta, e você pode apagá-la
          por lá.
        </Info>
      </div>
    </section>
  );
}

/** Uma linha curta com o estado da agenda de uma conta (também usada na Agenda). */
export function Situacao({ provedor }: { provedor: Provedor }) {
  const s = useSituacaoAgenda(provedor);
  const [texto, tom] =
    s.tipo === 'ok'
      ? [`Atualizada às ${HORA.format(s.quando)}`, 'text-sucesso']
      : s.tipo === 'sincronizando'
        ? [`Atualizando… ${s.feitos} de ${s.total}`, 'text-texto-suave']
        : s.tipo === 'entrar'
          ? ['Entre de novo para atualizar', 'text-aviso']
          : s.tipo === 'erro'
            ? [s.mensagem, 'text-perigo']
            : ['Desligada', 'text-texto-suave'];
  return (
    <span role="status" className={`text-xs font-medium ${tom}`}>
      {texto}
    </span>
  );
}

const DIA = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' });
const diaCurto = (d: string) => DIA.format(new Date(`${d}T12:00`));

/**
 * O que o app enxerga das outras agendas (Bruno, 27/10: os eventos do Google não apareciam e não
 * dava para saber por quê). Lê os próximos 30 dias e mostra quais agendas vieram e quantos eventos.
 */
function LeituraCompromissos({ provedor }: { provedor: Provedor }) {
  const hoje = hojeLocal();
  useCompromissosExternos(hoje, somarDias(hoje, 30));
  const l = useLeituraAgendas(provedor);
  if (!l) return <p className="m-0 text-xs text-texto-suave">Lendo suas agendas…</p>;
  return (
    <p className="m-0 text-xs text-texto-suave">
      {l.agendas.length === 0
        ? 'Nenhuma outra agenda encontrada nesta conta.'
        : `${l.agendas.length === 1 ? 'Agenda lida' : 'Agendas lidas'}: ${l.agendas.join(', ')}. `}
      {l.agendas.length > 0 &&
        `${l.total} ${l.total === 1 ? 'compromisso' : 'compromissos'} entre ${diaCurto(l.de)} e ${diaCurto(l.ate)}.`}
    </p>
  );
}

/**
 * Uma vez só, depois do login que ligou a agenda sozinho (06/11): o que vai aparecer lá e onde
 * mudar. Segue o aviso de baixo da Agenda (MoverNaAgenda.tsx).
 */
export function AvisoAgendaLigada() {
  const provedor = useAvisoAgendaLigada();
  if (!provedor) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-xl items-center gap-3 rounded-2xl border border-borda bg-superficie-elevada px-4 py-3 text-sm text-texto shadow-ui lg:bottom-6"
    >
      <span className="min-w-0 flex-1">
        As suas sessões vão aparecer na agenda do {provedor === 'google' ? 'Google' : 'Outlook'}{' '}
        como “Sessão”, sem o nome do paciente. Para mostrar as iniciais, vá em{' '}
        <Link to="/configuracoes/agenda" className="font-medium text-primaria underline">
          Configurações › Google Agenda e Outlook
        </Link>
        .
      </span>
      <button
        type="button"
        onClick={dispensarAvisoAgenda}
        aria-label="Fechar o aviso"
        className={estiloBotao({ variante: 'fantasma', tamanho: 'pequeno', icone: true })}
      >
        <X size={14} aria-hidden />
      </button>
    </div>
  );
}
