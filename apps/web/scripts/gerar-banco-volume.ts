// Gera um minhaclinica.db INVENTADO com cara de consultório de verdade, no tamanho do banco real
// (750 pacientes, perto de 3 mil sessões em 3 anos), para conferir o painel do redesign: ritmo
// semanal ou quinzenal, pacientes que ficam meses e outros que vêm poucas vezes, férias em
// dezembro e janeiro, faltas, sessões em aberto, aumento do valor a cada ano. Nenhum dado real.
// Uso: npx tsx scripts/gerar-banco-volume.ts [AAAA-MM-DD de hoje]
import { mkdirSync, rmSync } from 'node:fs';
import { abrirBancoNode } from '@psieasy/db/node';
import { type BancoLegado, escreverBancoLegado, type Linha } from '@psieasy/legacy-fixtures';

const hoje = process.argv[2] ?? new Date().toISOString().slice(0, 10);
let semente = 20261023;
const sorte = () => {
  semente = (semente * 1103515245 + 12345) % 2 ** 31;
  return semente / 2 ** 31;
};
const um = <T>(xs: readonly T[]): T => xs[Math.floor(sorte() * xs.length)] as T;

const NOMES = [
  'Ana',
  'Bruna',
  'Carla',
  'Daniela',
  'Elisa',
  'Fernanda',
  'Gabriela',
  'Helena',
  'Isabela',
  'Juliana',
  'Larissa',
  'Mariana',
  'Natália',
  'Paula',
  'Renata',
  'Sofia',
  'Tatiana',
  'Vanessa',
  'André',
  'Bruno',
  'Carlos',
  'Diego',
  'Eduardo',
  'Felipe',
  'Gustavo',
  'Henrique',
  'Igor',
  'João',
  'Lucas',
  'Marcos',
  'Pedro',
  'Rafael',
  'Thiago',
  'Vinícius',
];
const SOBRENOMES = [
  'Almeida',
  'Barbosa',
  'Cardoso',
  'Duarte',
  'Esteves',
  'Ferraz',
  'Gomes',
  'Lima',
  'Machado',
  'Nogueira',
  'Oliveira',
  'Pereira',
  'Queiroz',
  'Ribeiro',
  'Santos',
  'Teixeira',
  'Vieira',
  'Xavier',
];
const QUEIXAS = [
  'ansiedade',
  'trabalho',
  'sono',
  'relacionamento',
  'autoestima',
  'família',
  'luto',
  'estresse',
  'insônia',
  'separação',
  'carreira',
  'pânico',
  'filhos',
  'culpa',
  'medo',
  'irritabilidade',
  'tristeza',
  'mudança',
];

const dia = (d: Date) => d.toISOString().slice(0, 10);
const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const somar = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return dia(d);
};
const valorDoAno = (ano: number) => (ano <= 2024 ? 150 : ano === 2025 ? 170 : 180);

const pacientes: Linha[] = [];
const sessoes: Linha[] = [];
let idSessao = 1;
const inicioHistorico = `${Number(hoje.slice(0, 4)) - 2}-01-02`;
const diasDeHistorico = Math.round((Date.parse(hoje) - Date.parse(inicioHistorico)) / 86_400_000);

for (let i = 0; i < 750; i++) {
  const codigo = `P${String(i + 1).padStart(6, '0')}`;
  // 20% ficam meses em terapia; o resto vem poucas vezes (como no banco real).
  const longo = sorte() < 0.2;
  const ritmo = longo ? um([7, 7, 7, 14]) : um([7, 14]);
  const vezes = longo ? 8 + Math.floor(sorte() * 50) : 1 + Math.floor(sorte() * 3);
  const inicio = somar(inicioHistorico, Math.floor(sorte() * diasDeHistorico));
  const hora = `${String(um([8, 9, 10, 11, 14, 15, 16, 17, 18, 19, 20])).padStart(2, '0')}:00`;
  const nasc = `${1955 + Math.floor(sorte() * 50)}-${String(1 + Math.floor(sorte() * 12)).padStart(2, '0')}-${String(1 + Math.floor(sorte() * 28)).padStart(2, '0')}`;
  let d = inicio;
  let ultima = inicio;
  let feitas = 0;
  // Quem está perto de parar começa a faltar.
  const vaiSumir = longo && sorte() < 0.25;
  while (feitas < vezes && d <= hoje) {
    const mes = Number(d.slice(5, 7));
    const ferias =
      (mes === 12 && Number(d.slice(8, 10)) > 18) || (mes === 1 && Number(d.slice(8, 10)) < 15);
    if (!ferias || sorte() < 0.2) {
      const ano = Number(d.slice(0, 4));
      const fim = feitas >= vezes - 3 && vaiSumir;
      const faltou = sorte() < (fim ? 0.45 : 0.1);
      const recente = Date.parse(hoje) - Date.parse(d) < 50 * 86_400_000;
      sessoes.push({
        id: idSessao++,
        paciente_id: codigo,
        data: br(d),
        hora,
        objetivo: null,
        descricao: `Sessão sobre ${um(QUEIXAS)} e ${um(QUEIXAS)}.`,
        observacoes: null,
        paga: recente && sorte() < 0.35 ? 0 : sorte() < 0.03 ? 0 : 1,
        valor: valorDoAno(ano) + (sorte() < 0.1 ? -30 : 0),
        presenca: faltou ? 0 : 1,
      });
      ultima = d;
      feitas++;
    }
    d = somar(d, ritmo + (sorte() < 0.15 ? 7 : 0));
  }
  const parou = Date.parse(hoje) - Date.parse(ultima) > 90 * 86_400_000;
  pacientes.push({
    id: codigo,
    // Nome único: o índice escolhe a combinação, sem repetir entre os 750.
    nome: `${NOMES[i % NOMES.length]} ${SOBRENOMES[Math.floor(i / NOMES.length) % SOBRENOMES.length]} ${SOBRENOMES[(Math.floor(i / (NOMES.length * SOBRENOMES.length)) + 3) % SOBRENOMES.length]}`,
    data_nascimento: br(nasc),
    idade: null,
    sexo: um(['Feminino', 'Masculino']),
    escolaridade: null,
    profissao: null,
    nacionalidade: 'Brasileira',
    naturalidade: null,
    cpf: null,
    email: null,
    celular: null,
    contato_emergencia: null,
    valor: valorDoAno(Number(hoje.slice(0, 4))),
    data_cadastro: br(inicio),
    data_primeira_sessao: br(inicio),
    data_ultima_sessao: br(ultima),
    formacao: null,
    nome_contato_emergencia: null,
    status: parou ? um(['Inativo', 'Inativo', 'Recebeu Alta']) : 'Ativo',
  });
}

const banco: BancoLegado = {
  pacientes,
  sessoes,
  historico_medico: [],
  anamnese: [],
  eventos: [],
  recibos: [],
  profissional_cadastrado: [],
};
const caminho = 'bancos-teste/volume.db';
mkdirSync('bancos-teste', { recursive: true });
rmSync(caminho, { force: true });
const b = abrirBancoNode(caminho);
escreverBancoLegado(b, banco, 'v1.0.6.0');
b.close();
console.log(`${pacientes.length} pacientes, ${sessoes.length} sessões em ${caminho}`);
