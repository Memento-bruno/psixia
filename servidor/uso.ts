// Monitor de uso (pedido do Bruno, 15/11): quanto do limite grátis do Cloudflare e das APIs do
// Google e da Microsoft o Psixia já usou, para ele saber quando mudar de plano ou pedir mais cota.
//
// Duas fontes:
// 1. Cloudflare: a API de análises (GraphQL) lida com um token SÓ DE LEITURA guardado como segredo
//    do Worker (CF_TOKEN_LEITURA). Mostra tudo da conta (todos os Workers, inclusive o da agenda
//    pública), então o limite diário de 100 mil pedidos vale para a soma.
// 2. Google e Microsoft: as chamadas saem do navegador de cada psicóloga, não passam pelo Worker.
//    Por isso o app conta as próprias chamadas (apps/web/src/nuvem/usoApi.ts) e, ao abrir e de
//    vez em quando, tenta mandar o total para /api/uso. Se não conseguir, segue sem problema.
//    Nada identifica a pessoa: só quantas chamadas, por API, por hora.
import type { Banco } from './licencas';

/** As APIs que o app conta. */
export const APIS_EXTERNAS = ['drive', 'agenda', 'email', 'msgraph', 'abertura'] as const;
export type ApiExterna = (typeof APIS_EXTERNAS)[number];

const HORA = 3_600_000;
const DIA = 86_400_000;
const GUARDAR_DIAS = 35;
/** Nenhum aparelho chega perto disso numa só remessa; acima é lixo ou abuso. */
const MAXIMO_POR_REMESSA = 20_000;

export type Contagem = { n: number; recusadas: number; erros: number };
export type Remessa = Partial<Record<ApiExterna, Contagem>>;

export function prepararUso(b: Banco): void {
  b.exec(`CREATE TABLE IF NOT EXISTS uso (
    hora INTEGER NOT NULL,
    api TEXT NOT NULL,
    n INTEGER NOT NULL DEFAULT 0,
    recusadas INTEGER NOT NULL DEFAULT 0,
    erros INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (hora, api)
  )`);
}

const inteiro = (v: unknown) => {
  const n = typeof v === 'number' ? Math.floor(v) : 0;
  return Number.isFinite(n) && n > 0 ? Math.min(n, MAXIMO_POR_REMESSA) : 0;
};

/** Soma a remessa de um aparelho na hora atual (UTC). Devolve quantas linhas gravou. */
export function somarUso(b: Banco, remessa: unknown, agora: number): number {
  if (typeof remessa !== 'object' || remessa === null) return 0;
  prepararUso(b);
  const hora = Math.floor(agora / HORA);
  let gravadas = 0;
  for (const api of APIS_EXTERNAS) {
    const c = (remessa as Record<string, unknown>)[api];
    if (typeof c !== 'object' || c === null) continue;
    const n = inteiro((c as Record<string, unknown>).n);
    const recusadas = inteiro((c as Record<string, unknown>).recusadas);
    const erros = inteiro((c as Record<string, unknown>).erros);
    if (!n && !recusadas && !erros) continue;
    b.exec(
      `INSERT INTO uso (hora, api, n, recusadas, erros) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (hora, api) DO UPDATE SET n = n + excluded.n, recusadas = recusadas + excluded.recusadas, erros = erros + excluded.erros`,
      hora,
      api,
      n,
      recusadas,
      erros,
    );
    gravadas++;
  }
  // Limpeza do que passou de 35 dias.
  if (gravadas) b.exec('DELETE FROM uso WHERE hora < ?', hora - GUARDAR_DIAS * 24);
  return gravadas;
}

// ---------------------------------------------------------------------------------------------
// Limites dos planos grátis (conferidos em 15/11/2026 nas páginas de limites de cada serviço)

/** Workers (plano gratuito): 100 mil pedidos por dia, soma de todos os Workers da conta. */
export const LIMITE_WORKERS_DIA = 100_000;
/** Durable Objects (plano gratuito): 100 mil pedidos por dia e 13 mil GB-s de duração por dia. */
export const LIMITE_DO_PEDIDOS_DIA = 100_000;
export const LIMITE_DO_DURACAO_DIA = 13_000;
/** Armazenamento do SQLite dos Durable Objects (plano gratuito): 5 GB. */
export const LIMITE_DO_ARMAZENAMENTO = 5 * 1024 ** 3;
/** Google Agenda: 1 milhão de consultas por dia por projeto (zera à meia-noite do Pacífico). */
export const LIMITE_AGENDA_DIA = 1_000_000;
/** Google Drive: 12 mil consultas por minuto por projeto. */
export const LIMITE_DRIVE_MINUTO = 12_000;

export type Nivel = 'ok' | 'atencao' | 'perigo' | 'sem_limite';

/** 70% já pede atenção; 90% é perigo. */
export function nivelDe(uso: number, limite: number | null): Nivel {
  if (!limite) return 'sem_limite';
  const p = uso / limite;
  return p >= 0.9 ? 'perigo' : p >= 0.7 ? 'atencao' : 'ok';
}

export type Medidor = {
  id: string;
  grupo: 'cloudflare' | 'google' | 'microsoft' | 'app';
  nome: string;
  uso: number;
  limite: number | null;
  /** "por dia", "por minuto"... */
  periodo: string;
  nivel: Nivel;
  /** O que isso quer dizer e o que fazer quando encher. */
  nota: string;
  /** Últimos dias, do mais antigo ao de hoje, para o gráfico pequeno. */
  dias?: { dia: string; valor: number }[];
};

export type PainelUso = {
  geradoEm: number;
  cloudflare:
    | { ligado: false; motivo: string }
    | { ligado: true; erro?: string; scripts: { nome: string; pedidos: number }[] };
  medidores: Medidor[];
  /** Quantos aparelhos abriram o app nos últimos dias (cada abertura manda 1). */
  aberturasPorDia: { dia: string; valor: number }[];
  /** A última remessa de contagem chegou (o app consegue gravar). */
  ultimaRemessa: number | null;
};

const dataUTC = (ms: number) => new Date(ms).toISOString().slice(0, 10);

const formatoPacifico = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Los_Angeles',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
/** O dia do Google (meia-noite do Pacífico) em que cai um instante. */
export const diaPacifico = (ms: number) => formatoPacifico.format(new Date(ms));

type LinhaUso = { hora: number; api: string; n: number; recusadas: number; erros: number };

function linhasDeUso(b: Banco, agora: number): LinhaUso[] {
  prepararUso(b);
  const rows = b.exec(
    'SELECT hora, api, n, recusadas, erros FROM uso WHERE hora >= ? ORDER BY hora',
    Math.floor(agora / HORA) - 14 * 24,
  );
  return rows.map((r) => ({
    hora: Number(r.hora),
    api: String(r.api),
    n: Number(r.n),
    recusadas: Number(r.recusadas),
    erros: Number(r.erros),
  }));
}

/** Soma por dia (UTC ou Pacífico), dos últimos `dias` dias, incluindo os sem chamada. */
function porDia(
  linhas: LinhaUso[],
  api: string,
  agora: number,
  dias: number,
  dia: (ms: number) => string,
  campo: 'n' | 'recusadas' | 'erros' = 'n',
) {
  const mapa = new Map<string, number>();
  for (let i = dias - 1; i >= 0; i--) mapa.set(dia(agora - i * DIA), 0);
  for (const l of linhas) {
    if (l.api !== api) continue;
    const d = dia(l.hora * HORA);
    if (mapa.has(d)) mapa.set(d, (mapa.get(d) ?? 0) + l[campo]);
  }
  return [...mapa].map(([d, valor]) => ({ dia: d, valor }));
}

/** A hora mais cheia dos últimos 14 dias para uma API: média de chamadas por minuto. */
function picoPorMinuto(linhas: LinhaUso[], api: string) {
  let maior = 0;
  for (const l of linhas) if (l.api === api && l.n > maior) maior = l.n;
  return Math.round(maior / 60);
}

// ---------------------------------------------------------------------------------------------
// Cloudflare (GraphQL de análises)

export type EnvUso = {
  /** Token SÓ DE LEITURA (Account Analytics: Read). Segredo do Worker. */
  CF_TOKEN_LEITURA?: string;
  /** ID da conta do Cloudflare (não é segredo). */
  CF_CONTA_ID?: string;
};

type Buscar = typeof fetch;

const CONSULTA = `query ($conta: String!, $de: Time!, $ate: Time!, $diaDe: Date!) {
  viewer { accounts(filter: { accountTag: $conta }) {
    workers: workersInvocationsAdaptive(limit: 1000, filter: { datetime_geq: $de, datetime_leq: $ate }) {
      sum { requests errors }
      dimensions { scriptName date }
    }
    objetos: durableObjectsInvocationsAdaptiveGroups(limit: 1000, filter: { date_geq: $diaDe }) {
      sum { requests errors }
      dimensions { scriptName date }
    }
    duracao: durableObjectsPeriodicGroups(limit: 1000, filter: { date_geq: $diaDe }) {
      sum { duration }
      dimensions { date }
    }
    armazenamento: durableObjectsSqlStorageGroups(limit: 100, filter: { date_geq: $diaDe }) {
      max { storedBytes }
      dimensions { date }
    }
  } }
}`;

type Grupo<S> = { sum?: S; max?: S; dimensions?: { scriptName?: string; date?: string } };

export type RespostaCloudflare = {
  workers: { dia: string; script: string; pedidos: number; erros: number }[];
  objetos: { dia: string; script: string; pedidos: number }[];
  duracao: { dia: string; gbs: number }[];
  armazenamento: number;
};

export async function consultarCloudflare(
  env: EnvUso,
  agora: number,
  buscar: Buscar = fetch,
): Promise<RespostaCloudflare> {
  const conta = env.CF_CONTA_ID;
  const token = env.CF_TOKEN_LEITURA;
  if (!conta || !token) throw new Error('sem_token');
  const r = await buscar('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: CONSULTA,
      variables: {
        conta,
        de: new Date(agora - 14 * DIA).toISOString(),
        ate: new Date(agora).toISOString(),
        diaDe: dataUTC(agora - 14 * DIA),
      },
    }),
  });
  if (!r.ok) throw new Error(`O Cloudflare respondeu ${r.status}.`);
  const j = (await r.json()) as {
    data?: { viewer?: { accounts?: Record<string, Grupo<Record<string, number>>[]>[] } } | null;
    errors?: { message?: string }[] | null;
  };
  if (j.errors?.length) throw new Error(j.errors[0]?.message ?? 'Erro do Cloudflare.');
  const c = j.data?.viewer?.accounts?.[0];
  if (!c) throw new Error('O Cloudflare não devolveu a conta.');
  const lista = (k: string) => c[k] ?? [];
  return {
    workers: lista('workers').map((g) => ({
      dia: g.dimensions?.date ?? '',
      script: g.dimensions?.scriptName ?? '?',
      pedidos: g.sum?.requests ?? 0,
      erros: g.sum?.errors ?? 0,
    })),
    objetos: lista('objetos').map((g) => ({
      dia: g.dimensions?.date ?? '',
      script: g.dimensions?.scriptName ?? '?',
      pedidos: g.sum?.requests ?? 0,
    })),
    duracao: lista('duracao').map((g) => ({
      dia: g.dimensions?.date ?? '',
      gbs: g.sum?.duration ?? 0,
    })),
    armazenamento: Math.max(0, ...lista('armazenamento').map((g) => g.max?.storedBytes ?? 0)),
  };
}

function somaPorDia<T extends { dia: string }>(
  itens: T[],
  valor: (t: T) => number,
  agora: number,
  dias = 14,
) {
  const mapa = new Map<string, number>();
  for (let i = dias - 1; i >= 0; i--) mapa.set(dataUTC(agora - i * DIA), 0);
  for (const t of itens) if (mapa.has(t.dia)) mapa.set(t.dia, (mapa.get(t.dia) ?? 0) + valor(t));
  return [...mapa].map(([dia, v]) => ({ dia, valor: v }));
}

const MOTIVO_SEM_TOKEN =
  'O token de leitura do Cloudflare ainda não foi guardado (segredo CF_TOKEN_LEITURA). Siga o passo a passo para ligar.';

/** Monta o painel inteiro. `buscar` e `cf` existem para os testes. */
export async function montarPainel(
  b: Banco,
  env: EnvUso,
  agora: number,
  buscar: Buscar = fetch,
): Promise<PainelUso> {
  const linhas = linhasDeUso(b, agora);
  const medidores: Medidor[] = [];
  let cloudflare: PainelUso['cloudflare'];

  if (!env.CF_TOKEN_LEITURA || !env.CF_CONTA_ID) {
    cloudflare = { ligado: false, motivo: MOTIVO_SEM_TOKEN };
  } else {
    try {
      const cf = await consultarCloudflare(env, agora, buscar);
      const hoje = dataUTC(agora);
      const wDias = somaPorDia(cf.workers, (x) => x.pedidos, agora);
      const oDias = somaPorDia(cf.objetos, (x) => x.pedidos, agora);
      const wHoje = wDias[wDias.length - 1]?.valor ?? 0;
      const oHoje = oDias[oDias.length - 1]?.valor ?? 0;
      const gbs = cf.duracao.find((d) => d.dia === hoje)?.gbs ?? 0;
      const porScript = new Map<string, number>();
      for (const w of cf.workers)
        if (w.dia === hoje) porScript.set(w.script, (porScript.get(w.script) ?? 0) + w.pedidos);
      const scripts = [...porScript]
        .map(([nome, pedidos]) => ({ nome, pedidos }))
        .sort((x, y) => y.pedidos - x.pedidos);
      cloudflare = { ligado: true, scripts };
      medidores.push(
        {
          id: 'cf-workers',
          grupo: 'cloudflare',
          nome: 'Workers: pedidos hoje',
          uso: wHoje,
          limite: LIMITE_WORKERS_DIA,
          periodo: 'por dia (zera à meia-noite UTC, 21h em Brasília)',
          nivel: nivelDe(wHoje, LIMITE_WORKERS_DIA),
          nota: 'Soma de todos os Workers da conta (o do app e o da agenda pública). Só os pedidos a /api/ contam; as telas do app são grátis e sem limite. Passou do limite, o Cloudflare recusa os pedidos até zerar; o plano Workers Pago (US$ 5 por mês) sobe para 10 milhões por mês.',
          dias: wDias,
        },
        {
          id: 'cf-do-pedidos',
          grupo: 'cloudflare',
          nome: 'Durable Objects: pedidos hoje',
          uso: oHoje,
          limite: LIMITE_DO_PEDIDOS_DIA,
          periodo: 'por dia (zera à meia-noite UTC)',
          nivel: nivelDe(oHoje, LIMITE_DO_PEDIDOS_DIA),
          nota: 'Licenças, recados do login e (quando existir) a agenda pública passam por aqui.',
          dias: oDias,
        },
        {
          id: 'cf-do-duracao',
          grupo: 'cloudflare',
          nome: 'Durable Objects: tempo ativo hoje',
          uso: Math.round(gbs * 100) / 100,
          limite: LIMITE_DO_DURACAO_DIA,
          periodo: 'GB-s por dia',
          nivel: nivelDe(gbs, LIMITE_DO_DURACAO_DIA),
          nota: 'Tempo em que os Durable Objects ficam acordados, vezes a memória.',
        },
        {
          id: 'cf-do-armazenamento',
          grupo: 'cloudflare',
          nome: 'Durable Objects: armazenamento',
          uso: cf.armazenamento,
          limite: LIMITE_DO_ARMAZENAMENTO,
          periodo: 'bytes guardados',
          nivel: nivelDe(cf.armazenamento, LIMITE_DO_ARMAZENAMENTO),
          nota: 'Só e-mails, datas de licença, compras e contagens. Nada clínico.',
        },
      );
      const erros = cf.workers.filter((w) => w.dia === hoje).reduce((a, w) => a + w.erros, 0);
      medidores.push({
        id: 'cf-erros',
        grupo: 'cloudflare',
        nome: 'Workers: pedidos com erro hoje',
        uso: erros,
        limite: null,
        periodo: 'por dia',
        nivel: 'sem_limite',
        nota: 'Erros do próprio Worker (não é cota). Se subir de repente, vale olhar os registros do Worker no Cloudflare.',
      });
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      cloudflare = { ligado: true, erro: m, scripts: [] };
    }
  }

  // Google e Microsoft: o que o app contou.
  const agenda = porDia(linhas, 'agenda', agora, 14, diaPacifico);
  const agendaHoje = agenda[agenda.length - 1]?.valor ?? 0;
  const driveHoje = porDia(linhas, 'drive', agora, 14, diaPacifico);
  const picoDrive = picoPorMinuto(linhas, 'drive');
  const email = porDia(linhas, 'email', agora, 14, diaPacifico);
  const ms = porDia(linhas, 'msgraph', agora, 14, dataUTC);
  const limitesHoje = (api: string, dia: (ms: number) => string) =>
    porDia(linhas, api, agora, 1, dia, 'recusadas')[0]?.valor ?? 0;

  medidores.push(
    {
      id: 'g-agenda',
      grupo: 'google',
      nome: 'Google Agenda: chamadas hoje',
      uso: agendaHoje,
      limite: LIMITE_AGENDA_DIA,
      periodo: 'por dia (zera à meia-noite do Pacífico, 5h em Brasília)',
      nivel: nivelDe(agendaHoje, LIMITE_AGENDA_DIA),
      nota: 'Contado pelo app de cada psicóloga que já mandou a contagem; o real pode ser um pouco maior. Perto do limite: no Google Cloud Console, em APIs e serviços › Google Calendar API › Cotas, peça aumento (é grátis) ou crie outro projeto com outra chave de API para repartir as pessoas.',
      dias: agenda,
    },
    {
      id: 'g-drive',
      grupo: 'google',
      nome: 'Google Drive: média por minuto na hora mais cheia',
      uso: picoDrive,
      limite: LIMITE_DRIVE_MINUTO,
      periodo: 'por minuto, melhor hora dos últimos 14 dias',
      nivel: nivelDe(picoDrive, LIMITE_DRIVE_MINUTO),
      nota: 'O limite do Drive é por minuto, por projeto. Aqui é a média da hora mais cheia, então o minuto mais cheio pode ser maior. Perto do limite: peça aumento da cota no Google Cloud Console (Drive API › Cotas) ou registre outra chave de API.',
      dias: driveHoje,
    },
    {
      id: 'g-gmail',
      grupo: 'google',
      nome: 'Gmail (campanhas): envios hoje',
      uso: email[email.length - 1]?.valor ?? 0,
      limite: null,
      periodo: 'por dia',
      nivel: 'sem_limite',
      nota: 'O limite do Gmail é por pessoa (cerca de 500 por dia em conta comum), não do projeto. Aparece só para você acompanhar.',
      dias: email,
    },
    {
      id: 'g-limite',
      grupo: 'google',
      nome: 'Google: respostas "muitas chamadas" hoje',
      uso: limitesHoje('agenda', diaPacifico) + limitesHoje('drive', diaPacifico),
      limite: null,
      periodo: 'por dia',
      nivel: 'sem_limite',
      nota: 'Quantas vezes o Google recusou uma chamada por cota (erro 429). O ideal é zero. Se aparecer, é hora de pedir mais cota ou registrar outra chave.',
    },
    {
      id: 'ms-graph',
      grupo: 'microsoft',
      nome: 'Microsoft (OneDrive, Outlook): chamadas hoje',
      uso: ms[ms.length - 1]?.valor ?? 0,
      limite: null,
      periodo: 'por dia',
      nivel: 'sem_limite',
      nota: 'A Microsoft não dá uma cota fixa por dia ao app; ela segura (erro 429) quando uma conta exagera. Aparece só para acompanhar.',
      dias: ms,
    },
    {
      id: 'ms-limite',
      grupo: 'microsoft',
      nome: 'Microsoft: respostas "muitas chamadas" hoje',
      uso: limitesHoje('msgraph', dataUTC),
      limite: null,
      periodo: 'por dia',
      nivel: 'sem_limite',
      nota: 'O ideal é zero.',
    },
  );

  const aberturas = porDia(linhas, 'abertura', agora, 14, dataUTC);
  const ultima = linhas.length ? Math.max(...linhas.map((l) => l.hora)) * HORA : null;
  return {
    geradoEm: agora,
    cloudflare,
    medidores,
    aberturasPorDia: aberturas,
    ultimaRemessa: ultima,
  };
}
