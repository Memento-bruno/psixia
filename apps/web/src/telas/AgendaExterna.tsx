// Configurações › Google Agenda e Outlook (redesign, 2026-10-23): liga a Agenda do Psixia a uma
// agenda "Psixia" na conta Google ou Microsoft da psicóloga. Só sai "Sessão" e, se ela quiser, as
// iniciais do paciente; a agenda de fora não é cifrada.

import { hojeLocal } from '@psieasy/core';
import { Botao, Segmentado } from '@psieasy/ui';
import { CalendarDays, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  esquecerCompromissos,
  sincronizarAgenda,
  useCompromissosExternos,
  useLeituraAgendas,
  useSituacaoAgenda,
} from '../app/agendaExterna';
import { somarDias } from '../app/analises';
import { useSessao } from '../app/sessao';
import type { AgendaExterna, TituloEvento } from '../banco/agendaExterna';
import { pedir } from '../banco/cliente';
import type { Provedor } from '../banco/protocolo';
import { NOME_AGENDA_EXTERNA } from '../nuvem/calendario';
import { entrarNaNuvem, entrarNestaJanela, esquecerAcesso } from '../nuvem/conta';
import { CabecalhoInterno } from './comum';

const HORA = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

export function TelaAgendaExterna() {
  const { pacientes } = useSessao();
  const situacao = useSituacaoAgenda();
  const [config, setConfig] = useState<AgendaExterna | null | undefined>();
  const [abrindo, setAbrindo] = useState<Provedor>();
  const [bloqueada, setBloqueada] = useState<Provedor>();
  const [erro, setErro] = useState<string>();

  useEffect(() => {
    void pedir('obterAgendaExterna', {}).then(setConfig);
  }, []);

  async function salvar(c: AgendaExterna | null) {
    await pedir('salvarAgendaExterna', { agenda: c });
    setConfig(c);
  }

  async function entrar(p: Provedor) {
    setErro(undefined);
    setBloqueada(undefined);
    setAbrindo(p);
    try {
      const nova: AgendaExterna = {
        provedor: p,
        // Trocando de Google para Outlook (ou o contrário), a agenda é outra.
        calendarioId: config?.provedor === p ? config.calendarioId : null,
        titulo: config?.titulo ?? 'iniciais',
        compromissos: config?.compromissos ?? true,
      };
      // O login primeiro, ainda dentro do toque (senão o Safari do iPhone bloqueia a janela).
      const login = entrarNaNuvem(p, config?.provedor === p, 'agenda');
      await Promise.all([login, config?.provedor !== p ? salvar(nova) : null]);
      await sincronizarAgenda(pacientes);
      setConfig(await pedir('obterAgendaExterna', {}));
    } catch (e) {
      if ((e as Error).message === 'janela_bloqueada') setBloqueada(p);
      else setErro((e as Error).message);
    } finally {
      setAbrindo(undefined);
    }
  }

  async function mudarTitulo(t: TituloEvento) {
    if (!config) return;
    await salvar({ ...config, titulo: t });
    await sincronizarAgenda(pacientes);
  }

  async function mudarCompromissos(mostrar: boolean) {
    if (!config) return;
    esquecerCompromissos();
    await salvar({ ...config, compromissos: mostrar });
  }

  async function desligar() {
    esquecerAcesso('agenda');
    esquecerCompromissos();
    await salvar(null);
    await sincronizarAgenda(pacientes);
  }

  const conectado = situacao.tipo === 'ok' || situacao.tipo === 'sincronizando';

  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Configurações', link: { to: '/configuracoes' } }}
        titulo="Google Agenda e Outlook"
      />
      <div className="flex flex-col gap-4 px-4 pb-8 lg:px-6">
        <p className="m-0 text-sm text-texto-suave">
          O Psixia cria na sua conta uma agenda chamada <strong>Psixia</strong> e mantém nela as
          sessões com horário, do último mês até seis meses à frente. Assim elas aparecem no
          celular, no relógio e onde mais você usa a agenda. O que muda no Psixia muda lá também. E
          o caminho contrário: os seus compromissos das outras agendas da conta aparecem na Agenda
          do Psixia, listrados, para você saber quando não dá para marcar sessão. Eles só são lidos,
          nunca mudados, e não ficam guardados no Psixia.
        </p>
        <p className="m-0 rounded-ui bg-info-fundo px-3 py-2 text-sm text-texto">
          A agenda do Google e a do Outlook <strong>não são cifradas</strong>. Por isso o evento sai
          só como “Sessão” e, se você quiser, as iniciais do paciente. Nome completo, evolução e
          valores nunca saem do Psixia.
        </p>

        {config === undefined ? null : config === null ? (
          <section className="flex flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4">
            <h2 className="m-0 text-[15px] font-semibold">Ligar a agenda</h2>
            <div className="flex flex-wrap gap-2">
              {(['google', 'microsoft'] as const).map((p) => (
                <Botao
                  key={p}
                  variante="primaria"
                  disabled={abrindo !== undefined}
                  onClick={() => void entrar(p)}
                >
                  <CalendarDays size={16} aria-hidden />
                  {abrindo === p ? 'Esperando o login…' : NOME_AGENDA_EXTERNA[p]}
                </Botao>
              ))}
            </div>
          </section>
        ) : (
          <section className="flex flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="m-0 text-[15px] font-semibold">
                {NOME_AGENDA_EXTERNA[config.provedor]}
              </h2>
              <Situacao />
            </div>
            {!conectado && (
              <div className="flex flex-col gap-2">
                <p className="m-0 text-sm text-texto-suave">
                  {situacao.tipo === 'erro'
                    ? 'Entre de novo para tentar outra vez.'
                    : 'Para atualizar a agenda neste aparelho, entre na conta (o acesso vale por um tempo e depois pede de novo).'}
                </p>
                <Botao
                  variante="primaria"
                  className="w-fit"
                  disabled={abrindo !== undefined}
                  onClick={() => void entrar(config.provedor)}
                >
                  <CalendarDays size={16} aria-hidden />
                  {abrindo
                    ? 'Esperando o login…'
                    : `Entrar no ${NOME_AGENDA_EXTERNA[config.provedor]}`}
                </Botao>
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">O que aparece no evento</span>
              <Segmentado<TituloEvento>
                rotulo="O que aparece no evento"
                valor={config.titulo}
                aoMudar={(t) => void mudarTitulo(t)}
                opcoes={[
                  { valor: 'iniciais', rotulo: 'Sessão · iniciais' },
                  { valor: 'sessao', rotulo: 'Só “Sessão”' },
                ]}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Meus compromissos na Agenda do Psixia</span>
              <Segmentado<'sim' | 'nao'>
                rotulo="Meus compromissos na Agenda do Psixia"
                valor={config.compromissos ? 'sim' : 'nao'}
                aoMudar={(v) => void mudarCompromissos(v === 'sim')}
                opcoes={[
                  { valor: 'sim', rotulo: 'Mostrar' },
                  { valor: 'nao', rotulo: 'Não mostrar' },
                ]}
              />
              {config.compromissos && conectado && <LeituraCompromissos />}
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
              <Botao onClick={() => void desligar()}>Desligar</Botao>
            </div>
            <p className="m-0 text-xs text-texto-suave">
              Desligar só para de atualizar: a agenda Psixia continua na sua conta, e você pode
              apagá-la por lá.
            </p>
          </section>
        )}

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
              Psixia volta sozinho e pede a sua senha de novo.
            </p>
            <Botao
              className="w-fit"
              onClick={() => void entrarNestaJanela(bloqueada, false, 'agenda')}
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
      </div>
    </>
  );
}

/** Uma linha curta com o estado da agenda de fora (também usada na Agenda). */
export function Situacao() {
  const s = useSituacaoAgenda();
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
function LeituraCompromissos() {
  const hoje = hojeLocal();
  useCompromissosExternos(hoje, somarDias(hoje, 30));
  const l = useLeituraAgendas();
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
