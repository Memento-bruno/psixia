#!/usr/bin/env node
// psieasy-migrar --verificar minhaclinica.db
// Lê o banco antigo (uma cópia, só leitura), importa para um banco novo só em memória e mostra o
// relatório de conferência. Não grava nada e não usa a rede. Só contagens e totais aparecem.
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { abrirBancoNode, abrirCopiaNode } from '@psieasy/db/node';
import { ErroImportacao } from './ler';
import { formatarRelatorio } from './texto';
import { verificarBytes } from './verificar';

const [opcao, arquivo] = process.argv.slice(2);
if (opcao !== '--verificar' || !arquivo) {
  console.error('Uso: psieasy-migrar --verificar caminho/para/minhaclinica.db');
  process.exit(2);
}
try {
  const relatorio = verificarBytes(
    { abrirCopia: abrirCopiaNode, abrirMemoria: () => abrirBancoNode() },
    new Uint8Array(readFileSync(arquivo)),
    basename(arquivo),
  );
  console.log(formatarRelatorio(relatorio));
  process.exit(relatorio.conferencia.ok ? 0 : 1);
} catch (erro) {
  console.error(erro instanceof ErroImportacao ? erro.message : erro);
  process.exit(1);
}
