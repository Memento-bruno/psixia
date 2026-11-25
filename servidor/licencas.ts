// Licenças do Psixia (proposta A do checklist de lançamento, aprovada pelo Bruno em 13/11).
//
// - Teste grátis para todo mundo, contado do primeiro login (60 dias; o Bruno muda na página de
//   administração e vale para todos, inclusive quem já está no teste).
// - Depois, só com pagamento adiantado pelo Mercado Pago: 1 ano R$ 100, 2 anos R$ 150, 3 anos
//   R$ 200. Quem paga antes de acabar não perde o que faltava: os anos contam a partir do fim atual.
// - Licenças grátis (cortesia) que o Bruno libera por e-mail, com data ou sem prazo.
// - Licença vencida: o app não cria registros novos, mas abre, imprime e exporta (termos de uso).
//
// O que fica guardado aqui é só o e-mail da conta, as datas da licença, as compras (número do
// pagamento, valor, situação) e, para quem ligar, o segredo do código do autenticador, cifrado.
// Nada clínico passa por aqui. Tudo mora num Durable Object com SQLite (plano gratuito do
// Cloudflare), um só para o site inteiro.
//
// O app recebe a licença assinada (ECDSA P-256, chave secreta só no Worker: LICENCA_CHAVE) e a
// confere sem internet. Assim, mexer no armazenamento do navegador não estende a licença.

import { conferirCodigo, enderecoOtp, iguais, novoSegredo } from './totp';

/** O banco do Durable Object (ctx.storage.sql), do jeito que os testes também conseguem imitar. */
export type Banco = {
  exec(sql: string, ...params: (string | number | Uint8Array | null)[]): Record<string, unknown>[];
};

export type SegredosLicenca = {
  /** Chave privada ECDSA P-256 (JWK em texto) que assina as licenças. */
  LICENCA_CHAVE?: string;
  /** 32+ bytes de acaso: cifra os segredos dos autenticadores e assina a sessão do administrador. */
  SERVIDOR_SEGREDO?: string;
  ADMIN_SENHA?: string;
  /** "1" deixa o administrador cadastrar o autenticador de novo (celular perdido). */
  ADMIN_2FA_NOVO?: string;
};

/** Os planos: anos → preço em reais (Bruno, 13/11). */
export const PLANOS: Readonly<Record<number, number>> = { 1: 100, 2: 150, 3: 200 };
export const DIAS_TESTE_PADRAO = 60;
/** "Sem prazo" na cortesia: 1º de janeiro de 2100. */
export const SEM_PRAZO = Date.UTC(2100, 0, 1);
const DIA = 86_400_000;
/** Erros de código seguidos antes de travar por 15 minutos. */
export const TENTATIVAS = 5;
export const TRAVA_MS = 15 * 60_000;

export type Tipo = 'teste' | 'pago' | 'cortesia';
export type Situacao = {
  email: string;
  /** Até quando vale (ms). */
  ate: number;
  tipo: Tipo;
  primeiroAcesso: number | null;
  testeAte: number | null;
  pagoAte: number | null;
  cortesiaAte: number | null;
  diasTeste: number;
  /** O código do autenticador está ligado para esta conta. */
  doisFatores: boolean;
};

export function preparar(b: Banco): void {
  b.exec(`CREATE TABLE IF NOT EXISTS usuarios (
    email TEXT PRIMARY KEY,
    provedor TEXT,
    primeiro INTEGER,
    ultimo INTEGER,
    pago_ate INTEGER,
    cortesia_ate INTEGER,
    cortesia_nota TEXT,
    totp TEXT,
    totp_novo TEXT,
    totp_reserva TEXT,
    totp_erros INTEGER NOT NULL DEFAULT 0,
    totp_trava INTEGER NOT NULL DEFAULT 0,
    totp_passo INTEGER NOT NULL DEFAULT 0
  )`);
  b.exec(`CREATE TABLE IF NOT EXISTS compras (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    anos INTEGER NOT NULL,
    valor REAL NOT NULL,
    criada INTEGER NOT NULL,
    situacao TEXT NOT NULL,
    pagamento TEXT,
    aplicada INTEGER NOT NULL DEFAULT 0,
    atualizada INTEGER
  )`);
  b.exec('CREATE INDEX IF NOT EXISTS compras_email ON compras (email)');
  b.exec('CREATE TABLE IF NOT EXISTS config (chave TEXT PRIMARY KEY, valor TEXT NOT NULL)');
  b.exec(`CREATE TABLE IF NOT EXISTS admin (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    totp TEXT,
    totp_novo TEXT,
    reserva TEXT,
    erros INTEGER NOT NULL DEFAULT 0,
    trava INTEGER NOT NULL DEFAULT 0,
    passo INTEGER NOT NULL DEFAULT 0
  )`);
  b.exec('INSERT OR IGNORE INTO admin (id) VALUES (1)');
  // Um registro por pessoa por dia em que abriu o Psixia (só e-mail e dia, nada do que ela faz):
  // mostra na administração desde quando usa e com que frequência (pedido do Bruno, 15/11).
  b.exec(`CREATE TABLE IF NOT EXISTS acessos (
    email TEXT NOT NULL,
    dia TEXT NOT NULL,
    PRIMARY KEY (email, dia)
  )`);
  b.exec('CREATE TABLE IF NOT EXISTS registro (quando INTEGER NOT NULL, o_que TEXT NOT NULL)');
}

const num = (v: unknown): number | null => (typeof v === 'number' ? v : null);
const txt = (v: unknown): string | null => (typeof v === 'string' ? v : null);

export function normalizarEmail(email: string): string | null {
  const e = email.trim().toLowerCase();
  return /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(e) ? e : null;
}

export function anotar(b: Banco, oQue: string, agora = Date.now()): void {
  b.exec('INSERT INTO registro (quando, o_que) VALUES (?, ?)', agora, oQue.slice(0, 500));
}

export function diasTeste(b: Banco): number {
  const v = Number(b.exec("SELECT valor FROM config WHERE chave = 'dias_teste'")[0]?.valor);
  return Number.isInteger(v) && v >= 0 ? v : DIAS_TESTE_PADRAO;
}

export function definirDiasTeste(b: Banco, dias: number, agora = Date.now()): void {
  if (!Number.isInteger(dias) || dias < 0 || dias > 3650) throw new Error('dias');
  b.exec(
    "INSERT INTO config (chave, valor) VALUES ('dias_teste', ?) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor",
    String(dias),
  );
  anotar(b, `teste grátis passou para ${dias} dias`, agora);
}

/** Soma anos de calendário (29/02 vira 01/03 no ano sem 29). */
export function somarAnos(ms: number, anos: number): number {
  const d = new Date(ms);
  d.setUTCFullYear(d.getUTCFullYear() + anos);
  return d.getTime();
}

function situacaoDaLinha(email: string, l: Record<string, unknown> | undefined, dias: number) {
  const primeiro = num(l?.primeiro);
  const testeAte = primeiro === null ? null : primeiro + dias * DIA;
  const pagoAte = num(l?.pago_ate);
  const cortesiaAte = num(l?.cortesia_ate);
  let ate = testeAte ?? 0;
  let tipo: Tipo = 'teste';
  if (pagoAte !== null && pagoAte > ate) {
    ate = pagoAte;
    tipo = 'pago';
  }
  if (cortesiaAte !== null && cortesiaAte > ate) {
    ate = cortesiaAte;
    tipo = 'cortesia';
  }
  return {
    email,
    ate,
    tipo,
    primeiroAcesso: primeiro,
    testeAte,
    pagoAte,
    cortesiaAte,
    diasTeste: dias,
    doisFatores: Boolean(txt(l?.totp)),
  } satisfies Situacao;
}

export function situacao(b: Banco, email: string): Situacao {
  const l = b.exec('SELECT * FROM usuarios WHERE email = ?', email)[0];
  return situacaoDaLinha(email, l, diasTeste(b));
}

/** O app abriu com esta conta: começa o teste no primeiro acesso. */
export function registrarAcesso(
  b: Banco,
  email: string,
  provedor: string,
  agora = Date.now(),
): Situacao {
  b.exec(
    `INSERT INTO usuarios (email, provedor, primeiro, ultimo) VALUES (?, ?, ?, ?)
     ON CONFLICT (email) DO UPDATE SET provedor = excluded.provedor, ultimo = excluded.ultimo,
       primeiro = COALESCE(usuarios.primeiro, excluded.primeiro)`,
    email,
    provedor,
    agora,
    agora,
  );
  // O dia pelo horário de Brasília (UTC-3), para "todo dia" bater com o dia de quem usa.
  const dia = diaDeAcesso(agora);
  b.exec('INSERT OR IGNORE INTO acessos (email, dia) VALUES (?, ?)', email, dia);
  b.exec('DELETE FROM acessos WHERE email = ? AND dia < ?', email, diaDeAcesso(agora - 120 * DIA));
  return situacao(b, email);
}

/** AAAA-MM-DD em Brasília. */
export const diaDeAcesso = (ms: number) => new Date(ms - 3 * 3_600_000).toISOString().slice(0, 10);

// ---------------------------------------------------------------------------------------------
// Compras

export function novoId(bytes = 16): string {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(a, (x) => x.toString(16).padStart(2, '0')).join('');
}

export function criarCompra(b: Banco, email: string, anos: number, agora = Date.now()) {
  const valor = PLANOS[anos];
  if (valor === undefined) throw new Error('plano');
  const id = novoId();
  b.exec(
    "INSERT INTO compras (id, email, anos, valor, criada, situacao) VALUES (?, ?, ?, ?, ?, 'criada')",
    id,
    email,
    anos,
    valor,
    agora,
  );
  return { id, valor, anos };
}

/** Compras desta conta ainda sem resposta (o app confere no Mercado Pago se o aviso atrasou). */
export function comprasEsperando(b: Banco, email: string, agora = Date.now()): string[] {
  return b
    .exec(
      "SELECT id FROM compras WHERE email = ? AND situacao IN ('criada', 'pendente') AND criada > ? ORDER BY criada DESC LIMIT 3",
      email,
      agora - 3 * DIA,
    )
    .map((l) => String(l.id));
}

export type Pagamento = {
  id: string;
  status: string;
  valor: number;
  moeda: string;
  referencia: string;
};

const ESTORNADO = new Set(['refunded', 'charged_back']);

/**
 * Um pagamento do Mercado Pago (sempre lido da API deles, nunca do aviso em si). Aprovado: soma os
 * anos a partir do fim atual da licença (ou de hoje). Estornado depois de aprovado: tira os anos.
 * Repetir o mesmo aviso não soma duas vezes.
 */
export function aplicarPagamento(b: Banco, p: Pagamento, agora = Date.now()): string {
  const c = b.exec('SELECT * FROM compras WHERE id = ?', p.referencia)[0];
  if (!c) return 'compra_desconhecida';
  const email = String(c.email);
  const anos = Number(c.anos);
  const aplicada = Number(c.aplicada) === 1;
  const outroPagamento = txt(c.pagamento);
  if (outroPagamento && outroPagamento !== p.id && aplicada) return 'outro_pagamento';
  if (p.status === 'approved') {
    if (aplicada) return 'ja_aplicada';
    if (p.moeda !== 'BRL' || Math.abs(p.valor - Number(c.valor)) > 0.009) {
      b.exec(
        "UPDATE compras SET situacao = 'valor_errado', pagamento = ?, atualizada = ? WHERE id = ?",
        p.id,
        agora,
        p.referencia,
      );
      anotar(b, `pagamento ${p.id} com valor errado (${p.valor} ${p.moeda})`, agora);
      return 'valor_errado';
    }
    registrarSemAcesso(b, email);
    const s = situacao(b, email);
    const base = Math.max(agora, s.ate);
    b.exec('UPDATE usuarios SET pago_ate = ? WHERE email = ?', somarAnos(base, anos), email);
    b.exec(
      "UPDATE compras SET situacao = 'aprovada', pagamento = ?, aplicada = 1, atualizada = ? WHERE id = ?",
      p.id,
      agora,
      p.referencia,
    );
    anotar(b, `pagamento ${p.id} aprovado: ${email}, ${anos} ano(s)`, agora);
    return 'aplicada';
  }
  if (ESTORNADO.has(p.status) || p.status === 'cancelled') {
    if (aplicada) {
      const l = b.exec('SELECT pago_ate FROM usuarios WHERE email = ?', email)[0];
      const pago = num(l?.pago_ate);
      if (pago !== null) {
        const novo = somarAnos(pago, -anos);
        b.exec(
          'UPDATE usuarios SET pago_ate = ? WHERE email = ?',
          novo > agora ? novo : agora,
          email,
        );
      }
      anotar(b, `pagamento ${p.id} estornado (${p.status}): ${email}`, agora);
    }
    b.exec(
      'UPDATE compras SET situacao = ?, pagamento = ?, aplicada = 0, atualizada = ? WHERE id = ?',
      ESTORNADO.has(p.status) ? 'estornada' : 'cancelada',
      p.id,
      agora,
      p.referencia,
    );
    return 'estornada';
  }
  if (aplicada) return 'ja_aplicada';
  const sit = p.status === 'rejected' ? 'recusada' : 'pendente';
  b.exec(
    'UPDATE compras SET situacao = ?, pagamento = ?, atualizada = ? WHERE id = ?',
    sit,
    p.id,
    agora,
    p.referencia,
  );
  return sit;
}

/** Linha do usuário sem marcar o primeiro acesso (cortesia antes de a pessoa entrar). */
function registrarSemAcesso(b: Banco, email: string) {
  b.exec('INSERT OR IGNORE INTO usuarios (email) VALUES (?)', email);
}

// ---------------------------------------------------------------------------------------------
// Licenças grátis (cortesia), pela página de administração

export function definirCortesia(
  b: Banco,
  email: string,
  ate: number | null,
  nota: string,
  agora = Date.now(),
): void {
  registrarSemAcesso(b, email);
  b.exec(
    'UPDATE usuarios SET cortesia_ate = ?, cortesia_nota = ? WHERE email = ?',
    ate,
    ate === null ? null : nota.slice(0, 200) || null,
    email,
  );
  anotar(
    b,
    ate === null
      ? `licença grátis retirada: ${email}`
      : `licença grátis para ${email} até ${ate >= SEM_PRAZO ? 'sem prazo' : new Date(ate).toISOString().slice(0, 10)}`,
    agora,
  );
}

export function listarUsuarios(b: Banco, busca: string, limite = 300) {
  const dias = diasTeste(b);
  const linhas = busca
    ? b.exec(
        'SELECT * FROM usuarios WHERE email LIKE ? ORDER BY ultimo DESC LIMIT ?',
        `%${busca.toLowerCase()}%`,
        limite,
      )
    : b.exec('SELECT * FROM usuarios ORDER BY COALESCE(ultimo, 0) DESC LIMIT ?', limite);
  const agora = Date.now();
  const de30 = diaDeAcesso(agora - 29 * DIA);
  const de7 = diaDeAcesso(agora - 6 * DIA);
  return linhas.map((l) => {
    const email = String(l.email);
    const d = b.exec(
      'SELECT COUNT(*) AS n30, COALESCE(SUM(dia >= ?), 0) AS n7 FROM acessos WHERE email = ? AND dia >= ?',
      de7,
      email,
      de30,
    )[0];
    return {
      ...situacaoDaLinha(email, l, dias),
      provedor: txt(l.provedor),
      cadastro: num(l.primeiro),
      ultimoAcesso: num(l.ultimo),
      dias7: Number(d?.n7 ?? 0),
      dias30: Number(d?.n30 ?? 0),
      nota: txt(l.cortesia_nota),
    };
  });
}

export function listarCompras(b: Banco, limite = 100) {
  return b.exec('SELECT * FROM compras ORDER BY criada DESC LIMIT ?', limite).map((l) => ({
    id: String(l.id),
    email: String(l.email),
    anos: Number(l.anos),
    valor: Number(l.valor),
    criada: Number(l.criada),
    situacao: String(l.situacao),
    pagamento: txt(l.pagamento),
  }));
}

export function resumo(b: Banco, agora = Date.now()) {
  const n = (sql: string, ...p: (string | number)[]) => Number(b.exec(sql, ...p)[0]?.n ?? 0);
  const dias = diasTeste(b);
  return {
    diasTeste: dias,
    usuarios: n('SELECT COUNT(*) AS n FROM usuarios WHERE primeiro IS NOT NULL'),
    emTeste: n(
      'SELECT COUNT(*) AS n FROM usuarios WHERE primeiro IS NOT NULL AND primeiro + ? > ? AND COALESCE(pago_ate, 0) <= ? AND COALESCE(cortesia_ate, 0) <= ?',
      dias * DIA,
      agora,
      agora,
      agora,
    ),
    ativosHoje: n('SELECT COUNT(*) AS n FROM acessos WHERE dia = ?', diaDeAcesso(agora)),
    ativos7: n(
      'SELECT COUNT(DISTINCT email) AS n FROM acessos WHERE dia >= ?',
      diaDeAcesso(agora - 6 * DIA),
    ),
    ativos30: n(
      'SELECT COUNT(DISTINCT email) AS n FROM acessos WHERE dia >= ?',
      diaDeAcesso(agora - 29 * DIA),
    ),
    pagantes: n('SELECT COUNT(*) AS n FROM usuarios WHERE pago_ate > ?', agora),
    cortesias: n('SELECT COUNT(*) AS n FROM usuarios WHERE cortesia_ate > ?', agora),
    vendas: n("SELECT COUNT(*) AS n FROM compras WHERE situacao = 'aprovada'"),
    recebido: Number(
      b.exec("SELECT COALESCE(SUM(valor), 0) AS n FROM compras WHERE situacao = 'aprovada'")[0]
        ?.n ?? 0,
    ),
    registro: b
      .exec('SELECT quando, o_que FROM registro ORDER BY quando DESC LIMIT 30')
      .map((l) => ({ quando: Number(l.quando), oQue: String(l.o_que) })),
  };
}

// ---------------------------------------------------------------------------------------------
// Assinatura da licença

export async function assinarLicenca(s: Situacao, chaveJwk: string, agora = Date.now()) {
  const chave = await crypto.subtle.importKey(
    'jwk',
    JSON.parse(chaveJwk) as JsonWebKey,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const corpo = base64url(
    new TextEncoder().encode(
      JSON.stringify({ v: 1, e: s.email, ate: s.ate, tipo: s.tipo, em: agora }),
    ),
  );
  const assinatura = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    chave,
    new TextEncoder().encode(corpo),
  );
  return `${corpo}.${base64url(new Uint8Array(assinatura))}`;
}

export function base64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// ---------------------------------------------------------------------------------------------
// Segredos cifrados (autenticadores) e chaves derivadas

async function chaveDerivada(segredo: string, para: string, uso: 'AES-GCM' | 'HMAC') {
  const base = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(segredo),
    'HKDF',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new TextEncoder().encode('psixia-licencas'),
      info: new TextEncoder().encode(para),
    },
    base,
    uso === 'AES-GCM' ? { name: 'AES-GCM', length: 256 } : { name: 'HMAC', hash: 'SHA-256' },
    false,
    uso === 'AES-GCM' ? ['encrypt', 'decrypt'] : ['sign'],
  );
}

export async function cifrar(segredo: string, texto: string, contexto: string): Promise<string> {
  const chave = await chaveDerivada(segredo, 'totp', 'AES-GCM');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(contexto) },
    chave,
    new TextEncoder().encode(texto),
  );
  return `${base64url(iv)}.${base64url(new Uint8Array(c))}`;
}

function deBase64url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

export async function decifrar(segredo: string, cifrado: string, contexto: string) {
  const [iv, c] = cifrado.split('.');
  const chave = await chaveDerivada(segredo, 'totp', 'AES-GCM');
  const t = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: deBase64url(iv ?? '') as BufferSource,
      additionalData: new TextEncoder().encode(contexto),
    },
    chave,
    deBase64url(c ?? '') as BufferSource,
  );
  return new TextDecoder().decode(t);
}

export async function hmac(segredo: string, para: string, texto: string): Promise<string> {
  const chave = await chaveDerivada(segredo, para, 'HMAC');
  const h = await crypto.subtle.sign('HMAC', chave, new TextEncoder().encode(texto));
  return base64url(new Uint8Array(h));
}

/** Códigos de reserva (perdeu o celular): 8 de 10 letras e números, guardados só como resumo. */
async function codigosDeReserva(segredo: string, contexto: string) {
  const letras = 'abcdefghjkmnpqrstuvwxyz23456789';
  const codigos = Array.from({ length: 8 }, () =>
    Array.from(crypto.getRandomValues(new Uint8Array(10)), (x) => letras[x % letras.length]).join(
      '',
    ),
  );
  const resumos = await Promise.all(codigos.map((c) => hmac(segredo, `reserva:${contexto}`, c)));
  return { codigos: codigos.map((c) => `${c.slice(0, 5)}-${c.slice(5)}`), resumos };
}

async function usarReserva(
  segredo: string,
  contexto: string,
  guardados: string | null,
  codigo: string,
): Promise<string | null> {
  if (!guardados) return null;
  const limpo = codigo.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (limpo.length !== 10) return null;
  const r = await hmac(segredo, `reserva:${contexto}`, limpo);
  const lista = JSON.parse(guardados) as string[];
  const i = lista.findIndex((x) => iguais(x, r));
  if (i < 0) return null;
  lista.splice(i, 1);
  return JSON.stringify(lista);
}

export class ErroLicenca extends Error {
  constructor(
    readonly codigo: string,
    mensagem: string,
    readonly status = 400,
  ) {
    super(mensagem);
  }
}

// ---------------------------------------------------------------------------------------------
// Código do autenticador de cada psicóloga (opcional)

export async function iniciarDoisFatores(b: Banco, segredoServidor: string, email: string) {
  const segredo = novoSegredo();
  registrarSemAcesso(b, email);
  b.exec(
    'UPDATE usuarios SET totp_novo = ? WHERE email = ?',
    await cifrar(segredoServidor, segredo, `usuario:${email}`),
    email,
  );
  return { segredo, endereco: enderecoOtp(segredo, email) };
}

export async function confirmarDoisFatores(
  b: Banco,
  segredoServidor: string,
  email: string,
  codigo: string,
  agora = Date.now(),
) {
  const l = b.exec('SELECT totp_novo FROM usuarios WHERE email = ?', email)[0];
  const novo = txt(l?.totp_novo);
  if (!novo) throw new ErroLicenca('sem_pedido', 'Comece de novo: leia o QR outra vez.');
  const segredo = await decifrar(segredoServidor, novo, `usuario:${email}`);
  const passo = await conferirCodigo(segredo, codigo, 0, agora);
  if (passo === null)
    throw new ErroLicenca(
      'codigo_errado',
      'Código errado. Confira se a hora do celular está certa e digite o código que aparece agora.',
    );
  const reserva = await codigosDeReserva(segredoServidor, `usuario:${email}`);
  b.exec(
    'UPDATE usuarios SET totp = ?, totp_novo = NULL, totp_reserva = ?, totp_erros = 0, totp_trava = 0, totp_passo = ? WHERE email = ?',
    novo,
    JSON.stringify(reserva.resumos),
    passo,
    email,
  );
  anotar(b, `código do autenticador ligado: ${email}`, agora);
  return { reserva: reserva.codigos };
}

/**
 * Confere o código (ou um de reserva, que só vale uma vez). Sem o código ligado, responde que não
 * precisa. 5 erros seguidos travam por 15 minutos.
 */
export async function conferirDoisFatores(
  b: Banco,
  segredoServidor: string,
  email: string,
  codigo: string,
  agora = Date.now(),
): Promise<{ ligado: boolean; ok: boolean; reservasRestantes?: number }> {
  const l = b.exec('SELECT * FROM usuarios WHERE email = ?', email)[0];
  const cifrado = txt(l?.totp);
  if (!cifrado) return { ligado: false, ok: true };
  if (Number(l?.totp_trava) > agora)
    throw new ErroLicenca(
      'travado',
      'Muitos códigos errados. Espere 15 minutos ou abra com a digital.',
      429,
    );
  const segredo = await decifrar(segredoServidor, cifrado, `usuario:${email}`);
  const passo = await conferirCodigo(segredo, codigo, Number(l?.totp_passo ?? 0), agora);
  if (passo !== null) {
    b.exec(
      'UPDATE usuarios SET totp_passo = ?, totp_erros = 0, totp_trava = 0 WHERE email = ?',
      passo,
      email,
    );
    return { ligado: true, ok: true };
  }
  const restantes = await usarReserva(
    segredoServidor,
    `usuario:${email}`,
    txt(l?.totp_reserva),
    codigo,
  );
  if (restantes !== null) {
    b.exec(
      'UPDATE usuarios SET totp_reserva = ?, totp_erros = 0, totp_trava = 0 WHERE email = ?',
      restantes,
      email,
    );
    anotar(b, `código de reserva usado: ${email}`, agora);
    return {
      ligado: true,
      ok: true,
      reservasRestantes: (JSON.parse(restantes) as string[]).length,
    };
  }
  const erros = Number(l?.totp_erros ?? 0) + 1;
  b.exec(
    'UPDATE usuarios SET totp_erros = ?, totp_trava = ? WHERE email = ?',
    erros >= TENTATIVAS ? 0 : erros,
    erros >= TENTATIVAS ? agora + TRAVA_MS : 0,
    email,
  );
  return { ligado: true, ok: false };
}

export function desligarDoisFatores(b: Banco, email: string, porQuem: string, agora = Date.now()) {
  b.exec(
    'UPDATE usuarios SET totp = NULL, totp_novo = NULL, totp_reserva = NULL, totp_erros = 0, totp_trava = 0 WHERE email = ?',
    email,
  );
  anotar(b, `código do autenticador desligado (${porQuem}): ${email}`, agora);
}

// ---------------------------------------------------------------------------------------------
// Administrador: senha (segredo ADMIN_SENHA) + código do autenticador

export const SESSAO_ADMIN_MS = 2 * 60 * 60_000;

async function senhaCerta(env: SegredosLicenca, senha: string): Promise<boolean> {
  if (!env.ADMIN_SENHA || !env.SERVIDOR_SEGREDO) return false;
  // Compara os resumos (mesmo tamanho), para o tempo não revelar nada.
  const [a, b] = await Promise.all([
    hmac(env.SERVIDOR_SEGREDO, 'senha-admin', senha),
    hmac(env.SERVIDOR_SEGREDO, 'senha-admin', env.ADMIN_SENHA),
  ]);
  return iguais(a, b);
}

function travaAdmin(b: Banco, agora: number) {
  const l = b.exec('SELECT * FROM admin WHERE id = 1')[0];
  if (Number(l?.trava) > agora)
    throw new ErroLicenca('travado', 'Muitas tentativas erradas. Espere 15 minutos.', 429);
  return l;
}

function erroAdmin(b: Banco, l: Record<string, unknown> | undefined, agora: number) {
  const erros = Number(l?.erros ?? 0) + 1;
  b.exec(
    'UPDATE admin SET erros = ?, trava = ? WHERE id = 1',
    erros >= TENTATIVAS ? 0 : erros,
    erros >= TENTATIVAS ? agora + TRAVA_MS : 0,
  );
  anotar(b, 'administração: tentativa de entrar errada', agora);
  return new ErroLicenca('errado', 'Senha ou código errado.', 401);
}

/**
 * Entrar na administração. Primeira vez (ou ADMIN_2FA_NOVO=1): a senha certa devolve o QR do
 * autenticador para cadastrar; depois, senha + código abrem uma sessão de 2 horas.
 */
export async function entrarAdmin(
  b: Banco,
  env: SegredosLicenca,
  senha: string,
  codigo: string,
  agora = Date.now(),
): Promise<
  | { tipo: 'cadastrar'; segredo: string; endereco: string }
  | { tipo: 'aberta'; sessao: string; reserva?: string[] }
> {
  const segredoServidor = env.SERVIDOR_SEGREDO;
  if (!segredoServidor) throw new ErroLicenca('sem_segredo', 'Servidor sem configurar.', 503);
  const l = travaAdmin(b, agora);
  if (!(await senhaCerta(env, senha))) throw erroAdmin(b, l, agora);
  const cadastrado = txt(l?.totp);
  const recadastrar = env.ADMIN_2FA_NOVO === '1';
  const pendente = txt(l?.totp_novo);
  if (!cadastrado || recadastrar) {
    if (pendente && codigo) {
      const segredo = await decifrar(segredoServidor, pendente, 'admin');
      const passo = await conferirCodigo(segredo, codigo, 0, agora);
      if (passo === null) throw erroAdmin(b, l, agora);
      const reserva = await codigosDeReserva(segredoServidor, 'admin');
      b.exec(
        'UPDATE admin SET totp = ?, totp_novo = NULL, reserva = ?, erros = 0, trava = 0, passo = ? WHERE id = 1',
        pendente,
        JSON.stringify(reserva.resumos),
        passo,
      );
      anotar(b, 'administração: autenticador cadastrado', agora);
      return {
        tipo: 'aberta',
        sessao: await novaSessaoAdmin(env, agora),
        reserva: reserva.codigos,
      };
    }
    const segredo = novoSegredo();
    b.exec(
      'UPDATE admin SET totp_novo = ? WHERE id = 1',
      await cifrar(segredoServidor, segredo, 'admin'),
    );
    return { tipo: 'cadastrar', segredo, endereco: enderecoOtp(segredo, 'administração') };
  }
  const segredo = await decifrar(segredoServidor, cadastrado, 'admin');
  const passo = await conferirCodigo(segredo, codigo, Number(l?.passo ?? 0), agora);
  if (passo !== null) {
    b.exec('UPDATE admin SET passo = ?, erros = 0, trava = 0 WHERE id = 1', passo);
  } else {
    const restantes = await usarReserva(segredoServidor, 'admin', txt(l?.reserva), codigo);
    if (restantes === null) throw erroAdmin(b, l, agora);
    b.exec('UPDATE admin SET reserva = ?, erros = 0, trava = 0 WHERE id = 1', restantes);
    anotar(b, 'administração: código de reserva usado', agora);
  }
  anotar(b, 'administração: entrou', agora);
  return { tipo: 'aberta', sessao: await novaSessaoAdmin(env, agora) };
}

async function novaSessaoAdmin(env: SegredosLicenca, agora: number) {
  const fim = agora + SESSAO_ADMIN_MS;
  // A senha entra na assinatura: trocar a senha derruba as sessões abertas.
  return `${fim}.${await hmac(env.SERVIDOR_SEGREDO ?? '', 'sessao-admin', `${fim}:${env.ADMIN_SENHA}`)}`;
}

export async function sessaoAdminValida(
  env: SegredosLicenca,
  sessao: string | null,
  agora = Date.now(),
): Promise<boolean> {
  if (!sessao || !env.SERVIDOR_SEGREDO || !env.ADMIN_SENHA) return false;
  const [fim, assinatura] = sessao.split('.');
  const n = Number(fim);
  if (!Number.isFinite(n) || n < agora || n > agora + SESSAO_ADMIN_MS || !assinatura) return false;
  const certa = await hmac(env.SERVIDOR_SEGREDO, 'sessao-admin', `${n}:${env.ADMIN_SENHA}`);
  return iguais(certa, assinatura);
}
