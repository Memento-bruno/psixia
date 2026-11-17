// Consultas do app ao banco local. Recebem o `Banco` (contrato mínimo de packages/db), então rodam
// iguais no Web Worker do navegador e nos testes em Node.
import { hojeLocal, type Presenca } from '@psixia/core';
import { type Banco, emTransacao, inserir, schema, uuidv7 } from '@psixia/db';
import { type ParcelaResumo, todasAsParcelas } from './pacotes';

export type StatusPaciente = 'ativo' | 'inativo' | 'alta';

export type SessaoResumo = {
  id: string;
  data: string | null;
  hora_inicio: string | null;
  /** Para a agenda; sem ela, a sessão dura 50 minutos. */
  duracao_min?: number | null;
  presenca: Presenca | null;
  paga: boolean | null;
  valor_centavos: number | null;
  /** Tipo e convênio só desta sessão; vazio = o do paciente (custo de aquisição). */
  tipo?: string | null;
  convenio_id?: string | null;
  /** Sessão por vídeo, o link da chamada e quem recebe o convite (vazios na sessão presencial). */
  online?: boolean;
  link_reuniao?: string | null;
  convite_email?: string | null;
  /** Grupo F (06/11): quando o paciente confirmou a sessão a marcar (vazio = não confirmou). */
  confirmada_em?: string | null;
  /** Grupo fiscal: o dia em que o dinheiro entrou, o lançamento no Receita Saúde e o pacote. */
  pago_em?: string | null;
  receita_saude_em?: string | null;
  pacote_id?: string | null;
  /** A NFS-e emitida para este pagamento: o número e o dia em que marcou (vazios = falta emitir). */
  nfse_numero?: string | null;
  nfse_em?: string | null;
};

export type PacienteLista = {
  id: string;
  codigo: string;
  nome: string;
  cpf: string | null;
  status: StatusPaciente;
  /** Tipo de paciente (`null` = Particular) e o convênio ou a plataforma, para o custo de aquisição. */
  tipo?: string | null;
  convenio_id?: string | null;
  /** Para as campanhas: o celular normalizado (`+5511999999999`) e o e-mail. */
  celular?: string | null;
  email?: string | null;
  /** Só quando confirmado: o 01/01/2000 padrão do app antigo nunca vira aniversário. */
  nascimento: string | null;
  /** Campos marcados como alerta que estão preenchidos (ou "sim"), na ordem dos formulários. */
  alertas: AlertaPaciente[];
  sessoes: SessaoResumo[];
  /** Quem paga, quando não é o paciente (vai no recibo do Receita Saúde). */
  pagador_nome?: string | null;
  pagador_cpf?: string | null;
  /** As parcelas dos pacotes do paciente: o dinheiro das sessões que consomem pacote. */
  parcelas?: ParcelaResumo[];
};

export type AlertaPaciente = {
  campoId: string;
  /** Na lista de pacientes (ex.: "Med."). */
  curto: string;
  /** No topo da ficha (ex.: "Toma medicação"). */
  rotulo: string;
  /** O que a psicóloga marcou como alerta (no app antigo, um emoji); vira ícone na tela. */
  alerta: string;
};

/** Os três alertas do app antigo guardam o ícone; na lista aparecem com o texto curto de sempre. */
const CURTO_LEGADO: Record<string, string> = { '💊': 'Med.', '♿': 'PcD', '❤️‍🩹': 'Crôn.' };
export const textoCurtoAlerta = (alerta: string) => CURTO_LEGADO[alerta] ?? alerta;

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
    tipo: string | null;
    convenio_id: string | null;
    celular_e164: string | null;
    email: string | null;
    pagador_nome: string | null;
    pagador_cpf: string | null;
  }>(
    `SELECT id, codigo, nome, cpf, status, nascimento, nascimento_confirmado, tipo, convenio_id,
            celular_e164, email, pagador_nome, pagador_cpf
       FROM pacientes WHERE excluido_em IS NULL`,
  );
  const sessoes = banco.all<{
    id: string;
    paciente_id: string;
    data: string | null;
    hora_inicio: string | null;
    duracao_min: number | null;
    presenca: Presenca | null;
    paga: number | null;
    valor_centavos: number | null;
    tipo: string | null;
    convenio_id: string | null;
    online: number | null;
    link_reuniao: string | null;
    convite_email: string | null;
    confirmada_em: string | null;
    pago_em: string | null;
    receita_saude_em: string | null;
    pacote_id: string | null;
    nfse_numero: string | null;
    nfse_em: string | null;
  }>(
    `SELECT id, paciente_id, data, hora_inicio, duracao_min, presenca, paga, valor_centavos,
            tipo, convenio_id, online, link_reuniao, convite_email, pago_em, receita_saude_em,
            pacote_id, confirmada_em, nfse_numero, nfse_em
       FROM sessoes WHERE excluido_em IS NULL ORDER BY data, hora_inicio`,
  );
  // Só a resposta mais recente de cada paciente em cada formulário (o app antigo podia ter mais de
  // uma). Sim/não vale quando é "sim"; os outros tipos, quando estão preenchidos.
  const alertas = banco.all<{
    paciente_id: string;
    campo_id: string;
    alerta: string;
    rotulo: string;
  }>(
    `WITH atuais AS (
       SELECT id, paciente_id, modelo_id FROM (
         SELECT id, paciente_id, modelo_id, row_number() OVER (
                  PARTITION BY paciente_id, modelo_id ORDER BY atualizado_em DESC, preenchido_em DESC
                ) AS n
           FROM respostas_formulario WHERE excluido_em IS NULL)
        WHERE n = 1)
     SELECT r.paciente_id, c.id AS campo_id, c.alerta, c.rotulo
       FROM atuais r
       JOIN modelos_formulario m ON m.id = r.modelo_id AND m.excluido_em IS NULL
            AND m.arquivado_em IS NULL
       JOIN valores_resposta v ON v.resposta_id = r.id AND v.excluido_em IS NULL
       JOIN campos_formulario c ON c.id = v.campo_id AND c.alerta IS NOT NULL
            AND c.excluido_em IS NULL AND c.arquivado_em IS NULL
       LEFT JOIN secoes_formulario s ON s.id = c.secao_id
      WHERE (s.id IS NULL OR s.arquivado_em IS NULL)
        AND CASE WHEN c.tipo IN ('sim_nao', 'sim_nao_detalhe') THEN v.valor_bool = 1
                 ELSE coalesce(trim(v.valor_texto), '') <> '' OR v.valor_numero IS NOT NULL
                      OR v.valor_data IS NOT NULL OR coalesce(v.valor_json, '[]') <> '[]' END
      ORDER BY m.criado_em, s.ordem, c.ordem`,
  );

  const porPaciente = new Map<string, PacienteLista>();
  for (const p of pacientes) {
    porPaciente.set(p.id, {
      id: p.id,
      codigo: p.codigo,
      nome: p.nome,
      cpf: p.cpf,
      status: p.status,
      tipo: p.tipo,
      convenio_id: p.convenio_id,
      celular: p.celular_e164,
      email: p.email,
      nascimento: Number(p.nascimento_confirmado) === 1 ? p.nascimento : null,
      alertas: [],
      sessoes: [],
      ...(p.pagador_nome ? { pagador_nome: p.pagador_nome } : {}),
      ...(p.pagador_cpf ? { pagador_cpf: p.pagador_cpf } : {}),
    });
  }
  for (const s of sessoes) {
    porPaciente.get(s.paciente_id)?.sessoes.push({
      id: s.id,
      data: s.data,
      hora_inicio: s.hora_inicio,
      duracao_min: s.duracao_min === null ? null : Number(s.duracao_min),
      presenca: s.presenca,
      paga: bool(s.paga),
      valor_centavos: s.valor_centavos === null ? null : Number(s.valor_centavos),
      tipo: s.tipo,
      convenio_id: s.convenio_id,
      ...(Number(s.online) === 1
        ? { online: true, link_reuniao: s.link_reuniao, convite_email: s.convite_email }
        : {}),
      ...(s.confirmada_em ? { confirmada_em: s.confirmada_em } : {}),
      ...(s.pago_em ? { pago_em: s.pago_em } : {}),
      ...(s.receita_saude_em ? { receita_saude_em: s.receita_saude_em } : {}),
      ...(s.pacote_id ? { pacote_id: s.pacote_id } : {}),
      ...(s.nfse_numero ? { nfse_numero: s.nfse_numero, nfse_em: s.nfse_em } : {}),
    });
  }
  for (const x of todasAsParcelas(banco)) {
    const p = porPaciente.get(x.paciente_id);
    if (!p) continue;
    if (p.parcelas) p.parcelas.push(x);
    else p.parcelas = [x];
  }
  for (const a of alertas) {
    const p = porPaciente.get(a.paciente_id);
    if (p && !p.alertas.some((x) => x.campoId === a.campo_id))
      p.alertas.push({
        campoId: a.campo_id,
        curto: textoCurtoAlerta(a.alerta),
        rotulo: a.rotulo,
        alerta: a.alerta,
      });
  }
  return [...porPaciente.values()];
}

export type PacienteExemplo = {
  codigo: string;
  nome: string;
  status: StatusPaciente;
  nascimento: string | null;
  /** Celular já normalizado (`+5511…`) e e-mail, ambos inventados. */
  celular?: string;
  email?: string;
  sessoes: Omit<SessaoResumo, 'id'>[];
};

/** Grava pacientes INVENTADOS, para experimentar o app sem dado real. */
export function gravarExemplo(banco: Banco, pacientes: readonly PacienteExemplo[]): void {
  const data = new Date();
  const agora = data.toISOString();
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
        cadastrado_em: hojeLocal(data),
        celular: p.celular ?? null,
        celular_e164: p.celular ?? null,
        email: p.email ?? null,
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
