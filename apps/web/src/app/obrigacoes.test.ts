import { describe, expect, it } from 'vitest';
import {
  CRP_PADRAO,
  diasAte,
  diaUtil,
  eventosDeLembretes,
  obrigacoesEntre,
  PREFIXO_LEMBRETE,
  parcelasCrp,
  pascoa,
  quandoVence,
  ultimoDiaUtil,
} from './obrigacoes';

describe('dias úteis', () => {
  it('Páscoa e os feriados que mudam de data', () => {
    expect(pascoa(2026)).toBe('2026-04-05');
    expect(pascoa(2027)).toBe('2027-03-28');
    expect(diaUtil('2026-04-03')).toBe(false); // Sexta-feira Santa
    expect(diaUtil('2026-02-17')).toBe(false); // terça de Carnaval
    expect(diaUtil('2026-06-04')).toBe(false); // Corpus Christi
    expect(diaUtil('2026-11-20')).toBe(false); // Consciência Negra
    expect(diaUtil('2026-11-19')).toBe(true);
    expect(diaUtil('2026-11-07')).toBe(false); // sábado
  });

  it('último dia útil do mês', () => {
    expect(ultimoDiaUtil('2026-11')).toBe('2026-11-30'); // segunda
    expect(ultimoDiaUtil('2026-10')).toBe('2026-10-30'); // 31 é sábado
    expect(ultimoDiaUtil('2026-05')).toBe('2026-05-29'); // 30 e 31 no fim de semana
    expect(ultimoDiaUtil('2026-12')).toBe('2026-12-30'); // 31/12 sem banco
    expect(ultimoDiaUtil('2027-02')).toBe('2027-02-26');
  });
});

describe('obrigações', () => {
  it('DARF de cada mês no último dia útil do mês seguinte', () => {
    const l = obrigacoesEntre('2026-11-01', '2026-11-30');
    const darf = l.find((o) => o.tipo === 'darf');
    expect(darf).toMatchObject({ id: 'darf:2026-10', data: '2026-11-30' });
    expect(darf?.titulo).toBe('DARF do Carnê-Leão de outubro de 2026');
  });

  it('o valor estimado do DARF entra no detalhe', () => {
    const [d] = obrigacoesEntre(
      '2026-11-01',
      '2026-11-30',
      CRP_PADRAO,
      new Map([['2026-10', 12345]]),
    );
    expect(d?.detalhe).toContain('123,45');
    const [z] = obrigacoesEntre('2026-11-01', '2026-11-30', CRP_PADRAO, new Map([['2026-10', 0]]));
    expect(z?.detalhe).toContain('nada a pagar');
  });

  it('IRPF, recibos atrasados e CRP no ano', () => {
    const l = obrigacoesEntre('2027-01-01', '2027-12-31');
    expect(l.find((o) => o.tipo === 'irpf')?.data).toBe('2027-05-31');
    expect(l.find((o) => o.tipo === 'recibos')?.data).toBe('2027-02-28');
    expect(l.filter((o) => o.tipo === 'crp').map((o) => o.data)).toEqual(['2027-03-31']);
    expect(l.filter((o) => o.tipo === 'darf')).toHaveLength(12);
    // Em ordem de data.
    expect(l.map((o) => o.data)).toEqual([...l.map((o) => o.data)].sort());
  });

  it('CRP em parcelas até junho, com o valor dividido', () => {
    const crp = { ligado: true, valor_centavos: 50_000, parcelas: 5, primeiro: '02-10' };
    expect(parcelasCrp(2027, crp).map((p) => p.data)).toEqual([
      '2027-02-10',
      '2027-03-10',
      '2027-04-10',
      '2027-05-10',
      '2027-06-10',
    ]);
    const l = obrigacoesEntre('2027-01-01', '2027-12-31', crp).filter((o) => o.tipo === 'crp');
    expect(l[1]?.titulo).toBe('Anuidade do CRP 2027 (parcela 2 de 5)');
    expect(l[1]?.detalhe).toContain('100,00');
    // Dia 31 em mês curto vira o último dia.
    expect(
      parcelasCrp(2027, { ...crp, parcelas: 2, primeiro: '01-31' }).map((p) => p.data),
    ).toEqual(['2027-01-31', '2027-02-28']);
    expect(
      obrigacoesEntre('2027-01-01', '2027-12-31', { ...crp, ligado: false }).some(
        (o) => o.tipo === 'crp',
      ),
    ).toBe(false);
  });

  it('quanto falta', () => {
    expect(diasAte('2026-11-06', '2026-11-30')).toBe(24);
    expect(quandoVence('2026-11-30', '2026-11-30')).toBe('vence hoje');
    expect(quandoVence('2026-11-29', '2026-11-30')).toBe('vence amanhã');
    expect(quandoVence('2026-12-02', '2026-11-30')).toBe('venceu há 2 dias');
  });
});

describe('lembretes na agenda do Google ou do Outlook', () => {
  it('um evento curto às 9h por obrigação, com marca própria e sem valor em reais', () => {
    const crp = { ligado: true, valor_centavos: 50_000, parcelas: 1, primeiro: '03-31' };
    const l = eventosDeLembretes('2026-10-07', '2027-05-05', crp);
    const darf = l.find((e) => e.sessaoId === `${PREFIXO_LEMBRETE}darf:2026-10`);
    expect(darf).toMatchObject({ inicio: '2026-11-30T09:00', fim: '2026-11-30T09:15' });
    expect(l.some((e) => e.sessaoId.includes('crp:2027:1'))).toBe(true);
    for (const e of l) expect(e.descricao).not.toMatch(/R\$/);
  });
});

describe('obrigações de quem tem CNPJ (10/12/2026)', () => {
  it('Simples: DAS no dia 20 (ou o dia útil seguinte), pró-labore e DEFIS; sem DARF 0190', () => {
    const l = obrigacoesEntre('2026-11-01', '2026-11-30', CRP_PADRAO, new Map(), 'simples');
    expect(l.some((o) => o.tipo === 'darf')).toBe(false);
    // 20/11/2026 é feriado (Consciência Negra): o DAS vai para segunda, 23.
    expect(l.find((o) => o.id === 'das:2026-10')?.data).toBe('2026-11-23');
    // A guia do pró-labore antecipa para quinta, 19.
    expect(l.find((o) => o.id === 'prolabore:2026-10')?.data).toBe('2026-11-19');
    const ano = obrigacoesEntre('2027-01-01', '2027-12-31', CRP_PADRAO, new Map(), 'simples');
    expect(ano.find((o) => o.id === 'defis:2027')?.data).toBe('2027-03-31');
    expect(ano.some((o) => o.tipo === 'recibos')).toBe(false);
  });

  it('Lucro Presumido: PIS/Cofins até 2026 e IRPJ/CSLL por trimestre', () => {
    const l = obrigacoesEntre('2026-12-01', '2027-02-28', CRP_PADRAO, new Map(), 'presumido');
    expect(l.find((o) => o.id === 'piscofins:2026-11')?.data).toBe('2026-12-24');
    expect(l.some((o) => o.id === 'piscofins:2027-01')).toBe(false);
    expect(l.find((o) => o.id === 'irpj:2026-T4')?.data).toBe('2027-01-29');
    expect(l.some((o) => o.tipo === 'darf' || o.tipo === 'das')).toBe(false);
  });
});
