// Campanhas guardadas em `configuracoes` (vão para o outro aparelho pela sincronização): os textos
// de cada campanha, os contatos feitos e quem pediu para não receber mensagens. As listas ficam item
// a item (ver itensConfig.ts), para dois aparelhos sem internet não apagarem o que o outro marcou.
import { type Banco, uuidv7, valor } from '@psixia/db';
import {
  CAMPANHAS_PADRAO,
  CATEGORIAS_PADRAO,
  type Campanha,
  type Categoria,
  type Contato,
  type EstadoCampanhas,
  PUBLICOS,
} from '../app/campanhas';
import { MAX_BYTES_IMAGEM, problemasDoVisual } from '../app/emailVisual';
import { type ConfigWhatsApp, nomeDeModeloValido, problemasDaConfig } from '../app/whatsappApi';
import {
  apagarLinhasDosItens,
  deLista,
  deObjeto,
  diferencas,
  gravarItens,
  type ListaPorItem,
  lerItens,
  temLista,
} from './itensConfig';
import { ErroValidacao } from './pacientes';
import { obterPreferencias } from './preferenciasAtendimento';

const CHAVE_LISTA = 'campanhas.lista';
const CHAVE_CONTATOS = 'campanhas.contatos';
const CHAVE_NAO_CONTATAR = 'campanhas.naoContatar';
/** As campanhas sugeridas que a psicóloga apagou (as outras aparecem mesmo depois de editar a lista). */
const CHAVE_REMOVIDAS = 'campanhas.removidas';
/** As categorias dela (31/10); sem a chave, as de partida. */
const CHAVE_CATEGORIAS = 'campanhas.categorias';
/** A conta da Meta para o WhatsApp automático (opcional; vai cifrada como o resto). */
const CHAVE_WHATSAPP = 'campanhas.whatsappApi';
/** Os contatos mais antigos saem do registro depois disso (o resultado fica com os recentes). */
const MAX_CONTATOS = 5000;

/** Começa pelo dia, então os itens em ordem de chave já saem em ordem de data. */
const itemDoContato = (c: Contato) => `${c.em}|${c.campanha}|${c.paciente}|${c.canal}`;
const emOrdem = <T>(itens: Map<string, T>) =>
  [...itens].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, v]) => v);

type CategoriaGuardada = Categoria & { ordem: number };

export const NAO_CONTATAR: ListaPorItem = {
  chave: CHAVE_NAO_CONTATAR,
  doLegado: deObjeto,
  paraLegado: (itens) => Object.fromEntries(itens),
};
export const CONTATOS: ListaPorItem = {
  chave: CHAVE_CONTATOS,
  doLegado: deLista(itemDoContato),
  paraLegado: (itens) => emOrdem(itens).slice(-MAX_CONTATOS),
};
export const CAMPANHAS: ListaPorItem = {
  chave: CHAVE_LISTA,
  doLegado: deLista((c: Campanha) => c.id),
  paraLegado: (itens) => [...itens.values()],
};
export const REMOVIDAS: ListaPorItem = {
  chave: CHAVE_REMOVIDAS,
  doLegado: deLista(
    (id: string) => id,
    () => true,
  ),
  paraLegado: (itens) => [...itens.keys()],
};
export const CATEGORIAS: ListaPorItem = {
  chave: CHAVE_CATEGORIAS,
  doLegado: deLista(
    (c: Categoria) => c.id,
    (c, ordem) => ({ ...c, ordem }),
  ),
  paraLegado: (itens) => categoriasEmOrdem(itens),
};
/** As listas das campanhas que ficam item a item (para a migração ao abrir o banco). */
export const LISTAS_CAMPANHAS = [NAO_CONTATAR, CONTATOS, CAMPANHAS, REMOVIDAS, CATEGORIAS];

function categoriasEmOrdem(itens: Map<string, unknown>): Categoria[] {
  return [...itens]
    .map(([id, v]) => ({ ...(v as CategoriaGuardada), id }))
    .sort((a, b) => a.ordem - b.ordem || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map(({ id, nome, recolhida }) => ({ id, nome, ...(recolhida ? { recolhida: true } : {}) }));
}

function lerCategorias(banco: Banco): Categoria[] {
  if (!temLista(banco, CHAVE_CATEGORIAS)) return [...CATEGORIAS_PADRAO];
  return categoriasEmOrdem(lerItens(banco, CATEGORIAS));
}

function ler<T>(banco: Banco, chave: string, padrao: T): T {
  const v = valor<string>(
    banco,
    'SELECT valor FROM configuracoes WHERE chave = ? AND excluido_em IS NULL',
    [chave],
  );
  try {
    return v ? (JSON.parse(v) as T) : padrao;
  } catch {
    return padrao;
  }
}

function gravar(banco: Banco, chave: string, dados: unknown, agora: Date) {
  const iso = agora.toISOString();
  banco.run(
    `INSERT INTO configuracoes (id, criado_em, atualizado_em, chave, valor) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em,
       excluido_em = NULL`,
    [uuidv7(), iso, iso, chave, JSON.stringify(dados)],
  );
}

/** A lista guardada mais as campanhas sugeridas que ainda não estão nela (as novas aparecem sozinhas). */
function lista(banco: Banco): Campanha[] {
  const guardada = [...lerItens(banco, CAMPANHAS).values()] as Campanha[];
  const removidas = new Set(lerItens(banco, REMOVIDAS).keys());
  const ids = new Set(guardada.map((c) => c.id));
  const faltam = CAMPANHAS_PADRAO.filter((c) => !ids.has(c.id) && !removidas.has(c.id));
  // Na ordem das sugeridas; as criadas pela psicóloga ficam no fim.
  const ordem = new Map(CAMPANHAS_PADRAO.map((c, i) => [c.id, i]));
  return [...guardada, ...faltam].sort(
    (a, b) => (ordem.get(a.id) ?? Infinity) - (ordem.get(b.id) ?? Infinity),
  );
}

export function obterCampanhas(banco: Banco): EstadoCampanhas {
  return {
    campanhas: lista(banco),
    contatos: emOrdem(lerItens(banco, CONTATOS)) as Contato[],
    naoContatar: Object.fromEntries(lerItens(banco, NAO_CONTATAR)) as Record<string, string>,
    categorias: lerCategorias(banco),
    whatsappApi: ler<ConfigWhatsApp | null>(banco, CHAVE_WHATSAPP, null),
    linkAgendamento: obterPreferencias(banco).linkAgendamento,
  };
}

/**
 * Grava a lista inteira de categorias (criar, renomear, reordenar, apagar, recolher). As campanhas
 * de uma categoria apagada voltam para a do objetivo, ou para "Sem categoria".
 */
export function salvarCategorias(
  banco: Banco,
  categorias: readonly Categoria[],
  agora = new Date(),
) {
  const limpas = categorias.map((c) => ({
    id: c.id || uuidv7(),
    nome: c.nome.trim(),
    ...(c.recolhida ? { recolhida: true } : {}),
  }));
  if (limpas.some((c) => !c.nome))
    throw new ErroValidacao({ categorias: 'Dê um nome a cada categoria.' });
  const nomes = limpas.map((c) => c.nome.toLocaleLowerCase('pt-BR'));
  if (new Set(nomes).size !== nomes.length)
    throw new ErroValidacao({ categorias: 'Já existe uma categoria com esse nome.' });
  if (new Set(limpas.map((c) => c.id)).size !== limpas.length)
    throw new ErroValidacao({ categorias: 'Categoria repetida.' });
  const porItem = (cs: readonly Categoria[]) =>
    new Map<string, unknown>(cs.map(({ id, ...resto }, ordem) => [id, { ...resto, ordem }]));
  // Só o que mudou: duas categorias mexidas em aparelhos diferentes ficam as duas. Na primeira vez,
  // todas (as de partida não estão gravadas).
  const atual = temLista(banco, CHAVE_CATEGORIAS) ? porItem(lerCategorias(banco)) : new Map();
  gravarItens(banco, CATEGORIAS, diferencas(atual, porItem(limpas)), agora);
  return limpas;
}

/** Liga (ou desliga, com `null`) o WhatsApp automático pela API da Meta. */
export function salvarWhatsAppApi(banco: Banco, c: ConfigWhatsApp | null, agora = new Date()) {
  if (c) {
    const erros = problemasDaConfig(c);
    if (Object.keys(erros).length) throw new ErroValidacao(erros);
    c = {
      numeroId: c.numeroId.trim(),
      token: c.token.trim(),
      precoMarketing: Math.round(c.precoMarketing),
      precoUtilidade: Math.round(c.precoUtilidade),
    };
  }
  gravar(banco, CHAVE_WHATSAPP, c, agora);
}

/** Cria (`id` vazio) ou altera uma campanha. Devolve o `id`. */
export function salvarCampanha(banco: Banco, c: Campanha, agora = new Date()): string {
  const erros: Record<string, string> = {};
  const nome = c.nome.trim();
  const texto = c.texto.trim();
  if (!nome) erros.nome = 'Dê um nome à campanha.';
  if (!texto) erros.texto = 'Escreva a mensagem.';
  if (!(c.publico in PUBLICOS)) erros.publico = 'Escolha para quem é a campanha.';
  if (c.visual) {
    const problemas = problemasDoVisual(c.visual);
    const grande = Object.values(c.visual.imagens).some(
      (i) => (i.base64.length * 3) / 4 > MAX_BYTES_IMAGEM,
    );
    if (grande) problemas.push('Uma imagem ficou grande demais. Escolha outra, menor.');
    if (problemas.length) erros.visual = problemas.join(' ');
  }
  if (c.publico === 'personalizado') {
    const f = c.filtro;
    if (!f) erros.filtro = 'Monte o público da campanha.';
    else if (
      [
        [f.semVirMin, f.semVirMax],
        [f.idadeMin, f.idadeMax],
        [f.sessoesMin, f.sessoesMax],
      ].some(([min, max]) => min != null && max != null && min > max)
    )
      erros.filtro = 'Um "de" ficou maior que o "até". Confira os números.';
    else if (f.soEscolhidos && !f.incluir.length) erros.filtro = 'Escolha pelo menos um paciente.';
    else if (f.devendoMes != null && !/^\d{4}-(0[1-9]|1[0-2])$/.test(f.devendoMes))
      erros.filtro = 'O mês da cobrança não é válido.';
  }
  if (c.modeloMeta?.nome.trim() && !nomeDeModeloValido(c.modeloMeta.nome))
    erros.modeloMeta = 'Use o nome do modelo como está na Meta: letras minúsculas, números e _.';
  if (Object.keys(erros).length) throw new ErroValidacao(erros);
  const id = c.id || uuidv7();
  const nova: Campanha = { id, nome, publico: c.publico, assunto: c.assunto.trim() || nome, texto };
  if (c.publico === 'personalizado' && c.filtro) {
    nova.filtro = c.filtro;
    if (c.objetivo) nova.objetivo = c.objetivo;
  }
  if (c.categoria !== undefined) nova.categoria = c.categoria;
  if (c.modeloMeta?.nome.trim())
    nova.modeloMeta = { nome: c.modeloMeta.nome.trim(), idioma: c.modeloMeta.idioma || 'pt_BR' };
  if (c.visual) {
    // Só as imagens que algum bloco usa.
    const usadas = new Set(c.visual.blocos.flatMap((b) => (b.tipo === 'imagem' ? [b.id] : [])));
    nova.visual = {
      ...c.visual,
      imagens: Object.fromEntries(Object.entries(c.visual.imagens).filter(([k]) => usadas.has(k))),
    };
  }
  gravarItens(banco, CAMPANHAS, [[id, nova]], agora);
  return id;
}

/** Apaga a campanha; os contatos que ela fez ficam no registro. */
export function apagarCampanha(banco: Banco, id: string, agora = new Date()) {
  gravarItens(banco, CAMPANHAS, [[id, null]], agora);
  if (CAMPANHAS_PADRAO.some((c) => c.id === id)) gravarItens(banco, REMOVIDAS, [[id, true]], agora);
}

/** Traz de volta as campanhas sugeridas que foram apagadas. */
export function restaurarSugeridas(banco: Banco, agora = new Date()) {
  gravarItens(
    banco,
    REMOVIDAS,
    [...lerItens(banco, REMOVIDAS).keys()].map((id) => [id, null] as const),
    agora,
  );
}

export function registrarContatos(banco: Banco, novos: readonly Contato[], agora = new Date()) {
  gravarItens(
    banco,
    CONTATOS,
    novos.map((c) => [itemDoContato(c), c] as const),
    agora,
  );
  // Os mais antigos saem do registro (só deste aparelho; o outro faz o mesmo com os dele).
  const itens = [...lerItens(banco, CONTATOS).keys()].sort();
  if (itens.length > MAX_CONTATOS)
    apagarLinhasDosItens(banco, CONTATOS, itens.slice(0, itens.length - MAX_CONTATOS));
}

/** O paciente pediu para não receber mensagens (`dia`), ou voltou a aceitar (`null`). */
export function definirNaoContatar(
  banco: Banco,
  pacienteId: string,
  dia: string | null,
  agora = new Date(),
) {
  // Só a marcação deste paciente: a de outro, feita no outro aparelho sem internet, fica.
  gravarItens(banco, NAO_CONTATAR, [[pacienteId, dia]], agora);
}
