// Simulação de três aparelhos offline com edições, envios e recebimentos em qualquer ordem, relógios
// desencontrados, um aparelho que entra no meio pelo retrato e conexões que caem. Em todos os
// cenários: no fim, os três ficam idênticos e nenhuma versão de texto clínico some sem que alguém a
// tenha visto.
import { prontoCaixa } from '@psieasy/crypto/caixa';
import fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import { carimbar, identidadeDoAparelho } from '../src';
import {
  type Aparelho,
  aparelhoVazio,
  criarPaciente,
  criarSessao,
  editar,
  entrar,
  foto,
  novaNuvem,
} from './apoio';

beforeAll(prontoCaixa);

const SENHA = 'senha de teste 123';

type Acao =
  | { t: 'campo'; a: number; p: number; campo: 'email' | 'celular' | 'profissao'; v: string }
  | { t: 'evolucao'; a: number; s: number; v: string }
  | { t: 'sessao'; a: number; p: number }
  | { t: 'lixeira'; a: number; p: number; excluir: boolean }
  | { t: 'sync'; a: number; falha: boolean }
  | { t: 'relogio'; a: number; ms: number };

const acao: fc.Arbitrary<Acao> = fc.oneof(
  fc.record({
    t: fc.constant('campo' as const),
    a: fc.nat(2),
    p: fc.nat(2),
    campo: fc.constantFrom('email' as const, 'celular' as const, 'profissao' as const),
    v: fc.string({ maxLength: 6 }),
  }),
  fc.record({
    t: fc.constant('evolucao' as const),
    a: fc.nat(2),
    s: fc.nat(5),
    v: fc.string({ maxLength: 8 }),
  }),
  fc.record({ t: fc.constant('sessao' as const), a: fc.nat(2), p: fc.nat(2) }),
  fc.record({
    t: fc.constant('lixeira' as const),
    a: fc.nat(2),
    p: fc.nat(2),
    excluir: fc.boolean(),
  }),
  fc.record({ t: fc.constant('sync' as const), a: fc.nat(2), falha: fc.boolean() }),
  fc.record({
    t: fc.constant('relogio' as const),
    a: fc.nat(2),
    ms: fc.integer({ min: -7_200_000, max: 7_200_000 }),
  }),
);

describe('três aparelhos, cenários aleatórios', () => {
  it('terminam idênticos e nenhum texto clínico se perde', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(acao, { minLength: 5, maxLength: 40 }),
        fc.nat(40),
        async (acoes, entradaC) => {
          const nuvem = novaNuvem();
          const base = Date.parse('2026-10-21T12:00:00Z');
          const pc = aparelhoVazio('PC', nuvem, { ms: base });
          const pacientes = [0, 1, 2].map((i) => criarPaciente(pc, `Paciente ${i}`));
          const sessoes = pacientes.map((p) => criarSessao(pc, p, null));
          await pc.sync.criarConsultorio(SENHA, 'PC');
          const aparelhos: (Aparelho | null)[] = [
            pc,
            await entrar('Celular', nuvem, SENHA, { ms: base + 5000 }),
            null,
          ];
          const escritos: string[] = [];

          const pegar = async (i: number): Promise<Aparelho> => {
            let a = aparelhos[i];
            if (!a) {
              a = await entrar('Tablet', nuvem, SENHA, { ms: base + 10_000 });
              aparelhos[i] = a;
            }
            return a;
          };

          for (const [k, x] of acoes.entries()) {
            if (k === entradaC) await pegar(2);
            const a = await pegar(x.a);
            a.relogio.ms += 1000;
            switch (x.t) {
              case 'campo':
                editar(a, 'pacientes', pacientes[x.p] as string, x.campo, x.v);
                break;
              case 'evolucao': {
                const ids = a.banco
                  .all<{ id: string }>('SELECT id FROM sessoes ORDER BY id')
                  .map((r) => r.id);
                const id = ids[x.s % ids.length] as string;
                const texto = `${a.nome}:${k}:${x.v}`;
                editar(a, 'sessoes', id, 'evolucao', texto);
                escritos.push(texto);
                break;
              }
              case 'sessao':
                sessoes.push(criarSessao(a, pacientes[x.p] as string, null));
                break;
              case 'lixeira':
                editar(
                  a,
                  'pacientes',
                  pacientes[x.p] as string,
                  'excluido_em',
                  x.excluir ? new Date(a.relogio.ms).toISOString() : null,
                );
                break;
              case 'sync':
                if (x.falha) {
                  let n = 0;
                  nuvem.falhar = (op) => op === 'gravar' && n++ === 0;
                  await a.sync.sincronizar().catch(() => undefined);
                  nuvem.falhar = null;
                } else {
                  await a.sync.sincronizar();
                }
                break;
              case 'relogio':
                a.relogio.ms += x.ms;
                break;
            }
            // Como no app: cada gravação ganha carimbo logo depois (o worker carimba a cada pedido).
            const eu = identidadeDoAparelho(a.banco)?.id;
            if (eu) carimbar(a.banco, eu, () => a.relogio.ms);
          }
          const todos = await Promise.all([0, 1, 2].map(pegar));
          for (let volta = 0; volta < 3; volta++) for (const a of todos) await a.sync.sincronizar();

          const [f0, f1, f2] = todos.map(foto);
          expect(f1).toEqual(f0);
          expect(f2).toEqual(f0);

          // Toda versão escrita está no registro; se não está mais viva, foi substituída por alguém
          // que a tinha na tela (o carimbo dela está nas "bases" de uma alteração posterior).
          const registro = pc.banco.all<{
            hlc: string;
            valor: string;
            bases: string;
            substituida: number;
          }>(
            "SELECT hlc, valor, bases, substituida FROM alteracoes WHERE tabela = 'sessoes' AND campo = 'evolucao'",
          );
          const todasBases = new Set(registro.flatMap((r) => JSON.parse(r.bases) as string[]));
          for (const texto of escritos) {
            const r = registro.find((x) => x.valor === JSON.stringify(texto));
            expect(r, texto).toBeDefined();
            if (r?.substituida) expect(todasBases.has(r.hlc)).toBe(true);
          }
          // A linha mostra a versão viva de maior carimbo.
          for (const s of pc.banco.all<{ id: string; evolucao: string | null }>(
            'SELECT id, evolucao FROM sessoes',
          )) {
            const vivas = registro
              .filter(
                (r) =>
                  !r.substituida &&
                  pc.banco.all('SELECT 1 FROM alteracoes WHERE hlc = ? AND registro_id = ?', [
                    r.hlc,
                    s.id,
                  ]).length,
              )
              .sort((x, y) => (x.hlc < y.hlc ? 1 : -1));
            if (vivas[0]) expect(JSON.stringify(s.evolucao)).toBe(vivas[0].valor);
          }
        },
      ),
      { numRuns: 100 },
    );
  }, 120_000);
});
