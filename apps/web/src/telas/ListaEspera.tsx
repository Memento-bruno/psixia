// Lista de espera (Grupo F, pedido do Bruno, 06/11): em Pacientes › Lista de espera, quem quer um
// horário e ainda não tem, com o contato, os dias e turnos que servem, a prioridade e a data de
// entrada. Quando um horário fica livre, a Agenda abre o "Horário livre" daqui: quem combina, com o
// aviso pronto pelo WhatsApp ou pelo e-mail (um toque por pessoa, como a fila das campanhas).
import { dataBr, hojeLocal } from '@psixia/core';
import { Botao, CampoArea, CampoTexto, Etiqueta, estiloBotao, Info, Segmentado } from '@psixia/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  CalendarClock,
  Hourglass,
  Mail,
  MessageCircle,
  PenLine,
  Plus,
  Trash2,
  Undo2,
  UserPlus,
  X,
} from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { diasEntre } from '../app/analises';
import { diaPorExtenso } from '../app/avisoSessao';
import {
  celularWhatsApp,
  DIAS_CURTOS,
  emailDe,
  NOME_PRIORIDADE,
  NOME_TURNO,
  naFila,
  preferenciaTexto,
  sugestoes,
  textoAvisoEspera,
} from '../app/listaEspera';
import { linkEmail, linkWhatsApp } from '../app/mensagens';
import { useSessao } from '../app/sessao';
import { ErroBanco, pedir } from '../banco/cliente';
import {
  type DadosEspera,
  type Espera,
  PRIORIDADES,
  type Prioridade,
  TURNOS,
  type Turno,
} from '../banco/listaEspera';
import { AgendarSessao, ListaPacientesAtivos } from './AgendarSessao';
import { useNomeProfissional } from './Confirmar';
import { CabecalhoInterno } from './comum';

/** A lista de espera carregada do banco, com o recarregar. */
export function useListaEspera(): { lista: Espera[]; recarregar: () => Promise<void> } {
  const [lista, setLista] = useState<Espera[]>([]);
  const recarregar = useCallback(async () => {
    try {
      setLista(await pedir('listarEspera', {}));
    } catch {
      // Banco fechado (bloqueio): fica a lista que estava.
    }
  }, []);
  useEffect(() => {
    void recarregar();
  }, [recarregar]);
  return { lista, recarregar };
}

const TOM_PRIORIDADE: Record<Prioridade, 'perigo' | 'info' | 'neutro'> = {
  alta: 'perigo',
  normal: 'info',
  baixa: 'neutro',
};

const VAZIA = (hoje: string): DadosEspera => ({
  pacienteId: null,
  nome: '',
  celular: null,
  email: null,
  dias: [],
  turnos: [],
  prioridade: 'normal',
  observacao: null,
  entrada: hoje,
});

const haQuanto = (de: string, hoje: string) => {
  const d = Math.max(0, diasEntre(de, hoje));
  return d === 0 ? 'entrou hoje' : d === 1 ? 'há 1 dia' : `há ${d} dias`;
};

export function TelaListaEspera() {
  const { lista, recarregar } = useListaEspera();
  const [editando, setEditando] = useState<{ id: string | null; dados: DadosEspera } | null>(null);
  const [agendar, setAgendar] = useState<Espera | null>(null);
  const [verSairam, setVerSairam] = useState(false);
  const hoje = hojeLocal();
  const fila = naFila(lista);
  const sairam = lista.filter((e) => e.resolvidoEm);

  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Pacientes', link: { to: '/pacientes' } }}
        titulo="Lista de espera"
        info="Quem quer um horário e ainda não tem. Quando uma sessão é cancelada ou sobra um horário no seu atendimento, a Agenda mostra quem daqui combina e deixa avisar com a mensagem pronta."
        acao={
          <Botao variante="primaria" onClick={() => setEditando({ id: null, dados: VAZIA(hoje) })}>
            <Plus size={16} aria-hidden />
            Adicionar
          </Botao>
        }
      />
      <div className="flex flex-col gap-4 px-4 pt-4 pb-8 lg:px-6">
        {editando && (
          <FormEspera
            key={editando.id ?? 'nova'}
            id={editando.id}
            inicial={editando.dados}
            aoFechar={() => setEditando(null)}
            aoGravar={async () => {
              setEditando(null);
              await recarregar();
            }}
          />
        )}
        <section
          aria-label="Na espera"
          className="flex flex-col rounded-2xl border border-borda bg-superficie-elevada"
        >
          <header className="flex items-center gap-2 px-4 pt-4 pb-2">
            <h2 className="m-0 flex items-center gap-2 text-[15px] font-semibold">
              Na espera
              <span className="rounded-full bg-info-fundo px-2 py-px text-xs font-bold text-primaria tabular-nums">
                {fila.length}
              </span>
            </h2>
            <Info rotulo="Sobre a ordem da lista">
              Na ordem de chamar: prioridade alta primeiro e, dentro dela, quem entrou antes.
            </Info>
          </header>
          {fila.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 pt-4 pb-8 text-center">
              <span className="flex size-12 items-center justify-center rounded-full bg-info-fundo text-primaria">
                <Hourglass size={22} aria-hidden />
              </span>
              <p className="m-0 text-sm text-texto-suave">
                Ninguém na lista. Toque em “Adicionar” quando alguém pedir um horário que você ainda
                não tem.
              </p>
            </div>
          ) : (
            <ul aria-label="Lista de espera" className="m-0 list-none p-0">
              {fila.map((e) => (
                <LinhaEspera
                  key={e.id}
                  e={e}
                  hoje={hoje}
                  aoEditar={() => setEditando({ id: e.id, dados: e })}
                  aoAgendar={() => setAgendar(e)}
                  aoMudar={recarregar}
                />
              ))}
            </ul>
          )}
        </section>
        {sairam.length > 0 && (
          <section className="flex flex-col gap-2" aria-label="Saíram da lista">
            <Botao
              variante="link"
              className="self-start"
              aria-expanded={verSairam}
              onClick={() => setVerSairam((v) => !v)}
            >
              {verSairam ? 'Esconder' : 'Ver'} quem saiu da lista ({sairam.length})
            </Botao>
            {verSairam && (
              <ul className="m-0 list-none rounded-2xl border border-borda bg-superficie-elevada p-0">
                {sairam.map((e) => (
                  <li
                    key={e.id}
                    className="flex flex-wrap items-center gap-2 border-t border-borda-suave px-4 py-3 first:border-t-0"
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-semibold">{e.nome}</span>
                      <span className="text-xs text-texto-suave">
                        Saiu em {dataBr(e.resolvidoEm ?? hoje)}
                      </span>
                    </span>
                    <Botao
                      tamanho="medio"
                      onClick={() =>
                        void pedir('resolverEspera', { id: e.id, dia: null }).then(recarregar)
                      }
                    >
                      <Undo2 size={15} aria-hidden />
                      Voltar para a lista
                    </Botao>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
      {agendar && (
        <AgendarDaEspera
          e={agendar}
          data={hoje}
          aoFechar={() => {
            setAgendar(null);
            void recarregar();
          }}
        />
      )}
    </>
  );
}

function LinhaEspera({
  e,
  hoje,
  aoEditar,
  aoAgendar,
  aoMudar,
}: {
  e: Espera;
  hoje: string;
  aoEditar: () => void;
  aoAgendar: () => void;
  aoMudar: () => Promise<void>;
}) {
  const { pacientes } = useSessao();
  const navegar = useNavigate();
  const paciente = e.pacienteId ? pacientes.find((p) => p.id === e.pacienteId) : undefined;
  const contato = [e.celular ?? paciente?.celular, e.email ?? paciente?.email]
    .filter(Boolean)
    .join(' · ');
  return (
    <li className="flex flex-col gap-2 border-t border-borda-suave px-4 py-3 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-1.5">
          {paciente ? (
            <Link
              to="/pacientes/$id"
              params={{ id: paciente.id }}
              className="truncate text-[15px] font-semibold text-texto no-underline hover:text-primaria"
            >
              {e.nome}
            </Link>
          ) : (
            <span className="truncate text-[15px] font-semibold">{e.nome}</span>
          )}
          <Etiqueta tom={TOM_PRIORIDADE[e.prioridade]}>
            Prioridade {NOME_PRIORIDADE[e.prioridade].toLowerCase()}
          </Etiqueta>
          <Etiqueta tom="neutro">{paciente ? 'Paciente' : 'Pessoa nova'}</Etiqueta>
        </span>
        <span className="text-xs text-texto-suave">
          {preferenciaTexto(e)} · {haQuanto(e.entrada, hoje)}
          {e.avisadoEm ? ` · avisado em ${dataBr(e.avisadoEm)}` : ''}
        </span>
        {contato && <span className="text-xs break-all text-texto-suave">{contato}</span>}
        {e.observacao && <span className="text-xs text-texto">{e.observacao}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {paciente ? (
          <Botao tamanho="medio" variante="suave" onClick={aoAgendar}>
            <CalendarClock size={15} aria-hidden />
            Agendar
          </Botao>
        ) : (
          <Botao
            tamanho="medio"
            variante="suave"
            onClick={() => void navegar({ to: '/pacientes/novo', search: { espera: e.id } })}
          >
            <UserPlus size={15} aria-hidden />
            Cadastrar paciente
          </Botao>
        )}
        <Botao
          tamanho="medio"
          variante="fantasma"
          icone
          onClick={aoEditar}
          aria-label={`Editar ${e.nome}`}
          title="Editar"
        >
          <PenLine size={16} aria-hidden />
        </Botao>
        <Botao
          tamanho="medio"
          variante="fantasma"
          onClick={() => void pedir('resolverEspera', { id: e.id, dia: hoje }).then(aoMudar)}
          aria-label={`Tirar ${e.nome} da lista`}
          title="Saiu da lista (agendou por fora ou desistiu)"
        >
          <X size={15} aria-hidden />
          Saiu
        </Botao>
        <Botao
          tamanho="medio"
          variante="apagar"
          icone
          aria-label={`Apagar ${e.nome}`}
          title="Apagar"
          onClick={() => {
            if (window.confirm(`Apagar ${e.nome} da lista de espera?`))
              void pedir('excluirEspera', { id: e.id }).then(aoMudar);
          }}
        >
          <Trash2 size={16} aria-hidden />
        </Botao>
      </div>
    </li>
  );
}

/** Botões que ligam e desligam (dias da semana, turnos). */
function Escolhas<T extends string | number>({
  rotulo,
  opcoes,
  valor,
  aoMudar,
}: {
  rotulo: string;
  opcoes: readonly { valor: T; rotulo: string; longo?: string }[];
  valor: readonly T[];
  aoMudar: (v: T[]) => void;
}) {
  return (
    <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
      <legend className="mb-1.5 p-0 text-sm font-medium">{rotulo}</legend>
      <div className="flex flex-wrap gap-1.5">
        {opcoes.map((o) => {
          const ligado = valor.includes(o.valor);
          return (
            <button
              key={String(o.valor)}
              type="button"
              aria-pressed={ligado}
              aria-label={o.longo ?? o.rotulo}
              onClick={() =>
                aoMudar(ligado ? valor.filter((v) => v !== o.valor) : [...valor, o.valor])
              }
              className={estiloBotao({
                variante: ligado ? 'suave' : 'secundaria',
                tamanho: 'pequeno',
              })}
            >
              {o.rotulo}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

const DIAS_LONGOS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
// A semana do consultório começa na segunda.
const ORDEM_DIAS = [1, 2, 3, 4, 5, 6, 0];

function FormEspera({
  id,
  inicial,
  aoFechar,
  aoGravar,
}: {
  id: string | null;
  inicial: DadosEspera;
  aoFechar: () => void;
  aoGravar: () => Promise<void>;
}) {
  const { pacientes } = useSessao();
  const [d, setD] = useState<DadosEspera>(inicial);
  const [quem, setQuem] = useState<'novo' | 'paciente'>(inicial.pacienteId ? 'paciente' : 'novo');
  const [erros, setErros] = useState<Record<string, string>>({});
  const [gravando, setGravando] = useState(false);
  const paciente = d.pacienteId ? pacientes.find((p) => p.id === d.pacienteId) : undefined;
  const mudar = <K extends keyof DadosEspera>(k: K, v: DadosEspera[K]) =>
    setD((x) => ({ ...x, [k]: v }));

  async function salvar(ev: FormEvent) {
    ev.preventDefault();
    setGravando(true);
    try {
      await pedir('salvarEspera', {
        id,
        dados: quem === 'novo' ? { ...d, pacienteId: null } : d,
      });
      await aoGravar();
    } catch (x) {
      if (x instanceof ErroBanco && x.codigo === 'invalido') setErros(x.campos);
      else throw x;
    } finally {
      setGravando(false);
    }
  }

  return (
    <form
      onSubmit={(ev) => void salvar(ev)}
      noValidate
      aria-label={id ? 'Editar pessoa da lista' : 'Adicionar à lista de espera'}
      className="flex flex-col gap-4 rounded-2xl border border-primaria bg-superficie-elevada p-4"
    >
      <h2 className="m-0 text-base font-semibold">
        {id ? 'Editar' : 'Adicionar à lista de espera'}
      </h2>
      <Segmentado<'novo' | 'paciente'>
        rotulo="Quem é"
        valor={quem}
        aoMudar={setQuem}
        opcoes={[
          { valor: 'novo', rotulo: 'Pessoa nova' },
          { valor: 'paciente', rotulo: 'Já é paciente' },
        ]}
      />
      {quem === 'paciente' && !paciente && (
        <div className="flex flex-col gap-2">
          <ListaPacientesAtivos
            pacientes={pacientes}
            aoEscolher={(pid) => {
              const p = pacientes.find((x) => x.id === pid);
              setD((x) => ({ ...x, pacienteId: pid, nome: p?.nome ?? x.nome }));
            }}
          />
          {erros.nome && <p className="m-0 text-sm text-perigo">Escolha o paciente.</p>}
        </div>
      )}
      {quem === 'paciente' && paciente && (
        <div className="flex items-center justify-between gap-2 rounded-ui bg-superficie px-3 py-2">
          <span className="min-w-0 truncate text-sm font-semibold">{paciente.nome}</span>
          <button
            type="button"
            onClick={() => setD((x) => ({ ...x, pacienteId: null }))}
            className="shrink-0 text-xs font-medium text-primaria hover:underline"
          >
            Trocar paciente
          </button>
        </div>
      )}
      {quem === 'novo' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <CampoTexto
            rotulo="Nome"
            value={d.nome}
            onChange={(ev) => mudar('nome', ev.target.value)}
            erro={erros.nome}
            autoComplete="off"
          />
          <CampoTexto
            rotulo="Celular"
            type="tel"
            inputMode="tel"
            value={d.celular ?? ''}
            onChange={(ev) => mudar('celular', ev.target.value)}
            erro={erros.celular}
            placeholder="(11) 98888-7777"
          />
          <CampoTexto
            rotulo="E-mail"
            type="email"
            value={d.email ?? ''}
            onChange={(ev) => mudar('email', ev.target.value)}
            erro={erros.email}
          />
        </div>
      )}
      <Escolhas<number>
        rotulo="Dias que servem (nenhum = qualquer dia)"
        opcoes={ORDEM_DIAS.map((x) => ({
          valor: x,
          rotulo: DIAS_CURTOS[x] ?? '',
          longo: DIAS_LONGOS[x] ?? '',
        }))}
        valor={d.dias}
        aoMudar={(v) => mudar('dias', v)}
      />
      <Escolhas<Turno>
        rotulo="Turnos que servem (nenhum = qualquer horário)"
        opcoes={TURNOS.map((t) => ({ valor: t, rotulo: NOME_TURNO[t] }))}
        valor={d.turnos}
        aoMudar={(v) => mudar('turnos', v)}
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Prioridade</span>
          <Segmentado<Prioridade>
            rotulo="Prioridade"
            valor={d.prioridade}
            aoMudar={(v) => mudar('prioridade', v)}
            opcoes={PRIORIDADES.map((p) => ({ valor: p, rotulo: NOME_PRIORIDADE[p] }))}
          />
        </div>
        <CampoTexto
          rotulo="Entrou na lista em"
          type="date"
          value={d.entrada}
          onChange={(ev) => mudar('entrada', ev.target.value)}
          erro={erros.entrada}
        />
      </div>
      <CampoArea
        rotulo="Observação"
        ajuda="Algo prático, como quem indicou ou se prefere online. Nada clínico: a lista não é prontuário."
        value={d.observacao ?? ''}
        onChange={(ev) => mudar('observacao', ev.target.value)}
        rows={2}
      />
      <div className="flex flex-wrap justify-end gap-2">
        <Botao variante="fantasma" onClick={aoFechar}>
          Cancelar
        </Botao>
        <Botao type="submit" variante="primaria" disabled={gravando}>
          Salvar
        </Botao>
      </div>
    </form>
  );
}

/** Agenda a sessão de quem está na lista e, agendada, tira a pessoa da lista. */
function AgendarDaEspera({
  e,
  data,
  hora,
  aoFechar,
}: {
  e: Espera;
  data: string;
  hora?: string | undefined;
  aoFechar: () => void;
}) {
  return (
    <AgendarSessao
      data={data}
      hora={hora}
      pacienteId={e.pacienteId ?? undefined}
      naAgenda
      aoAgendado={() => void pedir('resolverEspera', { id: e.id, dia: hojeLocal() })}
      aoFechar={aoFechar}
    />
  );
}

/**
 * Um horário que ficou livre: quem da lista de espera combina, com o aviso pronto pelo WhatsApp ou
 * pelo e-mail e o agendar (para quem já é paciente). Abre na Agenda.
 */
export function HorarioLivre({
  data,
  hora,
  aoFechar,
}: {
  data: string;
  hora: string;
  aoFechar: () => void;
}) {
  const { pacientes } = useSessao();
  const { lista, recarregar } = useListaEspera();
  const profissional = useNomeProfissional();
  const dialogo = useRef<HTMLDialogElement>(null);
  const [agendar, setAgendar] = useState<Espera | null>(null);
  const hoje = hojeLocal();
  useEffect(() => {
    dialogo.current?.showModal();
  }, []);
  const quem = useMemo(() => sugestoes(lista, data, hora), [lista, data, hora]);
  const outros = naFila(lista).length - quem.length;
  const avisar = (e: Espera) =>
    void pedir('marcarAvisadoEspera', { id: e.id, dia: hoje }).then(recarregar);

  if (agendar)
    return (
      <AgendarDaEspera
        e={agendar}
        data={data}
        hora={hora}
        aoFechar={() => {
          setAgendar(null);
          void recarregar();
          aoFechar();
        }}
      />
    );

  return (
    <dialog
      ref={dialogo}
      onClose={aoFechar}
      aria-label="Horário livre"
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(34rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-borda bg-superficie-elevada p-0 text-texto shadow-ui backdrop:bg-black/40"
    >
      <div className="flex flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="m-0 flex items-center gap-1.5 text-base font-semibold">
              Horário livre
              <Info rotulo="Sobre o horário livre">
                Quem da lista de espera aceita este dia e este turno, na ordem de chamar. O WhatsApp
                e o e-mail abrem com o aviso escrito: você revisa e decide se manda.
              </Info>
            </h2>
            <p className="m-0 text-sm text-texto-suave first-letter:uppercase">
              {diaPorExtenso(data)} às {hora}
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
        {quem.length === 0 ? (
          <p className="m-0 text-sm text-texto-suave">
            Ninguém da lista de espera combina com este horário
            {outros > 0 ? ` (${outros} na lista preferem outros dias ou turnos)` : ''}.
          </p>
        ) : (
          <ul aria-label="Quem combina" className="m-0 flex list-none flex-col p-0">
            {quem.map((e) => {
              const texto = textoAvisoEspera({ nome: e.nome, data, hora, profissional });
              const cel = celularWhatsApp(e, pacientes);
              const email = emailDe(e, pacientes);
              return (
                <li
                  key={e.id}
                  className="flex flex-col gap-2 border-t border-borda-suave py-2.5 first:border-t-0"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                      {e.nome}
                      <Etiqueta tom={TOM_PRIORIDADE[e.prioridade]}>
                        {NOME_PRIORIDADE[e.prioridade]}
                      </Etiqueta>
                    </span>
                    <span className="text-xs text-texto-suave">
                      {preferenciaTexto(e)} · {haQuanto(e.entrada, hoje)}
                      {e.avisadoEm ? ` · avisado em ${dataBr(e.avisadoEm)}` : ''}
                    </span>
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {cel && (
                      <a
                        href={linkWhatsApp(cel, texto)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => avisar(e)}
                        aria-label={`Avisar ${e.nome} pelo WhatsApp`}
                        className={estiloBotao({ variante: 'sucesso', tamanho: 'medio' })}
                      >
                        <MessageCircle size={15} aria-hidden />
                        WhatsApp
                      </a>
                    )}
                    {email && (
                      <a
                        href={linkEmail(email, 'Abriu um horário', texto)}
                        onClick={() => avisar(e)}
                        aria-label={`Avisar ${e.nome} por e-mail`}
                        className={estiloBotao({ tamanho: 'medio' })}
                      >
                        <Mail size={15} aria-hidden />
                        E-mail
                      </a>
                    )}
                    {e.pacienteId ? (
                      <Botao tamanho="medio" variante="suave" onClick={() => setAgendar(e)}>
                        <CalendarClock size={15} aria-hidden />
                        Agendar
                      </Botao>
                    ) : (
                      <Link
                        to="/pacientes/novo"
                        search={{ espera: e.id }}
                        className={estiloBotao({ variante: 'suave', tamanho: 'medio' })}
                      >
                        <UserPlus size={15} aria-hidden />
                        Cadastrar paciente
                      </Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <Link
          to="/pacientes/espera"
          className="self-start text-sm font-medium text-primaria no-underline hover:underline"
        >
          Abrir a lista de espera
        </Link>
      </div>
    </dialog>
  );
}
