// Consultório que entra pela conta Google ou Microsoft (ADR 0018): a chave vai aberta no cofre da
// pasta do app, sem senha nem kit.
import { prontoCaixa } from '@psixia/crypto/caixa';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  aparelhoDesligado,
  baixarConsultorio,
  chaveDaConta,
  chaveDaSincronizacao,
  cofreDaNuvem,
  esquecerSincronizacao,
  identidadeDoAparelho,
  PASTA,
  pedirCofreNovo,
  pedirRetrato,
} from '../src';
import { aparelhoVazio, criarPaciente, entrar, ler, novaNuvem, sincronizarTodos } from './apoio';

beforeAll(prontoCaixa);

const CONTA = { conta: true } as const;
const SENHA = 'senha antiga 12345';

describe('consultório pela conta', () => {
  it('o PC cria pela conta, o celular entra sem senha e os dois trocam alterações', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    const id = criarPaciente(pc, 'Paciente Sintético');
    await pc.sync.criarConsultorio(CONTA, 'PC');
    const cofre = await cofreDaNuvem(nuvem);
    expect(cofre?.senha).toBeUndefined();
    expect(cofre?.kit).toBeUndefined();
    expect(cofre?.conta).toBeTruthy();
    await expect(baixarConsultorio(nuvem, { senha: SENHA })).rejects.toMatchObject({
      codigo: 'nao_configurado',
    });
    const celular = await entrar('Celular', nuvem, CONTA);
    expect(ler(celular, 'pacientes', id)).toMatchObject({ nome: 'Paciente Sintético' });
    const outro = criarPaciente(celular, 'Outro Sintético');
    await sincronizarTodos([celular, pc]);
    expect(ler(pc, 'pacientes', outro)).toMatchObject({ nome: 'Outro Sintético' });
    const { chave, idChave } = await chaveDaConta(nuvem, cofre?.chave);
    expect(chave).toEqual(chaveDaSincronizacao(pc.banco));
    expect(idChave).toBe(cofre?.chave);
  });

  it('consultório antigo, com senha: pede a senha uma vez e depois passa a abrir pela conta', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    criarPaciente(pc, 'Paciente Sintético');
    await pc.sync.criarConsultorio(SENHA, 'PC');
    await expect(baixarConsultorio(nuvem, CONTA)).rejects.toMatchObject({
      codigo: 'precisa_senha',
    });
    await expect(chaveDaConta(nuvem)).rejects.toMatchObject({ codigo: 'precisa_senha' });
    const celular = await entrar('Celular', nuvem, SENHA);
    pedirCofreNovo(celular.banco, CONTA);
    await celular.sync.sincronizar();
    const cofre = await cofreDaNuvem(nuvem);
    expect(cofre).toMatchObject({ motivo: 'conta' });
    expect(cofre?.senha).toBeUndefined();
    await expect(baixarConsultorio(nuvem, CONTA)).resolves.toBeTruthy();
    // O PC continua sincronizando com a mesma chave.
    const r = await pc.sync.sincronizar();
    expect(r.senhaTrocada).toBe(false);
  });

  it('a pasta mexida não engana: cofre pela conta com selo errado é ignorado', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    await pc.sync.criarConsultorio(CONTA, 'PC');
    const cofre = await cofreDaNuvem(nuvem);
    const falso = { ...cofre, conta: Buffer.alloc(32, 7).toString('base64') };
    const caminho = `${PASTA.cofres}${cofre?.chave}/${String(Date.now() + 10_000).padStart(15, '0')}.json`;
    await nuvem.gravar(caminho, new TextEncoder().encode(JSON.stringify(falso)));
    await expect(baixarConsultorio(nuvem, CONTA)).rejects.toMatchObject({
      codigo: 'precisa_senha',
    });
    // Para abrir um aparelho, vale o último cofre com selo que confere.
    expect((await chaveDaConta(nuvem, cofre?.chave)).chave).toEqual(chaveDaSincronizacao(pc.banco));
  });

  it('aparelho desligado pela conta: marcado na nuvem, e o que ele mandar é ignorado', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    await pc.sync.criarConsultorio(CONTA, 'PC');
    const celular = await entrar('Celular', nuvem, CONTA);
    await sincronizarTodos([celular, pc]);
    const idCel = identidadeDoAparelho(celular.banco)?.id as string;
    const antes = chaveDaSincronizacao(pc.banco);
    await pc.sync.desligarAparelho(idCel, CONTA);
    expect(chaveDaSincronizacao(pc.banco)).toEqual(antes);
    expect(await aparelhoDesligado(nuvem, idCel)).toBe(true);
    expect(await aparelhoDesligado(nuvem, identidadeDoAparelho(pc.banco)?.id as string)).toBe(
      false,
    );
    const depois = criarPaciente(celular, 'Escrito Depois');
    // O celular fica sabendo pelo pacote do PC (cifrado com a chave do consultório): a rodada
    // em que ele chega termina, e a seguinte avisa `desligado` (o app então apaga o aparelho).
    await celular.sync.sincronizar();
    expect(
      celular.banco.all('SELECT 1 FROM dispositivos WHERE id = ? AND revogado_em IS NOT NULL', [
        idCel,
      ]),
    ).toHaveLength(1);
    await expect(celular.sync.sincronizar()).rejects.toMatchObject({ codigo: 'desligado' });
    await pc.sync.sincronizar();
    expect(ler(pc, 'pacientes', depois)).toBeUndefined();
    // O PC, que desligou, não está desligado.
    await expect(pc.sync.sincronizar()).resolves.toBeTruthy();
  });

  it('só o aviso de outro aparelho conta como desligado (nada se apaga por engano)', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    await pc.sync.criarConsultorio(CONTA, 'PC');
    const idPc = identidadeDoAparelho(pc.banco)?.id as string;
    const aviso = (conteudo: string) =>
      nuvem.gravar(`${PASTA.desligados}${idPc}.json`, new TextEncoder().encode(conteudo));
    expect(await aparelhoDesligado(nuvem, idPc)).toBe(false);
    await aviso('não é json');
    expect(await aparelhoDesligado(nuvem, idPc)).toBe(false);
    await aviso('null');
    expect(await aparelhoDesligado(nuvem, idPc)).toBe(false);
    await aviso(JSON.stringify({ em: new Date().toISOString() }));
    expect(await aparelhoDesligado(nuvem, idPc)).toBe(false);
    // Quem desliga nunca é o próprio aparelho (`desligarAparelho` recusa).
    await aviso(JSON.stringify({ em: new Date().toISOString(), por: idPc }));
    expect(await aparelhoDesligado(nuvem, idPc)).toBe(false);
    await aviso(JSON.stringify({ em: new Date().toISOString(), por: 'outro' }));
    expect(await aparelhoDesligado(nuvem, idPc)).toBe(true);
    // A conexão cai: lança, e quem chama não apaga nada.
    nuvem.falhar = (op) => op === 'ler';
    await expect(aparelhoDesligado(nuvem, idPc)).rejects.toThrow(/Falha simulada/);
    nuvem.falhar = (op) => op === 'listar';
    await expect(aparelhoDesligado(nuvem, idPc)).rejects.toThrow(/Falha simulada/);
  });

  it('backup restaurado no PC: chave nova, e o celular é avisado para trocar os dados', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    const id = criarPaciente(pc, 'Paciente Sintético');
    await pc.sync.criarConsultorio(CONTA, 'PC');
    const celular = await entrar('Celular', nuvem, CONTA);
    const antiga = (await cofreDaNuvem(nuvem))?.chave as string;
    // O PC "restaura": o banco fica como está aqui, e o consultório recomeça numa chave nova.
    esquecerSincronizacao(pc.banco);
    const nova = await pc.sync.criarConsultorio(CONTA, 'PC', { substituir: true });
    expect(nova).not.toBe(antiga);
    expect(await cofreDaNuvem(nuvem)).toMatchObject({ motivo: 'restauracao', chave: nova });
    await expect(celular.sync.sincronizar()).rejects.toMatchObject({ codigo: 'restaurado' });
    // A chave antiga continua achável (aparelho bloqueado desde antes da restauração).
    expect((await chaveDaConta(nuvem, antiga)).idChave).toBe(antiga);
    const e = await baixarConsultorio(nuvem, CONTA);
    expect(e.idChave).toBe(nova);
    const novoCel = await entrar('Celular', nuvem, CONTA);
    expect(ler(novoCel, 'pacientes', id)).toMatchObject({ nome: 'Paciente Sintético' });
  });

  it('o retrato vai de novo quando o banco muda sem registro (importação)', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    await pc.sync.criarConsultorio(CONTA, 'PC');
    const r1 = await pc.sync.sincronizar();
    expect(r1.retratoEnviado).toBe(false);
    pedirRetrato(pc.banco);
    const r2 = await pc.sync.sincronizar();
    expect(r2.retratoEnviado).toBe(true);
    expect((await pc.sync.sincronizar()).retratoEnviado).toBe(false);
  });

  it('com o app em uso, o retrato fica para depois e vai na rodada com o app parado', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    await pc.sync.criarConsultorio(CONTA, 'PC');
    await pc.sync.sincronizar();
    pedirRetrato(pc.banco);
    const adiada = await pc.sync.sincronizar({ pesado: false });
    expect(adiada).toMatchObject({ retratoEnviado: false, adiado: true });
    const depois = await pc.sync.sincronizar();
    expect(depois.retratoEnviado).toBe(true);
    expect(depois.adiado).toBeUndefined();
  });
});
