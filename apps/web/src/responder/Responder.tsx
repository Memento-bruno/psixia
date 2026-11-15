// A página que o paciente abre pelo link (ADR 0026). Lê o pedido do fragmento do endereço, mostra
// as perguntas, cifra a resposta com a chave pública do pedido e entrega um link de volta (para
// mandar pelo WhatsApp ou e-mail) e um arquivo .psixia-resposta. Nada sai daqui sem cifra, e nada
// vai para servidor nenhum.
import {
  cpfValido,
  type DadosResposta,
  type DiaDiario,
  EXTENSAO_RESPOSTA,
  hojeLocal,
  juntarDiario,
  lerPedidoLink,
  limparDiario,
  type PedidoLink,
  pedidoVencido,
  ROTULOS_HUMOR,
  sha256Hex,
  type Rubrica as Tracos,
  textoAssinado,
  type ValorEnvelope,
  valorPreenchido,
} from '@psixia/core';
import { lerFragmento, selarResposta } from '@psixia/crypto/envelope';
import { Botao, CampoArea, CampoTexto, estiloBotao, Info, SeloPsixia } from '@psixia/ui';
import {
  Angry,
  Check,
  Copy,
  Download,
  Frown,
  Laugh,
  Lock,
  type LucideIcon,
  Meh,
  MessageCircle,
  Send,
  Share2,
  Smile,
  TriangleAlert,
} from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { CampoResposta, campoVisivel } from './Campos';
import { Rubrica } from './Rubrica';

/** Erro que a área do paciente mostra como veio (ex.: a internet caiu ao mandar). */
export class ErroDaArea extends Error {}

/** Acima disso o link fica grande demais para o WhatsApp abrir: vai só o arquivo. */
export const LIMITE_LINK = 7000;

type Estado =
  | { fase: 'lendo' }
  | { fase: 'erro'; mensagem: string }
  | { fase: 'vencido'; pedido: PedidoLink }
  | { fase: 'respondendo'; pedido: PedidoLink }
  | { fase: 'enviado'; pedido: PedidoLink; envelope: string };

const dataCurta = (iso: string) =>
  new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });

export function Responder() {
  const [estado, setEstado] = useState<Estado>({ fase: 'lendo' });

  useEffect(() => {
    const ler = async () => {
      const frag = location.hash.slice(1);
      if (!frag) {
        setEstado({ fase: 'erro', mensagem: 'Este endereço chegou sem o pedido.' });
        return;
      }
      try {
        const pedido = lerPedidoLink(await lerFragmento(frag));
        document.title = `Psixia · ${pedido.titulo}`;
        setEstado(
          pedidoVencido(pedido.exp) ? { fase: 'vencido', pedido } : { fase: 'respondendo', pedido },
        );
      } catch {
        setEstado({
          fase: 'erro',
          mensagem: 'O link chegou cortado ou alterado.',
        });
      }
    };
    void ler();
    window.addEventListener('hashchange', ler);
    return () => window.removeEventListener('hashchange', ler);
  }, []);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-4 px-4 pt-4 pb-10">
      <header className="flex items-center gap-2.5">
        <SeloPsixia tamanho={32} />
        <span className="text-base font-bold">Psixia</span>
        <span className="ml-auto inline-flex items-center gap-1 text-xs text-texto-suave">
          <Lock size={14} aria-hidden /> Resposta protegida
          <Info rotulo="Como suas respostas são protegidas">
            Suas respostas são trancadas aqui mesmo, no seu aparelho, antes de sair. Só o Psixia da
            sua psicóloga tem a chave para abrir. Nada fica guardado em servidor.
          </Info>
        </span>
      </header>
      {estado.fase === 'lendo' && <p className="text-sm text-texto-suave">Abrindo o pedido…</p>}
      {estado.fase === 'erro' && (
        <Aviso titulo="Não deu para abrir">
          {estado.mensagem} Peça um link novo para quem mandou.
        </Aviso>
      )}
      {estado.fase === 'vencido' && (
        <Aviso titulo="Este pedido venceu">
          Ele valia até {dataCurta(estado.pedido.exp)}. Peça um link novo para{' '}
          {estado.pedido.de || 'sua psicóloga'}.
        </Aviso>
      )}
      {estado.fase === 'respondendo' && (
        <Pedido
          pedido={estado.pedido}
          aoEnviar={(envelope) => {
            setEstado({ fase: 'enviado', pedido: estado.pedido, envelope });
            window.scrollTo({ top: 0 });
          }}
        />
      )}
      {estado.fase === 'enviado' && (
        <Enviado
          pedido={estado.pedido}
          envelope={estado.envelope}
          voltar={
            estado.pedido.conteudo.tipo === 'diario'
              ? () => setEstado({ fase: 'respondendo', pedido: estado.pedido })
              : undefined
          }
        />
      )}
    </div>
  );
}

function Aviso({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="flex gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4">
      <TriangleAlert size={20} className="mt-0.5 shrink-0 text-aviso" aria-hidden />
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-lg font-bold">{titulo}</h1>
        <p className="m-0 text-sm leading-relaxed text-texto-suave">{children}</p>
      </div>
    </section>
  );
}

function Cartao({ children, titulo }: { children: ReactNode; titulo?: string | undefined }) {
  return (
    <section
      aria-label={titulo}
      className="flex flex-col gap-4 rounded-2xl border border-borda bg-superficie-elevada p-4 md:p-5"
    >
      {titulo && <h2 className="m-0 text-base font-bold">{titulo}</h2>}
      {children}
    </section>
  );
}

/**
 * O pedido para responder: a página do link (0026) e a área do paciente (0029) usam o mesmo.
 * `iniciais`: o "Meu cadastro" da área já vem preenchido com o que está na ficha.
 */
export function Pedido({
  pedido,
  aoEnviar,
  iniciais,
  saudacao = true,
}: {
  pedido: PedidoLink;
  aoEnviar: (envelope: string, dados: DadosResposta) => void | Promise<void>;
  iniciais?: Record<string, ValorEnvelope> | undefined;
  saudacao?: boolean;
}) {
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar(dados: DadosResposta | string) {
    if (typeof dados === 'string') {
      setErro(dados);
      return;
    }
    setErro('');
    setEnviando(true);
    try {
      await aoEnviar(await selarResposta(pedido.k, pedido.id, dados), dados);
    } catch (e) {
      if (e instanceof ErroDaArea) {
        setErro(e.message);
        return;
      }
      setErro('Não deu para preparar a resposta. Tente de novo.');
    } finally {
      setEnviando(false);
    }
  }

  const c = pedido.conteudo;
  return (
    <>
      <section className="flex flex-col gap-1">
        {saudacao && (
          <p className="m-0 text-sm text-texto-suave">
            {pedido.para ? `Olá, ${pedido.para}!` : 'Olá!'}{' '}
            {pedido.de ? `${pedido.de} pediu que você responda:` : 'Pediram que você responda:'}
          </p>
        )}
        <h1 className="m-0 text-xl font-bold">{pedido.titulo}</h1>
        <p className="m-0 text-xs text-texto-suave">Vale até {dataCurta(pedido.exp)}.</p>
      </section>
      {c.tipo === 'cadastro' && (
        <Formulario
          secoes={c.secoes}
          tipo="cadastro"
          iniciais={iniciais}
          enviando={enviando}
          enviar={enviar}
        />
      )}
      {c.tipo === 'tarefa' && (
        <Formulario
          secoes={[{ titulo: '', campos: c.campos }]}
          instrucao={c.instrucao}
          tipo="tarefa"
          enviando={enviando}
          enviar={enviar}
        />
      )}
      {c.tipo === 'questionario' && (
        <Questionario conteudo={c} enviando={enviando} enviar={enviar} />
      )}
      {c.tipo === 'termo' && <Termo conteudo={c} enviando={enviando} enviar={enviar} />}
      {c.tipo === 'diario' && (
        <Diario pedido={pedido} instrucao={c.instrucao} enviando={enviando} enviar={enviar} />
      )}
      {erro && (
        <p role="alert" className="m-0 rounded-ui bg-perigo-fundo p-3 text-sm text-perigo">
          {erro}
        </p>
      )}
    </>
  );
}

type Enviar = (dados: DadosResposta | string) => void;

function BotaoEnviar({ enviando, onClick }: { enviando: boolean; onClick: () => void }) {
  return (
    <Botao variante="primaria" onClick={onClick} disabled={enviando} className="w-full sm:w-fit">
      <Send size={16} aria-hidden /> {enviando ? 'Preparando…' : 'Enviar respostas'}
    </Botao>
  );
}

function Formulario({
  secoes,
  instrucao,
  tipo,
  iniciais,
  enviando,
  enviar,
}: {
  secoes: { titulo: string; campos: import('@psixia/core').CampoEnvelope[] }[];
  instrucao?: string;
  tipo: 'cadastro' | 'tarefa';
  iniciais?: Record<string, ValorEnvelope> | undefined;
  enviando: boolean;
  enviar: Enviar;
}) {
  const [valores, setValores] = useState<Record<string, ValorEnvelope>>(iniciais ?? {});
  return (
    <>
      {instrucao && (
        <p className="m-0 rounded-2xl bg-info-fundo p-4 text-sm leading-relaxed whitespace-pre-wrap">
          {instrucao}
        </p>
      )}
      {secoes.map((s, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a ordem das seções não muda
        <Cartao key={i} titulo={s.titulo || undefined}>
          {s.campos
            .filter((c) => campoVisivel(c, valores))
            .map((c) => (
              <CampoResposta
                key={c.id}
                campo={c}
                valor={valores[c.id]}
                aoMudar={(v) => setValores((x) => ({ ...x, [c.id]: v }))}
              />
            ))}
        </Cartao>
      ))}
      <BotaoEnviar
        enviando={enviando}
        onClick={() => {
          const preenchidos = Object.fromEntries(
            Object.entries(valores).filter(([, v]) => valorPreenchido(v)),
          );
          enviar(
            Object.keys(preenchidos).length === 0
              ? 'Responda pelo menos uma pergunta antes de enviar.'
              : { tipo, valores: preenchidos },
          );
        }}
      />
    </>
  );
}

function Questionario({
  conteudo,
  enviando,
  enviar,
}: {
  conteudo: Extract<PedidoLink['conteudo'], { tipo: 'questionario' }>;
  enviando: boolean;
  enviar: Enviar;
}) {
  const [respostas, setRespostas] = useState<Record<string, number>>({});
  const faltam = conteudo.itens.filter((i) => respostas[i.id] === undefined).length;
  return (
    <>
      {conteudo.instrucao && (
        <p className="m-0 rounded-2xl bg-info-fundo p-4 text-sm leading-relaxed whitespace-pre-wrap">
          {conteudo.instrucao}
        </p>
      )}
      {conteudo.itens.map((item, n) => {
        const opcoes = item.opcoes?.length ? item.opcoes : conteudo.opcoes;
        return (
          <Cartao key={item.id}>
            <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
              <legend className="mb-2 p-0 text-sm font-semibold">
                {n + 1}. {item.texto}
              </legend>
              {opcoes.map((o, i) => (
                <label
                  // biome-ignore lint/suspicious/noArrayIndexKey: a resposta é o índice
                  key={i}
                  className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-ui border px-3 py-2 text-sm ${
                    respostas[item.id] === i
                      ? 'border-primaria bg-info-fundo font-semibold'
                      : 'border-borda'
                  }`}
                >
                  <input
                    type="radio"
                    name={item.id}
                    checked={respostas[item.id] === i}
                    onChange={() => setRespostas((r) => ({ ...r, [item.id]: i }))}
                    className="size-4 accent-[var(--primaria)]"
                  />
                  {o}
                </label>
              ))}
            </fieldset>
          </Cartao>
        );
      })}
      <BotaoEnviar
        enviando={enviando}
        onClick={() =>
          enviar(
            faltam > 0
              ? `Falta responder ${faltam} ${faltam === 1 ? 'pergunta' : 'perguntas'}.`
              : { tipo: 'questionario', respostas },
          )
        }
      />
    </>
  );
}

function Termo({
  conteudo,
  enviando,
  enviar,
}: {
  conteudo: Extract<PedidoLink['conteudo'], { tipo: 'termo' }>;
  enviando: boolean;
  enviar: Enviar;
}) {
  const [li, setLi] = useState(false);
  const [nome, setNome] = useState('');
  const [cpf, setCpf] = useState('');
  const [rubrica, setRubrica] = useState<Tracos>([]);
  return (
    <>
      <Cartao titulo={conteudo.titulo}>
        <div className="max-h-[60vh] overflow-y-auto rounded-ui bg-superficie p-3 text-sm leading-relaxed whitespace-pre-wrap">
          {conteudo.texto}
        </div>
      </Cartao>
      <Cartao titulo="Assinatura">
        <label className="flex min-h-11 cursor-pointer items-start gap-2.5 text-sm">
          <input
            type="checkbox"
            checked={li}
            onChange={(e) => setLi(e.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-[var(--primaria)]"
          />
          Li o texto acima e concordo com ele.
        </label>
        <CampoTexto
          rotulo="Seu nome completo"
          value={nome}
          autoComplete="name"
          onChange={(e) => setNome(e.target.value)}
        />
        <CampoTexto
          rotulo="Seu CPF"
          value={cpf}
          inputMode="numeric"
          ajuda="Só os números ou com pontos, como preferir."
          onChange={(e) => setCpf(e.target.value)}
        />
        <Rubrica valor={rubrica} aoMudar={setRubrica} />
        <p className="m-0 text-xs text-texto-suave">
          Ao enviar, guardamos a data e a hora e um código que comprova exatamente o texto que você
          leu (assinatura eletrônica simples, Lei 14.063/2020).
        </p>
      </Cartao>
      <BotaoEnviar
        enviando={enviando}
        onClick={async () => {
          if (!li) return enviar('Marque que leu e concorda com o texto.');
          if (nome.trim().split(/\s+/).length < 2) return enviar('Digite seu nome completo.');
          if (!cpfValido(cpf)) return enviar('Confira o CPF: os números não batem.');
          if (rubrica.length === 0) return enviar('Desenhe sua rubrica no quadro.');
          enviar({
            tipo: 'termo',
            nome: nome.trim(),
            cpf: cpf.replace(/\D/g, ''),
            assinadoEm: new Date().toISOString(),
            hash: await sha256Hex(textoAssinado(conteudo.titulo, conteudo.texto)),
            rubrica,
          });
        }}
      />
    </>
  );
}

// ─── Diário de humor: fica no navegador do paciente até ele enviar ────────────────────────────

const ICONES_HUMOR: LucideIcon[] = [Angry, Frown, Meh, Smile, Laugh];
const chaveDiario = (id: string) => `psixia.diario.${id}`;

function lerDiarioLocal(id: string): DiaDiario[] {
  try {
    return limparDiario(JSON.parse(localStorage.getItem(chaveDiario(id)) ?? '[]'));
  } catch {
    return [];
  }
}

function guardarDiarioLocal(id: string, dias: DiaDiario[]): boolean {
  try {
    localStorage.setItem(chaveDiario(id), JSON.stringify(dias));
    return true;
  } catch {
    return false;
  }
}

function Diario({
  pedido,
  instrucao,
  enviando,
  enviar,
}: {
  pedido: PedidoLink;
  instrucao: string;
  enviando: boolean;
  enviar: Enviar;
}) {
  const [dias, setDias] = useState<DiaDiario[]>(() => lerDiarioLocal(pedido.id));
  const hoje = hojeLocal();
  const [data, setData] = useState(hoje);
  const doDia = dias.find((d) => d.data === data);
  const [humor, setHumor] = useState<number | null>(doDia?.humor ?? null);
  const [sono, setSono] = useState(doDia?.sono?.toString() ?? '');
  const [nota, setNota] = useState(doDia?.nota ?? '');
  const [aviso, setAviso] = useState('');

  function trocarDia(nova: string) {
    const d = dias.find((x) => x.data === nova);
    setData(nova);
    setHumor(d?.humor ?? null);
    setSono(d?.sono?.toString() ?? '');
    setNota(d?.nota ?? '');
    setAviso('');
  }

  const recentes = useMemo(() => [...dias].reverse().slice(0, 14), [dias]);

  function guardar() {
    if (humor === null) {
      setAviso('Escolha como foi seu humor.');
      return;
    }
    const n = sono.trim() === '' ? null : Number(sono.replace(',', '.'));
    const novos = juntarDiario(dias, [
      {
        data,
        humor,
        sono: n !== null && Number.isFinite(n) && n >= 0 && n <= 24 ? n : null,
        nota: nota.trim() || null,
      },
    ]);
    setDias(novos);
    setAviso(
      guardarDiarioLocal(pedido.id, novos)
        ? 'Dia guardado neste aparelho.'
        : 'Este navegador não deixa guardar. Envie antes de fechar a página.',
    );
  }

  return (
    <>
      <p className="m-0 rounded-2xl bg-info-fundo p-4 text-sm leading-relaxed">{instrucao}</p>
      <Cartao titulo="Como foi o dia">
        <CampoTexto
          rotulo="Dia"
          type="date"
          value={data}
          max={hoje}
          onChange={(e) => trocarDia(e.target.value || hoje)}
        />
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="mb-2 p-0 text-sm font-medium">Humor</legend>
          <div className="grid grid-cols-5 gap-1.5">
            {ROTULOS_HUMOR.map((r, i) => {
              const Icone = ICONES_HUMOR[i] ?? Meh;
              const ativo = humor === i + 1;
              return (
                <button
                  key={r}
                  type="button"
                  aria-pressed={ativo}
                  onClick={() => setHumor(i + 1)}
                  className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-ui border px-1 text-[11px] leading-tight ${
                    ativo
                      ? 'border-primaria bg-info-fundo font-semibold text-primaria'
                      : 'border-borda text-texto-suave'
                  }`}
                >
                  <Icone size={22} aria-hidden />
                  {r}
                </button>
              );
            })}
          </div>
        </fieldset>
        <CampoTexto
          rotulo="Horas de sono"
          type="number"
          inputMode="decimal"
          min={0}
          max={24}
          step={0.5}
          value={sono}
          onChange={(e) => setSono(e.target.value)}
        />
        <CampoArea
          rotulo="Quer anotar algo? (opcional)"
          value={nota}
          maxLength={1000}
          onChange={(e) => setNota(e.target.value)}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Botao variante="secundaria" onClick={guardar}>
            <Check size={16} aria-hidden /> Guardar o dia
          </Botao>
          {aviso && (
            <span role="status" className="text-sm text-texto-suave">
              {aviso}
            </span>
          )}
        </div>
      </Cartao>
      {recentes.length > 0 && (
        <Cartao titulo={`Dias guardados (${dias.length})`}>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {recentes.map((d) => (
              <li key={d.data} className="flex flex-wrap items-baseline gap-x-3 text-sm">
                <span className="w-20 font-medium">{d.data.split('-').reverse().join('/')}</span>
                <span>{ROTULOS_HUMOR[d.humor - 1]}</span>
                {d.sono !== null && <span className="text-texto-suave">{d.sono} h de sono</span>}
              </li>
            ))}
          </ul>
          <BotaoEnviar
            enviando={enviando}
            onClick={() => enviar({ tipo: 'diario', dias: limparDiario(dias) })}
          />
        </Cartao>
      )}
    </>
  );
}

// ─── Depois de enviar: o link de volta e o arquivo ────────────────────────────────────────────

function Enviado({
  pedido,
  envelope,
  voltar,
}: {
  pedido: PedidoLink;
  envelope: string;
  voltar: (() => void) | undefined;
}) {
  const link = new URL(`../#/receber/${envelope}`, location.href).href;
  const cabeNoLink = link.length <= LIMITE_LINK;
  const mensagem = `Minhas respostas para "${pedido.titulo}" (protegidas, só abrem no Psixia):\n${link}`;
  const [copiado, setCopiado] = useState(false);
  const nomeArquivo = `resposta-${hojeLocal()}${EXTENSAO_RESPOSTA}`;
  const arquivo = useMemo(
    () => new File([`${envelope}\n`], nomeArquivo, { type: 'application/octet-stream' }),
    [envelope, nomeArquivo],
  );
  const [urlArquivo, setUrlArquivo] = useState('');
  useEffect(() => {
    const u = URL.createObjectURL(arquivo);
    setUrlArquivo(u);
    return () => URL.revokeObjectURL(u);
  }, [arquivo]);
  const podeCompartilhar = typeof navigator.share === 'function';
  const podeCompartilharArquivo = !!navigator.canShare?.({ files: [arquivo] });

  return (
    <>
      <section className="flex flex-col gap-1">
        <h1 className="m-0 flex items-center gap-2 text-xl font-bold">
          <Check size={22} className="text-sucesso" aria-hidden /> Respostas prontas
        </h1>
        <p className="m-0 text-sm leading-relaxed text-texto-suave">
          Elas já estão protegidas. Falta só mandar para {pedido.de || 'sua psicóloga'}
          {cabeNoLink ? ' pelo WhatsApp ou e-mail.' : ': baixe o arquivo e mande como anexo.'}
        </p>
      </section>
      <Cartao>
        {cabeNoLink ? (
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <a
              href={`https://wa.me/?text=${encodeURIComponent(mensagem)}`}
              target="_blank"
              rel="noopener noreferrer"
              className={estiloBotao({ variante: 'primaria' })}
            >
              <MessageCircle size={16} aria-hidden /> Mandar pelo WhatsApp
            </a>
            {podeCompartilhar && (
              <Botao
                onClick={() => void navigator.share({ text: mensagem }).catch(() => undefined)}
              >
                <Share2 size={16} aria-hidden /> Compartilhar
              </Botao>
            )}
            <Botao
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(mensagem);
                  setCopiado(true);
                } catch {
                  setCopiado(false);
                }
              }}
            >
              <Copy size={16} aria-hidden /> {copiado ? 'Copiado' : 'Copiar mensagem'}
            </Botao>
          </div>
        ) : (
          <p className="m-0 text-sm">As respostas ficaram grandes demais para um link.</p>
        )}
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <a
            href={urlArquivo}
            download={nomeArquivo}
            className={estiloBotao({ variante: cabeNoLink ? 'fantasma' : 'primaria' })}
          >
            <Download size={16} aria-hidden /> Baixar arquivo
          </a>
          {podeCompartilharArquivo && (
            <Botao
              variante={cabeNoLink ? 'fantasma' : 'secundaria'}
              onClick={() =>
                void navigator
                  .share({ files: [arquivo], title: nomeArquivo })
                  .catch(() => undefined)
              }
            >
              <Share2 size={16} aria-hidden /> Compartilhar arquivo
            </Botao>
          )}
        </div>
        <textarea
          readOnly
          aria-label="Texto da resposta protegida"
          value={cabeNoLink ? link : envelope}
          rows={3}
          className="w-full resize-none rounded-ui bg-superficie p-2 font-mono text-[11px] text-texto-suave break-all"
          onFocus={(e) => e.currentTarget.select()}
        />
      </Cartao>
      {voltar && (
        <Botao variante="link" className="w-fit" onClick={voltar}>
          Voltar ao diário
        </Botao>
      )}
    </>
  );
}
