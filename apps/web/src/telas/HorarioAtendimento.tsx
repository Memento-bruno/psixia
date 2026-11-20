// Configurações › Horários de atendimento (tela própria desde 18/11, compacta; antes ficava dentro de
// Google Agenda e Outlook) (agenda pública, ADR 0028, pedido do Bruno em
// 15/11): vários períodos por dia (inclusive passando da meia-noite), pausas, dias sem atendimento
// (folga, férias, feriado), dia avulso com horário diferente e as regras dos horários oferecidos.
// Copia os períodos de um dia para outros e mostra a prévia dos próximos 7 dias. O mesmo horário
// alimenta a visão Dia da Agenda, a lista de espera, o Kit WhatsApp, o Perfil no Google e, depois,
// a agenda pública.
import {
  dataBr,
  type Excecao,
  type Faixa,
  type HorarioAtendimento,
  hojeLocal,
  horariosOferecidos,
  LIMITES_REGRAS,
  type Periodo,
  paraHora,
  passaDaMeiaNoite,
  REGRAS_RESERVA_PADRAO,
  type RegrasReserva,
  somarDiasIso,
  type TipoExcecao,
} from '@psixia/core';
import { Botao, CampoEscolha, CampoTexto, estiloBotao, Info } from '@psixia/ui';
import { CalendarOff, Clock, Coffee, Copy, Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { ehFeriadoNacional } from '../app/listaEspera';
import { gravarPreferencias, usePreferencias } from '../app/preferencias';
import { ErroBanco } from '../banco/cliente';
import { CabecalhoInterno } from './comum';

/** Segunda primeiro, como na Agenda. */
const DIAS = [
  { valor: 1, curto: 'seg', longo: 'segunda' },
  { valor: 2, curto: 'ter', longo: 'terça' },
  { valor: 3, curto: 'qua', longo: 'quarta' },
  { valor: 4, curto: 'qui', longo: 'quinta' },
  { valor: 5, curto: 'sex', longo: 'sexta' },
  { valor: 6, curto: 'sáb', longo: 'sábado' },
  { valor: 0, curto: 'dom', longo: 'domingo' },
] as const;
const NOME_DIA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

const NOME_TIPO: Record<TipoExcecao, string> = {
  folga: 'Folga',
  ferias: 'Férias',
  feriado: 'Feriado',
  especial: 'Dia com horário diferente',
};

const ROTULO_REGRA: Record<keyof typeof LIMITES_REGRAS, { rotulo: string; ajuda: string }> = {
  duracaoMin: { rotulo: 'Duração do horário (min)', ajuda: 'Quanto dura cada horário oferecido.' },
  intervaloMin: {
    rotulo: 'Intervalo entre horários (min)',
    ajuda: 'O descanso entre um horário e o seguinte.',
  },
  antecedenciaHoras: {
    rotulo: 'Antecedência mínima (horas)',
    ajuda: 'Na agenda pública, ninguém pede um horário que começa antes disso.',
  },
  diasAFrente: {
    rotulo: 'Mostrar até (dias à frente)',
    ajuda: 'Até quantos dias à frente a agenda pública aparece (no máximo 60).',
  },
  pedidosPorSemana: {
    rotulo: 'Pedidos novos por semana',
    ajuda: 'Quantos pedidos de horário a agenda pública aceita por semana.',
  },
};

const semanaPadrao = (): Periodo[][] =>
  Array.from({ length: 7 }, (_, d) => (d >= 1 && d <= 5 ? [{ de: '08:00', ate: '18:00' }] : []));

const novoHorario = (): HorarioAtendimento => ({
  semana: semanaPadrao(),
  excecoes: [],
  regras: { ...REGRAS_RESERVA_PADRAO },
});

/** Cópia funda, para editar sem mexer no que está guardado. */
const copia = (h: HorarioAtendimento): HorarioAtendimento => JSON.parse(JSON.stringify(h));

export function HorarioAtendimentoConfig() {
  const prefs = usePreferencias();
  const [h, setH] = useState<HorarioAtendimento>(novoHorario);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvo, setSalvo] = useState(false);
  const [mudou, setMudou] = useState(false);
  useEffect(() => {
    if (prefs.horario && !mudou) setH(copia(prefs.horario));
  }, [prefs.horario, mudou]);

  function mudar(f: (x: HorarioAtendimento) => void) {
    setH((atual) => {
      const novo = copia(atual);
      f(novo);
      return novo;
    });
    setSalvo(false);
    setMudou(true);
  }

  async function salvar(ev: FormEvent) {
    ev.preventDefault();
    setErros({});
    setSalvo(false);
    try {
      await gravarPreferencias({ horario: h });
      setSalvo(true);
      setMudou(false);
    } catch (x) {
      if (x instanceof ErroBanco && x.codigo === 'invalido') setErros(x.campos);
      else throw x;
    }
  }

  const listaErros = Object.values(erros);

  return (
    <form
      onSubmit={(ev) => void salvar(ev)}
      noValidate
      aria-label="Horário de atendimento"
      className="flex flex-col gap-5 rounded-2xl border border-borda bg-superficie-elevada p-4 lg:border-0 lg:bg-transparent lg:p-0"
    >
      <h2 className="m-0 flex items-center gap-2 text-[15px] font-semibold lg:mt-2">
        <Clock size={18} aria-hidden className="text-primaria" />
        Horário de atendimento
        <Info rotulo="Sobre o horário de atendimento">
          Os períodos em que você atende em cada dia. Pode ter vários no mesmo dia (por exemplo, das
          8h às 10h e das 20h às 2h); o que passa da meia-noite continua no dia seguinte. Com eles,
          a Agenda (visão Dia) mostra os horários vazios e quem da lista de espera combina com cada
          um, e os textos do Kit WhatsApp e do Perfil no Google saem prontos. Na agenda pública, só
          é possível pedir horário dentro destes períodos.
        </Info>
      </h2>

      <div className="grid items-stretch gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="flex flex-col lg:rounded-2xl lg:border lg:border-borda lg:bg-superficie-elevada lg:px-4 lg:py-2">
          {DIAS.map((d) => (
            <DiaDaSemana
              key={d.valor}
              dia={d.valor}
              periodos={h.semana[d.valor] ?? []}
              erro={erros[`horario.semana.${d.valor}`]}
              aoMudar={(ps) =>
                mudar((x) => {
                  x.semana[d.valor] = ps;
                })
              }
              aoCopiar={(destinos) =>
                mudar((x) => {
                  for (const t of destinos)
                    x.semana[t] = JSON.parse(JSON.stringify(x.semana[d.valor] ?? []));
                })
              }
            />
          ))}
        </div>

        <div className="flex flex-col gap-5">
          <Regras
            regras={h.regras}
            erros={erros}
            aoMudar={(r) =>
              mudar((x) => {
                x.regras = r;
              })
            }
          />

          <Previa horario={h} />
        </div>
      </div>

      <Excecoes
        excecoes={h.excecoes}
        erro={erros['horario.excecoes']}
        aoMudar={(es) =>
          mudar((x) => {
            x.excecoes = es;
          })
        }
      />

      {listaErros.length > 0 && (
        <div role="alert" className="flex flex-col gap-1 text-sm text-perigo">
          {listaErros.map((m) => (
            <p key={m} className="m-0">
              {m}
            </p>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Botao type="submit" variante="primaria">
          Salvar horário
        </Botao>
        {prefs.horario && (
          <Botao
            variante="fantasma"
            onClick={() =>
              void gravarPreferencias({ horario: null }).then(() => {
                setSalvo(false);
                setMudou(false);
                setH(novoHorario());
              })
            }
          >
            Não usar
          </Botao>
        )}
        {salvo && (
          <span role="status" className="text-sm text-sucesso">
            Salvo.
          </span>
        )}
      </div>
    </form>
  );
}

function DiaDaSemana({
  dia,
  periodos,
  erro,
  aoMudar,
  aoCopiar,
}: {
  dia: number;
  periodos: Periodo[];
  erro: string | undefined;
  aoMudar: (ps: Periodo[]) => void;
  aoCopiar: (destinos: number[]) => void;
}) {
  const [copiando, setCopiando] = useState(false);
  const [destinos, setDestinos] = useState<number[]>([]);
  const nome = NOME_DIA[dia] as string;
  return (
    <fieldset
      aria-label={nome}
      className="m-0 flex flex-wrap items-start gap-x-3 gap-y-2 border-0 border-t border-borda p-0 py-2.5 first:border-t-0 lg:flex-1 lg:items-center"
    >
      <legend className="sr-only">{nome}</legend>
      <span className="w-20 shrink-0 text-sm font-semibold capitalize">{nome}</span>
      <span className="order-2 ml-auto flex gap-1 sm:order-3 sm:ml-0">
        <Botao
          tamanho="pequeno"
          variante="secundaria"
          aria-label={`Adicionar período na ${nome}`}
          onClick={() => {
            const ultimo = periodos.at(-1);
            const de = ultimo ? ultimo.ate : '08:00';
            aoMudar([...periodos, { de, ate: paraHora(Number(de.slice(0, 2)) * 60 + 120) }]);
          }}
        >
          <Plus size={14} aria-hidden /> Período
        </Botao>
        {periodos.length > 0 && (
          <Botao
            tamanho="pequeno"
            variante="fantasma"
            aria-label={`Copiar os períodos de ${nome} para outros dias`}
            aria-expanded={copiando}
            onClick={() => {
              setCopiando(!copiando);
              setDestinos([]);
            }}
          >
            <Copy size={14} aria-hidden /> Copiar
          </Botao>
        )}
      </span>
      <div className="order-3 flex basis-full flex-col gap-1.5 sm:order-2 sm:basis-0 sm:flex-1">
        {!periodos.length && <span className="text-sm text-texto-suave">Não atende</span>}
        <ListaPeriodos periodos={periodos} onde={nome} aoMudar={aoMudar} />
        {copiando && (
          <div className="flex flex-col gap-2 rounded-lg bg-superficie p-2">
            <span className="text-xs text-texto-suave">Copiar os períodos de {nome} para:</span>
            <div className="flex flex-wrap gap-1.5">
              {DIAS.filter((d) => d.valor !== dia).map((d) => {
                const ligado = destinos.includes(d.valor);
                return (
                  <button
                    key={d.valor}
                    type="button"
                    aria-pressed={ligado}
                    aria-label={`copiar para ${d.longo}`}
                    onClick={() =>
                      setDestinos(
                        ligado ? destinos.filter((x) => x !== d.valor) : [...destinos, d.valor],
                      )
                    }
                    className={estiloBotao({
                      variante: ligado ? 'suave' : 'secundaria',
                      tamanho: 'pequeno',
                    })}
                  >
                    {d.curto}
                  </button>
                );
              })}
            </div>
            <div className="flex gap-2">
              <Botao
                tamanho="pequeno"
                variante="primaria"
                disabled={!destinos.length}
                onClick={() => {
                  aoCopiar(destinos);
                  setCopiando(false);
                }}
              >
                Copiar para {destinos.length || 'os'} {destinos.length === 1 ? 'dia' : 'dias'}
              </Botao>
              <Botao tamanho="pequeno" variante="fantasma" onClick={() => setCopiando(false)}>
                Cancelar
              </Botao>
            </div>
          </div>
        )}
        {erro && <p className="m-0 text-sm text-perigo">{erro}</p>}
      </div>
    </fieldset>
  );
}

/** Hora compacta (sem rótulo visível: o aria-label diz qual é). */
function Hora({
  rotulo,
  valor,
  aoMudar,
}: {
  rotulo: string;
  valor: string;
  aoMudar: (v: string) => void;
}) {
  return (
    <input
      type="time"
      aria-label={rotulo}
      value={valor}
      onChange={(e) => aoMudar(e.target.value)}
      className="h-9 w-[7rem] rounded-lg border border-borda bg-superficie px-1.5 sm:w-[7.6rem] sm:px-2 text-sm text-texto focus-visible:outline-2 focus-visible:outline-primaria"
    />
  );
}

function ListaPeriodos({
  periodos,
  onde,
  aoMudar,
}: {
  periodos: Periodo[];
  onde: string;
  aoMudar: (ps: Periodo[]) => void;
}) {
  const trocar = (i: number, p: Periodo) => aoMudar(periodos.map((x, j) => (j === i ? p : x)));
  return (
    <>
      {periodos.map((p, i) => {
        const n = `período ${i + 1} de ${onde}`;
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: os períodos não têm id; a ordem é a chave.
          <div key={i} className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-1">
              <Hora
                rotulo={`Começo do ${n}`}
                valor={p.de}
                aoMudar={(v) => trocar(i, { ...p, de: v })}
              />
              <span aria-hidden className="text-texto-suave">
                –
              </span>
              <Hora
                rotulo={`Fim do ${n}`}
                valor={p.ate}
                aoMudar={(v) => trocar(i, { ...p, ate: v })}
              />
              <Botao
                tamanho="pequeno"
                variante="fantasma"
                aria-label={`Adicionar pausa no ${n}`}
                onClick={() =>
                  trocar(i, {
                    ...p,
                    pausas: [...(p.pausas ?? []), { de: p.de, ate: p.de }],
                  })
                }
              >
                <Coffee size={14} aria-hidden /> <span className="hidden sm:inline">Pausa</span>
              </Botao>
              <Botao
                tamanho="pequeno"
                variante="fantasma"
                aria-label={`Remover ${n}`}
                onClick={() => aoMudar(periodos.filter((_, j) => j !== i))}
              >
                <Trash2 size={16} aria-hidden />
              </Botao>
            </div>
            {p.de && p.ate && passaDaMeiaNoite(p) && (
              <p className="m-0 text-xs text-texto-suave">Termina às {p.ate} do dia seguinte.</p>
            )}
            {(p.pausas ?? []).map((x, k) => (
              <Pausa
                // biome-ignore lint/suspicious/noArrayIndexKey: as pausas não têm id.
                key={k}
                pausa={x}
                nome={`pausa ${k + 1} do ${n}`}
                aoMudar={(nova) =>
                  trocar(i, {
                    ...p,
                    pausas: (p.pausas ?? [])
                      .map((y, j) => (j === k ? nova : y))
                      .filter((y): y is Faixa => !!y),
                  })
                }
              />
            ))}
          </div>
        );
      })}
    </>
  );
}

function Pausa({
  pausa,
  nome,
  aoMudar,
}: {
  pausa: Faixa;
  nome: string;
  aoMudar: (p: Faixa | null) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 pl-3 text-xs text-texto-suave">
      <span>Pausa</span>
      <Hora
        rotulo={`Começo da ${nome}`}
        valor={pausa.de}
        aoMudar={(v) => aoMudar({ ...pausa, de: v })}
      />
      <span aria-hidden>–</span>
      <Hora
        rotulo={`Fim da ${nome}`}
        valor={pausa.ate}
        aoMudar={(v) => aoMudar({ ...pausa, ate: v })}
      />
      <Botao
        tamanho="pequeno"
        variante="fantasma"
        aria-label={`Remover ${nome}`}
        onClick={() => aoMudar(null)}
      >
        <Trash2 size={16} aria-hidden />
      </Botao>
    </div>
  );
}

function Excecoes({
  excecoes,
  erro,
  aoMudar,
}: {
  excecoes: Excecao[];
  erro: string | undefined;
  aoMudar: (es: Excecao[]) => void;
}) {
  const hoje = hojeLocal();
  const [tipo, setTipo] = useState<TipoExcecao>('folga');
  const [de, setDe] = useState(hoje);
  const [ate, setAte] = useState(hoje);
  const [nome, setNome] = useState('');
  const [periodos, setPeriodos] = useState<Periodo[]>([{ de: '08:00', ate: '12:00' }]);
  const [aberto, setAberto] = useState(false);
  const ordenadas = [...excecoes].sort((a, b) => a.de.localeCompare(b.de));
  const vigentes = ordenadas.filter((e) => e.ate >= hoje);
  const passadas = ordenadas.length - vigentes.length;

  function adicionar() {
    const e: Excecao = {
      id: crypto.randomUUID(),
      tipo,
      de,
      ate: tipo === 'especial' ? de : ate < de ? de : ate,
    };
    if (nome.trim()) e.nome = nome.trim();
    if (tipo === 'especial') e.periodos = periodos;
    aoMudar([...excecoes, e]);
    setAberto(false);
    setNome('');
  }

  return (
    <section
      aria-label="Dias sem atendimento"
      className="flex flex-col gap-2 border-t border-borda pt-4 lg:rounded-2xl lg:border lg:bg-superficie-elevada lg:p-4"
    >
      <h3 className="m-0 flex items-center gap-2 text-sm font-semibold">
        <CalendarOff size={16} aria-hidden className="text-primaria" />
        Folgas, férias, feriados e dias diferentes
      </h3>
      {vigentes.length ? (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {vigentes.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium">{NOME_TIPO[e.tipo]}</span>
              <span>
                {e.de === e.ate ? dataBr(e.de) : `${dataBr(e.de)} a ${dataBr(e.ate)}`}
                {e.nome ? ` · ${e.nome}` : ''}
                {e.tipo === 'especial'
                  ? ` · ${
                      e.periodos?.length
                        ? e.periodos.map((p) => `${p.de}–${p.ate}`).join(', ')
                        : 'não atende'
                    }`
                  : ''}
              </span>
              <Botao
                tamanho="pequeno"
                variante="fantasma"
                aria-label={`Remover ${NOME_TIPO[e.tipo]} de ${dataBr(e.de)}`}
                onClick={() => aoMudar(excecoes.filter((x) => x.id !== e.id))}
              >
                <Trash2 size={14} aria-hidden />
              </Botao>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-sm text-texto-suave">Nenhuma data cadastrada.</p>
      )}
      {passadas > 0 && (
        <Botao
          tamanho="pequeno"
          variante="fantasma"
          className="self-start"
          onClick={() => aoMudar(excecoes.filter((e) => e.ate >= hoje))}
        >
          Apagar {passadas} {passadas === 1 ? 'data que passou' : 'datas que passaram'}
        </Botao>
      )}
      {aberto ? (
        <div className="flex flex-col gap-2 rounded-xl border border-borda p-3">
          <CampoEscolha
            rotulo="Tipo"
            value={tipo}
            onChange={(e) => setTipo(e.target.value as TipoExcecao)}
            opcoes={(Object.keys(NOME_TIPO) as TipoExcecao[]).map((t) => ({
              valor: t,
              rotulo: NOME_TIPO[t],
            }))}
          />
          <div className="grid grid-cols-2 gap-2 sm:max-w-md">
            <CampoTexto
              rotulo={tipo === 'especial' ? 'Data' : 'De'}
              type="date"
              value={de}
              onChange={(e) => setDe(e.target.value)}
            />
            {tipo !== 'especial' && (
              <CampoTexto
                rotulo="Até"
                type="date"
                value={ate}
                onChange={(e) => setAte(e.target.value)}
              />
            )}
          </div>
          <CampoTexto
            rotulo="Nome (opcional)"
            value={nome}
            maxLength={80}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Ex.: Congresso"
          />
          {tipo === 'especial' && (
            <div className="flex flex-col gap-2">
              <span className="text-sm">Períodos deste dia (sem nenhum, não atende):</span>
              <ListaPeriodos periodos={periodos} onde="dia diferente" aoMudar={setPeriodos} />
              <Botao
                tamanho="pequeno"
                variante="secundaria"
                className="self-start"
                onClick={() => setPeriodos([...periodos, { de: '14:00', ate: '18:00' }])}
              >
                <Plus size={14} aria-hidden /> Período
              </Botao>
            </div>
          )}
          <div className="flex gap-2">
            <Botao tamanho="pequeno" variante="primaria" onClick={adicionar}>
              Adicionar data
            </Botao>
            <Botao tamanho="pequeno" variante="fantasma" onClick={() => setAberto(false)}>
              Cancelar
            </Botao>
          </div>
        </div>
      ) : (
        <Botao
          tamanho="pequeno"
          variante="secundaria"
          className="self-start"
          onClick={() => {
            setDe(hoje);
            setAte(hoje);
            setAberto(true);
          }}
        >
          <Plus size={14} aria-hidden /> Adicionar folga, férias ou dia diferente
        </Botao>
      )}
      {erro && <p className="m-0 text-sm text-perigo">{erro}</p>}
    </section>
  );
}

function Regras({
  regras,
  erros,
  aoMudar,
}: {
  regras: RegrasReserva;
  erros: Record<string, string>;
  aoMudar: (r: RegrasReserva) => void;
}) {
  const campo = (k: keyof typeof LIMITES_REGRAS) => {
    const [min, max] = LIMITES_REGRAS[k];
    const id = `regra-${k}`;
    return (
      <div key={k} className="flex flex-col gap-0.5">
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="flex items-center gap-1">
            <label htmlFor={id}>{ROTULO_REGRA[k].rotulo}</label>
            <Info rotulo="Explicação do campo">{ROTULO_REGRA[k].ajuda}</Info>
          </span>
          <input
            id={id}
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            value={Number.isFinite(regras[k]) ? String(regras[k]) : ''}
            onChange={(e) =>
              aoMudar({
                ...regras,
                [k]: e.target.value === '' ? Number.NaN : Number(e.target.value),
              })
            }
            className="h-9 w-20 rounded-lg border border-borda bg-superficie px-2 text-right text-sm text-texto focus-visible:outline-2 focus-visible:outline-primaria"
          />
        </div>
        {erros[`horario.regras.${k}`] && (
          <p className="m-0 text-xs text-perigo">{erros[`horario.regras.${k}`]}</p>
        )}
      </div>
    );
  };
  return (
    <section
      aria-label="Regras dos horários"
      className="flex flex-col gap-2.5 border-t border-borda pt-4 lg:rounded-2xl lg:border lg:bg-superficie-elevada lg:p-4"
    >
      <h3 className="m-0 text-sm font-semibold">Regras dos horários oferecidos</h3>
      {campo('duracaoMin')}
      {campo('intervaloMin')}
      {campo('antecedenciaHoras')}
      {campo('diasAFrente')}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={regras.folgaFeriadosNacionais}
          onChange={(e) => aoMudar({ ...regras, folgaFeriadosNacionais: e.target.checked })}
        />
        Não atendo nos feriados nacionais
      </label>
      <details className="text-sm">
        <summary className="cursor-pointer text-texto-suave">Mais regras</summary>
        <div className="mt-2">{campo('pedidosPorSemana')}</div>
      </details>
    </section>
  );
}

function Previa({ horario }: { horario: HorarioAtendimento }) {
  // Aberta nas telas largas, onde há espaço; recolhida no celular.
  const [aberto, setAberto] = useState(
    () => typeof matchMedia === 'function' && matchMedia('(min-width: 1024px)').matches,
  );
  const hoje = hojeLocal();
  const dias = useMemo(() => {
    const r: { data: string; horas: string[] }[] = [];
    for (let i = 0; i < 7; i++) {
      const data = somarDiasIso(hoje, i);
      let horas: string[] = [];
      try {
        horas = horariosOferecidos(horario, data, ehFeriadoNacional).map(paraHora);
      } catch {
        horas = [];
      }
      r.push({ data, horas });
    }
    return r;
  }, [horario, hoje]);
  const passo = horario.regras.duracaoMin;
  return (
    <details
      open={aberto}
      onToggle={(e) => setAberto(e.currentTarget.open)}
      className="group border-t border-borda pt-3 lg:flex-1 lg:rounded-2xl lg:border lg:bg-superficie-elevada lg:p-4"
    >
      <summary className="cursor-pointer text-sm font-semibold">Prévia dos próximos 7 dias</summary>
      <section aria-label="Prévia da semana" className="mt-2 flex flex-col gap-2">
        <p className="m-0 text-xs text-texto-suave">
          Os horários de {Number.isFinite(passo) ? passo : '–'} min que caberiam, sem contar as
          sessões já marcadas.
        </p>
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
          {dias.map((d) => (
            <li key={d.data} className="flex flex-wrap gap-x-2">
              <span className="min-w-28 font-medium capitalize">
                {NOME_DIA[new Date(`${d.data}T12:00:00Z`).getUTCDay()]} {dataBr(d.data).slice(0, 5)}
              </span>
              <span className="text-texto-suave">
                {d.horas.length ? d.horas.join(' · ') : 'Não atende'}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </details>
  );
}

/** A tela própria em Configurações › Horários de atendimento. */
export function TelaHorarios() {
  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Configurações', link: { to: '/configuracoes' } }}
        titulo="Horários de atendimento"
      />
      <div className="flex flex-col gap-4 px-4 pt-4 pb-8 lg:px-6">
        <HorarioAtendimentoConfig />
      </div>
    </>
  );
}
