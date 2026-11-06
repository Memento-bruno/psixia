// A aba Sessões da ficha (redesenho de 25/10): a lista à esquerda e a sessão aberta à direita,
// editável ali mesmo. Um clique no cartão abre a sessão; um mês escolhido no alto filtra a lista;
// ‹ › e as setas do teclado passam de uma para outra. No celular a lista ocupa a tela e a sessão
// abre no lugar dela.
import { type Presenca, situacaoFinanceira } from '@psixia/core';
import { Botao, CampoArea, CampoTexto, estiloBotao, Segmentado } from '@psixia/ui';
import { CalendarDays, ChevronLeft, ChevronRight, Search, Trash2 } from 'lucide-react';
import { type KeyboardEvent, useMemo, useRef, useState } from 'react';
import { confirmarApagar } from '../app/guarda';
import { useSessao } from '../app/sessao';
import { pedir } from '../banco/cliente';
import type { FichaPaciente } from '../banco/pacientes';
import type { SessaoCompleta } from '../banco/sessoes';
import { AvisoRascunho, dataComDia, EtiquetaSituacao, NOME_PRESENCA } from './comum';
import { DocumentosSessao, type Pago, useCamposSessao } from './FormSessao';
import { IANoRegistro } from './IA';
import { LembrarNoWhatsApp, lembravel } from './LembrarWhatsApp';

type Filtro = 'todas' | 'sem' | 'faltas';

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES_LONGOS = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const DIAS_LONGOS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

const COR_PRESENCA: Record<Presenca, string> = {
  presente: 'bg-sucesso',
  falta: 'bg-perigo',
  falta_justificada: 'bg-texto-fraco',
};

const diaDaSemana = (iso: string) => {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(a ?? 0, (m ?? 1) - 1, d ?? 1).getDay();
};

/** "Sexta, 17 de outubro de 2026". */
const dataLonga = (iso: string) =>
  `${DIAS_LONGOS[diaDaSemana(iso)]}, ${Number(iso.slice(8, 10))} de ${MESES_LONGOS[Number(iso.slice(5, 7)) - 1]?.toLowerCase()} de ${iso.slice(0, 4)}`;

const semRegistro = (s: SessaoCompleta, hoje: string) =>
  !s.evolucao?.trim() && !(s.data !== null && s.data > hoje);

const ehFalta = (s: SessaoCompleta) => s.presenca === 'falta' || s.presenca === 'falta_justificada';

/** Sem acento e em minúsculas, para a busca achar "ansiedade" em "Ansiedade". */
const simples = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function AbaSessoes({
  ficha,
  hoje,
  recarregar,
}: {
  ficha: FichaPaciente;
  hoje: string;
  recarregar: () => Promise<void>;
}) {
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const [busca, setBusca] = useState('');
  // A mais recente que já aconteceu; se só houver marcadas, a primeira delas.
  const [aberta, setAberta] = useState<string | undefined>(
    () => (ficha.sessoes.find((s) => !(s.data !== null && s.data > hoje)) ?? ficha.sessoes[0])?.id,
  );
  // No celular a sessão toma o lugar da lista depois de um toque (e "‹ Sessões" volta).
  const [porCima, setPorCima] = useState(false);
  // Depois de salvar, o formulário recomeça com o que ficou gravado.
  const [versao, setVersao] = useState(0);
  const [salva, setSalva] = useState<string>();
  const lista = useRef<HTMLDivElement>(null);

  // Futuras primeiro (a mais próxima no alto), depois as feitas, da mais nova para a mais antiga.
  const ordem = useMemo(() => {
    const futuras = ficha.sessoes.filter((s) => s.data !== null && s.data > hoje).reverse();
    const resto = ficha.sessoes.filter((s) => !(s.data !== null && s.data > hoje));
    return [...futuras, ...resto];
  }, [ficha.sessoes, hoje]);

  // Um mês escolhido no alto: a lista mostra só ele (pedido do Bruno, 26/10).
  const [mes, setMes] = useState<string>();

  const filtradas = useMemo(() => {
    const termo = simples(busca.trim());
    return ordem.filter((s) => {
      if (filtro === 'sem' && !semRegistro(s, hoje)) return false;
      if (filtro === 'faltas' && !ehFalta(s)) return false;
      if (!termo) return true;
      const texto = [s.evolucao, s.objetivo, s.observacoes, s.data ? dataComDia(s.data) : '']
        .filter(Boolean)
        .join(' ');
      return simples(texto).includes(termo);
    });
  }, [ordem, filtro, busca, hoje]);

  const visiveis = useMemo(
    () => (mes ? filtradas.filter((s) => s.data?.startsWith(mes)) : filtradas),
    [filtradas, mes],
  );

  const grupos = useMemo(() => {
    const g: { chave: string; titulo: string; sessoes: SessaoCompleta[] }[] = [];
    for (const s of visiveis) {
      const futura = s.data !== null && s.data > hoje;
      const chave = futura ? 'proximas' : (s.data?.slice(0, 7) ?? 'sem-data');
      const titulo = futura
        ? 'Próximas'
        : s.data
          ? `${MESES_LONGOS[Number(s.data.slice(5, 7)) - 1]} de ${s.data.slice(0, 4)}`
          : 'Sem data';
      const ultimo = g.at(-1);
      if (ultimo?.chave === chave) ultimo.sessoes.push(s);
      else g.push({ chave, titulo, sessoes: [s] });
    }
    return g;
  }, [visiveis, hoje]);

  // Os meses no alto: os do ano escolhido que têm sessão (já feita) com a busca e o filtro.
  const feitas = filtradas.filter((s) => s.data !== null && s.data <= hoje);
  const anos = [...new Set(feitas.map((s) => s.data?.slice(0, 4) ?? ''))];
  const [ano, setAno] = useState<string>();
  const anoAtual = ano && anos.includes(ano) ? ano : anos[0];
  const meses = [
    ...new Set(
      feitas
        .filter((s) => s.data?.startsWith(`${anoAtual}-`))
        .map((s) => s.data?.slice(0, 7) ?? ''),
    ),
  ].reverse();

  function escolherMes(m: string | undefined) {
    setMes(m);
    if (lista.current) lista.current.scrollTop = 0;
  }

  const sessao = ficha.sessoes.find((s) => s.id === aberta);
  const posicao = sessao ? visiveis.indexOf(sessao) : -1;

  function abrir(id: string, focar = false) {
    setAberta(id);
    setSalva(undefined);
    if (!porCima && !window.matchMedia('(min-width: 64rem)').matches) window.scrollTo({ top: 0 });
    setPorCima(true);
    if (focar)
      lista.current
        ?.querySelector<HTMLButtonElement>(`[data-sessao="${id}"]`)
        ?.focus({ preventScroll: false });
  }

  /** `passo` -1: a de cima na lista (mais nova); +1: a de baixo. */
  function andar(passo: number, focar = false) {
    const proxima = visiveis[posicao + passo];
    if (proxima) abrir(proxima.id, focar);
  }

  function teclado(e: KeyboardEvent) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    andar(e.key === 'ArrowDown' ? 1 : -1, true);
  }

  if (ficha.sessoes.length === 0)
    return (
      <div className="flex flex-col items-center gap-2 rounded-2xl border border-borda bg-superficie-elevada px-4 py-10 text-center">
        <CalendarDays size={28} aria-hidden className="text-texto-fraco" />
        <p className="m-0 text-sm text-texto-suave">
          Nenhuma sessão ainda. Registre a primeira em “Nova sessão”, na seção Atendimento.
        </p>
      </div>
    );

  const contagem = {
    todas: ordem.length,
    sem: ordem.filter((s) => semRegistro(s, hoje)).length,
    faltas: ordem.filter(ehFalta).length,
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,23rem)_minmax(0,1fr)]">
      <div
        className={`${porCima ? 'hidden' : 'flex'} min-w-0 flex-col overflow-hidden rounded-2xl border border-borda bg-superficie-elevada lg:sticky lg:top-3 lg:flex lg:max-h-[calc(100dvh-8rem)]`}
      >
        <div className="flex flex-col gap-2 border-b border-borda p-3">
          <label className="flex h-10 items-center gap-2 rounded-ui border border-borda bg-fundo px-3 focus-within:border-primaria">
            <Search size={16} aria-hidden className="text-texto-suave" />
            <input
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar nas anotações"
              aria-label="Buscar nas sessões"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            />
          </label>
          <fieldset aria-label="Mostrar" className="m-0 flex flex-wrap gap-1.5 border-0 p-0">
            {(
              [
                ['todas', 'Todas'],
                ['sem', 'Sem registro'],
                ['faltas', 'Faltas'],
              ] as const
            ).map(([v, rotulo]) => (
              <button
                key={v}
                type="button"
                aria-pressed={filtro === v}
                onClick={() => setFiltro(v)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold ${filtro === v ? 'bg-primaria text-sobre-primaria' : 'bg-superficie text-texto-suave hover:text-texto'}`}
              >
                {rotulo}
                <span className="tabular-nums opacity-80">{contagem[v]}</span>
              </button>
            ))}
          </fieldset>
          {meses.length > 0 && (
            <div className="flex items-center gap-1 overflow-x-auto">
              {anos.length > 1 ? (
                <select
                  aria-label="Ano"
                  value={anoAtual}
                  onChange={(e) => {
                    setAno(e.target.value);
                    escolherMes(undefined);
                  }}
                  className="h-7 rounded-ui border border-borda bg-fundo px-1 text-xs font-semibold"
                >
                  {anos.map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </select>
              ) : (
                <span className="px-1 text-xs font-semibold text-texto-suave">{anoAtual}</span>
              )}
              {[undefined, ...meses].map((m) => (
                <button
                  key={m ?? 'todos'}
                  type="button"
                  aria-pressed={mes === m}
                  onClick={() => escolherMes(m)}
                  className={`h-7 shrink-0 rounded-full px-2 text-xs ${mes === m ? 'bg-primaria font-semibold text-sobre-primaria' : 'text-texto-suave hover:bg-superficie hover:text-texto'}`}
                >
                  {m ? MESES[Number(m.slice(5, 7)) - 1] : 'Todos'}
                </button>
              ))}
            </div>
          )}
        </div>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: as setas passam pelos botões da lista. */}
        <div ref={lista} onKeyDown={teclado} className="min-h-0 flex-1 overflow-y-auto pb-2">
          {visiveis.length === 0 ? (
            <p className="m-0 px-4 py-6 text-center text-sm text-texto-suave">
              Nenhuma sessão com esse filtro.
            </p>
          ) : (
            <ul className="m-0 list-none p-0" aria-label="Sessões">
              {grupos.map((g) => (
                <li key={g.chave}>
                  <h3
                    id={`mes-${g.chave}`}
                    className="sticky top-0 z-10 m-0 scroll-mt-0 bg-superficie-elevada/95 px-4 pt-3 pb-1 text-xs font-semibold tracking-wide text-texto-suave uppercase backdrop-blur"
                  >
                    {g.titulo}
                  </h3>
                  <ul className="m-0 flex list-none flex-col gap-1 px-2 p-0">
                    {g.sessoes.map((s) => (
                      <CartaoSessao
                        key={s.id}
                        s={s}
                        hoje={hoje}
                        ativa={s.id === aberta}
                        abrir={() => abrir(s.id)}
                      />
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="m-0 hidden border-t border-borda px-4 py-2 text-xs text-texto-fraco lg:block">
          ↑ ↓ no teclado passam de uma sessão para outra
        </p>
      </div>
      <div className={`${porCima ? 'block' : 'hidden'} min-w-0 lg:block`}>
        {sessao ? (
          <SessaoAberta
            key={`${sessao.id}:${versao}`}
            ficha={ficha}
            sessao={sessao}
            numero={ordemCronologica(ficha.sessoes, sessao)}
            acabouDeSalvar={salva === sessao.id}
            anterior={posicao < visiveis.length - 1 ? () => andar(1) : undefined}
            proxima={posicao > 0 ? () => andar(-1) : undefined}
            fechar={() => setPorCima(false)}
            aoSalvar={async () => {
              await recarregar();
              setVersao((v) => v + 1);
              setSalva(sessao.id);
              // No celular, salvar volta para a lista, já atualizada.
              setPorCima(false);
            }}
            aoApagar={async () => {
              const seguinte = visiveis[posicao + 1] ?? visiveis[posicao - 1];
              setAberta(seguinte?.id);
              setPorCima(false);
              await recarregar();
            }}
          />
        ) : (
          <p className="m-0 rounded-2xl border border-borda bg-superficie-elevada px-4 py-10 text-center text-sm text-texto-suave">
            Escolha uma sessão na lista.
          </p>
        )}
      </div>
    </div>
  );
}

/** "sessão 37 de 38", contando da primeira que ele teve. */
function ordemCronologica(sessoes: SessaoCompleta[], s: SessaoCompleta) {
  return { n: sessoes.length - sessoes.indexOf(s), de: sessoes.length };
}

function CartaoSessao({
  s,
  hoje,
  ativa,
  abrir,
}: {
  s: SessaoCompleta;
  hoje: string;
  ativa: boolean;
  abrir: () => void;
}) {
  const futura = s.data !== null && s.data > hoje;
  const registro = s.evolucao?.trim();
  return (
    <li>
      <button
        type="button"
        data-sessao={s.id}
        aria-current={ativa ? 'true' : undefined}
        onClick={abrir}
        className={`flex w-full items-start gap-3 rounded-xl px-2.5 py-2 text-left ${ativa ? 'bg-info-fundo ring-2 ring-primaria' : 'hover:bg-superficie'}`}
      >
        <span className="flex w-9 shrink-0 flex-col items-center leading-tight">
          <span className="text-lg font-bold tabular-nums">
            {s.data ? s.data.slice(8, 10) : '–'}
          </span>
          <span className="text-[11px] text-texto-suave">
            {s.data ? DIAS[diaDaSemana(s.data)] : ''}
          </span>
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          {/* A data inteira, para quem usa leitor de tela e para a busca do navegador. */}
          {s.data && <span className="sr-only">{dataComDia(s.data)}</span>}
          <span className="flex items-center gap-1.5 text-xs font-medium text-texto-suave">
            <span
              aria-hidden
              className={`size-2 shrink-0 rounded-full ${s.presenca ? COR_PRESENCA[s.presenca] : 'border border-texto-fraco'}`}
            />
            {s.hora_inicio && <span className="tabular-nums">{s.hora_inicio} ·</span>}
            {s.presenca ? NOME_PRESENCA[s.presenca] : futura ? 'Marcada' : 'Presença não marcada'}
          </span>
          {registro ? (
            <span className="line-clamp-1 text-sm">{registro}</span>
          ) : (
            !futura && (
              <span className="w-fit rounded-full bg-aviso-fundo px-2 text-[11px] font-semibold text-aviso">
                sem registro
              </span>
            )
          )}
        </span>
        <span className="shrink-0 pt-0.5">
          <EtiquetaSituacao situacao={situacaoFinanceira(s)} />
        </span>
      </button>
    </li>
  );
}

function SessaoAberta({
  ficha,
  sessao,
  numero,
  acabouDeSalvar,
  anterior,
  proxima,
  fechar,
  aoSalvar,
  aoApagar,
}: {
  ficha: FichaPaciente;
  sessao: SessaoCompleta;
  numero: { n: number; de: number };
  acabouDeSalvar: boolean;
  anterior: (() => void) | undefined;
  proxima: (() => void) | undefined;
  fechar: () => void;
  aoSalvar: () => Promise<void>;
  aoApagar: () => Promise<void>;
}) {
  const app = useSessao();
  const { campos, mudar, erros, gravando, rascunho, gravar, mudou } = useCamposSessao(
    ficha,
    sessao,
  );
  const temDetalhes = Boolean(sessao.objetivo?.trim() || sessao.observacoes?.trim());

  async function salvar() {
    if (await gravar()) await aoSalvar();
  }

  async function mandarParaLixeira() {
    const ok = await confirmarApagar('Mandar esta sessão para a lixeira?', {
      sessaoIds: [sessao.id],
    });
    if (!ok) return;
    await pedir('arquivarSessoes', { ids: [sessao.id] });
    await app.recarregar();
    await aoApagar();
  }

  const seta = estiloBotao({ tamanho: 'medio', icone: true });

  return (
    <section
      aria-label="Sessão aberta"
      className="flex flex-col gap-4 rounded-2xl border border-borda bg-superficie-elevada p-4 md:p-5"
    >
      <button
        type="button"
        onClick={fechar}
        className="-mt-1 -ml-1 inline-flex h-8 w-fit items-center gap-0.5 rounded-ui pr-2 max-md:h-11 text-sm text-primaria hover:bg-superficie lg:hidden"
      >
        <ChevronLeft size={18} aria-hidden />
        Sessões
      </button>
      <header className="flex items-center gap-2">
        <button
          type="button"
          className={seta}
          onClick={anterior}
          disabled={!anterior}
          aria-label="Sessão anterior"
        >
          <ChevronLeft size={18} aria-hidden />
        </button>
        <div className="flex min-w-0 flex-1 flex-col items-center text-center">
          <h3 className="m-0 text-base font-semibold md:text-lg">
            {sessao.data ? dataLonga(sessao.data) : 'Sem data'}
          </h3>
          <span className="text-xs text-texto-suave">
            {[
              sessao.hora_inicio,
              sessao.duracao_min ? `${sessao.duracao_min} min` : null,
              `sessão ${numero.n} de ${numero.de}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </div>
        <button
          type="button"
          className={seta}
          onClick={proxima}
          disabled={!proxima}
          aria-label="Próxima sessão"
        >
          <ChevronRight size={18} aria-hidden />
        </button>
      </header>
      {ficha.celular_e164 && lembravel(sessao) && (
        <div className="flex flex-wrap items-center gap-2 rounded-ui bg-superficie px-3 py-2">
          <span className="min-w-40 flex-1 text-sm text-texto-suave">
            Sessão marcada. Quer lembrar o paciente?
          </span>
          <LembrarNoWhatsApp
            paciente={{ id: ficha.id, nome: ficha.nome, celular: ficha.celular_e164 }}
            sessao={sessao}
          />
        </div>
      )}
      <AvisoRascunho rascunho={rascunho} />
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void salvar();
        }}
        className="flex flex-col gap-4"
      >
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <CampoTexto
            rotulo="Data"
            type="date"
            value={campos.data}
            onChange={(e) => mudar('data')(e.target.value)}
            erro={erros.data}
          />
          <CampoTexto
            rotulo="Hora"
            type="time"
            value={campos.hora}
            onChange={(e) => mudar('hora')(e.target.value)}
          />
          <CampoTexto
            rotulo="Minutos"
            inputMode="numeric"
            value={campos.duracao}
            onChange={(e) => mudar('duracao')(e.target.value)}
            erro={erros.duracao}
          />
          <CampoTexto
            rotulo="Valor"
            inputMode="decimal"
            value={campos.valor}
            onChange={(e) => mudar('valor')(e.target.value)}
            erro={erros.valor}
            placeholder="150,00"
          />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Presença</span>
            <Segmentado<Presenca>
              rotulo="Presença"
              valor={campos.presenca}
              aoMudar={mudar('presenca')}
              opcoes={(['presente', 'falta', 'falta_justificada'] as const).map((p) => ({
                valor: p,
                rotulo: p === 'falta_justificada' ? 'Justificada' : NOME_PRESENCA[p],
              }))}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Pagamento</span>
            <Segmentado<Pago>
              rotulo="Pagamento"
              valor={campos.paga}
              aoMudar={mudar('paga')}
              opcoes={[
                { valor: 'sim', rotulo: 'Paga' },
                { valor: 'nao', rotulo: 'Não paga' },
              ]}
            />
          </div>
        </div>
        <CampoArea
          rotulo="Evolução"
          value={campos.evolucao}
          onChange={(e) => mudar('evolucao')(e.target.value)}
          rows={8}
        />
        <IANoRegistro texto={campos.evolucao} aoUsar={mudar('evolucao')} />
        <details open={temDetalhes} className="rounded-ui border border-borda px-3 py-2">
          <summary className="cursor-pointer text-sm font-medium">Objetivo e observações</summary>
          <div className="flex flex-col gap-3 pt-3">
            <CampoTexto
              rotulo="Objetivo"
              value={campos.objetivo}
              onChange={(e) => mudar('objetivo')(e.target.value)}
            />
            <CampoArea
              rotulo="Observações"
              value={campos.observacoes}
              onChange={(e) => mudar('observacoes')(e.target.value)}
              rows={2}
            />
          </div>
        </details>
        <div className="flex flex-wrap items-center gap-2 border-t border-borda pt-4">
          <Botao variante="fantasma" onClick={() => void mandarParaLixeira()}>
            <Trash2 size={16} aria-hidden />
            Mandar para a lixeira
          </Botao>
          <span className="flex-1 text-right text-sm text-texto-suave" role="status">
            {mudou ? 'Alterações não salvas' : acabouDeSalvar ? 'Sessão salva.' : ''}
          </span>
          {mudou && (
            <Botao disabled={gravando} onClick={() => void rascunho.descartar()}>
              Desfazer
            </Botao>
          )}
          <Botao type="submit" variante="primaria" disabled={gravando || !mudou}>
            {gravando ? 'Salvando…' : 'Salvar sessão'}
          </Botao>
        </div>
      </form>
      <DocumentosSessao ficha={ficha} sessao={sessao} />
    </section>
  );
}
