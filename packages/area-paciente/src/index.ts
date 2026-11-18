// Área do paciente (ADR 0029), no navegador do paciente.
import { type DocumentoPreenchido, nomeArquivoDocumento } from '@psixia/core';
import { type CofrePaciente, lerCofre, novoCofre, type PsicologaDoPaciente } from './cofre';
import type { NuvemPaciente } from './nuvem';
import { pdfDoDocumento } from './pdf';

export * from './caixa';
export * from './cofre';
export * from './nuvem';
export * from './pdf';

/**
 * Abre o cofre do paciente no Drive/OneDrive dele. Na primeira vez (ou se o arquivo estragou), cria
 * a chave dele e grava. `criado` avisa a página: envelopes antigos para a chave velha não abrem.
 */
export async function abrirCofre(
  nuvem: NuvemPaciente,
): Promise<{ cofre: CofrePaciente; criado: boolean }> {
  const lido = await lerCofre(await nuvem.lerCofre());
  if (lido) return { cofre: lido, criado: false };
  const cofre = await novoCofre();
  await nuvem.gravarCofre(cofre);
  return { cofre, criado: true };
}

/** Grava o PDF do documento preenchido na pasta da psicóloga, no Drive/OneDrive do paciente. */
export async function guardarDocumento(
  nuvem: NuvemPaciente,
  psicologa: Pick<PsicologaDoPaciente, 'nome'>,
  doc: DocumentoPreenchido,
): Promise<string> {
  const nome = nomeArquivoDocumento(doc);
  await nuvem.gravarPdf(psicologa.nome, nome, pdfDoDocumento(doc));
  return nome;
}
