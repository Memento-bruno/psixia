// Dados que entraram no banco sem passar pelo registro de alterações (importação da versão antiga,
// banco de exemplo) precisam chegar também aos aparelhos que já estavam no consultório, não só a
// quem entra depois pelo retrato (Bruno, 31/10: o celular não recebia os dados do PC).
import { prontoCaixa } from '@psixia/crypto/caixa';
import { uuidv7 } from '@psixia/db';
import { beforeAll, describe, expect, it } from 'vitest';
import { listarConflitos, pedirRetrato, registrarOQueFalta, semCaptura } from '../src';
import {
  type Aparelho,
  aparelhoVazio,
  criarPaciente,
  criarSessao,
  editar,
  entrar,
  foto,
  ler,
  novaNuvem,
  sincronizarTodos,
} from './apoio';

beforeAll(prontoCaixa);

const CONTA = { conta: true } as const;

/** Como a importação do app antigo: muitas linhas de uma vez, sem captura. */
function importarEmMassa(a: Aparelho, n: number) {
  const ids: string[] = [];
  semCaptura(a.banco, () => {
    for (let i = 0; i < n; i++) {
      const id = criarPaciente(a, `Importado ${i}`, uuidv7());
      criarSessao(a, id, `Evolução ${i}`);
      ids.push(id);
    }
  });
  pedirRetrato(a.banco);
  return ids;
}

describe('dados sem registro (importação, exemplo)', () => {
  it('o celular que já estava no consultório recebe o que o PC importou', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    await pc.sync.criarConsultorio(CONTA, 'PC');
    const celular = await entrar('Celular', nuvem, CONTA);
    const ids = importarEmMassa(pc, 30);
    await sincronizarTodos([pc, celular]);
    for (const id of ids) expect(ler(celular, 'pacientes', id)).toBeTruthy();
    expect(foto(celular)).toEqual(foto(pc));
  });

  it('PC importou com a versão de antes: a primeira rodada da versão nova manda o que falta', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    await pc.sync.criarConsultorio(CONTA, 'PC');
    const celular = await entrar('Celular', nuvem, CONTA);
    const ids = importarEmMassa(pc, 5);
    // A versão de antes só mandou o retrato (aqui, como se o PC já tivesse registrado tudo).
    pc.banco.run(
      "INSERT OR REPLACE INTO sync_local (chave, valor) VALUES ('registro.completo', 'true')",
    );
    await sincronizarTodos([pc, celular]);
    expect(ler(celular, 'pacientes', ids[0] as string)).toBeUndefined();
    // A versão nova não tem a marca: na primeira rodada, registra e manda o que falta.
    pc.banco.run("DELETE FROM sync_local WHERE chave = 'registro.completo'");
    await sincronizarTodos([pc, celular]);
    expect(ler(celular, 'pacientes', ids[0] as string)).toMatchObject({ nome: 'Importado 0' });
  });

  it('dois aparelhos com a mesma linha sem registro não criam conflito nem repetem', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    await pc.sync.criarConsultorio(CONTA, 'PC');
    const ids = importarEmMassa(pc, 3);
    // O celular entra pelo retrato que já tem as linhas importadas, ainda sem registro.
    await pc.sync.enviarRetrato();
    const celular = await entrar('Celular', nuvem, CONTA);
    const sessao = celular.banco.all<{ id: string }>(
      'SELECT id FROM sessoes WHERE paciente_id = ?',
      [ids[0] as string],
    )[0]?.id as string;
    // No celular, a evolução é editada antes de qualquer registro chegar.
    editar(celular, 'sessoes', sessao, 'evolucao', 'Escrita no celular');
    registrarOQueFalta(celular.banco, 'celular');
    await sincronizarTodos([pc, celular]);
    expect(listarConflitos(pc.banco)).toEqual([]);
    expect(listarConflitos(celular.banco)).toEqual([]);
    expect(ler(pc, 'sessoes', sessao)).toMatchObject({ evolucao: 'Escrita no celular' });
    expect(foto(celular)).toEqual(foto(pc));
  });

  it('não registra de novo o que já tem registro', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    await pc.sync.criarConsultorio(CONTA, 'PC');
    criarPaciente(pc, 'Com registro');
    await pc.sync.sincronizar();
    expect(registrarOQueFalta(pc.banco, 'pc')).toBe(0);
  });

  it('com o app em uso, o registro da importação fica para a rodada com o app parado', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    await pc.sync.criarConsultorio(CONTA, 'PC');
    const celular = await entrar('Celular', nuvem, CONTA);
    const ids = importarEmMassa(pc, 5);
    pc.banco.run("DELETE FROM sync_local WHERE chave = 'registro.completo'");
    const emUso = await pc.sync.sincronizar({ pesado: false });
    expect(emUso).toMatchObject({ adiado: true, enviadas: 0, retratoEnviado: false });
    await celular.sync.sincronizar();
    expect(ler(celular, 'pacientes', ids[0] as string)).toBeFalsy();
    const parado = await pc.sync.sincronizar();
    expect(parado.adiado).toBeUndefined();
    expect(parado.enviadas).toBeGreaterThan(0);
    await sincronizarTodos([pc, celular]);
    for (const id of ids) expect(ler(celular, 'pacientes', id)).toBeTruthy();
  });
});
