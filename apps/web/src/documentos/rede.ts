// Categorias da rede de encaminhamento e os campos da carta, sem banco (servem à tela e ao worker).

export const CATEGORIAS_REDE = {
  psiquiatra: 'Psiquiatra',
  caps: 'CAPS',
  neurologista: 'Neurologista',
  psicologo: 'Psicóloga(o)',
  clinico: 'Clínico geral',
  nutricionista: 'Nutricionista',
  fonoaudiologo: 'Fonoaudióloga(o)',
  terapeuta_ocupacional: 'Terapeuta ocupacional',
  assistencia_social: 'Assistência social (CRAS/CREAS)',
  outro: 'Outro',
} as const;
export type CategoriaRede = keyof typeof CATEGORIAS_REDE;

/** Os campos da carta de encaminhamento a partir do contato escolhido. */
export function camposDoContato(c: {
  nome: string;
  categoria: CategoriaRede;
  registro: string | null;
  servico: string | null;
  telefone: string | null;
  email: string | null;
  endereco: string | null;
}): Record<string, string> {
  const categoria = CATEGORIAS_REDE[c.categoria];
  return {
    destino: c.nome,
    destino_categoria: [c.categoria === 'outro' ? null : categoria, c.registro, c.servico]
      .filter(Boolean)
      .join(' · '),
    destino_contato: [c.telefone, c.email, c.endereco].filter(Boolean).join(' · '),
  };
}
