// Campanhas guardadas em `configuracoes` (vão para o outro aparelho pela sincronização): os textos
// de cada campanha, os contatos feitos e quem pediu para não receber mensagens.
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
  const guardada = ler<Campanha[]>(banco, CHAVE_LISTA, []);
  const removidas = new Set(ler<string[]>(banco, CHAVE_REMOVIDAS, []));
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
    contatos: ler<Contato[]>(banco, CHAVE_CONTATOS, []),
    naoContatar: ler<Record<string, string>>(banco, CHAVE_NAO_CONTATAR, {}),
    categorias: ler<Categoria[]>(banco, CHAVE_CATEGORIAS, [...CATEGORIAS_PADRAO]),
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
  gravar(banco, CHAVE_CATEGORIAS, limpas, agora);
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
  const todas = lista(banco);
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
  const i = todas.findIndex((x) => x.id === id);
  if (i >= 0) todas[i] = nova;
  else todas.push(nova);
  gravar(banco, CHAVE_LISTA, todas, agora);
  return id;
}

/** Apaga a campanha; os contatos que ela fez ficam no registro. */
export function apagarCampanha(banco: Banco, id: string, agora = new Date()) {
  gravar(
    banco,
    CHAVE_LISTA,
    lista(banco).filter((c) => c.id !== id),
    agora,
  );
  if (CAMPANHAS_PADRAO.some((c) => c.id === id)) {
    const removidas = ler<string[]>(banco, CHAVE_REMOVIDAS, []);
    gravar(banco, CHAVE_REMOVIDAS, [...new Set([...removidas, id])], agora);
  }
}

/** Traz de volta as campanhas sugeridas que foram apagadas. */
export function restaurarSugeridas(banco: Banco, agora = new Date()) {
  gravar(banco, CHAVE_REMOVIDAS, [], agora);
}

export function registrarContatos(banco: Banco, novos: readonly Contato[], agora = new Date()) {
  const contatos = [...obterCampanhas(banco).contatos, ...novos].slice(-MAX_CONTATOS);
  gravar(banco, CHAVE_CONTATOS, contatos, agora);
}

/** O paciente pediu para não receber mensagens (`dia`), ou voltou a aceitar (`null`). */
export function definirNaoContatar(
  banco: Banco,
  pacienteId: string,
  dia: string | null,
  agora = new Date(),
) {
  const { naoContatar } = obterCampanhas(banco);
  if (dia) naoContatar[pacienteId] = dia;
  else delete naoContatar[pacienteId];
  gravar(banco, CHAVE_NAO_CONTATAR, naoContatar, agora);
}
