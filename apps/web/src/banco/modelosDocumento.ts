// Modelos de documento (Fase 5): o recibo e a declaração com o texto da psicóloga, e documentos
// novos (atestado, encaminhamento…). Ficam em `modelos_documento`, que sincroniza. Cada mudança no
// texto sobe a versão; o documento emitido guarda a versão e a "foto" do texto, então reimprimir um
// documento antigo sai como foi. Sem modelo personalizado, vale o texto padrão do Psixia.
import { type Banco, inserir, schema, uuidv7 } from '@psixia/db';
import { ehPronto, MODELOS_PRONTOS, type TipoPronto } from '../documentos/prontos';
import {
  CAMPOS,
  camposDesconhecidos,
  MODELOS_PADRAO,
  type TipoDocumento,
  type TipoModelo,
} from '../documentos/textos';
import { ErroValidacao } from './pacientes';

export type ModeloDocumento = {
  id: string;
  tipo: TipoModelo;
  nome: string;
  titulo: string;
  texto: string;
  versao: number;
  arquivado: boolean;
};

export type DadosModeloDocumento = {
  tipo: TipoModelo;
  nome: string;
  titulo: string;
  texto: string;
};

type Linha = {
  id: string;
  tipo: string;
  nome: string;
  conteudo: string;
  versao: number;
  arquivado_em: string | null;
};

function ler(l: Linha): ModeloDocumento {
  let c: { titulo?: unknown; texto?: unknown } = {};
  try {
    c = JSON.parse(l.conteudo);
  } catch {
    // conteúdo estragado: aparece vazio para a psicóloga refazer, sem derrubar a tela
  }
  return {
    id: l.id,
    tipo: l.tipo as TipoModelo,
    nome: l.nome,
    titulo: typeof c.titulo === 'string' ? c.titulo : '',
    texto: typeof c.texto === 'string' ? c.texto : '',
    versao: Number(l.versao),
    arquivado: l.arquivado_em !== null,
  };
}

const COLUNAS = 'id, tipo, nome, conteudo, versao, arquivado_em';

export function listarModelosDocumento(banco: Banco): ModeloDocumento[] {
  return banco
    .all<Linha>(
      `SELECT ${COLUNAS} FROM modelos_documento WHERE excluido_em IS NULL
        ORDER BY arquivado_em IS NOT NULL, nome COLLATE NOCASE`,
    )
    .map(ler);
}

export function obterModeloDocumento(banco: Banco, id: string): ModeloDocumento | null {
  const l = banco.all<Linha>(
    `SELECT ${COLUNAS} FROM modelos_documento WHERE id = ? AND excluido_em IS NULL`,
    [id],
  )[0];
  return l ? ler(l) : null;
}

/**
 * O recibo, a declaração ou um modelo pronto (contrato, termos…) da psicóloga, se ela personalizou
 * (o mais recente, se houver dois). Sem personalizar, vale o texto padrão do Psixia.
 */
export function modeloAtivo(
  banco: Banco,
  tipo: TipoDocumento | TipoPronto,
): ModeloDocumento | null {
  const l = banco.all<Linha>(
    `SELECT ${COLUNAS} FROM modelos_documento
      WHERE tipo = ? AND excluido_em IS NULL AND arquivado_em IS NULL
      ORDER BY atualizado_em DESC LIMIT 1`,
    [tipo],
  )[0];
  return l ? ler(l) : null;
}

function validar(d: DadosModeloDocumento): DadosModeloDocumento {
  const erros: Record<string, string> = {};
  const nome =
    d.tipo === 'documento'
      ? d.nome.trim()
      : ehPronto(d.tipo)
        ? MODELOS_PRONTOS[d.tipo].nome
        : (MODELOS_PADRAO[d.tipo]?.titulo ?? '');
  if (!nome) erros.nome = 'Dê um nome ao modelo (ex.: Atestado).';
  if (!d.titulo.trim()) erros.titulo = 'Escreva o título que sai no papel.';
  if (!d.texto.trim()) erros.texto = 'Escreva o texto do documento.';
  const errados = camposDesconhecidos(`${d.titulo} ${d.texto}`, d.tipo);
  const deSessao = CAMPOS.filter((c) => c.sessao).map((c) => c.campo);
  const usados = [...`${d.titulo} ${d.texto}`.matchAll(/\{([^{}]*)\}/g)].map((m) =>
    (m[1] ?? '').trim(),
  );
  if (errados.length)
    erros.texto = `Campo que não existe: ${errados.map((c) => `{${c}}`).join(', ')}. Use os botões de campo.`;
  else if (
    d.tipo !== 'recibo' &&
    d.tipo !== 'declaracao' &&
    usados.some((c) => deSessao.includes(c))
  )
    erros.texto =
      'Campos de sessão (datas, valor, hora…) só valem no recibo e na declaração, que saem de sessões escolhidas.';
  if (Object.keys(erros).length) throw new ErroValidacao(erros);
  return { tipo: d.tipo, nome, titulo: d.titulo.trim(), texto: d.texto.trim() };
}

/** Cria ou altera. Recibo, declaração e cada pronto têm um modelo só: salvar de novo altera o mesmo. */
export function salvarModeloDocumento(
  banco: Banco,
  dados: DadosModeloDocumento,
  id?: string,
  agora = new Date(),
): string {
  const d = validar(dados);
  const iso = agora.toISOString();
  const atual = id
    ? obterModeloDocumento(banco, id)
    : d.tipo !== 'documento'
      ? modeloAtivo(banco, d.tipo)
      : null;
  const conteudo = JSON.stringify({ titulo: d.titulo, texto: d.texto });
  if (atual) {
    const mudou = atual.titulo !== d.titulo || atual.texto !== d.texto;
    banco.run(
      `UPDATE modelos_documento SET nome = ?, conteudo = ?, versao = versao + ?, arquivado_em = NULL,
         atualizado_em = ? WHERE id = ?`,
      [d.nome, conteudo, mudou ? 1 : 0, iso, atual.id],
    );
    return atual.id;
  }
  const novo = uuidv7();
  inserir(banco, schema.modelos_documento, {
    id: novo,
    criado_em: iso,
    atualizado_em: iso,
    nome: d.nome,
    tipo: d.tipo,
    conteudo,
  });
  return novo;
}

/** Arquivar o recibo ou a declaração personalizados = voltar ao texto padrão. */
export function arquivarModeloDocumento(
  banco: Banco,
  id: string,
  arquivar: boolean,
  agora = new Date(),
): void {
  const iso = agora.toISOString();
  banco.run('UPDATE modelos_documento SET arquivado_em = ?, atualizado_em = ? WHERE id = ?', [
    arquivar ? iso : null,
    iso,
    id,
  ]);
}
