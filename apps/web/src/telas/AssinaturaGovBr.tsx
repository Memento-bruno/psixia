// Assinatura gov.br assistida (06/11/2026): o Psixia baixa o PDF do documento e abre o assinador
// do gov.br em outra aba; a psicóloga assina lá e traz o PDF assinado de volta (arrastando ou
// escolhendo o arquivo). O aparelho confere que o PDF tem assinatura e não mudou depois, guarda o
// PDF no lugar do documento e mostra o selo "Assinado no gov.br por… em…". Nada vai para servidor.
import { Botao, estiloBotao, Info } from '@psixia/ui';
import { Download, ExternalLink, FileSignature, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { type DragEvent, useState } from 'react';
import { textoDoSelo } from '../app/assinaturaPdf';
import { pedir } from '../banco/cliente';
import type { DocumentoEmitido } from '../banco/profissional';
import { baixarArquivo, baixarAssinado, baixarDeNovo, entregar } from '../documentos/emitir';

export const ASSINADOR = 'https://assinador.iti.br';
const VALIDAR = 'https://validar.iti.gov.br';

/** Abre o assinador do gov.br em outra aba. Tem de ser chamado direto no toque (bloqueio de janelas). */
export function abrirAssinador(): void {
  window.open(ASSINADOR, '_blank', 'noopener,noreferrer');
}

/** O que vale a assinatura do gov.br e o que o Psixia confere. */
export function InfoAssinatura() {
  return (
    <Info rotulo="Sobre a assinatura do gov.br">
      A assinatura do gov.br é gratuita e vale como assinatura eletrônica avançada (Lei
      14.063/2020), com validade jurídica. O CFP aceita documentos psicológicos digitais assinados
      assim. Use a conta gov.br nível prata ou ouro. O Psixia confere, no próprio aparelho, que o
      PDF tem assinatura e não foi mudado depois de assinado; ele não consulta a internet. Para uma
      conferência oficial, use o validar.iti.gov.br.
    </Info>
  );
}

/**
 * Link "Assinar no gov.br" logo depois de gerar um documento: abre o assinador e, se vier o
 * arquivo, já baixa o PDF para enviar lá.
 */
export function ComoAssinar({ arquivo }: { arquivo?: File }) {
  return (
    <span className="inline-flex items-center gap-1">
      <a
        href={ASSINADOR}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => arquivo && baixarArquivo(arquivo)}
        className={estiloBotao({ variante: 'link', tamanho: 'medio' })}
      >
        <ExternalLink size={14} aria-hidden />
        Assinar no gov.br
      </a>
      <Info rotulo="Como assinar grátis pelo gov.br">
        1. Toque em "Assinar no gov.br": o PDF é baixado e o assinador abre em outra aba. 2. Entre
        com a sua conta gov.br (prata ou ouro), envie o PDF, posicione a assinatura e baixe o PDF
        assinado. 3. Volte aqui e, na lista de emitidos, toque em "Anexar o PDF assinado". A
        assinatura do gov.br vale como assinatura eletrônica avançada e é gratuita.
      </Info>
    </span>
  );
}

/** Selo da lista: "Assinado no gov.br por Fulana em 06/11/2026". */
export function SeloAssinatura({ d }: { d: DocumentoEmitido }) {
  if (!d.assinado) return null;
  return (
    <span className="inline-flex min-w-0 items-center gap-1 rounded bg-sucesso-fundo px-1.5 py-0.5 text-[11px] font-semibold text-sucesso">
      <ShieldCheck size={12} aria-hidden className="shrink-0" />
      <span className="min-w-0">{textoDoSelo(d.assinaturas)}</span>
    </span>
  );
}

/** Baixa o PDF do documento e abre o assinador. */
export async function assinarNoGovBr(d: DocumentoEmitido): Promise<void> {
  abrirAssinador();
  if (d.podeBaixar) baixarArquivo(await baixarDeNovo(d.id));
}

/** O painel de assinatura de um documento emitido: passos, anexar (arrastar ou escolher) e o selo. */
export function PainelAssinatura({
  d,
  nome,
  aoMudar,
}: {
  d: DocumentoEmitido;
  nome: string;
  aoMudar: () => void;
}) {
  const [conferindo, setConferindo] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const [aviso, setAviso] = useState<{ erro: boolean; texto: string }>();

  async function anexar(arquivo: File | undefined) {
    if (!arquivo) return;
    setConferindo(true);
    setAviso(undefined);
    try {
      const pdf = new Uint8Array(await arquivo.arrayBuffer());
      await pedir('anexarAssinado', { id: d.id, pdf });
      setAviso({ erro: false, texto: 'PDF assinado conferido e guardado no lugar do documento.' });
      aoMudar();
    } catch (e) {
      setAviso({ erro: true, texto: (e as Error).message });
    } finally {
      setConferindo(false);
    }
  }

  async function fazer(acao: () => Promise<unknown>) {
    setAviso(undefined);
    try {
      await acao();
    } catch (e) {
      setAviso({ erro: true, texto: (e as Error).message });
    }
  }

  function soltar(e: DragEvent) {
    e.preventDefault();
    setArrastando(false);
    void anexar(e.dataTransfer.files[0]);
  }

  const zona = (
    <label
      onDragOver={(e) => {
        e.preventDefault();
        setArrastando(true);
      }}
      onDragLeave={() => setArrastando(false)}
      onDrop={soltar}
      className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed p-4 text-center text-sm ${arrastando ? 'border-primaria bg-info-fundo' : 'border-borda'}`}
    >
      <Upload size={20} aria-hidden className="text-texto-suave" />
      <span className="text-texto-suave">
        {conferindo ? 'Conferindo a assinatura…' : 'Arraste o PDF assinado para cá ou'}
      </span>
      <span className={estiloBotao({ variante: 'primaria', tamanho: 'medio' })}>
        {d.assinado ? 'Trocar o PDF assinado' : 'Anexar o PDF assinado'}
      </span>
      <input
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        aria-label={`Anexar o PDF assinado de ${nome}`}
        disabled={conferindo}
        onChange={(e) => {
          void anexar(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </label>
  );

  return (
    <section
      aria-label={`Assinatura de ${nome}`}
      className="flex flex-col gap-3 rounded-xl border border-borda bg-superficie p-3 md:ml-[30px]"
    >
      <h4 className="m-0 flex items-center gap-1.5 text-sm font-semibold">
        <FileSignature size={16} aria-hidden className="text-primaria" />
        {d.assinado ? 'Documento assinado' : 'Assinar no gov.br'}
        <InfoAssinatura />
      </h4>
      {d.assinado ? (
        <>
          <p className="m-0 flex items-center gap-1.5 text-sm">
            <ShieldCheck size={16} aria-hidden className="shrink-0 text-sucesso" />
            {textoDoSelo(d.assinaturas)}
          </p>
          <div className="flex flex-wrap gap-2">
            <Botao
              tamanho="medio"
              variante="suave"
              onClick={() => void fazer(async () => entregar(await baixarAssinado(d.id)))}
            >
              <Download size={16} aria-hidden />
              Baixar o PDF assinado
            </Botao>
            {d.podeBaixar && (
              <Botao
                tamanho="medio"
                variante="fantasma"
                onClick={() => void fazer(async () => entregar(await baixarDeNovo(d.id)))}
              >
                Baixar sem assinatura
              </Botao>
            )}
            <a
              href={VALIDAR}
              target="_blank"
              rel="noopener noreferrer"
              className={estiloBotao({ variante: 'link', tamanho: 'medio' })}
            >
              <ExternalLink size={14} aria-hidden />
              Conferir no validar.iti.gov.br
            </a>
            <Botao
              tamanho="medio"
              variante="apagar"
              aria-label="Tirar o PDF assinado"
              onClick={() =>
                void fazer(async () => {
                  await pedir('removerAssinado', { id: d.id });
                  aoMudar();
                })
              }
            >
              <Trash2 size={16} aria-hidden />
            </Botao>
          </div>
          {zona}
        </>
      ) : (
        <>
          <ol className="m-0 flex list-decimal flex-col gap-1 pl-5 text-sm">
            <li>
              {d.podeBaixar
                ? 'O PDF foi baixado e o assinador do gov.br abriu em outra aba.'
                : 'Abra o assinador do gov.br com o PDF que você tem deste documento.'}{' '}
              <Botao
                tamanho="pequeno"
                variante="link"
                onClick={() => void fazer(() => assinarNoGovBr(d))}
              >
                {d.podeBaixar ? 'Baixar e abrir de novo' : 'Abrir o assinador'}
              </Botao>
            </li>
            <li>
              Entre com a conta gov.br (prata ou ouro), envie o PDF, posicione a assinatura e
              assine.
            </li>
            <li>Baixe o PDF assinado e traga para cá.</li>
          </ol>
          {zona}
        </>
      )}
      {aviso && (
        <p
          className={`m-0 text-sm ${aviso.erro ? 'text-perigo' : 'text-texto-suave'}`}
          role={aviso.erro ? 'alert' : 'status'}
        >
          {aviso.texto}
        </p>
      )}
    </section>
  );
}
