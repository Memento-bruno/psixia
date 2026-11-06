// Aliança, "Antes da sessão" e o pacote cifrado para supervisão. Dados INVENTADOS.
import { SenhaErrada } from '@psixia/crypto';
import { describe, expect, it } from 'vitest';
import type { Meta } from '../banco/clinico';
import { ITENS_ALIANCA, mediaAlianca, quedaNaAlianca } from './alianca';
import { baseDoResumo, combinadosDoUltimo, entradaAntes, pendencias } from './antesDaSessao';
import { abrirPacote, cifrarPacote, PacoteSupervisaoInvalido } from './supervisao';

const meta = (m: Partial<Meta>): Meta => ({
  id: 'm1',
  texto: 'Dormir melhor',
  prazo: null,
  indicador: null,
  status: 'ativa',
  origem: 'manual',
  progresso: [],
  ...m,
});

describe('aliança (instrumento próprio)', () => {
  it('tem 4 itens e média com uma casa', () => {
    expect(ITENS_ALIANCA).toHaveLength(4);
    expect(mediaAlianca([7, 8, 9, 8])).toBe(8);
    expect(mediaAlianca([7, 8, 8, 8])).toBe(7.8);
  });
  it('avisa queda de 2 pontos em relação às três anteriores', () => {
    expect(quedaNaAlianca([8, 8, 8, 5.5])).toBe(true);
    expect(quedaNaAlianca([8, 8, 8, 7])).toBe(false);
    expect(quedaNaAlianca([8])).toBe(false);
  });
});

describe('antes da sessão', () => {
  const sessoes = [
    { id: 's3', data: '2026-11-03', evolucao: null, presenca: 'presente' },
    {
      id: 's2',
      data: '2026-10-27',
      evolucao: 'Subjetivo:\nRelata insônia.\n\nPlano:\nDiário do sono.',
      presenca: 'presente',
    },
    { id: 's1', data: '2026-10-20', evolucao: null, presenca: null },
  ];

  it('lista pendências sem IA', () => {
    const p = pendencias(
      sessoes,
      [meta({ prazo: '2026-11-01' }), meta({ id: 'm2', texto: 'Voltar a correr' })],
      '2026-11-06',
    ).map((x) => x.texto);
    expect(p).toEqual([
      '1 sessão passada com presença a marcar',
      'A sessão de 03/11/2026 está sem registro escrito',
      'Prazo da meta “Dormir melhor” passou em 01/11/2026',
      '2 metas ainda sem nota de progresso',
    ]);
  });

  it('acha os combinados do último registro estruturado', () => {
    expect(combinadosDoUltimo(sessoes)).toBe('Diário do sono.');
  });

  it('o que vai para a IA tem metas com notas e registros; muda a base quando há nota nova', () => {
    const m = meta({ progresso: [{ sessaoId: 's2', data: '2026-10-27', nota: 4 }] });
    const e = entradaAntes(sessoes, [m], null);
    expect(e).toContain('- Dormir melhor (em andamento)');
    expect(e).toContain('notas de progresso (0 a 10), da mais antiga à mais recente: 4');
    expect(e).toContain('Sessão de 27/10/2026');
    const outra = meta({
      progresso: [...m.progresso, { sessaoId: 's3', data: '2026-11-03', nota: 6 }],
    });
    expect(baseDoResumo(sessoes, [m])).not.toBe(baseDoResumo(sessoes, [outra]));
    expect(entradaAntes([], [], null)).toBe('');
  });
});

describe('pacote cifrado para supervisão', () => {
  const RAPIDO = { ops: 1, mem: 8 * 1024 * 1024 };
  const pacote = {
    titulo: 'Caso para supervisão',
    paciente: '[PACIENTE]',
    contexto: 'adulto, ansiedade',
    sessoes: [{ rotulo: 'Sessão 1', texto: '[PACIENTE] relata [PESSOA 1].' }],
    montadoEm: '2026-11-06',
  };

  it('abre com a senha certa e recusa a errada', async () => {
    const bytes = await cifrarPacote(pacote, 'senha da supervisão', RAPIDO);
    expect(new TextDecoder().decode(bytes)).not.toContain('relata');
    expect(await abrirPacote(bytes, 'senha da supervisão')).toEqual(pacote);
    await expect(abrirPacote(bytes, 'outra senha qualquer')).rejects.toBeInstanceOf(SenhaErrada);
  });

  it('recusa arquivo que não é pacote', async () => {
    await expect(abrirPacote(new TextEncoder().encode('{}'), 'x')).rejects.toBeInstanceOf(
      PacoteSupervisaoInvalido,
    );
  });
});
