import { aplicarMigracoes, type Banco } from '@psieasy/db';
import { abrirBancoNode } from '@psieasy/db/node';
import { bancoLegadoPadrao, escreverBancoLegado } from '@psieasy/legacy-fixtures';
import { hashArquivo, importarLegado } from '@psieasy/legacy-import';
import { describe, expect, it } from 'vitest';
import { PACIENTES_EXEMPLO } from '../dados/exemplo';
import { bancoVazio, gravarExemplo, listarPacientes } from './consultas';

function novo(): Banco {
  const b = abrirBancoNode();
  aplicarMigracoes(b);
  return b;
}

describe('consultas do app', () => {
  it('banco novo está vazio', () => {
    const b = novo();
    expect(bancoVazio(b)).toBe(true);
    expect(listarPacientes(b)).toEqual([]);
  });

  it('lista o que veio de um PsiEasy antigo INVENTADO, com sessões e alertas', () => {
    const legado = abrirBancoNode();
    const dados = bancoLegadoPadrao('v1.0.6.0', 40);
    escreverBancoLegado(legado, dados, 'v1.0.6.0');
    const b = novo();
    importarLegado(legado, b, { arquivoHash: hashArquivo(new Uint8Array([1])) });

    const lista = listarPacientes(b);
    expect(bancoVazio(b)).toBe(false);
    expect(lista.length).toBeGreaterThanOrEqual(dados.pacientes.length);
    const sessoes = lista.reduce((t, p) => t + p.sessoes.length, 0);
    expect(sessoes).toBe(dados.sessoes.length);

    // Alertas vêm das perguntas do histórico (toma medicação etc.), como no app antigo.
    const comMedicacao = new Set(
      dados.historico_medico
        .filter((h) => Number(h.toma_medicacao) === 1)
        .map((h) => h.id_paciente),
    );
    const alertados = new Set(
      lista.filter((p) => p.alertas.some((a) => a.curto === 'Med.')).map((p) => p.codigo),
    );
    expect(comMedicacao.size).toBeGreaterThan(0);
    expect(alertados).toEqual(comMedicacao);

    // Nascimento padrão 01/01/2000 do app antigo nunca vira aniversário.
    expect(lista.some((p) => p.nascimento === '2000-01-01')).toBe(false);
  });

  it('grava e lista os pacientes de exemplo', () => {
    const b = novo();
    gravarExemplo(b, PACIENTES_EXEMPLO);
    const lista = listarPacientes(b);
    expect(lista).toHaveLength(PACIENTES_EXEMPLO.length);
    const carlos = lista.find((p) => p.codigo === 'P000087');
    expect(carlos?.sessoes.map((s) => s.paga)).toEqual([true, false, false]);
  });
});
