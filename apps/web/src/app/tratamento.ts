// Flexão de gênero dos textos gerados. Os modelos são escritos no feminino ("a psicóloga");
// `flexionar` troca para como o profissional escolheu ser chamado.
import type { Genero } from '../banco/tratamento';

const MASC: [RegExp, string][] = [
  [/\bà psicóloga\b/g, 'ao psicólogo'],
  [/\bda psicóloga\b/g, 'do psicólogo'],
  [/\bna psicóloga\b/g, 'no psicólogo'],
  [/\bpela psicóloga\b/g, 'pelo psicólogo'],
  [/\bpsicóloga\b/g, 'psicólogo'],
  [/\bPsicóloga\b/g, 'Psicólogo'],
  [/\bda colega\b/g, 'do colega'],
  [/\ba colega\b/g, 'o colega'],
  [/\bà colega\b/g, 'ao colega'],
  [/\bque ela marca\b/g, 'que ele marca'],
  [/\bquando ela marca\b/g, 'quando ele marca'],
  [/\bdela\b/g, 'dele'],
  [/\bela\b/g, 'ele'],
];

const NEUTRO: [RegExp, string][] = [
  [/\bà psicóloga\b/g, 'ao(à) profissional de psicologia'],
  [/\bda psicóloga\b/g, 'do(a) profissional de psicologia'],
  [/\bna psicóloga\b/g, 'no(a) profissional de psicologia'],
  [/\bpela psicóloga\b/g, 'pelo(a) profissional de psicologia'],
  [/\ba psicóloga\b/g, 'o(a) profissional de psicologia'],
  [/\bpsicóloga\b/g, 'profissional de psicologia'],
  [/\bPsicóloga\b/g, 'Profissional de psicologia'],
  [/\bda colega\b/g, 'do(a) colega'],
  [/\ba colega\b/g, 'o(a) colega'],
  [/\bà colega\b/g, 'ao(à) colega'],
  [/\bdela\b/g, 'dele(a)'],
  [/\bquando ela\b/g, 'quando a pessoa'],
];

/** Troca o feminino do modelo pelo gênero escolhido. Feminino devolve o texto como está. */
export function flexionar(texto: string, genero: Genero | undefined): string {
  if (!genero || genero === 'f') return texto;
  return (genero === 'm' ? MASC : NEUTRO).reduce((t, [de, para]) => t.replace(de, para), texto);
}
