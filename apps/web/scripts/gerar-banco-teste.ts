// Gera um minhaclinica.db INVENTADO para o teste de importação (pasta bancos-teste/, fora do git).
import { mkdirSync, rmSync } from 'node:fs';
import { abrirBancoNode } from '@psixia/db/node';
import { bancoLegadoPadrao, escreverBancoLegado } from '@psixia/legacy-fixtures';

const caminho = 'bancos-teste/minhaclinica.db';
mkdirSync('bancos-teste', { recursive: true });
rmSync(caminho, { force: true });
const b = abrirBancoNode(caminho);
escreverBancoLegado(b, bancoLegadoPadrao('v1.0.6.0', 60), 'v1.0.6.0');
b.close();
console.log(`banco de teste em ${caminho}`);

// Casos do app antigo que travavam a ficha (caça de bugs 1): CPF com os dígitos errados, e-mail e
// celular fora do formato, nacionalidade "Brasil", valor negativo e o texto de "Quais substâncias"
// com o botão em "Não faz uso". Pessoas inventadas; o código P000112 é o de um paciente de exemplo.
const casos = 'bancos-teste/legado-casos.db';
rmSync(casos, { force: true });
const c = abrirBancoNode(casos);
escreverBancoLegado(
  c,
  {
    pacientes: [
      {
        id: 'P000112',
        nome: 'Carla Inventada Legado',
        cpf: '123.456.789-00',
        email: 'carla@gmail',
        celular: '98888-7777',
        nacionalidade: 'Brasil',
        status: 'Inativo',
      },
      { id: 'P000113', nome: 'Bruno Inventado Legado', valor: -150, status: 'Ativo' },
    ],
    sessoes: [],
    historico_medico: [
      {
        id: 1,
        id_paciente: 'P000112',
        medicamentos: 'Nenhum (inventado)',
        uso_substancias: 'Cannabis na adolescência, hoje nega uso (inventado)',
        uso_substancias_bool: 0,
      },
    ],
    anamnese: [],
    eventos: [],
    recibos: [],
    profissional_cadastrado: [],
  },
  'v1.0.6.0',
);
c.close();
console.log(`casos do app antigo em ${casos}`);
