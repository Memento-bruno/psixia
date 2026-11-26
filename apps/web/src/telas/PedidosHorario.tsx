// Agenda › Pedidos de horário (ADR 0028, fase 6): as fichas que chegaram pela agenda pública. Cada
// pedido mostra quem pediu, o horário, de qual link veio e se o horário ainda está livre na agenda
// dela. "Cadastrar e agendar" faz o cadastro rápido (ou acha quem já é paciente pelo CPF) e abre o
// agendar no horário pedido; nada vira sessão sozinho. Responder pelo WhatsApp abre a conversa com
// o texto escrito (ela revisa e decide se manda) e passa o pedido para "Em conversa". Antes de a
// guarda vencer, a tela avisa quais pedidos vão ter os dados apagados.
import { dataBr, formatarCpf, hojeLocal, paraHora } from '@psixia/core';
import { Botao, Info } from '@psixia/ui';
import { Archive, CalendarCheck, Inbox, MessageCircle, RefreshCw, UserX } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { buscarPedidosAgenda, enderecoDaAgenda } from '../app/agendaPublica';
import { diaPorExtenso } from '../app/avisoSessao';
import { linkWhatsApp } from '../app/mensagens';
import { useSessao } from '../app/sessao';
import type { ConfigAgendaPublica } from '../banco/agendaPublica';
import { pedir } from '../banco/cliente';
import type { PacienteLista } from '../banco/consultas';
import {
  emAberto,
  NOME_SITUACAO,
  type PedidoHorario,
  type SituacaoPedido,
} from '../banco/pedidosHorario';
import type { ReservaAgenda } from '../banco/reservaAgenda';
import { AgendarSessao } from './AgendarSessao';
import { CabecalhoInterno } from './comum';

/** O horário pedido cruza alguma sessão marcada? (a máscara é da hora cheia; a agenda pode ter mudado) */
export function horarioOcupado(pacientes: readonly PacienteLista[], p: PedidoHorario): boolean {
  const ini = p.minuto;
  const fim = p.minuto + p.duracaoMin;
  for (const pa of pacientes)
    for (const s of pa.sessoes) {
      if (s.data !== p.data || !s.hora_inicio || s.presenca === 'falta_justificada') continue;
      if (p.sessaoId && s.id === p.sessaoId) continue;
      const [h, m] = s.hora_inicio.split(':').map(Number) as [number, number];
      const a = h * 60 + m;
      const b = a + (s.duracao_min ?? 50);
      if (a < fim && ini < b) return true;
    }
  return false;
}

const idade = (nascimento: string) => {
  const hoje = new Date();
  const [a, m, d] = nascimento.split('-').map(Number) as [number, number, number];
  return (
    hoje.getFullYear() -
    a -
    (hoje.getMonth() + 1 < m || (hoje.getMonth() + 1 === m && hoje.getDate() < d) ? 1 : 0)
  );
};

/** Quantos dias antes de apagar a tela começa a avisar. */
const AVISAR_DIAS = 14;

export function TelaPedidosHorario() {
  const { pacientes, recarregar: recarregarSessao } = useSessao();
  const [lista, setLista] = useState<PedidoHorario[] | null>(null);
  const [config, setConfig] = useState<ConfigAgendaPublica | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [agendar, setAgendar] = useState<{ p: PedidoHorario; pacienteId: string } | null>(null);
  const [verResolvidos, setVerResolvidos] = useState(false);
  const [reservas, setReservas] = useState<ReservaAgenda[]>([]);

  const recarregar = useCallback(async () => {
    const [l, r] = await Promise.all([
      pedir('listarPedidosHorario', {}),
      pedir('listarReservasAgenda', { desde: hojeLocal() }),
    ]);
    setLista(l);
    setReservas(r);
  }, []);

  const buscar = useCallback(
    async (forcar: boolean) => {
      setBuscando(true);
      try {
        const r = await buscarPedidosAgenda(forcar);
        if (r && (r.reservas || r.conflitos || r.canceladas)) void recarregarSessao();
        if (forcar) setAviso(textoDaBusca(r));
      } catch (e) {
        setAviso((e as Error).message);
      } finally {
        setBuscando(false);
        await recarregar();
      }
    },
    [recarregar, recarregarSessao],
  );

  useEffect(() => {
    void pedir('obterAgendaPublica', {}).then(setConfig);
    void recarregar();
    // Ao abrir, busca se já passou o intervalo (no máximo a cada 10 min, plano gratuito).
    void buscar(false);
  }, [recarregar, buscar]);

  const nomeDoLink = useMemo(() => {
    const m = new Map(config?.links.map((l) => [l.id, l.nome]) ?? []);
    return (id: string) => m.get(id) ?? (id === 'principal' ? 'Link principal' : 'Link apagado');
  }, [config]);

  const novos = lista?.filter((p) => emAberto(p.situacao)) ?? [];
  const resolvidos = lista?.filter((p) => !emAberto(p.situacao)) ?? [];
  const limiteAviso = new Date(Date.now() + AVISAR_DIAS * 86_400_000).toISOString();
  const vaoApagar = lista?.filter((p) => p.apagaEm && p.apagaEm <= limiteAviso) ?? [];

  async function cadastrarEAgendar(p: PedidoHorario) {
    const r = await pedir('cadastrarDoPedido', { id: p.id });
    setAviso(r.jaEra ? 'Já era paciente: usei o cadastro que existe.' : 'Cadastro criado.');
    setAgendar({ p, pacienteId: r.pacienteId });
  }

  async function marcar(p: PedidoHorario, situacao: SituacaoPedido) {
    await pedir('marcarPedidoHorario', { id: p.id, situacao });
    await recarregar();
  }

  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Agenda', link: { to: '/agenda' } }}
        titulo="Pedidos de horário"
        info={`As fichas que chegaram pela sua agenda pública. Elas viajam seladas: só este app abre. O horário só fica reservado quando você agenda; antes disso, continua livre na página. Pedido que não vira atendimento tem os dados apagados no prazo da autorização (hoje, ${config?.guardaMeses ?? 6} meses; mude na agenda pública).`}
        acao={
          <Botao onClick={() => void buscar(true)} disabled={buscando}>
            <RefreshCw size={16} aria-hidden className={buscando ? 'animate-spin' : ''} />
            {buscando ? 'Buscando…' : 'Buscar agora'}
          </Botao>
        }
      />
      <div className="flex flex-col gap-4 px-4 py-4 lg:px-6">
        {aviso && (
          <p role="status" className="m-0 text-sm text-texto-suave">
            {aviso}
          </p>
        )}
        {!config && lista !== null && (
          <p className="m-0 rounded-ui bg-superficie p-3 text-sm">
            Você ainda não tem agenda pública. Crie em Configurações › Google Agenda e Outlook.
          </p>
        )}
        {vaoApagar.length > 0 && (
          <p className="m-0 rounded-ui bg-aviso-fundo p-3 text-sm text-aviso">
            {vaoApagar.length === 1
              ? '1 pedido sem atendimento vai ter os dados apagados'
              : `${vaoApagar.length} pedidos sem atendimento vão ter os dados apagados`}{' '}
            nos próximos {AVISAR_DIAS} dias, como prometido na autorização. Se a pessoa virou
            paciente, use "Cadastrar e agendar" antes.
          </p>
        )}
        <section aria-label="Pedidos em aberto" className="flex flex-col gap-2">
          <h2 className="m-0 text-[15px] font-semibold">Em aberto ({novos.length})</h2>
          {lista !== null && novos.length === 0 && (
            <p className="m-0 flex items-center gap-2 text-sm text-texto-suave">
              <Inbox size={16} aria-hidden /> Nenhum pedido esperando resposta.
            </p>
          )}
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {novos.map((p) => (
              <CartaoPedido
                key={p.id}
                p={p}
                link={nomeDoLink(p.linkId)}
                endereco={config ? enderecoDaAgenda(config.apelido, p.linkId) : null}
                ocupado={horarioOcupado(pacientes, p)}
                aoAgendar={() => void cadastrarEAgendar(p)}
                aoResponder={() => {
                  if (p.situacao === 'novo') void marcar(p, 'conversa');
                }}
                aoNaoConverteu={() => void marcar(p, 'nao_converteu')}
                aoArquivar={() => void marcar(p, 'arquivado')}
              />
            ))}
          </ul>
        </section>
        {reservas.length > 0 && (
          <ReservasDaPagina
            reservas={reservas}
            pacientes={pacientes}
            aoResolver={(id) => void pedir('resolverConflitoReserva', { id }).then(recarregar)}
          />
        )}
        {resolvidos.length > 0 && (
          <section aria-label="Pedidos respondidos" className="flex flex-col gap-2">
            <Botao
              variante="link"
              className="self-start"
              aria-expanded={verResolvidos}
              onClick={() => setVerResolvidos(!verResolvidos)}
            >
              {verResolvidos ? 'Esconder' : 'Ver'} respondidos ({resolvidos.length})
            </Botao>
            {verResolvidos && (
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {resolvidos.map((p) => (
                  <li
                    key={p.id}
                    aria-label={p.nome || 'Pedido'}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-borda p-3 text-sm"
                  >
                    <span>
                      <strong>{p.para === 'menor' && p.menorNome ? p.menorNome : p.nome}</strong> ·{' '}
                      {diaPorExtenso(p.data)} às {paraHora(p.minuto)} · {NOME_SITUACAO[p.situacao]}
                      {p.apagaEm && (
                        <span className="block text-xs text-texto-suave">
                          Dados apagados em {dataBr(hojeLocal(new Date(p.apagaEm)))}
                        </span>
                      )}
                    </span>
                    {p.situacao !== 'agendado' && (
                      <Botao
                        tamanho="medio"
                        variante="fantasma"
                        onClick={() => void marcar(p, 'novo')}
                      >
                        Voltar para em aberto
                      </Botao>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
      {agendar && (
        <AgendarSessao
          data={agendar.p.data}
          hora={paraHora(agendar.p.minuto)}
          pacienteId={agendar.pacienteId}
          aoAgendado={({ sessaoId, pacienteId }) =>
            void pedir('marcarPedidoHorario', {
              id: agendar.p.id,
              situacao: 'agendado',
              sessaoId,
              pacienteId,
            }).then(recarregar)
          }
          aoFechar={() => {
            setAgendar(null);
            void recarregar();
          }}
        />
      )}
    </>
  );
}

function textoDaBusca(r: Awaited<ReturnType<typeof buscarPedidosAgenda>>): string {
  if (!r) return 'Nenhum pedido novo.';
  const partes: string[] = [];
  if (r.novos)
    partes.push(`${r.novos} pedido${r.novos > 1 ? 's' : ''} novo${r.novos > 1 ? 's' : ''}`);
  if (r.reservas) partes.push(`${r.reservas} reserva${r.reservas > 1 ? 's' : ''} na agenda`);
  if (r.conflitos) partes.push(`${r.conflitos} reserva${r.conflitos > 1 ? 's' : ''} em conflito`);
  if (r.canceladas)
    partes.push(`${r.canceladas} cancelada${r.canceladas > 1 ? 's' : ''} pelo paciente`);
  if (r.documentos)
    partes.push(
      `${r.documentos} documento${r.documentos > 1 ? 's' : ''} da área do paciente (na ficha)`,
    );
  if (r.ligados)
    partes.push(
      `${r.ligados} paciente${r.ligados > 1 ? 's entraram' : ' entrou'} na área do paciente`,
    );
  return partes.length ? `${partes.join(', ')}.` : 'Nenhum pedido novo.';
}

const NOME_RESERVA: Record<ReservaAgenda['situacao'], string> = {
  marcada: 'Na agenda',
  conflito: 'Conflito de horário',
  cancelada: 'Cancelada pelo paciente',
  sem_paciente: 'Conta sem paciente ligado',
};

/** As reservas que pacientes liberados fizeram sozinhos na página (já viraram sessão). */
function ReservasDaPagina({
  reservas,
  pacientes,
  aoResolver,
}: {
  reservas: readonly ReservaAgenda[];
  pacientes: readonly PacienteLista[];
  aoResolver: (id: string) => void;
}) {
  const porId = new Map(pacientes.map((p) => [p.id, p]));
  return (
    <section aria-label="Reservas pela página" className="flex flex-col gap-2">
      <h2 className="m-0 text-[15px] font-semibold">Reservas pela página ({reservas.length})</h2>
      <p className="m-0 text-xs text-texto-suave">
        Pacientes liberados que reservaram sozinhos. Já estão na sua agenda; cancelamento do
        paciente tira a sessão sozinho se nada aconteceu nela.
      </p>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {reservas.map((r) => {
          const p = r.pacienteId ? porId.get(r.pacienteId) : undefined;
          const quando = `${diaPorExtenso(r.data)} às ${paraHora(r.minuto)}`;
          const primeiro = p?.nome.split(' ')[0] ?? '';
          const texto = `Oi, ${primeiro}! Vi sua reserva para ${quando}, mas esse horário acabou ficando ocupado aqui. Podemos combinar outro?`;
          return (
            <li
              key={r.id}
              aria-label={p?.nome ?? 'Reserva'}
              className={`flex flex-col gap-2 rounded-xl border p-3 text-sm ${
                r.situacao === 'conflito' ? 'border-aviso bg-aviso-fundo' : 'border-borda'
              }`}
            >
              <span>
                <strong>{p?.nome ?? 'Conta não ligada a paciente'}</strong> · {quando} ·{' '}
                {NOME_RESERVA[r.situacao]}
              </span>
              {r.situacao === 'conflito' && (
                <span className="flex flex-wrap items-center gap-2">
                  <span className="basis-full text-xs">
                    Este horário cruza com outro compromisso. A sessão foi criada mesmo assim:
                    combine outro horário com o paciente ou mantenha as duas.
                  </span>
                  {p?.celular && (
                    <a
                      className="inline-flex items-center gap-1 text-primaria"
                      href={linkWhatsApp(p.celular, texto)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <MessageCircle size={16} aria-hidden /> Mensagem pronta no WhatsApp
                    </a>
                  )}
                  <Botao tamanho="medio" variante="fantasma" onClick={() => aoResolver(r.id)}>
                    Resolvido
                  </Botao>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function CartaoPedido({
  p,
  link,
  endereco,
  ocupado,
  aoAgendar,
  aoResponder,
  aoNaoConverteu,
  aoArquivar,
}: {
  p: PedidoHorario;
  link: string;
  /** O link da agenda pública por onde a pessoa veio, para escolher outro horário. */
  endereco: string | null;
  ocupado: boolean;
  aoAgendar: () => void;
  aoResponder: () => void;
  aoNaoConverteu: () => void;
  aoArquivar: () => void;
}) {
  const quando = `${diaPorExtenso(p.data)} às ${paraHora(p.minuto)}`;
  const primeiro = p.nome.split(' ')[0] ?? '';
  const textoConfirmar = `Olá, ${primeiro}! Recebi o seu pedido para ${quando}. Está confirmado.`;
  const textoOutro = `Olá, ${primeiro}! Recebi o seu pedido para ${quando}, mas esse horário não está mais livre. ${endereco ? `Você pode escolher outro aqui: ${endereco}` : 'Posso te oferecer outro?'}`;
  const passou = p.data < new Date().toLocaleDateString('sv-SE');
  return (
    <li
      aria-label={p.para === 'menor' && p.menorNome ? p.menorNome : p.nome}
      className="flex flex-col gap-2 rounded-xl border border-borda bg-superficie-elevada p-3"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <strong className="text-[15px]">
          {p.para === 'menor' && p.menorNome ? p.menorNome : p.nome}
        </strong>
        <span className="text-xs text-texto-suave">
          {p.situacao === 'conversa' && (
            <>
              <strong className="text-texto">Em conversa</strong> ·{' '}
            </>
          )}
          {link} · chegou {dataBr(hojeLocal(new Date(p.recebidoEm)))}
        </span>
      </div>
      <p className="m-0 text-sm first-letter:uppercase">
        Pediu <strong>{quando}</strong> ({p.duracaoMin} min)
      </p>
      {(ocupado || passou) && (
        <p role="alert" className="m-0 rounded-ui bg-aviso-fundo p-2 text-sm text-aviso">
          {passou
            ? 'Este horário já passou.'
            : 'Este horário já está ocupado na sua agenda. Ofereça outro pelo WhatsApp.'}
        </p>
      )}
      <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
        {p.para === 'menor' && (
          <>
            <dt className="text-texto-suave">Menor</dt>
            <dd className="m-0">
              {p.menorNome}
              {p.menorNascimento &&
                `, ${idade(p.menorNascimento)} anos (${dataBr(p.menorNascimento)})`}
            </dd>
            <dt className="text-texto-suave">Responsável</dt>
            <dd className="m-0">{p.nome}</dd>
          </>
        )}
        <dt className="text-texto-suave">CPF</dt>
        <dd className="m-0">{formatarCpf(p.cpf)}</dd>
        <dt className="text-texto-suave">E-mail</dt>
        <dd className="m-0 break-all">{p.email}</dd>
        <dt className="text-texto-suave">Celular</dt>
        <dd className="m-0">{p.celular}</dd>
        {p.contatoFuturo && (
          <>
            <dt className="text-texto-suave">Contato futuro</dt>
            <dd className="m-0">Aceitou receber aviso de outros horários</dd>
          </>
        )}
      </dl>
      <div className="flex flex-wrap gap-1.5">
        {!ocupado && !passou && (
          <Botao variante="primaria" tamanho="medio" onClick={aoAgendar}>
            <CalendarCheck size={16} aria-hidden /> Cadastrar e agendar
          </Botao>
        )}
        <a
          href={linkWhatsApp(p.celular, ocupado || passou ? textoOutro : textoConfirmar)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={aoResponder}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-ui px-3 text-sm text-primaria"
        >
          <MessageCircle size={16} aria-hidden /> Responder pelo WhatsApp
        </a>
        <Botao tamanho="medio" variante="fantasma" onClick={aoNaoConverteu}>
          <UserX size={16} aria-hidden /> Não converteu
        </Botao>
        <Botao tamanho="medio" variante="fantasma" onClick={aoArquivar}>
          <Archive size={16} aria-hidden /> Arquivar
        </Botao>
        <Info rotulo="Sobre o consentimento">{p.consentimento}</Info>
      </div>
    </li>
  );
}
