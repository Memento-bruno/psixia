// O conteúdo do relatório de um formulário (anamnese, histórico ou outro) de um paciente: as
// perguntas na ordem do formulário com que a resposta foi preenchida (a foto da versão, se o
// formulário mudou depois) e as respostas em texto. O PDF é montado na tela (documentos/).
import { type Banco, valor } from '@psieasy/db';
import {
  estruturaDaVersao,
  idModelo,
  lerValores,
  type QualModelo,
  respostaAtual,
  temValor,
  textoDoValor,
} from './formularios';

export type OpcoesRelatorio = {
  /** Deixa de fora as perguntas sem resposta (padrão). */
  soRespondidas: boolean;
  /** Campos sensíveis só entram se a psicóloga escolher (plano §6.2). */
  incluirSensiveis: boolean;
};

export type ConteudoRelatorio = {
  modelo: string;
  paciente: { nome: string; codigo: string; nascimento: string | null };
  preenchidoEm: string | null;
  versao: number;
  secoes: { titulo: string; itens: { pergunta: string; resposta: string }[] }[];
  /** Quantos campos sensíveis com resposta ficaram de fora. */
  sensiveisOmitidos: number;
};

export function conteudoRelatorio(
  banco: Banco,
  pacienteId: string,
  qual: QualModelo,
  opcoes: OpcoesRelatorio,
): ConteudoRelatorio {
  const modeloId = idModelo(banco, qual);
  const paciente = banco.all<{
    nome: string;
    codigo: string;
    nascimento: string | null;
    nascimento_confirmado: number;
  }>('SELECT nome, codigo, nascimento, nascimento_confirmado FROM pacientes WHERE id = ?', [
    pacienteId,
  ])[0];
  if (!paciente) throw new Error('Paciente não encontrado.');
  const resposta = respostaAtual(banco, modeloId, pacienteId);
  if (!resposta) throw new Error('Este formulário ainda não foi preenchido para o paciente.');
  const versao = Number(resposta.versao_modelo);
  const valores = lerValores(banco, resposta.id);
  let sensiveisOmitidos = 0;
  const secoes = estruturaDaVersao(banco, modeloId, versao)
    .secoes.map((s) => ({
      titulo: s.titulo,
      itens: s.campos.flatMap((c) => {
        if (c.tipo === 'instrucao') return [];
        const v = valores[c.id];
        // Pergunta condicional cuja condição não foi marcada "sim" não entra.
        if (c.mostrarSe && valores[c.mostrarSe]?.sim !== true && !temValor(v)) return [];
        if (c.sensivel && !opcoes.incluirSensiveis) {
          if (temValor(v)) sensiveisOmitidos++;
          return [];
        }
        const texto = v ? textoDoValor(c, v) : '';
        if (!texto && opcoes.soRespondidas) return [];
        return [{ pergunta: c.rotulo, resposta: texto || '—' }];
      }),
    }))
    .filter((s) => s.itens.length > 0);
  return {
    modelo:
      valor<string>(banco, 'SELECT nome FROM modelos_formulario WHERE id = ?', [modeloId]) ?? '',
    paciente: {
      nome: paciente.nome,
      codigo: paciente.codigo,
      nascimento: Number(paciente.nascimento_confirmado) === 1 ? paciente.nascimento : null,
    },
    preenchidoEm: resposta.preenchido_em,
    versao,
    secoes,
    sensiveisOmitidos,
  };
}
