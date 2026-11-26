// Seção "De casa" da ficha (envelope cifrado, ADR 0026): pedir ao paciente que responda de casa
// (cadastro e anamnese, questionário, termo, tarefa, diário de humor), mandar o link pelo WhatsApp
// ou e-mail, e ver o que voltou. A cifra e as chaves ficam no worker do banco.
import {
  type DiaDiario,
  dataBr,
  hojeLocal,
  type ModeloTarefa,
  NOME_TIPO_PEDIDO,
  ROTULOS_HUMOR,
  resumoDiario,
  type TipoPedido,
  VALIDADE_PADRAO,
  type ValorEnvelope,
} from '@psixia/core';
import {
  Botao,
  CampoArea,
  CampoEscolha,
  CampoTexto,
  Etiqueta,
  estiloBotao,
  Info,
} from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import {
  BookOpen,
  ClipboardCheck,
  ClipboardList,
  Copy,
  FileSignature,
  Inbox,
  type LucideIcon,
  Mail,
  MessageCircle,
  NotebookPen,
  Smile,
} from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { AGENDA_URL, buscarPedidosAgenda } from '../app/agendaPublica';
import { linkEmail, linkWhatsApp } from '../app/mensagens';
import type { SituacaoArea } from '../banco/areaPaciente';
import { ErroBanco, pedir } from '../banco/cliente';
import type { Decisao, NovoPedido as NovoPedidoDados, PedidoPaciente } from '../banco/envelope';
import type { ModeloDocumento } from '../banco/modelosDocumento';
import type { FichaPaciente } from '../banco/pacientes';
import type { ResumoQuestionario } from '../banco/questionarios';
import { dadosDoModelo, FaltaProfissional } from '../documentos/emitir';
import { RubricaDesenhada } from '../responder/Rubrica';

export const ICONE_PEDIDO: Record<TipoPedido, LucideIcon> = {
  cadastro: ClipboardList,
  questionario: ClipboardCheck,
  termo: FileSignature,
  tarefa: BookOpen,
  diario: Smile,
};

const SOBRE_TIPO: Record<TipoPedido, string> = {
  cadastro: 'Antes da 1ª sessão',
  questionario: 'Pontua sozinho',
  termo: 'Com rubrica',
  tarefa: 'Entre as sessões',
  diario: 'Humor e sono',
};

/**
 * O dia (no relógio do aparelho) de um instante gravado em UTC. O link vale até 23:59 do último dia
 * aqui, que em UTC já é o dia seguinte: cortar o ISO dizia um dia a mais (teste 10.6, 26/11).
 */
const diaLocal = (iso: string) => dataBr(hojeLocal(new Date(iso)));

/** "Ana" e o texto pronto para mandar. */
export function mensagemDoPedido(p: {
  para: string;
  de: string;
  titulo: string;
  expiraEm: string;
  link: string;
}) {
  return [
    `Olá${p.para ? `, ${p.para}` : ''}!`,
    `Preparei "${p.titulo}" para você responder quando puder, pelo link abaixo. As respostas saem protegidas do seu celular e só eu consigo abrir.`,
    `O link vale até ${diaLocal(p.expiraEm)}.`,
    p.link,
    p.de ? `${p.de}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export const linkDoFragmento = (fragmento: string) =>
  `${new URL('./responder/', location.href).href}#${fragmento}`;

type Enviar = { titulo: string; fragmento: string; para: string; de: string; expiraEm: string };

export function AbaDeCasa({
  ficha,
  aoMudarFicha,
}: {
  ficha: FichaPaciente;
  /** Aceitar campos do cadastro muda a ficha: ela precisa ser lida de novo. */
  aoMudarFicha?: () => void;
}) {
  const [pedidos, setPedidos] = useState<PedidoPaciente[]>();
  const [diario, setDiario] = useState<DiaDiario[]>([]);
  const [enviar, setEnviar] = useState<Enviar>();
  const [area, setArea] = useState<SituacaoArea>();
  const [temAgenda, setTemAgenda] = useState(false);

  const recarregar = useCallback(async () => {
    const [p, d, a, ag] = await Promise.all([
      pedir('listarPedidosPaciente', { pacienteId: ficha.id }),
      pedir('diarioDoPaciente', { pacienteId: ficha.id }),
      pedir('situacaoArea', { pacienteId: ficha.id }),
      pedir('obterAgendaPublica', {}),
    ]);
    setPedidos(p);
    setDiario(d);
    setArea(a);
    setTemAgenda(!!ag);
  }, [ficha.id]);
  const depoisDeDecidir = useCallback(async () => {
    await recarregar();
    aoMudarFicha?.();
  }, [recarregar, aoMudarFicha]);
  useEffect(() => {
    void recarregar();
  }, [recarregar]);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-4">
        {area && (
          <CartaoArea ficha={ficha} situacao={area} temAgenda={temAgenda} recarregar={recarregar} />
        )}
        <NovoPedido
          ficha={ficha}
          naArea={!!area?.ligado}
          aoCriar={(e) => {
            setEnviar(e);
            void recarregar();
          }}
          aoLiberar={() => void recarregar()}
        />
        {enviar && <EnviarPedido ficha={ficha} {...enviar} fechar={() => setEnviar(undefined)} />}
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        {diario.length > 0 && <DiarioHumor dias={diario} />}
        <ListaPedidos pedidos={pedidos} recarregar={depoisDeDecidir} reenviar={setEnviar} />
      </div>
    </div>
  );
}

function Cartao({
  titulo,
  info,
  acao,
  children,
}: {
  titulo: string;
  info?: ReactNode;
  acao?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={titulo}
      className="flex min-w-0 flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4 md:p-5"
    >
      <header className="flex min-h-7 items-center gap-2">
        <h3 className="m-0 min-w-0 flex-1 text-base font-semibold">
          {titulo}
          {info && (
            <span className="ml-1.5 inline-flex align-middle">
              <Info rotulo={`Sobre: ${titulo}`}>{info}</Info>
            </span>
          )}
        </h3>
        {acao}
      </header>
      {children}
    </section>
  );
}

// ─── Área do paciente (ADR 0029) ───────────────────────────────────────────────────────────────

/** A mensagem pronta do convite para a área. */
export function mensagemDoConvite(p: { para: string; de: string; expiraEm: string; link: string }) {
  return [
    `Olá${p.para ? `, ${p.para}` : ''}!`,
    'Criei a sua área do paciente no Psixia. Lá você atualiza o seu cadastro e responde o que eu liberar, e uma cópia de tudo fica no seu Google Drive ou OneDrive.',
    `Entre pelo link abaixo com a sua conta Google ou Microsoft. O convite vale até ${diaLocal(p.expiraEm)}.`,
    p.link,
    p.de,
  ]
    .filter(Boolean)
    .join('\n\n');
}

function CartaoArea({
  ficha,
  situacao,
  temAgenda,
  recarregar,
}: {
  ficha: FichaPaciente;
  situacao: SituacaoArea;
  temAgenda: boolean;
  recarregar: () => Promise<void>;
}) {
  const [convite, setConvite] = useState<{ texto: string; link: string }>();
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [copiado, setCopiado] = useState(false);

  async function convidar() {
    setErro('');
    setOcupado(true);
    try {
      const r = await pedir('convidarArea', { pacienteId: ficha.id });
      const link = `${AGENDA_URL}/paciente#${r.fragmento}`;
      setConvite({ link, texto: mensagemDoConvite({ ...r, link }) });
      await recarregar();
    } catch (e) {
      setErro(
        e instanceof ErroBanco && Object.keys(e.campos).length
          ? Object.values(e.campos).join(' ')
          : (e as Error).message,
      );
    } finally {
      setOcupado(false);
    }
  }

  async function desligar() {
    setOcupado(true);
    try {
      await pedir('desligarArea', { pacienteId: ficha.id });
      void buscarPedidosAgenda(true).catch(() => {});
      setConfirmar(false);
      await recarregar();
    } finally {
      setOcupado(false);
    }
  }

  const data = (iso: string | null) => (iso ? diaLocal(iso) : '');
  return (
    <Cartao
      titulo="Área do paciente"
      info="O paciente entra com a conta Google ou Microsoft dele e vê o cadastro e só o que você liberar. As respostas chegam aqui sozinhas, trancadas, pela agenda online; uma cópia em PDF fica no Drive ou OneDrive dele. O servidor não lê nada."
    >
      {situacao.ligado ? (
        <>
          <p className="m-0 text-sm">
            Na área desde {data(situacao.ligadoEm)}. O cadastro dele já está lá; use{' '}
            <strong>Liberar na área do paciente</strong> abaixo para o resto.
          </p>
          {situacao.aEnviar > 0 && (
            <p className="m-0 text-xs text-texto-suave">
              {situacao.aEnviar === 1
                ? '1 envio esperando ir para a área'
                : `${situacao.aEnviar} envios esperando ir para a área`}{' '}
              (vai com o app aberto, em até 10 minutos).
            </p>
          )}
          {confirmar ? (
            <div className="flex flex-col gap-2 rounded-xl border border-borda p-3">
              <p className="m-0 text-sm">
                Desligar recolhe o que está aberto e avisa o paciente. O que ele já mandou continua
                aqui, e o que ele guardou continua com ele.
              </p>
              <div className="flex flex-wrap gap-2">
                <Botao variante="perigo" disabled={ocupado} onClick={() => void desligar()}>
                  Desligar a área
                </Botao>
                <Botao variante="fantasma" onClick={() => setConfirmar(false)}>
                  Manter
                </Botao>
              </div>
            </div>
          ) : (
            <Botao
              variante="fantasma"
              tamanho="pequeno"
              className="w-fit"
              onClick={() => setConfirmar(true)}
            >
              Desligar a área
            </Botao>
          )}
        </>
      ) : (
        <>
          <p className="m-0 text-sm text-texto-suave">
            {situacao.desligadoEm
              ? `Área desligada em ${data(situacao.desligadoEm)}. Para religar, mande um convite novo.`
              : situacao.convite
                ? `Convite mandado. Vale até ${data(situacao.convite.expiraEm)}; quando ele entrar, o cadastro dele aparece lá sozinho.`
                : 'Convide o paciente para entrar com a conta Google ou Microsoft dele. Quem já marcou horário pela sua agenda com login entra sozinho, pela própria agenda.'}
          </p>
          {temAgenda ? (
            <Botao
              variante={situacao.convite ? 'secundaria' : 'primaria'}
              className="w-fit"
              disabled={ocupado}
              onClick={() => void convidar()}
            >
              {ocupado
                ? 'Criando…'
                : situacao.convite
                  ? 'Fazer outro convite'
                  : 'Convidar para a área do paciente'}
            </Botao>
          ) : (
            <p className="m-0 text-sm">
              A área usa o endereço da sua agenda online.{' '}
              <Link to="/configuracoes/agenda" className="text-primaria">
                Criar a agenda online
              </Link>
            </p>
          )}
        </>
      )}
      {erro && (
        <p role="alert" className="m-0 text-sm text-perigo">
          {erro}
        </p>
      )}
      {convite && (
        <div className="flex flex-col gap-2">
          <textarea
            readOnly
            aria-label="Mensagem do convite"
            value={convite.texto}
            rows={7}
            className="w-full rounded-ui bg-superficie p-3 text-sm break-words text-texto"
          />
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {ficha.celular_e164 && (
              <a
                href={linkWhatsApp(ficha.celular_e164, convite.texto)}
                target="_blank"
                rel="noopener noreferrer"
                className={estiloBotao({ variante: 'primaria' })}
              >
                <MessageCircle size={16} aria-hidden /> WhatsApp
              </a>
            )}
            {ficha.email && (
              <a
                href={linkEmail(ficha.email, 'Sua área do paciente', convite.texto)}
                className={estiloBotao({ variante: 'secundaria' })}
              >
                <Mail size={16} aria-hidden /> E-mail
              </a>
            )}
            <Botao
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(convite.texto);
                  setCopiado(true);
                } catch {
                  setCopiado(false);
                }
              }}
            >
              <Copy size={16} aria-hidden /> {copiado ? 'Copiada' : 'Copiar mensagem'}
            </Botao>
          </div>
        </div>
      )}
    </Cartao>
  );
}

// ─── Criar o pedido ──────────────────────────────────────────────────────────────────────────

function NovoPedido({
  ficha,
  naArea,
  aoCriar,
  aoLiberar,
}: {
  ficha: FichaPaciente;
  /** O paciente está na área (ADR 0029): dá para liberar lá, sem link. */
  naArea: boolean;
  aoCriar: (e: Enviar) => void;
  aoLiberar: () => void;
}) {
  const [tipo, setTipo] = useState<TipoPedido>();
  const [dias, setDias] = useState('');
  const [questionarios, setQuestionarios] = useState<ResumoQuestionario[]>([]);
  const [modelos, setModelos] = useState<ModeloDocumento[]>([]);
  const [tarefas, setTarefas] = useState<ModeloTarefa[]>([]);
  const [questionario, setQuestionario] = useState('');
  const [modelo, setModelo] = useState('');
  const [tarefa, setTarefa] = useState<ModeloTarefa>();
  const [erro, setErro] = useState<ReactNode>('');
  const [ocupado, setOcupado] = useState(false);
  const [liberado, setLiberado] = useState('');

  useEffect(() => {
    void pedir('listarQuestionarios', {}).then((q) =>
      setQuestionarios(q.filter((x) => !x.arquivado)),
    );
    void pedir('listarModelosDocumento', {}).then((m) =>
      setModelos(m.filter((x) => x.tipo === 'documento' && !x.arquivado)),
    );
    void pedir('tarefasDaBiblioteca', {}).then(setTarefas);
  }, []);

  function escolher(t: TipoPedido) {
    setTipo(t);
    setErro('');
    setDias(String(VALIDADE_PADRAO[t]));
  }

  async function criar(onde: 'link' | 'area' = 'link') {
    if (!tipo) return;
    setErro('');
    setLiberado('');
    setOcupado(true);
    try {
      let termo: NovoPedidoDados['termo'];
      if (tipo === 'termo') {
        if (!modelo) throw new Error('Escolha o modelo do termo.');
        const { dados, modelo: m } = await dadosDoModelo(modelo, ficha);
        termo = { dados, modelo: { id: m.id, versao: m.versao } };
      }
      if (tipo === 'questionario' && !questionario) throw new Error('Escolha o questionário.');
      if (tipo === 'tarefa' && !tarefa) throw new Error('Escolha a tarefa.');
      const novo = {
        pacienteId: ficha.id,
        tipo,
        dias: Number(dias) || VALIDADE_PADRAO[tipo],
        ...(tipo === 'questionario' ? { questionarioId: questionario } : {}),
        ...(termo ? { termo } : {}),
        ...(tipo === 'tarefa' && tarefa ? { tarefa } : {}),
      };
      const titulo =
        tipo === 'questionario'
          ? (questionarios.find((q) => q.id === questionario)?.nome ?? 'Questionário')
          : tipo === 'termo'
            ? (termo?.dados.titulo ?? 'Termo')
            : tipo === 'tarefa'
              ? (tarefa?.titulo ?? 'Tarefa')
              : NOME_TIPO_PEDIDO[tipo];
      if (onde === 'area') {
        await pedir('liberarNaArea', novo);
        // Vai já para a caixa da agenda (sem esperar a próxima busca).
        void buscarPedidosAgenda(true).catch(() => {});
        setLiberado(`"${titulo}" foi liberado na área do paciente.`);
        aoLiberar();
      } else aoCriar({ titulo, ...(await pedir('criarPedidoPaciente', novo)) });
      setTipo(undefined);
    } catch (e) {
      if (e instanceof FaltaProfissional)
        setErro(
          <>
            {e.message}{' '}
            <Link to="/configuracoes/profissional" className="text-primaria">
              Preencher agora
            </Link>
          </>,
        );
      else
        setErro(
          e instanceof ErroBanco && Object.keys(e.campos).length
            ? Object.values(e.campos).join(' ')
            : (e as Error).message,
        );
    } finally {
      setOcupado(false);
    }
  }

  const tipos: TipoPedido[] = ['cadastro', 'questionario', 'termo', 'tarefa', 'diario'];
  return (
    <Cartao
      titulo="Pedir para responder em casa"
      info="O Psixia cria um link só para este pedido. O paciente responde no celular dele, sem instalar nada e sem senha; a resposta sai trancada e só abre aqui, com a chave do pedido. Nada fica guardado em servidor. Você manda o link pelo WhatsApp ou e-mail e, quando a resposta voltar, cola em Receber respostas."
    >
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {tipos.map((t) => {
          const Icone = ICONE_PEDIDO[t];
          const ativo = tipo === t;
          return (
            <button
              key={t}
              type="button"
              aria-pressed={ativo}
              onClick={() => escolher(t)}
              className={`flex items-center gap-3 rounded-xl p-3 text-left ${ativo ? 'border-2 border-primaria bg-info-fundo' : 'border border-borda hover:bg-superficie'}`}
            >
              <span
                aria-hidden
                className="flex size-9 shrink-0 items-center justify-center rounded-ui bg-info-fundo text-primaria"
              >
                <Icone size={18} />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-sm font-semibold">{NOME_TIPO_PEDIDO[t]}</span>
                <span className="text-xs text-texto-suave">{SOBRE_TIPO[t]}</span>
              </span>
            </button>
          );
        })}
      </div>
      {tipo && (
        <div className="flex flex-col gap-3 rounded-xl border border-borda p-3 md:p-4">
          {tipo === 'cadastro' && (
            <p className="m-0 text-sm text-texto-suave">
              Os dados do cadastro e a anamnese. As respostas chegam como rascunho: você aceita
              campo a campo o que entra na ficha.
            </p>
          )}
          {tipo === 'questionario' &&
            (questionarios.length ? (
              <CampoEscolha
                rotulo="Questionário"
                value={questionario}
                onChange={(e) => setQuestionario(e.target.value)}
                opcoes={[
                  { valor: '', rotulo: 'Escolha…' },
                  ...questionarios.map((q) => ({ valor: q.id, rotulo: q.nome })),
                ]}
              />
            ) : (
              <p className="m-0 text-sm text-texto-suave">
                Nenhum questionário ainda.{' '}
                <Link to="/configuracoes/questionarios" className="text-primaria">
                  Montar um
                </Link>
              </p>
            ))}
          {tipo === 'termo' &&
            (modelos.length ? (
              <CampoEscolha
                rotulo="Modelo do termo"
                ajuda="Os modelos de documento seus (Configurações › Modelos de documento). O paciente lê o texto já preenchido, digita nome e CPF e desenha a rubrica."
                value={modelo}
                onChange={(e) => setModelo(e.target.value)}
                opcoes={[
                  { valor: '', rotulo: 'Escolha…' },
                  ...modelos.map((m) => ({ valor: m.id, rotulo: m.nome })),
                ]}
              />
            ) : (
              <p className="m-0 text-sm text-texto-suave">
                Crie o texto do termo em{' '}
                <Link to="/configuracoes/documentos" className="text-primaria">
                  Modelos de documento
                </Link>
                .
              </p>
            ))}
          {tipo === 'tarefa' && (
            <>
              <CampoEscolha
                rotulo="Tarefa"
                value={tarefa?.id ?? ''}
                onChange={(e) => setTarefa(tarefas.find((t) => t.id === e.target.value))}
                opcoes={[
                  { valor: '', rotulo: 'Escolha…' },
                  ...tarefas.map((t) => ({ valor: t.id, rotulo: t.titulo })),
                ]}
              />
              {tarefa && (
                <CampoArea
                  rotulo="O que o paciente lê"
                  ajuda="Mude o texto só para este paciente, se quiser. Para mudar de vez, edite a biblioteca."
                  value={tarefa.instrucao}
                  onChange={(e) => setTarefa({ ...tarefa, instrucao: e.target.value })}
                />
              )}
              <Link
                to="/configuracoes/tarefas"
                className={`${estiloBotao({ variante: 'link', tamanho: 'pequeno' })} -ml-2.5 w-fit`}
              >
                Editar a biblioteca de tarefas
              </Link>
            </>
          )}
          {tipo === 'diario' && (
            <p className="m-0 text-sm text-texto-suave">
              O paciente registra humor, sono e uma nota por dia. Os registros ficam só no celular
              dele até ele enviar; pode mandar várias vezes enquanto o link valer.
            </p>
          )}
          <CampoTexto
            rotulo="O link vale por (dias)"
            type="number"
            min={1}
            max={120}
            value={dias}
            onChange={(e) => setDias(e.target.value)}
            className="max-w-48"
          />
          {erro && (
            <p role="alert" className="m-0 text-sm text-perigo">
              {erro}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {naArea && (
              <Botao
                variante="primaria"
                className="w-fit"
                disabled={ocupado}
                onClick={() => void criar('area')}
              >
                {ocupado ? 'Liberando…' : 'Liberar na área do paciente'}
              </Botao>
            )}
            <Botao
              variante={naArea ? 'secundaria' : 'primaria'}
              className="w-fit"
              disabled={ocupado}
              onClick={() => void criar()}
            >
              {ocupado && !naArea ? 'Criando…' : 'Criar o link'}
            </Botao>
          </div>
        </div>
      )}
      {liberado && (
        <p role="status" className="m-0 text-sm text-sucesso">
          {liberado}
        </p>
      )}
    </Cartao>
  );
}

function EnviarPedido({
  ficha,
  titulo,
  fragmento,
  para,
  de,
  expiraEm,
  fechar,
}: Enviar & { ficha: FichaPaciente; fechar: () => void }) {
  const link = linkDoFragmento(fragmento);
  const texto = mensagemDoPedido({ para, de, titulo, expiraEm, link });
  const [copiado, setCopiado] = useState<'' | 'mensagem' | 'link'>('');
  const copiar = async (o: 'mensagem' | 'link') => {
    try {
      await navigator.clipboard.writeText(o === 'link' ? link : texto);
      setCopiado(o);
    } catch {
      setCopiado('');
    }
  };
  return (
    <Cartao
      titulo={`Mandar "${titulo}"`}
      info="O link leva as perguntas e uma chave que só serve para trancar. Nenhum dado do paciente vai nele além do primeiro nome."
      acao={
        <Botao variante="fantasma" tamanho="pequeno" onClick={fechar}>
          Fechar
        </Botao>
      }
    >
      <textarea
        readOnly
        aria-label="Mensagem pronta"
        data-testid="mensagem-pedido"
        value={texto}
        rows={7}
        className="w-full rounded-ui bg-superficie p-3 text-sm break-words text-texto"
      />
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {ficha.celular_e164 && (
          <a
            href={linkWhatsApp(ficha.celular_e164, texto)}
            target="_blank"
            rel="noopener noreferrer"
            className={estiloBotao({ variante: 'primaria' })}
          >
            <MessageCircle size={16} aria-hidden /> WhatsApp
          </a>
        )}
        {ficha.email && (
          <a
            href={linkEmail(ficha.email, titulo, texto)}
            className={estiloBotao({ variante: 'secundaria' })}
          >
            <Mail size={16} aria-hidden /> E-mail
          </a>
        )}
        <Botao onClick={() => void copiar('mensagem')}>
          <Copy size={16} aria-hidden /> {copiado === 'mensagem' ? 'Copiada' : 'Copiar mensagem'}
        </Botao>
        <Botao variante="fantasma" onClick={() => void copiar('link')}>
          {copiado === 'link' ? 'Link copiado' : 'Copiar só o link'}
        </Botao>
      </div>
    </Cartao>
  );
}

// ─── O que já foi pedido ─────────────────────────────────────────────────────────────────────

const ETIQUETA: Record<
  PedidoPaciente['situacao'],
  { tom: 'info' | 'sucesso' | 'aviso' | 'neutro'; texto: string }
> = {
  aguardando: { tom: 'info', texto: 'Esperando' },
  recebido: { tom: 'sucesso', texto: 'Recebido' },
  vencido: { tom: 'aviso', texto: 'Venceu' },
  cancelado: { tom: 'neutro', texto: 'Cancelado' },
};

function ListaPedidos({
  pedidos,
  recarregar,
  reenviar,
}: {
  pedidos: PedidoPaciente[] | undefined;
  recarregar: () => Promise<void>;
  reenviar: (e: Enviar) => void;
}) {
  return (
    <Cartao
      titulo="Pedidos"
      acao={
        <Link to="/receber" className={estiloBotao({ variante: 'secundaria', tamanho: 'pequeno' })}>
          <Inbox size={14} aria-hidden /> Receber respostas
        </Link>
      }
    >
      {pedidos === undefined ? null : pedidos.length === 0 ? (
        <p className="m-0 text-sm text-texto-suave">Nenhum pedido ainda.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {pedidos.map((p) => (
            <ItemPedido key={p.id} p={p} recarregar={recarregar} reenviar={reenviar} />
          ))}
        </ul>
      )}
    </Cartao>
  );
}

function ItemPedido({
  p,
  recarregar,
  reenviar,
}: {
  p: PedidoPaciente;
  recarregar: () => Promise<void>;
  reenviar: (e: Enviar) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const Icone = ICONE_PEDIDO[p.tipo];
  const e = ETIQUETA[p.situacao];
  const quando =
    p.situacao === 'aguardando'
      ? `vale até ${diaLocal(p.expiraEm)}${p.envios ? ` · ${p.envios} envio(s)` : ''}`
      : p.recebidoEm
        ? `chegou em ${diaLocal(p.recebidoEm)}`
        : `pedido em ${diaLocal(p.criadoEm)}`;
  const temResposta = p.resposta !== null || p.assinatura !== null;
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-borda p-3">
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="flex size-8 shrink-0 items-center justify-center rounded-ui bg-info-fundo text-primaria"
        >
          <Icone size={16} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold break-words">{p.titulo}</span>
            <Etiqueta tom={e.tom}>{e.texto}</Etiqueta>
            {p.naArea && <Etiqueta tom="neutro">Na área</Etiqueta>}
          </span>
          <span className="text-xs text-texto-suave">
            {NOME_TIPO_PEDIDO[p.tipo]} · {quando}
          </span>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {temResposta && (
          <Botao tamanho="pequeno" variante="suave" onClick={() => setAberto((a) => !a)}>
            {aberto ? 'Esconder' : p.tipo === 'cadastro' ? 'Revisar e aceitar' : 'Ver resposta'}
          </Botao>
        )}
        {p.situacao === 'aguardando' && p.naArea && (
          <Botao
            tamanho="pequeno"
            variante="fantasma"
            onClick={async () => {
              await pedir('recolherDaArea', { id: p.id });
              void buscarPedidosAgenda(true).catch(() => {});
              await recarregar();
            }}
          >
            {p.tipo === 'diario' ? 'Fechar o diário' : 'Recolher'}
          </Botao>
        )}
        {p.situacao === 'aguardando' && !p.naArea && (
          <>
            <Botao
              tamanho="pequeno"
              onClick={async () => {
                const r = await pedir('linkDoPedido', { id: p.id });
                reenviar({ titulo: p.titulo, ...r });
              }}
            >
              Mandar de novo
            </Botao>
            <Botao
              tamanho="pequeno"
              variante="fantasma"
              onClick={async () => {
                await pedir('cancelarPedidoPaciente', { id: p.id });
                await recarregar();
              }}
            >
              Cancelar
            </Botao>
          </>
        )}
        {p.situacao !== 'aguardando' && (
          <Botao
            tamanho="pequeno"
            variante="fantasma"
            onClick={async () => {
              await pedir('apagarPedidoPaciente', { id: p.id });
              await recarregar();
            }}
          >
            Tirar da lista
          </Botao>
        )}
      </div>
      {aberto && p.tipo === 'cadastro' && <RevisarCadastro p={p} recarregar={recarregar} />}
      {aberto && p.tipo === 'tarefa' && <RespostaTarefa p={p} />}
      {aberto && p.tipo === 'questionario' && (
        <p className="m-0 text-sm text-texto-suave">
          Pontuado e guardado na seção Questionários, com o gráfico da evolução.
        </p>
      )}
      {aberto && p.assinatura && (
        <div className="flex flex-col gap-1 rounded-ui bg-superficie p-3 text-sm">
          <span>
            Assinado por <strong>{p.assinatura.nome}</strong>
            {p.assinatura.cpf
              ? ` (CPF ${p.assinatura.cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')})`
              : ''}{' '}
            em {new Date(p.assinatura.assinadoEm).toLocaleString('pt-BR')}
          </span>
          <span className="text-xs break-all text-texto-suave">
            Código do texto (SHA-256): {p.assinatura.hash}
          </span>
          <RubricaDesenhada rubrica={p.assinatura.rubrica} className="text-texto" />
          <span className="text-xs text-texto-suave">
            O documento assinado está na seção Documentos.
          </span>
        </div>
      )}
    </li>
  );
}

/** Um valor de resposta em texto, para mostrar. */
export function textoDaResposta(v: ValorEnvelope | undefined): string {
  if (!v) return '';
  const partes: string[] = [];
  if (v.sim !== undefined && v.sim !== null) partes.push(v.sim ? 'Sim' : 'Não');
  if (v.texto) partes.push(v.texto);
  if (v.numero !== undefined && v.numero !== null) partes.push(String(v.numero));
  if (v.data) partes.push(dataBr(v.data));
  if (v.lista?.length) partes.push(v.lista.join(', '));
  if (v.medicamentos?.length)
    partes.push(
      v.medicamentos.map((m) => [m.nome, m.dose, m.horario].filter(Boolean).join(' ')).join('; '),
    );
  return partes.join(' · ');
}

function RespostaTarefa({ p }: { p: PedidoPaciente }) {
  if (p.resposta?.tipo !== 'tarefa' || p.conteudo.tipo !== 'tarefa') return null;
  const valores = p.resposta.valores;
  return (
    <dl className="m-0 flex flex-col gap-2 rounded-ui bg-superficie p-3">
      {p.conteudo.campos
        .filter((c) => valores[c.id])
        .map((c) => (
          <div key={c.id} className="flex flex-col gap-0.5">
            <dt className="text-xs text-texto-suave">{c.rotulo}</dt>
            <dd className="m-0 text-sm whitespace-pre-wrap break-words">
              {textoDaResposta(valores[c.id])}
            </dd>
          </div>
        ))}
    </dl>
  );
}

function RevisarCadastro({
  p,
  recarregar,
}: {
  p: PedidoPaciente;
  recarregar: () => Promise<void>;
}) {
  const [erro, setErro] = useState('');
  if (p.resposta?.tipo !== 'cadastro' || p.conteudo.tipo !== 'cadastro') return null;
  const valores = p.resposta.valores;
  const campos = p.conteudo.secoes.flatMap((s) => s.campos).filter((c) => valores[c.id]);
  const pendentes = campos.filter((c) => !p.decisoes[c.id]);
  async function decidir(decisoes: Record<string, Decisao>) {
    setErro('');
    try {
      await pedir('decidirCampos', { pedidoId: p.id, decisoes });
      await recarregar();
    } catch (e) {
      setErro(
        e instanceof ErroBanco && Object.keys(e.campos).length
          ? `Não deu para aceitar: ${Object.values(e.campos).join(' ')}`
          : (e as Error).message,
      );
    }
  }
  return (
    <div className="flex flex-col gap-2 rounded-ui bg-superficie p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-texto-suave">
          {pendentes.length
            ? `${pendentes.length} de ${campos.length} para revisar`
            : 'Tudo revisado'}
        </span>
        {pendentes.length > 1 && (
          <Botao
            tamanho="pequeno"
            variante="sucesso"
            onClick={() =>
              void decidir(Object.fromEntries(pendentes.map((c) => [c.id, 'aceito' as const])))
            }
          >
            Aceitar todos
          </Botao>
        )}
      </div>
      {erro && (
        <p role="alert" className="m-0 text-sm text-perigo">
          {erro}
        </p>
      )}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {campos.map((c) => {
          const d = p.decisoes[c.id];
          return (
            <li
              key={c.id}
              className="flex flex-col gap-1.5 rounded-ui border border-borda bg-superficie-elevada p-2.5"
            >
              <span className="text-xs text-texto-suave">{c.rotulo}</span>
              <span className="text-sm whitespace-pre-wrap break-words">
                {textoDaResposta(valores[c.id])}
              </span>
              {d ? (
                <Etiqueta tom={d === 'aceito' ? 'sucesso' : 'neutro'}>
                  {d === 'aceito' ? 'Aceito' : 'Ignorado'}
                </Etiqueta>
              ) : (
                <span className="flex gap-1.5">
                  <Botao
                    tamanho="pequeno"
                    variante="sucesso"
                    aria-label={`Aceitar: ${c.rotulo}`}
                    onClick={() => void decidir({ [c.id]: 'aceito' })}
                  >
                    Aceitar
                  </Botao>
                  <Botao
                    tamanho="pequeno"
                    variante="fantasma"
                    aria-label={`Ignorar: ${c.rotulo}`}
                    onClick={() => void decidir({ [c.id]: 'ignorado' })}
                  >
                    Ignorar
                  </Botao>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ─── Diário de humor ─────────────────────────────────────────────────────────────────────────

/** Linha do humor (1 a 5) dos últimos registros, com o sono e a nota no toque/mouse. */
export function GraficoHumor({ dias }: { dias: DiaDiario[] }) {
  const pontos = dias.slice(-30);
  if (pontos.length === 0) return null;
  const L = 360;
  const A = 140;
  const ESQ = 70;
  const DIR = 10;
  const TOPO = 10;
  const BASE = A - 22;
  const y = (h: number) => BASE - ((h - 1) / 4) * (BASE - TOPO);
  const x = (i: number) =>
    pontos.length === 1 ? (ESQ + L - DIR) / 2 : ESQ + (i * (L - ESQ - DIR)) / (pontos.length - 1);
  const curto = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  return (
    <figure className="m-0 flex flex-col gap-1">
      <figcaption className="text-xs text-texto-suave">Humor nos últimos registros</figcaption>
      <svg
        viewBox={`0 0 ${L} ${A}`}
        className="h-auto w-full"
        role="img"
        aria-label={`Humor: ${pontos.map((p) => `${dataBr(p.data)} ${ROTULOS_HUMOR[p.humor - 1]}`).join(', ')}`}
      >
        {[1, 3, 5].map((h) => (
          <g key={h}>
            <line x1={ESQ} x2={L - DIR} y1={y(h)} y2={y(h)} stroke="var(--borda)" strokeWidth={1} />
            <text
              x={ESQ - 6}
              y={y(h)}
              dy="0.35em"
              textAnchor="end"
              fontSize={9}
              fill="var(--texto-suave)"
            >
              {ROTULOS_HUMOR[h - 1]}
            </text>
          </g>
        ))}
        {pontos.length > 1 && (
          <polyline
            points={pontos.map((p, i) => `${x(i)},${y(p.humor)}`).join(' ')}
            fill="none"
            stroke="var(--primaria)"
            strokeWidth={2}
            strokeLinejoin="round"
          />
        )}
        {pontos.map((p, i) => (
          <g key={p.data}>
            <circle
              cx={x(i)}
              cy={y(p.humor)}
              r={4}
              fill="var(--primaria)"
              stroke="var(--superficie-elevada)"
              strokeWidth={2}
            />
            {/* Alvo maior que o ponto, com o detalhe ao passar o mouse. */}
            <circle cx={x(i)} cy={y(p.humor)} r={10} fill="transparent">
              <title>
                {`${dataBr(p.data)}: ${ROTULOS_HUMOR[p.humor - 1]}${p.sono !== null ? `, ${p.sono} h de sono` : ''}${p.nota ? `. ${p.nota}` : ''}`}
              </title>
            </circle>
            {(i === 0 || i === pontos.length - 1) && (
              <text
                x={x(i)}
                y={A - 6}
                textAnchor={i === 0 && pontos.length > 1 ? 'start' : 'end'}
                fontSize={9}
                fill="var(--texto-suave)"
              >
                {curto(p.data)}
              </text>
            )}
          </g>
        ))}
      </svg>
    </figure>
  );
}

function DiarioHumor({ dias }: { dias: DiaDiario[] }) {
  const r = resumoDiario(dias.slice(-14));
  const notas = [...dias]
    .reverse()
    .filter((d) => d.nota)
    .slice(0, 5);
  return (
    <Cartao
      titulo="Diário de humor"
      info="O que o paciente registrou em casa e mandou pelo link. Passe o mouse ou toque num ponto para ver o dia."
    >
      <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <span>
          <span className="text-texto-suave">Últimos 14 registros: </span>
          humor médio{' '}
          <strong>
            {r.humorMedio !== null ? `${r.humorMedio.toLocaleString('pt-BR')} de 5` : '—'}
          </strong>
        </span>
        <span>
          <span className="text-texto-suave">sono médio </span>
          <strong>{r.sonoMedio !== null ? `${r.sonoMedio.toLocaleString('pt-BR')} h` : '—'}</strong>
        </span>
      </div>
      <GraficoHumor dias={dias} />
      {notas.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {notas.map((d) => (
            <li key={d.data} className="flex gap-2 text-sm">
              <NotebookPen size={14} className="mt-1 shrink-0 text-texto-suave" aria-hidden />
              <span className="break-words">
                <span className="text-texto-suave">{dataBr(d.data)}: </span>
                {d.nota}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Cartao>
  );
}

// ─── No cartão da próxima sessão ─────────────────────────────────────────────────────────────

/**
 * O que o paciente mandou de casa desde a última sessão (tarefas e diário), no alto do cartão da
 * nova sessão: a psicóloga vê antes de começar. Sem nada novo, não aparece.
 */
export function DeCasaNaSessao({ ficha }: { ficha: FichaPaciente }) {
  const [pedidos, setPedidos] = useState<PedidoPaciente[]>([]);
  const [diario, setDiario] = useState<DiaDiario[]>([]);
  useEffect(() => {
    void pedir('listarPedidosPaciente', { pacienteId: ficha.id }).then(setPedidos);
    void pedir('diarioDoPaciente', { pacienteId: ficha.id }).then(setDiario);
  }, [ficha.id]);
  const hoje = hojeLocal();
  const ultima = ficha.sessoes.find((s) => s.data !== null && s.data < hoje)?.data ?? '';
  const tarefas = pedidos.filter(
    (p) => p.tipo === 'tarefa' && p.recebidoEm && hojeLocal(new Date(p.recebidoEm)) >= ultima,
  );
  const dias = diario.filter((d) => d.data >= ultima);
  if (tarefas.length === 0 && dias.length === 0) return null;
  const r = resumoDiario(dias);
  return (
    <section
      aria-label="De casa desde a última sessão"
      className="flex flex-col gap-2 rounded-xl bg-info-fundo p-3"
    >
      <h3 className="m-0 flex items-center gap-1.5 text-sm font-semibold">
        <Inbox size={15} aria-hidden className="text-primaria" />
        De casa, desde a última sessão
      </h3>
      {dias.length > 0 && (
        <p className="m-0 text-sm">
          Diário: {dias.length} {dias.length === 1 ? 'dia' : 'dias'}, humor médio{' '}
          {r.humorMedio?.toLocaleString('pt-BR')} de 5
          {r.sonoMedio !== null ? `, sono médio ${r.sonoMedio.toLocaleString('pt-BR')} h` : ''}.
        </p>
      )}
      {tarefas.map((t) => (
        <details key={t.id} className="text-sm">
          <summary className="cursor-pointer font-medium">{t.titulo}</summary>
          <div className="mt-2">
            <RespostaTarefa p={t} />
          </div>
        </details>
      ))}
    </section>
  );
}
