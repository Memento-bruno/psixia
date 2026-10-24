// "Nova sessão" no meio da ficha (redesign da ficha, 2026-10-24): a psicóloga anota sem sair do
// paciente. Mesmos campos, rascunho e regras da tela da sessão (useCamposSessao). "Destacar" abre
// as anotações numa janelinha que fica por cima da chamada de vídeo (Document Picture-in-Picture do
// Chrome do computador); onde não existe, o botão não aparece.
import type { Presenca } from '@psieasy/core';
import { Botao, CampoArea, CampoTexto, Segmentado } from '@psieasy/ui';
import { Check, PictureInPicture2 } from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { FichaPaciente } from '../banco/pacientes';
import { AvisoRascunho, NOME_PRESENCA } from './comum';
import { type Pago, useCamposSessao } from './FormSessao';
import { IANoRegistro, ResumoIA } from './IA';

type JanelaPiP = { requestWindow(o: { width: number; height: number }): Promise<Window> };
const pip = () => (globalThis as { documentPictureInPicture?: JanelaPiP }).documentPictureInPicture;

const OPCOES_PRESENCA = (['presente', 'falta', 'falta_justificada'] as const).map((p) => ({
  valor: p,
  rotulo: p === 'falta_justificada' ? 'Justificada' : NOME_PRESENCA[p],
}));

/** Abre a janelinha com os estilos e o tema do app, para ela ter a mesma cara. */
async function abrirJanela(): Promise<Window | null> {
  const api = pip();
  if (!api) return null;
  const janela = await api.requestWindow({ width: 420, height: 560 });
  const doc = janela.document;
  for (const el of document.querySelectorAll('style, link[rel="stylesheet"]')) {
    const copia = el.cloneNode(true) as HTMLElement;
    if (copia instanceof HTMLLinkElement && el instanceof HTMLLinkElement) copia.href = el.href;
    doc.head.append(copia);
  }
  for (const a of document.documentElement.attributes)
    doc.documentElement.setAttribute(a.name, a.value);
  doc.title = 'Psixia: anotações';
  doc.body.className = 'm-0 bg-superficie-elevada text-texto';
  return janela;
}

export function NovaSessaoNaFicha({
  ficha,
  aoRegistrar,
}: {
  ficha: FichaPaciente;
  aoRegistrar: () => void;
}) {
  const { campos, mudar, erros, gravando, rascunho, gravar } = useCamposSessao(ficha);
  const [janela, setJanela] = useState<Window | null>(null);
  const [registrada, setRegistrada] = useState(false);

  useEffect(() => {
    if (!janela) return;
    const fechou = () => setJanela(null);
    janela.addEventListener('pagehide', fechou);
    return () => janela.removeEventListener('pagehide', fechou);
  }, [janela]);
  // Saiu da ficha: a janelinha fecha junto.
  useEffect(() => () => janela?.close(), [janela]);
  useEffect(() => {
    if (!registrada) return;
    const t = setTimeout(() => setRegistrada(false), 4000);
    return () => clearTimeout(t);
  }, [registrada]);

  async function registrar(e?: FormEvent) {
    e?.preventDefault();
    if (!(await gravar(true))) return;
    janela?.close();
    setRegistrada(true);
    aoRegistrar();
  }

  const presenca = (
    <Segmentado<Presenca>
      rotulo="Presença"
      valor={campos.presenca}
      aoMudar={mudar('presenca')}
      opcoes={OPCOES_PRESENCA}
    />
  );

  return (
    <section
      aria-label="Nova sessão"
      className="flex min-w-0 flex-col gap-4 rounded-2xl border-2 border-primaria bg-superficie-elevada p-4 md:p-5 lg:col-span-2"
    >
      <header className="flex min-h-9 flex-wrap items-center gap-2">
        <h2 className="m-0 flex-1 text-base font-bold">Nova sessão</h2>
        {pip() && !janela && (
          <Botao
            type="button"
            className="h-9"
            onClick={() => void abrirJanela().then(setJanela)}
            title="Abre as anotações numa janelinha que fica por cima da chamada de vídeo"
          >
            <PictureInPicture2 size={16} aria-hidden />
            Destacar
          </Botao>
        )}
      </header>
      <form onSubmit={(e) => void registrar(e)} noValidate className="flex flex-col gap-4">
        <AvisoRascunho rascunho={rascunho} />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)_minmax(0,2fr)]">
          <CampoTexto
            rotulo="Data"
            type="date"
            value={campos.data}
            onChange={(e) => mudar('data')(e.target.value)}
            erro={erros.data}
            className="col-span-2 sm:col-span-1"
          />
          <CampoTexto
            rotulo="Hora"
            type="time"
            value={campos.hora}
            onChange={(e) => mudar('hora')(e.target.value)}
          />
          <CampoTexto
            rotulo="Valor"
            inputMode="decimal"
            value={campos.valor}
            onChange={(e) => mudar('valor')(e.target.value)}
            erro={erros.valor}
            placeholder="150,00"
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Presença</span>
            {presenca}
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Pagamento</span>
            <Segmentado<Pago>
              rotulo="Pagamento"
              valor={campos.paga}
              aoMudar={mudar('paga')}
              opcoes={[
                { valor: 'sim', rotulo: 'Paga' },
                { valor: 'nao', rotulo: 'Não paga' },
              ]}
            />
          </div>
        </div>
        <ResumoIA sessoes={ficha.sessoes} />
        {janela && (
          <p className="m-0 rounded-ui bg-info-fundo px-3 py-2 text-xs text-primaria" role="status">
            As anotações estão também na janelinha por cima da chamada. O que escrever lá aparece
            aqui.
          </p>
        )}
        <CampoArea
          rotulo="Evolução"
          value={campos.evolucao}
          onChange={(e) => mudar('evolucao')(e.target.value)}
          rows={7}
          placeholder="Escreva durante ou logo após a sessão: o que a pessoa trouxe, como estava, o que foi trabalhado…"
        />
        <IANoRegistro texto={campos.evolucao} aoUsar={mudar('evolucao')} />
        <details className="rounded-ui bg-superficie px-3 py-2 text-sm">
          <summary className="cursor-pointer font-medium text-texto-suave">
            Objetivo, observações e duração
          </summary>
          <div className="mt-3 flex flex-col gap-3 pb-1">
            <CampoTexto
              rotulo="Objetivo"
              value={campos.objetivo}
              onChange={(e) => mudar('objetivo')(e.target.value)}
            />
            <CampoArea
              rotulo="Observações"
              value={campos.observacoes}
              onChange={(e) => mudar('observacoes')(e.target.value)}
              rows={2}
            />
            <CampoTexto
              rotulo="Minutos"
              inputMode="numeric"
              value={campos.duracao}
              onChange={(e) => mudar('duracao')(e.target.value)}
              erro={erros.duracao}
              className="max-w-40"
            />
          </div>
        </details>
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex-1 text-xs text-texto-fraco" role="status">
            {registrada ? (
              <span className="inline-flex items-center gap-1 font-medium text-sucesso">
                <Check size={14} aria-hidden />
                Sessão registrada.
              </span>
            ) : (
              'O rascunho é guardado sozinho enquanto você escreve.'
            )}
          </span>
          <Botao type="submit" variante="primaria" disabled={gravando}>
            Registrar sessão
          </Botao>
        </div>
      </form>
      {janela &&
        createPortal(
          <Flutuante nome={ficha.nome} janela={janela}>
            {presenca}
            <textarea
              aria-label="Anotações da sessão"
              value={campos.evolucao}
              onChange={(e) => mudar('evolucao')(e.target.value)}
              placeholder="Anote enquanto conversa…"
              className="min-h-0 flex-1 resize-none rounded-ui border border-borda/60 bg-transparent px-3 py-2.5 text-[15px] leading-relaxed text-texto outline-none focus:border-primaria"
            />
            <Botao
              type="button"
              variante="primaria"
              disabled={gravando}
              onClick={() => void registrar()}
            >
              Registrar sessão
            </Botao>
          </Flutuante>,
          janela.document.body,
        )}
    </section>
  );
}

/**
 * A janelinha por cima da chamada. O Chrome não deixa janela transparente; então, se a psicóloga
 * quiser ver o rosto do paciente, ela compartilha a janela da chamada com o próprio Psixia e o
 * vídeo aparece no fundo, atrás das anotações, com a transparência que escolher. O vídeo fica só
 * na tela deste computador: não é gravado nem enviado.
 */
function Flutuante({
  nome,
  janela,
  children,
}: {
  nome: string;
  janela: Window;
  children: ReactNode;
}) {
  const [video, setVideo] = useState<MediaStream | null>(null);
  const [cobertura, setCobertura] = useState(55);
  const [erro, setErro] = useState<string>();
  useEffect(() => {
    if (!video) return;
    const parou = () => setVideo(null);
    for (const t of video.getVideoTracks()) t.addEventListener('ended', parou);
    return () => {
      for (const t of video.getTracks()) {
        t.removeEventListener('ended', parou);
        t.stop();
      }
    };
  }, [video]);

  async function verChamada() {
    setErro(undefined);
    try {
      setVideo(await janela.navigator.mediaDevices.getDisplayMedia({ video: true, audio: false }));
    } catch {
      setErro('Não deu para mostrar a chamada. Tente de novo e escolha a janela do Meet ou Zoom.');
    }
  }

  const fundo = video
    ? {
        backgroundColor: `color-mix(in srgb, var(--superficie-elevada) ${cobertura}%, transparent)`,
      }
    : undefined;
  return (
    <div className="relative h-dvh overflow-hidden font-sans">
      {video && (
        <video
          ref={(v) => {
            if (v && v.srcObject !== video) v.srcObject = video;
          }}
          autoPlay
          muted
          playsInline
          className="absolute inset-0 size-full bg-black object-cover"
        />
      )}
      <div
        className={`relative flex h-full flex-col gap-3 p-3 ${video ? '' : 'bg-superficie-elevada'}`}
        style={fundo}
      >
        <p className="m-0 truncate text-sm font-semibold">
          <span className="text-primaria">Psixia</span> · {nome}
        </p>
        {video ? (
          <div className="flex items-center gap-2 text-xs">
            <label htmlFor="cobertura" className="shrink-0">
              Anotações
            </label>
            <input
              id="cobertura"
              type="range"
              min={10}
              max={95}
              value={cobertura}
              onChange={(e) => setCobertura(Number(e.target.value))}
              aria-label="Quanto as anotações cobrem o vídeo"
              className="min-w-0 flex-1 accent-primaria"
            />
            <button
              type="button"
              onClick={() => setVideo(null)}
              className="shrink-0 font-medium text-primaria"
            >
              Tirar o vídeo
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => void verChamada()}
            className="w-fit text-xs font-medium text-primaria"
          >
            Ver o paciente por trás das anotações
          </button>
        )}
        {erro && (
          <p className="m-0 text-xs text-perigo" role="alert">
            {erro}
          </p>
        )}
        {children}
        <p className="m-0 text-[11px] text-texto-suave">
          Salvo sozinho como rascunho. Ao fechar esta janela, tudo continua na ficha.
          {video && ' O vídeo fica só nesta tela: nada é gravado.'}
        </p>
      </div>
    </div>
  );
}
