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
    await expect(new OneDrive('t', responder(503, 'ocupado')).listar('v1/')).rejects.toThrow(
      /A nuvem recusou o pedido \(OneDrive: listar, código 503\)/,
    );
  });
});
