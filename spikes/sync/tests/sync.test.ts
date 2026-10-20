import fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import { RelogioHibrido } from '../src/hlc';
import {
  decifrar,
  novaChaveDados,
  PastaNuvemSimulada,
  prontoParaCifrar,
  Sincronizador,
} from '../src/nuvem';
import { Replica } from '../src/replica';

const CLINICAS = new Set(['evolucao', 'anamnese']);
const P = 'pacientes';
const S = 'sessoes';

beforeAll(prontoParaCifrar);

function aparelhos(nomes: string[], relogios: Record<string, () => number> = {}) {
  const pasta = new PastaNuvemSimulada();
  const chave = novaChaveDados();
  const lista = nomes.map((no) => {
    const replica = new Replica(no, CLINICAS, relogios[no]);
    return { replica, sync: new Sincronizador(replica, pasta, chave) };
  });
  return { pasta, chave, lista };
}

async function sincronizarTodos(lista: { sync: Sincronizador }[]) {
  for (const a of lista) await a.sync.enviar();
  for (const a of lista) await a.sync.receber();
}

describe('dois aparelhos editando o mesmo paciente sem internet', () => {
  it('junta campos diferentes e guarda as duas versões do texto clínico', async () => {
    const { lista } = aparelhos(['pc', 'celular']);
    const [pc, cel] = lista as [(typeof lista)[0], (typeof lista)[0]];
    pc.replica.editar(P, 'p1', 'nome', 'Paciente Sintético');
    pc.replica.editar(S, 's1', 'evolucao', 'Texto inicial');
    await sincronizarTodos(lista);

    // Agora os dois ficam offline e editam ao mesmo tempo.
    pc.replica.editar(P, 'p1', 'telefone', '+55 11 90000-0000');
    pc.replica.editar(S, 's1', 'evolucao', 'Versão escrita no PC');
    cel.replica.editar(P, 'p1', 'email', 'paciente@exemplo.com');
    cel.replica.editar(S, 's1', 'evolucao', 'Versão escrita no celular');
    await sincronizarTodos(lista);

    expect(pc.replica.estado()).toEqual(cel.replica.estado());
    expect(cel.replica.campo(P, 'p1', 'telefone')?.valor).toBe('+55 11 90000-0000');
    expect(pc.replica.campo(P, 'p1', 'email')?.valor).toBe('paciente@exemplo.com');
    const evolucao = pc.replica.campo(S, 's1', 'evolucao');
    expect(evolucao?.conflito).toBe(true);
    expect(evolucao?.versoes.map((v) => v.valor).sort()).toEqual([
      'Versão escrita no PC',
      'Versão escrita no celular',
    ]);

    // A psicóloga resolve escrevendo a versão final: o conflito some nos dois aparelhos.
    pc.replica.editar(S, 's1', 'evolucao', 'Versão final juntando as duas');
    await sincronizarTodos(lista);
    expect(cel.replica.campo(S, 's1', 'evolucao')).toEqual(pc.replica.campo(S, 's1', 'evolucao'));
    expect(cel.replica.campo(S, 's1', 'evolucao')?.conflito).toBe(false);
  });

  it('edição em sequência (um viu a do outro) não é conflito', async () => {
    const { lista } = aparelhos(['pc', 'celular']);
    const [pc, cel] = lista as [(typeof lista)[0], (typeof lista)[0]];
    pc.replica.editar(S, 's1', 'evolucao', 'Primeira versão');
    await sincronizarTodos(lista);
    cel.replica.editar(S, 's1', 'evolucao', 'Segunda versão, depois de ler a primeira');
    await sincronizarTodos(lista);
    expect(pc.replica.campo(S, 's1', 'evolucao')).toMatchObject({
      valor: 'Segunda versão, depois de ler a primeira',
      conflito: false,
    });
  });

  it('celular com relógio 2 horas atrasado: quem editou depois de ver continua vencendo', async () => {
    let agora = 1_800_000_000_000;
    const { lista } = aparelhos(['pc', 'celular'], {
      pc: () => agora,
      celular: () => agora - 2 * 3600_000,
    });
    const [pc, cel] = lista as [(typeof lista)[0], (typeof lista)[0]];
    pc.replica.editar(P, 'p1', 'telefone', 'antigo');
    await sincronizarTodos(lista);
    agora += 60_000;
    cel.replica.editar(P, 'p1', 'telefone', 'novo, corrigido no celular');
    await sincronizarTodos(lista);
    expect(pc.replica.campo(P, 'p1', 'telefone')?.valor).toBe('novo, corrigido no celular');
  });
});

describe('a nuvem só vê dados cifrados', () => {
  it('nenhum texto aparece nos arquivos da nuvem', async () => {
    const { pasta, lista } = aparelhos(['pc']);
    lista[0]?.replica.editar(S, 's1', 'evolucao', 'SEGREDO-CLINICO-SINTETICO');
    await lista[0]?.sync.enviar();
    for (const bytes of pasta.arquivos.values()) {
      expect(Buffer.from(bytes).includes('SEGREDO-CLINICO-SINTETICO')).toBe(false);
    }
  });

  it('recusa pacote adulterado, trocado de nome ou de outra chave', async () => {
    const { pasta, chave, lista } = aparelhos(['pc']);
    lista[0]?.replica.editar(P, 'p1', 'nome', 'X');
    await lista[0]?.sync.enviar();
    const [nome] = [...pasta.arquivos.keys()] as [string];
    const original = pasta.arquivos.get(nome) as Uint8Array;
    expect(decifrar(chave, nome, original)).toContain('"X"');

    const adulterado = original.slice();
    adulterado[adulterado.length - 1] = (adulterado[adulterado.length - 1] ?? 0) ^ 1;
    expect(() => decifrar(chave, nome, adulterado)).toThrow();
    expect(() => decifrar(chave, 'alteracoes/pc/0000000002.bin', original)).toThrow();
    expect(() => decifrar(novaChaveDados(), nome, original)).toThrow();
  });
});

describe('relógio híbrido', () => {
  it('nunca repete nem volta, mesmo com o relógio do aparelho parado ou voltando', () => {
    let t = 1000;
    const r = new RelogioHibrido('a', () => t);
    const vistos: string[] = [];
    for (const passo of [0, 0, -500, 10, 0, -10_000, 1]) {
      t += passo;
      vistos.push(r.novo());
    }
    expect([...vistos].sort()).toEqual(vistos);
    expect(new Set(vistos).size).toBe(vistos.length);
  });
});

describe('propriedade: aparelhos offline com edições aleatórias sempre terminam iguais', () => {
  const NOS = ['pc', 'celular', 'tablet'] as const;
  const comando = fc.oneof(
    fc.record({
      tipo: fc.constant('editar' as const),
      aparelho: fc.integer({ min: 0, max: 2 }),
      tabela: fc.constantFrom(P, S),
      linha: fc.constantFrom('a', 'b'),
      coluna: fc.constantFrom('nome', 'telefone', 'evolucao', 'anamnese'),
      valor: fc.string({ maxLength: 8 }),
    }),
    fc.record({ tipo: fc.constant('enviar' as const), aparelho: fc.integer({ min: 0, max: 2 }) }),
    fc.record({ tipo: fc.constant('receber' as const), aparelho: fc.integer({ min: 0, max: 2 }) }),
    fc.record({
      tipo: fc.constant('relogio' as const),
      passo: fc.integer({ min: -5000, max: 5000 }),
    }),
  );

  it('converge e nenhum texto clínico some sem alguém ter visto', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(comando, { maxLength: 60 }), async (comandos) => {
        let agora = 1_800_000_000_000;
        const { lista } = aparelhos([...NOS], {
          pc: () => agora,
          celular: () => agora - 3_000,
          tablet: () => agora + 7_000,
        });
        for (const c of comandos) {
          if (c.tipo === 'relogio') agora += c.passo;
          else if (c.tipo === 'editar') {
            lista[c.aparelho]?.replica.editar(c.tabela, c.linha, c.coluna, c.valor);
          } else if (c.tipo === 'enviar') await lista[c.aparelho]?.sync.enviar();
          else await lista[c.aparelho]?.sync.receber();
        }
        await sincronizarTodos(lista);

        const estados = lista.map((a) => a.replica.estado());
        expect(estados[1]).toEqual(estados[0]);
        expect(estados[2]).toEqual(estados[0]);

        // Toda versão de texto clínico continua visível, ou foi substituída por quem a tinha na tela.
        const todas = lista[0]?.replica.todas() ?? [];
        const vistas = new Set(todas.flatMap((a) => a.bases));
        for (const a of todas.filter((x) => CLINICAS.has(x.coluna))) {
          const campo = lista[0]?.replica.campo(a.tabela, a.linha, a.coluna);
          const visivel = campo?.versoes.some((v) => v.carimbo === a.carimbo);
          expect(visivel || vistas.has(a.carimbo)).toBe(true);
        }
      }),
      { numRuns: 500 },
    );
  });
});
