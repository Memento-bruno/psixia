// Fase 5, critério de pronto: os números do painel batem com os do app antigo (mapa do legado
// §6.2). Monta um banco antigo INVENTADO, importa e compara cada card com a fórmula exata do
// dashboard antigo (dashboard_principal.py), rodada no banco antigo. Onde o app antigo errava
// (Ganhos totais somava sessão não paga; Valor médio dividia pelas não pagas), o teste confere a
// conta certa e deixa escrita a diferença.
import { lerReais } from '@psixia/core';
import { aplicarMigracoes, type Banco } from '@psixia/db';
import { abrirBancoNode } from '@psixia/db/node';
import { bancoLegadoPadrao, escreverBancoLegado } from '@psixia/legacy-fixtures';
import { hashArquivo, importarLegado } from '@psixia/legacy-import';
import { describe, expect, it } from 'vitest';
import { listarPacientes } from '../banco/consultas';
import { numerosPainel } from './painel';

type SessaoAntiga = {
  data: string | null;
  paga: number | null;
  valor: string | number | null;
  presenca: number | null;
};

/** O que o pandas fazia: troca vírgula por ponto e o que não for número vira 0. */
const valorAntigo = (v: unknown) => {
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) && v !== null && String(v).trim() !== '' ? n : 0;
};
/** O valor lido do jeito certo ("1.500,00" e "R$ 150,00" também), como o migrador lê. */
const valorCerto = (v: unknown) =>
  v === null || v === undefined ? 0 : typeof v === 'number' ? v : (lerReais(String(v)) ?? 0) / 100;
/** `pd.to_datetime(format='%d/%m/%Y', errors='coerce')`: só DD/MM/AAAA válido. */
const mesAno = (d: string | null) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d ?? '');
  return m ? { mes: m[2], ano: m[3] } : null;
};
const centavos = (reais: number) => Math.round(reais * 100);

function montar(): { antigo: Banco; novo: Banco } {
  const antigo = abrirBancoNode();
  escreverBancoLegado(antigo, bancoLegadoPadrao('v1.0.6.0', 150), 'v1.0.6.0');
  const novo = abrirBancoNode();
  aplicarMigracoes(novo);
  importarLegado(antigo, novo, { arquivoHash: hashArquivo(new TextEncoder().encode('painel')) });
  return { antigo, novo };
}

describe('painel novo × dashboard da versão antiga', () => {
  const { antigo, novo } = montar();
  const pacientes = listarPacientes(novo);
  const sessoes = antigo.all<SessaoAntiga>('SELECT data, paga, valor, presenca FROM sessoes');
  // O mês de referência: o que tem mais sessões (o antigo usava o mês de hoje).
  const contagem = new Map<string, number>();
  for (const s of sessoes) {
    const d = mesAno(s.data);
    if (d) contagem.set(`${d.ano}-${d.mes}`, (contagem.get(`${d.ano}-${d.mes}`) ?? 0) + 1);
  }
  const [ref] = [...contagem.entries()].sort((a, b) => b[1] - a[1])[0] ?? ['2026-01'];
  const [ano, mes] = ref.split('-') as [string, string];
  const doMes = sessoes.filter((s) => mesAno(s.data)?.ano === ano && mesAno(s.data)?.mes === mes);
  const doAno = sessoes.filter((s) => mesAno(s.data)?.ano === ano);
  // O app antigo contava todas as sessões, até as marcadas para o futuro. O novo ignora as
  // posteriores a hoje (app/analises.ts, `jaAconteceu`); o confronto usa um "hoje" depois de todas.
  const DEPOIS_DE_TUDO = '9999-12-31';
  const tudo = numerosPainel(pacientes, { ano: null, mes: null, pacienteId: null }, DEPOIS_DE_TUDO);
  const nMes = numerosPainel(pacientes, { ano, mes, pacienteId: null }, DEPOIS_DE_TUDO);
  const nAno = numerosPainel(pacientes, { ano, mes: null, pacienteId: null }, DEPOIS_DE_TUDO);

  it('Total de pacientes e Pacientes ativos (o migrador cria um cadastro para sessão sem paciente)', () => {
    const semCadastro = pacientes.filter((p) => p.nome.startsWith('Paciente sem cadastro')).length;
    expect(tudo.pacientes).toBe(antigo.all('SELECT 1 FROM pacientes').length + semCadastro);
    // O card antigo só contava "Ativo" escrito assim; "ativo", vazio (o padrão da coluna) e
    // valores estranhos também são pacientes ativos para o migrador, e o card novo conta todos.
    const statusAntigos = antigo.all<{ status: string | null }>('SELECT status FROM pacientes');
    const exatos = statusAntigos.filter((p) => p.status === 'Ativo').length;
    const ativosCertos = statusAntigos.filter((p) => {
      const n = (p.status ?? '')
        .trim()
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '')
        .toLowerCase();
      return n !== 'inativo' && !n.includes('alta');
    }).length;
    expect(tudo.ativos).toBe(ativosCertos);
    expect(tudo.ativos).toBeGreaterThanOrEqual(exatos);
  });

  it('Total de sessões e Sessões no mês', () => {
    expect(tudo.sessoes).toBe(sessoes.length);
    expect(nMes.sessoes).toBe(doMes.length);
  });

  const pagas = (ss: SessaoAntiga[], ler: (v: unknown) => number) =>
    ss.filter((s) => s.paga === 1).reduce((t, s) => t + centavos(ler(s.valor)), 0);

  it('Ganhos do mês, do ano e totais = Recebido, com a mesma fórmula do antigo', () => {
    expect(nMes.recebidoCentavos).toBe(pagas(doMes, valorCerto));
    expect(nAno.recebidoCentavos).toBe(pagas(doAno, valorCerto));
    // "Ganhos totais" no card antigo somava também as não pagas; o arquivo ganhos_totais.csv
    // trazia só as pagas. O novo segue o arquivo.
    expect(tudo.recebidoCentavos).toBe(pagas(sessoes, valorCerto));
  });

  it('o antigo perdia "1.500,00" e "R$ 150,00" (viravam 0); o novo conta', () => {
    const perdidos = sessoes.filter(
      (s) => s.paga === 1 && valorAntigo(s.valor) !== valorCerto(s.valor),
    );
    expect(perdidos.length).toBeGreaterThan(0);
    expect(tudo.recebidoCentavos - pagas(sessoes, valorAntigo)).toBe(
      perdidos.reduce(
        (t, s) => t + centavos(valorCerto(s.valor)) - centavos(valorAntigo(s.valor)),
        0,
      ),
    );
  });

  it('Sessões não pagas = A receber (sessão sem "paga" marcada também é dívida)', () => {
    // No banco de teste toda sessão tem presença marcada, e falta é cobrada (padrão).
    expect(sessoes.every((s) => s.presenca !== null)).toBe(true);
    expect(tudo.sessoesAReceber).toBe(sessoes.filter((s) => s.paga !== 1).length);
  });

  it('Presença (%) nas sessões com presença marcada', () => {
    const marcadas = sessoes.filter((s) => s.presenca === 0 || s.presenca === 1);
    const antiga = marcadas.reduce((t, s) => t + (s.presenca ?? 0), 0) / marcadas.length;
    expect(tudo.presenca).toBeCloseTo(antiga, 10);
  });
});
