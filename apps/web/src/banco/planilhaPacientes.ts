// Cadastrar vários pacientes de uma planilha (CSV), como o "Importar Pacientes" do app antigo
// (§6.11): mesmo cabeçalho, mas com as validações do cadastro, CPF comparado só pelos números e o
// CPF opcional (o antigo exigia e quebrava com CPF só de números).
import { completarZerosCpf, digitos, lerDataBr, lerReais } from '@psixia/core';
import type { Banco } from '@psixia/db';
import { criarPaciente, type DadosPaciente, ErroValidacao } from './pacientes';

export const COLUNAS_MODELO = ['nome', 'data_nascimento', 'cpf', 'email', 'celular', 'valor'];

/** Lê CSV com ";" ou "," e aspas; tira o BOM. */
export function lerCsv(texto: string): string[][] {
  const t = texto.replace(/^﻿/, '');
  const primeira = t.split(/\r?\n/, 1)[0] ?? '';
  const sep =
    (primeira.match(/;/g)?.length ?? 0) >= (primeira.match(/,/g)?.length ?? 0) ? ';' : ',';
  const linhas: string[][] = [];
  let linha: string[] = [];
  let campo = '';
  let aspas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c === '"' && t[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) {
      linha.push(campo);
      campo = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      linha.push(campo);
      linhas.push(linha);
      linha = [];
      campo = '';
    } else campo += c;
  }
  if (campo !== '' || linha.length) {
    linha.push(campo);
    linhas.push(linha);
  }
  // Linhas vazias no fim saem; as do meio ficam, para o número da linha bater com o do Excel.
  while (linhas.length && linhas.at(-1)?.every((c) => c.trim() === '')) linhas.pop();
  return linhas;
}

const normalizar = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/[\s-]+/g, '_');

const SINONIMOS: Record<string, string> = {
  nascimento: 'data_nascimento',
  data_de_nascimento: 'data_nascimento',
  telefone: 'celular',
  e_mail: 'email',
  valor_da_sessao: 'valor',
  // O cabeçalho da planilha de pacientes que o próprio Psixia exporta (exportar.ts).
  'valor_da_sessao_(r$)': 'valor',
};

export type ResultadoPlanilha = {
  importados: number;
  recusados: { linha: number; nome: string; motivo: string }[];
};

export function importarPlanilhaPacientes(banco: Banco, texto: string): ResultadoPlanilha {
  const [cab, ...linhas] = lerCsv(texto);
  if (!cab) throw new Error('A planilha está vazia.');
  const indices = new Map<string, number>();
  cab.forEach((c, i) => {
    const n = normalizar(c);
    indices.set(SINONIMOS[n] ?? n, i);
  });
  if (!indices.has('nome'))
    throw new Error(
      `A planilha precisa de uma coluna "nome". Colunas aceitas: ${COLUNAS_MODELO.join(', ')}.`,
    );
  const ler = (l: string[], col: string) => {
    const i = indices.get(col);
    // Tira o apóstrofo que a planilha do Psixia põe antes de `=`, `+`, `-` e `@` (exportar.ts).
    const v = (i === undefined ? '' : (l[i] ?? '').trim()).replace(/^'(?=[=+\-@])/, '');
    return v === '' ? null : v;
  };

  const cpfs = new Set(
    banco
      .all<{ cpf: string }>(
        'SELECT cpf FROM pacientes WHERE cpf IS NOT NULL AND excluido_em IS NULL',
      )
      .map((p) => digitos(p.cpf)),
  );
  // Sem CPF não há como saber se é o mesmo paciente; a chave é nome + nascimento + celular
  // (iguais, ou ambos vazios). Assim reimportar a própria planilha não duplica ninguém.
  const chave = (nome: string, nasc: string | null, cel: string | null) =>
    [normalizar(nome).replace(/_/g, ' '), nasc ?? '', digitos(cel ?? '')].join('|');
  const chaves = new Set(
    banco
      .all<{
        nome: string;
        nascimento: string | null;
        nascimento_confirmado: number;
        celular: string | null;
      }>(
        'SELECT nome, nascimento, nascimento_confirmado, celular FROM pacientes WHERE excluido_em IS NULL',
      )
      // O nascimento não confirmado (o 01/01/2000 do app antigo) sai vazio na planilha exportada:
      // na chave, conta como vazio também.
      .map((p) =>
        chave(p.nome, Number(p.nascimento_confirmado) === 1 ? p.nascimento : null, p.celular),
      ),
  );
  const r: ResultadoPlanilha = { importados: 0, recusados: [] };
  for (const [i, l] of linhas.entries()) {
    if (l.every((c) => c.trim() === '')) continue;
    const numero = i + 2;
    const nome = ler(l, 'nome') ?? '';
    const recusar = (motivo: string) => {
      r.recusados.push({ linha: numero, nome, motivo });
    };
    const lido = ler(l, 'cpf');
    const cpf = lido && completarZerosCpf(lido);
    if (cpf && cpfs.has(digitos(cpf))) {
      recusar('CPF já cadastrado.');
      continue;
    }
    const nascTexto = ler(l, 'data_nascimento');
    const nascimento = !nascTexto
      ? null
      : /^\d{4}-\d{2}-\d{2}$/.test(nascTexto)
        ? nascTexto
        : lerDataBr(nascTexto);
    if (nascTexto && !nascimento) {
      recusar('Data de nascimento inválida. Use DD/MM/AAAA.');
      continue;
    }
    const valorTexto = ler(l, 'valor');
    const valor = valorTexto ? lerReais(valorTexto) : null;
    if (valorTexto && valor === null) {
      recusar('Valor inválido. Ex.: 150,00');
      continue;
    }
    const celular = ler(l, 'celular');
    const chaveLinha = chave(nome, nascimento, celular);
    if (!cpf && nome && chaves.has(chaveLinha)) {
      recusar('Paciente já cadastrado (mesmo nome, nascimento e celular).');
      continue;
    }
    const dados: DadosPaciente = {
      nome,
      nascimento,
      sexo: null,
      escolaridade: null,
      formacao: null,
      profissao: null,
      nacionalidade: null,
      naturalidade: null,
      cpf,
      email: ler(l, 'email'),
      celular,
      valor_sessao_centavos: valor,
      status: 'ativo',
      contato_nome: null,
      contato_telefone: null,
    };
    try {
      criarPaciente(banco, dados);
      if (cpf) cpfs.add(digitos(cpf));
      chaves.add(chaveLinha);
      r.importados++;
    } catch (e) {
      if (e instanceof ErroValidacao) recusar(Object.values(e.erros).join(' '));
      else throw e;
    }
  }
  return r;
}
