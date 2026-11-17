// Palavras mais frequentes nas evoluções e objetivos (a "nuvem de palavras" do app antigo, §9.6).
// Cada palavra conta uma vez por sessão. Diferente do antigo, já vem com uma lista de palavras comuns
// do português para "que", "com" e "para" não dominarem; a psicóloga ainda pode ignorar outras.
import type { Banco } from '@psixia/db';
import { deLista, diferencas, gravarItens, type ListaPorItem, lerItens } from './itensConfig';

const COMUNS = new Set(
  `que com para não nao uma uns umas por mais mas como dos das nos nas pelo pela pelos pelas
  ele ela eles elas seu sua seus suas sobre isso esse essa este esta isto aquele aquela muito
  muita muitos muitas tem ter teve tinha foi era ser são sao está esta estava estão estao
  também tambem quando onde quem qual quais porque pois então entao ainda já mesmo mesma
  bem até ate sem entre depois antes hoje ontem sempre nunca cada outro outra outros outras
  pode podem fazer faz fez vai vou vem há ha lhe lhes meu minha meus minhas nosso nossa
  aos àquele num numa sua dia dias vez vezes forma sessão sessao paciente pac relata relatou
  diz disse sobre the and`
    .split(/\s+/)
    .filter(Boolean),
);

/** Chave em `configuracoes` com as palavras que a psicóloga mandou ignorar (lista em JSON). */
export const CHAVE_IGNORADAS = 'palavras.ignoradas';

const emOrdem = (palavras: Iterable<string>) =>
  [...palavras].sort((a, b) => a.localeCompare(b, 'pt-BR'));

/** Uma palavra por linha (ver itensConfig.ts): as ignoradas em dois aparelhos ficam todas. */
export const IGNORADAS: ListaPorItem = {
  chave: CHAVE_IGNORADAS,
  doLegado: deLista(
    (p: string) => p,
    () => true,
  ),
  paraLegado: (itens) => emOrdem(itens.keys()),
};

export function palavrasIgnoradas(banco: Banco): string[] {
  return emOrdem(lerItens(banco, IGNORADAS).keys());
}

export function salvarPalavrasIgnoradas(
  banco: Banco,
  palavras: readonly string[],
  agora = new Date(),
) {
  const limpas = new Set(palavras.map((p) => p.toLocaleLowerCase('pt-BR').trim()).filter(Boolean));
  // Só as que entraram e as que saíram.
  const nova = new Map<string, unknown>([...limpas].map((p) => [p, true]));
  gravarItens(banco, IGNORADAS, diferencas(lerItens(banco, IGNORADAS), nova), agora);
}

export function contarPalavras(
  textos: readonly (string | null)[][],
  ignoradas: readonly string[] = [],
  limite = 30,
): { palavra: string; sessoes: number }[] {
  const fora = new Set(ignoradas.map((p) => p.toLocaleLowerCase('pt-BR').trim()));
  const contagem = new Map<string, number>();
  for (const partes of textos) {
    const vistas = new Set<string>();
    for (const t of partes) {
      if (!t) continue;
      for (const m of t.toLocaleLowerCase('pt-BR').matchAll(/[\p{L}\p{N}]+/gu)) {
        const p = m[0];
        if (p.length <= 2 || p.length > 30 || /\d/.test(p) || COMUNS.has(p) || fora.has(p))
          continue;
        vistas.add(p);
      }
    }
    for (const p of vistas) contagem.set(p, (contagem.get(p) ?? 0) + 1);
  }
  return [...contagem]
    .map(([palavra, sessoes]) => ({ palavra, sessoes }))
    .sort((a, b) => b.sessoes - a.sessoes || a.palavra.localeCompare(b.palavra, 'pt-BR'))
    .slice(0, limite);
}

/** Do ano (`AAAA`) ou de todos os anos, de todos os pacientes ou de um. */
export function palavrasFrequentes(
  banco: Banco,
  filtro: { ano?: string; mes?: string; mesAte?: string; pacienteId?: string },
): { palavra: string; sessoes: number }[] {
  // Paciente na lixeira sai da nuvem de palavras, como sai da lista e dos números do painel.
  const onde = [
    'excluido_em IS NULL',
    'paciente_id IN (SELECT id FROM pacientes WHERE excluido_em IS NULL)',
  ];
  const params: string[] = [];
  if (filtro.mesAte && filtro.mes) {
    onde.push('substr(data, 6, 2) BETWEEN ? AND ?');
    params.push(filtro.mes, filtro.mesAte);
    if (filtro.ano) {
      onde.push('data LIKE ?');
      params.push(`${filtro.ano}-%`);
    }
  } else if (filtro.ano || filtro.mes) {
    onde.push('data LIKE ?');
    params.push(`${filtro.ano ?? '____'}-${filtro.mes ?? '__'}-%`);
  }
  if (filtro.pacienteId) {
    onde.push('paciente_id = ?');
    params.push(filtro.pacienteId);
  }
  const linhas = banco.all<{ evolucao: string | null; objetivo: string | null }>(
    `SELECT evolucao, objetivo FROM sessoes WHERE ${onde.join(' AND ')}`,
    params,
  );
  return contarPalavras(
    linhas.map((l) => [l.evolucao, l.objetivo]),
    palavrasIgnoradas(banco),
  );
}
