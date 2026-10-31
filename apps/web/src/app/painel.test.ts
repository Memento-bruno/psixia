import { describe, expect, it } from 'vitest';
import type { PacienteLista, SessaoResumo } from '../banco/consultas';
import {
  ARRUMACAO_PADRAO,
  devedoresPainel,
  larguraDe,
  moverWidget,
  mudarLargura,
  normalizarArrumacao,
  numerosPainel,
  seriePainel,
} from './painel';

let n = 0;
const sessao = (data: string | null, extra: Partial<SessaoResumo> = {}): SessaoResumo => ({
  id: `s${n++}`,
  data,
  hora_inicio: null,
  presenca: 'presente',
  paga: true,
  valor_centavos: 15000,
  ...extra,
});
const paciente = (id: string, sessoes: SessaoResumo[], status = 'ativo'): PacienteLista => ({
  id,
  codigo: `P${id}`,
  nome: `Paciente ${id}`,
  cpf: null,
  status: status as PacienteLista['status'],
  nascimento: null,
  alertas: [],
  sessoes,
});

// Pacientes INVENTADOS.
const PACIENTES = [
  paciente('1', [
    sessao('2025-12-10'),
    sessao('2026-03-02'),
    sessao('2026-03-09', { paga: false }),
    sessao('2026-04-01', { presenca: 'falta', paga: false }),
  ]),
  paciente('2', [sessao('2026-03-05', { valor_centavos: 20000 }), sessao(null)], 'inativo'),
];

describe('números do painel', () => {
  it('ano, mês e paciente valem juntos para todos os números', () => {
    const tudo = numerosPainel(PACIENTES, { ano: null, mes: null, pacienteId: null });
    expect(tudo.sessoes).toBe(6);
    expect(tudo.pacientes).toBe(2);
    expect(tudo.ativos).toBe(1);

    const marco = numerosPainel(PACIENTES, { ano: '2026', mes: '03', pacienteId: null });
    expect(marco.sessoes).toBe(3);
    expect(marco.recebidoCentavos).toBe(35000);
    expect(marco.aReceberCentavos).toBe(15000);
    expect(marco.atendidos).toBe(2);

    const um = numerosPainel(PACIENTES, { ano: '2026', mes: null, pacienteId: '1' });
    expect(um.sessoes).toBe(3);
    expect(um.aReceberCentavos).toBe(30000); // a falta é cobrada (padrão)
    expect(um.presenca).toBeCloseTo(2 / 3);
    expect(um.pacientes).toBe(1);
  });

  it('o card e o gráfico do mesmo período dão o mesmo número', () => {
    const f = { ano: '2026', mes: null, pacienteId: null };
    const serie = seriePainel(PACIENTES, f, '2026-10-23');
    const n = numerosPainel(PACIENTES, f);
    expect(serie).toHaveLength(12);
    expect(serie.reduce((t, p) => t + p.recebidoCentavos, 0)).toBe(n.recebidoCentavos);
    expect(serie.reduce((t, p) => t + p.sessoes, 0)).toBe(n.sessoes);
    expect(serie[9]?.destaque).toBe(true);
    expect(seriePainel(PACIENTES, { ...f, mes: '03' }, '2026-10-23')[2]?.destaque).toBe(true);
  });

  it('sem ano, o gráfico mostra um ponto por ano', () => {
    const serie = seriePainel(PACIENTES, { ano: null, mes: null, pacienteId: null }, '2026-10-23');
    expect(serie.map((p) => [p.curto, p.sessoes])).toEqual([
      ['2025', 1],
      ['2026', 4],
    ]);
  });

  it('quem está devendo, do maior valor para o menor', () => {
    expect(devedoresPainel(PACIENTES, { ano: '2026', mes: null, pacienteId: null })).toEqual([
      { id: '1', nome: 'Paciente 1', codigo: 'P1', centavos: 30000, sessoes: 2 },
    ]);
  });
});

describe('arrumação do painel', () => {
  it('ignora o que não existe e põe widget novo no lugar dele no padrão', () => {
    const a = normalizarArrumacao([
      { id: 'nuvem', visivel: false },
      { id: 'nao-existe' },
      { id: 'nuvem' },
      { id: 'recebido', visivel: true },
    ]);
    expect(a.find((w) => w.id === 'nuvem')).toEqual({ id: 'nuvem', visivel: false });
    expect(a).toHaveLength(ARRUMACAO_PADRAO.length);
    // O que a psicóloga arrumou fica na ordem dela (nuvem antes de recebido)…
    expect(a.findIndex((w) => w.id === 'nuvem')).toBeLessThan(
      a.findIndex((w) => w.id === 'recebido'),
    );
    // …e o que veio de uma versão mais nova entra com a visibilidade do padrão.
    expect(a.find((w) => w.id === 'faturado')?.visivel).toBe(false);
    expect(a.find((w) => w.id === 'receita')?.visivel).toBe(true);
    expect(normalizarArrumacao('lixo')).toEqual(ARRUMACAO_PADRAO);
  });

  it('o antigo "Atenção" vira Aniversários e Devendo no mesmo lugar', () => {
    const a = normalizarArrumacao([
      { id: 'receita', visivel: true },
      { id: 'atencao', visivel: true },
      { id: 'nuvem', visivel: true },
    ]);
    const ids = a.map((w) => w.id);
    const r = ids.indexOf('receita');
    expect(ids.slice(r, r + 3)).toEqual(['receita', 'aniversarios', 'devendo']);
    expect(a.find((w) => w.id === 'aniversarios')?.visivel).toBe(true);
    const escondido = normalizarArrumacao([{ id: 'atencao', visivel: false }]);
    expect(escondido.find((w) => w.id === 'devendo')?.visivel).toBe(false);
    expect(a.some((w) => (w.id as string) === 'atencao')).toBe(false);
  });

  it('move antes de outro ou para o fim', () => {
    const a = moverWidget(ARRUMACAO_PADRAO, 'nuvem', 'recebido');
    expect(a[0]?.id).toBe('nuvem');
    expect(moverWidget(a, 'nuvem', null).at(-1)?.id).toBe('nuvem');
  });

  it('largura: a escolhida fica guardada; a inválida volta ao padrão do widget', () => {
    expect(larguraDe({ id: 'receita' })).toBe(4);
    expect(larguraDe({ id: 'nuvem' })).toBe(3);
    const a = mudarLargura(ARRUMACAO_PADRAO, 'nuvem', 6);
    const lida = normalizarArrumacao(JSON.parse(JSON.stringify(a)));
    expect(lida.find((w) => w.id === 'nuvem')?.largura).toBe(6);
    const torta = normalizarArrumacao([{ id: 'nuvem', visivel: true, largura: 5 }]);
    expect(larguraDe(torta.find((w) => w.id === 'nuvem') ?? { id: 'nuvem' })).toBe(3);
  });
});
