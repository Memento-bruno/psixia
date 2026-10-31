import { aplicarMigracoes } from '@psieasy/db';
import { abrirBancoNode } from '@psieasy/db/node';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { obterCampanhas, salvarCampanha, salvarWhatsAppApi } from '../banco/campanhas';
import { ErroValidacao } from '../banco/pacientes';
import { enviarModeloWhatsApp, numeroMeta } from '../nuvem/whatsapp';
import { CAMPANHAS_PADRAO } from './campanhas';
import {
  type ConfigWhatsApp,
  categoriaMeta,
  custoEstimado,
  reais,
  textoParaMeta,
  valoresDasLacunas,
} from './whatsappApi';

const CONFIG: ConfigWhatsApp = {
  numeroId: '1234567890',
  token: 'EAAG-token-de-teste-bem-comprido',
  precoMarketing: 35,
  precoUtilidade: 5,
};

describe('WhatsApp automático (API da Meta)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('texto para cadastrar na Meta e o valor de cada lacuna', () => {
    const { corpo, variaveis } = textoParaMeta(
      'Olá, {nome}! Sua sessão é {data} às {horario}.\n{link}\nAté lá, {nome}.\n\n{profissional}',
    );
    expect(corpo).toBe('Olá, {{1}}! Sua sessão é {{2}} às {{3}}.\n{{4}}\nAté lá, {{1}}.\n\n{{5}}');
    expect(variaveis).toEqual(['nome', 'data', 'horario', 'link', 'profissional']);
    expect(
      valoresDasLacunas(variaveis, 'Ana  Maria', 'Joana Araújo', {
        data: '01/11',
        horario: '14:00',
        link: '',
      }),
    ).toEqual(['Ana', '01/11', '14:00', 'Sessão presencial.', 'Joana Araújo']);
  });

  it('custo pela categoria: lembrete é utilidade, o resto marketing', () => {
    expect(categoriaMeta('sessao_amanha')).toBe('utilidade');
    expect(categoriaMeta('inativos')).toBe('marketing');
    expect(custoEstimado(32, CONFIG, 'inativos')).toBe(1120);
    expect(custoEstimado(32, CONFIG, 'sessao_amanha')).toBe(160);
    expect(reais(1120)).toMatch(/R\$\s11,20/);
  });

  it('envia o modelo com as lacunas para o número no formato da Meta', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    expect(numeroMeta('+55 11 90000-0033')).toBe('5511900000033');
    await enviarModeloWhatsApp(CONFIG, '+5511900000033', { nome: 'retomar', idioma: 'pt_BR' }, [
      'Ana',
    ]);
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://graph.facebook.com/v21.0/1234567890/messages');
    expect(JSON.parse(init.body as string)).toEqual({
      messaging_product: 'whatsapp',
      to: '5511900000033',
      type: 'template',
      template: {
        name: 'retomar',
        language: { code: 'pt_BR' },
        components: [{ type: 'body', parameters: [{ type: 'text', text: 'Ana' }] }],
      },
    });

    fetch.mockResolvedValue(
      new Response(JSON.stringify({ error: { code: 132001, message: 'x' } }), { status: 404 }),
    );
    await expect(
      enviarModeloWhatsApp(CONFIG, '+5511900000033', { nome: 'x', idioma: 'pt_BR' }, []),
    ).rejects.toThrow('não achou esse modelo');
  });

  it('guarda a conta e o modelo de cada campanha, conferindo os dados', () => {
    const b = abrirBancoNode();
    aplicarMigracoes(b);
    expect(obterCampanhas(b).whatsappApi).toBeNull();
    expect(() => salvarWhatsAppApi(b, { ...CONFIG, numeroId: 'abc' })).toThrow(ErroValidacao);
    salvarWhatsAppApi(b, CONFIG);
    expect(obterCampanhas(b).whatsappApi).toEqual(CONFIG);
    salvarWhatsAppApi(b, null);
    expect(obterCampanhas(b).whatsappApi).toBeNull();

    const base = CAMPANHAS_PADRAO.find((c) => c.id === 'inativos');
    if (!base) throw new Error('sem campanha');
    salvarCampanha(b, { ...base, modeloMeta: { nome: 'retomar_terapia', idioma: 'pt_BR' } });
    expect(obterCampanhas(b).campanhas.find((c) => c.id === 'inativos')?.modeloMeta).toEqual({
      nome: 'retomar_terapia',
      idioma: 'pt_BR',
    });
    expect(() =>
      salvarCampanha(b, { ...base, modeloMeta: { nome: 'Retomar Terapia', idioma: 'pt_BR' } }),
    ).toThrow(ErroValidacao);
  });
});
