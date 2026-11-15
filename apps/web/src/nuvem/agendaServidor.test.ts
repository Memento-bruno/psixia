// Servidor da agenda pública (servidor/agenda, ADR 0028), com o SQLite do Node no lugar do Durable
// Object e chaves Ed25519 de teste geradas aqui.
import { DatabaseSync } from 'node:sqlite';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  apelidoValido,
  type Banco,
  executar,
  fraseAssinada,
  type PedidoAssinado,
  paraBase64Url,
  preparar,
  proximaHoraCheia,
  sugerirApelido,
} from '../../../../servidor/agenda/agendas';
import { rotear } from '../../../../servidor/agenda/worker';

// Segunda, 16/11/2026, 09:00 em Brasília.
const T0 = Date.UTC(2026, 10, 16, 12, 0);

function novoBanco(): { b: Banco; db: DatabaseSync } {
  const db = new DatabaseSync(':memory:');
  const b: Banco = { exec: (q, ...p) => db.prepare(q).all(...p) as Record<string, unknown>[] };
  preparar(b);
  return { b, db };
}

type Par = { publica: string; privada: CryptoKey };
async function novoPar(): Promise<Par> {
  const k = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey));
  return { publica: paraBase64Url(raw), privada: k.privateKey };
}

async function assinado(
  par: Par,
  acao: PedidoAssinado['acao'],
  apelido: string,
  corpo: unknown,
  ts: number,
): Promise<PedidoAssinado> {
  const texto = JSON.stringify(corpo);
  const frase = await fraseAssinada(acao, apelido, ts, texto);
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: 'Ed25519' }, par.privada, new TextEncoder().encode(frase)),
  );
  return { acao, apelido, ts, corpo: texto, assinatura: paraBase64Url(sig) };
}

const CAIXA = paraBase64Url(new Uint8Array(32).fill(7));

function publicacao(extra: Record<string, unknown> = {}) {
  return {
    perfil: {
      nome: 'Ana Inventada Souza',
      titulo: 'Psicóloga',
      crp: '06/000000',
      apresentacao: 'Atendo adultos.',
      cor: '#2F6F5E',
    },
    modo: 'livres_e_bloqueios',
    regras: { antecedenciaHoras: 12, diasAFrente: 30 },
    whatsapp: '5511988887777',
    modelo: 'Olá! Sou {nome}. Gostaria de reservar o horário de {dia}, às {hora}.',
    links: [
      { id: 'principal', ativo: true },
      { id: 'insta01', ativo: true },
      { id: 'cartao1', ativo: false },
    ],
    mascara: {
      v: 1,
      duracao: 50,
      dias: [
        {
          data: '2026-11-16',
          h: [
            [480, 'I'],
            [540, 'I'],
            [600, 'L'],
          ],
        },
        { data: '2026-11-17', h: [[480, 'L']] },
      ],
    },
    ...extra,
  };
}

let par: Par;
let outro: Par;
beforeAll(async () => {
  par = await novoPar();
  outro = await novoPar();
});

async function criada(apelido = 'ana-souza') {
  const { b, db } = novoBanco();
  await executar(
    b,
    'criar',
    await assinado(par, 'criar', apelido, { chaveAssinatura: par.publica, chaveCaixa: CAIXA }, T0),
    T0,
  );
  return { b, db };
}

describe('apelido', () => {
  it('confere formato e nomes reservados', () => {
    expect(apelidoValido('ana-souza')).toBe(true);
    expect(apelidoValido('ana--souza')).toBe(false);
    expect(apelidoValido('-ana')).toBe(false);
    expect(apelidoValido('Ana')).toBe(false);
    expect(apelidoValido('ab')).toBe(false);
    expect(apelidoValido('api')).toBe(false);
    expect(apelidoValido('psixia')).toBe(false);
    expect(apelidoValido('a'.repeat(41))).toBe(false);
    expect(sugerirApelido('  Ána Souza  Lima ')).toBe('ana-souza-lima');
  });
});

describe('servidor da agenda', () => {
  it('cria com a chave pública e recusa apelido repetido', async () => {
    const { b } = await criada();
    expect(await executar(b, 'existe', {}, T0)).toEqual({ existe: true });
    await expect(
      executar(
        b,
        'criar',
        await assinado(
          outro,
          'criar',
          'ana-souza',
          { chaveAssinatura: outro.publica, chaveCaixa: CAIXA },
          T0 + 1,
        ),
        T0 + 1,
      ),
    ).rejects.toMatchObject({ codigo: 'apelido_em_uso', status: 409 });
  });

  it('só a dona publica: outra chave, relógio errado e pedido repetido são recusados', async () => {
    const { b } = await criada();
    await expect(
      executar(
        b,
        'publicar',
        await assinado(outro, 'publicar', 'ana-souza', publicacao(), T0 + 10),
        T0 + 10,
      ),
    ).rejects.toMatchObject({ codigo: 'assinatura' });
    await expect(
      executar(
        b,
        'publicar',
        await assinado(par, 'publicar', 'ana-souza', publicacao(), T0 - 20 * 60_000),
        T0,
      ),
    ).rejects.toMatchObject({ codigo: 'relogio' });
    const ok = await assinado(par, 'publicar', 'ana-souza', publicacao(), T0 + 10);
    await executar(b, 'publicar', ok, T0 + 10);
    await expect(executar(b, 'publicar', ok, T0 + 20)).rejects.toMatchObject({
      codigo: 'repetido',
    });
    // Assinatura de outra agenda (mesma chave, outro apelido) não vale aqui.
    const deOutra = await assinado(par, 'publicar', 'outra-agenda', publicacao(), T0 + 30);
    await expect(
      executar(b, 'publicar', { ...deOutra, apelido: 'ana-souza' }, T0 + 30),
    ).rejects.toMatchObject({ codigo: 'assinatura' });
    // Corpo trocado depois de assinado.
    const trocado = await assinado(par, 'publicar', 'ana-souza', publicacao(), T0 + 40);
    trocado.corpo = trocado.corpo.replace('Ana', 'Eva');
    await expect(executar(b, 'publicar', trocado, T0 + 40)).rejects.toMatchObject({
      codigo: 'assinatura',
    });
  });

  it('a máscara só aceita data, minuto e estado', async () => {
    const { b } = await criada();
    const comTitulo = publicacao();
    (comTitulo.mascara.dias[0] as unknown as Record<string, unknown>).titulo = 'Sessão com Maria';
    await expect(
      executar(
        b,
        'publicar',
        await assinado(par, 'publicar', 'ana-souza', comTitulo, T0 + 1),
        T0 + 1,
      ),
    ).rejects.toMatchObject({ codigo: 'invalido' });
    const comTres = publicacao();
    (comTres.mascara.dias[1] as { h: unknown[] }).h = [[480, 'L', 'Maria']];
    await expect(
      executar(
        b,
        'publicar',
        await assinado(par, 'publicar', 'ana-souza', comTres, T0 + 2),
        T0 + 2,
      ),
    ).rejects.toMatchObject({ codigo: 'invalido' });
    const estado = publicacao();
    (estado.mascara.dias[1] as { h: unknown[] }).h = [[480, 'sessao']];
    await expect(
      executar(b, 'publicar', await assinado(par, 'publicar', 'ana-souza', estado, T0 + 3), T0 + 3),
    ).rejects.toMatchObject({ codigo: 'invalido' });
    const html = publicacao({ perfil: { ...publicacao().perfil, apresentacao: '<script>' } });
    await expect(
      executar(b, 'publicar', await assinado(par, 'publicar', 'ana-souza', html, T0 + 4), T0 + 4),
    ).rejects.toMatchObject({ codigo: 'invalido' });
    const variavel = publicacao({ modelo: 'Meu CPF é {cpf}' });
    await expect(
      executar(
        b,
        'publicar',
        await assinado(par, 'publicar', 'ana-souza', variavel, T0 + 5),
        T0 + 5,
      ),
    ).rejects.toMatchObject({ codigo: 'invalido' });
  });

  it('o visitante vê o cabeçalho e a máscara, nunca o WhatsApp nem o modelo; link desligado sai', async () => {
    const { b, db } = await criada();
    // Campos a mais na publicação não são guardados.
    const comLixo = publicacao({
      pacientes: ['Maria Inventada'],
      eventos: [{ titulo: 'Dentista' }],
    });
    await executar(
      b,
      'publicar',
      await assinado(par, 'publicar', 'ana-souza', comLixo, T0 + 1),
      T0 + 1,
    );
    const vista = (await executar(b, 'ver', { link: 'insta01' }, T0 + 2)) as Record<
      string,
      unknown
    >;
    expect(Object.keys(vista).sort()).toEqual([
      'apelido',
      'chaveCaixa',
      'mascara',
      'modo',
      'perfil',
      'regras',
      'validaAte',
    ]);
    const texto = JSON.stringify(vista);
    expect(texto).not.toContain('5511988887777');
    expect(texto).not.toContain('Gostaria');
    // Já passou das 09:00 em Brasília: 08:00 sai; 09:00 ainda está antes de "agora"? Agora é 09:00:00,
    // então 09:00 (540) não é futuro e sai também.
    expect((vista.mascara as { dias: { data: string; h: unknown[] }[] }).dias).toEqual([
      { data: '2026-11-16', h: [[600, 'L']] },
      { data: '2026-11-17', h: [[480, 'L']] },
    ]);
    expect(await executar(b, 'ver', { link: 'cartao1' }, T0 + 2)).toEqual({ desligado: true });
    expect(await executar(b, 'ver', { link: 'naoexiste' }, T0 + 2)).toEqual({ desligado: true });
    expect(await executar(b, 'ver', { link: '' }, T0 + 2)).toHaveProperty('perfil');
    // O que o servidor guarda: nada dos campos a mais.
    const guardado = JSON.stringify(db.prepare('SELECT * FROM agenda').all());
    expect(guardado).not.toContain('Maria');
    expect(guardado).not.toContain('Dentista');
    // Desligar o link principal tira o endereço principal do ar, na hora.
    const desligado = publicacao({
      links: [
        { id: 'principal', ativo: false },
        { id: 'insta01', ativo: true },
      ],
    });
    await executar(
      b,
      'publicar',
      await assinado(par, 'publicar', 'ana-souza', desligado, T0 + 3),
      T0 + 3,
    );
    expect(await executar(b, 'ver', { link: '' }, T0 + 4)).toEqual({ desligado: true });
    expect(await executar(b, 'ver', { link: 'insta01' }, T0 + 4)).toHaveProperty('perfil');
  });

  it('a mudança da máscara só aparece na hora cheia seguinte', async () => {
    const { b } = await criada();
    await executar(
      b,
      'publicar',
      await assinado(par, 'publicar', 'ana-souza', publicacao(), T0 + 1),
      T0 + 1,
    );
    const nova = publicacao();
    nova.mascara.dias[1] = { data: '2026-11-17', h: [[480, 'I']] };
    const t = T0 + 25 * 60_000; // 09:25
    await executar(b, 'publicar', await assinado(par, 'publicar', 'ana-souza', nova, t), t);
    const antes = (await executar(b, 'ver', {}, t + 60_000)) as {
      mascara: { dias: { h: unknown[] }[] };
      validaAte: number;
    };
    expect(antes.mascara.dias[1]?.h).toEqual([[480, 'L']]);
    expect(antes.validaAte).toBe(proximaHoraCheia(t));
    const depois = (await executar(b, 'ver', {}, proximaHoraCheia(t))) as {
      mascara: { dias: { h: unknown[] }[] };
    };
    expect(depois.mascara.dias.at(-1)?.h).toEqual([[480, 'I']]);
  });

  it('apagar a agenda exige a assinatura e libera o apelido', async () => {
    const { b } = await criada();
    await expect(
      executar(b, 'excluir', await assinado(outro, 'excluir', 'ana-souza', {}, T0 + 1), T0 + 1),
    ).rejects.toMatchObject({ codigo: 'assinatura' });
    await executar(b, 'excluir', await assinado(par, 'excluir', 'ana-souza', {}, T0 + 2), T0 + 2);
    expect(await executar(b, 'existe', {}, T0 + 3)).toEqual({ existe: false });
  });
});

describe('rotas do Worker da agenda', () => {
  const env = (b: Banco) => ({
    APP_ORIGENS: 'https://app.exemplo',
    AGENDAS: {
      idFromName: (n: string) => n,
      get: () => ({
        fetch: async (r: Request) => {
          const { acao, ...d } = (await r.json()) as { acao: string } & Record<string, unknown>;
          try {
            return Response.json(await executar(b, acao, d, Date.now()));
          } catch (e) {
            const x = e as { codigo: string; status: number };
            return Response.json({ erro: x.codigo }, { status: x.status });
          }
        },
      }),
    },
  });

  it('recusa origem estranha, apelido reservado e corpo grande; responde CORS ao app', async () => {
    const { b } = novoBanco();
    const de = (
      origem: string,
      metodo = 'GET',
      caminho = '/api/agendas/ana-souza/existe',
      corpo?: string,
    ) =>
      rotear(
        new Request(`https://agenda.exemplo${caminho}`, {
          method: metodo,
          headers: { Origin: origem },
          ...(corpo ? { body: corpo } : {}),
        }),
        env(b),
      );
    expect((await de('https://golpe.exemplo')).status).toBe(403);
    const ok = await de('https://app.exemplo');
    expect(ok.headers.get('Access-Control-Allow-Origin')).toBe('https://app.exemplo');
    expect(await ok.json()).toEqual({ existe: false });
    expect(
      await (await de('https://app.exemplo', 'GET', '/api/agendas/admin/existe')).json(),
    ).toEqual({
      existe: true,
      reservado: true,
    });
    expect(
      (await de('https://app.exemplo', 'PUT', '/api/agendas/ana-souza', 'x'.repeat(70_000))).status,
    ).toBe(413);
  });
});
