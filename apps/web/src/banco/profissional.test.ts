import { aplicarMigracoes, type Banco } from '@psieasy/db';
import { abrirBancoNode } from '@psieasy/db/node';
import { describe, expect, it } from 'vitest';
import { recibo } from '../documentos/textos';
import type { ErroValidacao } from './pacientes';
import {
  type DadosProfissional,
  obterImagens,
  obterProfissional,
  registrarDocumento,
  removerImagem,
  salvarImagem,
  salvarProfissional,
} from './profissional';

function novo(): Banco {
  const b = abrirBancoNode();
  aplicarMigracoes(b);
  return b;
}

// Profissional INVENTADA.
const PRO: DadosProfissional = {
  nome: ' Joana Conceição Araújo ',
  crp: '06/123456',
  cpf: '529.982.247-25',
  telefone: null,
  email: null,
  cidade: 'São Paulo',
  uf: 'sp',
  cnpj: null,
  nascimento: null,
  logradouro: null,
  numero: null,
  cep: null,
};

describe('dados profissionais e documentos', () => {
  it('guarda CNPJ e CEP só com números e recusa os incompletos', () => {
    const b = novo();
    salvarProfissional(b, {
      ...PRO,
      cnpj: '12.345.678/0001-95',
      cep: '01310-100',
      logradouro: 'Rua Inventada',
      numero: '100',
    });
    expect(obterProfissional(b)).toMatchObject({
      cnpj: '12345678000195',
      cep: '01310100',
      logradouro: 'Rua Inventada',
    });
    expect(() => salvarProfissional(b, { ...PRO, cnpj: '123' })).toThrow('CNPJ');
    expect(() => salvarProfissional(b, { ...PRO, cep: '0131' })).toThrow('CEP');
  });

  it('salva, lê e atualiza o mesmo registro', () => {
    const b = novo();
    expect(obterProfissional(b)).toBeNull();
    salvarProfissional(b, PRO);
    expect(obterProfissional(b)).toMatchObject({
      nome: 'Joana Conceição Araújo',
      cpf: '52998224725',
      uf: 'SP',
      cnpj: null,
      nascimento: null,
      logradouro: null,
      numero: null,
      cep: null,
    });
    salvarProfissional(b, { ...PRO, crp: '06/999999' });
    expect(obterProfissional(b)?.crp).toBe('06/999999');
    expect(b.all('SELECT 1 FROM profissionais')).toHaveLength(1);
  });

  it('exige nome e CRP', () => {
    const b = novo();
    try {
      salvarProfissional(b, { ...PRO, nome: '', crp: ' ' });
      expect.unreachable();
    } catch (e) {
      expect(Object.keys((e as ErroValidacao).erros).sort()).toEqual(['crp', 'nome']);
    }
  });

  it('troca a assinatura e manda a anterior para a lixeira', async () => {
    const b = novo();
    await salvarImagem(b, 'assinatura', { mime: 'image/png', bytes: new Uint8Array([1, 2, 3]) });
    await salvarImagem(b, 'assinatura', { mime: 'image/png', bytes: new Uint8Array([4, 5]) });
    expect([...(obterImagens(b).assinatura?.bytes ?? [])]).toEqual([4, 5]);
    expect(b.all('SELECT 1 FROM arquivos')).toHaveLength(2);
    await expect(
      salvarImagem(b, 'logo', { mime: 'image/gif', bytes: new Uint8Array([1]) }),
    ).rejects.toThrow('PNG ou JPG');
    removerImagem(b, 'assinatura');
    expect(obterImagens(b)).toEqual({});
  });

  it('guarda a foto do profissional à parte da logo e da assinatura', async () => {
    const b = novo();
    await salvarImagem(b, 'logo', { mime: 'image/png', bytes: new Uint8Array([1]) });
    await salvarImagem(b, 'foto', { mime: 'image/jpeg', bytes: new Uint8Array([9, 9]) });
    const imgs = obterImagens(b);
    expect([...(imgs.foto?.bytes ?? [])]).toEqual([9, 9]);
    expect([...(imgs.logo?.bytes ?? [])]).toEqual([1]);
    removerImagem(b, 'foto');
    expect(Object.keys(obterImagens(b))).toEqual(['logo']);
  });

  it('numera os documentos por tipo e por ano e guarda o texto', () => {
    const b = novo();
    b.run(
      "INSERT INTO pacientes (id, criado_em, atualizado_em, codigo, nome, status) VALUES ('p', 'x', 'x', 'P000001', 'Paciente Inventado', 'ativo')",
    );
    const pro = { ...PRO, nome: 'Joana', cpf: null };
    const dados = recibo(
      pro,
      { nome: 'Paciente Inventado', cpf: null },
      [{ data: '2026-10-14', hora_inicio: null, duracao_min: 50, valor_centavos: 15000 }],
      '2026-10-21',
    );
    const em = new Date('2026-10-21T12:00:00Z');
    expect(registrarDocumento(b, 'p', dados, em)).toBe('2026-0001');
    expect(registrarDocumento(b, 'p', dados, em)).toBe('2026-0002');
    expect(registrarDocumento(b, 'p', { ...dados, tipo: 'declaracao' }, em)).toBe('2026-0001');
    expect(registrarDocumento(b, 'p', dados, new Date('2027-01-02T12:00:00Z'))).toBe('2027-0001');
    const salvo = b.all<{ dados: string }>('SELECT dados FROM documentos_emitidos LIMIT 1')[0];
    expect(JSON.parse(salvo?.dados ?? '{}').texto).toContain('R$ 150,00');
  });
});
