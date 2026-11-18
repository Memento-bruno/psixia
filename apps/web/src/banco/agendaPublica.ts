// Agenda pública (ADR 0028): a configuração da agenda da psicóloga e as chaves dela. Fica em
// `configuracoes` (chave `agenda.publica`), dentro do banco cifrado, e sincroniza com os outros
// aparelhos dela, então o celular publica com a mesma chave do computador.
//
// As chaves PRIVADAS (Ed25519 para assinar as publicações; X25519 para abrir as fichas, fase 5)
// nunca saem deste worker: a tela recebe só a configuração e as chaves públicas, e pede a
// assinatura de cada publicação por aqui.
import {
  apelidoValido,
  CODIGO_CONTA,
  conferirFicha,
  type FichaPedido,
  fraseAssinada,
  GUARDA_PEDIDO_MESES_PADRAO,
  guardaMesesValida,
  MODELO_PADRAO,
  type ModoMascara,
  normalizarCelular,
  paraBase64Url,
  VARIAVEIS_MODELO,
} from '@psixia/core';
import {
  abrirSelado,
  assinar,
  deBase64,
  novoParAssinatura,
  novoParDeChaves,
  paraBase64,
  prontoCaixa,
} from '@psixia/crypto/caixa';
import { type Banco, inserir, schema, uuidv7, valor } from '@psixia/db';
import { ErroValidacao } from './pacientes';

export const CHAVE_AGENDA_PUBLICA = 'agenda.publica';

export type LinkAgenda = {
  /** `principal` é o próprio apelido; os outros, 8 letras e números. */
  id: string;
  /** Só no app: "Instagram", "Cartão"... (o servidor nunca vê). */
  nome: string;
  ativo: boolean;
  criadoEm: string;
};

export type RegrasReservaAgenda = { ligada: boolean; maxFuturas: number; cancelarHoras: number };
export const RESERVA_AGENDA_PADRAO: RegrasReservaAgenda = {
  ligada: false,
  maxFuturas: 2,
  cancelarHoras: 24,
};

export type ConfigAgendaPublica = {
  apelido: string;
  /** Publicar a máscara (desligada, a página mostra "agenda fechada"). */
  ligada: boolean;
  modo: ModoMascara;
  titulo: 'Psicóloga' | 'Psicólogo';
  apresentacao: string | null;
  /** WhatsApp de agendamento, `55…`, entregue só depois da ficha (fase 5). */
  whatsapp: string | null;
  modelo: string;
  /** Meses que o pedido que não virou atendimento fica guardado (vai no consentimento). */
  guardaMeses: number;
  /** Reserva automática de quem já é paciente (fase 7). Desligada até ela ligar. */
  reserva: RegrasReservaAgenda;
  links: LinkAgenda[];
  criadaEm: string;
  /** As chaves públicas (as privadas ficam guardadas e nunca vão para a tela). */
  chaveAssinatura: string;
  chaveCaixa: string;
};

type Guardado = ConfigAgendaPublica & {
  privadaAssinatura: string;
  privadaCaixa: string;
};

function lerGuardado(banco: Banco): Guardado | null {
  const v = valor<string>(
    banco,
    'SELECT valor FROM configuracoes WHERE chave = ? AND excluido_em IS NULL',
    [CHAVE_AGENDA_PUBLICA],
  );
  if (!v) return null;
  try {
    const g = JSON.parse(v) as Guardado;
    if (!g?.apelido || !g.privadaAssinatura) return null;
    // Guardada antes do prazo de guarda ser escolhido: o padrão.
    g.guardaMeses = guardaMesesValida(g.guardaMeses);
    g.reserva = { ...RESERVA_AGENDA_PADRAO, ...(g.reserva ?? {}) };
    return g;
  } catch {
    return null;
  }
}

function gravar(banco: Banco, g: Guardado | null, agora = new Date()): void {
  const iso = agora.toISOString();
  if (!g) {
    banco.run('UPDATE configuracoes SET excluido_em = ?, atualizado_em = ? WHERE chave = ?', [
      iso,
      iso,
      CHAVE_AGENDA_PUBLICA,
    ]);
    return;
  }
  banco.run(
    `INSERT INTO configuracoes (id, criado_em, atualizado_em, chave, valor) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em,
       excluido_em = NULL`,
    [uuidv7(), iso, iso, CHAVE_AGENDA_PUBLICA, JSON.stringify(g)],
  );
}

const semChaves = ({ privadaAssinatura: _a, privadaCaixa: _c, ...resto }: Guardado) => resto;

/** O par X25519 da agenda, para abrir o que chega selado (fichas, reservas). Só no worker do banco. */
export function chavesDaCaixa(banco: Banco): { publica: Uint8Array; privada: Uint8Array } | null {
  const g = lerGuardado(banco);
  return g ? { publica: deBase64(g.chaveCaixa), privada: deBase64(g.privadaCaixa) } : null;
}

export function obterAgendaPublica(banco: Banco): ConfigAgendaPublica | null {
  const g = lerGuardado(banco);
  return g ? semChaves(g) : null;
}

/** Cria as chaves e a configuração da agenda (o servidor é avisado pela tela, com a assinatura). */
export async function prepararAgendaPublica(
  banco: Banco,
  apelido: string,
  titulo: ConfigAgendaPublica['titulo'],
  agora = new Date(),
): Promise<ConfigAgendaPublica> {
  if (!apelidoValido(apelido))
    throw new ErroValidacao({
      apelido: 'Use de 3 a 40 letras minúsculas sem acento, números e hífen.',
    });
  await prontoCaixa();
  const atual = lerGuardado(banco);
  // Já preparada com o mesmo apelido (o envio ao servidor falhou): usa as mesmas chaves.
  if (atual && atual.apelido === apelido) return semChaves(atual);
  const ass = novoParAssinatura();
  const caixa = novoParDeChaves();
  const g: Guardado = {
    apelido,
    ligada: true,
    modo: 'livres_e_bloqueios',
    titulo,
    apresentacao: null,
    whatsapp: null,
    modelo: MODELO_PADRAO,
    guardaMeses: GUARDA_PEDIDO_MESES_PADRAO,
    reserva: RESERVA_AGENDA_PADRAO,
    links: [
      { id: 'principal', nome: 'Link principal', ativo: true, criadoEm: agora.toISOString() },
    ],
    criadaEm: agora.toISOString(),
    chaveAssinatura: paraBase64(ass.publica),
    chaveCaixa: paraBase64(caixa.publica),
    privadaAssinatura: paraBase64(ass.privada),
    privadaCaixa: paraBase64(caixa.privada),
  };
  gravar(banco, g, agora);
  return semChaves(g);
}

export type MudancasAgenda = Partial<
  Pick<
    ConfigAgendaPublica,
    | 'ligada'
    | 'modo'
    | 'titulo'
    | 'apresentacao'
    | 'whatsapp'
    | 'modelo'
    | 'guardaMeses'
    | 'reserva'
  >
>;

/** Muda o que a psicóloga escolhe na tela (links têm ações próprias). */
export function salvarAgendaPublica(banco: Banco, m: MudancasAgenda): ConfigAgendaPublica {
  const g = lerGuardado(banco);
  if (!g) throw new Error('Agenda pública não criada.');
  const erros: Record<string, string> = {};
  if (m.ligada !== undefined) g.ligada = m.ligada;
  if (m.modo) g.modo = m.modo === 'so_livres' ? 'so_livres' : 'livres_e_bloqueios';
  if (m.titulo) g.titulo = m.titulo === 'Psicólogo' ? 'Psicólogo' : 'Psicóloga';
  if ('apresentacao' in m) {
    const t = m.apresentacao?.trim() || null;
    if (t && t.length > 400) erros.apresentacao = 'No máximo 400 caracteres.';
    else if (t && /[<>]/.test(t)) erros.apresentacao = 'Tire os sinais < e >.';
    g.apresentacao = t;
  }
  if ('whatsapp' in m) {
    const n = m.whatsapp?.trim() ? normalizarCelular(m.whatsapp) : null;
    if (m.whatsapp?.trim() && !n?.startsWith('+55'))
      erros.whatsapp = 'Use um celular do Brasil, com DDD.';
    g.whatsapp = n?.startsWith('+55') ? n.slice(1) : null;
  }
  if (m.modelo !== undefined) {
    const t = m.modelo.trim();
    const desconhecidas = (t.match(/\{[^}]*\}/g) ?? []).filter(
      (v) => !(VARIAVEIS_MODELO as readonly string[]).includes(v),
    );
    if (!t) erros.modelo = 'Escreva a mensagem.';
    else if (t.length > 400) erros.modelo = 'No máximo 400 caracteres.';
    else if (/[<>]/.test(t)) erros.modelo = 'Tire os sinais < e >.';
    else if (desconhecidas.length)
      erros.modelo = `Só dá para usar ${VARIAVEIS_MODELO.join(', ')}. Tire ${desconhecidas.join(', ')}.`;
    g.modelo = t;
  }
  if (m.guardaMeses !== undefined) g.guardaMeses = guardaMesesValida(Number(m.guardaMeses));
  if (m.reserva) {
    const maxFuturas = Number(m.reserva.maxFuturas);
    const cancelarHoras = Number(m.reserva.cancelarHoras);
    if (!Number.isInteger(maxFuturas) || maxFuturas < 1 || maxFuturas > 10)
      erros.maxFuturas = 'De 1 a 10 horários.';
    if (!Number.isInteger(cancelarHoras) || cancelarHoras < 0 || cancelarHoras > 168)
      erros.cancelarHoras = 'De 0 a 168 horas.';
    g.reserva = { ligada: m.reserva.ligada === true, maxFuturas, cancelarHoras };
  }
  if (Object.keys(erros).length) throw new ErroValidacao(erros);
  gravar(banco, g);
  return semChaves(g);
}

function idLink(): string {
  const letras = 'abcdefghijkmnpqrstuvwxyz23456789';
  const b = crypto.getRandomValues(new Uint8Array(8));
  return [...b].map((x) => letras[x % letras.length]).join('');
}

/** Um link novo para a mesma agenda (Instagram, cartão, campanha), com um nome só do app. */
export function criarLinkAgenda(banco: Banco, nome: string, agora = new Date()): LinkAgenda {
  const g = lerGuardado(banco);
  if (!g) throw new Error('Agenda pública não criada.');
  const n = nome.trim().slice(0, 40);
  if (!n) throw new ErroValidacao({ nome: 'Dê um nome ao link (ex.: Instagram).' });
  if (g.links.length >= 20) throw new ErroValidacao({ nome: 'No máximo 20 links.' });
  const l: LinkAgenda = { id: idLink(), nome: n, ativo: true, criadoEm: agora.toISOString() };
  g.links.push(l);
  gravar(banco, g, agora);
  return l;
}

/**
 * Liga ou desliga um link, ou gera de novo (o endereço antigo sai do ar e nasce outro com o mesmo
 * nome). O principal não pode ser gerado de novo: o endereço dele é o apelido.
 */
export function mudarLinkAgenda(
  banco: Banco,
  id: string,
  acao: 'ligar' | 'desligar' | 'gerar_de_novo' | 'apagar',
  agora = new Date(),
): ConfigAgendaPublica {
  const g = lerGuardado(banco);
  if (!g) throw new Error('Agenda pública não criada.');
  const l = g.links.find((x) => x.id === id);
  if (!l) throw new Error('Link não encontrado.');
  if (acao === 'ligar') l.ativo = true;
  if (acao === 'desligar') l.ativo = false;
  if (acao === 'apagar' && id !== 'principal') g.links = g.links.filter((x) => x.id !== id);
  if (acao === 'gerar_de_novo' && id !== 'principal') {
    l.id = idLink();
    l.ativo = true;
    l.criadoEm = agora.toISOString();
  }
  gravar(banco, g, agora);
  return semChaves(g);
}

/** Apaga a configuração e as chaves (depois de o servidor apagar a agenda). */
export function esquecerAgendaPublica(banco: Banco): void {
  gravar(banco, null);
}

/**
 * Assina um pedido ao servidor da agenda. A frase leva a ação, o apelido, a hora e o resumo do
 * corpo, então a assinatura não serve para outro pedido nem para outra agenda.
 */
export async function assinarPedidoAgenda(
  banco: Banco,
  acao: 'criar' | 'publicar' | 'excluir' | 'buscar',
  corpo: string,
  ts: number,
): Promise<{ apelido: string; assinatura: string }> {
  const g = lerGuardado(banco);
  if (!g) throw new Error('Agenda pública não criada.');
  await prontoCaixa();
  const frase = await fraseAssinada(acao, g.apelido, ts, corpo);
  const s = assinar(deBase64(g.privadaAssinatura), frase);
  return { apelido: g.apelido, assinatura: paraBase64Url(s) };
}

// ─── Pedidos de horário (fase 5) ─────────────────────────────────────────────────────────────

export type PedidoDoServidor = {
  envio: string;
  link: string;
  pacote: string;
  recebido_em: number;
  /** Fase 7: o código embaralhado da conta, se a pessoa pediu com login. */
  conta?: string | null;
};

const DATA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Abre as fichas que vieram do servidor da agenda (seladas para a chave dela) e guarda como pedidos
 * de horário. Devolve os envios já tratados (para o servidor apagar), inclusive os que não abriram
 * ou não passaram na conferência (lixo não fica lá 30 dias). O mesmo envio nunca entra duas vezes.
 */
export async function receberPedidosAgenda(
  banco: Banco,
  pedidos: readonly PedidoDoServidor[],
  agora = new Date(),
): Promise<{ tratados: string[]; novos: number; recusados: number }> {
  const g = lerGuardado(banco);
  if (!g) throw new Error('Agenda pública não criada.');
  await prontoCaixa();
  const par = { publica: deBase64(g.chaveCaixa), privada: deBase64(g.privadaCaixa) };
  const tratados: string[] = [];
  let novos = 0;
  let recusados = 0;
  for (const p of pedidos) {
    if (typeof p?.envio !== 'string') continue;
    tratados.push(p.envio);
    let f: FichaPedido;
    try {
      f = JSON.parse(new TextDecoder().decode(abrirSelado(par, deBase64(p.pacote)))) as FichaPedido;
    } catch {
      recusados++;
      continue;
    }
    // Confere de novo (a página pode ter sido adulterada) e que o envio de dentro é o de fora.
    const hoje = agora.toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
    const c = conferirFicha(
      {
        para: f?.para === 'menor' ? 'menor' : 'si',
        nome: String(f?.pessoa?.nome ?? ''),
        cpf: String(f?.pessoa?.cpf ?? ''),
        email: String(f?.pessoa?.email ?? ''),
        celular: String(f?.pessoa?.celular ?? ''),
        menorNome: String(f?.menor?.nome ?? ''),
        menorNascimento: String(f?.menor?.nascimento ?? ''),
        consentiu: typeof f?.consentimento === 'string' && f.consentimento.length > 0,
      },
      hoje,
    );
    const h = f?.horario;
    if (
      !c.ok ||
      f.envio !== p.envio ||
      !h ||
      !DATA.test(String(h.data)) ||
      !Number.isInteger(h.min) ||
      h.min < 0 ||
      h.min >= 1440 ||
      !Number.isInteger(h.duracao) ||
      h.duracao < 10 ||
      h.duracao > 240
    ) {
      recusados++;
      continue;
    }
    const existe = valor<string>(banco, 'SELECT id FROM pedidos_horario WHERE id = ?', [p.envio]);
    if (existe) continue;
    const iso = agora.toISOString();
    inserir(banco, schema.pedidos_horario, {
      id: p.envio,
      criado_em: iso,
      atualizado_em: iso,
      recebido_em: new Date(p.recebido_em).toISOString(),
      link_id: String(p.link).slice(0, 12),
      data: h.data,
      minuto: h.min,
      duracao_min: h.duracao,
      para: c.menor ? 'menor' : 'si',
      nome: c.pessoa.nome,
      cpf: c.pessoa.cpf,
      email: c.pessoa.email,
      celular: c.pessoa.celular,
      menor_nome: c.menor?.nome ?? null,
      menor_nascimento: c.menor?.nascimento ?? null,
      consentimento: f.consentimento.slice(0, 1000),
      contato_futuro: f.contatoFuturo === true,
      guarda_meses: guardaMesesValida(f.guardaMeses),
      // Fase 7: quem pediu com login (o código vem do servidor, que leu o cookie da sessão).
      conta_codigo: typeof p.conta === 'string' && CODIGO_CONTA.test(p.conta) ? p.conta : null,
    });
    novos++;
  }
  return { tratados, novos, recusados };
}
