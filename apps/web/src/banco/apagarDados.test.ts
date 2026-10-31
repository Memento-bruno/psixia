import { aplicarMigracoes, type Banco, valor } from '@psieasy/db';
import { abrirBancoNode } from '@psieasy/db/node';
import { bancoDeExemplo, escreverBancoLegado } from '@psieasy/legacy-fixtures/exemplo';
import { importarLegado } from '@psieasy/legacy-import';
import { describe, expect, it } from 'vitest';
import { apagarDadosDePacientes, TABELAS_DE_PACIENTES } from './apagarDados';
import { obterCampanhas, registrarContatos } from './campanhas';
import { listarPacientes } from './consultas';
import { obterProfissional, salvarProfissional } from './profissional';
import { lerRascunho, salvarRascunho } from './rascunhos';

function exemploImportado(hoje = '2026-10-31'): Banco {
  const origem = abrirBancoNode();
  escreverBancoLegado(origem, bancoDeExemplo({ hoje }), 'v1.0.6.0');
  const destino = abrirBancoNode();
  aplicarMigracoes(destino);
  const r = importarLegado(origem, destino, {
    arquivoHash: `exemplo-${hoje}`,
    nomeArquivo: 'x.db',
  });
  expect(r.relatorio.conferencia.ok).toBe(true);
  return destino;
}

describe('banco de exemplo', () => {
  it('tem 100 pacientes, sessões até hoje, anamneses e históricos, e importa sem perder nada', () => {
    const exemplo = bancoDeExemplo({ hoje: '2026-10-31' });
    expect(exemplo.pacientes).toHaveLength(100);
    expect(exemplo.sessoes.length).toBeGreaterThan(500);
    expect(exemplo.anamnese.length).toBeGreaterThan(20);
    expect(exemplo.historico_medico.length).toBeGreaterThan(10);
    expect(new Set(exemplo.pacientes.map((p) => p.nome)).size).toBe(100);
    // Nada de contato que alcance alguém de verdade.
    for (const p of exemplo.pacientes) {
      if (p.email) expect(String(p.email)).toMatch(/@example\.com$/);
      expect(String(p.celular)).toMatch(/90000-?\d{4}$/);
      // DDD que não existe no Brasil: o número não pode ser de ninguém.
      const ddd = Number(String(p.celular).replace(/\D/g, '').slice(0, 2));
      expect([20, 23, 25, 26, 29, 36, 39, 40, 50, 56, 57, 58, 59, 60]).toContain(ddd);
    }
    expect(new Set(exemplo.pacientes.map((p) => String(p.celular).replace(/\D/g, ''))).size).toBe(
      100,
    );
    const datas = exemplo.sessoes.map((s) => String(s.data).split('/').reverse().join('-'));
    expect(datas.every((d) => d <= '2026-10-31')).toBe(true);
    expect(datas.some((d) => d >= '2026-10-01')).toBe(true);
    const b = exemploImportado();
    expect(listarPacientes(b)).toHaveLength(100);
  });

  it('é o mesmo para o mesmo dia e acompanha a data de hoje', () => {
    expect(bancoDeExemplo({ hoje: '2026-10-31' })).toEqual(bancoDeExemplo({ hoje: '2026-10-31' }));
    // Quem são os pacientes não muda com a data (foram conferidos contra o banco real uma vez).
    const quem = (hoje: string) =>
      bancoDeExemplo({ hoje }).pacientes.map((p) => [
        p.nome,
        p.cpf,
        p.email,
        p.celular,
        p.data_nascimento,
      ]);
    expect(quem('2027-03-15')).toEqual(quem('2026-10-31'));
    const depois = bancoDeExemplo({ hoje: '2027-03-15' }).sessoes.map((s) => String(s.data));
    expect(depois.some((d) => d.endsWith('/03/2027'))).toBe(true);
    exemploImportado('2027-03-15');
  });
});

describe('apagar o banco atual', () => {
  it('apaga tudo de paciente e mantém as configurações', () => {
    const b = exemploImportado();
    salvarProfissional(b, { nome: 'Psicóloga Inventada', crp: '04/00000' } as never);
    salvarRascunho(b, 'sessao-nova', { texto: 'rascunho clínico' });
    const [primeiro] = listarPacientes(b);
    if (!primeiro) throw new Error('sem pacientes');
    registrarContatos(b, [
      { paciente: primeiro.id, campanha: 'c', canal: 'whatsapp', em: '2026-10-31T12:00:00Z' },
    ]);
    const modelos = valor<number>(b, 'SELECT count(*) FROM modelos_formulario');

    const apagado = apagarDadosDePacientes(b);
    expect(apagado.pacientes).toBe(100);
    expect(apagado.sessoes).toBeGreaterThan(500);
    for (const t of TABELAS_DE_PACIENTES) {
      expect(valor<number>(b, `SELECT count(*) FROM ${t}`), t).toBe(0);
    }
    expect(lerRascunho(b, 'sessao-nova')).toBeNull();
    expect(obterCampanhas(b).contatos).toEqual([]);
    expect(obterProfissional(b)?.nome).toBe('Psicóloga Inventada');
    expect(valor<number>(b, 'SELECT count(*) FROM modelos_formulario')).toBe(modelos);
    expect(valor(b, 'PRAGMA foreign_key_check')).toBeUndefined();

    // O mesmo arquivo pode ser importado de novo (o registro da importação também saiu).
    const origem = abrirBancoNode();
    escreverBancoLegado(origem, bancoDeExemplo({ hoje: '2026-10-31' }), 'v1.0.6.0');
    const r = importarLegado(origem, b, { arquivoHash: 'exemplo-2026-10-31', nomeArquivo: 'x.db' });
    expect(r.situacao).not.toBe('ja_importado');
    expect(listarPacientes(b)).toHaveLength(100);
  });
});
