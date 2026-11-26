// Ficha › Plano e metas (06/11): o plano terapêutico em texto (o campo da anamnese, que continua
// onde sempre esteve), as metas com prazo, indicador e situação, o gráfico da nota de progresso de
// cada meta e o da aliança. As metas podem nascer das linhas do plano em texto (nada se perde: o
// texto fica) ou de uma sugestão da IA a partir da anamnese, que a psicóloga escolhe antes.
import { dataBr } from '@psixia/core';
import { Botao, CampoArea, CampoEscolha, CampoTexto, Etiqueta, Info } from '@psixia/ui';
import {
  Check,
  HeartHandshake,
  ListPlus,
  Pencil,
  Plus,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ITENS_ALIANCA, quedaNaAlianca } from '../app/alianca';
import { REGRAS } from '../app/ia';
import { ErroBanco, pedir } from '../banco/cliente';
import type { DadosMeta, Meta, PontoAlianca, StatusMeta } from '../banco/clinico';
import type { FichaPaciente } from '../banco/pacientes';
import { fmtNota } from './Acompanhamento';
import { AndamentoLivre, SEM_IA, useIALivre } from './IA';

export const NOME_STATUS_META: Record<StatusMeta, string> = {
  ativa: 'Em andamento',
  alcancada: 'Alcançada',
  pausada: 'Pausada',
  encerrada: 'Encerrada',
};
const TOM_STATUS: Record<StatusMeta, 'info' | 'sucesso' | 'aviso' | 'neutro'> = {
  ativa: 'info',
  alcancada: 'sucesso',
  pausada: 'aviso',
  encerrada: 'neutro',
};

/** As metas do paciente, recarregadas depois de cada mudança. */
export function useMetas(pacienteId: string, versao?: unknown) {
  const [metas, setMetas] = useState<Meta[]>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: `versao` muda quando entra sessão nova.
  const recarregar = useCallback(async () => {
    setMetas(await pedir('listarMetas', { pacienteId }));
  }, [pacienteId, versao]);
  useEffect(() => {
    void recarregar().catch(() => setMetas([]));
  }, [recarregar]);
  return { metas, recarregar };
}

/** Linhas do plano em texto que viram metas: sem marcadores de lista nem linhas curtas demais. */
export function linhasDoPlano(texto: string): string[] {
  return texto
    .split('\n')
    .map((l) =>
      l
        .replace(/^\s*(?:[-*•–]|\d+[.)])\s*/, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter((l) => l.length >= 4 && !/:$/.test(l))
    .slice(0, 12);
}

const INSTRUCAO_METAS =
  'Você ajuda uma psicóloga clínica a montar o plano terapêutico. A partir da anamnese, sugira ' +
  'de 3 a 5 metas terapêuticas concretas, cada uma com um indicador observável de progresso. ' +
  'Uma meta por linha, exatamente assim: "meta: <texto da meta> | indicador: <como saber que ' +
  `avançou>". Não escreva mais nada. É só uma sugestão para ela avaliar. ${REGRAS}`;

/** Lê "meta: X | indicador: Y" (uma por linha). */
export function lerMetasIA(resposta: string): DadosMeta[] {
  return resposta
    .split('\n')
    .map((l) => /^\s*[-*•\d.)]*\s*meta\s*:\s*(.+?)(?:\s*\|\s*indicador\s*:\s*(.+))?\s*$/i.exec(l))
    .filter((m): m is RegExpExecArray => !!m?.[1]?.trim())
    .slice(0, 8)
    .map((m) => ({
      texto: (m[1] ?? '').trim(),
      indicador: m[2]?.trim() || null,
      prazo: null,
      status: 'ativa' as const,
    }));
}

/** Linha de 0 a 10 ao longo das sessões (SVG puro, como o dos questionários). */
export function GraficoLinha({
  titulo,
  pontos,
}: {
  titulo: string;
  pontos: readonly { data: string; valor: number }[];
}) {
  if (!pontos.length) return null;
  const L = 360;
  const A = 120;
  const ESQ = 22;
  const DIR = 12;
  const TOPO = 14;
  const BASE = A - 20;
  const y = (v: number) => BASE - (v / 10) * (BASE - TOPO);
  const x = (i: number) =>
    pontos.length === 1 ? (ESQ + L - DIR) / 2 : ESQ + (i * (L - ESQ - DIR)) / (pontos.length - 1);
  const curto = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  const rotular = (i: number) =>
    pontos.length <= 8 ||
    i === 0 ||
    i === pontos.length - 1 ||
    i % Math.ceil(pontos.length / 6) === 0;
  return (
    <figure className="m-0 flex flex-col gap-1">
      <svg
        viewBox={`0 0 ${L} ${A}`}
        className="h-auto w-full max-w-xl"
        role="img"
        aria-label={`${titulo}: ${pontos.map((p) => `${dataBr(p.data)} ${fmtNota(p.valor)}`).join(', ')}`}
      >
        {[0, 5, 10].map((v) => (
          <g key={v}>
            <line
              x1={ESQ}
              x2={L - DIR}
              y1={y(v)}
              y2={y(v)}
              stroke="var(--borda-suave)"
              strokeWidth={1}
            />
            <text
              x={ESQ - 6}
              y={y(v)}
              dy="0.32em"
              textAnchor="end"
              fontSize={9}
              fill="var(--texto-suave)"
            >
              {v}
            </text>
          </g>
        ))}
        {pontos.length > 1 && (
          <polyline
            points={pontos.map((p, i) => `${x(i)},${y(p.valor)}`).join(' ')}
            fill="none"
            stroke="var(--primaria)"
            strokeWidth={2}
            strokeLinejoin="round"
          />
        )}
        {pontos.map((p, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: posição fixa na linha
          <g key={i}>
            <circle cx={x(i)} cy={y(p.valor)} r={3.5} fill="var(--primaria)" />
            {(rotular(i) || i === pontos.length - 1) && (
              <text
                x={x(i)}
                y={y(p.valor) - 7}
                textAnchor="middle"
                fontSize={10}
                fontWeight={600}
                fill="var(--texto)"
              >
                {fmtNota(p.valor)}
              </text>
            )}
            {rotular(i) && (
              <text
                x={x(i)}
                y={A - 5}
                textAnchor={
                  pontos.length === 1
                    ? 'middle'
                    : i === 0
                      ? 'start'
                      : i === pontos.length - 1
                        ? 'end'
                        : 'middle'
                }
                fontSize={9}
                fill="var(--texto-suave)"
              >
                {curto(p.data)}
              </text>
            )}
          </g>
        ))}
      </svg>
    </figure>
  );
}

function Bloco({
  titulo,
  icone,
  info,
  acao,
  children,
  className = '',
}: {
  titulo: string;
  icone: ReactNode;
  info?: ReactNode;
  acao?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-label={titulo}
      className={`flex min-w-0 flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4 md:p-5 ${className}`}
    >
      <header className="flex min-h-7 flex-wrap items-center gap-2">
        <h2 className="m-0 flex min-w-0 flex-1 items-center gap-1.5 text-[15px] font-bold">
          {icone}
          {titulo}
          {info && <Info rotulo={`Sobre: ${titulo}`}>{info}</Info>}
        </h2>
        {acao}
      </header>
      {children}
    </section>
  );
}

export function AbaPlano({
  ficha,
  editarPlano,
}: {
  ficha: FichaPaciente;
  /** Abre a anamnese, onde o plano em texto é escrito. */
  editarPlano: () => void;
}) {
  const { metas, recarregar } = useMetas(ficha.id);
  const [aliancas, setAliancas] = useState<PontoAlianca[]>();
  useEffect(() => {
    pedir('listarAliancas', { pacienteId: ficha.id })
      .then(setAliancas)
      .catch(() => setAliancas([]));
  }, [ficha.id]);
  if (!metas) return null;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <PlanoEmTexto ficha={ficha} metas={metas} editarPlano={editarPlano} aoCriar={recarregar} />
      <ListaMetas pacienteId={ficha.id} metas={metas} recarregar={recarregar} />
      <GraficoAlianca aliancas={aliancas ?? []} />
    </div>
  );
}

function PlanoEmTexto({
  ficha,
  metas,
  editarPlano,
  aoCriar,
}: {
  ficha: FichaPaciente;
  metas: Meta[];
  editarPlano: () => void;
  aoCriar: () => Promise<void>;
}) {
  const plano = ficha.planoTerapeutico?.trim() ?? '';
  const linhas = linhasDoPlano(plano);
  const [escolhidas, setEscolhidas] = useState<Set<number> | null>(null);
  const jaVirou = metas.some((m) => m.origem === 'plano');
  // Dois toques rápidos criavam as metas duas vezes.
  const criando = useRef(false);
  async function criar() {
    if (!escolhidas || criando.current) return;
    criando.current = true;
    try {
      await pedir('criarMetas', {
        pacienteId: ficha.id,
        origem: 'plano',
        metas: linhas
          .filter((_, i) => escolhidas.has(i))
          .map((texto) => ({ texto, prazo: null, indicador: null, status: 'ativa' as const })),
      });
      setEscolhidas(null);
      await aoCriar();
    } finally {
      criando.current = false;
    }
  }
  return (
    <Bloco
      titulo="Plano terapêutico"
      icone={<span aria-hidden className="size-2 shrink-0 rounded-full bg-sucesso" />}
      info="O texto do plano fica na anamnese, como sempre. As metas ao lado se somam a ele: criar metas a partir do texto não apaga nada."
      acao={
        <button type="button" onClick={editarPlano} className="text-sm font-semibold text-primaria">
          {plano ? 'Editar' : 'Escrever'}
        </button>
      }
    >
      {plano ? (
        <p className="m-0 text-sm leading-relaxed break-words whitespace-pre-wrap">{plano}</p>
      ) : (
        <p className="m-0 text-sm text-texto-suave">Ainda sem plano em texto.</p>
      )}
      {linhas.length > 0 && !jaVirou && escolhidas === null && (
        <Botao
          tamanho="pequeno"
          className="w-fit"
          onClick={() => setEscolhidas(new Set(linhas.keys()))}
        >
          <ListPlus size={15} aria-hidden />
          Criar metas a partir do texto
        </Botao>
      )}
      {escolhidas && (
        <div className="flex flex-col gap-2 rounded-xl bg-superficie p-3">
          <span className="text-xs text-texto-suave">Cada linha marcada vira uma meta:</span>
          {linhas.map((l, i) => (
            <label key={l} className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={escolhidas.has(i)}
                onChange={(e) => {
                  const n = new Set(escolhidas);
                  if (e.target.checked) n.add(i);
                  else n.delete(i);
                  setEscolhidas(n);
                }}
              />
              {l}
            </label>
          ))}
          <div className="flex gap-2">
            <Botao
              variante="primaria"
              tamanho="pequeno"
              disabled={!escolhidas.size}
              onClick={() => void criar()}
            >
              Criar {escolhidas.size} {escolhidas.size === 1 ? 'meta' : 'metas'}
            </Botao>
            <Botao variante="fantasma" tamanho="pequeno" onClick={() => setEscolhidas(null)}>
              Cancelar
            </Botao>
          </div>
        </div>
      )}
    </Bloco>
  );
}

const VAZIA: DadosMeta = { texto: '', prazo: null, indicador: null, status: 'ativa' };

function FormMeta({
  inicial,
  aoSalvar,
  aoCancelar,
  novo,
}: {
  inicial: DadosMeta;
  aoSalvar: (d: DadosMeta) => Promise<void>;
  aoCancelar: () => void;
  novo: boolean;
}) {
  const [d, setD] = useState(inicial);
  const [erro, setErro] = useState<Record<string, string>>({});
  // Dois toques rápidos em "Adicionar meta" criavam a meta duas vezes.
  const gravando = useRef(false);
  const [ocupado, setOcupado] = useState(false);
  async function salvar() {
    if (gravando.current) return;
    gravando.current = true;
    setOcupado(true);
    try {
      await aoSalvar(d);
    } catch (e) {
      if (e instanceof ErroBanco) setErro(e.campos);
      else throw e;
    } finally {
      gravando.current = false;
      setOcupado(false);
    }
  }
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-superficie p-3">
      <CampoArea
        rotulo="Meta"
        rows={2}
        value={d.texto}
        erro={erro.texto}
        placeholder="Ex.: Retomar a rotina de sono"
        onChange={(e) => setD({ ...d, texto: e.target.value })}
      />
      <CampoTexto
        rotulo="Indicador"
        ajuda="Como saber que avançou. Ex.: dormir 7 horas na maioria das noites."
        value={d.indicador ?? ''}
        onChange={(e) => setD({ ...d, indicador: e.target.value })}
      />
      <div className="grid grid-cols-2 gap-3">
        <CampoTexto
          rotulo="Prazo"
          type="date"
          value={d.prazo ?? ''}
          erro={erro.prazo}
          onChange={(e) => setD({ ...d, prazo: e.target.value || null })}
        />
        <CampoEscolha
          rotulo="Situação"
          value={d.status}
          onChange={(e) => setD({ ...d, status: e.target.value as StatusMeta })}
          opcoes={Object.entries(NOME_STATUS_META).map(([valor, rotulo]) => ({ valor, rotulo }))}
        />
      </div>
      <div className="flex gap-2">
        <Botao
          variante="primaria"
          tamanho="pequeno"
          disabled={ocupado}
          onClick={() => void salvar()}
        >
          <Check size={15} aria-hidden />
          {novo ? 'Adicionar meta' : 'Salvar meta'}
        </Botao>
        <Botao variante="fantasma" tamanho="pequeno" onClick={aoCancelar}>
          Cancelar
        </Botao>
      </div>
    </div>
  );
}

function ListaMetas({
  pacienteId,
  metas,
  recarregar,
}: {
  pacienteId: string;
  metas: Meta[];
  recarregar: () => Promise<void>;
}) {
  const [editando, setEditando] = useState<string | 'nova' | null>(null);
  const salvar = (id: string | null) => async (dados: DadosMeta) => {
    await pedir('salvarMeta', { id, pacienteId, dados });
    setEditando(null);
    await recarregar();
  };
  async function excluir(m: Meta) {
    if (!window.confirm(`Tirar a meta “${m.texto}”? As notas dela saem do gráfico.`)) return;
    await pedir('excluirMeta', { id: m.id });
    await recarregar();
  }
  const ordem: StatusMeta[] = ['ativa', 'pausada', 'alcancada', 'encerrada'];
  const ordenadas = [...metas].sort((a, b) => ordem.indexOf(a.status) - ordem.indexOf(b.status));
  return (
    <Bloco
      titulo="Metas"
      className="lg:col-span-2"
      icone={<Target size={16} aria-hidden className="text-primaria" />}
      info="Em cada sessão, dê uma nota de 0 a 10 para o progresso de cada meta em andamento (no fim do registro, em Metas e aliança). O gráfico de cada meta aparece aqui."
      acao={
        editando !== 'nova' && (
          <Botao tamanho="pequeno" onClick={() => setEditando('nova')}>
            <Plus size={15} aria-hidden />
            Nova meta
          </Botao>
        )
      }
    >
      {editando === 'nova' && (
        <FormMeta
          novo
          inicial={VAZIA}
          aoSalvar={salvar(null)}
          aoCancelar={() => setEditando(null)}
        />
      )}
      <SugerirMetas pacienteId={pacienteId} aoCriar={recarregar} />
      {metas.length === 0 && editando !== 'nova' && (
        <p className="m-0 text-sm text-texto-suave">Nenhuma meta ainda.</p>
      )}
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {ordenadas.map((m) =>
          editando === m.id ? (
            <li key={m.id}>
              <FormMeta
                novo={false}
                inicial={{
                  texto: m.texto,
                  prazo: m.prazo,
                  indicador: m.indicador,
                  status: m.status,
                }}
                aoSalvar={salvar(m.id)}
                aoCancelar={() => setEditando(null)}
              />
            </li>
          ) : (
            <li
              key={m.id}
              aria-label={`Meta: ${m.texto}`}
              className="flex flex-col gap-2 rounded-xl border border-borda-suave bg-superficie p-3"
            >
              <div className="flex flex-wrap items-start gap-2">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-sm font-semibold break-words">{m.texto}</span>
                  <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-texto-suave">
                    {m.indicador && <span>Indicador: {m.indicador}</span>}
                    {m.prazo && <span>Prazo: {dataBr(m.prazo)}</span>}
                    {m.progresso.length > 0 && (
                      <span>Última nota: {fmtNota(m.progresso.at(-1)?.nota ?? 0)}</span>
                    )}
                  </span>
                </div>
                <Etiqueta tom={TOM_STATUS[m.status]}>{NOME_STATUS_META[m.status]}</Etiqueta>
                <Botao
                  variante="fantasma"
                  tamanho="pequeno"
                  icone
                  aria-label={`Editar a meta ${m.texto}`}
                  onClick={() => setEditando(m.id)}
                >
                  <Pencil size={14} aria-hidden />
                </Botao>
                <Botao
                  variante="apagar"
                  tamanho="pequeno"
                  icone
                  aria-label={`Tirar a meta ${m.texto}`}
                  onClick={() => void excluir(m)}
                >
                  <Trash2 size={14} aria-hidden />
                </Botao>
              </div>
              {m.progresso.length > 0 ? (
                <GraficoLinha
                  titulo={`Progresso: ${m.texto}`}
                  pontos={m.progresso.map((p) => ({ data: p.data, valor: p.nota }))}
                />
              ) : (
                <span className="text-xs text-texto-fraco">Sem notas de progresso ainda.</span>
              )}
            </li>
          ),
        )}
      </ul>
    </Bloco>
  );
}

/** "Sugerir metas com IA" a partir da anamnese; a psicóloga marca as que quer. */
function SugerirMetas({
  pacienteId,
  aoCriar,
}: {
  pacienteId: string;
  aoCriar: () => Promise<void>;
}) {
  const ia = useIALivre();
  const [sugestoes, setSugestoes] = useState<DadosMeta[]>();
  const [marcadas, setMarcadas] = useState<Set<number>>(new Set());
  const [aviso, setAviso] = useState<string>();
  // Dois toques rápidos em "Adicionar" criavam as metas sugeridas duas vezes.
  const adicionando = useRef(false);
  if (ia.situacao === undefined) return null;
  if (ia.situacao === 'indisponivel')
    return (
      <p className="m-0 flex items-center gap-1.5 text-xs text-texto-suave">
        Sugerir metas com IA: não disponível neste aparelho.
        <Info rotulo="Por que não há IA">{SEM_IA}</Info>
      </p>
    );
  async function sugerir() {
    setAviso(undefined);
    let anamnese: string;
    try {
      const c = await pedir('conteudoRelatorio', {
        pacienteId,
        modelo: 'anamnese',
        opcoes: { soRespondidas: true, incluirSensiveis: true },
      });
      anamnese = c.secoes
        .flatMap((s) => s.itens.map((i) => `${i.pergunta}: ${i.resposta}`))
        .join('\n');
    } catch {
      anamnese = '';
    }
    if (!anamnese.trim()) {
      setAviso('Preencha a anamnese primeiro: a IA sugere as metas a partir dela.');
      return;
    }
    const r = await ia.rodar(INSTRUCAO_METAS, anamnese, 'Lendo a anamnese e sugerindo metas…');
    if (r === null) return;
    const s = lerMetasIA(r);
    if (!s.length)
      setAviso('A IA não sugeriu metas que dê para usar. Tente de novo ou escreva à mão.');
    setSugestoes(s);
    setMarcadas(new Set(s.keys()));
  }
  async function adicionar() {
    if (!sugestoes || adicionando.current) return;
    adicionando.current = true;
    try {
      await pedir('criarMetas', {
        pacienteId,
        origem: 'ia',
        metas: sugestoes.filter((_, i) => marcadas.has(i)),
      });
      setSugestoes(undefined);
      await aoCriar();
    } finally {
      adicionando.current = false;
    }
  }
  return (
    <div className="flex flex-col gap-2">
      {!sugestoes?.length && (
        <button
          type="button"
          disabled={!!ia.pensando}
          onClick={() => void sugerir()}
          className="flex w-fit items-center gap-1.5 text-xs font-medium text-primaria disabled:opacity-50"
        >
          <Sparkles size={14} aria-hidden />
          Sugerir metas com IA a partir da anamnese
        </button>
      )}
      <AndamentoLivre pensando={ia.pensando} />
      {(ia.erro || aviso) && (
        <p className="m-0 text-xs text-perigo" role="alert">
          {ia.erro ?? aviso}
        </p>
      )}
      {sugestoes && sugestoes.length > 0 && (
        <section
          aria-label="Metas sugeridas pela IA"
          className="flex flex-col gap-2 rounded-xl border border-primaria/30 bg-info-fundo p-3"
        >
          <h3 className="m-0 flex items-center gap-1.5 text-xs font-semibold text-primaria">
            <Sparkles size={14} aria-hidden />
            Sugestão da IA: marque só as que fazem sentido
          </h3>
          {sugestoes.map((s, i) => (
            <label key={s.texto} className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={marcadas.has(i)}
                onChange={(e) => {
                  const n = new Set(marcadas);
                  if (e.target.checked) n.add(i);
                  else n.delete(i);
                  setMarcadas(n);
                }}
              />
              <span>
                {s.texto}
                {s.indicador && (
                  <span className="block text-xs text-texto-suave">Indicador: {s.indicador}</span>
                )}
              </span>
            </label>
          ))}
          <div className="flex gap-2">
            <Botao
              variante="primaria"
              tamanho="pequeno"
              disabled={!marcadas.size}
              onClick={() => void adicionar()}
            >
              Adicionar {marcadas.size} {marcadas.size === 1 ? 'meta' : 'metas'}
            </Botao>
            <Botao variante="fantasma" tamanho="pequeno" onClick={() => setSugestoes(undefined)}>
              Descartar
            </Botao>
          </div>
        </section>
      )}
    </div>
  );
}

function GraficoAlianca({ aliancas }: { aliancas: PontoAlianca[] }) {
  const medias = aliancas.map((a) => a.media);
  const ultima = aliancas.at(-1);
  return (
    <Bloco
      titulo="Aliança"
      className="lg:col-span-3"
      icone={<HeartHandshake size={16} aria-hidden className="text-primaria" />}
      info="Média das quatro perguntas (0 a 10) de cada sessão em que a medida foi feita. É uma medida própria do Psixia para acompanhar a parceria, não uma escala publicada."
    >
      {aliancas.length === 0 ? (
        <p className="m-0 text-sm text-texto-suave">
          Nenhuma medida ainda. No fim do registro da sessão, em Metas e aliança, você registra ou
          passa o aparelho para o paciente responder.
        </p>
      ) : (
        <>
          <GraficoLinha
            titulo="Aliança"
            pontos={aliancas.map((a) => ({ data: a.data, valor: a.media }))}
          />
          {quedaNaAlianca(medias) && (
            <p className="m-0 rounded-ui bg-aviso-fundo px-3 py-2 text-xs text-aviso" role="status">
              A última medida ficou bem abaixo das anteriores. Vale conversar sobre como a terapia
              está sendo para a pessoa.
            </p>
          )}
          {ultima && (
            <dl className="m-0 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {ITENS_ALIANCA.map((item, i) => (
                <div
                  key={item.nome}
                  className="flex flex-col-reverse rounded-xl bg-superficie px-3 py-2"
                >
                  <dt className="text-xs text-texto-suave">{item.nome}</dt>
                  <dd className="m-0 text-lg font-bold tabular-nums">
                    {fmtNota(ultima.respostas[i] ?? 0)}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {ultima && (
            <p className="m-0 text-xs text-texto-suave">
              Última: {dataBr(ultima.data)},{' '}
              {ultima.respondidoPor === 'paciente'
                ? 'respondida pelo paciente'
                : 'registrada por você'}
              .
            </p>
          )}
        </>
      )}
    </Bloco>
  );
}

/** Resumo das metas em andamento, para o cartão do plano no Atendimento. */
export function MetasResumidas({ metas, abrir }: { metas: Meta[]; abrir: () => void }) {
  const ativas = metas.filter((m) => m.status === 'ativa');
  return (
    <div className="flex flex-col gap-1.5">
      {ativas.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {ativas.slice(0, 4).map((m) => (
            <li key={m.id} className="flex items-center gap-2 text-sm">
              <Target size={13} aria-hidden className="shrink-0 text-primaria" />
              <span className="min-w-0 flex-1 truncate" title={m.texto}>
                {m.texto}
              </span>
              {m.progresso.length > 0 && (
                <span className="text-xs text-texto-suave tabular-nums">
                  {fmtNota(m.progresso.at(-1)?.nota ?? 0)}/10
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <button type="button" onClick={abrir} className="w-fit text-sm font-semibold text-primaria">
        {metas.length ? 'Ver metas e gráficos' : 'Criar metas'}
      </button>
    </div>
  );
}
