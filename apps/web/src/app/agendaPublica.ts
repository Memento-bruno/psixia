// Agenda pública (ADR 0028), lado da tela: fala com o Worker da agenda (outra origem), monta a
// publicação e decide quando publicar de novo, sem passar do limite gratuito:
// - a máscara é calculada aqui, no aparelho (`calcularMascara` de @psixia/core), só com começo e fim
//   do que ocupa: nada de nome, título, tipo, cor, local, link ou id sai daqui;
// - publica só se a publicação mudou (resumo guardado no aparelho) e no máximo 1 vez por hora por
//   aparelho (a mudança só aparece na hora cheia de qualquer jeito); "Publicar agora" e mudanças na
//   configuração publicam na hora;
// - cada pedido vai assinado pela chave da agenda, que fica no banco cifrado (a tela só recebe a
//   assinatura pronta).
import { somarDiasIso } from '@psixia/core';
import { useEffect, useRef } from 'react';
import type { ConfigAgendaPublica, PedidoDoServidor } from '../banco/agendaPublica';
import type { EnvelopeParaEnviar, RespostaDaCaixa } from '../banco/areaPaciente';
import { pedir } from '../banco/cliente';
import type { PacienteLista } from '../banco/consultas';
import type { ReservaDoServidor } from '../banco/reservaAgenda';
import { compromissosEntre } from './agendaExterna';
import { AGENDA_URL } from './endereco';
import { lerPreferencias } from './preferencias';
import { montarPublicacao, ocupadosDe } from './publicacaoAgenda';
import { useSessao } from './sessao';
import { emTutorial } from './tutorial';

// O Worker da agenda pública (outra origem; ADR 0028, item 1): o endereço vem de endereco.ts.
export { AGENDA_URL };

export const enderecoDaAgenda = (apelido: string, linkId = 'principal') =>
  linkId === 'principal' ? `${AGENDA_URL}/${apelido}` : `${AGENDA_URL}/${apelido}/${linkId}`;

/**
 * A foto dela em miniatura (160 px, recorte quadrado, JPEG ~8 KB) para a página pública. A original
 * nunca sai do aparelho; sem foto ou sem suporte do navegador, a página mostra as iniciais.
 */
export async function miniaturaDaFoto(
  img: { mime: string; bytes: Uint8Array } | undefined,
): Promise<string | undefined> {
  if (!img) return undefined;
  try {
    const bmp = await createImageBitmap(new Blob([img.bytes as BlobPart], { type: img.mime }));
    const lado = Math.min(bmp.width, bmp.height);
    const c = document.createElement('canvas');
    c.width = c.height = 160;
    const ctx = c.getContext('2d');
    if (!ctx) return undefined;
    ctx.drawImage(bmp, (bmp.width - lado) / 2, (bmp.height - lado) / 2, lado, lado, 0, 0, 160, 160);
    bmp.close();
    const url = c.toDataURL('image/jpeg', 0.8);
    return url.startsWith('data:image/jpeg;base64,') && url.length <= 60_000 ? url : undefined;
  } catch {
    return undefined;
  }
}

/** Publicar automaticamente no máximo a cada hora (ADR 0028: conta do plano gratuito). */
export const INTERVALO_PUBLICAR_MS = 60 * 60_000;

export class ErroServidorAgenda extends Error {
  constructor(
    readonly codigo: string,
    mensagem: string,
    readonly status: number,
  ) {
    super(mensagem);
  }
}

async function resposta<T>(r: Response): Promise<T> {
  const j = (await r.json().catch(() => ({}))) as { erro?: string; mensagem?: string };
  if (!r.ok)
    throw new ErroServidorAgenda(
      j.erro ?? 'falha',
      j.mensagem ?? 'O servidor da agenda não respondeu. Tente de novo em alguns minutos.',
      r.status,
    );
  return j as T;
}

/** O apelido está livre? (`reservado`: palavra que não pode ser usada.) */
export async function apelidoLivre(
  apelido: string,
): Promise<{ livre: boolean; reservado: boolean }> {
  const r = await fetch(`${AGENDA_URL}/api/agendas/${encodeURIComponent(apelido)}/existe`);
  const j = await resposta<{ existe: boolean; reservado?: boolean }>(r);
  return { livre: !j.existe, reservado: !!j.reservado };
}

let ultimoTs = 0;

async function assinado(
  metodo: 'POST' | 'PUT' | 'DELETE',
  acao: 'criar' | 'publicar' | 'excluir' | 'buscar',
  corpo: unknown,
  caminho = '',
): Promise<unknown> {
  const texto = JSON.stringify(corpo);
  // O servidor recusa hora repetida (contra reenvio): dois pedidos seguidos nunca usam a mesma.
  const ts = Math.max(Date.now(), ultimoTs + 1);
  ultimoTs = ts;
  const { apelido, assinatura } = await pedir('assinarPedidoAgenda', { acao, corpo: texto, ts });
  const r = await fetch(`${AGENDA_URL}/api/agendas/${encodeURIComponent(apelido)}${caminho}`, {
    method: metodo,
    headers: {
      'Content-Type': 'application/json',
      'X-Psixia-Ts': String(ts),
      'X-Psixia-Assinatura': assinatura,
    },
    body: texto,
  });
  return resposta(r);
}

/** Cria a agenda no servidor (as chaves já foram criadas no banco). */
export async function criarAgendaNoServidor(c: ConfigAgendaPublica): Promise<void> {
  await assinado('POST', 'criar', { chaveAssinatura: c.chaveAssinatura, chaveCaixa: c.chaveCaixa });
}

export async function apagarAgendaNoServidor(): Promise<void> {
  await assinado('DELETE', 'excluir', {});
}

// ─── Pedidos de horário (fase 5) ─────────────────────────────────────────────────────────────

/** Buscar pedidos novos no máximo a cada 10 min por aparelho (ADR 0028: conta do plano gratuito). */
export const INTERVALO_BUSCAR_MS = 10 * 60_000;
const CHAVE_BUSCA = 'psixia.agendaPublica.busca';
type Busca = {
  quando: number;
  apagar: string[];
  vistas?: { id: string; ate: 1 | 2 }[];
  /** Área do paciente: o que já veio da caixa e foi guardado (o servidor apaga na próxima). */
  confirmar?: string[];
};
export type ResultadoBusca = {
  novos: number;
  /** Área do paciente (ADR 0029): respostas que chegaram pela caixa e áreas ligadas. */
  documentos: number;
  ligados: number;
  /** Reservas automáticas (fase 7) que viraram sessão, conflitos e cancelamentos. */
  reservas: number;
  conflitos: number;
  canceladas: number;
};

function lerBusca(): Busca | null {
  try {
    const v = localStorage.getItem(CHAVE_BUSCA);
    return v ? (JSON.parse(v) as Busca) : null;
  } catch {
    return null;
  }
}
function gravarBusca(b: Busca) {
  try {
    localStorage.setItem(CHAVE_BUSCA, JSON.stringify(b));
  } catch {}
}

let buscando: Promise<ResultadoBusca | null> | null = null;
/** A busca forçada que espera a que está em curso (que pode ter lido a fila antes). */
let depois: Promise<ResultadoBusca | null> | null = null;

/** O corpo assinado tem teto (64 KB no servidor): os envelopes que não cabem ficam para a próxima. */
const ESPACO_ENVELOPES = 56 * 1024;
function cabeNoCorpo(fila: readonly EnvelopeParaEnviar[]): EnvelopeParaEnviar[] {
  const cabem: EnvelopeParaEnviar[] = [];
  let usado = 0;
  for (const e of fila) {
    const tamanho = e.envelope.length + e.id.length + e.codigo.length + 40;
    if (usado + tamanho > ESPACO_ENVELOPES) break;
    usado += tamanho;
    cabem.push(e);
  }
  return cabem;
}

/**
 * Traz as fichas novas do servidor da agenda (seladas: só o banco dela abre), guarda como pedidos
 * de horário e, na busca seguinte, manda apagar do servidor as que já guardou. Devolve quantas
 * entraram, ou null se não era hora (ou não há agenda).
 */
export function buscarPedidosAgenda(forcar = false): Promise<ResultadoBusca | null> {
  if (emTutorial()) return Promise.resolve(null);
  if (buscando) {
    if (!forcar) return buscando;
    // Pedida agora (ex.: "Liberar na área do paciente"): a busca em curso pode ter lido a fila de
    // envelopes antes da mudança, então roda mais uma assim que ela acabar.
    depois ??= buscando
      .catch(() => null)
      .then(() => {
        depois = null;
        return buscarPedidosAgenda(true);
      });
    return depois;
  }
  buscando = (async () => {
    const config = await pedir('obterAgendaPublica', {});
    if (!config) return null;
    const b = lerBusca();
    if (!forcar && b && Date.now() - b.quando < INTERVALO_BUSCAR_MS) return null;
    // Na mesma ida: apagar as fichas já guardadas, dizer quais reservas já viraram sessão e
    // liberar ou revogar contas de pacientes (fase 7).
    const contas = await pedir('contasParaAvisar', {});
    // Área do paciente (ADR 0029): o que ela liberou vai para a caixa na mesma ida.
    const enviar = cabeNoCorpo(await pedir('envelopesParaEnviar', { limite: 50 }));
    const r = (await assinado(
      'POST',
      'buscar',
      {
        apagar: b?.apagar ?? [],
        vistas: b?.vistas ?? [],
        ...contas,
        caixa: { enviar, confirmar: b?.confirmar ?? [] },
      },
      '/buscar',
    )) as {
      pedidos: PedidoDoServidor[];
      reservas?: ReservaDoServidor[];
      caixa?: { aceitos?: string[]; recusados?: string[]; respostas?: RespostaDaCaixa[] };
    };
    if (contas.liberar.length || contas.revogar.length) await pedir('contasAvisadas', contas);
    // Recusado pelo servidor é envelope estragado: sai da fila também (não adianta mandar de novo).
    const entregues = [...(r.caixa?.aceitos ?? []), ...(r.caixa?.recusados ?? [])];
    if (entregues.length) await pedir('marcarEntregues', { ids: entregues });
    const res = await pedir('receberPedidosAgenda', { pedidos: r.pedidos ?? [] });
    const rs = await pedir('receberReservasAgenda', { reservas: r.reservas ?? [] });
    const area = await pedir('receberCaixaDaAgenda', { respostas: r.caixa?.respostas ?? [] });
    gravarBusca({
      quando: Date.now(),
      apagar: res.tratados,
      vistas: rs.vistas,
      confirmar: area.tratados,
    });
    // Reserva que cruza um compromisso das outras agendas dela (que a máscara não sabia).
    let conflitos = rs.conflitos;
    for (const c of rs.criadas) {
      const externos = await compromissosEntre(c.data, c.data).catch(() => []);
      const [ini, fim] = [c.minuto, c.minuto + c.duracaoMin].map((m) => {
        const dia = somarDiasIso(c.data, Math.floor(m / 1440));
        const r = m % 1440;
        return `${dia}T${String(Math.floor(r / 60)).padStart(2, '0')}:${String(r % 60).padStart(2, '0')}`;
      }) as [string, string];
      if (ocupadosDe([], externos, c.data, c.data).some((o) => o.inicio < fim && ini < o.fim)) {
        await pedir('marcarConflitoReserva', { id: c.id });
        conflitos++;
      }
    }
    return {
      novos: res.novos,
      documentos: area.resultados.filter((x) => x.resultado === 'recebido').length,
      ligados: area.ligados,
      reservas: rs.novas + rs.conflitos,
      conflitos,
      canceladas: rs.canceladas,
    };
  })().finally(() => {
    buscando = null;
  });
  return buscando;
}

// ─── Quando publicar ──────────────────────────────────────────────────────────────────────────

const CHAVE_ULTIMA = 'psixia.agendaPublica.ultima';
type Ultima = { resumo: string; quando: number };

function lerUltima(): Ultima | null {
  try {
    const v = localStorage.getItem(CHAVE_ULTIMA);
    return v ? (JSON.parse(v) as Ultima) : null;
  } catch {
    return null;
  }
}
function gravarUltima(u: Ultima | null) {
  try {
    if (u) localStorage.setItem(CHAVE_ULTIMA, JSON.stringify(u));
    else localStorage.removeItem(CHAVE_ULTIMA);
  } catch {}
}
export const esquecerUltimaPublicacao = () => {
  gravarUltima(null);
  try {
    localStorage.removeItem(CHAVE_BUSCA);
  } catch {}
};

/** Um resumo curto (não é segurança, só para saber se mudou). */
function resumo(texto: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995);
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}${texto.length.toString(36)}`;
}

export type SituacaoPublicacao =
  | { tipo: 'nada' }
  | { tipo: 'publicada'; quando: number; visivelEm: number }
  | { tipo: 'igual' }
  | { tipo: 'espera' }
  | { tipo: 'erro'; mensagem: string };

let rodando: Promise<SituacaoPublicacao> | null = null;

/**
 * Publica se for a hora. `agora`: o botão "Publicar agora" e as mudanças na configuração (sem
 * esperar a hora, mas ainda só se mudou). `forcar`: publica mesmo igual.
 */
export function publicarAgenda(
  pacientes: readonly PacienteLista[],
  modo: 'auto' | 'agora' | 'forcar' = 'auto',
): Promise<SituacaoPublicacao> {
  // Tutorial: os horários inventados nunca vão para a agenda pública.
  if (emTutorial()) return Promise.resolve({ tipo: 'nada' });
  if (rodando) return rodando;
  rodando = (async (): Promise<SituacaoPublicacao> => {
    const config = await pedir('obterAgendaPublica', {});
    if (!config) return { tipo: 'nada' };
    const ultima = lerUltima();
    if (modo === 'auto' && ultima && Date.now() - ultima.quando < INTERVALO_PUBLICAR_MS)
      return { tipo: 'espera' };
    const prefs = await lerPreferencias();
    if (!prefs.horario)
      return { tipo: 'erro', mensagem: 'Cadastre o horário de atendimento primeiro.' };
    const [prof, identidade, imagens] = await Promise.all([
      pedir('obterProfissional', {}),
      pedir('obterIdentidade', {}),
      pedir('obterImagens', {}),
    ]);
    const foto = await miniaturaDaFoto(imagens.foto);
    if (!prof?.nome?.trim() || !prof.crp?.trim())
      return {
        tipo: 'erro',
        mensagem:
          'Preencha nome completo e CRP em Dados profissionais (o CFP exige na divulgação).',
      };
    const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
    const ate = somarDiasIso(hoje, prefs.horario.regras.diasAFrente + 1);
    // Os compromissos das outras agendas só são lidos quando vai mesmo publicar.
    const externos = await compromissosEntre(hoje, ate);
    const pub = montarPublicacao({
      config,
      perfil: { nome: prof.nome.trim(), crp: prof.crp.trim(), cor: identidade.cor ?? null, foto },
      horario: prefs.horario,
      ocupados: ocupadosDe(pacientes, externos, hoje, ate),
    });
    const r = resumo(JSON.stringify(pub));
    if (modo !== 'forcar' && ultima?.resumo === r) {
      gravarUltima({ resumo: r, quando: Date.now() });
      return { tipo: 'igual' };
    }
    try {
      const resp = (await assinado('PUT', 'publicar', pub)) as { visivelEm: number };
      gravarUltima({ resumo: r, quando: Date.now() });
      return { tipo: 'publicada', quando: Date.now(), visivelEm: resp.visivelEm };
    } catch (e) {
      return { tipo: 'erro', mensagem: (e as Error).message };
    }
  })().finally(() => {
    rodando = null;
  });
  return rodando;
}

/**
 * Fica no app aberto: ao abrir e quando as sessões mudam (15 s depois), publica se for a hora. Se
 * publicou há menos de 1 hora, espera completar a hora e tenta de novo (a mudança não se perde).
 */
export function useAgendaPublicaAutomatica() {
  const { pacientes, carregado, recarregar } = useSessao();
  const atuais = useRef(pacientes);
  atuais.current = pacientes;
  // biome-ignore lint/correctness/useExhaustiveDependencies: cada mudança nas sessões agenda uma nova tentativa
  useEffect(() => {
    if (!carregado) return;
    let t = 0;
    const tentar = async () => {
      const s = await publicarAgenda(atuais.current, 'auto');
      // Reserva ou cancelamento do paciente (fase 7) mudou as sessões: a tela e a cópia na agenda
      // dela seguem sozinhas.
      void buscarPedidosAgenda()
        .then((b) => {
          if (b && (b.reservas || b.canceladas)) void recarregar();
        })
        .catch(() => {});
      if (s.tipo !== 'espera') return;
      const u = lerUltima();
      const falta = u ? u.quando + INTERVALO_PUBLICAR_MS - Date.now() : 0;
      t = window.setTimeout(() => void tentar(), Math.max(15_000, falta + 1_000));
    };
    t = window.setTimeout(() => void tentar(), 15_000);
    return () => window.clearTimeout(t);
  }, [pacientes, carregado]);
}
