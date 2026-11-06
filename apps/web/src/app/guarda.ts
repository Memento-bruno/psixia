// Antes de mandar para a lixeira: a mesma pergunta de sempre e, se o prontuário ainda está nos 5
// anos de guarda (Res. CFP 01/2009), o aviso com as datas, pedindo a confirmação explícita.
import { pedir } from '../banco/cliente';
import type { AvisoGuarda } from '../banco/conformidade';
import { perguntaAntesDeApagar } from './conformidade';

export async function confirmarApagar(
  pergunta: string,
  alvo: { pacienteId?: string; sessaoIds?: string[]; anexoIds?: string[] },
): Promise<boolean> {
  // Sem a resposta do banco, a pergunta continua (nunca trava a lixeira por causa do aviso).
  const avisos = await pedir('avisoDeGuarda', alvo).catch((): AvisoGuarda[] => []);
  return window.confirm(perguntaAntesDeApagar(pergunta, avisos));
}
