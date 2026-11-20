// Configurações › Licença (13/11): situação da licença (teste grátis, paga ou grátis), os planos de
// 1, 2 e 3 anos pagos pelo Mercado Pago, e o aviso no alto do app quando o teste está acabando ou
// a licença venceu. Pagar abre a página do próprio Mercado Pago: o Psixia nunca vê o cartão.
import { Botao, estiloBotao } from '@psixia/ui';
import { Link, Navigate } from '@tanstack/react-router';
import { BadgeCheck, CreditCard, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  atualizarLicenca,
  atualizarSePreciso,
  COBRANCA_LIGADA,
  comprarLicenca,
  DIAS_DE_AVISO,
  dataLonga,
  diasRestantes,
  type EstadoLicenca,
  licencaVencida,
  MENSAGEM_VENCIDA,
  NOME_TIPO,
  reais,
  SEM_PRAZO,
  useLicenca,
  voltaDoPagamento,
} from '../app/licenca';
import { CabecalhoInterno, CorpoTela, SECAO } from './comum';

/** Liga a licença ao app aberto: confere ao abrir, ao voltar ao app e na volta do pagamento. */
export function useLicencaNoApp(): void {
  useEffect(() => {
    voltaDoPagamento();
    void atualizarLicenca();
    const aoVoltar = () => {
      if (document.visibilityState === 'visible') atualizarSePreciso();
    };
    document.addEventListener('visibilitychange', aoVoltar);
    return () => document.removeEventListener('visibilitychange', aoVoltar);
  }, []);
}

function frasePrazo(e: EstadoLicenca, agora = Date.now()): string {
  const l = e.licenca;
  if (!l) return '';
  if (l.ate >= SEM_PRAZO) return 'sem prazo para acabar';
  if (licencaVencida(agora, l)) return `venceu em ${dataLonga(l.ate)}`;
  const d = diasRestantes(l, agora);
  return `vale até ${dataLonga(l.ate)} (${d === 1 ? 'falta 1 dia' : `faltam ${d} dias`})`;
}

const EM_TESTES = true;
const PLANO_NOME = (anos: number) => (anos === 1 ? '1 ano' : `${anos} anos`);

function Planos({ estado }: { estado: EstadoLicenca }) {
  const [abrindo, setAbrindo] = useState<number | null>(null);
  const [erro, setErro] = useState<string>();
  const vencida = licencaVencida(Date.now(), estado.licenca);
  async function pagar(anos: number) {
    setAbrindo(anos);
    setErro(undefined);
    try {
      window.location.assign(await comprarLicenca(anos));
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
      setAbrindo(null);
    }
  }
  // Aplicativo em testes (19/11, Bruno): nenhum preço aparece. O código dos planos fica para depois.
  if (EM_TESTES) {
    return (
      <section className={SECAO}>
        <h2 className="m-0 text-sm font-semibold">Aplicativo em testes</h2>
        <p className="m-0 text-sm text-texto-suave">
          Estamos aprimorando o Psixia junto com quem atende. Aproveite todos os recursos.
        </p>
      </section>
    );
  }
  return (
    <section className={SECAO}>
      <h2 className="m-0 text-sm font-semibold">
        {vencida ? 'Renovar' : estado.licenca?.tipo === 'pago' ? 'Somar mais tempo' : 'Comprar'}
      </h2>
      <p className="m-0 text-sm text-texto-suave">
        Pagamento único, sem mensalidade, por Pix ou cartão no Mercado Pago.
        {estado.licenca && !vencida && estado.licenca.ate < SEM_PRAZO
          ? ' O tempo comprado começa quando o atual acabar: você não perde nenhum dia.'
          : ''}
      </p>
      <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-3">
        {estado.planos.map((p) => {
          const porAno = p.valor / p.anos;
          return (
            <li
              key={p.anos}
              className={`flex flex-col gap-2 rounded-ui border p-4 ${p.anos === 3 ? 'border-primaria' : 'border-borda'} bg-superficie-elevada`}
            >
              <span className="text-sm font-semibold">{PLANO_NOME(p.anos)}</span>
              <span className="text-2xl font-bold tabular-nums">{reais(p.valor)}</span>
              <span className="text-xs text-texto-suave">
                {p.anos === 1 ? 'por um ano de uso' : `${reais(Math.round(porAno))} por ano`}
              </span>
              <Botao
                variante={p.anos === 3 ? 'primaria' : 'secundaria'}
                disabled={abrindo !== null || !estado.vendas}
                onClick={() => void pagar(p.anos)}
              >
                <CreditCard size={16} aria-hidden />
                {abrindo === p.anos ? 'Abrindo…' : 'Pagar'}
              </Botao>
            </li>
          );
        })}
      </ul>
      {!estado.vendas && (
        <p className="m-0 text-sm text-texto-suave">
          A venda ainda não começou. Enquanto isso, o Psixia segue liberado.
        </p>
      )}
      {erro && (
        <p className="m-0 text-sm text-perigo" role="alert">
          {erro}
        </p>
      )}
    </section>
  );
}

export function TelaLicenca() {
  if (!COBRANCA_LIGADA) return <Navigate to="/configuracoes" replace />;
  return <TelaLicencaLigada />;
}

function TelaLicencaLigada() {
  const estado = useLicenca();
  const [conferindo, setConferindo] = useState(false);
  const [semResposta, setSemResposta] = useState(false);
  const l = estado.licenca;
  const vencida = licencaVencida(Date.now(), l);
  async function conferir() {
    setConferindo(true);
    setSemResposta(!(await atualizarLicenca()));
    setConferindo(false);
  }
  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Configurações', link: { to: '/configuracoes' } }}
        titulo="Licença"
      />
      <CorpoTela colunas>
        <section className={SECAO}>
          <h2 className="m-0 flex items-center gap-2 text-sm font-semibold">
            <BadgeCheck size={16} aria-hidden className="text-primaria" />
            Situação
          </h2>
          {estado.pagamento === 'aprovado' && !vencida && l?.tipo === 'pago' && (
            <p className="m-0 rounded-ui bg-sucesso-fundo p-3 text-sm text-sucesso" role="status">
              Pagamento aprovado. Obrigado! Sua licença já está valendo.
            </p>
          )}
          {estado.pagamento === 'pendente' && (
            <p className="m-0 rounded-ui bg-aviso-fundo p-3 text-sm text-aviso" role="status">
              O pagamento ainda está em análise. A licença é liberada sozinha assim que o Mercado
              Pago aprovar.
            </p>
          )}
          {estado.pagamento === 'recusado' && (
            <p className="m-0 rounded-ui bg-perigo-fundo p-3 text-sm text-perigo" role="status">
              O pagamento não foi concluído. Nada foi cobrado; tente de novo quando quiser.
            </p>
          )}
          {l ? (
            <>
              <p className="m-0 text-sm">
                <strong>{vencida ? 'Licença vencida' : NOME_TIPO[l.tipo]}</strong>:{' '}
                {frasePrazo(estado)}.
              </p>
              <p className="m-0 text-sm text-texto-suave">Conta: {l.e}</p>
              {vencida && (
                <p className="m-0 rounded-ui bg-aviso-fundo p-3 text-sm text-aviso">
                  Você continua abrindo, imprimindo e exportando tudo o que já tem. Para cadastrar
                  pacientes e sessões novas, escolha um plano abaixo.
                </p>
              )}
              {l.tipo === 'teste' && estado.diasTeste !== null && (
                <p className="m-0 text-sm text-texto-suave">
                  O teste grátis dura {estado.diasTeste} dias a partir do primeiro acesso, com todos
                  os recursos.
                </p>
              )}
            </>
          ) : (
            <p className="m-0 text-sm text-texto-suave">
              {semResposta
                ? 'Não deu para conferir a licença agora (sem internet ou servidor fora do ar). O Psixia segue liberado.'
                : 'Conferindo a licença…'}
            </p>
          )}
          <div>
            <Botao variante="secundaria" disabled={conferindo} onClick={() => void conferir()}>
              {conferindo ? 'Conferindo…' : 'Conferir de novo'}
            </Botao>
          </div>
        </section>
        {l?.tipo !== 'cortesia' || vencida ? <Planos estado={estado} /> : null}
      </CorpoTela>
    </>
  );
}

const DISPENSADO = 'psixia.licenca.aviso';

/** Aviso no alto: teste acabando (últimos 30 dias, uma vez por dia) ou licença vencida (sempre). */
export function AvisoLicenca() {
  return COBRANCA_LIGADA ? <AvisoLicencaLigado /> : null;
}

function AvisoLicencaLigado() {
  const estado = useLicenca();
  const hoje = new Date().toISOString().slice(0, 10);
  const [dispensado, setDispensado] = useState(() => {
    try {
      return localStorage.getItem(DISPENSADO) === hoje;
    } catch {
      return false;
    }
  });
  const l = estado.licenca;
  if (!l || l.ate >= SEM_PRAZO) return null;
  const vencida = licencaVencida(Date.now(), l);
  if (vencida && Date.now() - estado.barradoEm < 60_000)
    return (
      <div
        role="alert"
        className="mx-4 mt-3 flex items-center gap-3 rounded-ui bg-perigo-fundo p-3 text-sm text-perigo"
      >
        <span className="flex-1">{MENSAGEM_VENCIDA}</span>
        <Link
          to="/configuracoes/licenca"
          className={estiloBotao({ variante: 'secundaria', tamanho: 'pequeno' })}
        >
          Renovar
        </Link>
      </div>
    );
  const dias = diasRestantes(l);
  if (!vencida && (dias > DIAS_DE_AVISO || dispensado)) return null;
  const texto = vencida
    ? 'Sua licença venceu. Você continua vendo e exportando tudo; para criar registros novos, renove.'
    : l.tipo === 'teste'
      ? `O teste grátis acaba em ${dias === 1 ? '1 dia' : `${dias} dias`} (${dataLonga(l.ate)}).`
      : `Sua licença vence em ${dias === 1 ? '1 dia' : `${dias} dias`} (${dataLonga(l.ate)}).`;
  return (
    <div
      role="status"
      className={`mx-4 mt-3 flex items-center gap-3 rounded-ui p-3 text-sm ${vencida ? 'bg-perigo-fundo text-perigo' : 'bg-aviso-fundo text-aviso'}`}
    >
      <span className="flex-1">{texto}</span>
      <Link
        to="/configuracoes/licenca"
        className={estiloBotao({ variante: 'secundaria', tamanho: 'pequeno' })}
      >
        {vencida ? 'Renovar' : 'Ver planos'}
      </Link>
      {!vencida && (
        <button
          type="button"
          aria-label="Fechar o aviso até amanhã"
          className="rounded p-1 text-current hover:bg-black/5"
          onClick={() => {
            try {
              localStorage.setItem(DISPENSADO, hoje);
            } catch {
              // sem armazenamento
            }
            setDispensado(true);
          }}
        >
          <X size={16} aria-hidden />
        </button>
      )}
    </div>
  );
}
