// Pedidos de horário da agenda pública (ADR 0028, fase 6): a ficha aberta no banco dela, a lista da
// tela "Pedidos de horário", cadastrar quem pediu (ou achar quem já é paciente pelo CPF) e marcar
// como agendado, recusado ou arquivado. Nada vira sessão sozinho: a psicóloga confirma.
//
// Guarda (o que a página promete no consentimento): pedido que não virou atendimento tem os dados
// pessoais apagados em 90 dias; o que virou fica com o paciente (5 anos, regra do CFP).
import { formatarCpf } from '@psixia/core';
import { type Banco, emTransacao, valor } from '@psixia/db';
import { criarPaciente, type DadosPaciente } from './pacientes';

export type SituacaoPedido = 'novo' | 'agendado' | 'recusado' | 'arquivado';

export type PedidoHorario = {
  id: string;
  recebidoEm: string;
  linkId: string;
  data: string;
  minuto: number;
  duracaoMin: number;
  para: 'si' | 'menor';
  nome: string;
  cpf: string;
  email: string;
  celular: string;
  menorNome: string | null;
  menorNascimento: string | null;
  consentimento: string;
  contatoFuturo: boolean;
  situacao: SituacaoPedido;
  pacienteId: string | null;
  sessaoId: string | null;
  resolvidoEm: string | null;
};

/** Pedido que não virou atendimento: dados pessoais apagados depois disso (consentimento). */
export const GUARDAR_PEDIDO_DIAS = 90;

type Linha = Record<string, string | number | null>;

const doBanco = (l: Linha): PedidoHorario => ({
  id: String(l.id),
  recebidoEm: String(l.recebido_em),
  linkId: String(l.link_id),
  data: String(l.data),
  minuto: Number(l.minuto),
  duracaoMin: Number(l.duracao_min),
  para: l.para === 'menor' ? 'menor' : 'si',
  nome: String(l.nome),
  cpf: String(l.cpf),
  email: String(l.email),
  celular: String(l.celular),
  menorNome: (l.menor_nome as string | null) ?? null,
  menorNascimento: (l.menor_nascimento as string | null) ?? null,
  consentimento: String(l.consentimento),
  contatoFuturo: Number(l.contato_futuro) === 1,
  situacao: (l.situacao as SituacaoPedido) ?? 'novo',
  pacienteId: (l.paciente_id as string | null) ?? null,
  sessaoId: (l.sessao_id as string | null) ?? null,
  resolvidoEm: (l.resolvido_em as string | null) ?? null,
});

/** Apaga os dados pessoais dos pedidos que não viraram atendimento e passaram do prazo. */
export function limparPedidosAntigos(banco: Banco, agora = new Date()): number {
  const corte = new Date(agora.getTime() - GUARDAR_PEDIDO_DIAS * 86_400_000).toISOString();
  const ids = banco
    .all<{ id: string }>(
      `SELECT id FROM pedidos_horario WHERE excluido_em IS NULL AND situacao <> 'agendado'
       AND recebido_em < ?`,
      [corte],
    )
    .map((l) => l.id);
  const iso = agora.toISOString();
  for (const id of ids)
    banco.run(
      `UPDATE pedidos_horario SET nome = '', cpf = '', email = '', celular = '', menor_nome = NULL,
       menor_nascimento = NULL, excluido_em = ?, atualizado_em = ? WHERE id = ?`,
      [iso, iso, id],
    );
  return ids.length;
}

export function listarPedidosHorario(banco: Banco, agora = new Date()): PedidoHorario[] {
  limparPedidosAntigos(banco, agora);
  return banco
    .all<Linha>('SELECT * FROM pedidos_horario WHERE excluido_em IS NULL ORDER BY recebido_em DESC')
    .map(doBanco);
}

export const contarPedidosNovos = (banco: Banco): number =>
  valor<number>(
    banco,
    "SELECT COUNT(*) FROM pedidos_horario WHERE excluido_em IS NULL AND situacao = 'novo'",
  ) ?? 0;

function obter(banco: Banco, id: string): PedidoHorario {
  const l = banco.all<Linha>('SELECT * FROM pedidos_horario WHERE id = ? AND excluido_em IS NULL', [
    id,
  ])[0];
  if (!l) throw new Error('Pedido não encontrado.');
  return doBanco(l);
}

const DADOS_VAZIOS: Omit<DadosPaciente, 'nome'> = {
  nascimento: null,
  sexo: null,
  escolaridade: null,
  formacao: null,
  profissao: null,
  nacionalidade: null,
  naturalidade: null,
  cpf: null,
  email: null,
  celular: null,
  valor_sessao_centavos: null,
  status: 'ativo',
  contato_nome: null,
  contato_telefone: null,
};

/**
 * Cadastra quem pediu (o cadastro rápido, com os dados da ficha) ou acha quem já é paciente: pelo
 * CPF, ou, no caso de menor, pelo nome e nascimento. Para menor, o paciente é o menor; o responsável
 * fica como contato e como quem paga (sai no recibo).
 */
export function cadastrarDoPedido(
  banco: Banco,
  id: string,
  agora = new Date(),
): { pacienteId: string; jaEra: boolean } {
  const p = obter(banco, id);
  return emTransacao(banco, () => {
    let pacienteId: string | undefined;
    if (p.para === 'si')
      pacienteId =
        valor<string>(
          banco,
          'SELECT id FROM pacientes WHERE cpf = ? AND excluido_em IS NULL ORDER BY criado_em LIMIT 1',
          [p.cpf],
        ) ?? undefined;
    else if (p.menorNome && p.menorNascimento)
      pacienteId =
        valor<string>(
          banco,
          `SELECT id FROM pacientes WHERE nome = ? COLLATE NOCASE AND nascimento = ?
           AND excluido_em IS NULL LIMIT 1`,
          [p.menorNome, p.menorNascimento],
        ) ?? undefined;
    const jaEra = !!pacienteId;
    if (!pacienteId) {
      const dados: DadosPaciente =
        p.para === 'si'
          ? { ...DADOS_VAZIOS, nome: p.nome, cpf: p.cpf, email: p.email, celular: p.celular }
          : {
              ...DADOS_VAZIOS,
              nome: p.menorNome ?? '',
              nascimento: p.menorNascimento,
              email: p.email,
              celular: p.celular,
              contato_nome: p.nome,
              contato_telefone: p.celular,
              pagador_nome: p.nome,
              pagador_cpf: formatarCpf(p.cpf),
            };
      pacienteId = criarPaciente(banco, dados, agora);
    }
    const iso = agora.toISOString();
    banco.run('UPDATE pedidos_horario SET paciente_id = ?, atualizado_em = ? WHERE id = ?', [
      pacienteId,
      iso,
      id,
    ]);
    return { pacienteId, jaEra };
  });
}

export function marcarPedidoHorario(
  banco: Banco,
  id: string,
  situacao: SituacaoPedido,
  extra: { sessaoId?: string | undefined; pacienteId?: string | undefined } = {},
  agora = new Date(),
): PedidoHorario {
  obter(banco, id);
  const iso = agora.toISOString();
  banco.run(
    `UPDATE pedidos_horario SET situacao = ?, resolvido_em = ?, sessao_id = COALESCE(?, sessao_id),
     paciente_id = COALESCE(?, paciente_id), atualizado_em = ? WHERE id = ?`,
    [
      situacao,
      situacao === 'novo' ? null : iso,
      extra.sessaoId ?? null,
      extra.pacienteId ?? null,
      iso,
      id,
    ],
  );
  return obter(banco, id);
}
