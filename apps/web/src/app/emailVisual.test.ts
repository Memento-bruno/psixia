import { aplicarMigracoes } from '@psixia/db';
import { abrirBancoNode } from '@psixia/db/node';
import { describe, expect, it } from 'vitest';
import { obterCampanhas, salvarCampanha } from '../banco/campanhas';
import { ErroValidacao } from '../banco/pacientes';
import { mensagemMime } from '../nuvem/email';
import { CAMPANHAS_PADRAO } from './campanhas';
import {
  type DadosEnvio,
  type EmailVisual,
  linkValido,
  montarHtml,
  montarHtmlDaSessao,
  problemasDoVisual,
  textoDoVisual,
  visualInicial,
} from './emailVisual';

const PIXEL = { mime: 'image/png', base64: 'iVBORw0KGgo=' };
const DADOS: DadosEnvio = {
  nome: 'Ana',
  profissional: 'Joana Araújo',
  crp: '06/123456',
  corClinica: '#2549b8',
  logo: PIXEL,
};
const VISUAL: EmailVisual = {
  cor: '',
  logo: true,
  blocos: [
    { tipo: 'titulo', texto: 'Olá, {nome}!' },
    { tipo: 'texto', texto: 'Linha 1\n<b>Linha 2</b>' },
    { tipo: 'imagem', id: 'img1', alt: 'Consultório', link: 'https://exemplo.com/agenda' },
    { tipo: 'botao', texto: 'Agendar', link: 'https://wa.me/5511900000000' },
    { tipo: 'divisor' },
    { tipo: 'espaco' },
  ],
  imagens: { img1: { mime: 'image/jpeg', base64: '/9j/4AAQ' } },
};

describe('e-mail com visual', () => {
  it('monta o HTML com nome, cor, imagem com link, botão, assinatura e saída', () => {
    const { html, anexos } = montarHtml(VISUAL, DADOS);
    expect(html).toContain('Olá, Ana!');
    // O texto do e-mail nunca vira HTML.
    expect(html).toContain('Linha 1<br>&lt;b&gt;Linha 2&lt;/b&gt;');
    expect(html).toContain('border-top:6px solid #2549b8');
    expect(html).toContain(
      '<a href="https://exemplo.com/agenda" target="_blank"><img src="cid:img1@psixia"',
    );
    expect(html).toContain('href="https://wa.me/5511900000000"');
    expect(html).toContain('CRP 06/123456');
    expect(html).toContain('não receber mensagens como esta');
    expect(anexos.map((a) => a.cid)).toEqual(['logo@psixia', 'img1@psixia']);

    const previa = montarHtml({ ...VISUAL, cor: '#ffeeaa', logo: false }, DADOS, true);
    expect(previa.anexos).toHaveLength(0);
    expect(previa.html).toContain('src="data:image/jpeg;base64,/9j/4AAQ"');
    expect(previa.html).not.toContain('logo@psixia');
    // Botão claro: o texto fica escuro para continuar legível.
    expect(previa.html).toContain('background:#ffeeaa;color:#111827');
  });

  it('só aceita links que abrem página, e-mail ou telefone', () => {
    expect(linkValido('')).toBe(true);
    expect(linkValido('https://psixia.com')).toBe(true);
    expect(linkValido('mailto:oi@exemplo.com')).toBe(true);
    expect(linkValido('tel:+5511900000000')).toBe(true);
    expect(linkValido('javascript:alert(1)')).toBe(false);
    expect(linkValido('www.exemplo.com')).toBe(false);
    const ruim: EmailVisual = {
      ...VISUAL,
      blocos: [
        { tipo: 'botao', texto: 'Ir', link: 'javascript:alert(1)' },
        { tipo: 'imagem', id: 'sem', alt: '', link: '' },
      ],
    };
    expect(problemasDoVisual(ruim)).toHaveLength(2);
    // Link inválido nunca vai para o HTML.
    expect(montarHtml(ruim, DADOS).html).not.toContain('javascript');
    expect(problemasDoVisual(VISUAL)).toEqual([]);
  });

  it('começa do texto da campanha e entra no aviso do Código de Ética', () => {
    const v = visualInicial('Olá, {nome}! Faz tempo.\n\n{profissional}');
    expect(v.blocos).toEqual([
      { tipo: 'titulo', texto: 'Olá, {nome}!' },
      { tipo: 'texto', texto: 'Faz tempo.' },
    ]);
    expect(textoDoVisual(VISUAL)).toContain('Consultório');
  });

  it('vai no e-mail com texto, HTML e as imagens em linha', () => {
    const m = mensagemMime('ana@exemplo.com', 'Oi', 'Texto simples', montarHtml(VISUAL, DADOS));
    expect(m).toContain('Content-Type: multipart/related');
    expect(m).toContain('Content-Type: multipart/alternative');
    expect(m).toContain('Content-Type: text/plain; charset=UTF-8');
    expect(m).toContain('Content-Type: text/html; charset=UTF-8');
    expect(m).toContain('Content-ID: <img1@psixia>');
    expect(m).toContain('Content-ID: <logo@psixia>');
  });

  it('fica guardado com a campanha, só com as imagens usadas', () => {
    const b = abrirBancoNode();
    aplicarMigracoes(b);
    const base = CAMPANHAS_PADRAO[0];
    if (!base) throw new Error('sem campanha');
    salvarCampanha(b, {
      ...base,
      visual: { ...VISUAL, imagens: { ...VISUAL.imagens, sobra: PIXEL } },
    });
    const salva = obterCampanhas(b).campanhas.find((c) => c.id === base.id);
    expect(Object.keys(salva?.visual?.imagens ?? {})).toEqual(['img1']);
    expect(() =>
      salvarCampanha(b, {
        ...base,
        visual: { ...VISUAL, blocos: [{ tipo: 'botao', texto: 'Ir', link: 'ftp://x' }] },
      }),
    ).toThrow(ErroValidacao);
  });
});

describe('lembrete de sessão: a prévia usa a mesma montagem do envio', () => {
  const lembrete: EmailVisual = {
    cor: '',
    logo: false,
    blocos: [{ tipo: 'texto', texto: 'Sua sessão é em {data}, às {horario}.\n{link}' }],
    imagens: {},
  };
  const sessao = { data: 'terça, 12/11', horario: '14:00', link: 'https://meet.exemplo.invalid/x' };

  it('troca {data}, {horario} e {link} também na prévia', () => {
    const previa = montarHtmlDaSessao(lembrete, DADOS, sessao, true).html;
    expect(previa).not.toMatch(/\{(data|horario|link)\}/);
    expect(previa).toContain('terça, 12/11');
    expect(previa).toContain('14:00');
  });

  it('o envio sai igual à prévia, fora as imagens', () => {
    expect(montarHtmlDaSessao(lembrete, DADOS, sessao).html).toBe(
      montarHtmlDaSessao(lembrete, DADOS, sessao, true).html,
    );
  });

  it('sem sessão, é o montarHtml de sempre', () => {
    expect(montarHtmlDaSessao(VISUAL, DADOS, undefined).html).toBe(montarHtml(VISUAL, DADOS).html);
  });
});
