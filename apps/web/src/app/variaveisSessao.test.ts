import { describe, expect, it } from 'vitest';
import type { SessaoResumo } from '../banco/consultas';
import { preencher } from './campanhas';
import { aplicarVariaveisSessao, valoresDeSessao } from './variaveisSessao';

const s = (data: string, extra: Partial<SessaoResumo> = {}): SessaoResumo => ({
  id: data,
  data,
  hora_inicio: '14:00',
  presenca: 'presente',
  paga: true,
  valor_centavos: 15000,
  ...extra,
});

describe('valoresDeSessao', () => {
  const hoje = '2026-11-03'; // terça-feira
  const v = valoresDeSessao(
    [
      s('2026-10-20'),
      s('2026-10-29', { paga: false }),
      s('2026-10-22', { presenca: 'falta', paga: false }),
      s('2026-11-05', { presenca: null, paga: null }),
      s('2026-11-12', { presenca: null, paga: null }),
    ],
    hoje,
  );
  it('acha a próxima e a última sessão', () => {
    expect(v.proxima_sessao).toBe('quinta-feira, 05/11 às 14:00');
    expect(v.proxima_sessao_data).toBe('05/11/2026');
    expect(v.proxima_sessao_hora).toBe('14:00');
    expect(v.ultima_sessao).toBe('29/10/2026');
    expect(v.dias_desde_ultima).toBe('5');
  });
  it('conta sessões e o que está em aberto', () => {
    expect(v.total_sessoes).toBe('2');
    expect(v.sessoes_pendentes).toBe('2');
    expect(v.valor_pendente).toMatch(/300,00/);
  });
  it('sem sessões, o texto continua legível', () => {
    const vazio = valoresDeSessao([], hoje);
    expect(vazio.proxima_sessao).toBe('a combinar');
    expect(vazio.ultima_sessao).toBe('ainda não houve');
    expect(vazio.dias_desde_ultima).toBe('');
    expect(vazio.total_sessoes).toBe('0');
  });
  it('vale na campanha e deixa o resto do texto como está', () => {
    expect(preencher('Oi {nome}, {proxima_sessao}! {x}', 'Ana Lima', 'Bia', undefined, v)).toBe(
      'Oi Ana, quinta-feira, 05/11 às 14:00! {x}',
    );
    expect(aplicarVariaveisSessao('{dias_desde_ultima} dias', v)).toBe('5 dias');
  });
});
