// A licença do Psixia neste aparelho (13/11). O servidor (servidor/licencas.ts) conta o teste grátis
// desde o primeiro login, soma os anos pagos pelo Mercado Pago e as licenças grátis do Bruno, e
// devolve a licença assinada. O app confere a assinatura com a chave pública abaixo, sem internet,
// e guarda a licença neste navegador; a cada abertura (e de 12 em 12 horas) pede uma nova.
//
// Licença vencida: o app continua abrindo, mostrando, imprimindo e exportando tudo, mas não cria
// registros novos (pacientes, sessões, pacotes, importação de planilha) até pagar (termos de uso).
// Sem resposta do servidor e sem licença guardada (servidor fora do ar, app de testes, aparelho que
// ainda abre com senha), nada é bloqueado: a falha é nossa, não da psicóloga.
import { useSyncExternalStore } from 'react';
import { definirBloqueio, ErroBanco } from '../banco/cliente';
import type { TipoPedido } from '../banco/protocolo';
import type { Acesso } from '../nuvem/conta';
import { acessoDaConta } from './conta';

import {
  CHAVE_PUBLICA,
  conferirLicenca,
  type Licenca,
  type Plano,
  type TipoLicenca,
} from './licencaAssinada';

export { CHAVE_PUBLICA, conferirLicenca, type Licenca, type Plano, type TipoLicenca };

const GUARDADA = 'psixia.licenca';
const DOIS_FATORES = 'psixia.2fa.ligado';
const INTERVALO_MS = 12 * 60 * 60_000;
/**
 * Cobrança desligada (Bruno, 15/11: ele pensa em deixar o Psixia grátis, com doações). Desligada:
 * nada é barrado, a tela Licença e o aviso do teste somem. O servidor continua respondendo (o código
 * do autenticador usa a mesma conversa). Para religar, basta trocar para true.
 */
export const COBRANCA_LIGADA = false;
/** "Sem prazo" na licença grátis (1º/1/2100). */
export const SEM_PRAZO = Date.UTC(2100, 0, 1);
/** Aviso de fim do teste: 30 dias antes (termos de uso). */
export const DIAS_DE_AVISO = 30;

/** Os pedidos ao banco que criam registros novos: param com a licença vencida. */
export const CRIAM_REGISTROS: ReadonlySet<TipoPedido> = new Set<TipoPedido>([
  'criarPaciente',
  'criarSessao',
  'criarPacote',
  'importarPlanilhaPacientes',
]);
export const MENSAGEM_VENCIDA =
  'Sua licença do Psixia venceu. Você continua vendo, imprimindo e exportando tudo, mas para criar registros novos é preciso renovar em Configurações › Licença.';

export type EstadoLicenca = {
  licenca: Licenca | null;
  planos: Plano[];
  /** O Mercado Pago já está ligado no servidor (o Bruno guardou as chaves). */
  vendas: boolean;
  diasTeste: number | null;
  doisFatores: boolean;
  conferidaEm: number;
  /** Voltou do Mercado Pago: aprovado, pendente ou recusado. */
  pagamento: string | null;
  /** Quando um registro novo foi barrado pela licença vencida (para a tela avisar). */
  barradoEm: number;
};

let estado: EstadoLicenca = {
  licenca: null,
  planos: [
    { anos: 1, valor: 100 },
    { anos: 2, valor: 150 },
    { anos: 3, valor: 200 },
  ],
  vendas: false,
  diasTeste: null,
  doisFatores: false,
  conferidaEm: 0,
  pagamento: null,
  barradoEm: 0,
};
const ouvintes = new Set<() => void>();
function mudar(parte: Partial<EstadoLicenca>) {
  estado = { ...estado, ...parte };
  for (const o of ouvintes) o();
}

export function useLicenca(): EstadoLicenca {
  return useSyncExternalStore(
    (f) => {
      ouvintes.add(f);
      return () => ouvintes.delete(f);
    },
    () => estado,
  );
}

export const licencaAtual = () => estado.licenca;

/** Vencida = há licença assinada e ela já passou. Sem licença nenhuma, não bloqueia. */
export function licencaVencida(agora = Date.now(), l = estado.licenca): boolean {
  return l !== null && l.ate < agora;
}

/** Dias que faltam (arredondado para cima; 0 = vence hoje ou já venceu). */
export function diasRestantes(l: Licenca, agora = Date.now()): number {
  return Math.max(0, Math.ceil((l.ate - agora) / 86_400_000));
}

// Os pedidos que criam registros novos param aqui, antes de chegar ao banco. A tela que pediu não
// precisa tratar: o aviso no alto do app (AvisoLicenca) mostra a explicação.
definirBloqueio((tipo) => {
  if (!COBRANCA_LIGADA || !CRIAM_REGISTROS.has(tipo) || !licencaVencida()) return null;
  mudar({ barradoEm: Date.now() });
  return new ErroBanco('licenca_vencida', MENSAGEM_VENCIDA);
});
if (typeof window !== 'undefined')
  window.addEventListener('unhandledrejection', (e) => {
    if (e.reason instanceof ErroBanco && e.reason.codigo === 'licenca_vencida') e.preventDefault();
  });

function lerGuardada(): string | null {
  try {
    return localStorage.getItem(GUARDADA);
  } catch {
    return null;
  }
}

/** Ao abrir: a licença guardada vale já, sem internet. */
const carregada = (async () => {
  const token = lerGuardada();
  if (token) {
    const l = await conferirLicenca(token);
    if (l) mudar({ licenca: l });
  }
  try {
    mudar({ doisFatores: localStorage.getItem(DOIS_FATORES) === '1' });
  } catch {
    // sem armazenamento
  }
})();

type RespostaLicenca = {
  licenca?: string;
  situacao?: { diasTeste?: number; doisFatores?: boolean };
  planos?: Plano[];
  vendas?: boolean;
  erro?: string;
  mensagem?: string;
};

/** POST para o servidor com o acesso da conta (o servidor confere quem é pela própria conta). */
export async function chamarServidor<T>(
  caminho: string,
  corpo: Record<string, unknown> = {},
  acesso?: Acesso | null,
): Promise<{ ok: boolean; status: number; j: T & { erro?: string; mensagem?: string } }> {
  const a = acesso ?? (await acessoDaConta());
  if (!a) return { ok: false, status: 0, j: { erro: 'sem_conta' } as T & { erro: string } };
  const r = await fetch(caminho, {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${a.token}` },
    body: JSON.stringify({ provedor: a.provedor, ...corpo }),
  });
  const j = (await r.json().catch(() => ({}))) as T & { erro?: string; mensagem?: string };
  return { ok: r.ok, status: r.status, j };
}

export function lembrarDoisFatores(ligado: boolean) {
  try {
    if (ligado) localStorage.setItem(DOIS_FATORES, '1');
    else localStorage.removeItem(DOIS_FATORES);
  } catch {
    // sem armazenamento
  }
  mudar({ doisFatores: ligado });
}

let atualizando: Promise<boolean> | null = null;
/**
 * Pede a licença ao servidor e guarda. Devolve true se veio uma licença válida. Sem conta, sem
 * internet ou servidor fora do ar: false, e fica valendo a guardada.
 */
export function atualizarLicenca(acesso?: Acesso | null): Promise<boolean> {
  atualizando ??= (async () => {
    await carregada;
    try {
      const r = await chamarServidor<RespostaLicenca>('/api/licenca', {}, acesso);
      if (!r.ok || !r.j.licenca) return false;
      const l = await conferirLicenca(r.j.licenca);
      if (!l) return false;
      try {
        localStorage.setItem(GUARDADA, r.j.licenca);
      } catch {
        // sem armazenamento: vale só nesta aba
      }
      if (r.j.situacao?.doisFatores !== undefined) lembrarDoisFatores(r.j.situacao.doisFatores);
      mudar({
        licenca: l,
        conferidaEm: Date.now(),
        ...(r.j.planos ? { planos: r.j.planos } : {}),
        vendas: Boolean(r.j.vendas),
        diasTeste: r.j.situacao?.diasTeste ?? null,
      });
      return true;
    } catch {
      return false;
    }
  })().finally(() => {
    atualizando = null;
  });
  return atualizando;
}

/** Atualiza se a última conferência tem mais de 12 horas (ao voltar ao app). */
export function atualizarSePreciso(): void {
  if (Date.now() - estado.conferidaEm > INTERVALO_MS) void atualizarLicenca();
}

/** Cria a cobrança no Mercado Pago e devolve o endereço da página de pagamento deles. */
export async function comprarLicenca(anos: number): Promise<string> {
  const r = await chamarServidor<{ endereco?: string }>('/api/licenca/comprar', { anos });
  if (r.j.erro === 'sem_conta')
    throw new Error('Entre de novo na sua conta (Configurações › Segurança) e tente outra vez.');
  if (!r.ok || !r.j.endereco)
    throw new Error(r.j.mensagem ?? 'Não deu para abrir o pagamento. Tente de novo.');
  return r.j.endereco;
}

/**
 * Voltou do Mercado Pago (/app/?pagamento=…): tira o recado do endereço e confere a licença algumas
 * vezes, porque o aviso do pagamento pode chegar alguns segundos depois.
 */
export function voltaDoPagamento(): void {
  const p = new URLSearchParams(window.location.search).get('pagamento');
  if (!p) return;
  const u = new URL(window.location.href);
  u.searchParams.delete('pagamento');
  for (const k of [
    'collection_id',
    'collection_status',
    'payment_id',
    'status',
    'external_reference',
    'payment_type',
    'merchant_order_id',
    'preference_id',
    'site_id',
    'processing_mode',
    'merchant_account_id',
  ])
    u.searchParams.delete(k);
  window.history.replaceState(null, '', u.toString());
  mudar({ pagamento: p });
  if (p === 'recusado') return;
  const antes = estado.licenca?.ate ?? 0;
  let i = 0;
  const esperas = [0, 4_000, 10_000, 20_000, 40_000, 90_000];
  const tentar = async () => {
    await atualizarLicenca();
    if ((estado.licenca?.ate ?? 0) > antes) return;
    i += 1;
    if (i < esperas.length) setTimeout(() => void tentar(), esperas[i]);
  };
  void tentar();
}

export const NOME_TIPO: Record<TipoLicenca, string> = {
  teste: 'Teste grátis',
  pago: 'Licença paga',
  cortesia: 'Licença grátis',
};

export const reais = (v: number) =>
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 0 });

export const dataLonga = (ms: number) =>
  new Date(ms).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
