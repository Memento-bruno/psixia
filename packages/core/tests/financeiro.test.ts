import { describe, expect, it } from 'vitest';
import {
  inadimplente,
  linkWhatsApp,
  mensagemCobranca,
  resumoFinanceiro,
  type SessaoFinanceira,
  situacaoFinanceira,
} from '../src';

const s = (
  presenca: SessaoFinanceira['presenca'],
  paga: boolean | null,
  valor_centavos: number | null = 15000,
): SessaoFinanceira => ({ presenca, paga, valor_centavos });

describe('situação financeira', () => {
  it('paga é recebida, mesmo sendo falta', () => {
    expect(situacaoFinanceira(s('presente', true))).toBe('recebido');
    expect(situacaoFinanceira(s('falta', true))).toBe('recebido');
  });
  it('presença não marcada não vira dívida (o app antigo pré-marcava "Faltou")', () => {
    expect(situacaoFinanceira(s(null, false))).toBe('a_marcar');
    expect(situacaoFinanceira(s(null, null))).toBe('a_marcar');
  });
  it('falta justificada nunca é cobrada', () => {
    expect(situacaoFinanceira(s('falta_justificada', false))).toBe('nao_cobrada');
  });
  it('falta comum segue a regra da clínica', () => {
    expect(situacaoFinanceira(s('falta', false))).toBe('a_receber');
    expect(situacaoFinanceira(s('falta', false), { cobrarFalta: false })).toBe('nao_cobrada');
  });
});

describe('resumo', () => {
  const sessoes = [
    s('presente', true, 15000),
    s('presente', true, 20000),
    s('presente', false, 15000),
    s('falta', false, 15000),
    s('falta_justificada', false, 15000),
    s(null, null, 15000),
    s('presente', true, null),
  ];
  it('soma cada valor uma vez, no lugar certo', () => {
    const r = resumoFinanceiro(sessoes);
    expect(r.recebidoCentavos).toBe(35000);
    expect(r.aReceberCentavos).toBe(30000);
    expect(r.sessoesRecebidas).toBe(3);
    expect(r.sessoesAReceber).toBe(2);
    expect(r.ticketMedioCentavos).toBe(17500);
    expect(r.presenca).toBeCloseTo(4 / 6);
  });
  it('sem cobrar falta, a falta sai do "a receber"', () => {
    expect(resumoFinanceiro(sessoes, { cobrarFalta: false }).aReceberCentavos).toBe(15000);
  });
  it('vazio', () => {
    const r = resumoFinanceiro([]);
    expect(r).toMatchObject({ recebidoCentavos: 0, ticketMedioCentavos: null, presenca: null });
  });
  it('inadimplente', () => {
    expect(inadimplente(sessoes)).toBe(true);
    expect(inadimplente([s('presente', true), s(null, false)])).toBe(false);
  });
});

describe('cobrança', () => {
  it('uma sessão, no singular', () => {
    const m = mensagemCobranca('Ana Beatriz Lopes', [
      { ...s('presente', false, 15000), data: '2026-10-14' },
      { ...s('presente', true, 15000), data: '2026-10-07' },
    ]);
    expect(m).toBe(
      'Olá, Ana!\n\nEste é um lembrete sobre um valor pendente referente à sessão do dia 14/10/2026.\n\nO total pendente é de R$ 150,00.',
    );
  });
  it('várias, no plural e em ordem de data', () => {
    const m = mensagemCobranca('Carlos', [
      { ...s('falta', false, 10000), data: '2026-10-14' },
      { ...s('presente', false, 15000), data: '2026-10-07' },
    ]);
    expect(m).toContain('sessões dos dias 07/10/2026, 14/10/2026.');
    expect(m).toContain('R$ 250,00');
  });
  it('nada a cobrar', () => {
    expect(mensagemCobranca('Ana', [{ ...s('presente', true), data: '2026-10-14' }])).toBeNull();
  });
  it('link do WhatsApp', () => {
    expect(linkWhatsApp('+5555999998888', 'Olá, Ana!')).toBe(
      'https://wa.me/5555999998888?text=Ol%C3%A1%2C%20Ana!',
    );
  });
});
