// Sessões: criar, editar, lixeira e marcar pagamento/presença em lote.
import { emailValido, hojeLocal, type Presenca } from '@psixia/core';
import { type Banco, emTransacao, inserir, schema, uuidv7 } from '@psixia/db';
import { conferirTipoDoPaciente } from './convenios';
import { ErroValidacao } from './pacientes';
import { revincularPacotes, revincularPacotesDasSessoes } from './pacotes';

export type DadosSessao = {
  data: string;
  /** `HH:MM`. */
  hora_inicio: string | null;
  duracao_min: number | null;
  /** Vazio até a psicóloga marcar (o app antigo começava em "Faltou"). */
  presenca: Presenca | null;
  paga: boolean | null;
  valor_centavos: number | null;
  objetivo: string | null;
  evolucao: string | null;
  observacoes: string | null;
  /**
   * Tipo e convênio/plataforma só desta sessão. `null` = o do paciente. `undefined` = sessão nova
   * pega o do paciente; editar não mexe.
   */
  tipo?: string | null;
  convenio_id?: string | null;
  /**
   * Sessão por vídeo (pedido do Bruno, 2026-10-29). Sem estes campos, a edição não mexe neles.
   * `convite_email`: quem recebe o convite do Google Agenda com o link do Meet.
   */
  online?: boolean;
  link_reuniao?: string | null;
  convite_email?: string | null;
  /** A transcrição automática da sessão (Transcricao.tsx). Sem o campo, a edição não mexe nela. */
  transcricao?: string | null;
  /**
   * O dia em que o dinheiro entrou (`AAAA-MM-DD`). Sem o campo, marcar paga põe hoje e desmarcar
   * apaga; com o campo, vale o que veio (grupo fiscal, 06/11).
   */
  pago_em?: string | null;
};

export type SessaoCompleta = Omit<DadosSessao, 'data'> & {
  id: string;
  paciente_id: string;
  /** Pode faltar em sessões vindas do app antigo com data ilegível. */
  data: string | null;
  /** Quando o recibo deste pagamento foi lançado no Receita Saúde. */
  receita_saude_em?: string | null;
  /** O pacote que esta sessão consome (o dinheiro dela está nas parcelas). */
  pacote_id?: string | null;
};

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

function conferir(d: DadosSessao): DadosSessao {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.data)) throw new Error('Escolha a data da sessão.');
  if (d.hora_inicio && !HORA.test(d.hora_inicio)) throw new Error('Hora inválida.');
  if (d.valor_centavos !== null && d.valor_centavos < 0) throw new Error('Valor inválido.');
  if (d.pago_em && !/^\d{4}-\d{2}-\d{2}$/.test(d.pago_em))
    throw new Error('Data do pagamento inválida.');
  const t = (s: string | null) => (s?.trim() ? s : null);
  const r = {
    ...d,
    objetivo: t(d.objetivo),
    evolucao: t(d.evolucao),
    observacoes: t(d.observacoes),
    ...(d.transcricao === undefined ? {} : { transcricao: t(d.transcricao) }),
  };
  if (d.online === undefined) return r;
  const link = d.online ? d.link_reuniao?.trim() || null : null;
  if (link && !/^https:\/\/\S+$/.test(link))
    throw new Error('O link da reunião precisa começar com https://');
  const email = d.online ? d.convite_email?.trim() || null : null;
  if (email && !emailValido(email)) throw new Error('E-mail do convite inválido.');
  return { ...r, online: d.online, link_reuniao: link, convite_email: email };
}

export function criarSessao(
  banco: Banco,
  pacienteId: string,
  dados: DadosSessao,
  agora = new Date(),
  /** Id fixo (reserva da agenda pública: dois aparelhos criam a mesma sessão, sem duplicar). */
  idFixo?: string,
) {
  const d = conferir(dados);
  const iso = agora.toISOString();
  const id = idFixo ?? uuidv7();
  // Sem escolha na tela, a sessão nasce com o tipo e o convênio que o paciente tem hoje: mudar o
  // paciente depois não reescreve as sessões que já aconteceram.
  const doPaciente = banco.all<{ tipo: string | null; convenio_id: string | null }>(
    'SELECT tipo, convenio_id FROM pacientes WHERE id = ?',
    [pacienteId],
  )[0];
  // Particular também é gravado ('particular', não vazio): sem isso, a sessão seguiria o paciente
  // quando ele passasse a Convênio. Sessão futura sem tipo no paciente segue o paciente até lá.
  const origem =
    d.tipo === undefined
      ? {
          tipo: doPaciente?.tipo || (d.data > hojeLocal(agora) ? null : 'particular'),
          convenio_id: doPaciente?.convenio_id ?? null,
        }
      : conferirTipoDoPaciente(banco, d.tipo, d.convenio_id ?? null);
  inserir(banco, schema.sessoes, {
    id,
    criado_em: iso,
    atualizado_em: iso,
    paciente_id: pacienteId,
    ...d,
    pago_em: d.paga ? (d.pago_em ?? hojeLocal(agora)) : null,
    ...origem,
  });
  revincularPacotes(banco, pacienteId, agora);
  return id;
}

export function editarSessao(banco: Banco, id: string, dados: DadosSessao, agora = new Date()) {
  const d = conferir(dados);
  banco.run(
    `UPDATE sessoes SET data = ?, hora_inicio = ?, duracao_min = ?, presenca = ?, paga = ?,
       valor_centavos = ?, objetivo = ?, evolucao = ?, observacoes = ?, atualizado_em = ?
     WHERE id = ? AND excluido_em IS NULL`,
    [
      d.data,
      d.hora_inicio,
      d.duracao_min,
      d.presenca,
      d.paga === null ? null : d.paga ? 1 : 0,
      d.valor_centavos,
      d.objetivo,
      d.evolucao,
      d.observacoes,
      agora.toISOString(),
      id,
    ],
  );
  // A data do pagamento: a que veio da tela; sem ela, hoje ao marcar paga (se ainda não tinha).
  banco.run(
    `UPDATE sessoes SET pago_em = CASE WHEN paga = 1 THEN coalesce(?, pago_em, ?) ELSE NULL END
     WHERE id = ? AND excluido_em IS NULL`,
    [d.pago_em ?? null, hojeLocal(agora), id],
  );
  if (d.tipo !== undefined) {
    const o = conferirTipoDoPaciente(banco, d.tipo, d.convenio_id ?? null);
    banco.run('UPDATE sessoes SET tipo = ?, convenio_id = ? WHERE id = ?', [
      o.tipo,
      o.convenio_id,
      id,
    ]);
  }
  if (d.transcricao !== undefined)
    banco.run('UPDATE sessoes SET transcricao = ? WHERE id = ? AND excluido_em IS NULL', [
      d.transcricao,
      id,
    ]);
  if (d.online !== undefined)
    banco.run(
      `UPDATE sessoes SET online = ?, link_reuniao = ?, convite_email = ?
       WHERE id = ? AND excluido_em IS NULL`,
      [d.online ? 1 : 0, d.link_reuniao ?? null, d.convite_email ?? null, id],
    );
  revincularPacotesDasSessoes(banco, [id], agora);
}

/**
 * Guarda o link do Meet que o Google Agenda criou para cada sessão online. Só a sessão que ainda é
 * online e está sem link (ou com outro) muda, para não mexer à toa no que sincroniza.
 */
export function guardarLinksReuniao(
  banco: Banco,
  links: readonly { sessaoId: string; link: string }[],
  agora = new Date(),
): number {
  const iso = agora.toISOString();
  let mudou = 0;
  emTransacao(banco, () => {
    for (const { sessaoId, link } of links) {
      // Mesma regra do link colado à mão (conferir): só https, que é o que a tela abre.
      if (!/^https:\/\/\S+$/.test(link)) continue;
      const [r] = banco.all<{ link_reuniao: string | null }>(
        'SELECT link_reuniao FROM sessoes WHERE id = ? AND online = 1 AND excluido_em IS NULL',
        [sessaoId],
      );
      if (!r || r.link_reuniao === link) continue;
      banco.run('UPDATE sessoes SET link_reuniao = ?, atualizado_em = ? WHERE id = ?', [
        link,
        iso,
        sessaoId,
      ]);
      mudou++;
    }
  });
  return mudou;
}

/** Lixeira: a sessão some das telas e das contas, mas não é apagada. */
export function arquivarSessoes(banco: Banco, ids: readonly string[], agora = new Date()) {
  const iso = agora.toISOString();
  emTransacao(banco, () => {
    for (const id of ids) {
      banco.run('UPDATE sessoes SET excluido_em = ?, atualizado_em = ? WHERE id = ?', [
        iso,
        iso,
        id,
      ]);
    }
    // A vaga no pacote volta para a próxima sessão.
    revincularPacotesDasSessoes(banco, ids, agora);
  });
}

/**
 * Marca várias sessões como pagas (ou não pagas) de uma vez. Paga ganha a data do pagamento
 * (`pagoEm`, ou hoje), sem trocar a que já tinha; não paga perde a data.
 */
export function marcarPagas(
  banco: Banco,
  ids: readonly string[],
  paga: boolean,
  agora = new Date(),
  pagoEm?: string | null,
) {
  if (pagoEm && !/^\d{4}-\d{2}-\d{2}$/.test(pagoEm)) throw new Error('Data do pagamento inválida.');
  const iso = agora.toISOString();
  const dia = pagoEm || hojeLocal(agora);
  emTransacao(banco, () => {
    for (const id of ids) {
      banco.run(
        `UPDATE sessoes SET paga = ?, pago_em = CASE WHEN ? = 1 THEN coalesce(?, pago_em, ?) END,
           atualizado_em = ?
         WHERE id = ? AND excluido_em IS NULL`,
        [paga ? 1 : 0, paga ? 1 : 0, pagoEm || null, dia, iso, id],
      );
    }
  });
}

/** Marca a presença de várias sessões de uma vez (`null` volta para "a marcar"). */
export function marcarPresenca(
  banco: Banco,
  ids: readonly string[],
  presenca: Presenca | null,
  agora = new Date(),
) {
  const iso = agora.toISOString();
  emTransacao(banco, () => {
    for (const id of ids) {
      banco.run(
        'UPDATE sessoes SET presenca = ?, atualizado_em = ? WHERE id = ? AND excluido_em IS NULL',
        [presenca, iso, id],
      );
    }
    // Falta justificada não consome o pacote.
    revincularPacotesDasSessoes(banco, ids, agora);
  });
}

/**
 * Grupo F (06/11): o paciente confirmou (ou desfez a confirmação de) uma sessão a marcar. Só vale
 * para sessão sem presença: depois do dia, o que conta é se veio.
 */
export function marcarConfirmada(
  banco: Banco,
  ids: readonly string[],
  confirmada: boolean,
  agora = new Date(),
) {
  const iso = agora.toISOString();
  emTransacao(banco, () => {
    for (const id of ids) {
      banco.run(
        `UPDATE sessoes SET confirmada_em = ?, atualizado_em = ?
          WHERE id = ? AND excluido_em IS NULL AND presenca IS NULL`,
        [confirmada ? iso : null, iso, id],
      );
    }
  });
}

/**
 * Muda o dia e a hora de uma sessão arrastada na Agenda (pedido do Bruno, 02/11). Só o horário:
 * o resto da sessão fica como está. A cópia automática leva o novo horário ao Google e ao Outlook.
 */
export function moverSessao(
  banco: Banco,
  id: string,
  data: string,
  hora: string,
  agora = new Date(),
) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new Error('Escolha a data da sessão.');
  if (!HORA.test(hora)) throw new Error('Hora inválida.');
  banco.run(
    'UPDATE sessoes SET data = ?, hora_inicio = ?, atualizado_em = ? WHERE id = ? AND excluido_em IS NULL',
    [data, hora, agora.toISOString(), id],
  );
  revincularPacotesDasSessoes(banco, [id], agora);
}

/** Valor de uma ou mais sessões (o financeiro do paciente edita na própria linha). */
export function definirValor(
  banco: Banco,
  ids: readonly string[],
  centavos: number | null,
  agora = new Date(),
) {
  if (centavos !== null && (!Number.isInteger(centavos) || centavos < 0))
    throw new ErroValidacao({ valor_centavos: 'Valor inválido.' });
  const iso = agora.toISOString();
  emTransacao(banco, () => {
    for (const id of ids) {
      banco.run(
        'UPDATE sessoes SET valor_centavos = ?, atualizado_em = ? WHERE id = ? AND excluido_em IS NULL',
        [centavos, iso, id],
      );
    }
  });
}
