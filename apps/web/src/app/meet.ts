// Entrar no Meet rápido (grupo meet-nfse, 06/11): a próxima sessão online de hoje e quando o botão
// "Entrar no Meet" aparece (15 minutos antes até o fim da sessão). Tudo puro: recebe a lista de
// pacientes que o app já tem e o relógio; a tela recalcula ao abrir, ao voltar para ela e com um
// timer local até o próximo limiar (sem consultar nada de novo).
import { hojeLocal, linkHttps } from '@psixia/core';
import type { PacienteLista, SessaoResumo } from '../banco/consultas';
import { DURACAO_PADRAO } from './agenda';

/** Quantos minutos antes do início o botão aparece. */
export const MINUTOS_ANTES = 15;

export type SessaoOnlineHoje = {
  paciente: { id: string; nome: string };
  sessao: SessaoResumo;
  /** O link da chamada, só se for https (o que chega por sincronização também passa por aqui). */
  link: string | null;
  inicio: Date;
  fim: Date;
  /** Quando o botão aparece (`inicio` menos 15 minutos). */
  abre: Date;
};

const HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** A data e a hora da sessão no fuso do aparelho, ou `null` sem hora. */
export function inicioDaSessao(s: Pick<SessaoResumo, 'data' | 'hora_inicio'>): Date | null {
  const h = s.hora_inicio ? HORA.exec(s.hora_inicio) : null;
  if (!s.data || !h) return null;
  const [a, m, d] = s.data.split('-').map(Number) as [number, number, number];
  return new Date(a, m - 1, d, Number(h[1]), Number(h[2]));
}

/** As sessões online de hoje que ainda não acabaram, da mais cedo para a mais tarde. */
export function onlineDeHoje(
  pacientes: readonly Pick<PacienteLista, 'id' | 'nome' | 'sessoes'>[],
  agora: Date,
): SessaoOnlineHoje[] {
  const hoje = hojeLocal(agora);
  const r: SessaoOnlineHoje[] = [];
  for (const p of pacientes) {
    for (const s of p.sessoes) {
      // Falta marcada: a sessão não vai acontecer.
      if (
        !s.online ||
        s.data !== hoje ||
        s.presenca === 'falta' ||
        s.presenca === 'falta_justificada'
      )
        continue;
      const inicio = inicioDaSessao(s);
      if (!inicio) continue;
      const fim = new Date(inicio.getTime() + (s.duracao_min || DURACAO_PADRAO) * 60_000);
      if (fim <= agora) continue;
      r.push({
        paciente: { id: p.id, nome: p.nome },
        sessao: s,
        link: linkHttps(s.link_reuniao),
        inicio,
        fim,
        abre: new Date(inicio.getTime() - MINUTOS_ANTES * 60_000),
      });
    }
  }
  return r.sort((a, b) => a.inicio.getTime() - b.inicio.getTime());
}

/** Está na janela do botão: de 15 minutos antes até o fim. */
export const naJanela = (s: SessaoOnlineHoje, agora: Date) => s.abre <= agora && agora < s.fim;

/**
 * A sessão do cartão "Próxima sessão online": a que está na janela agora (a primeira, se duas se
 * cruzam) ou, sem nenhuma, a próxima de hoje.
 */
export function proximaOnline(lista: readonly SessaoOnlineHoje[], agora: Date) {
  return lista.find((s) => naJanela(s, agora)) ?? lista[0] ?? null;
}

/**
 * Quantos milissegundos até algo mudar na tela (um botão aparecer ou sumir, ou o dia virar), para
 * um único `setTimeout`. `null` = nada muda hoje.
 */
export function proximoLimiar(lista: readonly SessaoOnlineHoje[], agora: Date): number | null {
  const t = agora.getTime();
  const meiaNoite = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1).getTime();
  const limiares = [...lista.flatMap((s) => [s.abre.getTime(), s.fim.getTime()]), meiaNoite].filter(
    (x) => x > t,
  );
  return limiares.length ? Math.min(...limiares) - t : null;
}

/** "às 14:00", "agora (até 14:50)" ou "em 10 min": o que o cartão diz da hora. */
export function quandoTexto(s: Pick<SessaoOnlineHoje, 'inicio' | 'fim'>, agora: Date): string {
  const hhmm = (d: Date) =>
    `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (agora >= s.inicio) return `Agora, até ${hhmm(s.fim)}`;
  const min = Math.ceil((s.inicio.getTime() - agora.getTime()) / 60_000);
  if (min <= MINUTOS_ANTES) return `Começa em ${min} min, às ${hhmm(s.inicio)}`;
  return `Hoje às ${hhmm(s.inicio)}`;
}
