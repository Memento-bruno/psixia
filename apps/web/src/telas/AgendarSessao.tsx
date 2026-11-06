// "Agendar nova sessão" (pedido do Bruno, 30/10): ao lado de "Nova sessão", só reserva o horário.
// Escolhe o paciente, a data e a hora; a sessão entra na Agenda com a presença a marcar (não conta
// como realizada) e o horário fica travado: outra sessão no mesmo horário não é agendada. Um
// compromisso ocupado do Google ou do Outlook só avisa (pode ser algo que ela vai remarcar).
import { buscarPacientes } from '@psixia/core';
import { Botao, CampoBusca, CampoTexto, estiloBotao } from '@psixia/ui';
import { useNavigate } from '@tanstack/react-router';
import { Check, X } from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  agendaLembrada,
  compromissos,
  DURACAO_PADRAO,
  externosDoDia,
  externosNoHorario,
  sessoesNoHorario,
} from '../app/agenda';
import { useCompromissosExternos } from '../app/agendaExterna';
import { useFicha } from '../app/ficha';
import { useSessao } from '../app/sessao';
import type { FichaPaciente } from '../banco/pacientes';
import { useCamposSessao } from './FormSessao';
import { CamposOnline } from './SessaoOnline';

const DIA_LONGO = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
const dataLonga = (d: string) =>
  DIA_LONGO.format(
    new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))),
  );
const somarMinutos = (hora: string, min: number) => {
  const t = Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5)) + min;
  return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

type Pacientes = ReturnType<typeof useSessao>['pacientes'];
type Agendada = { id: string; nome: string; data: string; hora: string; online: boolean };

/** A lista de pacientes ativos com a busca (também na "Nova sessão"). */
export function ListaPacientesAtivos({
  pacientes,
  aoEscolher,
}: {
  pacientes: Pacientes;
  aoEscolher: (id: string) => void;
}) {
  const [termo, setTermo] = useState('');
  const ativos = useMemo(
    () =>
      buscarPacientes(
        pacientes.filter((p) => p.status === 'ativo'),
        termo,
      ).slice(0, 50),
    [pacientes, termo],
  );
  return (
    <>
      <CampoBusca
        rotulo="Buscar paciente"
        placeholder="Nome ou P000123"
        value={termo}
        onChange={(e) => setTermo(e.target.value)}
        autoFocus
      />
      <ul className="m-0 max-h-[50vh] list-none overflow-y-auto p-0" aria-label="Pacientes ativos">
        {ativos.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => aoEscolher(p.id)}
              className="flex w-full items-center justify-between gap-2 rounded-ui px-2 py-2 text-left hover:bg-superficie"
            >
              <span className="truncate text-sm font-semibold">{p.nome}</span>
              <span className="shrink-0 text-xs text-texto-suave tabular-nums">{p.codigo}</span>
            </button>
          </li>
        ))}
        {ativos.length === 0 && (
          <li className="px-2 py-4 text-center text-sm text-texto-suave">
            Nenhum paciente ativo encontrado.
          </li>
        )}
      </ul>
    </>
  );
}

export function AgendarSessao({
  data: d,
  hora,
  pacienteId,
  naAgenda = false,
  aoAgendado,
  aoFechar,
}: {
  data: string;
  hora?: string | undefined;
  /** Aberto na ficha: o paciente já vem escolhido. */
  pacienteId?: string | undefined;
  /** Aberto na própria Agenda: depois de agendar não precisa do "Ver na agenda". */
  naAgenda?: boolean;
  /** Grupo F (06/11): avisa quem abriu (lista de espera, compromisso de fora) que agendou. */
  aoAgendado?: ((a: { sessaoId: string; pacienteId: string }) => void) | undefined;
  aoFechar: () => void;
}) {
  const { pacientes } = useSessao();
  const navegar = useNavigate();
  const dialogo = useRef<HTMLDialogElement>(null);
  const [escolhido, setEscolhido] = useState(pacienteId);
  const [agendada, setAgendada] = useState<Agendada>();
  useEffect(() => {
    dialogo.current?.showModal();
  }, []);
  const fechar = () => dialogo.current?.close();

  let corpo: ReactNode;
  let subtitulo: string;
  if (agendada) {
    subtitulo = 'Pronto: o horário está reservado.';
    corpo = (
      <div className="flex flex-col gap-3">
        <p className="m-0 flex items-start gap-2 rounded-ui bg-sucesso-fundo px-3 py-2 text-sm">
          <Check size={16} aria-hidden className="mt-0.5 shrink-0 text-sucesso" />
          <span>
            <strong>{agendada.nome}</strong>, {dataLonga(agendada.data)} às {agendada.hora}. A
            presença fica para marcar no dia.
          </span>
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          {agendada.online && (
            <Botao
              onClick={() => {
                fechar();
                void navegar({
                  to: '/pacientes/$id/sessoes/$sessao',
                  params: { id: escolhido ?? '', sessao: agendada.id },
                });
              }}
            >
              Abrir a sessão (link e aviso)
            </Botao>
          )}
          {!naAgenda && (
            <Botao
              onClick={() => {
                agendaLembrada.data = agendada.data;
                fechar();
                void navegar({ to: '/agenda' });
              }}
            >
              Ver na agenda
            </Botao>
          )}
          <Botao variante="primaria" onClick={fechar}>
            Pronto
          </Botao>
        </div>
      </div>
    );
  } else if (!escolhido) {
    subtitulo = `${dataLonga(d)}${hora ? ` às ${hora}` : ''}. Para quem?`;
    corpo = <ListaPacientesAtivos pacientes={pacientes} aoEscolher={setEscolhido} />;
  } else {
    subtitulo = 'Só reserva o horário; a sessão é registrada no dia.';
    corpo = (
      <FichaParaAgendar
        id={escolhido}
        data={d}
        hora={hora}
        aoTrocar={pacienteId ? undefined : () => setEscolhido(undefined)}
        aoAgendar={(a) => {
          setAgendada(a);
          aoAgendado?.({ sessaoId: a.id, pacienteId: escolhido });
        }}
      />
    );
  }

  return (
    <dialog
      ref={dialogo}
      onClose={aoFechar}
      aria-label="Agendar nova sessão"
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(32rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-borda bg-superficie-elevada p-0 text-texto shadow-ui backdrop:bg-black/40"
    >
      <div className="flex flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="m-0 text-base font-semibold">Agendar nova sessão</h2>
            <p className="m-0 text-sm text-texto-suave first-letter:uppercase">{subtitulo}</p>
          </div>
          <button
            type="button"
            onClick={fechar}
            aria-label="Fechar"
            className={estiloBotao({ variante: 'fantasma', tamanho: 'pequeno', icone: true })}
          >
            <X size={16} aria-hidden />
          </button>
        </div>
        {corpo}
      </div>
    </dialog>
  );
}

function FichaParaAgendar(props: {
  id: string;
  data: string;
  hora?: string | undefined;
  aoTrocar?: (() => void) | undefined;
  aoAgendar: (a: Agendada) => void;
}) {
  const { ficha } = useFicha(props.id);
  if (ficha === undefined) return <p className="m-0 text-sm text-texto-suave">Carregando…</p>;
  if (ficha === null)
    return <p className="m-0 text-sm text-texto-suave">Esse paciente não foi encontrado.</p>;
  return <CamposAgendar ficha={ficha} {...props} />;
}

function CamposAgendar({
  ficha,
  data: d,
  hora,
  aoTrocar,
  aoAgendar,
}: {
  ficha: FichaPaciente;
  data: string;
  hora?: string | undefined;
  aoTrocar?: (() => void) | undefined;
  aoAgendar: (a: Agendada) => void;
}) {
  const { pacientes } = useSessao();
  // Sem hora escolhida na grade: a da última sessão (o paciente costuma vir no mesmo horário).
  const { campos, mudar, erros, gravando, gravar } = useCamposSessao(
    ficha,
    undefined,
    { data: d, hora: hora ?? ficha.sessoes[0]?.hora_inicio ?? '' },
    true,
  );
  const [erroHora, setErroHora] = useState<string>();
  const duracao = Number(campos.duracao) || DURACAO_PADRAO;
  const dia = campos.data;
  const externos = useCompromissosExternos(dia || d, dia || d);
  const ocupadas = dia && campos.hora ? sessoesNoHorario(pacientes, dia, campos.hora, duracao) : [];
  const deFora = dia && campos.hora ? externosNoHorario(externos, dia, campos.hora, duracao) : [];

  // A agenda daquele dia, para escolher um horário livre.
  const doDia = useMemo(() => {
    if (!dia) return [];
    const sessoes = compromissos(pacientes, dia, dia)
      .filter((c) => c.hora_inicio && c.presenca !== 'falta_justificada')
      .map((c) => ({
        chave: c.id,
        de: c.hora_inicio as string,
        ate: somarMinutos(c.hora_inicio as string, c.duracao_min ?? DURACAO_PADRAO),
        nome: c.paciente.nome,
      }));
    const { comHora } = externosDoDia(externos, dia);
    const fora = comHora
      .filter((x) => !x.e.livre)
      .map((x) => ({
        chave: `e:${x.e.id}`,
        de: somarMinutos('00:00', x.inicio),
        ate: somarMinutos('00:00', x.fim),
        nome: `Ocupado (${x.e.conta} · ${x.e.agenda})`,
      }));
    return [...sessoes, ...fora].sort((a, b) => a.de.localeCompare(b.de));
  }, [pacientes, externos, dia]);
  const travadas = new Set(ocupadas.map((c) => c.id));

  async function agendar(e: FormEvent) {
    e.preventDefault();
    if (!campos.hora) return setErroHora('Escolha o horário.');
    if (ocupadas.length) return setErroHora('Esse horário já está reservado. Escolha outro.');
    setErroHora(undefined);
    const id = await gravar(false);
    if (id)
      aoAgendar({
        id,
        nome: ficha.nome,
        data: campos.data,
        hora: campos.hora,
        online: !!campos.online,
      });
  }

  return (
    <form onSubmit={(e) => void agendar(e)} noValidate className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 rounded-ui bg-superficie px-3 py-2">
        <span className="min-w-0 truncate text-sm font-semibold">{ficha.nome}</span>
        {aoTrocar && (
          <button
            type="button"
            onClick={aoTrocar}
            className="shrink-0 text-xs font-medium text-primaria hover:underline"
          >
            Trocar paciente
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)_minmax(0,2fr)]">
        <CampoTexto
          rotulo="Data"
          type="date"
          value={campos.data}
          onChange={(e) => mudar('data')(e.target.value)}
          erro={erros.data}
          className="col-span-2 sm:col-span-1"
        />
        <CampoTexto
          rotulo="Hora"
          type="time"
          value={campos.hora}
          onChange={(e) => {
            setErroHora(undefined);
            mudar('hora')(e.target.value);
          }}
          erro={erroHora}
        />
        <CampoTexto
          rotulo="Minutos"
          inputMode="numeric"
          value={campos.duracao}
          onChange={(e) => mudar('duracao')(e.target.value)}
          erro={erros.duracao}
        />
      </div>
      {ocupadas.length > 0 && (
        <p role="alert" className="m-0 rounded-ui bg-perigo-fundo px-3 py-2 text-sm text-perigo">
          Horário travado:{' '}
          {ocupadas.map((c) => `${c.paciente.nome} às ${c.hora_inicio}`).join(', ')}.
        </p>
      )}
      {ocupadas.length === 0 && deFora.length > 0 && (
        <p className="m-0 rounded-ui bg-info-fundo px-3 py-2 text-sm text-primaria">
          Nesse horário há um compromisso ocupado em outra agenda:{' '}
          {deFora.map((x) => `${x.titulo} (${x.conta} · ${x.agenda})`).join(', ')}. Dá para agendar
          mesmo assim.
        </p>
      )}
      {dia && (
        <section aria-label="Agenda do dia" className="flex flex-col gap-1.5">
          <span className="text-sm font-medium first-letter:uppercase">{dataLonga(dia)}</span>
          {doDia.length === 0 ? (
            <p className="m-0 text-xs text-texto-suave">Nenhum horário ocupado nesse dia.</p>
          ) : (
            <ul className="m-0 flex max-h-32 list-none flex-col gap-1 overflow-y-auto p-0">
              {doDia.map((x) => (
                <li
                  key={x.chave}
                  className={`flex gap-2 rounded-ui px-2 py-1 text-xs ${travadas.has(x.chave) ? 'bg-perigo-fundo text-perigo' : 'bg-superficie text-texto-suave'}`}
                >
                  <span className="shrink-0 font-semibold tabular-nums">
                    {x.de}–{x.ate}
                  </span>
                  <span className="truncate">{x.nome}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <CamposOnline ficha={ficha} campos={campos} mudar={mudar} erros={erros} />
      <div className="flex justify-end">
        <Botao type="submit" variante="primaria" disabled={gravando || ocupadas.length > 0}>
          Agendar
        </Botao>
      </div>
    </form>
  );
}
