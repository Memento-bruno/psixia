// Financeiro do paciente, como a tabela do app antigo (§6.8): valor, presença e pagamento editados na
// própria linha, e o que se faz com várias sessões de uma vez (pagar, recibo, declaração, lixeira).
// Diferente do antigo, cada mudança grava na hora e o recibo sai do que está gravado.
import {
  formatarReais,
  hojeLocal,
  lerReais,
  linkWhatsApp,
  mensagemCobranca,
  type Presenca,
  resumoFinanceiro,
  type SituacaoFinanceira,
  situacaoFinanceira,
} from '@psixia/core';
import { Botao, estiloBotao, Info, Segmentado } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import { CalendarCheck, Check, MessageCircle, PenLine, Receipt, Sheet, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ateHoje, recebidoAdiantado } from '../app/analises';
import { confirmarApagar } from '../app/guarda';
import { usePix } from '../app/pix';
import { useSessao } from '../app/sessao';
import { pedir } from '../banco/cliente';
import type { FichaPaciente } from '../banco/pacientes';
import type { SessaoCompleta } from '../banco/sessoes';
import { emitirDocumento, entregar, FaltaProfissional } from '../documentos/emitir';
import type { TipoDocumento } from '../documentos/textos';
import { BotaoPix } from './Copiar';
import { dataComDia } from './comum';
import { camposDe, dadosDe } from './FormPaciente';
import { GraficoMensal, Legenda, marcaBarra, type PontoMensal } from './GraficosPainel';
import { PacotesPaciente } from './PacotesPaciente';
import { usePlanilha } from './Planilhas';

type Filtro = 'todas' | 'a_receber' | 'pagas';

const reais = (c: number | null) => (c === null ? '' : (c / 100).toFixed(2).replace('.', ','));

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES_LONGOS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

/** "R$ 600" no rótulo do gráfico: sem centavos, para caber em cima da barra. */
const curto = (c: number) => `R$ ${Math.round(c / 100).toLocaleString('pt-BR')}`;

const diasDesde = (data: string, hoje: string) =>
  Math.round(
    (Date.UTC(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1, +hoje.slice(8, 10)) -
      Date.UTC(+data.slice(0, 4), +data.slice(5, 7) - 1, +data.slice(8, 10))) /
      86_400_000,
  );

/**
 * Os 12 meses até o mês de hoje: o faturado (pago + a receber) e, dentro dele, o pago. Sessão
 * marcada para depois de hoje não conta (a mesma regra dos cartões acima).
 */
function ultimos12(sessoes: readonly SessaoCompleta[], hoje: string): PontoMensal[] {
  const ano = Number(hoje.slice(0, 4));
  const mes = Number(hoje.slice(5, 7)) - 1;
  return Array.from({ length: 12 }, (_, k) => {
    const d = new Date(ano, mes - 11 + k, 1);
    const chave = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    let faturado = 0;
    let pago = 0;
    for (const s of sessoes) {
      if (!s.data?.startsWith(chave) || s.data > hoje) continue;
      const sit = situacaoFinanceira(s);
      if (sit === 'recebido') pago += s.valor_centavos ?? 0;
      if (sit === 'recebido' || sit === 'a_receber') faturado += s.valor_centavos ?? 0;
    }
    return {
      curto: MESES[d.getMonth()] ?? '',
      longo: `${MESES_LONGOS[d.getMonth()]} de ${d.getFullYear()}`,
      valor: faturado,
      pago,
    };
  });
}

export function FinanceiroPaciente({
  ficha,
  recarregar,
}: {
  ficha: FichaPaciente;
  recarregar: () => Promise<void>;
}) {
  const app = useSessao();
  const pix = usePix();
  const planilha = usePlanilha();
  const hoje = hojeLocal();
  const anoHoje = hoje.slice(0, 4);
  // Sessão marcada para depois de hoje não conta (mesma regra do Financeiro e do Painel).
  const resumo = resumoFinanceiro(ateHoje(ficha.sessoes, hoje));
  const [filtro, setFiltro] = useState<Filtro>(resumo.aReceberCentavos > 0 ? 'a_receber' : 'todas');
  const [ano, setAno] = useState<string>('');
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [gravando, setGravando] = useState(false);
  const [documento, setDocumento] = useState<
    | { gerando: TipoDocumento }
    | { numero: string; arquivo: File }
    | { erro: string; semProfissional: boolean }
  >();
  const mensagem = mensagemCobranca(ficha.nome, ficha.sessoes);

  const anos = [
    ...new Set(ficha.sessoes.map((s) => s.data?.slice(0, 4)).filter((a): a is string => !!a)),
  ];
  const visiveis = ficha.sessoes.filter((s) => {
    if (ano && !s.data?.startsWith(ano)) return false;
    const sit = situacaoFinanceira(s);
    return filtro === 'todas' || (filtro === 'pagas' ? sit === 'recebido' : sit === 'a_receber');
  });
  const selecionadas = ficha.sessoes.filter((s) => marcadas.has(s.id));
  const total = selecionadas.reduce((t, s) => t + (s.valor_centavos ?? 0), 0);
  const todasMarcadas = visiveis.length > 0 && visiveis.every((s) => marcadas.has(s.id));

  // Os números do ano corrente.
  const doAno = ficha.sessoes.filter((s) => s.data?.startsWith(anoHoje) && s.data <= hoje);
  const resumoAno = resumoFinanceiro(doAno);
  const adiantado = recebidoAdiantado(ficha.sessoes, hoje, (d) => !!d?.startsWith(anoHoje));
  const faltas = doAno.filter((s) => s.presenca === 'falta').length;
  const justificadas = doAno.filter((s) => s.presenca === 'falta_justificada').length;
  const devidas = ateHoje(ficha.sessoes, hoje).filter((s) => situacaoFinanceira(s) === 'a_receber');
  const maisAntiga = devidas
    .map((s) => s.data)
    .filter((d): d is string => !!d)
    .sort()[0];
  const pontos = useMemo(() => ultimos12(ficha.sessoes, hoje), [ficha.sessoes, hoje]);

  async function gravar(acao: () => Promise<unknown>) {
    setGravando(true);
    try {
      await acao();
      await Promise.all([recarregar(), app.recarregar()]);
    } finally {
      setGravando(false);
    }
  }

  const alternar = (id: string) =>
    setMarcadas((m) => {
      const n = new Set(m);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  async function emitir(tipo: TipoDocumento, sessoes = selecionadas) {
    setDocumento({ gerando: tipo });
    try {
      setDocumento(await emitirDocumento(tipo, ficha, sessoes));
    } catch (e) {
      setDocumento({
        erro: (e as Error).message,
        semProfissional: e instanceof FaltaProfissional,
      });
    }
  }

  async function lixeira() {
    const n = selecionadas.length;
    const pergunta = `Mandar ${n} ${n === 1 ? 'sessão' : 'sessões'} para a lixeira?`;
    if (!(await confirmarApagar(pergunta, { sessaoIds: [...marcadas] }))) return;
    await gravar(() => pedir('arquivarSessoes', { ids: [...marcadas] }));
    setMarcadas(new Set());
  }

  const podeRecibo = selecionadas.length > 0 && selecionadas.every((s) => s.paga === true);
  const podeDeclaracao =
    selecionadas.length > 0 && selecionadas.every((s) => s.presenca === 'presente');
  const gerando = documento !== undefined && 'gerando' in documento;
  const cartao = 'flex flex-col gap-1 rounded-2xl border border-borda bg-superficie-elevada p-4';

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <section aria-label={`Recebido em ${anoHoje}`} className={cartao}>
          <span className="text-xs text-texto-suave">Recebido em {anoHoje}</span>
          <span className="text-2xl font-bold tabular-nums">
            {formatarReais(resumoAno.recebidoCentavos)}
          </span>
          <span className="text-xs text-texto-suave">
            {resumoAno.sessoesRecebidas}{' '}
            {resumoAno.sessoesRecebidas === 1 ? 'sessão paga' : 'sessões pagas'}
          </span>
          {adiantado.sessoes > 0 && (
            <span className="text-xs text-texto-suave">
              Recebido adiantado: {formatarReais(adiantado.centavos)} ({adiantado.sessoes}{' '}
              {adiantado.sessoes === 1 ? 'sessão futura' : 'sessões futuras'}, fora do total)
            </span>
          )}
        </section>
        <section aria-label="A receber" className={cartao}>
          <span className="text-xs text-texto-suave">A receber</span>
          <span
            className={`text-2xl font-bold tabular-nums ${resumo.aReceberCentavos ? 'text-perigo' : ''}`}
          >
            {formatarReais(resumo.aReceberCentavos)}
          </span>
          <span className="text-xs text-texto-suave">
            {devidas.length === 0
              ? 'Tudo em dia'
              : `${devidas.length} ${devidas.length === 1 ? 'sessão' : 'sessões'}${maisAntiga ? ` · a mais antiga há ${diasDesde(maisAntiga, hoje)} dias` : ''}`}
          </span>
          {/* Sem nada a cobrar, guarda o lugar do botão: os cartões não mudam de altura. */}
          {!mensagem && <span aria-hidden className="mt-1 hidden h-8 sm:block" />}
          {mensagem && (
            <div className="mt-1 flex flex-wrap items-start gap-2">
              {ficha.celular_e164 ? (
                <a
                  href={linkWhatsApp(ficha.celular_e164, mensagem)}
                  target="_blank"
                  rel="noreferrer"
                  className={`${estiloBotao({ tamanho: 'pequeno' })} w-fit`}
                >
                  <MessageCircle size={14} aria-hidden />
                  Cobrar no WhatsApp
                </a>
              ) : (
                <span className="flex min-h-8 items-center text-xs text-texto-fraco">
                  Cadastre o celular para cobrar pelo WhatsApp.
                </span>
              )}
              <BotaoPix pix={pix} centavos={resumo.aReceberCentavos} nome={ficha.nome} />
            </div>
          )}
        </section>
        <ValorDaSessao ficha={ficha} gravar={gravar} cartao={cartao} />
        <section aria-label="Presença no ano" className={cartao}>
          <span className="text-xs text-texto-suave">Presença no ano</span>
          <span className="text-2xl font-bold tabular-nums">
            {resumoAno.presenca === null ? '–' : `${Math.round(resumoAno.presenca * 100)}%`}
          </span>
          <span className="text-xs text-texto-suave">
            {faltas} {faltas === 1 ? 'falta' : 'faltas'}, {justificadas}{' '}
            {justificadas === 1 ? 'justificada' : 'justificadas'}
          </span>
        </section>
      </div>

      <PacotesPaciente ficha={ficha} recarregar={recarregar} />

      <section
        aria-labelledby="grafico-financeiro"
        className="flex flex-col gap-2 rounded-2xl border border-borda bg-superficie-elevada p-4 md:p-5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 id="grafico-financeiro" className="m-0 text-base font-semibold">
            Últimos 12 meses
          </h3>
          <Legenda
            itens={[
              { nome: 'Pago', marca: marcaBarra('var(--primaria)') },
              { nome: 'Faturado', marca: marcaBarra('var(--primaria)', 0.35) },
            ]}
          />
        </div>
        <GraficoMensal
          titulo="Faturado e pago nos últimos 12 meses"
          pontos={pontos}
          tipo="barras"
          formatar={formatarReais}
          formatarEixo={curto}
          rotuloBarra={(q) =>
            q.pago != null && q.valor !== null && q.pago < q.valor
              ? `${curto(q.pago)} / ${curto(q.valor)}`
              : curto(q.valor ?? 0)
          }
          pontilhado
        />
      </section>

      <section
        aria-label="Sessões e pagamentos"
        className="overflow-hidden rounded-2xl border border-borda bg-superficie-elevada"
      >
        <div className="flex flex-wrap items-center gap-2 px-4 pt-4 md:px-5">
          <div className="w-full sm:w-80">
            <Segmentado<Filtro>
              rotulo="Mostrar"
              valor={filtro}
              aoMudar={(f) => {
                setFiltro(f);
                setMarcadas(new Set());
              }}
              opcoes={[
                { valor: 'a_receber', rotulo: 'A receber', contagem: resumo.sessoesAReceber },
                { valor: 'pagas', rotulo: 'Pagas' },
                { valor: 'todas', rotulo: 'Todas' },
              ]}
            />
          </div>
          <select
            aria-label="Ano"
            value={ano}
            onChange={(e) => {
              setAno(e.target.value);
              setMarcadas(new Set());
            }}
            className="h-10 rounded-ui border border-borda bg-fundo px-2 text-sm"
          >
            <option value="">Todos os anos</option>
            {anos.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
          <Info rotulo="Como usar a tabela">
            Tudo se edita na tabela (valor, presença e pagamento). Marque várias sessões para um
            recibo ou declaração só, ou para dar baixa de uma vez.
          </Info>
          <span className="flex-1" />
          {planilha.aviso}
          <Botao onClick={() => planilha.baixar('sessoes', { pacienteId: ficha.id })}>
            <Sheet size={16} aria-hidden />
            Planilha
          </Botao>
        </div>

        {visiveis.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-texto-suave">
            {filtro === 'a_receber' ? 'Nada a receber.' : 'Nenhuma sessão.'}
          </p>
        ) : (
          <div className="overflow-x-auto px-4 pt-3 pb-4 md:px-5">
            {/* Larguras fixas: trocar pago/não pago não mexe nas colunas (Bruno, 26/10). */}
            <table
              className="w-full border-collapse text-sm max-sm:block sm:table-fixed"
              aria-label="Sessões do financeiro"
            >
              <thead className="max-sm:block">
                <tr className="border-b border-borda text-left text-xs text-texto-suave max-sm:flex">
                  <th className="w-8 py-2 font-normal max-sm:flex max-sm:w-auto max-sm:items-center max-sm:gap-2">
                    <input
                      type="checkbox"
                      aria-label="Marcar todas"
                      className="size-4 accent-primaria"
                      checked={todasMarcadas}
                      onChange={() =>
                        setMarcadas(todasMarcadas ? new Set() : new Set(visiveis.map((s) => s.id)))
                      }
                    />
                    <span aria-hidden className="sm:hidden">
                      Marcar todas
                    </span>
                  </th>
                  <th className="py-2 font-normal max-sm:hidden">Data</th>
                  <th className="w-28 py-2 font-normal max-sm:hidden">Valor</th>
                  <th className="w-36 py-2 font-normal max-sm:hidden">Presença</th>
                  <th className="hidden w-32 py-2 font-normal sm:table-cell">Pagamento</th>
                  <th className="hidden w-24 py-2 font-normal lg:table-cell">
                    <span className="sr-only">Documento</span>
                  </th>
                </tr>
              </thead>
              <tbody className="max-sm:block">
                {visiveis.map((s) => (
                  <LinhaFinanceiro
                    key={`${s.id}:${s.valor_centavos}`}
                    sessao={s}
                    pacienteId={ficha.id}
                    marcada={marcadas.has(s.id)}
                    alternar={() => alternar(s.id)}
                    gravar={gravar}
                    bloqueado={gravando}
                    recibo={() => void emitir('recibo', [s])}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {(selecionadas.length > 0 || documento) && (
        <div className="sticky bottom-[calc(var(--barra-baixo)+0.75rem)] z-10 rounded-2xl border border-borda bg-superficie-elevada px-4 py-3 shadow-ui">
          {selecionadas.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-auto text-sm font-semibold tabular-nums">
                {selecionadas.length}{' '}
                {selecionadas.length === 1 ? 'sessão escolhida' : 'sessões escolhidas'} ·{' '}
                {formatarReais(total)}
              </span>
              <Botao
                variante="primaria"
                disabled={gravando}
                onClick={() =>
                  void gravar(() => pedir('marcarPagas', { ids: [...marcadas], paga: true }))
                }
              >
                <Check size={16} aria-hidden />
                Marcar como pagas
              </Botao>
              <Botao
                disabled={gravando}
                onClick={() =>
                  void gravar(() => pedir('marcarPagas', { ids: [...marcadas], paga: false }))
                }
              >
                Não pagas
              </Botao>
              <Botao
                disabled={!podeRecibo || gerando}
                onClick={() => void emitir('recibo')}
                title={podeRecibo ? undefined : 'Recibo só de sessões pagas'}
              >
                <Receipt size={16} aria-hidden />
                Recibo
              </Botao>
              <Botao
                disabled={!podeDeclaracao || gerando}
                onClick={() => void emitir('declaracao')}
                title={
                  podeDeclaracao ? undefined : 'Declaração só de sessões com o paciente presente'
                }
              >
                <CalendarCheck size={16} aria-hidden />
                Declaração
              </Botao>
              <Botao variante="perigo" disabled={gravando} onClick={() => void lixeira()}>
                <Trash2 size={16} aria-hidden />
                <span className="sr-only md:not-sr-only">Lixeira</span>
              </Botao>
              <Botao variante="fantasma" onClick={() => setMarcadas(new Set())}>
                Limpar
              </Botao>
            </div>
          )}
          {documento && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm" role="status">
              {'gerando' in documento && (
                <span className="text-texto-suave">
                  Gerando o PDF… na primeira vez leva alguns segundos.
                </span>
              )}
              {'numero' in documento && (
                <>
                  <span>Documento nº {documento.numero} pronto.</span>
                  <Botao variante="primaria" onClick={() => void entregar(documento.arquivo)}>
                    Abrir o PDF
                  </Botao>
                  <button
                    type="button"
                    className="text-xs text-texto-suave"
                    onClick={() => setDocumento(undefined)}
                  >
                    Fechar
                  </button>
                </>
              )}
              {'erro' in documento && (
                <span className="text-perigo" role="alert">
                  {documento.erro}{' '}
                  {documento.semProfissional && (
                    <Link to="/configuracoes/profissional" className="text-primaria">
                      Preencher agora
                    </Link>
                  )}
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** O valor do cadastro, que já vem em cada sessão nova; "Mudar" edita ali mesmo. */
function ValorDaSessao({
  ficha,
  gravar,
  cartao,
}: {
  ficha: FichaPaciente;
  gravar: (acao: () => Promise<unknown>) => Promise<void>;
  cartao: string;
}) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState(false);

  function abrir() {
    setTexto(reais(ficha.valor_sessao_centavos));
    setErro(false);
    setEditando(true);
  }

  async function salvar() {
    const dados = dadosDe({ ...camposDe(ficha), valor: texto });
    if (!dados) {
      setErro(true);
      return;
    }
    await gravar(() => pedir('editarPaciente', { id: ficha.id, dados }));
    setEditando(false);
  }

  return (
    <section aria-label="Valor da sessão" className={cartao}>
      <span className="text-xs text-texto-suave">Valor da sessão</span>
      {editando ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void salvar();
          }}
        >
          <input
            inputMode="decimal"
            aria-label="Novo valor da sessão"
            aria-invalid={erro || undefined}
            value={texto}
            placeholder="150,00"
            onChange={(e) => setTexto(e.target.value)}
            className={`h-9 w-28 rounded-ui border bg-fundo px-2 text-right tabular-nums outline-none focus:border-primaria ${erro ? 'border-perigo' : 'border-borda'}`}
          />
          <Botao type="submit" variante="primaria">
            Salvar
          </Botao>
          <Botao variante="fantasma" onClick={() => setEditando(false)}>
            Cancelar
          </Botao>
          <span className="w-full text-xs text-texto-suave">
            {erro ? 'Valor inválido. Ex.: 150,00' : 'Vale para as sessões novas.'}
          </span>
        </form>
      ) : (
        <>
          <span className="text-2xl font-bold tabular-nums">
            {ficha.valor_sessao_centavos === null
              ? '–'
              : formatarReais(ficha.valor_sessao_centavos)}
          </span>
          <button
            type="button"
            onClick={abrir}
            className="inline-flex h-7 w-fit items-center gap-1 rounded-ui text-xs font-semibold text-primaria hover:underline"
          >
            <PenLine size={13} aria-hidden />
            {ficha.valor_sessao_centavos === null ? 'Definir' : 'Mudar'}
          </button>
        </>
      )}
    </section>
  );
}

const PAGAMENTO: Record<SituacaoFinanceira, { texto: string; classe: string }> = {
  recebido: { texto: 'Paga', classe: 'bg-sucesso-fundo text-sucesso' },
  a_receber: { texto: 'A receber', classe: 'bg-perigo-fundo text-perigo' },
  nao_cobrada: { texto: 'Não cobrada', classe: 'bg-superficie text-texto-suave' },
  a_marcar: { texto: 'A marcar', classe: 'bg-aviso-fundo text-aviso' },
  pacote: { texto: 'No pacote', classe: 'bg-info-fundo text-info' },
};

function LinhaFinanceiro({
  sessao: s,
  pacienteId,
  marcada,
  alternar,
  gravar,
  bloqueado,
  recibo,
}: {
  sessao: SessaoCompleta;
  pacienteId: string;
  marcada: boolean;
  alternar: () => void;
  gravar: (acao: () => Promise<unknown>) => Promise<void>;
  bloqueado: boolean;
  recibo: () => void;
}) {
  const [valor, setValor] = useState(reais(s.valor_centavos));
  const [erroValor, setErroValor] = useState(false);
  const data = s.data ? dataComDia(s.data) : 'Sem data';

  function salvarValor() {
    const texto = valor.trim();
    const centavos = texto ? lerReais(texto) : null;
    if (texto && centavos === null) {
      setErroValor(true);
      return;
    }
    setErroValor(false);
    if (centavos === s.valor_centavos) return;
    void gravar(() => pedir('definirValor', { ids: [s.id], centavos }));
  }

  // Pagamento e situação numa coluna só: o botão mostra a situação e troca pago/não pago.
  const sit = PAGAMENTO[situacaoFinanceira(s)];
  const pagamento = (
    <button
      type="button"
      disabled={bloqueado || !!s.pacote_id}
      aria-label={`Pagamento de ${data}: ${sit.texto.toLowerCase()}. ${s.pacote_id ? 'O pagamento é pelas parcelas do pacote' : s.paga ? 'Marcar como não paga' : 'Marcar como paga'}`}
      title={s.paga ? 'Marcar como não paga' : 'Marcar como paga'}
      onClick={() => void gravar(() => pedir('marcarPagas', { ids: [s.id], paga: !s.paga }))}
      className={`h-8 w-26 rounded-ui px-2 text-center text-xs font-semibold whitespace-nowrap ${sit.classe}`}
    >
      {sit.texto}
    </button>
  );

  return (
    <tr
      className={`border-b border-borda-suave max-sm:flex max-sm:flex-wrap max-sm:items-start max-sm:gap-x-2 max-sm:py-2 ${marcada ? 'bg-superficie' : ''}`}
    >
      <td className="py-1.5 max-sm:py-0.5">
        <input
          type="checkbox"
          className="size-4 accent-primaria"
          aria-label={`Marcar ${data}`}
          checked={marcada}
          onChange={alternar}
        />
      </td>
      <td className="py-1.5 whitespace-nowrap tabular-nums max-sm:basis-[calc(100%-1.75rem)] max-sm:py-0">
        <Link
          to="/pacientes/$id/sessoes/$sessao"
          params={{ id: pacienteId, sessao: s.id }}
          className="text-texto no-underline hover:underline"
        >
          {data}
        </Link>
        {s.hora_inicio && (
          <span className="hidden text-texto-suave sm:inline"> · {s.hora_inicio}</span>
        )}
        <div className="pt-1 sm:hidden">{pagamento}</div>
      </td>
      <td className="py-1.5 pr-2 max-sm:ml-6 max-sm:py-0 max-sm:pr-0">
        <input
          inputMode="decimal"
          aria-label={`Valor de ${data}`}
          aria-invalid={erroValor || undefined}
          value={valor}
          placeholder="0,00"
          onChange={(e) => setValor(e.target.value)}
          onBlur={salvarValor}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
          className={`h-8 w-24 rounded-ui border bg-superficie px-2 text-right tabular-nums outline-none focus:border-primaria ${
            erroValor ? 'border-perigo' : 'border-transparent'
          }`}
        />
      </td>
      <td className="py-1.5 pr-2 max-sm:min-w-0 max-sm:py-0 max-sm:pr-0">
        <select
          aria-label={`Presença de ${data}`}
          disabled={bloqueado}
          value={s.presenca ?? ''}
          onChange={(e) =>
            void gravar(() =>
              pedir('marcarPresenca', {
                ids: [s.id],
                presenca: (e.target.value || null) as Presenca | null,
              }),
            )
          }
          className="h-8 rounded-ui border border-transparent bg-superficie px-1.5 text-sm"
        >
          <option value="">A marcar</option>
          <option value="presente">Presente</option>
          <option value="falta">Faltou</option>
          <option value="falta_justificada">Justificada</option>
        </select>
      </td>
      <td className="hidden py-1.5 pr-2 sm:table-cell">{pagamento}</td>
      <td className="hidden py-1.5 text-right lg:table-cell">
        {s.paga && !s.pacote_id && (
          <button
            type="button"
            onClick={recibo}
            aria-label={`Recibo de ${data}`}
            className={estiloBotao({ variante: 'link', tamanho: 'pequeno' })}
          >
            <Receipt size={14} aria-hidden />
            Recibo
          </button>
        )}
      </td>
    </tr>
  );
}
