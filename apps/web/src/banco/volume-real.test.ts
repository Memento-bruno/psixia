// Volume real (opcional): PSIXIA_BANCO_REAL=<minhaclinica.db> roda a importação no "PC" já ligado
// ao consultório e mede quanto o celular, que já estava nele, leva para receber tudo.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prontoCaixa } from '@psieasy/crypto/caixa';
import { aplicarMigracoes, type Banco } from '@psieasy/db';
import { abrirBancoNode, abrirCopiaNode } from '@psieasy/db/node';
import { importarLegado } from '@psieasy/legacy-import';
import {
  baixarConsultorio,
  configurarAparelhoNovo,
  instalarCaptura,
  PastaMemoria,
  pedirRetrato,
  Sincronizador,
  semCaptura,
} from '@psieasy/sync';
import { describe, expect, it } from 'vitest';

const ARQUIVO = process.env.PSIXIA_BANCO_REAL;
const pasta = mkdtempSync(join(tmpdir(), 'psixia-volume-'));
let n = 0;
function exportar(b: Banco) {
  const f = join(pasta, `r${++n}.db`);
  b.exec(`VACUUM INTO '${f}'`);
  const c = abrirBancoNode(f);
  c.exec('DELETE FROM sync_local; DELETE FROM alteracoes_fila');
  c.close();
  return new Uint8Array(readFileSync(f));
}
function montar(b: Banco, nuvem: PastaMemoria) {
  aplicarMigracoes(b);
  instalarCaptura(b);
  return new Sincronizador({ banco: b, pasta: nuvem, exportarRetrato: () => exportar(b) });
}
const contar = (b: Banco, t: string) =>
  Number(b.all<{ n: number }>(`SELECT count(*) n FROM ${t}`)[0]?.n);

describe.skipIf(!ARQUIVO)('volume real', () => {
  it('o celular já ligado recebe a importação do PC', async () => {
    await prontoCaixa();
    const nuvem = new PastaMemoria();
    const pc = abrirBancoNode();
    const syncPc = montar(pc, nuvem);
    await syncPc.criarConsultorio({ conta: true }, 'PC');
    const e = await baixarConsultorio(nuvem, { conta: true });
    const f = join(pasta, 'cel.db');
    writeFileSync(f, e.banco);
    const cel = abrirBancoNode(f);
    const syncCel = montar(cel, nuvem);
    configurarAparelhoNovo(cel, e, 'Celular');
    const dados = new Uint8Array(readFileSync(ARQUIVO as string));
    const origem = abrirCopiaNode(dados);
    semCaptura(pc, () => importarLegado(origem, pc, { arquivoHash: 'x', nomeArquivo: 'real.db' }));
    pedirRetrato(pc);
    let t = performance.now();
    const rPc = await syncPc.sincronizar();
    console.log('PC enviou', rPc.enviadas, 'em', Math.round(performance.now() - t), 'ms');
    t = performance.now();
    const rCel = await syncCel.sincronizar();
    console.log('Celular recebeu', rCel.recebidas, 'em', Math.round(performance.now() - t), 'ms');
    for (const tabela of ['pacientes', 'sessoes', 'respostas_formulario', 'valores_resposta']) {
      console.log(tabela, contar(pc, tabela), contar(cel, tabela));
      expect(contar(cel, tabela)).toBe(contar(pc, tabela));
    }
    expect(rCel.conflitos).toBe(0);
  }, 600_000);
});
