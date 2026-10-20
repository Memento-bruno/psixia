// Gerador de pacientes e sessões SINTÉTICOS. Nada aqui vem do banco real.
// Determinístico (semente fixa) para que todo aparelho gere exatamente os mesmos dados.

const PRIMEIROS = [
  'Ana',
  'Bruna',
  'Carla',
  'Daniel',
  'Eduardo',
  'Fernanda',
  'Gabriel',
  'Helena',
  'Igor',
  'Júlia',
  'Kátia',
  'Lucas',
  'Marina',
  'Nicolas',
  'Otávio',
  'Paula',
  'Rafael',
  'Sofia',
  'Tiago',
  'Vitória',
];
const SOBRENOMES = [
  'Almeida',
  'Barbosa',
  'Cardoso',
  'Duarte',
  'Esteves',
  'Ferraz',
  'Gonçalves',
  'Henriques',
  'Junqueira',
  'Lacerda',
  'Macedo',
  'Nogueira',
  'Oliveira',
  'Pacheco',
  'Queiroz',
  'Rezende',
];

export interface PacienteSintetico {
  id: string;
  codigo: string;
  nome: string;
  nascimento: string;
  evolucao: string;
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rand: () => number, list: readonly T[]): T {
  return list[Math.floor(rand() * list.length)] as T;
}

/** Texto que a prova procura nos bytes do arquivo: se aparecer, o arquivo NÃO está cifrado. */
export const MARCADOR_TEXTO_CLINICO = 'MARCADOR-SINTETICO-EVOLUCAO';

export function gerarPacientes(total: number, seed = 20261020): PacienteSintetico[] {
  const rand = mulberry32(seed);
  return Array.from({ length: total }, (_, i) => {
    const ano = 1950 + Math.floor(rand() * 60);
    const mes = String(1 + Math.floor(rand() * 12)).padStart(2, '0');
    const dia = String(1 + Math.floor(rand() * 28)).padStart(2, '0');
    return {
      id: crypto.randomUUID(),
      codigo: `P${String(i + 1).padStart(6, '0')}`,
      nome: `${pick(rand, PRIMEIROS)} ${pick(rand, SOBRENOMES)} ${pick(rand, SOBRENOMES)}`,
      nascimento: `${ano}-${mes}-${dia}`,
      evolucao: `${MARCADOR_TEXTO_CLINICO} paciente ${i + 1}: relato sintético de sessão, sem dado real.`,
    };
  });
}
