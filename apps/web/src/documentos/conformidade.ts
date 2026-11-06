// PDFs da conformidade, no molde do relatório: o prontuário exportado (registrado nos documentos do
// paciente, como os outros) e os documentos da psicóloga sem paciente (aviso de privacidade,
// registro das operações, carta para a colega do art. 15).
import { hojeLocal } from '@psixia/core';
import { carregarModulo } from '../app/carregarModulo';
import type { SecaoTexto } from '../app/conformidade';
import { pedir } from '../banco/cliente';
import type { OpcoesExportacao } from '../banco/exportarProntuario';
import { corDocumento, FaltaProfissional } from './emitir';
import { type DadosRelatorio, relatorio } from './textos';

const semAcento = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[\\/:*?"<>|]/g, '');

async function profissionalCompleto() {
  const p = await pedir('obterProfissional', {});
  if (!p?.nome || !p.crp) throw new FaltaProfissional();
  return p;
}

async function pdf(dados: DadosRelatorio): Promise<Uint8Array> {
  const [{ gerarPdf }, imagens] = await Promise.all([
    carregarModulo(() => import('./pdf')),
    pedir('obterImagens', {}),
  ]);
  return gerarPdf(dados, imagens);
}

/** O prontuário inteiro em PDF, para o paciente ou para transferência. */
export async function exportarProntuarioPdf(
  pacienteId: string,
  opcoes: OpcoesExportacao,
): Promise<{ numero: string; arquivo: File; restritosOmitidos: number }> {
  const profissional = await profissionalCompleto();
  const c = await pedir('conteudoProntuario', { pacienteId, opcoes });
  const hoje = hojeLocal();
  const dados: DadosRelatorio = {
    ...relatorio(
      profissional,
      {
        modelo: 'Prontuário psicológico',
        paciente: c.paciente,
        preenchidoEm: null,
        versao: 0,
        secoes: c.secoes,
      },
      hoje,
    ),
    sobre: c.sobre,
    ...(await corDocumento()),
  };
  const bytes = await pdf(dados);
  // Fica nos documentos do paciente: a entrega da cópia também é registro (Res. CFP 01/2009).
  const numero = await pedir('registrarDocumento', { pacienteId, dados });
  const nome = semAcento(`Prontuario ${c.paciente.codigo} ${numero}.pdf`);
  return {
    numero,
    arquivo: new File([bytes as BlobPart], nome, { type: 'application/pdf' }),
    restritosOmitidos: c.restritosOmitidos,
  };
}

/** Um documento da psicóloga, sem paciente (não fica registrado em paciente nenhum). */
export async function documentoSemPaciente(
  titulo: string,
  sobre: string,
  montar: (p: Awaited<ReturnType<typeof profissionalCompleto>>) => SecaoTexto[],
): Promise<File> {
  const profissional = await profissionalCompleto();
  const base = relatorio(
    profissional,
    {
      modelo: titulo,
      paciente: { nome: '', codigo: '', nascimento: null },
      preenchidoEm: null,
      versao: 0,
      secoes: montar(profissional),
    },
    hojeLocal(),
  );
  // O molde do relatório deixa de fora o quadro do paciente quando ele não vem.
  const { paciente: _semPaciente, ...resto } = base;
  const dados = { ...resto, sobre, ...(await corDocumento()) } as unknown as DadosRelatorio;
  const bytes = await pdf(dados);
  return new File([bytes as BlobPart], semAcento(`${titulo}.pdf`), { type: 'application/pdf' });
}
