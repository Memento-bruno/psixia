// Recibos e notas do mês (grupo fiscal, 06/11), aberto pelo Financeiro:
// - Receita Saúde (quem atende como pessoa física): o arquivo de importação em lote do Carnê-Leão
//   Web, um recibo por pagamento, com a conferência do que falta corrigir antes e a marca de
//   "lançado" em cada pagamento. O formato do arquivo está em @psixia/core › receitaSaude.
// - NFS-e (quem atende como PJ): os dados de cada pagamento prontos para copiar no Emissor Nacional
//   gratuito. Nada é enviado pelo Psixia: ela confere e emite no site do governo.
import {
  arquivosReceitaSaude,
  dataBr,
  formatarReais,
  hojeLocal,
  prazoCancelamento,
  prazoRetroativo,
} from '@psixia/core';
import { Botao, estiloBotao, Info, Segmentado } from '@psixia/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { nomeDoMes } from '../app/campanhas';
import {
  CODIGO_SERVICO_SUGERIDO,
  conferirReceitaSaude,
  dadosNfse,
  EMISSOR_NACIONAL,
  type Pagamento,
  pagamentosDoMes,
  reciboDe,
} from '../app/fiscal';
import { useSessao } from '../app/sessao';
import { pedir } from '../banco/cliente';
import type { DadosProfissional } from '../banco/profissional';
import { entregar } from '../documentos/emitir';
import { BotaoCopiar } from './Copiar';
import { CabecalhoInterno, Carregando } from './comum';

export type AbaFiscal = 'receita' | 'nfse';

const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function somarMes(mes: string, n: number): string {
  const d = new Date(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const caixa = 'rounded-2xl border border-borda bg-superficie-elevada';

export function TelaRecibosFiscais({ mes: mesPedido, aba }: { mes?: string; aba: AbaFiscal }) {
  const app = useSessao();
  const navegar = useNavigate();
  const hoje = hojeLocal();
  // Sem mês escolhido, o mês passado: é o que se lança no começo de cada mês.
  const mes = mesPedido ?? somarMes(hoje.slice(0, 7), -1);
  const [profissional, setProfissional] = useState<DadosProfissional | null>();
  useEffect(() => {
    void pedir('obterProfissional', {}).then(setProfissional);
  }, []);
  const pagamentos = useMemo(() => pagamentosDoMes(app.pacientes, mes), [app.pacientes, mes]);
  const nome = nomeDoMes(mes);
  const anterior = somarMes(mes, -1);
  const seguinte = somarMes(mes, 1);
  const temSeguinte = seguinte <= hoje.slice(0, 7);
  const setaMes = estiloBotao({ tamanho: 'medio', icone: true });
  const total = pagamentos.reduce((t, p) => t + p.valorCentavos, 0);

  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Financeiro', link: { to: '/financeiro' } }}
        titulo="Receita Saúde e NFS-e"
        subtitulo={`${maiuscula(nome)} · ${pagamentos.length} ${pagamentos.length === 1 ? 'pagamento' : 'pagamentos'} · ${formatarReais(total)}`}
        info="Um recibo por pagamento: as sessões de um paciente pagas no mesmo dia, ou uma parcela de pacote. A data é a do pagamento (a que fica gravada ao marcar paga). Valores e códigos são uma ajuda para preencher: confira com seu contador."
        acao={
          <>
            <Link
              to="/financeiro/recibos"
              search={{ mes: anterior, aba }}
              aria-label={`Mês anterior: ${nomeDoMes(anterior)}`}
              title={maiuscula(nomeDoMes(anterior))}
              className={setaMes}
            >
              <ChevronLeft size={18} aria-hidden />
            </Link>
            {temSeguinte ? (
              <Link
                to="/financeiro/recibos"
                search={{ mes: seguinte, aba }}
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
      >
        <div className="w-full sm:w-96">
          <Segmentado<AbaFiscal>
            rotulo="Tipo de documento"
            valor={aba}
            aoMudar={(a) =>
              void navegar({ to: '/financeiro/recibos', search: { mes, aba: a }, replace: true })
            }
            opcoes={[
              { valor: 'receita', rotulo: 'Receita Saúde (PF)' },
              { valor: 'nfse', rotulo: 'NFS-e (PJ)' },
            ]}
          />
        </div>
      </CabecalhoInterno>
      {profissional === undefined ? (
        <Carregando />
      ) : aba === 'receita' ? (
        <ReceitaSaude
          key={mes}
          mes={mes}
          nome={nome}
          hoje={hoje}
          pagamentos={pagamentos}
          profissional={profissional}
          recarregar={app.recarregar}
        />
      ) : (
        <Nfse key={mes} nome={nome} pagamentos={pagamentos} />
      )}
    </>
  );
}

// ─── Receita Saúde ────────────────────────────────────────────────────────────────────────────

function ReceitaSaude({
  mes,
  nome,
  hoje,
  pagamentos,
  profissional,
  recarregar,
}: {
  mes: string;
  nome: string;
  hoje: string;
  pagamentos: Pagamento[];
  profissional: DadosProfissional | null;
  recarregar: () => Promise<void>;
}) {
  const [gravando, setGravando] = useState(false);
  const [baixados, setBaixados] = useState<Pagamento[] | null>(null);
  const prof = { cpf: profissional?.cpf ?? null, crp: profissional?.crp ?? null };
  const conferencia = conferirReceitaSaude(pagamentos, prof);
  const problemas = new Map(conferencia.pagamentos.map((l) => [l.pagamento.chave, l.problemas]));
  const naoLancados = pagamentos.filter((p) => !p.lancadoEm);
  const prontos = naoLancados.filter((p) => !problemas.get(p.chave)?.length);
  const comProblema = conferencia.pagamentos.filter((l) => l.problemas.length > 0);
  const podeBaixar = conferencia.profissional.length === 0 && prontos.length > 0;
  const prazo = prazoRetroativo(`${mes}-01`);
  const prazoPassou = hoje > prazo;

  async function gravar(acao: () => Promise<unknown>) {
    setGravando(true);
    try {
      await acao();
      await recarregar();
    } finally {
      setGravando(false);
    }
  }

  async function baixar() {
    const arquivos = arquivosReceitaSaude(prontos.map(reciboDe), prof);
    for (const [i, conteudo] of arquivos.entries()) {
      const parte = arquivos.length > 1 ? `-parte${i + 1}` : '';
      await entregar(
        new File([conteudo], `receita-saude-${mes}${parte}.csv`, { type: 'text/csv' }),
      );
    }
    setBaixados(prontos);
  }

  const lancar = (lista: readonly Pagamento[], em: string | null) =>
    gravar(() =>
      pedir('marcarLancadoReceitaSaude', {
        ids: {
          sessoes: lista.flatMap((p) => p.ids.sessoes),
          parcelas: lista.flatMap((p) => p.ids.parcelas),
        },
        em,
      }),
    );

  return (
    <div className="flex flex-col gap-4 px-4 pt-4 pb-10 lg:px-6">
      <section aria-labelledby="arquivo-receita" className={`${caixa} flex flex-col gap-3 p-4`}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="arquivo-receita" className="m-0 text-base font-semibold">
            Arquivo para o Receita Saúde
          </h2>
          <Info rotulo="Como funciona o Receita Saúde">
            Quem atende como pessoa física emite o recibo de cada pagamento no Receita Saúde. Em vez
            de digitar um por um, baixe o arquivo e importe no Carnê-Leão Web (importação de recibos
            em lote do Receita Saúde): cada linha vira um recibo. Cabem até 1.000 por arquivo; acima
            disso o Psixia separa em vários. Os recibos de {nome.split(' de ')[1]} podem ser
            emitidos até {dataBr(prazo)} (último dia de fevereiro do ano seguinte). Um recibo
            emitido por engano pode ser cancelado em até 10 dias. Depois de importar, marque os
            pagamentos como lançados para não mandar de novo. Layout conforme o manual do Receita
            Saúde v2.1 (perguntas 24 e 25); confira com seu contador.
          </Info>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Numero rotulo="Pagamentos no mês" valor={String(pagamentos.length)} />
          <Numero rotulo="Prontos para o arquivo" valor={String(prontos.length)} />
          <Numero
            rotulo="Falta corrigir"
            valor={String(comProblema.length)}
            perigo={comProblema.length > 0}
          />
          <Numero rotulo="Já lançados" valor={String(pagamentos.length - naoLancados.length)} />
        </div>
        {prazoPassou && naoLancados.length > 0 && (
          <p className="m-0 flex items-center gap-2 rounded-ui bg-perigo-fundo px-3 py-2 text-xs text-perigo">
            <AlertTriangle size={14} aria-hidden className="shrink-0" />O prazo para emitir os
            recibos deste mês terminou em {dataBr(prazo)}. Fale com seu contador.
          </p>
        )}
        {conferencia.profissional.length > 0 && (
          <div
            role="alert"
            className="flex flex-col gap-1 rounded-ui bg-aviso-fundo px-3 py-2 text-xs text-aviso"
          >
            {conferencia.profissional.map((p) => (
              <span key={p} className="flex items-center gap-2">
                <AlertTriangle size={14} aria-hidden className="shrink-0" />
                {p}
              </span>
            ))}
            <Link to="/configuracoes/profissional" className="font-semibold text-aviso">
              Abrir Dados profissionais
            </Link>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Botao variante="primaria" disabled={!podeBaixar} onClick={() => void baixar()}>
            <Download size={16} aria-hidden />
            Baixar arquivo ({prontos.length})
          </Botao>
          {baixados && baixados.length > 0 && (
            <Botao
              variante="sucesso"
              disabled={gravando}
              onClick={() => void lancar(baixados, hoje).then(() => setBaixados(null))}
            >
              <CheckCircle2 size={16} aria-hidden />
              Importei: marcar {baixados.length} como lançados
            </Botao>
          )}
          {!podeBaixar && conferencia.profissional.length === 0 && (
            <span className="text-xs text-texto-suave">
              {pagamentos.length === 0
                ? 'Nenhum pagamento neste mês.'
                : prontos.length === 0 && comProblema.length === 0
                  ? 'Todos os pagamentos deste mês já foram lançados.'
                  : 'Corrija os pagamentos abaixo para entrarem no arquivo.'}
            </span>
          )}
        </div>
      </section>

      {comProblema.length > 0 && (
        <section aria-labelledby="corrigir" className={`${caixa} p-4`}>
          <div className="flex items-center gap-2">
            <h2 id="corrigir" className="m-0 text-base font-semibold">
              O que falta corrigir ({comProblema.length})
            </h2>
            <Info rotulo="Sobre o que falta corrigir">
              Sem o CPF do paciente o recibo não pode ser emitido. Quando outra pessoa paga (o
              responsável de uma criança, por exemplo), preencha "Quem paga" no cadastro do
              paciente: ela sai como pagadora.
            </Info>
          </div>
          <ul className="-mx-4 m-0 mt-3 list-none p-0">
            {comProblema.map(({ pagamento: p, problemas: lista }) => (
              <li
                key={p.chave}
                className="flex flex-col gap-1 border-t border-borda-suave px-4 py-2.5 sm:flex-row sm:items-center sm:gap-3"
              >
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-semibold">{p.paciente.nome}</span>
                  <span className="text-xs text-perigo">{lista.join(' ')}</span>
                </div>
                <Link
                  to="/pacientes/$id/editar"
                  params={{ id: p.paciente.id }}
                  className={estiloBotao({ tamanho: 'pequeno' })}
                >
                  Corrigir cadastro
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="pagamentos-mes" className={caixa}>
        <div className="flex items-center gap-2 px-4 pt-4">
          <h2 id="pagamentos-mes" className="m-0 text-base font-semibold">
            Pagamentos de {nome.split(' de ')[0]}
          </h2>
          <Info rotulo="Sobre a data do pagamento">
            A data do recibo é o dia em que o dinheiro entrou. Ela é gravada ao marcar a sessão como
            paga e pode ser corrigida aqui. Pagamentos marcados antes dessa data existir usam o dia
            da sessão (aparece "data da sessão").
          </Info>
        </div>
        {pagamentos.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-texto-suave">
            Nenhum pagamento neste mês.
          </p>
        ) : (
          <ul aria-label={`Pagamentos de ${nome}`} className="m-0 mt-2 list-none p-0 pb-2">
            {pagamentos.map((p) => (
              <LinhaPagamento
                key={p.chave}
                p={p}
                hoje={hoje}
                problemas={problemas.get(p.chave) ?? []}
                gravando={gravando}
                gravar={gravar}
                lancar={lancar}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function LinhaPagamento({
  p,
  hoje,
  problemas,
  gravando,
  gravar,
  lancar,
}: {
  p: Pagamento;
  hoje: string;
  problemas: string[];
  gravando: boolean;
  gravar: (acao: () => Promise<unknown>) => Promise<void>;
  lancar: (lista: readonly Pagamento[], em: string | null) => Promise<void>;
}) {
  const podeCancelar = p.lancadoEm ? hoje <= prazoCancelamento(p.lancadoEm) : false;
  return (
    <li className="flex flex-col gap-2 border-t border-borda-suave px-4 py-2.5 sm:flex-row sm:items-center sm:gap-3">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-semibold">{p.paciente.nome}</span>
        <span className="text-xs text-texto-suave">
          {p.descricao}
          {problemas.length > 0 && <span className="text-perigo"> · {problemas.join(' ')}</span>}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 text-xs text-texto-suave">
          <span className="sr-only">Data do pagamento de {p.paciente.nome}</span>
          <input
            type="date"
            value={p.data}
            max={hoje}
            disabled={gravando}
            onChange={(e) => {
              const data = e.target.value;
              if (data) void gravar(() => pedir('definirDataPagamento', { ids: p.ids, data }));
            }}
            className="h-8 rounded-ui border border-borda bg-superficie px-1.5 text-xs tabular-nums"
          />
          {p.dataDaSessao && <span title="Pagamento sem data gravada">data da sessão</span>}
        </label>
        <span className="w-24 text-right text-sm font-semibold tabular-nums">
          {formatarReais(p.valorCentavos)}
        </span>
        <label
          className={`flex h-8 items-center gap-1.5 rounded-ui px-2 text-xs font-semibold ${p.lancadoEm ? 'bg-sucesso-fundo text-sucesso' : 'bg-superficie text-texto-suave'}`}
          title={
            p.lancadoEm
              ? `Lançado em ${dataBr(p.lancadoEm)}${podeCancelar ? `; dá para cancelar no Receita Saúde até ${dataBr(prazoCancelamento(p.lancadoEm))}` : ''}`
              : 'Marque depois de emitir o recibo no Receita Saúde'
          }
        >
          <input
            type="checkbox"
            className="size-4 accent-primaria"
            checked={!!p.lancadoEm}
            disabled={gravando}
            aria-label={`Lançado no Receita Saúde: ${p.paciente.nome}, ${dataBr(p.data)}`}
            onChange={(e) => void lancar([p], e.target.checked ? hoje : null)}
          />
          {p.lancadoEm ? `Lançado ${dataBr(p.lancadoEm).slice(0, 5)}` : 'Lançado'}
        </label>
      </div>
    </li>
  );
}

// ─── NFS-e ────────────────────────────────────────────────────────────────────────────────────

function Nfse({ nome, pagamentos }: { nome: string; pagamentos: Pagamento[] }) {
  const [aberto, setAberto] = useState<string | null>(pagamentos[0]?.chave ?? null);
  const total = pagamentos.reduce((t, p) => t + p.valorCentavos, 0);
  const resumoMes = `Atendimentos psicológicos em ${nome}: ${pagamentos.length} ${pagamentos.length === 1 ? 'pagamento' : 'pagamentos'}, total ${formatarReais(total)}.`;
  return (
    <div className="flex flex-col gap-4 px-4 pt-4 pb-10 lg:px-6">
      <section aria-labelledby="emissor" className={`${caixa} flex flex-col gap-3 p-4`}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="emissor" className="m-0 text-base font-semibold">
            Nota fiscal de serviço (NFS-e)
          </h2>
          <Info rotulo="Como emitir a NFS-e">
            Para quem atende como PJ. O Emissor Nacional da NFS-e é gratuito e é do governo: entre
            com a conta gov.br ou o certificado do CNPJ. Para cada pagamento, copie aqui o tomador,
            o CPF, o valor e a descrição. O código do serviço sugerido ({CODIGO_SERVICO_SUGERIDO})
            precisa ser confirmado com seu contador e a prefeitura. O Psixia não envia nada: você
            confere e emite no site.
          </Info>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={EMISSOR_NACIONAL}
            target="_blank"
            rel="noreferrer"
            className={estiloBotao({ variante: 'primaria' })}
          >
            <ExternalLink size={16} aria-hidden />
            Abrir o Emissor Nacional
          </a>
          <BotaoCopiar texto={resumoMes} rotulo="Copiar resumo do mês" tamanho="normal" />
        </div>
      </section>

      <section aria-labelledby="notas-mes" className={caixa}>
        <h2 id="notas-mes" className="m-0 px-4 pt-4 text-base font-semibold">
          Pagamentos de {nome.split(' de ')[0]} ({pagamentos.length})
        </h2>
        {pagamentos.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-texto-suave">
            Nenhum pagamento neste mês.
          </p>
        ) : (
          <ul className="m-0 mt-2 list-none p-0 pb-2">
            {pagamentos.map((p) => {
              const abrir = aberto === p.chave;
              return (
                <li key={p.chave} className="border-t border-borda-suave">
                  <button
                    type="button"
                    aria-expanded={abrir}
                    onClick={() => setAberto(abrir ? null : p.chave)}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-superficie"
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-semibold">{p.paciente.nome}</span>
                      <span className="text-xs text-texto-suave tabular-nums">
                        {dataBr(p.data)} · {p.descricao}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm font-semibold tabular-nums">
                      {formatarReais(p.valorCentavos)}
                    </span>
                    <ChevronRight
                      size={16}
                      aria-hidden
                      className={`shrink-0 text-texto-suave transition-transform ${abrir ? 'rotate-90' : ''}`}
                    />
                  </button>
                  {abrir && (
                    <dl className="m-0 grid grid-cols-1 gap-2 px-4 pb-3">
                      {dadosNfse(p).map((c) => (
                        <div
                          key={c.rotulo}
                          className="flex flex-col gap-1 rounded-ui bg-superficie px-3 py-2 sm:flex-row sm:items-center sm:gap-3"
                        >
                          <dt className="text-xs text-texto-suave sm:w-48 sm:shrink-0">
                            {c.rotulo}
                          </dt>
                          <dd className="m-0 min-w-0 flex-1 text-sm break-words">
                            {c.valor || <span className="text-perigo">Falta no cadastro</span>}
                          </dd>
                          <BotaoCopiar
                            texto={c.valor}
                            rotuloAcessivel={`Copiar ${c.rotulo.toLowerCase()} de ${p.paciente.nome}`}
                          />
                        </div>
                      ))}
                    </dl>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function Numero({
  rotulo,
  valor,
  perigo = false,
}: {
  rotulo: string;
  valor: string;
  perigo?: boolean;
}) {
  return (
    <div className="flex flex-col gap-0.5 rounded-ui bg-superficie px-3 py-2">
      <span className="text-xs text-texto-suave">{rotulo}</span>
      <span className={`text-lg font-bold tabular-nums ${perigo ? 'text-perigo' : ''}`}>
        {valor}
      </span>
    </div>
  );
}
