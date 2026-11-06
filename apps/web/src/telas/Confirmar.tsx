// Confirmar a sessão com um toque (Grupo F, pedido do Bruno, 06/11): na Agenda (Dia) e no lembrete
// da sessão de amanhã (Campanhas). O WhatsApp abre com o pedido de confirmação escrito; quando o
// paciente responde, ela toca em "Confirmada" e a sessão fica marcada na Agenda.
import { hojeLocal } from '@psixia/core';
import { Botao, estiloBotao } from '@psixia/ui';
import { CheckCheck, MessageCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { somarDias } from '../app/analises';
import { textoConfirmacao } from '../app/confirmacao';
import { linkWhatsApp } from '../app/mensagens';
import { useSessao } from '../app/sessao';
import { pedir } from '../banco/cliente';
import type { SessaoResumo } from '../banco/consultas';

let nomeGuardado: string | null = null;

/** O nome da psicóloga, para assinar as mensagens (lido uma vez). */
export function useNomeProfissional(): string {
  const [nome, setNome] = useState(nomeGuardado ?? '');
  useEffect(() => {
    if (nomeGuardado !== null) return;
    void pedir('obterProfissional', {})
      .then((p) => {
        nomeGuardado = p?.nome ?? '';
        setNome(nomeGuardado);
      })
      .catch(() => {});
  }, []);
  return nome;
}

/** "Confirmada", ao lado da situação da sessão. */
export function EtiquetaConfirmada() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-sucesso-fundo px-2 py-px text-[11px] font-semibold text-sucesso">
      <CheckCheck size={12} aria-hidden />
      Confirmada
    </span>
  );
}

/** O WhatsApp com o pedido de confirmação e o marcar "Confirmada". */
export function BotoesConfirmar({
  sessao: s,
  paciente,
  compacto = false,
}: {
  sessao: SessaoResumo;
  paciente: { nome: string; celular?: string | null | undefined };
  /** Só os ícones (linhas cheias da Agenda no celular). */
  compacto?: boolean;
}) {
  const { recarregar } = useSessao();
  const profissional = useNomeProfissional();
  const [gravando, setGravando] = useState(false);
  const hoje = hojeLocal();
  const confirmada = !!s.confirmada_em;
  const texto =
    s.data &&
    textoConfirmacao({
      paciente: paciente.nome,
      data: s.data,
      hora: s.hora_inicio,
      online: s.online,
      profissional,
      hoje,
      amanha: somarDias(hoje, 1),
    });

  async function alternar() {
    setGravando(true);
    try {
      await pedir('marcarConfirmada', { ids: [s.id], confirmada: !confirmada });
      await recarregar();
    } finally {
      setGravando(false);
    }
  }

  return (
    <>
      {!confirmada && paciente.celular && texto && (
        <a
          href={linkWhatsApp(paciente.celular, texto)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${paciente.nome}: pedir confirmação pelo WhatsApp`}
          title="Pedir confirmação pelo WhatsApp"
          className={estiloBotao({ variante: 'secundaria', tamanho: 'medio', icone: compacto })}
        >
          <MessageCircle size={15} aria-hidden />
          {!compacto && 'Confirmar'}
        </a>
      )}
      <Botao
        tamanho="medio"
        variante={confirmada ? 'sucesso' : 'fantasma'}
        icone={compacto}
        disabled={gravando}
        aria-pressed={confirmada}
        onClick={() => void alternar()}
        aria-label={`${paciente.nome}: ${confirmada ? 'confirmada (tocar desfaz)' : 'marcar como confirmada'}`}
        title={confirmada ? 'Confirmada: tocar desfaz' : 'O paciente confirmou'}
      >
        <CheckCheck size={15} aria-hidden />
        {!compacto && (confirmada ? 'Confirmada' : 'Confirmou')}
      </Botao>
    </>
  );
}
