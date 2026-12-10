// Financeiro › Despesas e impostos (grupo B, pedido do Bruno, 06/11/2026). Para a psicóloga
// autônoma: o livro-caixa das despesas (com comprovante), a prévia do Carnê-Leão, o calendário de
// obrigações, a sala sublocada, o simulador PF x PJ, a supervisão e a formação, e o pacote do
// contador. Tudo roda no aparelho, no banco cifrado; os cálculos são estimativas (ⓘ).
import { dataBr, formatarReais, hojeLocal, lerReais } from '@psixia/core';
import { Botao, CampoTexto, estiloBotao, Info } from '@psixia/ui';
import { useNavigate } from '@tanstack/react-router';
import {
  Calculator,
  CalendarClock,
  DoorOpen,
  FolderArchive,
  GraduationCap,
  type LucideIcon,
  Paperclip,
  PenLine,
  Plus,
  Receipt,
  Repeat,
  Scale,
  Trash2,
} from 'lucide-react';
import { type FormEvent, type ReactNode, useMemo, useState } from 'react';
import {
  CATEGORIAS,
  categoriaDe,
  custoSalaNoMes,
  type Despesa,
  origemSala,
  RATEIOS,
  recorrentesPendentes,
  textoRateio,
  valorDedutivel,
} from '../app/despesas';
import { avisarMudancaFiscal, type DadosFiscais, useFiscal } from '../app/fiscalDoAno';
import { nomeDoMes } from '../app/obrigacoes';
import { useSessao } from '../app/sessao';
import { ErroBanco, pedir } from '../banco/cliente';
import type { ArquivoEnviado, DadosDespesa } from '../banco/despesas';
import { abrirArquivo, lerArquivo } from './arquivosFiscais';
import { AbaCarneLeao, AbaSimulador } from './CarneLeao';
import { CabecalhoInterno, Carregando, SECAO } from './comum';
import { reais as reaisCampo } from './FormPaciente';
import { AbaContador, AbaFormacao, AbaObrigacoes, AbaSala } from './ObrigacoesFiscais';

export const ABAS_DESPESAS = [
  'livro',
  'carne',
  'obrigacoes',
  'sala',
  'simulador',
  'formacao',
  'contador',
] as const;
export type AbaDespesas = (typeof ABAS_DESPESAS)[number];

const OPCOES: { valor: AbaDespesas; rotulo: string; icone: LucideIcon }[] = [
  { valor: 'livro', rotulo: 'Livro-caixa', icone: Receipt },
  { valor: 'carne', rotulo: 'Carnê-Leão', icone: Calculator },
  { valor: 'obrigacoes', rotulo: 'Obrigações', icone: CalendarClock },
  { valor: 'sala', rotulo: 'Sala', icone: DoorOpen },
  { valor: 'simulador', rotulo: 'PF ou PJ', icone: Scale },
  { valor: 'formacao', rotulo: 'Formação', icone: GraduationCap },
  { valor: 'contador', rotulo: 'Contador', icone: FolderArchive },
];

export const reais = (c: number) => formatarReais(Math.round(c));

export function TelaDespesas({ aba = 'livro' }: { aba?: AbaDespesas | undefined }) {
  const navegar = useNavigate();
  const fiscal = useFiscal();
  const mudar = (a: AbaDespesas) =>
    void navegar({ to: '/financeiro/despesas', search: { aba: a }, replace: true });
  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Financeiro', link: { to: '/financeiro' } }}
        titulo="Despesas e impostos"
        info={
          (fiscal.config?.regime ?? 'pf') === 'pf'
            ? 'Para quem atende como pessoa física: o livro-caixa, a prévia do Carnê-Leão, os vencimentos e o pacote para o contador. Tudo fica no seu aparelho, cifrado. Os impostos são estimativas: confira com seu contador.'
            : 'Para quem atende com CNPJ: as despesas, a prévia dos impostos da empresa, os vencimentos e o pacote para o contador. Tudo fica no seu aparelho, cifrado. Os impostos são estimativas: confira com seu contador.'
        }
      >
        <Abas valor={aba} aoMudar={mudar} pf={(fiscal.config?.regime ?? 'pf') === 'pf'} />
      </CabecalhoInterno>
      <div
        role="tabpanel"
        id={`painel-${aba}`}
        aria-labelledby={`aba-${aba}`}
        className="flex flex-col gap-4 px-4 pt-4 pb-8 lg:px-6"
      >
        {!fiscal.carregado ? (
          <Carregando />
        ) : (
          <>
            {aba === 'livro' && <AbaLivroCaixa fiscal={fiscal} />}
            {aba === 'carne' && <AbaCarneLeao fiscal={fiscal} />}
            {aba === 'obrigacoes' && <AbaObrigacoes fiscal={fiscal} />}
            {aba === 'sala' && <AbaSala fiscal={fiscal} />}
            {aba === 'simulador' && <AbaSimulador fiscal={fiscal} />}
            {aba === 'formacao' && <AbaFormacao />}
            {aba === 'contador' && <AbaContador fiscal={fiscal} />}
          </>
        )}
      </div>
    </>
  );
}

function Abas({
  valor,
  aoMudar,
  pf,
}: {
  valor: AbaDespesas;
  aoMudar: (v: AbaDespesas) => void;
  /** Com CNPJ, a aba do Carnê-Leão vira "Impostos" (os da empresa). */
  pf: boolean;
}) {
  function teclas(e: React.KeyboardEvent, i: number) {
    const passo = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!passo) return;
    e.preventDefault();
    const proxima = OPCOES[(i + passo + OPCOES.length) % OPCOES.length];
    if (!proxima) return;
    aoMudar(proxima.valor);
    document.getElementById(`aba-${proxima.valor}`)?.focus();
  }
  return (
    <div role="tablist" aria-label="Seções de despesas e impostos" className="flex flex-wrap gap-2">
      {OPCOES.map((o, i) => {
        const ativa = o.valor === valor;
        return (
          <button
            key={o.valor}
            id={`aba-${o.valor}`}
            type="button"
            role="tab"
            aria-selected={ativa}
            aria-controls={`painel-${o.valor}`}
            tabIndex={ativa ? 0 : -1}
            onClick={() => aoMudar(o.valor)}
            onKeyDown={(e) => teclas(e, i)}
            className={`flex h-9 shrink-0 items-center gap-1.5 rounded-ui px-3 text-sm whitespace-nowrap ${
              ativa
                ? 'bg-primaria font-semibold text-sobre-primaria'
                : 'border border-borda bg-superficie-elevada font-medium text-texto hover:bg-superficie'
            }`}
          >
            <o.icone size={15} aria-hidden />
            {o.valor === 'carne' && !pf ? 'Impostos' : o.rotulo}
          </button>
        );
      })}
    </div>
  );
}

/** Uma caixa com título, ⓘ e ação, como nas outras telas de cadastro. */
export function Caixa({
  icone: Icone,
  titulo,
  info,
  acao,
  children,
}: {
  icone: LucideIcon;
  titulo: string;
  info?: ReactNode;
  acao?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={titulo} className={SECAO}>
      <header className="flex flex-wrap items-center gap-2">
        <span
          aria-hidden
          className="flex size-8 shrink-0 items-center justify-center rounded-ui bg-info-fundo text-primaria"
        >
          <Icone size={16} />
        </span>
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <h2 className="m-0 text-base font-semibold">{titulo}</h2>
          {info && <Info rotulo={`Sobre: ${titulo}`}>{info}</Info>}
        </div>
        {acao}
      </header>
      {children}
    </section>
  );
}

/** Um número com rótulo, para os resumos. */
export function Valor({
  rotulo,
  valor,
  detalhe,
  forte = false,
}: {
  rotulo: string;
  valor: string;
  detalhe?: ReactNode;
  forte?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-ui bg-superficie px-3 py-2">
      <span className="text-xs text-texto-suave">{rotulo}</span>
      <span className={`tabular-nums ${forte ? 'text-lg font-bold' : 'text-base font-semibold'}`}>
        {valor}
      </span>
      {detalhe && <span className="text-xs text-texto-suave">{detalhe}</span>}
    </div>
  );
}

export const classeSelect =
  'h-11 rounded-ui border border-transparent bg-superficie px-3 text-[15px] text-texto outline-none focus:border-primaria';

// ─── Livro-caixa ─────────────────────────────────────────────────────────────────────────────

function AbaLivroCaixa({ fiscal }: { fiscal: DadosFiscais }) {
  const { pacientes } = useSessao();
  const [mes, setMes] = useState(hojeLocal().slice(0, 7));
  const [nova, setNova] = useState(false);
  const [aviso, setAviso] = useState<string>();
  const doMes = fiscal.despesas.filter((d) => d.data.startsWith(mes));
  const total = doMes.reduce((t, d) => t + d.valor_centavos, 0);
  const dedutivel = doMes.reduce((t, d) => t + valorDedutivel(d), 0);
  const pendentes = useMemo(
    () => recorrentesPendentes(fiscal.despesas, mes),
    [fiscal.despesas, mes],
  );
  const sala = fiscal.config?.sala ?? null;
  const custoSala = useMemo(
    () => (sala ? custoSalaNoMes(pacientes, mes, sala) : null),
    [pacientes, mes, sala],
  );
  const salaLancada = fiscal.despesas.some((d) => d.origem === origemSala(mes));

  const gravou = async () => {
    await fiscal.recarregar();
    avisarMudancaFiscal();
  };
  const lancarRecorrentes = async () => {
    const n = await pedir('lancarRecorrentes', { mes });
    setAviso(`${n} ${n === 1 ? 'despesa lançada' : 'despesas lançadas'} em ${nomeDoMes(mes)}.`);
    await gravou();
  };

  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <CampoTexto
          rotulo="Mês"
          type="month"
          value={mes}
          onChange={(e) => e.target.value && setMes(e.target.value)}
          className="w-44"
        />
        <div className="ml-auto">
          {!nova && (
            <Botao variante="primaria" onClick={() => setNova(true)}>
              <Plus size={16} aria-hidden />
              Nova despesa
            </Botao>
          )}
        </div>
      </div>

      {/* biome-ignore lint/a11y/useSemanticElements: grupo visual dos números, não um formulário */}
      <div role="group" aria-label="Resumo do mês" className="grid grid-cols-2 gap-3">
        <Valor rotulo={`Despesas de ${nomeDoMes(mes)}`} valor={reais(total)} />
        <Valor
          rotulo="Entra no livro-caixa"
          valor={reais(dedutivel)}
          detalhe="só o dedutível, na parte do consultório"
        />
      </div>

      {aviso && (
        <p role="status" className="m-0 rounded-ui bg-sucesso-fundo px-3 py-2 text-sm text-sucesso">
          {aviso}
        </p>
      )}

      {pendentes.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-borda bg-info-fundo px-3 py-2 text-sm">
          <Repeat size={16} aria-hidden className="shrink-0 text-primaria" />
          <span className="min-w-0 flex-1">
            {pendentes.length === 1
              ? `1 despesa que se repete todo mês ainda não foi lançada em ${nomeDoMes(mes)}: ${categoriaDe(pendentes[0]?.categoria ?? '').nome}.`
              : `${pendentes.length} despesas que se repetem todo mês ainda não foram lançadas em ${nomeDoMes(mes)}.`}
          </span>
          <Botao tamanho="pequeno" onClick={() => void lancarRecorrentes()}>
            Lançar {pendentes.length === 1 ? 'a despesa' : `as ${pendentes.length}`}
          </Botao>
        </div>
      )}

      {sala && custoSala && custoSala.custo > 0 && !salaLancada && (
        <PropostaSala mes={mes} descricao={sala.descricao} custo={custoSala} aoLancar={gravou} />
      )}

      {nova && (
        <FormDespesa
          mes={mes}
          aoFechar={() => setNova(false)}
          aoGravar={async () => {
            setNova(false);
            await gravou();
          }}
        />
      )}

      {doMes.length === 0 ? (
        !nova && (
          <p className="m-0 text-sm text-texto-suave">
            Nenhuma despesa em {nomeDoMes(mes)}. Toque em Nova despesa para lançar o aluguel da
            sala, a internet, a anuidade do CRP e o que mais você pagou para atender.
          </p>
        )
      ) : (
        <ul
          aria-label={`Despesas de ${nomeDoMes(mes)}`}
          className="m-0 flex list-none flex-col rounded-2xl border border-borda bg-superficie-elevada p-0 px-4"
        >
          {doMes.map((d) => (
            <LinhaDespesa key={d.id} despesa={d} aoGravar={gravou} />
          ))}
        </ul>
      )}
    </>
  );
}

function PropostaSala({
  mes,
  descricao,
  custo,
  aoLancar,
}: {
  mes: string;
  descricao: string;
  custo: ReturnType<typeof custoSalaNoMes>;
  aoLancar: () => Promise<void>;
}) {
  const [erro, setErro] = useState<string>();
  const lancar = async () => {
    setErro(undefined);
    const hoje = hojeLocal();
    const fimDoMes = new Date(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0).getDate();
    const data = hoje.startsWith(mes) ? hoje : `${mes}-${String(fimDoMes).padStart(2, '0')}`;
    try {
      await pedir('salvarDespesa', {
        id: null,
        origem: origemSala(mes),
        dados: {
          data,
          valor_centavos: custo.custo,
          categoria: 'aluguel',
          descricao: [descricao.trim() || 'Sala sublocada', nomeDoMes(mes)].join(' · '),
          dedutivel: true,
          rateio: null,
          recorrente: false,
        },
      });
      await aoLancar();
    } catch (e) {
      if (e instanceof ErroBanco) setErro(e.message);
      else throw e;
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-borda bg-info-fundo px-3 py-2 text-sm">
      <DoorOpen size={16} aria-hidden className="shrink-0 text-primaria" />
      <span className="min-w-0 flex-1">
        Sala em {nomeDoMes(mes)}: <strong className="tabular-nums">{reais(custo.custo)}</strong> (
        {custo.sessoes} {custo.sessoes === 1 ? 'sessão presencial' : 'sessões presenciais'}).
      </span>
      <Botao tamanho="pequeno" onClick={() => void lancar()}>
        Lançar no livro-caixa
      </Botao>
      {erro && (
        <p role="alert" className="m-0 w-full text-xs text-perigo">
          {erro}
        </p>
      )}
    </div>
  );
}

function LinhaDespesa({
  despesa: d,
  aoGravar,
}: {
  despesa: Despesa;
  aoGravar: () => Promise<void>;
}) {
  const [editando, setEditando] = useState(false);
  const cat = categoriaDe(d.categoria);
  if (editando)
    return (
      <li className="border-t border-borda-suave py-3 first:border-t-0">
        <FormDespesa
          despesa={d}
          mes={d.data.slice(0, 7)}
          aoFechar={() => setEditando(false)}
          aoGravar={async () => {
            setEditando(false);
            await aoGravar();
          }}
        />
      </li>
    );
  const nome = d.descricao ? `${cat.nome}: ${d.descricao}` : cat.nome;
  return (
    <li className="flex items-center gap-2 border-t border-borda-suave py-2.5 first:border-t-0">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-semibold">{nome}</span>
        <span className="text-xs text-texto-suave">
          {dataBr(d.data)} ·{' '}
          {d.dedutivel
            ? `dedutível${d.rateio ? ` (${textoRateio(d.rateio)}: ${reais(valorDedutivel(d))})` : ''}`
            : 'não dedutível'}
          {d.recorrente ? ' · todo mês' : ''}
        </span>
      </span>
      <span className="shrink-0 text-sm font-semibold tabular-nums">{reais(d.valor_centavos)}</span>
      {d.comprovante_id && (
        <button
          type="button"
          aria-label={`Abrir o comprovante de ${nome}`}
          title="Abrir o comprovante"
          onClick={() =>
            void abrirArquivo(d.comprovante_id as string, `comprovante ${d.data} ${cat.nome}`)
          }
          className={estiloBotao({ variante: 'fantasma', tamanho: 'medio', icone: true })}
        >
          <Paperclip size={16} aria-hidden />
        </button>
      )}
      <button
        type="button"
        aria-label={`Editar ${nome}`}
        onClick={() => setEditando(true)}
        className={estiloBotao({ variante: 'fantasma', tamanho: 'medio', icone: true })}
      >
        <PenLine size={16} aria-hidden />
      </button>
      <button
        type="button"
        aria-label={`Apagar ${nome}`}
        onClick={() => {
          if (
            !window.confirm(
              `Apagar "${nome}" (${reais(d.valor_centavos)})? Ela vai para a lixeira.`,
            )
          )
            return;
          void pedir('excluirDespesa', { id: d.id }).then(aoGravar);
        }}
        className={estiloBotao({ variante: 'apagar', tamanho: 'medio', icone: true })}
      >
        <Trash2 size={16} aria-hidden />
      </button>
    </li>
  );
}

const textoPorcento = (r: number) =>
  (Math.round(r * 1000) / 10).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

function FormDespesa({
  despesa,
  mes,
  aoFechar,
  aoGravar,
}: {
  despesa?: Despesa;
  mes: string;
  aoFechar: () => void;
  aoGravar: () => Promise<void>;
}) {
  const hoje = hojeLocal();
  const [data, setData] = useState(despesa?.data ?? (hoje.startsWith(mes) ? hoje : `${mes}-01`));
  const [valor, setValor] = useState(reaisCampo(despesa?.valor_centavos ?? null));
  const [categoria, setCategoria] = useState(despesa?.categoria ?? '');
  const [descricao, setDescricao] = useState(despesa?.descricao ?? '');
  const [dedutivel, setDedutivel] = useState(despesa?.dedutivel ?? true);
  const rateioInicial = despesa?.rateio ?? 1;
  const pronto = RATEIOS.find((r) => Math.abs(r.valor - rateioInicial) < 0.0005);
  const [rateio, setRateio] = useState(pronto ? String(pronto.valor) : 'outro');
  const [porcento, setPorcento] = useState(pronto ? '' : textoPorcento(rateioInicial));
  const [recorrente, setRecorrente] = useState(despesa?.recorrente ?? false);
  const [arquivo, setArquivo] = useState<ArquivoEnviado | null | undefined>(undefined);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [gravando, setGravando] = useState(false);
  const cat = categoria ? categoriaDe(categoria) : null;
  const temComprovante = arquivo ? true : arquivo === null ? false : !!despesa?.comprovante_id;

  async function escolherArquivo(f: File | undefined) {
    if (!f) return;
    setArquivo(await lerArquivo(f));
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const v = lerReais(valor);
    const locais: Record<string, string> = {};
    if (v === null || v <= 0) locais.valor_centavos = 'Digite o valor. Ex.: 120,00';
    let r: number | null = rateio === 'outro' ? null : Number(rateio);
    if (rateio === 'outro') {
      const p = Number(porcento.replace('%', '').replace(',', '.').trim());
      if (!(p > 0 && p <= 100)) locais.rateio = 'Digite de 1 a 100.';
      else r = p / 100;
    }
    if (!categoria) locais.categoria = 'Escolha a categoria.';
    if (Object.keys(locais).length) {
      setErros(locais);
      return;
    }
    const dados: DadosDespesa = {
      data,
      valor_centavos: v as number,
      categoria,
      descricao: descricao || null,
      dedutivel,
      rateio: r !== null && r >= 1 ? null : r,
      recorrente,
    };
    setGravando(true);
    try {
      await pedir('salvarDespesa', {
        id: despesa?.id ?? null,
        dados,
        ...(arquivo !== undefined ? { comprovante: arquivo } : {}),
      });
      await aoGravar();
    } catch (erro) {
      if (erro instanceof ErroBanco && erro.codigo === 'invalido') setErros(erro.campos);
      else throw erro;
    } finally {
      setGravando(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void salvar(e)}
      noValidate
      aria-label={despesa ? 'Editar despesa' : 'Nova despesa'}
      className="flex flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <CampoTexto
          rotulo="Data do pagamento"
          type="date"
          value={data}
          onChange={(e) => setData(e.target.value)}
          erro={erros.data}
        />
        <CampoTexto
          rotulo="Valor (R$)"
          inputMode="decimal"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          erro={erros.valor_centavos}
          placeholder="0,00"
        />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="despesa-categoria" className="text-sm font-medium">
            Categoria
          </label>
          <select
            id="despesa-categoria"
            value={categoria}
            onChange={(e) => {
              setCategoria(e.target.value);
              setDedutivel(categoriaDe(e.target.value).dedutivel);
            }}
            aria-invalid={erros.categoria ? true : undefined}
            className={classeSelect}
          >
            <option value="">Escolha…</option>
            <optgroup label="Dedutíveis">
              {CATEGORIAS.filter((c) => c.dedutivel).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </optgroup>
            <optgroup label="Não dedutíveis">
              {CATEGORIAS.filter((c) => !c.dedutivel).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </optgroup>
          </select>
          {erros.categoria && <p className="m-0 text-xs text-perigo">{erros.categoria}</p>}
        </div>
        <CampoTexto
          rotulo="Descrição"
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
          placeholder="Ex.: Sala do centro, conta de outubro"
          autoComplete="off"
        />
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5">
            <label htmlFor="despesa-rateio" className="text-sm font-medium">
              Parte do consultório
            </label>
            <Info rotulo="Sobre a parte do consultório">
              Atende em casa? Só a parte da casa usada para atender entra no livro-caixa. Ex.: um
              cômodo de cinco, 1/5 da luz e do condomínio.
            </Info>
          </div>
          <select
            id="despesa-rateio"
            value={rateio}
            onChange={(e) => setRateio(e.target.value)}
            className={classeSelect}
          >
            {RATEIOS.map((r) => (
              <option key={r.rotulo} value={String(r.valor)}>
                {r.rotulo === 'Tudo' ? 'Tudo (100%)' : r.rotulo}
              </option>
            ))}
            <option value="outro">Outra parte (%)</option>
          </select>
        </div>
        {rateio === 'outro' && (
          <CampoTexto
            rotulo="Parte do consultório (%)"
            inputMode="decimal"
            value={porcento}
            onChange={(e) => setPorcento(e.target.value)}
            erro={erros.rateio}
            placeholder="Ex.: 30"
          />
        )}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={dedutivel}
          onChange={(e) => setDedutivel(e.target.checked)}
          className="size-4 accent-[var(--primaria)]"
        />
        Dedutível no livro-caixa
        {cat?.aviso && <Info rotulo="Sobre esta categoria">{cat.aviso}</Info>}
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={recorrente}
          onChange={(e) => setRecorrente(e.target.checked)}
          className="size-4 accent-[var(--primaria)]"
        />
        Repete todo mês
        <Info rotulo="Sobre despesas que se repetem">
          No mês seguinte, o Psixia oferece lançar de novo com o mesmo valor e o mesmo dia.
          Desmarque quando parar de pagar.
        </Info>
      </label>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className={estiloBotao({ variante: 'secundaria', tamanho: 'pequeno' })}>
          <Paperclip size={14} aria-hidden />
          {temComprovante ? 'Trocar comprovante' : 'Anexar comprovante'}
          <input
            type="file"
            accept="image/*,application/pdf"
            aria-label="Comprovante (foto ou PDF)"
            className="sr-only"
            onChange={(e) => void escolherArquivo(e.target.files?.[0])}
          />
        </label>
        {temComprovante && (
          <>
            <span className="text-xs text-texto-suave">
              {arquivo ? (arquivo.nome ?? 'Arquivo escolhido') : 'Comprovante guardado'}
            </span>
            <Botao tamanho="pequeno" variante="fantasma" onClick={() => setArquivo(null)}>
              Tirar
            </Botao>
          </>
        )}
        {erros.comprovante && <p className="m-0 w-full text-xs text-perigo">{erros.comprovante}</p>}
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
