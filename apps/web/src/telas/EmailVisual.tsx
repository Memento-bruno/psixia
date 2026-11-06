// Editor do e-mail com visual das campanhas (pedido do Bruno, 30/10): blocos que se empilham
// (título, texto, imagem com link, botão, divisor, espaço), cor, logo da clínica e a prévia ao lado.

import { Botao, CampoTexto, estiloBotao, Info } from '@psixia/ui';
import {
  ArrowDown,
  ArrowUp,
  Heading,
  Image as IconeImagem,
  Minus,
  MousePointerClick,
  MoveVertical,
  Pilcrow,
  Trash2,
} from 'lucide-react';
import { type ReactNode, useMemo, useRef, useState } from 'react';
import {
  type Bloco,
  type DadosEnvio,
  type EmailVisual,
  type ImagemEmail,
  linkValido,
  MAX_BYTES_IMAGEM,
  MAX_IMAGENS,
  montarHtml,
  problemasDoVisual,
} from '../app/emailVisual';
import { temMetadados } from '../app/imagens';
import { EXEMPLO_SESSAO } from '../app/variaveisSessao';
import { BotaoVariaveis } from './BotaoVariaveis';

const NOME_BLOCO: Record<Bloco['tipo'], string> = {
  titulo: 'Título',
  texto: 'Texto',
  imagem: 'Imagem',
  botao: 'Botão',
  divisor: 'Divisor',
  espaco: 'Espaço',
};

const ICONE: Record<Bloco['tipo'], typeof Heading> = {
  titulo: Heading,
  texto: Pilcrow,
  imagem: IconeImagem,
  botao: MousePointerClick,
  divisor: Minus,
  espaco: MoveVertical,
};

/** Largura de sobra para telas de alta densidade (o e-mail mostra a imagem com 552 px). */
const LARGURA_MAX = 1200;

export function paraBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/**
 * Reduz a foto no próprio aparelho: o e-mail leva a imagem dentro dele, e e-mail pesado demora e
 * cai no spam. GIF (pode ser animado) e PNG pequenos vão como estão.
 */
export async function reduzirImagem(arquivo: File): Promise<ImagemEmail> {
  if ((arquivo.type === 'image/gif' || arquivo.type === 'image/png') && arquivo.size <= 300_000) {
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    // PNG com EXIF ou textos (06/11) é redesenhado abaixo, como as fotos.
    if (!temMetadados(bytes, arquivo.type))
      return { mime: arquivo.type, base64: paraBase64(bytes) };
  }
  const bitmap = await createImageBitmap(arquivo);
  const escala = Math.min(1, LARGURA_MAX / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * escala);
  canvas.height = Math.round(bitmap.height * escala);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Não deu para ler a imagem.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  for (const qualidade of [0.85, 0.7, 0.55]) {
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', qualidade));
    if (blob && blob.size <= MAX_BYTES_IMAGEM)
      return { mime: 'image/jpeg', base64: paraBase64(new Uint8Array(await blob.arrayBuffer())) };
  }
  throw new Error('A imagem ficou grande demais mesmo reduzida. Escolha outra.');
}

/** Título ou texto de um bloco, com o botão que insere as variáveis no cursor. */
function TextoComVariaveis({
  longo,
  valor,
  aoMudar,
  lembrete,
}: {
  longo: boolean;
  valor: string;
  aoMudar: (texto: string) => void;
  lembrete: boolean;
}) {
  const campo = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  return (
    <div className="flex flex-col gap-1.5">
      {longo ? (
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Texto</span>
          <textarea
            ref={campo}
            value={valor}
            rows={4}
            onChange={(e) => aoMudar(e.target.value)}
            className="rounded-ui border border-borda bg-superficie-elevada px-3 py-2 text-sm"
          />
        </label>
      ) : (
        <CampoTexto
          ref={campo}
          rotulo="Título"
          value={valor}
          onChange={(e) => aoMudar(e.target.value)}
        />
      )}
      <BotaoVariaveis campo={campo} valor={valor} aoMudar={aoMudar} lembrete={lembrete} />
    </div>
  );
}

export function EditorVisual({
  visual: v,
  aoMudar,
  marca,
  exemplo,
  lembrete = false,
}: {
  visual: EmailVisual;
  aoMudar: (v: EmailVisual) => void;
  marca: Omit<DadosEnvio, 'nome'>;
  exemplo: string;
  /** No lembrete da sessão de amanhã o botão de variáveis também oferece {data}, {horario} e {link}. */
  lembrete?: boolean;
}) {
  const [erroImagem, setErroImagem] = useState<string>();
  const blocos = v.blocos;
  const mudarBloco = (i: number, b: Bloco) =>
    aoMudar({ ...v, blocos: blocos.map((x, j) => (j === i ? b : x)) });
  const mover = (i: number, d: -1 | 1) => {
    const n = [...blocos];
    const [b] = n.splice(i, 1);
    if (b) n.splice(i + d, 0, b);
    aoMudar({ ...v, blocos: n });
  };
  const tirar = (i: number) => {
    const b = blocos[i];
    const imagens = { ...v.imagens };
    if (b?.tipo === 'imagem') delete imagens[b.id];
    aoMudar({ ...v, blocos: blocos.filter((_, j) => j !== i), imagens });
  };
  const nImagens = blocos.filter((b) => b.tipo === 'imagem').length;
  const adicionar = (tipo: Bloco['tipo']) => {
    const novo: Bloco =
      tipo === 'titulo' || tipo === 'texto'
        ? { tipo, texto: '' }
        : tipo === 'imagem'
          ? { tipo, id: `img${Date.now().toString(36)}`, alt: '', link: '' }
          : tipo === 'botao'
            ? { tipo, texto: 'Agendar um horário', link: '' }
            : { tipo };
    aoMudar({ ...v, blocos: [...blocos, novo] });
  };
  async function escolherImagem(i: number, b: Extract<Bloco, { tipo: 'imagem' }>, f?: File) {
    if (!f) return;
    setErroImagem(undefined);
    try {
      const img = await reduzirImagem(f);
      aoMudar({
        ...v,
        imagens: { ...v.imagens, [b.id]: img },
        blocos: blocos.map((x, j) =>
          j === i ? { ...b, alt: b.alt || f.name.replace(/\.[^.]+$/, '') } : x,
        ),
      });
    } catch (e) {
      setErroImagem((e as Error).message);
    }
  }

  const previa = useMemo(
    () =>
      montarHtml(v, { ...marca, nome: exemplo.split(/\s+/)[0] ?? '', vars: EXEMPLO_SESSAO }, true)
        .html,
    [v, marca, exemplo],
  );
  const problemas = problemasDoVisual(v);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm">
            Cor
            <input
              type="color"
              aria-label="Cor do e-mail"
              value={/^#[0-9a-f]{6}$/i.test(v.cor) ? v.cor : marca.corClinica}
              onChange={(e) => aoMudar({ ...v, cor: e.target.value })}
              className="h-9 w-12 cursor-pointer rounded-ui border border-borda bg-transparent"
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={v.logo}
              onChange={(e) => aoMudar({ ...v, logo: e.target.checked })}
              className="size-4 accent-[var(--primaria)]"
            />
            Logo da clínica no alto
            {!marca.logo && (
              <span className="text-xs text-texto-suave">(cadastre em Dados profissionais)</span>
            )}
          </label>
        </div>
        <ol aria-label="Blocos do e-mail" className="m-0 flex list-none flex-col gap-2 p-0">
          {blocos.map((b, i) => {
            const Icone = ICONE[b.tipo];
            return (
              <li
                // biome-ignore lint/suspicious/noArrayIndexKey: blocos não têm id e mudam de lugar só pelos botões
                key={i}
                className="flex flex-col gap-2 rounded-ui border border-borda p-2.5"
              >
                <div className="flex items-center gap-2">
                  <Icone size={15} aria-hidden className="text-texto-suave" />
                  <span className="flex-1 text-xs font-semibold">{NOME_BLOCO[b.tipo]}</span>
                  <BotaoIcone
                    rotulo={`Subir ${NOME_BLOCO[b.tipo]}`}
                    desligado={i === 0}
                    aoTocar={() => mover(i, -1)}
                  >
                    <ArrowUp size={15} aria-hidden />
                  </BotaoIcone>
                  <BotaoIcone
                    rotulo={`Descer ${NOME_BLOCO[b.tipo]}`}
                    desligado={i === blocos.length - 1}
                    aoTocar={() => mover(i, 1)}
                  >
                    <ArrowDown size={15} aria-hidden />
                  </BotaoIcone>
                  <BotaoIcone rotulo={`Tirar ${NOME_BLOCO[b.tipo]}`} aoTocar={() => tirar(i)}>
                    <Trash2 size={15} aria-hidden />
                  </BotaoIcone>
                </div>
                {(b.tipo === 'titulo' || b.tipo === 'texto') && (
                  <TextoComVariaveis
                    longo={b.tipo === 'texto'}
                    valor={b.texto}
                    aoMudar={(texto) => mudarBloco(i, { ...b, texto })}
                    lembrete={lembrete}
                  />
                )}
                {b.tipo === 'imagem' && (
                  <>
                    <label className="flex flex-col gap-1 text-sm">
                      <span className="font-medium">
                        {v.imagens[b.id] ? 'Trocar a imagem' : 'Escolher a imagem'}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/gif,image/webp"
                        onChange={(e) => void escolherImagem(i, b, e.target.files?.[0])}
                        className="text-sm"
                      />
                    </label>
                    <CampoTexto
                      rotulo="Link ao tocar na imagem (opcional)"
                      placeholder="https://"
                      value={b.link}
                      onChange={(e) => mudarBloco(i, { ...b, link: e.target.value })}
                      {...(linkValido(b.link)
                        ? {}
                        : { erro: 'Use um endereço que comece com https://.' })}
                    />
                    <CampoTexto
                      rotulo="Descrição da imagem"
                      ajuda="Aparece quando o e-mail bloqueia imagens e para quem usa leitor de tela."
                      value={b.alt}
                      onChange={(e) => mudarBloco(i, { ...b, alt: e.target.value })}
                    />
                  </>
                )}
                {b.tipo === 'botao' && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <CampoTexto
                      rotulo="Texto do botão"
                      value={b.texto}
                      onChange={(e) => mudarBloco(i, { ...b, texto: e.target.value })}
                    />
                    <CampoTexto
                      rotulo="Link do botão"
                      placeholder="https://"
                      value={b.link}
                      onChange={(e) => mudarBloco(i, { ...b, link: e.target.value })}
                      {...(linkValido(b.link)
                        ? {}
                        : { erro: 'Use um endereço que comece com https://.' })}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        <div className="flex flex-wrap gap-1.5">
          {(['titulo', 'texto', 'imagem', 'botao', 'divisor', 'espaco'] as const).map((t) => {
            const Icone = ICONE[t];
            return (
              <Botao
                key={t}
                tamanho="medio"
                onClick={() => adicionar(t)}
                disabled={t === 'imagem' && nImagens >= MAX_IMAGENS}
              >
                <Icone size={15} aria-hidden />+ {NOME_BLOCO[t]}
              </Botao>
            );
          })}
        </div>
        <p className="m-0 flex items-center gap-1.5 text-xs text-texto-suave">
          Como montar o e-mail
          <Info rotulo="Como montar o e-mail">
            {'{nome}'} vira o primeiro nome do paciente. A assinatura (seu nome e CRP) e a frase
            para pedir para não receber entram sozinhas no fim. Até {MAX_IMAGENS} imagens, reduzidas
            aqui mesmo e enviadas dentro do e-mail. Dica: um botão com link do WhatsApp
            (https://wa.me/55…) ou da sua agenda facilita a resposta.
          </Info>
        </p>
        {(erroImagem || problemas.length > 0) && (
          <ul
            role="alert"
            className="m-0 list-disc rounded-ui bg-aviso-fundo py-2 pr-2 pl-6 text-sm text-aviso"
          >
            {erroImagem && <li>{erroImagem}</li>}
            {problemas.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-xs font-semibold text-texto-suave">Prévia do e-mail</span>
        {/* sandbox vazio: a prévia não roda nada nem abre links. */}
        <iframe
          title="Prévia do e-mail"
          sandbox=""
          srcDoc={previa}
          className="h-[560px] w-full rounded-ui border border-borda bg-white"
        />
      </div>
    </div>
  );
}

function BotaoIcone({
  rotulo,
  desligado,
  aoTocar,
  children,
}: {
  rotulo: string;
  desligado?: boolean;
  aoTocar: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={rotulo}
      title={rotulo}
      disabled={desligado}
      onClick={aoTocar}
      className={estiloBotao({ variante: 'fantasma', tamanho: 'pequeno', icone: true })}
    >
      {children}
    </button>
  );
}
