// Do clique ao arquivo: monta o texto, gera o PDF, registra o documento emitido e baixa.
import { codigoPix, hojeLocal, paletaClinica, type RecebedorPix, recebedorPix } from '@psixia/core';
import { carregarModulo } from '../app/carregarModulo';
import { valoresDeSessao, valoresDoConsultorio, valoresDoPaciente } from '../app/variaveisSessao';
import { pedir } from '../banco/cliente';
import type { QualModelo } from '../banco/formularios';
import type { FichaPaciente } from '../banco/pacientes';
import type { Parcela } from '../banco/pacotes';
import type { OpcoesRelatorio } from '../banco/relatorio';
import type { SessaoCompleta } from '../banco/sessoes';
import { montarCfp, type RascunhoCfp } from './cfp';
import { MODELOS_PRONTOS, type TipoPronto } from './prontos';
import {
  declaracao,
  documentoDoModelo,
  pacoteSupervisao,
  recibo,
  reciboParcela,
  relatorio,
  resultadoQuestionario,
  type TipoDocumento,
} from './textos';

const valoresFicha = async (
  ficha: FichaPaciente,
  hoje: string,
  pix: RecebedorPix | null = null,
) => ({
  ...valoresDeSessao(ficha.sessoes, hoje, pix),
  ...valoresDoConsultorio(await pedir('obterPreferencias', {})),
  ...valoresDoPaciente(
    {
      nome: ficha.nome,
      codigo: ficha.codigo,
      nascimento: ficha.nascimento_confirmado ? ficha.nascimento : null,
      celular: ficha.celular_e164,
      email: ficha.email,
    },
    hoje,
  ),
});

/**
 * O Pix da psicóloga (grupo fiscal, 06/11): o recebedor, para a variável {pix}, e o que vai no
 * recibo quando ela escolheu pôr o QR (o código sem valor, para os próximos pagamentos).
 */
async function pixDoDocumento(): Promise<{
  recebedor: RecebedorPix | null;
  noRecibo: { codigo: string; chave: string } | null;
}> {
  const p = await pedir('obterPix', {});
  const recebedor = recebedorPix({ pix_chave: p.chave, pix_nome: p.nome, pix_cidade: p.cidade });
  if (!recebedor || !p.noRecibo) return { recebedor, noRecibo: null };
  try {
    return { recebedor, noRecibo: { codigo: codigoPix(recebedor), chave: recebedor.chave } };
  } catch {
    return { recebedor, noRecibo: null };
  }
}

export class FaltaProfissional extends Error {
  constructor() {
    super('Preencha seu nome e CRP em Configurações › Dados profissionais.');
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
  const comData = sessoes
    .filter((s): s is SessaoCompleta & { data: string } => s.data !== null)
    .map((s) => ({ ...s, falta: s.presenca === 'falta' || s.presenca === 'falta_justificada' }));
  if (comData.length === 0) throw new Error('A sessão precisa ter data.');
  const hoje = hojeLocal();
  const pix = await pixDoDocumento();
  const paciente = {
    nome: ficha.nome,
    cpf: ficha.cpf,
    variaveisSessao: await valoresFicha(ficha, hoje, pix.recebedor),
  };
  // O texto da psicóloga, se ela personalizou; senão, o padrão do Psixia.
  const modelo = await pedir('modeloDocumentoAtivo', { tipo });
  const texto = modelo ? { titulo: modelo.titulo, texto: modelo.texto } : undefined;
  const dados = {
    ...(tipo === 'recibo'
      ? recibo(profissional, paciente, comData, hoje, texto)
      : declaracao(profissional, paciente, comData, hoje, texto)),
    ...(await corDocumento()),
    ...(tipo === 'recibo' && pix.noRecibo ? { pix: pix.noRecibo } : {}),
  };

  const [{ gerarPdf }, imagens] = await Promise.all([
    carregarModulo(() => import('./pdf')),
    pedir('obterImagens', {}),
  ]);
  const pdf = await gerarPdf(dados, imagens);
  const numero = await pedir('registrarDocumento', {
    pacienteId: ficha.id,
    dados,
    ...(modelo ? { modelo: { id: modelo.id, versao: modelo.versao } } : {}),
  });
  const nome = `${tipo === 'recibo' ? 'Recibo' : 'Declaracao'} ${numero} ${ficha.codigo}.pdf`;
  return { numero, arquivo: new File([pdf as BlobPart], nome, { type: 'application/pdf' }) };
}

/** O recibo de uma parcela de pacote paga (grupo fiscal, 06/11): um recibo por pagamento. */
export async function emitirReciboParcela(
  ficha: FichaPaciente,
  parcela: Parcela,
  pacote: { nome: string; de: number },
): Promise<{ numero: string; arquivo: File }> {
  const profissional = await pedir('obterProfissional', {});
  if (!profissional?.nome || !profissional.crp) throw new FaltaProfissional();
  if (!parcela.paga) throw new Error('Recibo só de parcela paga.');
  const pix = await pixDoDocumento();
  const dados = {
    ...reciboParcela(
      profissional,
      {
        nome: ficha.nome,
        cpf: ficha.cpf,
        pagadorNome: ficha.pagador_nome ?? null,
        pagadorCpf: ficha.pagador_cpf ?? null,
      },
      {
        numero: parcela.numero,
        de: pacote.de,
        valor_centavos: parcela.valor_centavos,
        pacote: pacote.nome,
        pago_em: parcela.pago_em ?? parcela.vencimento,
      },
      hojeLocal(),
    ),
    ...(await corDocumento()),
    ...(pix.noRecibo ? { pix: pix.noRecibo } : {}),
  };
  const [{ gerarPdf }, imagens] = await Promise.all([
    carregarModulo(() => import('./pdf')),
    pedir('obterImagens', {}),
  ]);
  const pdf = await gerarPdf(dados, imagens);
  const numero = await pedir('registrarDocumento', { pacienteId: ficha.id, dados });
  const nome = `Recibo ${numero} ${ficha.codigo}.pdf`;
  return { numero, arquivo: new File([pdf as BlobPart], nome, { type: 'application/pdf' }) };
}

/** Sem acentos e sem caracteres proibidos: alguns navegadores trocam o nome por "download". */
const nomeArquivo = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\\/:*?"<>|]/g, '');

/** O texto de um modelo da psicóloga já preenchido para o paciente (sem gerar o PDF). */
export async function dadosDoModelo(modeloId: string, ficha: FichaPaciente) {
  const profissional = await pedir('obterProfissional', {});
  if (!profissional?.nome || !profissional.crp) throw new FaltaProfissional();
  const modelo = await pedir('obterModeloDocumento', { id: modeloId });
  if (!modelo) throw new Error('Modelo não encontrado.');
  const variaveisSessao = await valoresFicha(ficha, hojeLocal());
  const dados = {
    ...documentoDoModelo(
      'documento',
      modelo,
      profissional,
      {
        nome: ficha.nome,
        cpf: ficha.cpf,
        nascimento: ficha.nascimento_confirmado ? ficha.nascimento : null,
        variaveisSessao,
      },
      [],
      hojeLocal(),
    ),
    ...(await corDocumento()),
  };
  return { dados, modelo };
}

/** Um documento de modelo novo (atestado, encaminhamento…) para o paciente, em PDF. */
export async function emitirDoModelo(
  modeloId: string,
  ficha: FichaPaciente,
): Promise<{ numero: string; arquivo: File }> {
  const { dados, modelo } = await dadosDoModelo(modeloId, ficha);
  const [{ gerarPdf }, imagens] = await Promise.all([
    carregarModulo(() => import('./pdf')),
    pedir('obterImagens', {}),
  ]);
  const pdf = await gerarPdf(dados, imagens);
  const numero = await pedir('registrarDocumento', {
    pacienteId: ficha.id,
    dados,
    modelo: { id: modelo.id, versao: modelo.versao },
  });
  const nome = nomeArquivo(`${modelo.nome} ${numero} ${ficha.codigo}.pdf`);
  return { numero, arquivo: new File([pdf as BlobPart], nome, { type: 'application/pdf' }) };
}

/** Os dados do paciente que os modelos usam (nome, CPF, nascimento, valor, contato). */
const pacienteCampos = async (ficha: FichaPaciente) => ({
  nome: ficha.nome,
  cpf: ficha.cpf,
  nascimento: ficha.nascimento_confirmado ? ficha.nascimento : null,
  valor_sessao_centavos: ficha.valor_sessao_centavos,
  contato: [ficha.contato_nome, ficha.contato_telefone].filter(Boolean).join(', ') || null,
  variaveisSessao: await valoresFicha(ficha, hojeLocal()),
});

/**
 * Um modelo pronto do Psixia (contrato, termos, encaminhamento) para o paciente, em PDF: o texto da
 * psicóloga, se ela personalizou; senão, o padrão. `extras`: responsável, destino, motivo…
 */
export async function emitirPronto(
  tipo: TipoPronto,
  ficha: FichaPaciente,
  extras: Record<string, string> = {},
): Promise<{ numero: string; arquivo: File }> {
  const profissional = await pedir('obterProfissional', {});
  if (!profissional?.nome || !profissional.crp) throw new FaltaProfissional();
  const pronto = MODELOS_PRONTOS[tipo];
  const proprio = await pedir('modeloDocumentoAtivo', { tipo });
  const modelo = {
    titulo: proprio?.titulo ?? pronto.titulo,
    texto: proprio?.texto ?? pronto.texto,
    assinantes: pronto.assinantes,
  };
  const dados = {
    ...documentoDoModelo(
      tipo,
      modelo,
      profissional,
      await pacienteCampos(ficha),
      [],
      hojeLocal(),
      extras,
    ),
    ...(await corDocumento()),
  };
  const [{ gerarPdf }, imagens] = await Promise.all([
    carregarModulo(() => import('./pdf')),
    pedir('obterImagens', {}),
  ]);
  const pdf = await gerarPdf(dados, imagens);
  const destinatario =
    tipo === 'encaminhamento'
      ? extras.destino
      : tipo === 'consentimento_menor'
        ? extras.responsavel || 'Responsável legal'
        : ficha.nome;
  const numero = await pedir('registrarDocumento', {
    pacienteId: ficha.id,
    dados,
    ...(proprio ? { modelo: { id: proprio.id, versao: proprio.versao } } : {}),
    registro: {
      finalidade:
        tipo === 'encaminhamento' && extras.motivo?.trim()
          ? `Encaminhamento: ${extras.motivo.trim()}`
          : pronto.finalidade,
      destinatario: destinatario?.trim() || null,
    },
  });
  const nome = nomeArquivo(`${pronto.nome} ${numero} ${ficha.codigo}.pdf`);
  return { numero, arquivo: new File([pdf as BlobPart], nome, { type: 'application/pdf' }) };
}

/** Um documento do assistente da Resolução CFP 06/2019, já conferido, em PDF e no registro. */
export async function emitirCfp(
  r: RascunhoCfp,
  ficha: FichaPaciente,
): Promise<{ numero: string; arquivo: File }> {
  const profissional = await pedir('obterProfissional', {});
  if (!profissional?.nome || !profissional.crp) throw new FaltaProfissional();
  const base = documentoDoModelo(
    'documento',
    { titulo: '', texto: '' },
    profissional,
    await pacienteCampos(ficha),
    [],
    hojeLocal(),
  );
  const dados = {
    ...montarCfp(r, base.profissional, base.localData),
    ...(await corDocumento()),
  };
  const [{ gerarPdf }, imagens] = await Promise.all([
    carregarModulo(() => import('./pdf')),
    pedir('obterImagens', {}),
  ]);
  const pdf = await gerarPdf(dados, imagens);
  const numero = await pedir('registrarDocumento', {
    pacienteId: ficha.id,
    dados,
    registro: {
      finalidade: r.finalidade,
      destinatario: r.destinatario.trim() || r.solicitante.trim() || null,
    },
  });
  const nome = nomeArquivo(`${dados.titulo} ${numero} ${ficha.codigo}.pdf`);
  return { numero, arquivo: new File([pdf as BlobPart], nome, { type: 'application/pdf' }) };
}

/** O PDF assinado que a psicóloga anexou ao documento. */
export async function baixarAssinado(id: string): Promise<File> {
  const a = await pedir('obterAssinado', { id });
  if (!a) throw new Error('Esse documento não tem PDF assinado anexado.');
  return new File([a.bytes as BlobPart], nomeArquivo(a.nome), { type: 'application/pdf' });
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
  const [{ gerarPdf }, imagens] = await Promise.all([
    carregarModulo(() => import('./pdf')),
    pedir('obterImagens', {}),
  ]);
  const pdf = await gerarPdf(dados, imagens);
  const numero = await pedir('registrarDocumento', { pacienteId, dados });
  // Sem acentos no nome do arquivo: alguns navegadores trocam o nome por "download".
  const nome = nomeArquivo(`${dados.titulo} ${conteudo.paciente.codigo} ${numero}.pdf`);
  return {
    numero,
    arquivo: new File([pdf as BlobPart], nome, { type: 'application/pdf' }),
    sensiveisOmitidos: conteudo.sensiveisOmitidos,
  };
}

/** O resultado de um questionário aplicado, em PDF, registrado nos documentos do paciente. */
export async function emitirQuestionario(
  aplicacaoId: string,
  paciente: { id: string; nome: string; codigo: string; nascimento: string | null },
): Promise<{ numero: string; arquivo: File }> {
  const profissional = await pedir('obterProfissional', {});
  if (!profissional?.nome || !profissional.crp) throw new FaltaProfissional();
  const a = await pedir('obterAplicacao', { id: aplicacaoId });
  if (!a) throw new Error('Aplicação não encontrada.');
  const dados = {
    ...resultadoQuestionario(
      profissional,
      { nome: paciente.nome, codigo: paciente.codigo, nascimento: paciente.nascimento },
      a,
      hojeLocal(),
    ),
    ...(await corDocumento()),
  };
  const [{ gerarPdf }, imagens] = await Promise.all([
    carregarModulo(() => import('./pdf')),
    pedir('obterImagens', {}),
  ]);
  const pdf = await gerarPdf(dados, imagens);
  const numero = await pedir('registrarDocumento', { pacienteId: paciente.id, dados });
  const nome = nomeArquivo(`${a.sigla || a.nome} ${paciente.codigo} ${a.aplicadoEm} ${numero}.pdf`);
  return { numero, arquivo: new File([pdf as BlobPart], nome, { type: 'application/pdf' }) };
}

/**
 * O pacote para supervisão em PDF (06/11). Não é registrado nos documentos do paciente: o conteúdo
 * já vem pseudonimizado e revisado pela psicóloga.
 */
export async function pdfSupervisao(p: Parameters<typeof pacoteSupervisao>[1]): Promise<File> {
  const profissional = await pedir('obterProfissional', {});
  if (!profissional?.nome || !profissional.crp) throw new FaltaProfissional();
  const hoje = hojeLocal();
  const dados = { ...pacoteSupervisao(profissional, p, hoje), ...(await corDocumento()) };
  const [{ gerarPdf }, imagens] = await Promise.all([
    carregarModulo(() => import('./pdf')),
    pedir('obterImagens', {}),
  ]);
  const pdf = await gerarPdf(dados, imagens);
  return new File([pdf as BlobPart], `Supervisao ${hoje}.pdf`, { type: 'application/pdf' });
}

/** O mesmo documento de antes, com o texto guardado na hora da emissão (logo e assinatura de hoje). */
export async function baixarDeNovo(id: string): Promise<File> {
  const doc = await pedir('obterDocumentoEmitido', { id });
  if (!doc) throw new Error('Esse documento não guardou o texto e não dá para refazer.');
  const [{ gerarPdf }, imagens] = await Promise.all([
    carregarModulo(() => import('./pdf')),
    pedir('obterImagens', {}),
  ]);
  const pdf = await gerarPdf(doc.dados, imagens);
  const nome = nomeArquivo(`${[doc.dados.titulo, doc.numero].filter(Boolean).join(' ')}.pdf`);
  return new File([pdf as BlobPart], nome, { type: 'application/pdf' });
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
  baixarArquivo(arquivo);
}

/** Sempre baixa o arquivo (sem a tela de compartilhar do celular): para levar ao assinador. */
export function baixarArquivo(arquivo: File): void {
  const url = URL.createObjectURL(arquivo);
  const a = document.createElement('a');
  a.href = url;
  a.download = arquivo.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
