// Reserva automática no banco dela (ADR 0028, fase 7): ligar a conta ao paciente, liberar depois do
// 1º atendimento, revogar, receber reservas e cancelamentos sem duplicar sessão. Só dados INVENTADOS.
import type { PacoteReserva } from '@psixia/core';
import { deBase64, paraBase64, prontoCaixa, selar } from '@psixia/crypto/caixa';
import { aplicarMigracoes, type Banco } from '@psixia/db';
import { abrirBancoNode } from '@psixia/db/node';
import { beforeAll, describe, expect, it } from 'vitest';
import { type ConfigAgendaPublica, prepararAgendaPublica } from './agendaPublica';
import { criarPaciente } from './pacientes';
import {
  contasAvisadas,
  contasDoPaciente,
  contasParaAvisar,
  ligarConta,
  listarReservasAgenda,
  mudarLiberacao,
  type ReservaDoServidor,
  receberReservasAgenda,
} from './reservaAgenda';
import { criarSessao, marcarPresenca } from './sessoes';

beforeAll(async () => {
  await prontoCaixa();
});

const AGORA = new Date('2026-11-16T12:00:00Z');
const MARIA = 'M'.repeat(43);
const JOAO = 'J'.repeat(43);

async function novo(): Promise<{ b: Banco; c: ConfigAgendaPublica; maria: string; joao: string }> {
  const b = abrirBancoNode();
  aplicarMigracoes(b);
  const c = await prepararAgendaPublica(b, 'ana-inventada', 'Psicóloga');
  const vazio = {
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
    status: 'ativo' as const,
    contato_nome: null,
    contato_telefone: null,
  };
  const maria = criarPaciente(b, { ...vazio, nome: 'Maria Inventada Silva' }, AGORA);
  const joao = criarPaciente(b, { ...vazio, nome: 'João Inventado Souza' }, AGORA);
  return { b, c, maria, joao };
}

const selado = (c: ConfigAgendaPublica, p: PacoteReserva) =>
  paraBase64(selar(deBase64(c.chaveCaixa), new TextEncoder().encode(JSON.stringify(p))));

function reserva(
  c: ConfigAgendaPublica,
  id: string,
  codigo: string,
  data: string,
  min: number,
  extra: Partial<ReservaDoServidor> = {},
): ReservaDoServidor {
  return {
    id,
    codigo,
    data,
    min,
    duracao: 50,
    pacote: selado(c, {
      v: 1,
      tipo: 'reserva',
      envio: id,
      em: AGORA.toISOString(),
      horario: { data, min, duracao: 50 },
    }),
    criada_em: AGORA.getTime(),
    cancelada_em: null,
    pacote_cancelamento: null,
    entregue: 0,
    ...extra,
  };
}

const sessao = (b: Banco, paciente: string, data: string, hora: string) =>
  criarSessao(
    b,
    paciente,
    {
      data,
      hora_inicio: hora,
      duracao_min: 50,
      presenca: null,
      paga: null,
      valor_centavos: null,
      objetivo: null,
      evolucao: null,
      observacoes: null,
    },
    AGORA,
  );

describe('conta do paciente na agenda pública', () => {
  it('libera só depois do 1º atendimento, ou na hora com "Liberar agora"; revoga na alta', async () => {
    const { b, maria, joao } = await novo();
    ligarConta(b, maria, MARIA, AGORA);
    ligarConta(b, joao, JOAO, AGORA);
    // Ninguém atendido ainda: nada a liberar.
    expect(contasParaAvisar(b, AGORA)).toEqual({ liberar: [], revogar: [] });
    // A 1ª sessão da Maria aconteceu (presente): libera.
    const s = sessao(b, maria, '2026-11-16', '08:00');
    marcarPresenca(b, [s], 'presente', AGORA);
    // O João, a psicóloga libera antes ("Liberar agora").
    mudarLiberacao(b, joao, true, AGORA);
    const aviso = contasParaAvisar(b, AGORA);
    expect(aviso.liberar.sort()).toEqual([JOAO, MARIA]);
    contasAvisadas(b, aviso, AGORA);
    expect(contasDoPaciente(b, maria)[0]).toMatchObject({ situacao: 'liberada' });
    expect(contasParaAvisar(b, AGORA)).toEqual({ liberar: [], revogar: [] });
    // Alta do João: revoga sozinho na próxima busca.
    b.run("UPDATE pacientes SET status = 'alta' WHERE id = ?", [joao]);
    expect(contasParaAvisar(b, AGORA)).toEqual({ liberar: [], revogar: [JOAO] });
    contasAvisadas(b, { liberar: [], revogar: [JOAO] }, AGORA);
    expect(contasDoPaciente(b, joao)[0]).toMatchObject({ situacao: 'revogada' });
    // "Revogar" à mão.
    mudarLiberacao(b, maria, false, AGORA);
    expect(contasParaAvisar(b, AGORA).revogar).toEqual([MARIA]);
  });

  it('código inválido não liga nada; a mesma conta não duplica', async () => {
    const { b, maria } = await novo();
    ligarConta(b, maria, 'curto', AGORA);
    ligarConta(b, maria, MARIA, AGORA);
    ligarConta(b, maria, MARIA, AGORA);
    expect(contasDoPaciente(b, maria)).toHaveLength(1);
  });
});

describe('reservas que chegam do servidor', () => {
  async function liberada() {
    const x = await novo();
    ligarConta(x.b, x.maria, MARIA, AGORA);
    mudarLiberacao(x.b, x.maria, true, AGORA);
    contasAvisadas(x.b, contasParaAvisar(x.b, AGORA), AGORA);
    return x;
  }

  it('vira sessão uma vez só, mesmo chegando em dois aparelhos', async () => {
    const { b, c, maria } = await liberada();
    const r = reserva(c, 'reserva-000000000001', MARIA, '2026-11-18', 480);
    const a = await receberReservasAgenda(b, [r], AGORA);
    expect(a).toMatchObject({ novas: 1, conflitos: 0, vistas: [{ id: r.id, ate: 1 }] });
    // O outro aparelho (ou a mesma busca de novo) recebe a mesma reserva: não duplica.
    await receberReservasAgenda(b, [r], AGORA);
    const sessoes = b.all<{ id: string; paciente_id: string; hora_inicio: string }>(
      'SELECT id, paciente_id, hora_inicio FROM sessoes WHERE excluido_em IS NULL',
    );
    expect(sessoes).toEqual([{ id: r.id, paciente_id: maria, hora_inicio: '08:00' }]);
    expect(listarReservasAgenda(b, '2026-11-01')).toMatchObject([
      { id: r.id, situacao: 'marcada', sessaoId: r.id },
    ]);
  });

  it('horário que já tinha sessão entra como conflito', async () => {
    const { b, c, joao } = await liberada();
    sessao(b, joao, '2026-11-18', '08:30');
    const a = await receberReservasAgenda(
      b,
      [reserva(c, 'reserva-000000000002', MARIA, '2026-11-18', 480)],
      AGORA,
    );
    expect(a).toMatchObject({ novas: 0, conflitos: 1 });
    expect(listarReservasAgenda(b, '2026-11-01')[0]).toMatchObject({ situacao: 'conflito' });
  });

  it('pacote adulterado, de outra conta ou de conta não liberada não vira sessão', async () => {
    const { b, c } = await liberada();
    const certo = reserva(c, 'reserva-000000000003', MARIA, '2026-11-18', 480);
    // O servidor diz outro horário do que está selado.
    const trocada = { ...certo, min: 540 };
    // Conta desconhecida (não ligada a paciente nenhum).
    const estranha = reserva(c, 'reserva-000000000004', 'X'.repeat(43), '2026-11-19', 480);
    const lixo = {
      ...reserva(c, 'reserva-000000000005', MARIA, '2026-11-20', 480),
      pacote: 'AAAA',
    };
    const a = await receberReservasAgenda(b, [trocada, estranha, lixo], AGORA);
    expect(a.novas).toBe(0);
    expect(b.all('SELECT id FROM sessoes')).toEqual([]);
    expect(listarReservasAgenda(b, '2026-11-01')).toMatchObject([
      { id: estranha.id, situacao: 'sem_paciente', pacienteId: null },
    ]);
    // O servidor para de mandar as adulteradas.
    expect(a.vistas).toContainEqual({ id: trocada.id, ate: 2 });
    expect(a.vistas).toContainEqual({ id: lixo.id, ate: 2 });
  });

  it('o cancelamento do paciente manda a sessão para a lixeira, se nada aconteceu nela', async () => {
    const { b, c } = await liberada();
    const r = reserva(c, 'reserva-000000000006', MARIA, '2026-11-18', 480);
    await receberReservasAgenda(b, [r], AGORA);
    const cancelada = {
      ...r,
      cancelada_em: AGORA.getTime() + 1000,
      pacote_cancelamento: selado(c, {
        v: 1,
        tipo: 'cancelamento',
        reserva: r.id,
        em: AGORA.toISOString(),
      }),
      entregue: 1,
    };
    const a = await receberReservasAgenda(b, [cancelada], AGORA);
    expect(a).toMatchObject({ canceladas: 1, vistas: [{ id: r.id, ate: 2 }] });
    expect(b.all('SELECT id FROM sessoes WHERE excluido_em IS NULL')).toEqual([]);
    expect(listarReservasAgenda(b, '2026-11-01')[0]).toMatchObject({ situacao: 'cancelada' });
    // Reserva e cancelamento chegando juntos (o app estava fechado o tempo todo).
    const r2 = reserva(c, 'reserva-000000000007', MARIA, '2026-11-19', 480);
    const juntos = await receberReservasAgenda(
      b,
      [
        {
          ...r2,
          cancelada_em: AGORA.getTime(),
          pacote_cancelamento: selado(c, {
            v: 1,
            tipo: 'cancelamento',
            reserva: r2.id,
            em: AGORA.toISOString(),
          }),
        },
      ],
      AGORA,
    );
    expect(juntos).toMatchObject({ novas: 1, canceladas: 1, vistas: [{ id: r2.id, ate: 2 }] });
    expect(b.all('SELECT id FROM sessoes WHERE excluido_em IS NULL')).toEqual([]);
  });
});
