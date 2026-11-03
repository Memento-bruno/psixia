// WhatsApp automático pela API oficial da Meta (pedido do Bruno, 31/10), opcional: a psicóloga liga
// a própria conta do WhatsApp Business, a Meta cobra no cartão dela por mensagem, e o app mostra a
// estimativa antes de cada envio. Quem não ligar fica com a fila grátis (um toque por paciente).
//
// Fora da janela de 24 h depois de o paciente escrever, a Meta só entrega "modelos" aprovados antes
// por ela: um texto fixo com lacunas {{1}}, {{2}}... Cada campanha aponta para o modelo que a
// psicóloga cadastrou; o app dá o texto pronto para cadastrar e preenche as lacunas no envio.
import type { DadosSessao, Publico } from './campanhas';
import { CHAVES_SESSAO } from './variaveisSessao';

export type ConfigWhatsApp = {
  /** "Identificação do número de telefone" no painel da Meta (só dígitos). */
  numeroId: string;
  /** Token de acesso permanente (usuário do sistema), guardado cifrado como o resto. */
  token: string;
  /** Preço estimado por mensagem, em centavos (a Meta muda a tabela; ela ajusta). */
  precoMarketing: number;
  precoUtilidade: number;
};

/** Valores aproximados da tabela da Meta para o Brasil (out/2026). */
export const PRECO_MARKETING_PADRAO = 35;
export const PRECO_UTILIDADE_PADRAO = 5;

export type ModeloMeta = {
  /** Nome do modelo aprovado (letras minúsculas, números e _). */
  nome: string;
  /** Idioma do modelo na Meta. */
  idioma: string;
};

export type Variavel = string;
const VARIAVEIS: readonly Variavel[] = [
  'nome',
  'profissional',
  'data',
  'horario',
  'link',
  ...CHAVES_SESSAO,
];

/**
 * O texto para cadastrar na Meta: cada {nome}, {profissional}... vira {{1}}, {{2}}..., na ordem em
 * que aparecem. `variaveis` diz o que vai em cada lacuna no envio.
 */
export function textoParaMeta(texto: string): { corpo: string; variaveis: Variavel[] } {
  const variaveis: Variavel[] = [];
  const corpo = texto.replace(/\{(\w+)\}/g, (todo, nome: string) => {
    if (!VARIAVEIS.includes(nome as Variavel)) return todo;
    let i = variaveis.indexOf(nome as Variavel);
    if (i < 0) i = variaveis.push(nome as Variavel) - 1;
    return `{{${i + 1}}}`;
  });
  return { corpo: corpo.trim(), variaveis };
}

/** O valor de cada lacuna para um paciente. A Meta recusa lacuna vazia ou com quebra de linha. */
export function valoresDasLacunas(
  variaveis: readonly Variavel[],
  paciente: string,
  profissional: string,
  sessao?: DadosSessao,
  vars: Record<string, string> = {},
): string[] {
  const v: Record<Variavel, string> = {
    ...vars,
    nome: paciente.trim().split(/\s+/)[0] ?? '',
    profissional: profissional.trim(),
    data: sessao?.data ?? '',
    horario: sessao?.horario ?? '',
    link: sessao?.link ? `O link da chamada: ${sessao.link}` : 'Sessão presencial.',
  };
  return variaveis.map((x) => (v[x] ?? '').replace(/\s+/g, ' ').trim() || '-');
}

export const nomeDeModeloValido = (nome: string) => /^[a-z0-9_]{1,512}$/.test(nome.trim());

/** O lembrete de sessão é "utilidade" para a Meta (mais barato); o resto é marketing. */
export const categoriaMeta = (publico: Publico) =>
  publico === 'sessao_amanha' ? ('utilidade' as const) : ('marketing' as const);

/** Estimativa do que a Meta vai cobrar por `n` mensagens, em centavos. */
export function custoEstimado(n: number, config: ConfigWhatsApp, publico: Publico): number {
  const preco =
    categoriaMeta(publico) === 'utilidade' ? config.precoUtilidade : config.precoMarketing;
  return n * preco;
}

export const reais = (centavos: number) =>
  (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Os problemas da configuração, em português (vazio = pode salvar). */
export function problemasDaConfig(c: ConfigWhatsApp): Record<string, string> {
  const e: Record<string, string> = {};
  if (!/^\d{6,30}$/.test(c.numeroId.trim()))
    e.numeroId = 'Copie a "Identificação do número de telefone" do painel da Meta (só números).';
  if (c.token.trim().length < 20) e.token = 'Cole o token de acesso permanente da Meta.';
  for (const k of ['precoMarketing', 'precoUtilidade'] as const)
    if (!Number.isFinite(c[k]) || c[k] < 0 || c[k] > 10_000)
      e[k] = 'Informe um valor entre R$ 0 e R$ 100.';
  return e;
}
