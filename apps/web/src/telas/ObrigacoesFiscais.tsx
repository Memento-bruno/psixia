// Financeiro › Despesas e impostos: obrigações (com a anuidade do CRP), sala sublocada, supervisão
// e formação, e o pacote do contador (grupo B, 06/11/2026).
import { dataBr, formatarReais, hojeLocal, lerReais } from '@psixia/core';
import { Botao, CampoTexto, estiloBotao, Info } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import {
  CalendarClock,
  DoorOpen,
  FolderArchive,
  GraduationCap,
  Paperclip,
  PenLine,
  Plus,
  Trash2,
} from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { sincronizarAgenda } from '../app/agendaExterna';
import { custoSalaNoMes, type ModoSala, origemSala, TIPOS_FORMACAO } from '../app/despesas';
import { avisarMudancaFiscal, type DadosFiscais } from '../app/fiscalDoAno';
import { nomeDoMes, obrigacoesEntre, quandoVence } from '../app/obrigacoes';
import { useSessao } from '../app/sessao';
import { ErroBanco, pedir } from '../banco/cliente';
import type { ArquivoEnviado, ConfigFiscal, Formacao } from '../banco/despesas';
import { entregar } from '../documentos/emitir';
import { abrirArquivo, lerArquivo } from './arquivosFiscais';
import { Caixa, classeSelect, reais, Valor } from './Despesas';
import { reais as reaisCampo } from './FormPaciente';

const somarDias = (d: string, n: number) =>
  new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)) + n))
    .toISOString()
    .slice(0, 10);

/** Grava a configuração fiscal e avisa o Início e a Agenda. */
async function gravarConfig(fiscal: DadosFiscais, config: ConfigFiscal) {
  await pedir('salvarFiscal', { config });
  await fiscal.recarregar();
  avisarMudancaFiscal();
}

// ─── Obrigações ──────────────────────────────────────────────────────────────────────────────

export function AbaObrigacoes({ fiscal }: { fiscal: DadosFiscais }) {
  const { pacientes } = useSessao();
  const hoje = hojeLocal();
  const config = fiscal.config;
  const proximas = useMemo(() => {
    if (!config) return [];
    const anos = [
      String(Number(hoje.slice(0, 4)) - 1),
      hoje.slice(0, 4),
      String(Number(hoje.slice(0, 4)) + 1),
    ];
    return obrigacoesEntre(
      hoje,
      somarDias(hoje, 365),
      config.crp,
      fiscal.darfPorMes(anos),
      config.regime,
    );
  }, [config, fiscal.darfPorMes, hoje]);
  if (!config) return null;
  const mudar = async (c: Partial<ConfigFiscal>) => {
    const novo = { ...config, ...c };
    await gravarConfig(fiscal, novo);
    // A cópia para o Google ou o Outlook vai na próxima rodada da agenda (sem consulta nova).
    if (c.copiarAgenda !== undefined || c.crp || c.lembretes !== undefined)
      void sincronizarAgenda(pacientes, 'seMudou');
  };
  return (
    <>
      <Caixa
        icone={CalendarClock}
        titulo="Próximos vencimentos"
        info={
          config.regime === 'pf'
            ? 'O DARF do Carnê-Leão vence no último dia útil do mês seguinte ao recebimento. A declaração do IRPF costuma terminar no último dia útil de maio. As datas consideram os feriados nacionais; confira as do seu município e do seu Conselho.'
            : config.regime === 'simples'
              ? 'O DAS do Simples vence no dia 20 do mês seguinte (no dia útil seguinte, se cair em feriado ou fim de semana); o INSS e o IR do pró-labore, no dia 20 (no dia útil anterior). A DEFIS vai até 31 de março. Confira as datas com seu contador.'
              : 'PIS e Cofins vencem no dia 25 do mês seguinte (até 2026; em 2027 a CBS entra no lugar); IRPJ e CSLL, no último dia útil do mês seguinte ao fim do trimestre; o INSS e o IR do pró-labore, no dia 20. Confira as datas com seu contador.'
        }
      >
        <div className="flex flex-col gap-2">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={config.lembretes}
              onChange={(e) => void mudar({ lembretes: e.target.checked })}
              className="size-4 accent-[var(--primaria)]"
            />
            Lembrar no Início e na Agenda
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={config.copiarAgenda}
              disabled={!config.lembretes}
              onChange={(e) => void mudar({ copiarAgenda: e.target.checked })}
              className="size-4 accent-[var(--primaria)]"
            />
            Copiar para a agenda Psixia do Google ou do Outlook
            <Info rotulo="Sobre copiar para a agenda">
              Vai junto com as sessões, para quem ligou a agenda em Configurações › Agenda: um
              lembrete às 9h do dia, só com o título (sem valores). Desmarque e eles saem de lá.
            </Info>
          </label>
        </div>
        <ul aria-label="Vencimentos" className="m-0 flex list-none flex-col p-0">
          {proximas.slice(0, 20).map((o) => (
            <li
              key={o.id}
              className="flex items-start gap-3 border-t border-borda-suave py-2 first:border-t-0"
            >
              <span className="w-12 shrink-0 text-sm font-semibold tabular-nums">
                {dataBr(o.data).slice(0, 5)}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-semibold">{o.titulo}</span>
                <span className="text-xs text-texto-suave">
                  {quandoVence(hoje, o.data)} · {o.detalhe}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </Caixa>
      <ConfigCrpForm config={config} aoSalvar={(crp) => mudar({ crp })} />
    </>
  );
}

function ConfigCrpForm({
  config,
  aoSalvar,
}: {
  config: ConfigFiscal;
  aoSalvar: (crp: ConfigFiscal['crp']) => Promise<void>;
}) {
  const ano = hojeLocal().slice(0, 4);
  const [ligado, setLigado] = useState(config.crp.ligado);
  const [valor, setValor] = useState(reaisCampo(config.crp.valor_centavos));
  const [parcelas, setParcelas] = useState(String(config.crp.parcelas));
  const [primeiro, setPrimeiro] = useState(`${ano}-${config.crp.primeiro}`);
  const [erro, setErro] = useState<string>();
  const [salvo, setSalvo] = useState(false);
  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro(undefined);
    const v = valor.trim() ? lerReais(valor) : null;
    if (valor.trim() && v === null) return setErro('Valor inválido. Ex.: 550,00');
    try {
      await aoSalvar({
        ligado,
        valor_centavos: v,
        parcelas: Number(parcelas),
        primeiro: primeiro.slice(5, 10),
      });
      setSalvo(true);
    } catch (x) {
      if (x instanceof ErroBanco) setErro(x.message);
      else throw x;
    }
  }
  return (
    <Caixa
      icone={CalendarClock}
      titulo="Anuidade do CRP"
      info="Cada Conselho Regional tem o seu calendário. Em geral, a cota única vence em março e o parcelamento vai até junho. Confira no boleto e ajuste aqui."
    >
      <form onSubmit={(e) => void salvar(e)} noValidate className="flex flex-col gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={ligado}
            onChange={(e) => setLigado(e.target.checked)}
            className="size-4 accent-[var(--primaria)]"
          />
          Lembrar da anuidade
        </label>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <CampoTexto
            rotulo="Valor da anuidade (R$)"
            inputMode="decimal"
            value={valor}
            onChange={(e) => {
              setValor(e.target.value);
              setSalvo(false);
            }}
            placeholder="0,00"
          />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="crp-parcelas" className="text-sm font-medium">
              Parcelas
            </label>
            <select
              id="crp-parcelas"
              value={parcelas}
              onChange={(e) => {
                setParcelas(e.target.value);
                setSalvo(false);
              }}
              className={classeSelect}
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n === 1 ? 'Cota única' : `${n} parcelas`}
                </option>
              ))}
            </select>
          </div>
          <CampoTexto
            rotulo={Number(parcelas) > 1 ? 'Primeira parcela vence em' : 'Vence em'}
            type="date"
            value={primeiro}
            onChange={(e) => {
              if (e.target.value) setPrimeiro(e.target.value);
              setSalvo(false);
            }}
            ajuda="Só o dia e o mês contam: o lembrete se repete todo ano."
          />
        </div>
        {erro && (
          <p role="alert" className="m-0 text-sm text-perigo">
            {erro}
          </p>
        )}
        <div className="flex items-center justify-end gap-2">
          {salvo && (
            <span role="status" className="text-sm text-sucesso">
              Salvo.
            </span>
          )}
          <Botao type="submit" variante="primaria">
            Salvar
          </Botao>
        </div>
      </form>
    </Caixa>
  );
}

// ─── Sala sublocada ──────────────────────────────────────────────────────────────────────────

const MODOS: { valor: ModoSala; rotulo: string; campo: string }[] = [
  { valor: 'hora', rotulo: 'Por hora', campo: 'Valor da hora (R$)' },
  { valor: 'turno', rotulo: 'Por turno', campo: 'Valor do turno (R$)' },
  { valor: 'mensal', rotulo: 'Por mês', campo: 'Valor do mês (R$)' },
];

export function AbaSala({ fiscal }: { fiscal: DadosFiscais }) {
  const { pacientes } = useSessao();
  const config = fiscal.config;
  const sala = config?.sala ?? null;
  const [usa, setUsa] = useState(!!sala);
  const [modo, setModo] = useState<ModoSala>(sala?.modo ?? 'hora');
  const [valor, setValor] = useState(reaisCampo(sala?.valor_centavos ?? null));
  const [descricao, setDescricao] = useState(sala?.descricao ?? '');
  const [erro, setErro] = useState<string>();
  const [salvo, setSalvo] = useState(false);
  const [mes, setMes] = useState(hojeLocal().slice(0, 7));
  const custo = useMemo(
    () => (sala ? custoSalaNoMes(pacientes, mes, sala) : null),
    [pacientes, mes, sala],
  );
  const lancada = fiscal.despesas.find((d) => d.origem === origemSala(mes));
  if (!config) return null;

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!config) return;
    setErro(undefined);
    const v = lerReais(valor);
    if (usa && (v === null || v <= 0)) return setErro('Digite o valor. Ex.: 35,00');
    await gravarConfig(fiscal, {
      ...config,
      sala: usa ? { modo, valor_centavos: v as number, descricao: descricao.trim() } : null,
    });
    setSalvo(true);
  }

  return (
    <>
      <Caixa
        icone={DoorOpen}
        titulo="Sala sublocada"
        info="Paga a sala por hora, por turno ou por mês? O Psixia soma o custo do mês pelas sessões presenciais da Agenda (as online não contam; a falta justificada também não) e propõe lançar no livro-caixa. Por hora, cada sessão conta como hora cheia; por turno, manhã, tarde e noite de cada dia."
      >
        <form onSubmit={(e) => void salvar(e)} noValidate className="flex flex-col gap-3">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={usa}
              onChange={(e) => {
                setUsa(e.target.checked);
                setSalvo(false);
              }}
              className="size-4 accent-[var(--primaria)]"
            />
            Atendo em sala sublocada
          </label>
          {usa && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="sala-modo" className="text-sm font-medium">
                  Como paga
                </label>
                <select
                  id="sala-modo"
                  value={modo}
                  onChange={(e) => {
                    setModo(e.target.value as ModoSala);
                    setSalvo(false);
                  }}
                  className={classeSelect}
                >
                  {MODOS.map((m) => (
                    <option key={m.valor} value={m.valor}>
                      {m.rotulo}
                    </option>
                  ))}
                </select>
              </div>
              <CampoTexto
                rotulo={MODOS.find((m) => m.valor === modo)?.campo ?? 'Valor (R$)'}
                inputMode="decimal"
                value={valor}
                onChange={(e) => {
                  setValor(e.target.value);
                  setSalvo(false);
                }}
                placeholder="0,00"
              />
              <CampoTexto
                rotulo="Nome da sala"
                value={descricao}
                onChange={(e) => {
                  setDescricao(e.target.value);
                  setSalvo(false);
                }}
                placeholder="Ex.: Sala do centro"
                autoComplete="off"
              />
            </div>
          )}
          {erro && (
            <p role="alert" className="m-0 text-sm text-perigo">
              {erro}
            </p>
          )}
          <div className="flex items-center justify-end gap-2">
            {salvo && (
              <span role="status" className="text-sm text-sucesso">
                Salvo.
              </span>
            )}
            <Botao type="submit" variante="primaria">
              Salvar
            </Botao>
          </div>
        </form>
      </Caixa>
      {sala && custo && (
        <Caixa icone={DoorOpen} titulo="Custo da sala no mês">
          <CampoTexto
            rotulo="Mês"
            type="month"
            value={mes}
            onChange={(e) => e.target.value && setMes(e.target.value)}
            className="w-44"
          />
          {/* biome-ignore lint/a11y/useSemanticElements: grupo visual dos números, não um formulário */}
          <div
            role="group"
            aria-label="Custo da sala"
            className="grid grid-cols-2 gap-3 md:grid-cols-3"
          >
            <Valor rotulo="Sessões presenciais" valor={String(custo.sessoes)} />
            <Valor
              rotulo={
                sala.modo === 'turno' ? 'Turnos' : sala.modo === 'hora' ? 'Horas' : 'Valor fixo'
              }
              valor={
                sala.modo === 'turno'
                  ? String(custo.turnos)
                  : sala.modo === 'hora'
                    ? String(custo.horas)
                    : reais(sala.valor_centavos)
              }
            />
            <Valor rotulo={`Custo em ${nomeDoMes(mes)}`} valor={reais(custo.custo)} forte />
          </div>
          <p className="m-0 text-sm text-texto-suave">
            {lancada ? (
              `Já está no livro-caixa: ${reais(lancada.valor_centavos)} em ${dataBr(lancada.data)}.`
            ) : custo.custo > 0 ? (
              <>
                Para lançar,{' '}
                <Link to="/financeiro/despesas" search={{ aba: 'livro' }} className="text-primaria">
                  abra o livro-caixa
                </Link>{' '}
                no mês: a proposta aparece lá em cima.
              </>
            ) : (
              'Nenhuma sessão presencial neste mês.'
            )}
          </p>
        </Caixa>
      )}
    </>
  );
}

// ─── Supervisão e formação ───────────────────────────────────────────────────────────────────

export function AbaFormacao() {
  const [lista, setLista] = useState<Formacao[] | null>(null);
  const [nova, setNova] = useState(false);
  const [ano, setAno] = useState(hojeLocal().slice(0, 4));
  const recarregar = useCallback(async () => setLista(await pedir('listarFormacoes', {})), []);
  useEffect(() => {
    void recarregar();
  }, [recarregar]);
  const doAno = (lista ?? []).filter((f) => f.data.startsWith(ano));
  const horas = (tipo?: string) =>
    doAno.filter((f) => !tipo || f.tipo === tipo).reduce((t, f) => t + (f.horas ?? 0), 0);
  const gasto = doAno.reduce((t, f) => t + (f.valor_centavos ?? 0), 0);
  const anos = [
    ...new Set([hojeLocal().slice(0, 4), ...(lista ?? []).map((f) => f.data.slice(0, 4))]),
  ]
    .sort()
    .reverse();
  const gravou = async () => {
    await recarregar();
    avisarMudancaFiscal();
  };
  const h = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="formacao-ano" className="text-sm font-medium">
            Ano
          </label>
          <select
            id="formacao-ano"
            value={ano}
            onChange={(e) => setAno(e.target.value)}
            className={classeSelect}
          >
            {anos.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>
        <div className="ml-auto">
          {!nova && (
            <Botao variante="primaria" onClick={() => setNova(true)}>
              <Plus size={16} aria-hidden />
              Registrar
            </Botao>
          )}
        </div>
      </div>
      {/* biome-ignore lint/a11y/useSemanticElements: grupo visual dos números, não um formulário */}
      <div
        role="group"
        aria-label="Resumo da formação"
        className="grid grid-cols-2 gap-3 md:grid-cols-4"
      >
        <Valor rotulo="Horas no ano" valor={h(horas())} forte />
        <Valor rotulo="Horas de supervisão" valor={h(horas('supervisao'))} />
        <Valor rotulo="Horas de cursos e eventos" valor={h(horas() - horas('supervisao'))} />
        <Valor rotulo="Gasto no ano" valor={reais(gasto)} detalhe="vai para o livro-caixa" />
      </div>
      {nova && (
        <FormFormacao
          aoFechar={() => setNova(false)}
          aoGravar={async () => {
            setNova(false);
            await gravou();
          }}
        />
      )}
      {lista === null ? null : doAno.length === 0 ? (
        !nova && (
          <p className="m-0 text-sm text-texto-suave">
            Nada registrado em {ano}. Registre as horas de supervisão, cursos e congressos; o gasto
            entra sozinho no livro-caixa e o certificado fica guardado aqui.
          </p>
        )
      ) : (
        <ul
          aria-label={`Formação em ${ano}`}
          className="m-0 flex list-none flex-col rounded-2xl border border-borda bg-superficie-elevada p-0 px-4"
        >
          {doAno.map((f) => (
            <LinhaFormacao key={f.id} formacao={f} aoGravar={gravou} />
          ))}
        </ul>
      )}
    </>
  );
}

function LinhaFormacao({
  formacao: f,
  aoGravar,
}: {
  formacao: Formacao;
  aoGravar: () => Promise<void>;
}) {
  const [editando, setEditando] = useState(false);
  const tipo = TIPOS_FORMACAO.find((t) => t.id === f.tipo)?.nome ?? f.tipo;
  if (editando)
    return (
      <li className="border-t border-borda-suave py-3 first:border-t-0">
        <FormFormacao
          formacao={f}
          aoFechar={() => setEditando(false)}
          aoGravar={async () => {
            setEditando(false);
            await aoGravar();
          }}
        />
      </li>
    );
  return (
    <li className="flex items-center gap-2 border-t border-borda-suave py-2.5 first:border-t-0">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-semibold">{f.titulo}</span>
        <span className="text-xs text-texto-suave">
          {dataBr(f.data)} · {tipo}
          {f.instituicao ? ` · ${f.instituicao}` : ''}
          {f.horas ? ` · ${String(f.horas).replace('.', ',')} h` : ''}
          {f.valor_centavos ? ` · ${formatarReais(f.valor_centavos)}` : ''}
        </span>
      </span>
      {f.certificado_id && (
        <button
          type="button"
          aria-label={`Abrir o certificado de ${f.titulo}`}
          title="Abrir o certificado"
          onClick={() => void abrirArquivo(f.certificado_id as string, `certificado ${f.titulo}`)}
          className={estiloBotao({ variante: 'fantasma', tamanho: 'medio', icone: true })}
        >
          <Paperclip size={16} aria-hidden />
        </button>
      )}
      <button
        type="button"
        aria-label={`Editar ${f.titulo}`}
        onClick={() => setEditando(true)}
        className={estiloBotao({ variante: 'fantasma', tamanho: 'medio', icone: true })}
      >
        <PenLine size={16} aria-hidden />
      </button>
      <button
        type="button"
        aria-label={`Apagar ${f.titulo}`}
        onClick={() => {
          if (!window.confirm(`Apagar "${f.titulo}"? O gasto sai do livro-caixa junto.`)) return;
          void pedir('excluirFormacao', { id: f.id }).then(aoGravar);
        }}
        className={estiloBotao({ variante: 'apagar', tamanho: 'medio', icone: true })}
      >
        <Trash2 size={16} aria-hidden />
      </button>
    </li>
  );
}

function FormFormacao({
  formacao,
  aoFechar,
  aoGravar,
}: {
  formacao?: Formacao;
  aoFechar: () => void;
  aoGravar: () => Promise<void>;
}) {
  const [data, setData] = useState(formacao?.data ?? hojeLocal());
  const [tipo, setTipo] = useState(formacao?.tipo ?? 'supervisao');
  const [titulo, setTitulo] = useState(formacao?.titulo ?? '');
  const [instituicao, setInstituicao] = useState(formacao?.instituicao ?? '');
  const [horas, setHoras] = useState(
    formacao?.horas ? String(formacao.horas).replace('.', ',') : '',
  );
  const [valor, setValor] = useState(reaisCampo(formacao?.valor_centavos ?? null));
  const [arquivo, setArquivo] = useState<ArquivoEnviado | null | undefined>(undefined);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [gravando, setGravando] = useState(false);
  const temCertificado = arquivo ? true : arquivo === null ? false : !!formacao?.certificado_id;

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const locais: Record<string, string> = {};
    const v = valor.trim() ? lerReais(valor) : null;
    if (valor.trim() && v === null) locais.valor_centavos = 'Valor inválido. Ex.: 250,00';
    const hs = horas.trim() ? Number(horas.replace(',', '.')) : null;
    if (hs !== null && !Number.isFinite(hs)) locais.horas = 'Digite só o número. Ex.: 1,5';
    if (Object.keys(locais).length) return setErros(locais);
    setGravando(true);
    try {
      await pedir('salvarFormacao', {
        id: formacao?.id ?? null,
        dados: {
          data,
          tipo,
          titulo,
          instituicao: instituicao || null,
          horas: hs,
          valor_centavos: v,
        },
        ...(arquivo !== undefined ? { certificado: arquivo } : {}),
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
      onSubmit={(e) => void salvar(e)}
      noValidate
      aria-label={formacao ? `Editar ${formacao.titulo}` : 'Registrar formação'}
      className="flex flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="formacao-tipo" className="text-sm font-medium">
            Tipo
          </label>
          <select
            id="formacao-tipo"
            value={tipo}
            onChange={(e) => setTipo(e.target.value)}
            className={classeSelect}
          >
            {TIPOS_FORMACAO.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nome}
              </option>
            ))}
          </select>
        </div>
        <CampoTexto
          rotulo="Data"
          type="date"
          value={data}
          onChange={(e) => setData(e.target.value)}
          erro={erros.data}
        />
        <CampoTexto
          rotulo="O quê"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          erro={erros.titulo}
          placeholder="Ex.: Supervisão clínica, Curso de TCC"
          autoComplete="off"
        />
        <CampoTexto
          rotulo="Supervisora ou instituição"
          value={instituicao}
          onChange={(e) => setInstituicao(e.target.value)}
          autoComplete="off"
        />
        <CampoTexto
          rotulo="Horas"
          inputMode="decimal"
          value={horas}
          onChange={(e) => setHoras(e.target.value)}
          erro={erros.horas}
          placeholder="Ex.: 2"
        />
        <CampoTexto
          rotulo="Valor pago (R$)"
          inputMode="decimal"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          erro={erros.valor_centavos}
          placeholder="0,00"
          ajuda="Com valor, o gasto entra no livro-caixa (supervisão ou cursos e congressos)."
        />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className={estiloBotao({ variante: 'secundaria', tamanho: 'pequeno' })}>
          <Paperclip size={14} aria-hidden />
          {temCertificado ? 'Trocar certificado' : 'Anexar certificado'}
          <input
            type="file"
            accept="image/*,application/pdf"
            aria-label="Certificado (foto ou PDF)"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void lerArquivo(f).then(setArquivo);
            }}
          />
        </label>
        {temCertificado && (
          <>
            <span className="text-xs text-texto-suave">
              {arquivo ? (arquivo.nome ?? 'Arquivo escolhido') : 'Certificado guardado'}
            </span>
            <Botao tamanho="pequeno" variante="fantasma" onClick={() => setArquivo(null)}>
              Tirar
            </Botao>
          </>
        )}
        {erros.certificado && <p className="m-0 w-full text-xs text-perigo">{erros.certificado}</p>}
      </div>
      <div className="flex justify-end gap-2">
        <Botao onClick={aoFechar} disabled={gravando}>
          Cancelar
        </Botao>
        <Botao type="submit" variante="primaria" disabled={gravando}>
          {gravando ? 'Salvando…' : 'Salvar'}
        </Botao>
      </div>
    </form>
  );
}

// ─── Pacote do contador ──────────────────────────────────────────────────────────────────────

export function AbaContador({ fiscal }: { fiscal: DadosFiscais }) {
  const hoje = hojeLocal();
  const [ano, setAno] = useState(hoje.slice(0, 4));
  const [mes, setMes] = useState(() => {
    const m = Number(hoje.slice(5, 7)) - 1;
    return m === 0 ? '' : String(m).padStart(2, '0');
  });
  const [baixando, setBaixando] = useState(false);
  const [feito, setFeito] = useState<string>();
  const anos = [
    ...new Set([
      hoje.slice(0, 4),
      String(Number(hoje.slice(0, 4)) - 1),
      ...fiscal.despesas.map((d) => d.data.slice(0, 4)),
    ]),
  ]
    .sort()
    .reverse();
  const baixar = async () => {
    setBaixando(true);
    setFeito(undefined);
    try {
      const { nome, bytes } = await pedir('pacoteContador', { ano, ...(mes ? { mes } : {}) });
      await entregar(new File([bytes as BlobPart], nome, { type: 'application/zip' }));
      setFeito(nome);
    } finally {
      setBaixando(false);
    }
  };
  return (
    <Caixa
      icone={FolderArchive}
      titulo="Pacote do contador"
      info="Um arquivo .zip feito aqui no aparelho, sem passar por servidor: a planilha de receitas (sessões pagas e a receber, com o CPF do paciente), a de despesas do livro-caixa, a prévia do Carnê-Leão, a de formação e as fotos e PDFs dos comprovantes. Não leva nada clínico. Fora do Psixia o arquivo não vai cifrado: mande só para o seu contador."
    >
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="contador-ano" className="text-sm font-medium">
            Ano
          </label>
          <select
            id="contador-ano"
            value={ano}
            onChange={(e) => setAno(e.target.value)}
            className={classeSelect}
          >
            {anos.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="contador-mes" className="text-sm font-medium">
            Período
          </label>
          <select
            id="contador-mes"
            value={mes}
            onChange={(e) => setMes(e.target.value)}
            className={classeSelect}
          >
            <option value="">O ano todo</option>
            {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).map((m) => (
              <option key={m} value={m}>
                {nomeDoMes(`${ano}-${m}`)
                  .split(' de ')[0]
                  ?.replace(/^./, (c) => c.toUpperCase())}
              </option>
            ))}
          </select>
        </div>
        <Botao variante="primaria" disabled={baixando} onClick={() => void baixar()}>
          <FolderArchive size={16} aria-hidden />
          {baixando ? 'Montando…' : 'Baixar o pacote'}
        </Botao>
      </div>
      {feito && (
        <p role="status" className="m-0 text-sm text-sucesso">
          Pronto: {feito}
        </p>
      )}
      <p className="m-0 flex items-center gap-1.5 text-xs text-texto-suave">
        <GraduationCap size={14} aria-hidden />
        As horas e os certificados de formação do período vão junto.
      </p>
    </Caixa>
  );
}
