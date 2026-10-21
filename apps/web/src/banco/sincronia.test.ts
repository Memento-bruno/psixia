import { aplicarMigracoes } from '@psieasy/db';
import { abrirBancoNode } from '@psieasy/db/node';
import {
  aplicarRemotas,
  carimbar,
  formatarCarimbo,
  instalarCaptura,
  semCaptura,
} from '@psieasy/sync';
import { describe, expect, it } from 'vitest';
import { PACIENTES_EXEMPLO } from '../dados/exemplo';
import { gravarExemplo, listarPacientes } from './consultas';
import { conflitosComContexto, situacaoSync } from './sincronia';

const PC = 'aaaaaaaaaaaaaaaa';
const CELULAR = 'bbbbbbbbbbbbbbbb';

describe('sincronização vista pelas telas', () => {
  it('desligada: nada a mostrar', () => {
    const b = abrirBancoNode();
    aplicarMigracoes(b);
    expect(situacaoSync(b)).toMatchObject({ ligada: false, pendentes: 0, conflitos: 0 });
  });

  it('conflito de evolução aparece com o paciente, a data da sessão e o nome dos aparelhos', () => {
    const b = abrirBancoNode();
    aplicarMigracoes(b);
    instalarCaptura(b);
    semCaptura(b, () => gravarExemplo(b, PACIENTES_EXEMPLO));
    b.run("INSERT INTO sync_local (chave, valor) VALUES ('identidade', ?)", [
      JSON.stringify({ id: PC, nome: 'PC', publica: '', privada: '' }),
    ]);
    const agora = new Date().toISOString();
    b.run(
      'INSERT INTO dispositivos (id, criado_em, atualizado_em, nome, chave_publica, pareado_em) VALUES (?, ?, ?, ?, ?, ?)',
      [PC, agora, agora, 'PC', '', agora],
    );
    const paciente = listarPacientes(b).find((p) => p.sessoes.length > 0);
    const sessao = paciente?.sessoes[0];
    if (!paciente || !sessao) throw new Error('exemplo sem sessões');
    b.run('UPDATE sessoes SET evolucao = ? WHERE id = ?', ['Escrita no PC', sessao.id]);
    carimbar(b, PC);
    aplicarRemotas(b, [
      {
        hlc: formatarCarimbo(Date.now() + 1000, 0, CELULAR),
        tabela: 'sessoes',
        registro: sessao.id,
        campo: 'evolucao',
        valor: JSON.stringify('Escrita no celular'),
        bases: [],
        aparelho: CELULAR,
      },
    ]);

    expect(situacaoSync(b)).toMatchObject({ ligada: true, conflitos: 1 });
    const [c] = conflitosComContexto(b);
    expect(c).toMatchObject({
      pacienteId: paciente.id,
      paciente: paciente.nome,
      onde: `Evolução da sessão de ${sessao.data?.split('-').reverse().join('/')}`,
    });
    expect(c?.versoes.map((v) => [v.nomeAparelho, v.valor])).toEqual([
      ['outro aparelho', 'Escrita no celular'],
      ['PC', 'Escrita no PC'],
    ]);
  });
});
