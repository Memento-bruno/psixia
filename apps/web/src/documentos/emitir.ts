// Do clique ao arquivo: monta o texto, gera o PDF, registra o documento emitido e baixa.
import { hojeLocal, paletaClinica } from '@psieasy/core';
import { pedir } from '../banco/cliente';
import type { QualModelo } from '../banco/formularios';
import type { FichaPaciente } from '../banco/pacientes';
import type { OpcoesRelatorio } from '../banco/relatorio';
import type { SessaoCompleta } from '../banco/sessoes';
import { declaracao, recibo, relatorio, type TipoDocumento } from './textos';

export class FaltaProfissional extends Error {
  constructor() {
    super('Preencha seu nome e CRP em Mais › Dados profissionais.');
    this.name = 'FaltaProfissional';
  }
}

/** A cor da clínica como sai no papel (ajustada para dar leitura no branco). */
export async function corDocumento(): Promise<{ cor?: string }> {
  const { cor } = await pedir('obterIdentidade', {});
  const paleta = cor ? paletaClinica(cor) : null;
  return paleta ? { cor: paleta.documento } : {};
}

export async function emitirDocumento(
  tipo: TipoDocumento,
  ficha: FichaPaciente,
  sessoes: readonly SessaoCompleta[],
): Promise<{ numero: string; arquivo: File }> {
  const profissional = await pedir('obterProfissional', {});
  if (!profissional?.nome || !profissional.crp) throw new FaltaProfissional();
  const comData = sessoes.filter((s): s is SessaoCompleta & { data: string } => s.data !== null);
  if (comData.length === 0) throw new Error('A sessão precisa ter data.');
  const paciente = { nome: ficha.nome, cpf: ficha.cpf };
  const hoje = hojeLocal();
  const dados = {
    ...(tipo === 'recibo'
      ? recibo(profissional, paciente, comData, hoje)
      : declaracao(profissional, paciente, comData, hoje)),
    ...(await corDocumento()),
  };

  const [{ gerarPdf }, imagens] = await Promise.all([import('./pdf'), pedir('obterImagens', {})]);
  const pdf = await gerarPdf(dados, imagens);
  const numero = await pedir('registrarDocumento', { pacienteId: ficha.id, dados });
  const nome = `${tipo === 'recibo' ? 'Recibo' : 'Declaracao'} ${numero} ${ficha.codigo}.pdf`;
  return { numero, arquivo: new File([pdf as BlobPart], nome, { type: 'application/pdf' }) };
}

/** Relatório do formulário em PDF, registrado em documentos_emitidos como os outros. */
export async function emitirRelatorio(
  pacienteId: string,
  modelo: QualModelo,
  opcoes: OpcoesRelatorio,
): Promise<{ numero: string; arquivo: File; sensiveisOmitidos: number }> {
  const profissional = await pedir('obterProfissional', {});
  if (!profissional?.nome || !profissional.crp) throw new FaltaProfissional();
  const conteudo = await pedir('conteudoRelatorio', { pacienteId, modelo, opcoes });
  const dados = { ...relatorio(profissional, conteudo, hojeLocal()), ...(await corDocumento()) };
  const [{ gerarPdf }, imagens] = await Promise.all([import('./pdf'), pedir('obterImagens', {})]);
  const pdf = await gerarPdf(dados, imagens);
  const numero = await pedir('registrarDocumento', { pacienteId, dados });
  // Sem acentos no nome do arquivo: alguns navegadores trocam o nome por "download".
  const nome = `${dados.titulo} ${conteudo.paciente.codigo} ${numero}.pdf`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\\/:*?"<>|]/g, '');
  return {
    numero,
    arquivo: new File([pdf as BlobPart], nome, { type: 'application/pdf' }),
    sensiveisOmitidos: conteudo.sensiveisOmitidos,
  };
}

/** Baixa (computador) ou abre a folha de compartilhar (celular, para mandar pelo WhatsApp). */
export async function entregar(arquivo: File): Promise<void> {
  const celular = window.matchMedia('(pointer: coarse)').matches;
  if (celular && navigator.canShare?.({ files: [arquivo] })) {
    try {
      await navigator.share({ files: [arquivo], title: arquivo.name });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
      // Sem permissão para compartilhar: cai no download.
    }
  }
  const url = URL.createObjectURL(arquivo);
  const a = document.createElement('a');
  a.href = url;
  a.download = arquivo.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
