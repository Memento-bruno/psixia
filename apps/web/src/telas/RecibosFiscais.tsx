// Recibos e notas do mês (grupo fiscal, 06/11), aberto pelo Financeiro:
// - Receita Saúde (quem atende como pessoa física): o arquivo de importação em lote do Carnê-Leão
//   Web, um recibo por pagamento, com a conferência do que falta corrigir antes e a marca de
//   "lançado" em cada pagamento. O formato do arquivo está em @psixia/core › receitaSaude.
// - NFS-e (quem atende como PJ): os dados de cada pagamento prontos para copiar no Emissor Nacional
//   gratuito, o passo a passo da primeira vez e a marca "NFS-e emitida" com o número. Nada é
//   enviado pelo Psixia: ela confere e emite no site do governo.
import {
  arquivosReceitaSaude,
  dataBr,
  formatarReais,
  hojeLocal,
  prazoCancelamento,
  prazoRetroativo,
} from '@psixia/core';
import { Botao, CampoTexto, estiloBotao, Info, Segmentado } from '@psixia/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  ListChecks,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { nomeDoMes } from '../app/campanhas';
import {
  CODIGO_SERVICO_SUGERIDO,
  conferirReceitaSaude,
  contarNfse,
  dadosNfse,
  EMISSOR_NACIONAL,
  type FiltroNfse,
  filtrarNfse,
  type Pagamento,
  pagamentosDoMes,
  reciboDe,
  servicoFavoritoNfse,
  tomadoresNfse,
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
        <Nfse
          key={mes}
          nome={nome}
          hoje={hoje}
          pagamentos={pagamentos}
          recarregar={app.recarregar}
        />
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
    <div className="flex flex-col gap-4 px-4 pt-4 pb-8 lg:px-6">
      <section aria-labelledby="arquivo-receita" className={`${caixa} flex flex-col gap-3 p-4 md:p-5`}>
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
        <section aria-labelledby="corrigir" className={`${caixa} p-4 md:p-5`}>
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
// Grupo meet-nfse (06/11): o passo a passo da primeira vez (serviço favorito e tomadores), o filtro
// do que falta emitir no mês e a marca "NFS-e emitida" com o número, guardada no banco e
// sincronizada. A nota é emitida no Emissor Nacional: o Psixia não emite (precisaria do
// certificado digital num servidor).

const CHAVE_PRIMEIRA_VEZ = 'psixia.nfse.primeiraVezFeita';

function lerPrimeiraVezFeita(): boolean {
  try {
    return localStorage.getItem(CHAVE_PRIMEIRA_VEZ) === '1';
  } catch {
    return false;
  }
}

function Nfse({
  nome,
  hoje,
  pagamentos,
  recarregar,
}: {
  nome: string;
  hoje: string;
  pagamentos: Pagamento[];
  recarregar: () => Promise<void>;
}) {
  const contagem = contarNfse(pagamentos);
  const [filtro, setFiltro] = useState<FiltroNfse>(contagem.falta > 0 ? 'falta' : 'todas');
  const lista = filtrarNfse(pagamentos, filtro);
  const [aberto, setAberto] = useState<string | null>(lista[0]?.chave ?? null);
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const total = pagamentos.reduce((t, p) => t + p.valorCentavos, 0);
  const resumoMes = `Atendimentos psicológicos em ${nome}: ${pagamentos.length} ${pagamentos.length === 1 ? 'pagamento' : 'pagamentos'}, total ${formatarReais(total)}.`;
  const mesCurto = nome.split(' de ')[0];

  async function marcar(p: Pagamento, numero: string | null) {
    setGravando(true);
    setErro(null);
    try {
      await pedir('marcarNfseEmitida', { ids: p.ids, numero, em: hoje });
      await recarregar();
      // No filtro "falta emitir", a nota marcada sai da lista: abre a próxima.
      if (numero && filtro === 'falta') {
        const i = lista.findIndex((x) => x.chave === p.chave);
        setAberto(lista[i + 1]?.chave ?? null);
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não deu para gravar.');
    } finally {
      setGravando(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 px-4 pt-4 pb-8 lg:px-6">
      <section aria-labelledby="emissor" className={`${caixa} flex flex-col gap-3 p-4 md:p-5`}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="emissor" className="m-0 text-base font-semibold">
            Nota fiscal de serviço (NFS-e)
          </h2>
          <Info rotulo="Como emitir a NFS-e">
            Para quem atende como PJ. O Emissor Nacional da NFS-e é gratuito e é do governo: entre
            com a conta gov.br ou o certificado do CNPJ. Para cada pagamento, copie aqui o tomador,
            o CPF, o valor e a descrição. O código do serviço sugerido ({CODIGO_SERVICO_SUGERIDO})
            precisa ser confirmado com seu contador e a prefeitura. O Psixia não envia nada: você
            confere e emite no site. Depois, marque a nota como emitida com o número dela: a marca
            vale nos seus outros aparelhos.
          </Info>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Numero rotulo="Pagamentos no mês" valor={String(contagem.total)} />
          <Numero
            rotulo="Falta emitir"
            valor={String(contagem.falta)}
            perigo={contagem.falta > 0}
          />
          <Numero rotulo="Emitidas" valor={String(contagem.emitidas)} />
          <Numero rotulo="Valor a emitir" valor={formatarReais(contagem.faltaCentavos)} />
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

      <PrimeiraVezNfse pagamentos={pagamentos} />

      <section aria-labelledby="notas-mes" className={caixa}>
        <div className="flex flex-col gap-3 px-4 pt-4 sm:flex-row sm:items-center">
          <h2 id="notas-mes" className="m-0 flex-1 text-base font-semibold">
            Pagamentos de {mesCurto}
          </h2>
          <div className="w-full sm:w-96">
            <Segmentado<FiltroNfse>
              rotulo="Mostrar"
              valor={filtro}
              aoMudar={(f) => {
                setFiltro(f);
                setAberto(filtrarNfse(pagamentos, f)[0]?.chave ?? null);
              }}
              opcoes={[
                { valor: 'falta', rotulo: 'Falta emitir', contagem: contagem.falta },
                { valor: 'emitidas', rotulo: 'Emitidas', contagem: contagem.emitidas },
                { valor: 'todas', rotulo: 'Todas', contagem: contagem.total },
              ]}
            />
          </div>
        </div>
        {erro && (
          <p
            role="alert"
            className="m-0 mx-4 mt-3 rounded-ui bg-perigo-fundo px-3 py-2 text-xs text-perigo"
          >
            {erro}
          </p>
        )}
        {lista.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-texto-suave">
            {pagamentos.length === 0
              ? 'Nenhum pagamento neste mês.'
              : filtro === 'falta'
                ? `Todas as notas de ${mesCurto} estão marcadas como emitidas.`
                : 'Nenhuma nota marcada como emitida neste mês.'}
          </p>
        ) : (
          <ul aria-label={`Notas de ${nome}`} className="m-0 mt-3 list-none p-0 pb-2">
            {lista.map((p) => (
              <LinhaNfse
                key={p.chave}
                p={p}
                aberto={aberto === p.chave}
                alternar={() => setAberto(aberto === p.chave ? null : p.chave)}
                gravando={gravando}
                marcar={marcar}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function LinhaNfse({
  p,
  aberto,
  alternar,
  gravando,
  marcar,
}: {
  p: Pagamento;
  aberto: boolean;
  alternar: () => void;
  gravando: boolean;
  marcar: (p: Pagamento, numero: string | null) => Promise<void>;
}) {
  const [numero, setNumero] = useState('');
  return (
    <li className="border-t border-borda-suave">
      <button
        type="button"
        aria-expanded={aberto}
        onClick={alternar}
        className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-superficie"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-semibold">{p.paciente.nome}</span>
          <span className="text-xs text-texto-suave tabular-nums">
            {dataBr(p.data)} · {p.descricao}
          </span>
          {p.nfse && (
            <span className="mt-0.5 inline-flex w-fit items-center gap-1 rounded-full bg-sucesso-fundo px-2 py-px text-[11px] font-semibold text-sucesso">
              <CheckCircle2 size={12} aria-hidden />
              NFS-e nº {p.nfse.numero}
            </span>
          )}
        </span>
        <span className="shrink-0 text-sm font-semibold tabular-nums">
          {formatarReais(p.valorCentavos)}
        </span>
        <ChevronRight
          size={16}
          aria-hidden
          className={`shrink-0 text-texto-suave transition-transform ${aberto ? 'rotate-90' : ''}`}
        />
      </button>
      {aberto && (
        <div className="flex flex-col gap-2 px-4 pb-3">
          <dl className="m-0 grid grid-cols-1 gap-2">
            {dadosNfse(p).map((c) => (
              <div
                key={c.rotulo}
                className="flex flex-col gap-1 rounded-ui bg-superficie px-3 py-2 sm:flex-row sm:items-center sm:gap-3"
              >
                <dt className="text-xs text-texto-suave sm:w-48 sm:shrink-0">{c.rotulo}</dt>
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
          {p.nfse ? (
            <div className="flex flex-wrap items-center gap-2 rounded-ui bg-sucesso-fundo px-3 py-2 text-sm text-sucesso">
              <CheckCircle2 size={16} aria-hidden className="shrink-0" />
              <span className="min-w-0 flex-1">
                NFS-e nº {p.nfse.numero} emitida
                {p.nfse.em ? ` (marcada em ${dataBr(p.nfse.em)})` : ''}.
              </span>
              <Botao
                variante="fantasma"
                tamanho="pequeno"
                disabled={gravando}
                onClick={() => void marcar(p, null)}
              >
                Desmarcar
              </Botao>
            </div>
          ) : (
            <form
              aria-label={`NFS-e de ${p.paciente.nome}`}
              className="flex flex-col gap-2 sm:flex-row sm:items-end"
              onSubmit={(e) => {
                e.preventDefault();
                if (numero.trim()) void marcar(p, numero);
              }}
            >
              <CampoTexto
                rotulo="Número da NFS-e"
                inputMode="numeric"
                autoComplete="off"
                value={numero}
                onChange={(e) => setNumero(e.target.value)}
                className="sm:w-56"
              />
              <Botao type="submit" variante="sucesso" disabled={gravando || !numero.trim()}>
                <CheckCircle2 size={16} aria-hidden />
                Marcar NFS-e emitida
              </Botao>
            </form>
          )}
        </div>
      )}
    </li>
  );
}

/** O passo a passo da primeira vez no Emissor Nacional: aberto até ela dizer que já fez. */
function PrimeiraVezNfse({ pagamentos }: { pagamentos: Pagamento[] }) {
  const [feita, setFeita] = useState(lerPrimeiraVezFeita);
  const [aberto, setAberto] = useState(!feita);
  const tomadores = tomadoresNfse(pagamentos);
  const marcarFeita = () => {
    setFeita(true);
    setAberto(false);
    try {
      localStorage.setItem(CHAVE_PRIMEIRA_VEZ, '1');
    } catch {}
  };
  const passo = 'flex flex-col gap-2 border-t border-borda-suave pt-3';
  const numeroPasso =
    'flex size-6 shrink-0 items-center justify-center rounded-full bg-info-fundo text-xs font-bold text-primaria';
  return (
    <section aria-labelledby="primeira-vez" className={caixa}>
      <button
        type="button"
        aria-expanded={aberto}
        onClick={() => setAberto((v) => !v)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left"
      >
        <ListChecks size={18} aria-hidden className="shrink-0 text-primaria" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span id="primeira-vez" className="text-base font-semibold">
            Primeira vez no Emissor Nacional
          </span>
          <span className="text-xs text-texto-suave">
            {feita
              ? 'Feito. Abra de novo para cadastrar um paciente novo.'
              : 'Uma vez só: depois cada nota leva poucos minutos.'}
          </span>
        </span>
        <ChevronRight
          size={16}
          aria-hidden
          className={`shrink-0 text-texto-suave transition-transform ${aberto ? 'rotate-90' : ''}`}
        />
      </button>
      {aberto && (
        <ol className="m-0 flex list-none flex-col gap-3 px-4 pb-4">
          <li className={passo}>
            <span className="flex items-center gap-2 text-sm font-semibold">
              <span className={numeroPasso}>1</span>
              Entre no Emissor Nacional
              <Info rotulo="Sobre a entrada no Emissor Nacional">
                Use a conta gov.br (nível prata ou ouro) ou o certificado digital do CNPJ. Na
                primeira entrada, o site pede para conferir os dados da empresa e do município. Se a
                sua prefeitura ainda não usa o Emissor Nacional, ela tem um emissor próprio:
                pergunte ao seu contador.
              </Info>
            </span>
            <a
              href={EMISSOR_NACIONAL}
              target="_blank"
              rel="noreferrer"
              className={`${estiloBotao()} w-fit`}
            >
              <ExternalLink size={16} aria-hidden />
              Entrar no site do Emissor
            </a>
          </li>
          <li className={passo}>
            <span className="flex items-center gap-2 text-sm font-semibold">
              <span className={numeroPasso}>2</span>
              Cadastre o serviço como favorito
              <Info rotulo="Sobre o serviço favorito">
                No Emissor Nacional, guarde o serviço como favorito: assim cada nota já vem com o
                código e a descrição, e só falta o tomador, o valor e a data. O código é uma
                sugestão: confira com seu contador e a prefeitura.
              </Info>
            </span>
            <dl className="m-0 grid grid-cols-1 gap-2">
              {servicoFavoritoNfse().map((c) => (
                <div
                  key={c.rotulo}
                  className="flex flex-col gap-1 rounded-ui bg-superficie px-3 py-2 sm:flex-row sm:items-center sm:gap-3"
                >
                  <dt className="text-xs text-texto-suave sm:w-48 sm:shrink-0">{c.rotulo}</dt>
                  <dd className="m-0 min-w-0 flex-1 text-sm break-words">{c.valor}</dd>
                  <BotaoCopiar
                    texto={c.valor}
                    rotuloAcessivel={`Copiar ${c.rotulo.toLowerCase()}`}
                  />
                </div>
              ))}
            </dl>
          </li>
          <li className={passo}>
            <span className="flex items-center gap-2 text-sm font-semibold">
              <span className={numeroPasso}>3</span>
              Cadastre os tomadores ({tomadores.length})
              <Info rotulo="Sobre os tomadores">
                O tomador é quem paga: o paciente ou, quando outra pessoa paga (o responsável de uma
                criança, por exemplo), essa pessoa. Cadastre cada um uma vez no Emissor Nacional;
                nas próximas notas é só escolher. A lista mostra quem pagou neste mês.
              </Info>
            </span>
            {tomadores.length === 0 ? (
              <p className="m-0 text-xs text-texto-suave">Nenhum pagamento neste mês.</p>
            ) : (
              <ul aria-label="Tomadores do mês" className="m-0 flex list-none flex-col gap-2 p-0">
                {tomadores.map((t) => (
                  <li
                    key={t.chave}
                    className="flex flex-col gap-2 rounded-ui bg-superficie px-3 py-2 sm:flex-row sm:items-center"
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-semibold">{t.nome || t.paciente}</span>
                      <span className="text-xs text-texto-suave tabular-nums">
                        {t.cpf || <span className="text-perigo">Sem CPF no cadastro</span>}
                        {t.nome !== t.paciente && ` · paga por ${t.paciente}`}
                      </span>
                    </span>
                    <span className="flex flex-wrap gap-2">
                      <BotaoCopiar
                        texto={t.nome}
                        rotulo="Nome"
                        rotuloAcessivel={`Copiar nome de ${t.nome || t.paciente}`}
                      />
                      <BotaoCopiar
                        texto={t.cpf}
                        rotulo="CPF"
                        rotuloAcessivel={`Copiar CPF de ${t.nome || t.paciente}`}
                      />
                      {t.email && (
                        <BotaoCopiar
                          texto={t.email}
                          rotulo="E-mail"
                          rotuloAcessivel={`Copiar e-mail de ${t.nome}`}
                        />
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </li>
          <li className={passo}>
            <span className="flex items-center gap-2 text-sm font-semibold">
              <span className={numeroPasso}>4</span>
              Emita uma nota por pagamento
            </span>
            <p className="m-0 text-sm text-texto-suave">
              Em cada pagamento abaixo, copie os campos para a nota nova e, depois de emitir, marque
              como emitida com o número.
            </p>
            {!feita && (
              <Botao variante="suave" className="w-fit" onClick={marcarFeita}>
                <CheckCircle2 size={16} aria-hidden />
                Já fiz o cadastro
              </Botao>
            )}
          </li>
        </ol>
      )}
    </section>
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
