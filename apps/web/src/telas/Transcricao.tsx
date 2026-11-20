// Transcrição da sessão no registro (pedido do Bruno, 02/11). Fica no cartão do registro e na
// janelinha destacada da chamada. Antes de começar, o Psixia pede à psicóloga que avise o paciente
// (o paciente não recebe nada do app). O áudio não é gravado: só o texto, que entra no registro da
// sessão e pode ir para a evolução. Como funciona e de quem é a voz: app/transcricao.ts.
import { Botao, Info, Segmentado } from '@psixia/ui';
import { Mic, MicOff, Pause } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  avisoDasVozes,
  type Captura,
  capturar,
  type FonteSom,
  fontesDoSom,
  instalarPortugues,
  juntarTrecho,
  ouvir,
  podeOuvirAChamada,
  type SituacaoTranscricao,
  situacaoTranscricao,
} from '../app/transcricao';
import { TAMANHO_MB } from '../app/transcricao/modelo';
import {
  modeloBaixado,
  placaParaWhisper,
  Segmentador,
  textoAproveitavel,
  whisper,
} from '../app/transcricao/whisper';
import { pedir } from '../banco/cliente';
import type { VozesTranscricao } from '../banco/transcricao';
import { CabecalhoInterno, Carregando, CorpoTela } from './comum';
import { ConfigModeloEvolucao } from './EvolucaoEstruturada';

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
 * O estado da transcrição de um registro, dividido entre o cartão e a janela destacada. `texto` é a
 * evolução (as anotações da psicóloga): cada trecho reconhecido entra direto nela (pedido do Bruno,
 * 02/11, 23h).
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
  // O motor: o Whisper no aparelho (computador com placa de vídeo; ouve o som que o Psixia captura,
  // inclusive o da chamada) ou o reconhecimento do navegador (só o microfone, 02/11).
  const [motor, setMotor] = useState<{ tipo: 'whisper'; f16: boolean } | { tipo: 'navegador' }>();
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
  // Cada vez que liga, o primeiro trecho começa um parágrafo novo depois do que já está escrito.
  const novoParagrafo = useRef(true);
  // De onde vem o som: a psicóloga escolhe ao começar. No computador já vem "Chamada no
  // computador" (pedido do Bruno, 03/11); "Só o microfone" fica para a sessão presencial.
  const ouveChamada = motor?.tipo === 'whisper' && podeOuvirAChamada();
  const [fonte, setFonte] = useState<FonteSom>('microfone');
  // Volume do que está chegando (0 a 1): mostra que o som está entrando mesmo.
  const [nivel, setNivel] = useState(0);
  useEffect(() => {
    setFonte(ouveChamada ? 'chamada' : 'microfone');
  }, [ouveChamada]);

  useEffect(() => {
    let vivo = true;
    void (async () => {
      const placa = await placaParaWhisper();
      if (!vivo) return;
      if (placa) {
        setMotor({ tipo: 'whisper', f16: placa.f16 });
        setSituacao(modeloBaixado() ? 'pronta' : 'baixar');
        return;
      }
      setMotor({ tipo: 'navegador' });
      const s = await situacaoTranscricao();
      if (vivo) setSituacao(s);
    })();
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
    setNivel(0);
  }, []);
  // Saiu da tela: desliga o microfone.
  useEffect(() => encerrar, [encerrar]);

  const fontes = fontesDoSom(vozes, ouveChamada ? fonte : 'microfone');

  /** Um trecho de texto reconhecido entra na evolução. */
  const acrescentar = (t: string) => {
    atual.current = juntarTrecho(atual.current, t, novoParagrafo.current);
    novoParagrafo.current = false;
    mudar.current(atual.current);
  };

  async function comecarWhisper(f16: boolean) {
    const w = whisper();
    if (!modeloBaixado())
      setEstado({
        tipo: 'preparando',
        texto: `Baixando o Whisper (uns ${TAMANHO_MB} MB, só na primeira vez)…`,
      });
    else setEstado({ tipo: 'preparando', texto: 'Carregando o Whisper…' });
    w.aoBaixar = (f) =>
      setEstado({
        tipo: 'preparando',
        texto: `Baixando o Whisper: ${Math.round(f * 100)}% de uns ${TAMANHO_MB} MB (só na primeira vez)…`,
      });
    await w.carregar(f16);
    setSituacao('pronta');
    setEstado({ tipo: 'preparando', texto: 'Abrindo o som…' });
    const segmentador = new Segmentador();
    let fila = Promise.resolve();
    let ligado = true;
    let esperando = 0;
    const enviar = (trecho: Float32Array | null) => {
      if (!trecho) return;
      esperando++;
      setParcial('transcrevendo o que foi dito…');
      fila = fila
        .then(() => w.transcrever(trecho))
        .then((t) => {
          const limpo = textoAproveitavel(t);
          if (limpo) acrescentar(limpo);
        })
        .catch((e: Error) => {
          if (ligado) setEstado({ tipo: 'erro', texto: `O Whisper falhou: ${e.message}` });
        })
        .finally(() => {
          esperando--;
          if (!esperando) setParcial('');
        });
    };
    const captura: Captura = await capturar(fontes, setNivel, (bloco) =>
      enviar(segmentador.acrescentar(bloco)),
    );
    novoParagrafo.current = true;
    captura.trilha.addEventListener('ended', () => {
      if (!ligado) return;
      encerrar();
      setEstado({
        tipo: 'erro',
        texto: 'O som parou (o compartilhamento da chamada foi encerrado). Transcrição parada.',
      });
    });
    parar.current = () => {
      ligado = false;
      captura.parar();
      // O que estava sendo dito quando parou também entra.
      enviar(segmentador.fechar());
    };
    setEstado({ tipo: 'ouvindo' });
  }

  async function comecar() {
    encerrar();
    setAvisado(true);
    try {
      if (motor?.tipo === 'whisper') return await comecarWhisper(motor.f16);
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
      const captura: Captura = await capturar(fontes, setNivel);
      novoParagrafo.current = true;
      const pararOuvir = ouvir(captura.trilha, {
        aoTrecho: acrescentar,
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
    fonte,
    escolherFonte: setFonte,
    podeOuvirAChamada: ouveChamada,
    motor,
    nivel,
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

/** De onde vem o som: escolhido ao começar (no computador). */
function EscolhaDaFonte({ t, compacto }: { t: Transcricao; compacto?: boolean | undefined }) {
  if (!t.podeOuvirAChamada) return null;
  return (
    <Segmentado<FonteSom>
      rotulo="De onde vem o som"
      valor={t.fonte}
      aoMudar={t.escolherFonte}
      opcoes={[
        { valor: 'chamada', rotulo: compacto ? 'Chamada' : 'Chamada no computador' },
        { valor: 'microfone', rotulo: compacto ? 'Microfone' : 'Só o microfone' },
      ]}
    />
  );
}

/** O pedido para avisar o paciente, antes da primeira vez em cada sessão. */
/** Guarda neste aparelho que a psicóloga já começou uma vez (o passo a passo vem fechado depois). */
const CHAVE_TUTORIAL = 'psixia-transcricao-tutorial';
function tutorialVisto(): boolean {
  try {
    return localStorage.getItem(CHAVE_TUTORIAL) === '1';
  } catch {
    return false;
  }
}
function marcarTutorialVisto() {
  try {
    localStorage.setItem(CHAVE_TUTORIAL, '1');
  } catch {
    // Sem localStorage: o passo a passo só vem aberto de novo.
  }
}

const PASSOS_CHAMADA = [
  'Abra a chamada (Meet, Zoom, WhatsApp…) neste computador.',
  'Clique em “Já avisei, começar”. O Chrome abre a janela de compartilhar, já na tela inteira.',
  'Clique na imagem da sua tela e ligue “Compartilhar com áudio do sistema” (o Chrome não deixa o site ligar por você).',
  'Clique em “Compartilhar com áudio”. Na faixa “Você está compartilhando a tela”, clique em “Ocultar” (não em “Parar”: isso para a transcrição).',
  'A barrinha verde mexe quando alguém fala. O texto entra na evolução a cada pausa, alguns segundos depois.',
  'No fim, clique em “Parar a transcrição” e confira a evolução antes de registrar.',
];
const PASSOS_MICROFONE = [
  'Deixe o aparelho perto de quem fala.',
  'Clique em “Já avisei, começar” e permita o microfone, se o navegador pedir.',
  'A barrinha verde mexe quando alguém fala. O texto entra na evolução a cada pausa.',
  'No fim, clique em “Parar a transcrição” e confira a evolução antes de registrar.',
];

/** O mini tutorial: aberto até a primeira vez que a psicóloga começa neste aparelho. */
function PassoAPasso({ fonte, compacto }: { fonte: FonteSom; compacto?: boolean | undefined }) {
  // Na janelinha destacada vem fechado: não cabe.
  const [aberto] = useState(() => !compacto && !tutorialVisto());
  const passos = fonte === 'chamada' ? PASSOS_CHAMADA : PASSOS_MICROFONE;
  return (
    <details open={aberto} className="rounded-ui bg-superficie/60 px-3 py-2 text-texto">
      <summary className="cursor-pointer font-semibold">Como funciona (passo a passo)</summary>
      <ol className="m-0 mt-2 flex flex-col gap-1 pl-5 leading-relaxed">
        {passos.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ol>
    </details>
  );
}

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
      {t.motor?.tipo === 'whisper' && t.situacao === 'baixar' && (
        <p className="m-0 leading-relaxed">
          Na primeira vez, o Psixia baixa o Whisper (uns {TAMANHO_MB} MB) e guarda neste aparelho.
          Depois funciona sem internet.
        </p>
      )}
      <EscolhaDaFonte t={t} compacto={compacto} />
      <p className="m-0 leading-relaxed">{avisoDasVozes(t.vozes, t.fontes, t.online)}</p>
      <PassoAPasso fonte={t.podeOuvirAChamada ? t.fonte : 'microfone'} compacto={compacto} />
      <div className="flex flex-wrap gap-2">
        <Botao
          type="button"
          variante="primaria"
          tamanho={compacto ? 'pequeno' : 'medio'}
          onClick={() => {
            marcarTutorialVisto();
            t.confirmarAviso();
          }}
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

/** Barrinha do volume que está chegando: se não mexe, o som não está entrando. */
function Volume({ nivel }: { nivel: number }) {
  return (
    <span
      aria-hidden
      title="Volume do som que está chegando"
      data-volume={Math.round(nivel * 100)}
      className="inline-block h-1.5 w-12 shrink-0 overflow-hidden rounded-full bg-borda/60"
    >
      <span
        className="block h-full rounded-full bg-sucesso transition-[width] duration-150"
        style={{ width: `${Math.min(100, Math.round(nivel * 100))}%` }}
      />
    </span>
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
      className={`m-0 flex min-w-0 items-center gap-1.5 text-xs text-texto-suave ${compacto ? 'truncate' : ''}`}
      role="status"
    >
      <span aria-hidden className="size-2 shrink-0 animate-pulse rounded-full bg-perigo" />
      <Volume nivel={t.nivel} />
      <span className="truncate">
        {t.parcial ? `…${t.parcial}` : 'Transcrevendo direto na evolução…'}
      </span>
    </p>
  );
}

/** Explica, em uma linha que abre, por que não há transcrição aqui e onde ela funciona. */
function SemTranscricao() {
  return (
    <details className="text-xs text-texto-fraco">
      <summary className="cursor-pointer">Transcrição: não disponível neste navegador</summary>
      <p className="m-0 mt-1 leading-relaxed">
        O Psixia transcreve no próprio aparelho: o áudio nunca vai para a internet. No computador
        com placa de vídeo usa o Whisper (Chrome ou Edge atualizados); sem ela, o reconhecimento de
        voz do navegador, que hoje só o Chrome tem. Neste navegador nenhum dos dois está disponível.
      </p>
    </details>
  );
}

/** No cartão do registro, logo abaixo da evolução: ligar, parar e o que está sendo ouvido. */
export function PainelTranscricao({ t }: { t: Transcricao }) {
  if (t.situacao === undefined) return null;
  if (t.situacao === 'indisponivel') return <SemTranscricao />;
  return (
    <section aria-label="Transcrição da sessão" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {t.ouvindo ? (
          <Botao type="button" variante="perigo" tamanho="medio" onClick={t.pausar}>
            <Pause size={16} aria-hidden />
            Parar a transcrição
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
            Transcrever a sessão
          </Botao>
        )}
        <Info rotulo="Sobre a transcrição">
          O que for dito entra direto na evolução, para você conferir e corrigir. Feita pelo
          navegador no próprio aparelho: o áudio não é gravado e não sai daqui. De quem é a voz:
          Configurações › Transcrição e IA.
        </Info>
        <div className="min-w-0 flex-1">
          <Situacao t={t} />
        </div>
      </div>
      {t.estado.tipo === 'avisar' ? (
        <PedidoDeAviso t={t} />
      ) : (
        !t.ouvindo && t.estado.tipo !== 'preparando' && <EscolhaDaFonte t={t} />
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

/**
 * Sessões transcritas entre 02/11 15h e 23h, quando a transcrição ficava num campo à parte: o texto
 * continua guardado e um toque o põe na evolução.
 */
export function TranscricaoAntiga({
  sessao,
  aoUsar,
}: {
  sessao?: { transcricao?: string | null } | undefined;
  aoUsar: (texto: string) => void;
}) {
  const [usada, setUsada] = useState(false);
  const texto = sessao?.transcricao?.trim();
  if (!texto || usada) return null;
  return (
    <details className="rounded-ui bg-superficie px-3 py-2 text-sm">
      <summary className="cursor-pointer font-medium text-texto-suave">
        Transcrição guardada à parte
      </summary>
      <p className="m-0 mt-2 whitespace-pre-wrap leading-relaxed">{texto}</p>
      <Botao
        type="button"
        variante="secundaria"
        tamanho="pequeno"
        className="mt-2"
        onClick={() => {
          aoUsar(texto);
          setUsada(true);
        }}
      >
        Pôr na evolução
      </Botao>
    </details>
  );
}

/** Configurações › Transcrição e IA: de quem é a voz e o modelo de evolução (06/11). */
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
        titulo="Transcrição e IA"
        info="O botão Transcrever e a Evolução estruturada ficam no registro da sessão."
      />
      <CorpoTela colunas>
        <section className="flex flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4 md:p-5">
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
              computador: o Psixia ouve só o som da chamada (a tela inteira, com “Compartilhar com
              áudio do sistema” ligado), onde a sua voz não passa. Na sessão presencial, e no
              celular, o microfone ouve todo mundo: a sua voz também aparece e o Psixia avisa antes
              de começar.
            </li>
          </ul>
        </section>
        <ConfigModeloEvolucao />
        <section className="flex flex-col gap-2 rounded-2xl border border-borda bg-superficie-elevada p-4 text-sm md:p-5 leading-relaxed">
          <h2 className="m-0 text-base font-bold">Passo a passo</h2>
          <h3 className="m-0 text-sm font-semibold">Sessão online, no computador</h3>
          <ol className="m-0 flex flex-col gap-1 pl-5 text-texto-suave">
            {PASSOS_CHAMADA.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ol>
          <h3 className="m-0 text-sm font-semibold">Sessão presencial ou no celular</h3>
          <ol className="m-0 flex flex-col gap-1 pl-5 text-texto-suave">
            {PASSOS_MICROFONE.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ol>
        </section>
        <section className="flex flex-col gap-2 rounded-2xl border border-borda bg-superficie-elevada p-4 text-sm md:p-5 leading-relaxed">
          <h2 className="m-0 text-base font-bold">Avisar o paciente</h2>
          <p className="m-0 text-texto-suave">
            O Psixia não manda aviso ao paciente. Antes da primeira transcrição de cada sessão, ele
            pede que você avise, com uma frase como:
          </p>
          <p className="m-0 rounded-ui bg-info-fundo px-3 py-2 text-primaria">“{FRASE_AVISO}”</p>
        </section>
        <section className="flex flex-col gap-2 rounded-2xl border border-borda bg-superficie-elevada p-4 text-sm md:p-5 leading-relaxed text-texto-suave">
          <h2 className="m-0 text-base font-bold text-texto">Privacidade e onde funciona</h2>
          <p className="m-0">
            No computador, a transcrição usa o Whisper, um modelo aberto que roda na placa de vídeo
            do próprio aparelho. Na primeira vez o Psixia baixa o modelo (uns 320 MB) e guarda;
            depois funciona sem internet. O áudio não é gravado e não vai para a internet; só o
            texto entra na evolução, cifrado como o resto.
          </p>
          <p className="m-0">
            Sem placa de vídeo (no celular, por exemplo), o Psixia usa o reconhecimento de voz do
            Chrome no modo só no aparelho, que ouve apenas o microfone. Se nem isso existir, o botão
            não aparece (nunca usa reconhecimento pela internet).
          </p>
        </section>
      </CorpoTela>
    </>
  );
}
