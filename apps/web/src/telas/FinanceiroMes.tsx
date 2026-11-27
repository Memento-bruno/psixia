// Detalhe de um mês do Financeiro (pedido do Bruno, 02/11): tocar no mês da tabela "Mês a mês"
// abre as sessões dele aqui mesmo, com quem ficou devendo, o botão de cobrar cada um, a troca de
// pago/não pago (uma a uma ou várias de uma vez) e uma campanha só para quem deve aquele mês.
import {
  formatarReais,
  hojeLocal,
  mensagemCobranca,
  resumoFinanceiro,
  type SituacaoFinanceira,
  situacaoFinanceira,
} from '@psixia/core';
import { Botao, estiloBotao, Info, Segmentado } from '@psixia/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Mail,
  Megaphone,
  MessageCircle,
  ReceiptText,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { devedoresDoMes, jaAconteceu, somaParcelas } from '../app/analises';
import { nomeDoMes } from '../app/campanhas';
import { linkEmail, linkWhatsApp } from '../app/mensagens';
import { usePix } from '../app/pix';
import { useSessao } from '../app/sessao';
import { pedir } from '../banco/cliente';
import type { PacienteLista, SessaoResumo } from '../banco/consultas';
import type { ParcelaResumo } from '../banco/pacotes';
import { BotaoPix } from './Copiar';
import { CabecalhoInterno, dataComDia, NOME_PRESENCA } from './comum';

type Filtro = 'a_receber' | 'pagas' | 'todas';

const PAGAMENTO: Record<SituacaoFinanceira, { texto: string; classe: string }> = {
  recebido: { texto: 'Paga', classe: 'bg-sucesso-fundo text-sucesso' },
  a_receber: { texto: 'A receber', classe: 'bg-perigo-fundo text-perigo' },
  nao_cobrada: { texto: 'Não cobrada', classe: 'bg-superficie text-texto-suave' },
  a_marcar: { texto: 'A marcar', classe: 'bg-aviso-fundo text-aviso' },
  pacote: { texto: 'No pacote', classe: 'bg-info-fundo text-info' },
};

const MES_VALIDO = /^\d{4}-(0[1-9]|1[0-2])$/;

/** `2026-10` + 1 → `2026-11`. */
function somarMes(mes: string, n: number): string {
  const d = new Date(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const dataCurta = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '?');
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

type Linha = { sessao: SessaoResumo; paciente: PacienteLista };

export function TelaMesFinanceiro({ mes }: { mes: string }) {
  const app = useSessao();
  const { pacientes } = app;
  const navegar = useNavigate();
  const hoje = hojeLocal();
  const [gravando, setGravando] = useState(false);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const pix = usePix();

  const linhas = useMemo<Linha[]>(() => {
    const r: Linha[] = [];
    for (const p of pacientes)
      for (const s of p.sessoes)
        if (s.data?.startsWith(mes) && jaAconteceu(s.data, hoje))
          r.push({ sessao: s, paciente: p });
    return r.sort(
      (a, b) =>
        (a.sessao.data ?? '').localeCompare(b.sessao.data ?? '') ||
        (a.sessao.hora_inicio ?? '').localeCompare(b.sessao.hora_inicio ?? '') ||
        a.paciente.nome.localeCompare(b.paciente.nome, 'pt-BR'),
    );
  }, [pacientes, mes, hoje]);
  const devedores = useMemo(() => devedoresDoMes(pacientes, mes, hoje), [pacientes, mes, hoje]);
  const resumo = useMemo(() => resumoFinanceiro(linhas.map((l) => l.sessao)), [linhas]);
  // Parcelas de pacote que vencem no mês (grupo fiscal, 06/11): somam no faturado do mês.
  const parcelas = useMemo(() => {
    const r: { parcela: ParcelaResumo; paciente: PacienteLista }[] = [];
    for (const p of pacientes)
      for (const x of p.parcelas ?? [])
        if (x.vencimento.startsWith(mes)) r.push({ parcela: x, paciente: p });
    return r.sort((a, b) => a.parcela.vencimento.localeCompare(b.parcela.vencimento));
  }, [pacientes, mes]);
  const somaPac = useMemo(() => {
    const t = { recebido: 0, aReceber: 0 };
    for (const p of pacientes) {
      const x = somaParcelas(p, (d) => !!d?.startsWith(mes), hoje);
      t.recebido += x.recebido;
      t.aReceber += x.aReceber;
    }
    return t;
  }, [pacientes, mes, hoje]);
  const temDivida = resumo.sessoesAReceber > 0;
  const [filtro, setFiltro] = useState<Filtro>(temDivida ? 'a_receber' : 'todas');

  if (!MES_VALIDO.test(mes))
    return (
      <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
        <p className="m-0 text-sm text-texto-suave">Mês não encontrado.</p>
        <Link to="/financeiro" className="text-sm text-primaria">
          Voltar para o Financeiro
        </Link>
      </div>
    );

  const nome = nomeDoMes(mes);
  const soMes = nome.split(' de ')[0] ?? nome;
  const visiveis = linhas.filter(({ sessao: s }) => {
    const sit = situacaoFinanceira(s);
    return filtro === 'todas' || (filtro === 'pagas' ? sit === 'recebido' : sit === 'a_receber');
  });
  const selecionadas = linhas.filter((l) => marcadas.has(l.sessao.id));
  const totalMarcado = selecionadas.reduce((t, l) => t + (l.sessao.valor_centavos ?? 0), 0);
  const todasMarcadas = visiveis.length > 0 && visiveis.every((l) => marcadas.has(l.sessao.id));
  const recebido = resumo.recebidoCentavos + somaPac.recebido;
  const aReceber = resumo.aReceberCentavos + somaPac.aReceber;
  const faturado = recebido + aReceber;
  const anterior = somarMes(mes, -1);
  const seguinte = somarMes(mes, 1);
  const temSeguinte = seguinte <= hoje.slice(0, 7);

  async function marcarParcelas(ids: string[], paga: boolean) {
    setGravando(true);
    try {
      await pedir('marcarParcelas', { ids, paga });
      await app.recarregar();
    } finally {
      setGravando(false);
    }
  }

  async function marcarPagas(ids: string[], paga: boolean) {
    if (!ids.length) return;
    setGravando(true);
    try {
      await pedir('marcarPagas', { ids, paga });
      await app.recarregar();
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

  const caixa = 'rounded-2xl border border-borda bg-superficie-elevada';
  const setaMes = estiloBotao({ tamanho: 'medio', icone: true });

  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Financeiro', link: { to: '/financeiro' } }}
        titulo={maiuscula(nome)}
        subtitulo={
          linhas.length
            ? `${linhas.length} ${linhas.length === 1 ? 'sessão' : 'sessões'} · faturado ${formatarReais(faturado)}`
            : 'Nenhuma sessão neste mês'
        }
        info="As sessões do mês, com quem ficou devendo. Trocar pago/não pago grava na hora, igual à ficha do paciente."
        acao={
          <>
            <Link
              to="/financeiro/recibos"
              search={{ mes }}
              aria-label={`Receita Saúde e NFS-e de ${nome}`}
              title="Receita Saúde e NFS-e deste mês"
              className={estiloBotao({ tamanho: 'medio', variante: 'suave' })}
            >
              <ReceiptText size={16} aria-hidden />
              <span className="hidden sm:inline">Receita Saúde</span>
            </Link>
            <Link
              to="/financeiro/$mes"
              params={{ mes: anterior }}
              aria-label={`Mês anterior: ${nomeDoMes(anterior)}`}
              title={maiuscula(nomeDoMes(anterior))}
              className={setaMes}
            >
              <ChevronLeft size={18} aria-hidden />
            </Link>
            {temSeguinte ? (
              <Link
                to="/financeiro/$mes"
                params={{ mes: seguinte }}
                aria-label={`Próximo mês: ${nomeDoMes(seguinte)}`}
                title={maiuscula(nomeDoMes(seguinte))}
                className={setaMes}
              >
                <ChevronRight size={18} aria-hidden />
              </Link>
            ) : (
              <span aria-hidden className={`${setaMes} opacity-40`}>
                <ChevronRight size={18} />
              </span>
            )}
          </>
        }
      />
      <div className="flex flex-col gap-4 px-4 pt-4 pb-24 lg:px-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Numero rotulo="Sessões" valor={String(linhas.length)} />
          <Numero rotulo="Faturado" valor={formatarReais(faturado)} />
          <Numero rotulo="Recebido" valor={formatarReais(recebido)} />
          <Numero
            rotulo="A receber"
            valor={formatarReais(aReceber)}
            perigo={aReceber > 0}
            detalhe={
              devedores.length
                ? `${devedores.length} ${devedores.length === 1 ? 'paciente' : 'pacientes'}`
                : 'Tudo pago'
            }
          />
        </div>

        <section aria-labelledby="devendo-mes" className={`${caixa} p-4 md:p-5`}>
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="devendo-mes" className="m-0 text-base font-semibold">
              Quem está devendo {soMes} ({devedores.length})
            </h2>
            <Info rotulo="Sobre quem está devendo">
              Só as sessões deste mês que aconteceram (ou foram faltas cobradas) e não foram pagas.
              "Cobrar" abre o WhatsApp (ou o e-mail) com o valor e as datas; nada é enviado sem você
              conferir. "Criar campanha" monta uma campanha só com quem deve este mês: quem pagar
              sai da lista sozinho. Pacientes de alta não entram nas campanhas; cobre-os pelo botão
              Cobrar.
            </Info>
            <span className="flex-1" />
            <Botao
              variante="primaria"
              disabled={!devedores.length}
              onClick={() => void navegar({ to: '/campanhas', search: { cobrar: mes } })}
            >
              <Megaphone size={16} aria-hidden />
              Criar campanha
            </Botao>
          </div>
          {devedores.length === 0 ? (
            <p className="m-0 mt-3 text-sm text-texto-suave">Ninguém devendo {soMes}.</p>
          ) : (
            <ul aria-label={`Devendo ${soMes}`} className="-mx-4 m-0 mt-3 list-none p-0">
              {devedores.map((d) => {
                const texto = mensagemCobranca(d.paciente.nome, d.sessoes);
                return (
                  <li
                    key={d.paciente.id}
                    className="flex flex-col gap-2 border-t border-borda-suave px-4 py-2.5 sm:flex-row sm:items-center sm:gap-3"
                  >
                    <div className="flex min-w-0 flex-1 items-baseline justify-between gap-3">
                      <div className="flex min-w-0 flex-col">
                        <Link
                          to="/pacientes/$id"
                          params={{ id: d.paciente.id }}
                          search={{ secao: 'financeiro' }}
                          className="truncate text-sm font-semibold text-texto no-underline hover:text-primaria"
                        >
                          {d.paciente.nome}
                        </Link>
                        <span className="text-xs text-texto-suave tabular-nums">
                          {d.sessoes.length} {d.sessoes.length === 1 ? 'sessão' : 'sessões'} ·{' '}
                          {d.sessoes.map((s) => dataCurta(s.data)).join(', ')}
                          {d.paciente.status === 'alta' ? ' · de alta' : ''}
                        </span>
                      </div>
                      <span className="shrink-0 text-sm font-bold whitespace-nowrap text-perigo tabular-nums">
                        {formatarReais(d.centavos)}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {texto && d.paciente.celular ? (
                        <a
                          href={linkWhatsApp(d.paciente.celular, texto)}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Cobrar ${d.paciente.nome} no WhatsApp`}
                          className={estiloBotao({ tamanho: 'pequeno' })}
                        >
                          <MessageCircle size={14} aria-hidden />
                          Cobrar
                        </a>
                      ) : texto && d.paciente.email ? (
                        <a
                          href={linkEmail(
                            d.paciente.email,
                            `Pagamento das sessões de ${soMes}`,
                            texto,
                          )}
                          aria-label={`Cobrar ${d.paciente.nome} por e-mail`}
                          className={estiloBotao({ tamanho: 'pequeno' })}
                        >
                          <Mail size={14} aria-hidden />
                          Cobrar
                        </a>
                      ) : (
                        <Link
                          to="/pacientes/$id/editar"
                          params={{ id: d.paciente.id }}
                          className="flex h-8 items-center text-xs text-primaria"
                        >
                          Cadastrar celular para cobrar
                        </Link>
                      )}
                      <BotaoPix pix={pix} centavos={d.centavos} nome={d.paciente.nome} />
                      <Botao
                        tamanho="pequeno"
                        disabled={gravando}
                        aria-label={`Marcar as sessões de ${soMes} de ${d.paciente.nome} como pagas`}
                        onClick={() =>
                          void marcarPagas(
                            d.sessoes.map((s) => s.id),
                            true,
                          )
                        }
                      >
                        <Check size={14} aria-hidden />
                        Pagou
                      </Botao>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby="sessoes-mes" className={caixa}>
          <div className="flex flex-wrap items-center gap-2 px-4 pt-4">
            <h2 id="sessoes-mes" className="m-0 mr-2 text-base font-semibold">
              Sessões de {soMes}
            </h2>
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
          </div>
          {visiveis.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-texto-suave">
              {filtro === 'a_receber' ? 'Nada a receber neste mês.' : 'Nenhuma sessão.'}
            </p>
          ) : (
            <>
              <label className="mx-4 mt-3 flex w-fit items-center gap-2 text-xs text-texto-suave">
                <input
                  type="checkbox"
                  className="size-4 accent-primaria"
                  checked={todasMarcadas}
                  onChange={() =>
                    setMarcadas(
                      todasMarcadas ? new Set() : new Set(visiveis.map((l) => l.sessao.id)),
                    )
                  }
                />
                Marcar todas
              </label>
              <ul aria-label={`Sessões de ${soMes}`} className="m-0 mt-2 list-none p-0 pb-2">
                {visiveis.map(({ sessao: s, paciente: p }) => {
                  const sit = PAGAMENTO[situacaoFinanceira(s)];
                  const data = s.data ? dataComDia(s.data) : 'Sem data';
                  const quando = `${data}${s.hora_inicio ? ` · ${s.hora_inicio.slice(0, 5)}` : ''}`;
                  return (
                    <li
                      key={s.id}
                      className={`flex items-center gap-3 border-t border-borda-suave px-4 py-2 ${marcadas.has(s.id) ? 'bg-superficie' : ''}`}
                    >
                      <input
                        type="checkbox"
                        className="size-4 shrink-0 accent-primaria"
                        aria-label={`Marcar ${p.nome}, ${data}`}
                        checked={marcadas.has(s.id)}
                        onChange={() => alternar(s.id)}
                      />
                      <div className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-baseline sm:gap-3">
                        <Link
                          to="/pacientes/$id"
                          params={{ id: p.id }}
                          search={{ secao: 'financeiro' }}
                          className="truncate text-sm font-semibold text-texto no-underline hover:text-primaria sm:w-64 sm:shrink-0"
                        >
                          {p.nome}
                        </Link>
                        <span className="text-xs text-texto-suave tabular-nums sm:text-sm">
                          {quando}
                          {s.presenca ? ` · ${NOME_PRESENCA[s.presenca]}` : ''}
                        </span>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
                        <span className="text-sm tabular-nums">
                          {s.valor_centavos === null ? '–' : formatarReais(s.valor_centavos)}
                        </span>
                        <button
                          type="button"
                          disabled={gravando || !!s.pacote_id}
                          aria-label={`Pagamento de ${p.nome}, ${data}: ${sit.texto.toLowerCase()}. ${s.pacote_id ? 'O pagamento é pelas parcelas do pacote' : s.paga ? 'Marcar como não paga' : 'Marcar como paga'}`}
                          title={s.paga ? 'Marcar como não paga' : 'Marcar como paga'}
                          onClick={() => void marcarPagas([s.id], !s.paga)}
                          className={`h-8 w-26 cursor-pointer rounded-ui px-2 text-center text-xs font-semibold whitespace-nowrap disabled:cursor-not-allowed ${sit.classe}`}
                        >
                          {sit.texto}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>

        {parcelas.length > 0 && (
          <section aria-labelledby="parcelas-mes" className={caixa}>
            <div className="flex items-center gap-2 px-4 pt-4">
              <h2 id="parcelas-mes" className="m-0 text-base font-semibold">
                Parcelas de pacotes ({parcelas.length})
              </h2>
              <Info rotulo="Sobre as parcelas">
                O dinheiro de um pacote ou mensalidade entra pelas parcelas, na data de vencimento.
                As sessões do pacote aparecem como "No pacote" e não somam de novo.
              </Info>
            </div>
            <ul aria-label={`Parcelas de ${soMes}`} className="m-0 mt-2 list-none p-0 pb-2">
              {parcelas.map(({ parcela: x, paciente: p }) => {
                const vencida = !x.paga && x.vencimento <= hoje;
                const sit = x.paga
                  ? PAGAMENTO.recebido
                  : vencida
                    ? PAGAMENTO.a_receber
                    : { texto: 'A vencer', classe: 'bg-superficie text-texto-suave' };
                return (
                  <li
                    key={x.id}
                    className="flex items-center gap-3 border-t border-borda-suave px-4 py-2"
                  >
                    <div className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-baseline sm:gap-3">
                      <Link
                        to="/pacientes/$id"
                        params={{ id: p.id }}
                        search={{ secao: 'financeiro' }}
                        className="truncate text-sm font-semibold text-texto no-underline hover:text-primaria sm:w-64 sm:shrink-0"
                      >
                        {p.nome}
                      </Link>
                      <span className="text-xs text-texto-suave tabular-nums sm:text-sm">
                        {x.pacote_nome} · parcela {x.numero} de {x.de} · vence{' '}
                        {dataCurta(x.vencimento)}
                      </span>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
                      <span className="text-sm tabular-nums">
                        {formatarReais(x.valor_centavos)}
                      </span>
                      <button
                        type="button"
                        disabled={gravando}
                        aria-label={`Parcela ${x.numero} de ${p.nome}: ${sit.texto.toLowerCase()}. ${x.paga ? 'Marcar como não paga' : 'Marcar como paga'}`}
                        onClick={() => void marcarParcelas([x.id], !x.paga)}
                        className={`h-8 w-26 cursor-pointer rounded-ui px-2 text-center text-xs font-semibold whitespace-nowrap disabled:cursor-not-allowed ${sit.classe}`}
                      >
                        {sit.texto}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {selecionadas.length > 0 && (
          <div
            role="toolbar"
            aria-label="Sessões escolhidas"
            className="sticky bottom-[calc(var(--barra-baixo)+0.75rem)] z-10 flex flex-wrap items-center gap-2 rounded-2xl border border-borda bg-superficie-elevada px-4 py-3 shadow-ui"
          >
            <span className="mr-auto text-sm font-semibold tabular-nums">
              {selecionadas.length}{' '}
              {selecionadas.length === 1 ? 'sessão escolhida' : 'sessões escolhidas'} ·{' '}
              {formatarReais(totalMarcado)}
            </span>
            <Botao
              variante="primaria"
              disabled={gravando}
              onClick={() =>
                void marcarPagas([...marcadas], true).then(() => setMarcadas(new Set()))
              }
            >
              <Check size={16} aria-hidden />
              Marcar como pagas
            </Botao>
            <Botao
              disabled={gravando}
              onClick={() =>
                void marcarPagas([...marcadas], false).then(() => setMarcadas(new Set()))
              }
            >
              Não pagas
            </Botao>
            <Botao variante="fantasma" onClick={() => setMarcadas(new Set())}>
              Limpar
            </Botao>
          </div>
        )}
      </div>
    </>
  );
}

function Numero({
  rotulo,
  valor,
  detalhe,
  perigo = false,
}: {
  rotulo: string;
  valor: string;
  detalhe?: string;
  perigo?: boolean;
}) {
  return (
    <section
      aria-label={rotulo}
      className="flex flex-col gap-0.5 rounded-2xl border border-borda bg-superficie-elevada p-4"
    >
      <span className="text-xs text-texto-suave">{rotulo}</span>
      <span className={`text-xl font-bold tabular-nums ${perigo ? 'text-perigo' : ''}`}>
        {valor}
      </span>
      {detalhe && <span className="text-xs text-texto-suave">{detalhe}</span>}
    </section>
  );
}
