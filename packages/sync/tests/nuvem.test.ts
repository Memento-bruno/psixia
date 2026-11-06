// Erros da nuvem viram mensagens que a psicóloga entende.
import { describe, expect, it } from 'vitest';
import { NuvemSemAcesso, NuvemSemEspaco, OneDrive } from '../src';

const responder = (status: number, corpo: string) => async () =>
  new Response(corpo, { status, headers: { 'Content-Type': 'application/json' } });

describe('erros da nuvem', () => {
  it('conta Microsoft de empresa sem OneDrive pede uma conta pessoal', async () => {
    const corpo = '{"error":{"code":"BadRequest","message":"Tenant does not have a SPO license."}}';
    const pasta = new OneDrive('token', responder(400, corpo));
    await expect(pasta.listar('v1/cofres/')).rejects.toBeInstanceOf(NuvemSemEspaco);
    await expect(pasta.listar('v1/cofres/')).rejects.toThrow(/conta pessoal/);
  });

  it('acesso vencido pede para entrar de novo; outros erros dizem o código em português', async () => {
    await expect(new OneDrive('t', responder(401, '')).listar('v1/')).rejects.toBeInstanceOf(
      NuvemSemAcesso,
    );
    await expect(new OneDrive('t', responder(403, 'proibido')).listar('v1/')).rejects.toThrow(
      /A nuvem recusou o pedido \(OneDrive: listar, código 403\)/,
    );
  });

  it('nuvem ocupada ou fora do ar (429, 500, 503): mensagem simples, sem o JSON da nuvem', async () => {
    for (const status of [429, 500, 503]) {
      const corpo = '{"error":{"code":"serviceNotAvailable","message":"Service unavailable"}}';
      const falha = new OneDrive('t', responder(status, corpo)).listar('v1/');
      await expect(falha).rejects.toThrow(
        `O OneDrive está ocupado ou fora do ar agora (código ${status}). Nada se perdeu: tente de novo daqui a pouco.`,
      );
    }
  });
});
