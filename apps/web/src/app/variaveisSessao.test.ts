import { describe, expect, it } from 'vitest';
import type { SessaoResumo } from '../banco/consultas';
import { preencher } from './campanhas';
import { aplicarVariaveisSessao, valoresDeSessao, valoresDoPaciente } from './variaveisSessao';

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
  it('traz mais dados: datas, frequência, dinheiro e hoje', () => {
    expect(v.proxima_sessao_dia).toBe('quinta-feira');
    expect(v.dias_ate_proxima).toBe('2');
    expect(v.proximas_sessoes).toBe('05/11 e 12/11');
    expect(v.sessoes_marcadas).toBe('2');
    expect(v.primeira_sessao).toBe('20/10/2026');
    expect(v.tempo_em_terapia).toBe('menos de 1 mês');
    expect(v.sessoes_no_mes).toBe('0');
    expect(v.sessoes_30_dias).toBe('2');
    expect(v.total_faltas).toBe('1');
    expect(v.pendente_desde).toBe('22/10/2026');
    expect(v.valor_total_pago).toMatch(/150,00/);
    expect(v.hoje).toBe('03/11/2026');
    expect(v.dia_da_semana_hoje).toBe('terça-feira');
    expect(v.mes_atual).toBe('novembro');
  });
  it('dados do paciente', () => {
    const p = valoresDoPaciente(
      { nome: 'Ana Souza', nascimento: '1990-11-04', celular: '+5511999998888', email: 'a@b.c' },
      '2026-11-03',
    );
    expect(p.idade).toBe('35');
    expect(p.celular_paciente).toBe('(11) 99999-8888');
    expect(p.nome_completo).toBe('Ana Souza');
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
