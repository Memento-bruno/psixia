// "Antes da sessão" (06/11): na Agenda e ao abrir a ficha ou a sessão, o que relembrar antes de
// atender. A IA do aparelho resume as últimas evoluções e as metas, só quando a psicóloga toca; o
// resumo fica guardado neste aparelho (cifrado, como os rascunhos) até ela gerar de novo. As
// pendências não dependem da IA: saem das sessões e das metas.
import { dataBr } from '@psixia/core';
import type { Meta } from '../banco/clinico';
import { MODELOS_EVOLUCAO } from './evolucao';
import { REGRAS, textoDosRegistros } from './ia';

type Sessao = {
  id: string;
  data: string | null;
  evolucao: string | null;
  presenca: string | null;
};

export const INSTRUCAO_ANTES =
  'Você ajuda uma psicóloga clínica a se preparar para a próxima sessão. Com os registros das ' +
  'últimas sessões e as metas do plano, escreva em até 6 tópicos curtos: temas que vêm se ' +
  'repetindo, como as metas parecem andar, o que ficou combinado ou pendente e o que vale ' +
  `retomar. ${REGRAS}`;

/** Nome do rascunho que guarda o resumo neste aparelho (não sincroniza; some ao apagar dados). */
export const rascunhoAntes = (pacienteId: string) => `antes-da-sessao:${pacienteId}`;

export type ResumoGuardado = { texto: string; base: string; feitoEm: string };

const ULTIMAS = 4;

function escritas(sessoes: readonly Sessao[]) {
  return sessoes.filter((s) => s.evolucao?.trim());
}

/** O que mudar aqui torna o resumo antigo (registro novo, meta nova, nota nova). */
export function baseDoResumo(sessoes: readonly Sessao[], metas: readonly Meta[]): string {
  const regs = escritas(sessoes)
    .slice(0, ULTIMAS)
    .map((s) => `${s.id}:${s.evolucao?.length ?? 0}`);
  const ms = metas
    .filter((m) => m.status === 'ativa')
    .map((m) => `${m.id}:${m.progresso.length}:${m.progresso.at(-1)?.nota ?? ''}`);
  return [...regs, '|', ...ms].join(',');
}

const NOME_STATUS: Record<Meta['status'], string> = {
  ativa: 'em andamento',
  alcancada: 'alcançada',
  pausada: 'pausada',
  encerrada: 'encerrada',
};

export function textoDasMetas(metas: readonly Meta[]): string {
  return metas
    .filter((m) => m.status === 'ativa' || m.status === 'pausada')
    .map((m) => {
      const notas = m.progresso.slice(-4).map((p) => p.nota);
      return [
        `- ${m.texto} (${NOME_STATUS[m.status]})`,
        m.indicador && `  indicador: ${m.indicador}`,
        m.prazo && `  prazo: ${dataBr(m.prazo)}`,
        notas.length &&
          `  notas de progresso (0 a 10), da mais antiga à mais recente: ${notas.join(', ')}`,
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n');
}

/** O que vai para a IA. Vazio quando não há o que resumir. */
export function entradaAntes(
  sessoes: readonly Sessao[],
  metas: readonly Meta[],
  plano: string | null,
): string {
  const regs = textoDosRegistros(sessoes, ULTIMAS);
  const ms = textoDasMetas(metas);
  if (!regs && !ms) return '';
  return [
    plano?.trim() && `Plano terapêutico (texto):\n${plano.trim()}`,
    ms && `Metas do plano:\n${ms}`,
    regs && `Registros das últimas sessões:\n${regs}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

const TITULOS_COMBINADOS = [
  ...new Set(
    Object.values(MODELOS_EVOLUCAO)
      .flatMap((m) => m.secoes.map((s) => s.titulo))
      .filter((t) => /Plano|Encaminhamentos/.test(t)),
  ),
  'Tarefas',
  'Combinados',
];

/** "Encaminhamentos:" ou "Plano:" do último registro, quando ele foi escrito por um modelo. */
export function combinadosDoUltimo(sessoes: readonly Sessao[]): string | null {
  const ultimo = escritas(sessoes)[0]?.evolucao ?? '';
  const linhas = ultimo.split('\n');
  for (let i = 0; i < linhas.length; i++) {
    const l = (linhas[i] ?? '').trim();
    const titulo = TITULOS_COMBINADOS.find((t) => l.toLowerCase() === `${t.toLowerCase()}:`);
    if (!titulo) continue;
    const corpo: string[] = [];
    for (let j = i + 1; j < linhas.length; j++) {
      const x = linhas[j] ?? '';
      if (/^[^\s][^:]{1,60}:$/.test(x.trim()) && corpo.length) break;
      corpo.push(x);
    }
    const t = corpo.join('\n').trim();
    if (t) return t;
  }
  return null;
}

export type Pendencia = { texto: string; tom: 'aviso' | 'info' };

/** O que está em aberto, sem IA: presença a marcar, registro por escrever, metas com prazo. */
export function pendencias(
  sessoes: readonly Sessao[],
  metas: readonly Meta[],
  hoje: string,
): Pendencia[] {
  const r: Pendencia[] = [];
  const passadas = sessoes.filter((s) => s.data && s.data < hoje);
  const semPresenca = passadas.filter((s) => s.presenca === null).length;
  if (semPresenca)
    r.push({
      texto: `${semPresenca} ${semPresenca === 1 ? 'sessão passada' : 'sessões passadas'} com presença a marcar`,
      tom: 'aviso',
    });
  const ultimaVinda = passadas.find((s) => s.presenca === 'presente');
  if (ultimaVinda && !ultimaVinda.evolucao?.trim())
    r.push({
      texto: `A sessão de ${dataBr(ultimaVinda.data as string)} está sem registro escrito`,
      tom: 'aviso',
    });
  for (const m of metas) {
    if (m.status !== 'ativa' || !m.prazo) continue;
    if (m.prazo < hoje)
      r.push({ texto: `Prazo da meta “${m.texto}” passou em ${dataBr(m.prazo)}`, tom: 'aviso' });
  }
  const semNota = metas.filter((m) => m.status === 'ativa' && !m.progresso.length).length;
  if (semNota)
    r.push({
      texto: `${semNota} ${semNota === 1 ? 'meta ainda sem nota' : 'metas ainda sem nota'} de progresso`,
      tom: 'info',
    });
  return r;
}
