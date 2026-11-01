// IA do registro da sessão, sempre no próprio aparelho: grátis e o texto clínico nunca sai dele.
// Duas portas, nesta ordem:
// 1. A IA embutida do navegador (Prompt API, `LanguageModel`): Gemini Nano no Chrome do computador
//    (ADR 0017) e Phi no Edge. Nada a baixar além do que o navegador já traz.
// 2. Nos outros (Firefox, Safari, iPhone, Chrome do celular), um modelo aberto que o Psixia baixa
//    uma vez e roda pela placa de vídeo (ia-local.ts, ADR 0021).
// A IA só sugere: o texto dela aparece ao lado e só entra no registro se a psicóloga aceitar.
import { useEffect, useState } from 'react';
import { jaBaixado, type ModeloLocal, modeloLocal, pedirLocal } from './ia-local';

export type SituacaoIA = 'pronta' | 'baixar' | 'baixando' | 'indisponivel';
export type TarefaIA = 'organizar' | 'corrigir' | 'resumir' | 'plano';

type Disponibilidade = 'unavailable' | 'downloadable' | 'downloading' | 'available';
type SessaoModelo = { prompt(texto: string): Promise<string>; destroy(): void };
type OpcoesModelo = {
  initialPrompts?: { role: 'system'; content: string }[];
  expectedInputs?: { type: 'text'; languages: string[] }[];
  expectedOutputs?: { type: 'text'; languages: string[] }[];
  monitor?: (m: EventTarget) => void;
};
/** A Prompt API do Chrome (`LanguageModel`), do jeito que a página a enxerga. */
type ModeloDeLinguagem = {
  availability(opcoes?: OpcoesModelo): Promise<Disponibilidade>;
  create(opcoes?: OpcoesModelo): Promise<SessaoModelo>;
};

const modelo = (): ModeloDeLinguagem | undefined =>
  (globalThis as { LanguageModel?: ModeloDeLinguagem }).LanguageModel;

const PORTUGUES: OpcoesModelo = {
  expectedInputs: [{ type: 'text', languages: ['pt'] }],
  expectedOutputs: [{ type: 'text', languages: ['pt'] }],
};

const REGRAS =
  'Responda em português do Brasil, só com o texto pedido, sem introdução nem comentários. ' +
  'Use apenas o que está escrito: nunca invente fatos, falas, diagnósticos ou interpretações.';

export const INSTRUCOES: Record<TarefaIA, string> = {
  organizar:
    'Você ajuda uma psicóloga clínica a passar a limpo as anotações de uma sessão. Reescreva as ' +
    'anotações como um registro de evolução claro, em terceira pessoa, em parágrafos curtos, ' +
    `mantendo nomes, datas e números como estão. ${REGRAS}`,
  corrigir:
    'Corrija ortografia, acentuação, pontuação e concordância do texto. Não mude o sentido, não ' +
    `resuma e não acrescente nada. ${REGRAS}`,
  resumir:
    'Você ajuda uma psicóloga clínica a relembrar o caso antes de atender. Resuma os registros das ' +
    'últimas sessões em até 6 tópicos curtos: temas que se repetem, mudanças percebidas e o que ' +
    `ficou combinado ou pendente. ${REGRAS}`,
  plano:
    'Você ajuda uma psicóloga clínica a revisar o plano terapêutico. Compare o plano com os ' +
    'registros recentes e escreva, em tópicos curtos: o que parece avançar, o que parece parado e ' +
    `pontos do plano que talvez valha rever. É só uma sugestão para ela avaliar. ${REGRAS}`,
};

/** Com português declarado quando o Chrome aceita; senão, sem declarar (o modelo entende igual). */
async function opcoesQueServem(m: ModeloDeLinguagem): Promise<OpcoesModelo | null> {
  try {
    if ((await m.availability(PORTUGUES)) !== 'unavailable') return PORTUGUES;
    if ((await m.availability()) !== 'unavailable') return {};
  } catch {
    // Versões em que a API existe mas recusa as opções: trata como indisponível.
  }
  return null;
}

/** Qual IA este navegador usa: a embutida dele ou a que o Psixia baixa. */
export type MotorIA =
  | { tipo: 'navegador'; opcoes: OpcoesModelo }
  | { tipo: 'local'; modelo: ModeloLocal };

async function escolherMotor(): Promise<MotorIA | null> {
  const m = modelo();
  const opcoes = m && (await opcoesQueServem(m));
  if (opcoes) return { tipo: 'navegador', opcoes };
  const local = await modeloLocal();
  return local && { tipo: 'local', modelo: local };
}

// Escolhido uma vez por página; a ordem de preferência não muda enquanto ela está aberta.
let escolha: Promise<MotorIA | null> | undefined;
export const motorIA = () => {
  escolha ??= escolherMotor();
  return escolha;
};
/** Só para os testes, que trocam a API de mentira entre um caso e outro. */
export const esquecerMotor = () => {
  escolha = undefined;
};

async function conferir(): Promise<SituacaoIA> {
  const motor = await motorIA();
  if (!motor) return 'indisponivel';
  if (motor.tipo === 'local') return jaBaixado(motor.modelo) ? 'pronta' : 'baixar';
  const d = await (modelo() as ModeloDeLinguagem).availability(motor.opcoes);
  return d === 'available' ? 'pronta' : d === 'downloading' ? 'baixando' : 'baixar';
}

/** Em alguns Chromes a API existe mas nunca responde: depois de 3 s, conta como indisponível. */
export function situacaoIA(espera = 3_000): Promise<SituacaoIA> {
  return Promise.race([
    conferir(),
    new Promise<SituacaoIA>((ok) => setTimeout(() => ok('indisponivel'), espera)),
  ]);
}

/**
 * Faz uma tarefa com a IA do aparelho. Na primeira vez o navegador ou o Psixia baixa o modelo
 * (de 700 MB a 2 GB); `aoBaixar` recebe o andamento de 0 a 1.
 */
export async function pedirIA(
  tarefa: TarefaIA,
  texto: string,
  aoBaixar?: (fracao: number) => void,
): Promise<string> {
  return pedirIAComInstrucao(INSTRUCOES[tarefa], texto, aoBaixar);
}

/** O mesmo, com uma instrução própria (ex.: montar um questionário a partir de um PDF). */
export async function pedirIAComInstrucao(
  instrucao: string,
  texto: string,
  aoBaixar?: (fracao: number) => void,
): Promise<string> {
  const motor = await motorIA();
  if (!motor) throw new Error('não há IA disponível neste navegador.');
  if (motor.tipo === 'local')
    return (await pedirLocal(motor.modelo, instrucao, texto, aoBaixar)).trim();
  const sessao = await (modelo() as ModeloDeLinguagem).create({
    ...motor.opcoes,
    initialPrompts: [{ role: 'system', content: instrucao }],
    monitor: (alvo) =>
      alvo.addEventListener('downloadprogress', (e) =>
        aoBaixar?.((e as Event & { loaded: number }).loaded),
      ),
  });
  try {
    return (await sessao.prompt(texto)).trim();
  } finally {
    sessao.destroy();
  }
}

/** Situação da IA, conferida uma vez por tela, e qual IA é (para os avisos). */
export function useSituacaoIA(): [
  SituacaoIA | undefined,
  (s: SituacaoIA) => void,
  MotorIA | null | undefined,
] {
  const [situacao, setSituacao] = useState<SituacaoIA>();
  const [motor, setMotor] = useState<MotorIA | null>();
  useEffect(() => {
    let vivo = true;
    situacaoIA().then(
      (s) => vivo && setSituacao(s),
      () => vivo && setSituacao('indisponivel'),
    );
    motorIA().then(
      (m) => vivo && setMotor(m),
      () => vivo && setMotor(null),
    );
    return () => {
      vivo = false;
    };
  }, []);
  return [situacao, setSituacao, motor];
}

/** Os registros mais recentes, com data, para resumir ou revisar o plano. */
export function textoDosRegistros(
  sessoes: readonly { data: string | null; evolucao: string | null }[],
  quantos = 6,
): string {
  return sessoes
    .filter((s) => s.evolucao?.trim())
    .slice(0, quantos)
    .reverse()
    .map(
      (s) =>
        `Sessão de ${s.data ? s.data.split('-').reverse().join('/') : 'data não informada'}:\n${s.evolucao?.trim()}`,
    )
    .join('\n\n');
}
