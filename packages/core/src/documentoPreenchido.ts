// Área do paciente (ADR 0029): o documento que o paciente preencheu, em texto pronto para ler.
//
// Mesma conta no navegador do paciente (vira o PDF da pasta "Psixia" no Drive dele e a lista
// "Meus documentos") e no app (para mostrar igual). Puro: só junta pergunta e resposta, sem pontos
// de questionário (os pontos ficam no app da psicóloga, ADR 0026).
import { dataBr } from './datas';
import {
  type CampoEnvelope,
  cpfComPontos,
  type DadosResposta,
  type PedidoLink,
  ROTULOS_HUMOR,
  type ValorEnvelope,
  valorPreenchido,
} from './envelope';

export type LinhaDocumento = { rotulo: string; valor: string };
export type BlocoDocumento = { titulo?: string; texto?: string; linhas: LinhaDocumento[] };

export type DocumentoPreenchido = {
  titulo: string;
  /** Nome da psicóloga. */
  de: string;
  /** Primeiro nome do paciente, como veio no pedido. */
  para: string;
  /** Quando o paciente enviou (ISO). */
  enviadoEm: string;
  blocos: BlocoDocumento[];
};

const SEM_RESPOSTA = '(sem resposta)';

const simNao = (s: boolean | null | undefined) => (s === true ? 'Sim' : s === false ? 'Não' : '');

/** Uma resposta em uma linha de texto. Vazia → `(sem resposta)`. */
export function valorEmTexto(c: CampoEnvelope, v: ValorEnvelope | undefined): string {
  if (!v || !valorPreenchido(v)) return SEM_RESPOSTA;
  switch (c.tipo) {
    case 'sim_nao':
      return simNao(v.sim) || SEM_RESPOSTA;
    case 'sim_nao_detalhe': {
      const s = simNao(v.sim);
      const t = (v.texto ?? '').trim();
      return [s, t].filter(Boolean).join(': ') || SEM_RESPOSTA;
    }
    case 'data':
      return v.data ? dataBr(v.data) : SEM_RESPOSTA;
    case 'numero':
      return v.numero !== null && v.numero !== undefined ? String(v.numero) : SEM_RESPOSTA;
    case 'escala':
      return v.numero !== null && v.numero !== undefined
        ? `${v.numero} (de ${c.min ?? 0} a ${c.max ?? 10})`
        : SEM_RESPOSTA;
    case 'multipla_escolha':
      return v.lista?.length ? v.lista.join('; ') : SEM_RESPOSTA;
    case 'lista_medicamentos':
      return v.medicamentos?.length
        ? v.medicamentos
            .map((m) => [m.nome, m.dose, m.horario].filter((x) => x.trim()).join(', '))
            .join('; ')
        : SEM_RESPOSTA;
    default:
      return (v.texto ?? '').trim() || SEM_RESPOSTA;
  }
}

function linhasDosCampos(
  campos: readonly CampoEnvelope[],
  valores: Record<string, ValorEnvelope>,
): LinhaDocumento[] {
  return campos
    .filter((c) => c.tipo !== 'instrucao')
    .filter((c) => !c.mostrarSe || valores[c.mostrarSe]?.sim === true)
    .map((c) => ({ rotulo: c.rotulo, valor: valorEmTexto(c, valores[c.id]) }));
}

/**
 * Junta o pedido e a resposta (já limpa por `limparResposta`) num documento para ler.
 * Lança `Error` se a resposta não é do tipo do pedido.
 */
export function documentoPreenchido(
  pedido: PedidoLink,
  dados: DadosResposta,
  enviadoEm: string,
): DocumentoPreenchido {
  const conteudo = pedido.conteudo;
  if (conteudo.tipo !== dados.tipo) throw new Error('A resposta não é deste pedido.');
  const base = { titulo: pedido.titulo, de: pedido.de, para: pedido.para, enviadoEm };
  switch (conteudo.tipo) {
    case 'cadastro': {
      const valores = (dados as Extract<DadosResposta, { tipo: 'cadastro' }>).valores;
      return {
        ...base,
        blocos: conteudo.secoes.map((s) => ({
          ...(s.titulo ? { titulo: s.titulo } : {}),
          linhas: linhasDosCampos(s.campos, valores),
        })),
      };
    }
    case 'tarefa': {
      const valores = (dados as Extract<DadosResposta, { tipo: 'tarefa' }>).valores;
      return {
        ...base,
        blocos: [
          {
            ...(conteudo.instrucao ? { texto: conteudo.instrucao } : {}),
            linhas: linhasDosCampos(conteudo.campos, valores),
          },
        ],
      };
    }
    case 'questionario': {
      const respostas = (dados as Extract<DadosResposta, { tipo: 'questionario' }>).respostas;
      return {
        ...base,
        blocos: [
          {
            ...(conteudo.instrucao ? { texto: conteudo.instrucao } : {}),
            linhas: conteudo.itens.map((item, i) => {
              const opcoes = item.opcoes?.length ? item.opcoes : conteudo.opcoes;
              const r = respostas[item.id];
              const valor = typeof r === 'number' ? opcoes[r] : undefined;
              return { rotulo: `${i + 1}. ${item.texto}`, valor: valor ?? SEM_RESPOSTA };
            }),
          },
        ],
      };
    }
    case 'termo': {
      const d = dados as Extract<DadosResposta, { tipo: 'termo' }>;
      return {
        ...base,
        blocos: [
          { titulo: conteudo.titulo, texto: conteudo.texto, linhas: [] },
          {
            titulo: 'Assinatura',
            linhas: [
              { rotulo: 'Nome', valor: d.nome },
              ...(d.cpf ? [{ rotulo: 'CPF', valor: cpfComPontos(d.cpf) }] : []),
              { rotulo: 'Assinado em', valor: dataHoraBr(d.assinadoEm) },
              { rotulo: 'Código do texto (SHA-256)', valor: d.hash },
            ],
          },
        ],
      };
    }
    case 'diario': {
      const dias = (dados as Extract<DadosResposta, { tipo: 'diario' }>).dias;
      return {
        ...base,
        blocos: [...dias]
          .sort((a, b) => a.data.localeCompare(b.data))
          .map((d) => ({
            titulo: dataBr(d.data),
            linhas: [
              { rotulo: 'Humor', valor: ROTULOS_HUMOR[d.humor - 1] ?? String(d.humor) },
              ...(d.sono !== null ? [{ rotulo: 'Sono', valor: `${d.sono} h` }] : []),
              ...(d.nota ? [{ rotulo: 'Anotação', valor: d.nota }] : []),
            ],
          })),
      };
    }
  }
}

/** `2026-11-15T14:30:00.000Z` → `15/11/2026 às 11:30` (fuso de Brasília). */
export function dataHoraBr(iso: string, fuso = 'America/Sao_Paulo'): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('pt-BR', {
      timeZone: fuso,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return `${p.day}/${p.month}/${p.year} às ${p.hour}:${p.minute}`;
}

/** Nome do arquivo do PDF na pasta do paciente: `2026-11-15 Inventário de ansiedade.pdf`. */
export function nomeArquivoDocumento(doc: Pick<DocumentoPreenchido, 'titulo' | 'enviadoEm'>) {
  const dia = Number.isNaN(Date.parse(doc.enviadoEm)) ? '' : doc.enviadoEm.slice(0, 10);
  const titulo =
    doc.titulo
      .normalize('NFC')
      .replace(/\p{Cc}/gu, ' ')
      .replace(/[\\/:*?"<>|]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) || 'Documento';
  return `${dia ? `${dia} ` : ''}${titulo}.pdf`;
}
