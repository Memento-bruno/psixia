// Transcrição da sessão no registro (pedido do Bruno, 02/11). Fica no cartão do registro e na
// janelinha destacada da chamada. Antes de começar, o Psixia pede à psicóloga que avise o paciente
// (o paciente não recebe nada do app). O áudio não é gravado: só o texto, que entra no registro da
// sessão e pode ir para a evolução. Como funciona e de quem é a voz: app/transcricao.ts.
import { Botao, CampoArea, Info, Segmentado } from '@psixia/ui';
import { ArrowDownToLine, Mic, MicOff, Pause } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  avisoDasVozes,
  type Captura,
  capturar,
  escolherFontes,
  instalarPortugues,
  juntarTrecho,
  ouvir,
  type SituacaoTranscricao,
  situacaoTranscricao,
} from '../app/transcricao';
import { pedir } from '../banco/cliente';
import type { VozesTranscricao } from '../banco/transcricao';
import { CabecalhoInterno, Carregando } from './comum';

export const FRASE_AVISO =
  'Vou transcrever a nossa sessão para me ajudar com as anotações depois. O áudio não é gravado e nada sai deste aparelho.';

type Estado =
  | { tipo: 'parado' }
  | { tipo: 'avisar' }
  | { tipo: 'preparando'; texto: string }
  | { tipo: 'ouvindo' }
  | { tipo: 'erro'; texto: string };

export type Transcricao = ReturnType<typeof useTranscricao>;

/**
 * O estado da transcrição de um registro, dividido entre o cartão e a janela destacada. `texto` é o
 * campo `transcricao` do registro; cada trecho reconhecido é somado a ele.
 */
export function useTranscricao({
  online,
  texto,
  aoMudar,
}: {
  online: boolean;
  texto: string;
  aoMudar: (t: string) => void;
}) {
  const [situacao, setSituacao] = useState<SituacaoTranscricao>();
  const [vozes, setVozes] = useState<VozesTranscricao>('ambas');
  const [estado, setEstado] = useState<Estado>({ tipo: 'parado' });
  const [parcial, setParcial] = useState('');
  // A psicóloga já confirmou que avisou o paciente nesta sessão (volta a pedir na próxima).
  const [avisado, setAvisado] = useState(false);
  const atual = useRef(texto);
  atual.current = texto;
  const mudar = useRef(aoMudar);
  mudar.current = aoMudar;
  const parar = useRef<(() => void) | null>(null);

  useEffect(() => {
    let vivo = true;
    situacaoTranscricao().then((s) => vivo && setSituacao(s));
    pedir('vozesTranscricao', {})
      .then((v) => vivo && setVozes(v))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, []);

  const encerrar = useCallback(() => {
    parar.current?.();
    parar.current = null;
    setParcial('');
  }, []);
  // Saiu da tela: desliga o microfone.
  useEffect(() => encerrar, [encerrar]);

  const fontes = escolherFontes(vozes, online);

  async function comecar() {
    encerrar();
    setAvisado(true);
    try {
      if (situacao !== 'pronta') {
        setEstado({
          tipo: 'preparando',
          texto: 'Instalando o português no navegador (só na primeira vez)…',
        });
        const ok = await instalarPortugues();
        const agora = await situacaoTranscricao(10_000);
        setSituacao(agora);
        if (!ok && agora !== 'pronta')
          throw new Error(
            agora === 'baixando'
              ? 'O navegador ainda está baixando o português. Tente de novo em alguns minutos.'
              : 'O navegador não conseguiu instalar o português para transcrever no aparelho.',
          );
      }
      setEstado({ tipo: 'preparando', texto: 'Abrindo o som…' });
      const captura: Captura = await capturar(fontes);
      const pararOuvir = ouvir(captura.trilha, {
        aoTrecho: (t) => {
          atual.current = juntarTrecho(atual.current, t);
          mudar.current(atual.current);
        },
        aoParcial: setParcial,
        aoErro: (m) => {
          encerrar();
          setEstado({ tipo: 'erro', texto: m });
        },
      });
      parar.current = () => {
        pararOuvir();
        captura.parar();
      };
      setEstado({ tipo: 'ouvindo' });
    } catch (e) {
      encerrar();
      setEstado({ tipo: 'erro', texto: (e as Error).message });
    }
  }

  return {
    situacao,
    vozes,
    fontes,
    online,
    estado,
    parcial,
    ouvindo: estado.tipo === 'ouvindo',
    /** Toque em "Transcrever": a primeira vez na sessão, pede para avisar o paciente. */
    tocar: () => (avisado ? void comecar() : setEstado({ tipo: 'avisar' })),
    confirmarAviso: () => void comecar(),
    cancelar: () => setEstado({ tipo: 'parado' }),
    pausar: () => {
      encerrar();
      setEstado({ tipo: 'parado' });
    },
    /** Sessão registrada: para e volta a pedir o aviso na próxima. */
    zerar: () => {
      encerrar();
      setAvisado(false);
      setEstado({ tipo: 'parado' });
    },
  };
}

/** O pedido para avisar o paciente, antes da primeira vez em cada sessão. */
function PedidoDeAviso({ t, compacto }: { t: Transcricao; compacto?: boolean }) {
  return (
    <div
      role="alertdialog"
      aria-label="Avise o paciente"
      className={`flex flex-col gap-2 rounded-ui border border-aviso/40 bg-aviso-fundo text-aviso ${compacto ? 'p-2 text-xs' : 'p-3 text-sm'}`}
    >
      <p className="m-0 font-semibold">Antes de começar, avise o paciente que vai transcrever.</p>
      {!compacto && (
        <p className="m-0 leading-relaxed">
          Por exemplo: “{FRASE_AVISO}” O Psixia não manda nada para o paciente: o aviso é seu.
        </p>
      )}
      <p className="m-0 leading-relaxed">{avisoDasVozes(t.vozes, t.fontes, t.online)}</p>
      <div className="flex flex-wrap gap-2">
        <Botao
          type="button"
          variante="primaria"
          tamanho={compacto ? 'pequeno' : 'medio'}
          onClick={t.confirmarAviso}
        >
          <Mic size={14} aria-hidden />
          Já avisei, começar
        </Botao>
        <Botao
          type="button"
          variante="fantasma"
          tamanho={compacto ? 'pequeno' : 'medio'}
          onClick={t.cancelar}
        >
          Agora não
        </Botao>
      </div>
    </div>
  );
}

function Situacao({ t, compacto }: { t: Transcricao; compacto?: boolean }) {
  const { estado } = t;
  if (estado.tipo === 'preparando')
    return (
      <p className="m-0 text-xs text-texto-suave" role="status">
        {estado.texto}
      </p>
    );
  if (estado.tipo === 'erro')
    return (
      <p className="m-0 text-xs text-perigo" role="alert">
        {estado.texto}
      </p>
    );
  if (estado.tipo !== 'ouvindo') return null;
  return (
    <p
      className={`m-0 flex items-center gap-1.5 text-xs text-texto-suave ${compacto ? 'truncate' : ''}`}
      role="status"
    >
      <span aria-hidden className="size-2 shrink-0 animate-pulse rounded-full bg-perigo" />
      <span className="truncate">{t.parcial ? `…${t.parcial}` : 'Transcrevendo…'}</span>
    </p>
  );
}

/** Explica, em uma linha que abre, por que não há transcrição aqui e onde ela funciona. */
function SemTranscricao() {
  return (
    <details className="text-xs text-texto-fraco">
      <summary className="cursor-pointer">Transcrição: não disponível neste navegador</summary>
      <p className="m-0 mt-1 leading-relaxed">
        O Psixia transcreve com o reconhecimento de voz que já vem no navegador, no modo que roda só
        no aparelho: o áudio nunca vai para a internet. Hoje isso existe no Google Chrome atualizado
        (no computador e, em alguns celulares Android). Em outros navegadores, ou se o Chrome não
        tiver o português para uso no aparelho, a transcrição não aparece.
      </p>
    </details>
  );
}

/** No cartão do registro: o botão, o texto transcrito e "Pôr na evolução". */
export function PainelTranscricao({
  t,
  texto,
  aoMudar,
  aoPorNaEvolucao,
}: {
  t: Transcricao;
  texto: string;
  aoMudar: (v: string) => void;
  aoPorNaEvolucao: () => void;
}) {
  if (t.situacao === undefined) return null;
  if (t.situacao === 'indisponivel' && !texto.trim()) return <SemTranscricao />;
  return (
    <section aria-label="Transcrição da sessão" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1 text-sm font-medium">
          Transcrição
          <Info rotulo="Sobre a transcrição">
            Feita pelo navegador no próprio aparelho: o áudio não é gravado e não sai daqui. Só o
            texto fica, junto com este registro. De quem é a voz: Configurações › Transcrição da
            sessão.
          </Info>
        </span>
        <span className="flex-1" />
        {t.situacao !== 'indisponivel' &&
          (t.ouvindo ? (
            <Botao type="button" variante="perigo" tamanho="medio" onClick={t.pausar}>
              <Pause size={16} aria-hidden />
              Parar
            </Botao>
          ) : (
            <Botao
              type="button"
              variante="suave"
              tamanho="medio"
              disabled={t.estado.tipo === 'preparando'}
              onClick={t.tocar}
            >
              <Mic size={16} aria-hidden />
              {texto.trim() ? 'Continuar transcrevendo' : 'Transcrever a sessão'}
            </Botao>
          ))}
      </div>
      {t.estado.tipo === 'avisar' && <PedidoDeAviso t={t} />}
      <Situacao t={t} />
      {(texto.trim() || t.ouvindo) && (
        <>
          <CampoArea
            rotulo="Texto transcrito"
            value={texto}
            onChange={(e) => aoMudar(e.target.value)}
            rows={5}
            ajuda="Confira e corrija: a transcrição automática erra nomes e palavras."
          />
          <div className="flex flex-wrap gap-2">
            <Botao
              type="button"
              variante="secundaria"
              tamanho="pequeno"
              disabled={!texto.trim()}
              onClick={aoPorNaEvolucao}
            >
              <ArrowDownToLine size={14} aria-hidden />
              Pôr na evolução
            </Botao>
          </div>
        </>
      )}
    </section>
  );
}

/** Na janelinha destacada da chamada: só ligar, parar e o que está sendo ouvido. */
export function TranscricaoCompacta({ t, tela }: { t: Transcricao; tela: boolean }) {
  if (!t.situacao || t.situacao === 'indisponivel') return null;
  const tamanho = tela ? 'medio' : 'pequeno';
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex min-w-0 items-center gap-1.5">
        {t.ouvindo ? (
          <Botao type="button" variante="perigo" tamanho={tamanho} onClick={t.pausar}>
            <MicOff size={14} aria-hidden />
            Parar
          </Botao>
        ) : (
          <Botao
            type="button"
            variante="suave"
            tamanho={tamanho}
            disabled={t.estado.tipo === 'preparando'}
            onClick={t.tocar}
          >
            <Mic size={14} aria-hidden />
            Transcrever
          </Botao>
        )}
        <div className="min-w-0 flex-1">
          <Situacao t={t} compacto />
        </div>
      </div>
      {t.estado.tipo === 'avisar' && <PedidoDeAviso t={t} compacto={!tela} />}
    </div>
  );
}

/** Junta a transcrição ao fim da evolução, com um título para separar do que foi escrito. */
export function evolucaoComTranscricao(evolucao: string, transcricao: string): string {
  const t = transcricao.trim();
  if (!t) return evolucao;
  const antes = evolucao.trimEnd();
  return `${antes ? `${antes}\n\n` : ''}Transcrição da sessão:\n${t}`;
}

/** Configurações › Transcrição da sessão: de quem é a voz. */
export function TelaTranscricao() {
  const [vozes, setVozes] = useState<VozesTranscricao>();
  const [salvo, setSalvo] = useState(false);
  useEffect(() => {
    pedir('vozesTranscricao', {}).then(setVozes);
  }, []);
  async function mudar(v: VozesTranscricao) {
    setVozes(v);
    await pedir('salvarVozesTranscricao', { vozes: v });
    setSalvo(true);
  }
  if (!vozes) return <Carregando />;
  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Configurações', link: { to: '/configuracoes' } }}
        titulo="Transcrição da sessão"
        info="O botão Transcrever fica no registro da sessão e na janelinha destacada."
      />
      <div className="flex max-w-2xl flex-col gap-4 p-4">
        <section className="flex flex-col gap-3 rounded-2xl border border-borda/60 bg-superficie-elevada p-4">
          <h2 className="m-0 text-base font-bold">De quem é a voz transcrita</h2>
          <Segmentado<VozesTranscricao>
            rotulo="Vozes transcritas"
            valor={vozes}
            aoMudar={(v) => void mudar(v)}
            opcoes={[
              { valor: 'ambas', rotulo: 'Paciente e psicóloga' },
              { valor: 'paciente', rotulo: 'Só o paciente' },
            ]}
          />
          {salvo && (
            <p className="m-0 text-xs text-sucesso" role="status">
              Salvo. Vale para todos os seus aparelhos.
            </p>
          )}
          <ul className="m-0 flex flex-col gap-2 pl-5 text-sm leading-relaxed text-texto-suave">
            <li>
              <strong className="text-texto">Paciente e psicóloga:</strong> o microfone ouve a sala.
              Na sessão online, no computador, o Psixia ouve também o som da chamada, para a voz do
              paciente entrar mesmo com fone.
            </li>
            <li>
              <strong className="text-texto">Só o paciente:</strong> funciona na sessão online, no
              computador: o Psixia ouve só o som da chamada (a aba do Meet ou a tela inteira, com
              “Compartilhar áudio”), onde a sua voz não passa. Na sessão presencial, e no celular, o
              microfone ouve todo mundo: a sua voz também aparece e o Psixia avisa antes de começar.
            </li>
          </ul>
        </section>
        <section className="flex flex-col gap-2 rounded-2xl border border-borda/60 bg-superficie-elevada p-4 text-sm leading-relaxed">
          <h2 className="m-0 text-base font-bold">Avisar o paciente</h2>
          <p className="m-0 text-texto-suave">
            O Psixia não manda aviso ao paciente. Antes da primeira transcrição de cada sessão, ele
            pede que você avise, com uma frase como:
          </p>
          <p className="m-0 rounded-ui bg-info-fundo px-3 py-2 text-primaria">“{FRASE_AVISO}”</p>
        </section>
        <section className="flex flex-col gap-2 rounded-2xl border border-borda/60 bg-superficie-elevada p-4 text-sm leading-relaxed text-texto-suave">
          <h2 className="m-0 text-base font-bold text-texto">Privacidade e onde funciona</h2>
          <p className="m-0">
            A transcrição usa o reconhecimento de voz do próprio navegador, no modo que roda só no
            aparelho. O áudio não é gravado e não vai para a internet; só o texto fica, no registro
            da sessão, cifrado como o resto. Se o navegador não consegue transcrever no aparelho, o
            Psixia não transcreve (nunca usa o reconhecimento pela internet).
          </p>
          <p className="m-0">
            Funciona no Google Chrome atualizado do computador. Na primeira vez, o Chrome baixa o
            pacote de voz em português e guarda. No celular depende do aparelho: se o Chrome dele
            não transcrever no aparelho, o botão não aparece.
          </p>
        </section>
      </div>
    </>
  );
}
