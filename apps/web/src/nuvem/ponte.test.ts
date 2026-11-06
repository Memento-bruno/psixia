// O recado do login no Worker (servidor/ponte.ts): só sai com o código que o Safari mostrou.
import { describe, expect, it } from 'vitest';
import { provaDoCodigo as provaDoServidor } from '../../../../servidor/ponte';
import { PonteFalsa } from '../../tests/ponte-falsa';
import { provaDoCodigo } from './conta';

const SITE = 'https://psixia.teste';
const ESTADO = 'A'.repeat(43);
const CODIGO = '482915';

function pedido(
  ponte: PonteFalsa,
  metodo: 'GET' | 'POST',
  caminho: string,
  corpo?: unknown,
  cabecalhos: Record<string, string> = { 'Sec-Fetch-Site': 'same-origin' },
) {
  return ponte.fetch(
    new Request(`${SITE}${caminho}`, {
      method: metodo,
      headers: { 'Content-Type': 'application/json', ...cabecalhos },
      ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
    }),
  );
}

async function deixar(ponte: PonteFalsa, estado = ESTADO, codigo = CODIGO) {
  return pedido(ponte, 'POST', `/api/recado?estado=${estado}`, {
    codigo: 'codigo-do-google',
    prova: await provaDoCodigo(estado, codigo),
  });
}

const abrir = (ponte: PonteFalsa, numero: string, estado = ESTADO) =>
  pedido(ponte, 'POST', `/api/recado/abrir?estado=${estado}`, { numero });

describe('recado do login', () => {
  it('a página de volta e o Worker calculam a mesma prova', async () => {
    expect(await provaDoCodigo(ESTADO, CODIGO)).toBe(await provaDoServidor(ESTADO, CODIGO));
    expect(await provaDoCodigo(ESTADO, CODIGO)).toMatch(/^[0-9a-f]{64}$/);
    expect(await provaDoCodigo(ESTADO, CODIGO)).not.toBe(await provaDoCodigo(ESTADO, '482916'));
  });

  it('a leitura pelo "state" só diz que chegou: o código do login não sai', async () => {
    const ponte = new PonteFalsa();
    expect(await (await pedido(ponte, 'GET', `/api/recado?estado=${ESTADO}`)).json()).toEqual({});
    expect((await deixar(ponte)).status).toBe(200);
    const r = await pedido(ponte, 'GET', `/api/recado?estado=${ESTADO}`);
    const texto = await r.text();
    expect(JSON.parse(texto)).toEqual({ chegou: true });
    expect(texto).not.toContain('codigo-do-google');
    // E continua lá (ler pelo "state" não gasta o recado).
    expect(await (await pedido(ponte, 'GET', `/api/recado?estado=${ESTADO}`)).json()).toEqual({
      chegou: true,
    });
  });

  it('com o código certo, entrega uma vez só e apaga', async () => {
    const ponte = new PonteFalsa();
    await deixar(ponte);
    const r = await abrir(ponte, CODIGO);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ codigo: 'codigo-do-google' });
    expect(ponte.caixas.get(ESTADO)?.armazem.dados.size).toBe(0);
    expect((await abrir(ponte, CODIGO)).status).toBe(404);
  });

  it('5 códigos errados apagam o recado (nem o certo abre depois)', async () => {
    const ponte = new PonteFalsa();
    await deixar(ponte);
    for (const restam of [4, 3, 2, 1]) {
      const r = await abrir(ponte, '000000');
      expect(r.status).toBe(403);
      expect(await r.json()).toEqual({ error: 'numero', restam });
    }
    const ultima = await abrir(ponte, '000000');
    expect(await ultima.json()).toEqual({ error: 'numero', restam: 0 });
    expect(ponte.caixas.get(ESTADO)?.armazem.dados.size).toBe(0);
    expect((await abrir(ponte, CODIGO)).status).toBe(404);
    expect(await (await pedido(ponte, 'GET', `/api/recado?estado=${ESTADO}`)).json()).toEqual({});
  });

  it('o código de outro login não abre este', async () => {
    const ponte = new PonteFalsa();
    const outro = 'B'.repeat(43);
    await deixar(ponte, ESTADO, CODIGO);
    await deixar(ponte, outro, '111111');
    expect((await abrir(ponte, '111111')).status).toBe(403);
    expect((await abrir(ponte, CODIGO, outro)).status).toBe(403);
  });

  it('sem a prova (ou com uma prova malformada), nada é guardado', async () => {
    const ponte = new PonteFalsa();
    for (const corpo of [
      { codigo: 'x' },
      { codigo: 'x', prova: CODIGO },
      { codigo: 'x', prova: 'z'.repeat(64) },
      { prova: 'a'.repeat(64) },
    ]) {
      const r = await pedido(ponte, 'POST', `/api/recado?estado=${ESTADO}`, corpo);
      expect(r.status).toBe(400);
    }
    expect(ponte.caixas.get(ESTADO)?.armazem.dados.size ?? 0).toBe(0);
  });

  it('só a primeira gravação vale', async () => {
    const ponte = new PonteFalsa();
    expect((await deixar(ponte, ESTADO, CODIGO)).status).toBe(200);
    expect((await deixar(ponte, ESTADO, '222222')).status).toBe(409);
    expect((await abrir(ponte, '222222')).status).toBe(403);
    expect((await abrir(ponte, CODIGO)).status).toBe(200);
  });

  it('vence em 10 minutos', async () => {
    const ponte = new PonteFalsa();
    const antes = Date.now();
    await deixar(ponte);
    const alarme = ponte.caixas.get(ESTADO)?.armazem.alarme ?? 0;
    expect(alarme - antes).toBeGreaterThanOrEqual(10 * 60_000);
    expect(alarme - antes).toBeLessThan(10 * 60_000 + 5_000);
    await ponte.vencer(ESTADO);
    expect((await abrir(ponte, CODIGO)).status).toBe(404);
  });

  it('o código vai no corpo e tem 6 números; o "state" de teste e um "state" errado são recusados', async () => {
    const ponte = new PonteFalsa();
    await deixar(ponte);
    for (const numero of ['12345', '1234567', 'abcdef', '']) {
      expect((await abrir(ponte, numero)).status).toBe(400);
    }
    // Formato errado não gasta tentativa.
    expect((await abrir(ponte, CODIGO)).status).toBe(200);
    expect((await abrir(ponte, CODIGO, 'curto')).status).toBe(400);
    const teste = '0'.repeat(43);
    expect(await (await pedido(ponte, 'GET', `/api/recado?estado=${teste}`)).json()).toEqual({});
    expect((await abrir(ponte, CODIGO, teste)).status).toBe(400);
    expect(ponte.caixas.has(teste)).toBe(false);
  });

  it('pedido de outro site é recusado', async () => {
    const ponte = new PonteFalsa();
    await deixar(ponte);
    const r = await pedido(
      ponte,
      'POST',
      `/api/recado/abrir?estado=${ESTADO}`,
      { numero: CODIGO },
      { Origin: 'https://golpe.teste', 'Sec-Fetch-Site': 'cross-site' },
    );
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ error: 'origem' });
  });
});
