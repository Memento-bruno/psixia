// Pacote para supervisão (06/11): antes de sair do aparelho, os registros escolhidos passam por
// uma troca de dados que identificam a pessoa (nomes, lugares, datas exatas, CPF, telefone,
// e-mail) por marcadores. Duas etapas: regras fixas (sempre, sem IA) e, quando há IA no aparelho,
// a IA só APONTA nomes e lugares que as regras não pegam; quem troca é o código, para a IA nunca
// reescrever o texto clínico. A psicóloga revisa lado a lado e pode acrescentar ou tirar trocas.
import { REGRAS } from './ia';

export type TipoTroca = 'paciente' | 'pessoa' | 'lugar' | 'data' | 'documento' | 'contato';
export type Troca = { original: string; marcador: string; tipo: TipoTroca };

const ROTULO: Record<TipoTroca, string> = {
  paciente: 'PACIENTE',
  pessoa: 'PESSOA',
  lugar: 'LUGAR',
  data: 'DATA',
  documento: 'DOCUMENTO',
  contato: 'CONTATO',
};

const MESES =
  'janeiro|fevereiro|março|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro';

/** Padrões que sempre saem, sem precisar de IA. */
const PADROES: readonly { tipo: TipoTroca; re: RegExp }[] = [
  { tipo: 'documento', re: /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g }, // CPF
  { tipo: 'documento', re: /\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g }, // CNPJ
  { tipo: 'documento', re: /\b\d{5}-\d{3}\b/g }, // CEP
  { tipo: 'contato', re: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g }, // e-mail
  { tipo: 'contato', re: /(?:\+?55\s?)?(?:\(?\d{2}\)?\s?)?9?\d{4}[-\s]?\d{4}\b/g }, // telefone
  { tipo: 'contato', re: /https?:\/\/\S+/g },
  { tipo: 'data', re: /\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g },
  { tipo: 'data', re: /\b\d{4}-\d{2}-\d{2}\b/g },
  {
    tipo: 'data',
    re: new RegExp(`\\b\\d{1,2}(?:º)? de (?:${MESES})(?: de \\d{4})?\\b`, 'gi'),
  },
];

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Procura a palavra inteira, sem diferenciar maiúsculas (letras acentuadas contam como letra). */
const regexDaPalavra = (p: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])${escapar(p)}(?![\\p{L}\\p{N}])`, 'giu');

/** Palavras do nome que identificam (sem "da", "de", "dos"…). */
function partesDoNome(nome: string): string[] {
  return nome
    .split(/\s+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 2 && !/^(d[aeo]s?|e)$/i.test(p));
}

export type Conhecidos = {
  /** Nome do paciente. */
  paciente: string;
  /** Outras pessoas já conhecidas (contato de emergência…). */
  pessoas?: readonly (string | null)[];
  /** Lugares já conhecidos (cidade de nascimento, profissão não; só lugar). */
  lugares?: readonly (string | null)[];
};

/** Junta trocas sem repetir o mesmo original e numera os marcadores (PESSOA 1, PESSOA 2…). */
export function numerar(trocas: readonly Omit<Troca, 'marcador'>[]): Troca[] {
  const vistos = new Map<string, Troca>();
  const contagem: Partial<Record<TipoTroca, number>> = {};
  for (const t of trocas) {
    const chave = t.original.toLocaleLowerCase('pt-BR');
    if (!t.original.trim() || vistos.has(chave)) continue;
    let marcador = `[${ROTULO[t.tipo]}]`;
    if (t.tipo === 'pessoa' || t.tipo === 'lugar') {
      const n = (contagem[t.tipo] ?? 0) + 1;
      contagem[t.tipo] = n;
      marcador = `[${ROTULO[t.tipo]} ${n}]`;
    }
    vistos.set(chave, { ...t, marcador });
  }
  return [...vistos.values()];
}

/** As trocas que as regras encontram, sem IA. */
export function trocasAutomaticas(texto: string, c: Conhecidos): Troca[] {
  const r: Omit<Troca, 'marcador'>[] = [];
  const paciente = c.paciente.trim();
  if (paciente) {
    r.push({ original: paciente, tipo: 'paciente' });
    for (const p of partesDoNome(paciente)) r.push({ original: p, tipo: 'paciente' });
  }
  for (const pessoa of c.pessoas ?? []) {
    if (!pessoa?.trim()) continue;
    r.push({ original: pessoa.trim(), tipo: 'pessoa' });
  }
  for (const lugar of c.lugares ?? [])
    if (lugar?.trim()) r.push({ original: lugar.trim(), tipo: 'lugar' });
  for (const { tipo, re } of PADROES)
    for (const m of texto.matchAll(re)) r.push({ original: m[0].trim(), tipo });
  // Pessoas conhecidas: o primeiro nome também, com o mesmo marcador.
  const numeradas = numerar(r);
  const extras: Troca[] = [];
  for (const t of numeradas)
    if (t.tipo === 'pessoa')
      for (const p of partesDoNome(t.original).slice(0, 1))
        if (!numeradas.some((x) => x.original.toLowerCase() === p.toLowerCase()))
          extras.push({ ...t, original: p });
  return [...numeradas, ...extras];
}

/** Aplica as trocas, das mais longas para as mais curtas (o nome inteiro antes do primeiro nome). */
export function aplicarTrocas(texto: string, trocas: readonly Troca[]): string {
  let r = texto;
  for (const t of [...trocas].sort((a, b) => b.original.length - a.original.length)) {
    if (!t.original.trim()) continue;
    const re =
      /^[\p{L}\p{N}]/u.test(t.original) && /[\p{L}\p{N}]$/u.test(t.original)
        ? regexDaPalavra(t.original)
        : new RegExp(escapar(t.original), 'g');
    r = r.replace(re, t.marcador);
  }
  return r;
}

export const INSTRUCAO_PSEUDONIMIZAR =
  'Você ajuda uma psicóloga a tirar dados que identificam pessoas de um texto antes de mandá-lo ' +
  'para supervisão. Liste TODOS os nomes de pessoas (inclusive apelidos e primeiros nomes), ' +
  'lugares (cidades, bairros, ruas, escolas, empresas, hospitais) e datas exatas que aparecem no ' +
  'texto. Uma linha por item, assim: "pessoa: Fulano", "lugar: Tal lugar", "data: 12 de maio". ' +
  'Copie cada item exatamente como está escrito. Não escreva mais nada. Se não houver nenhum, ' +
  `responda "nenhum". ${REGRAS}`;

/** Lê a lista da IA ("pessoa: X", "lugar: Y"). Só aceita o que aparece mesmo no texto. */
export function lerListaIA(resposta: string, texto: string): Omit<Troca, 'marcador'>[] {
  const tipos: Record<string, TipoTroca> = {
    pessoa: 'pessoa',
    nome: 'pessoa',
    lugar: 'lugar',
    local: 'lugar',
    data: 'data',
  };
  const r: Omit<Troca, 'marcador'>[] = [];
  for (const linha of resposta.split('\n')) {
    const m = /^\s*[-*•]?\s*(pessoa|nome|lugar|local|data)\s*:\s*(.+?)\s*$/i.exec(linha);
    if (!m) continue;
    const tipo = tipos[(m[1] ?? '').toLowerCase()];
    const original = (m[2] ?? '').replace(/^["“']|["”'.]$/g, '').trim();
    if (!tipo || original.length < 2) continue;
    if (!regexDaPalavra(original).test(texto)) continue;
    r.push({ original, tipo });
  }
  return r;
}

/** Junta as trocas automáticas com as da IA (e as que a psicóloga acrescentou), renumerando. */
export function juntarTrocas(...listas: readonly (readonly Omit<Troca, 'marcador'>[])[]): Troca[] {
  return numerar(listas.flat());
}

/** "Sessão 3 · 2 semanas depois da 1ª": em vez da data exata. */
export function rotuloRelativo(datas: readonly (string | null)[], i: number): string {
  const primeira = datas.find(Boolean);
  const d = datas[i];
  const n = i + 1;
  if (!primeira || !d || i === 0) return `Sessão ${n}`;
  const dias = Math.round(
    (Date.parse(`${d}T12:00:00Z`) - Date.parse(`${primeira}T12:00:00Z`)) / 86_400_000,
  );
  const quando =
    dias < 14
      ? `${dias} ${dias === 1 ? 'dia' : 'dias'}`
      : dias < 70
        ? `${Math.round(dias / 7)} semanas`
        : `${Math.round(dias / 30.4)} meses`;
  return `Sessão ${n} · ${quando} depois da 1ª`;
}
