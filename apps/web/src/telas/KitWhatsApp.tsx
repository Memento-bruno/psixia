// Kit WhatsApp Business (Grupo F, pedido do Bruno, 06/11): em Campanhas, os textos prontos para
// colar no app WhatsApp Business (grátis): saudação, ausência, respostas rápidas, etiquetas e o passo
// a passo. Os textos usam os Dados profissionais, o horário de atendimento, o link de agendamento e a
// chave Pix (que fica guardada aqui, para a resposta /pix).
import { Botao, CampoTexto, Etiqueta, Info } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import { Check, Copy, MessageCircle, Tags } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  ETIQUETAS_SUGERIDAS,
  PASSOS_WHATSAPP_BUSINESS,
  type TextoKit,
  textosDoKit,
} from '../app/kitWhatsApp';
import { gravarPreferencias, usePreferencias } from '../app/preferencias';
import { pedir } from '../banco/cliente';
import type { DadosProfissional } from '../banco/profissional';
import { CabecalhoInterno } from './comum';

/** Copia o texto e mostra "Copiado" por um instante. */
export function BotaoCopiar({ texto, rotulo }: { texto: string; rotulo: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <Botao
      tamanho="medio"
      aria-label={`Copiar: ${rotulo}`}
      onClick={() => {
        void navigator.clipboard
          ?.writeText(texto)
          .then(() => {
            setCopiado(true);
            window.setTimeout(() => setCopiado(false), 1800);
          })
          .catch(() => {});
      }}
    >
      {copiado ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
      {copiado ? 'Copiado' : 'Copiar'}
    </Botao>
  );
}

export function TelaKitWhatsApp() {
  const prefs = usePreferencias();
  const [profissional, setProfissional] = useState<DadosProfissional | null>(null);
  const [pix, setPix] = useState<string | null>(null);
  useEffect(() => {
    void pedir('obterProfissional', {}).then(setProfissional);
  }, []);
  const chavePix = pix ?? prefs.chavePix ?? '';
  const textos = textosDoKit({
    profissional,
    linkAgendamento: prefs.linkAgendamento,
    chavePix,
    expediente: prefs.expediente,
  });
  const faltando = [
    !profissional?.nome && 'seu nome',
    !profissional?.logradouro && 'o endereço',
  ].filter(Boolean);

  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Campanhas', link: { to: '/campanhas' } }}
        titulo="Kit WhatsApp Business"
        info="Textos prontos para o app WhatsApp Business, que é grátis: a saudação para quem escreve pela primeira vez, a mensagem de ausência fora do horário, respostas rápidas e etiquetas. Copie aqui e cole lá; o Psixia não envia nada."
      />
      <div className="flex flex-col gap-4 px-4 py-4 lg:px-6">
        {faltando.length > 0 && (
          <p className="m-0 rounded-ui bg-aviso-fundo p-3 text-sm text-aviso">
            Falta {faltando.join(' e ')} em{' '}
            <Link to="/configuracoes/profissional" className="underline">
              Dados profissionais
            </Link>
            : os textos mostram um espaço entre colchetes para você completar.
          </p>
        )}
        <section
          aria-label="Passo a passo"
          className="flex flex-col gap-2 rounded-2xl border border-borda bg-superficie-elevada p-4"
        >
          <h2 className="m-0 flex items-center gap-2 text-base font-semibold">
            <MessageCircle size={18} aria-hidden className="text-primaria" />
            Como configurar no WhatsApp Business
          </h2>
          <ol className="m-0 flex flex-col gap-1.5 pl-5 text-sm">
            {PASSOS_WHATSAPP_BUSINESS.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ol>
        </section>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {textos.map((t) => (
            <CartaoTexto key={t.id} t={t} />
          ))}
        </div>

        <section
          aria-label="Sua chave Pix"
          className="flex flex-col gap-2 rounded-2xl border border-borda bg-superficie-elevada p-4"
        >
          <CampoTexto
            rotulo="Sua chave Pix (para a resposta /pix)"
            ajuda="Fica guardada no Psixia, junto das suas configurações, e só entra no texto da resposta rápida /pix."
            value={chavePix}
            onChange={(e) => setPix(e.target.value)}
            onBlur={() => {
              if (pix !== null && pix !== (prefs.chavePix ?? ''))
                void gravarPreferencias({ chavePix: pix });
            }}
            placeholder="E-mail, celular, CPF/CNPJ ou chave aleatória"
          />
        </section>

        <section
          aria-label="Etiquetas sugeridas"
          className="flex flex-col gap-2 rounded-2xl border border-borda bg-superficie-elevada p-4"
        >
          <h2 className="m-0 flex items-center gap-2 text-base font-semibold">
            <Tags size={18} aria-hidden className="text-primaria" />
            Etiquetas sugeridas
            <Info rotulo="Sobre as etiquetas">
              Etiquetas ajudam a achar as conversas: quem está esperando horário, quem precisa
              remarcar, quem tem pagamento pendente. Só você vê.
            </Info>
          </h2>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {ETIQUETAS_SUGERIDAS.map((e) => (
              <li key={e.nome} className="flex flex-wrap items-center gap-2 text-sm">
                <Etiqueta tom="info">{e.nome}</Etiqueta>
                <span className="text-texto-suave">{e.uso}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}

function CartaoTexto({ t }: { t: TextoKit }) {
  return (
    <section
      aria-label={t.titulo}
      className="flex min-w-0 flex-col gap-2 rounded-2xl border border-borda bg-superficie-elevada p-4"
    >
      <header className="flex flex-wrap items-center gap-2">
        <h2 className="m-0 min-w-0 flex-1 text-[15px] font-semibold">
          {t.titulo}
          {t.atalho && (
            <span className="ml-2 rounded bg-superficie px-1.5 py-0.5 font-mono text-xs text-primaria">
              /{t.atalho}
            </span>
          )}
        </h2>
        <BotaoCopiar texto={t.texto} rotulo={t.titulo} />
      </header>
      <blockquote className="m-0 rounded-ui border-l-4 border-primaria bg-superficie px-3 py-2 text-sm break-words whitespace-pre-line">
        {t.texto}
      </blockquote>
      <p className="m-0 flex items-center gap-1.5 text-xs text-texto-suave">
        Onde colar: {t.onde}
        {t.id === 'valores' && (
          <Info rotulo="Por que sem o preço">
            O Código de Ética do psicólogo (art. 20) não permite usar o preço como propaganda. O
            valor você combina na conversa com cada pessoa.
          </Info>
        )}
      </p>
    </section>
  );
}
