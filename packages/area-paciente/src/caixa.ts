// A conversa da página do paciente com a caixa de passagem da agenda (ADR 0029). Só fala com a
// própria origem (/api/paciente/*), com o cookie da sessão da área. Tudo o que sai daqui vai selado:
// para a chave do pedido (PSIXIA-R1, igual ao 0026) ou, a chave dele, para a caixa da agenda
// (PSIXIA-K1). O que chega (PSIXIA-P1) só abre com a chave dele, que mora no Drive/OneDrive dele.
import { type ConviteLink, ErroEnvelope, lerCarta } from '@psixia/core';
import {
  abrirParaPaciente,
  PacoteInvalido,
  selarChaveParaAgenda,
  selarResposta,
} from '@psixia/crypto/envelope';
import {
  adicionarPsicologa,
  aplicarCarta,
  type CofrePaciente,
  chaveEnviada,
  precisaMandarChave,
} from './cofre';

/** As agendas que uma chamada à caixa aceita (o mesmo teto do servidor). */
export const AGENDAS_POR_CHAMADA = 10;

export type CaixaDaAgenda =
  | { existe: false }
  | {
      existe: true;
      nome: string;
      titulo: string;
      chaveCaixa: string;
      envelopes: { id: string; envelope: string }[];
    };

export class ErroCaixa extends Error {
  constructor(
    readonly codigo: string,
    mensagem: string,
    readonly status: number,
  ) {
    super(mensagem);
    this.name = 'ErroCaixa';
  }
  /** A sessão da área venceu (30 min): a página pede para entrar de novo. */
  get precisaEntrar() {
    return this.status === 401;
  }
}

type Buscar = typeof fetch;

async function postar<T>(buscar: Buscar, caminho: string, corpo: unknown): Promise<T> {
  let r: Response;
  try {
    r = await buscar(`/api/paciente/${caminho}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
    });
  } catch {
    throw new ErroCaixa('rede', 'Sem internet agora. Tente de novo em instantes.', 0);
  }
  const j = (await r.json().catch(() => ({}))) as { erro?: string; mensagem?: string };
  if (!r.ok)
    throw new ErroCaixa(
      j.erro ?? 'falha',
      j.mensagem ?? 'O servidor não respondeu. Tente de novo em alguns minutos.',
      r.status,
    );
  return j as T;
}

export type ClienteCaixa = {
  ver(agendas: readonly string[]): Promise<Record<string, CaixaDaAgenda>>;
  enviar(
    agenda: string,
    o: { apagar?: string[]; envelopes?: { id: string; envelope: string }[] },
  ): Promise<void>;
  sair(): Promise<void>;
};

export function clienteCaixa(buscar: Buscar = (...a) => fetch(...a)): ClienteCaixa {
  return {
    async ver(agendas) {
      const saida: Record<string, CaixaDaAgenda> = {};
      for (let i = 0; i < agendas.length; i += AGENDAS_POR_CHAMADA) {
        const r = await postar<{ agendas: Record<string, CaixaDaAgenda | { erro: true }> }>(
          buscar,
          'caixa',
          { agendas: agendas.slice(i, i + AGENDAS_POR_CHAMADA) },
        );
        for (const [a, c] of Object.entries(r.agendas ?? {})) if (c && 'existe' in c) saida[a] = c;
      }
      return saida;
    },
    async enviar(agenda, o) {
      await postar(buscar, 'enviar', { agenda, ...o });
    },
    async sair() {
      await postar(buscar, 'sair', {}).catch(() => {});
    },
  };
}

/** Um id aleatório para o envelope que sai (o servidor ignora o mesmo id duas vezes). */
export function idDeEnvio(): string {
  const b = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...b))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** Soma a agenda à lista do paciente (veio da página da agenda ou do convite). */
export async function somarAgenda(
  cofre: CofrePaciente,
  cliente: ClienteCaixa,
  agenda: string,
  agora = new Date(),
): Promise<{ cofre: CofrePaciente; mudou: boolean; nome: string } | null> {
  const c = (await cliente.ver([agenda]))[agenda];
  if (!c?.existe) return null;
  return { ...adicionarPsicologa(cofre, { agenda, nome: c.nome }, agora), nome: c.nome };
}

export type ResultadoSincronia = {
  cofre: CofrePaciente;
  /** Gravar o cofre ANTES de `confirmar` (senão uma carta apagada do servidor se perde). */
  mudou: boolean;
  /** Depois de gravar: apaga da caixa o que já foi lido e manda a chave a quem precisa. */
  confirmar: () => Promise<void>;
  /** Cartas que chegaram agora. */
  novas: number;
};

/**
 * Busca a caixa em todas as agendas da lista, abre as cartas com a chave dele e aplica no cofre.
 * Carta que não abre (outra chave, estragada) também sai da caixa: não adianta guardar.
 */
export async function sincronizar(
  cofre: CofrePaciente,
  cliente: ClienteCaixa,
  agora = new Date(),
): Promise<ResultadoSincronia> {
  const agendas = cofre.psicologas.map((p) => p.agenda);
  const caixas = agendas.length ? await cliente.ver(agendas) : {};
  let atual = cofre;
  let novas = 0;
  const pendencias: { agenda: string; apagar: string[]; chave?: string }[] = [];
  for (const p of cofre.psicologas) {
    const c = caixas[p.agenda];
    if (!c?.existe) continue;
    if (c.nome && c.nome !== p.nome)
      atual = adicionarPsicologa(atual, { agenda: p.agenda, nome: c.nome }, agora).cofre;
    const apagar: string[] = [];
    for (const e of c.envelopes) {
      apagar.push(e.id);
      try {
        const aberto = await abrirParaPaciente(atual.chaves, e.envelope);
        const antes = atual;
        atual = aplicarCarta(atual, p.agenda, lerCarta(aberto.dados), aberto.envio, agora);
        if (atual !== antes) novas++;
      } catch (x) {
        if (!(x instanceof PacoteInvalido || x instanceof ErroEnvelope)) throw x;
      }
    }
    const depois = atual.psicologas.find((x) => x.agenda === p.agenda);
    const pendencia: { agenda: string; apagar: string[]; chave?: string } = {
      agenda: p.agenda,
      apagar,
    };
    if (depois && precisaMandarChave(depois, agora)) {
      pendencia.chave = await selarChaveParaAgenda(c.chaveCaixa, atual.chaves.publica, agora);
      atual = chaveEnviada(atual, p.agenda, agora);
    }
    if (pendencia.apagar.length || pendencia.chave) pendencias.push(pendencia);
  }
  return {
    cofre: atual,
    mudou: atual !== cofre,
    novas,
    confirmar: async () => {
      for (const x of pendencias)
        await cliente.enviar(x.agenda, {
          ...(x.apagar.length ? { apagar: x.apagar } : {}),
          ...(x.chave ? { envelopes: [{ id: idDeEnvio(), envelope: x.chave }] } : {}),
        });
    },
  };
}

/**
 * Aceita o convite de uso único: soma a psicóloga à lista e devolve a chave dele, selada para o
 * convite, pela caixa da agenda dela. Lança `ErroCaixa` com a mensagem para a tela.
 */
export async function aceitarConvite(
  cofre: CofrePaciente,
  cliente: ClienteCaixa,
  convite: ConviteLink,
  agora = new Date(),
): Promise<{ cofre: CofrePaciente; nome: string }> {
  if (agora.getTime() > Date.parse(convite.exp))
    throw new ErroCaixa('vencido', 'Este convite venceu. Peça um novo para a sua psicóloga.', 0);
  if (!convite.agenda)
    throw new ErroCaixa(
      'sem_agenda',
      'Este convite precisa da agenda online da sua psicóloga, que ainda não está ligada. Avise a ela.',
      0,
    );
  const somada = await somarAgenda(cofre, cliente, convite.agenda, agora);
  if (!somada)
    throw new ErroCaixa(
      'sem_agenda',
      'A agenda deste convite não existe mais. Avise a sua psicóloga.',
      0,
    );
  const resposta = await selarResposta(
    convite.k,
    convite.id,
    { tipo: 'vinculo', chave: cofre.chaves.publica },
    agora,
  );
  await cliente.enviar(convite.agenda, { envelopes: [{ id: idDeEnvio(), envelope: resposta }] });
  return { cofre: chaveEnviada(somada.cofre, convite.agenda, agora), nome: somada.nome };
}
