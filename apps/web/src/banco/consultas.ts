// Consultas do app ao banco local. Recebem o `Banco` (contrato mínimo de packages/db), então rodam
// iguais no Web Worker do navegador e nos testes em Node.
import type { Presenca } from '@psieasy/core';
import { type Banco, emTransacao, inserir, schema, uuidv7 } from '@psieasy/db';

export type StatusPaciente = 'ativo' | 'inativo' | 'alta';

export type SessaoResumo = {
  id: string;
  data: string | null;
  hora_inicio: string | null;
  presenca: Presenca | null;
  paga: boolean | null;
  valor_centavos: number | null;
};

export type PacienteLista = {
  id: string;
  codigo: string;
  nome: string;
  cpf: string | null;
  status: StatusPaciente;
  /** Só quando confirmado: o 01/01/2000 padrão do app antigo nunca vira aniversário. */
  nascimento: string | null;
  alertas: { medicacao: boolean; deficiencia: boolean; doencaCronica: boolean };
  sessoes: SessaoResumo[];
};

/** Perguntas sim/não do histórico que viram alerta na lista (as mesmas do app antigo). */
const ALERTAS = {
  toma_medicacao: 'medicacao',
  deficiente: 'deficiencia',
  doencas_cronicas: 'doencaCronica',
} as const;

const bool = (v: unknown) => (v === null || v === undefined ? null : Number(v) === 1);

export function listarPacientes(banco: Banco): PacienteLista[] {
  const pacientes = banco.all<{
    id: string;
    codigo: string;
    nome: string;
    cpf: string | null;
    status: StatusPaciente;
    nascimento: string | null;
    nascimento_confirmado: number;
  }>(
    `SELECT id, codigo, nome, cpf, status, nascimento, nascimento_confirmado
       FROM pacientes WHERE excluido_em IS NULL`,
  );
  const sessoes = banco.all<{
    id: string;
    paciente_id: string;
    data: string | null;
    hora_inicio: string | null;
    presenca: Presenca | null;
    paga: number | null;
    valor_centavos: number | null;
  }>(
    `SELECT id, paciente_id, data, hora_inicio, presenca, paga, valor_centavos
       FROM sessoes WHERE excluido_em IS NULL ORDER BY data, hora_inicio`,
  );
  const alertas = banco.all<{ paciente_id: string; chave: keyof typeof ALERTAS }>(
    `SELECT DISTINCT r.paciente_id, c.chave_legado AS chave
       FROM respostas_formulario r
       JOIN modelos_formulario m ON m.id = r.modelo_id AND m.tipo = 'historico'
       JOIN valores_resposta v ON v.resposta_id = r.id AND v.excluido_em IS NULL
       JOIN campos_formulario c ON c.id = v.campo_id
      WHERE r.excluido_em IS NULL AND v.valor_bool = 1
        AND c.chave_legado IN (${Object.keys(ALERTAS)
          .map((k) => `'${k}'`)
          .join(', ')})`,
  );

  const porPaciente = new Map<string, PacienteLista>();
  for (const p of pacientes) {
    porPaciente.set(p.id, {
      id: p.id,
      codigo: p.codigo,
      nome: p.nome,
      cpf: p.cpf,
      status: p.status,
      nascimento: Number(p.nascimento_confirmado) === 1 ? p.nascimento : null,
      alertas: { medicacao: false, deficiencia: false, doencaCronica: false },
      sessoes: [],
    });
  }
  for (const s of sessoes) {
    porPaciente.get(s.paciente_id)?.sessoes.push({
      id: s.id,
      data: s.data,
      hora_inicio: s.hora_inicio,
      presenca: s.presenca,
      paga: bool(s.paga),
      valor_centavos: s.valor_centavos === null ? null : Number(s.valor_centavos),
    });
  }
  for (const a of alertas) {
    const p = porPaciente.get(a.paciente_id);
    if (p) p.alertas[ALERTAS[a.chave]] = true;
  }
  return [...porPaciente.values()];
}

export type PacienteExemplo = {
  codigo: string;
  nome: string;
  status: StatusPaciente;
  nascimento: string | null;
  sessoes: Omit<SessaoResumo, 'id'>[];
};

/** Grava pacientes INVENTADOS, para experimentar o app sem dado real. */
export function gravarExemplo(banco: Banco, pacientes: readonly PacienteExemplo[]): void {
  const agora = new Date().toISOString();
  const controle = () => ({ id: uuidv7(), criado_em: agora, atualizado_em: agora });
  emTransacao(banco, () => {
    for (const p of pacientes) {
      const paciente = controle();
      inserir(banco, schema.pacientes, {
        ...paciente,
        codigo: p.codigo,
        nome: p.nome,
        status: p.status,
        nascimento: p.nascimento,
        nascimento_confirmado: p.nascimento !== null,
        cadastrado_em: agora.slice(0, 10),
      });
      for (const s of p.sessoes) {
        inserir(banco, schema.sessoes, {
          ...controle(),
          paciente_id: paciente.id,
          data: s.data,
          hora_inicio: s.hora_inicio,
          duracao_min: 50,
          presenca: s.presenca,
          paga: s.paga,
          valor_centavos: s.valor_centavos,
        });
      }
    }
  });
}

/** Banco sem nenhum paciente (nem na lixeira): é a hora de oferecer a importação. */
export function bancoVazio(banco: Banco): boolean {
  return banco.all('SELECT 1 FROM pacientes LIMIT 1').length === 0;
}
