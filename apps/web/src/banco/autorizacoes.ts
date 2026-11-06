// Autorizações do convênio (Grupo F, pedido do Bruno, 06/11): para cada paciente de convênio, a
// guia (número e senha), quantas sessões foram autorizadas e até quando valem. O quanto já foi
// usado é contado das sessões (app/autorizacoes.ts), nunca digitado: assim não desencontra.
import { type Banco, inserir, schema, uuidv7, valor } from '@psixia/db';
import { ErroValidacao } from './pacientes';

export type DadosAutorizacao = {
  pacienteId: string;
  convenioId: string;
  numeroGuia: string | null;
  senha: string | null;
  carteira: string | null;
  sessoesAutorizadas: number;
  /** `AAAA-MM-DD`. */
  inicio: string;
  /** `AAAA-MM-DD`; vazio = sem validade escrita na guia. */
  validade: string | null;
  /** Código TUSS do procedimento. */
  codigoProcedimento: string | null;
  valorCentavos: number | null;
  observacao: string | null;
};

export type Autorizacao = DadosAutorizacao & { id: string };

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const limpo = (s: string | null | undefined) => (s?.trim() ? s.trim() : null);

/** As autorizações de um paciente, ou de todos (sem `pacienteId`). */
export function listarAutorizacoes(banco: Banco, pacienteId?: string): Autorizacao[] {
  return banco
    .all<{
      id: string;
      paciente_id: string;
      convenio_id: string;
      numero_guia: string | null;
      senha: string | null;
      carteira: string | null;
      sessoes_autorizadas: number;
      inicio: string;
      validade: string | null;
      codigo_procedimento: string | null;
      valor_centavos: number | null;
      observacao: string | null;
    }>(
      `SELECT a.id, a.paciente_id, a.convenio_id, a.numero_guia, a.senha, a.carteira,
              a.sessoes_autorizadas, a.inicio, a.validade, a.codigo_procedimento,
              a.valor_centavos, a.observacao
         FROM autorizacoes_convenio a JOIN pacientes p ON p.id = a.paciente_id
        WHERE a.excluido_em IS NULL AND p.excluido_em IS NULL
          ${pacienteId ? 'AND a.paciente_id = ?' : ''}
        ORDER BY a.inicio, a.criado_em`,
      pacienteId ? [pacienteId] : [],
    )
    .map((a) => ({
      id: a.id,
      pacienteId: a.paciente_id,
      convenioId: a.convenio_id,
      numeroGuia: a.numero_guia,
      senha: a.senha,
      carteira: a.carteira,
      sessoesAutorizadas: Number(a.sessoes_autorizadas),
      inicio: a.inicio,
      validade: a.validade,
      codigoProcedimento: a.codigo_procedimento,
      valorCentavos: a.valor_centavos === null ? null : Number(a.valor_centavos),
      observacao: a.observacao,
    }));
}

export function validarAutorizacao(banco: Banco, d: DadosAutorizacao): DadosAutorizacao {
  const erros: Record<string, string> = {};
  if (!valor(banco, 'SELECT 1 FROM pacientes WHERE id = ? AND excluido_em IS NULL', [d.pacienteId]))
    erros.paciente = 'Paciente não encontrado.';
  if (!valor(banco, 'SELECT 1 FROM convenios WHERE id = ? AND excluido_em IS NULL', [d.convenioId]))
    erros.convenioId = 'Escolha o convênio.';
  if (!Number.isInteger(d.sessoesAutorizadas) || d.sessoesAutorizadas < 1)
    erros.sessoesAutorizadas = 'Diga quantas sessões foram autorizadas.';
  else if (d.sessoesAutorizadas > 999) erros.sessoesAutorizadas = 'Número alto demais.';
  if (!DATA.test(d.inicio)) erros.inicio = 'Diga desde quando vale.';
  if (d.validade && !DATA.test(d.validade)) erros.validade = 'Data inválida.';
  else if (d.validade && DATA.test(d.inicio) && d.validade < d.inicio)
    erros.validade = 'A validade é antes do início.';
  const codigo = limpo(d.codigoProcedimento);
  if (codigo && !/^\d{8}$/.test(codigo)) erros.codigoProcedimento = 'O código TUSS tem 8 números.';
  if (d.valorCentavos !== null && (!Number.isInteger(d.valorCentavos) || d.valorCentavos < 0))
    erros.valorCentavos = 'Valor inválido.';
  if (Object.keys(erros).length) throw new ErroValidacao(erros);
  return {
    pacienteId: d.pacienteId,
    convenioId: d.convenioId,
    numeroGuia: limpo(d.numeroGuia),
    senha: limpo(d.senha),
    carteira: limpo(d.carteira),
    sessoesAutorizadas: d.sessoesAutorizadas,
    inicio: d.inicio,
    validade: d.validade || null,
    codigoProcedimento: codigo,
    valorCentavos: d.valorCentavos || null,
    observacao: limpo(d.observacao),
  };
}

/** Cria (`id` nulo) ou edita; devolve o id. */
export function salvarAutorizacao(
  banco: Banco,
  id: string | null,
  dados: DadosAutorizacao,
  agora = new Date(),
): string {
  const d = validarAutorizacao(banco, dados);
  const iso = agora.toISOString();
  const colunas = {
    paciente_id: d.pacienteId,
    convenio_id: d.convenioId,
    numero_guia: d.numeroGuia,
    senha: d.senha,
    carteira: d.carteira,
    sessoes_autorizadas: d.sessoesAutorizadas,
    inicio: d.inicio,
    validade: d.validade,
    codigo_procedimento: d.codigoProcedimento,
    valor_centavos: d.valorCentavos,
    observacao: d.observacao,
  };
  if (id) {
    banco.run(
      `UPDATE autorizacoes_convenio SET paciente_id = ?, convenio_id = ?, numero_guia = ?,
         senha = ?, carteira = ?, sessoes_autorizadas = ?, inicio = ?, validade = ?,
         codigo_procedimento = ?, valor_centavos = ?, observacao = ?, atualizado_em = ?
       WHERE id = ? AND excluido_em IS NULL`,
      [...Object.values(colunas), iso, id],
    );
    return id;
  }
  const novo = uuidv7();
  inserir(banco, schema.autorizacoes_convenio, {
    id: novo,
    criado_em: iso,
    atualizado_em: iso,
    ...colunas,
  });
  return novo;
}

export function excluirAutorizacao(banco: Banco, id: string, agora = new Date()) {
  const iso = agora.toISOString();
  banco.run('UPDATE autorizacoes_convenio SET excluido_em = ?, atualizado_em = ? WHERE id = ?', [
    iso,
    iso,
    id,
  ]);
}
