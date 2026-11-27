// Campanhas (pedido do Bruno, 29/10): mensagens prontas para quem está se afastando e para quem
// parou de vir. O app monta a lista e o texto; a psicóloga toca em WhatsApp ou E-mail, o app dela
// abre com a mensagem escrita, e ela revisa e decide se envia.
// Em massa (30/10): o e-mail sai pela conta Google ou Outlook dela, um por paciente, depois de ela
// conferir e confirmar; o WhatsApp vira uma fila que abre um paciente por vez (sem envio automático,
// que o WhatsApp só permite pago e bane quando feito por fora).
import { COR_PADRAO, dataBr, hojeLocal } from '@psixia/core';
import {
  Botao,
  Cabecalho,
  CampoArea,
  CampoEscolha,
  CampoTexto,
  Etiqueta,
  estiloBotao,
  Info,
} from '@psixia/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  FolderTree,
  ListOrdered,
  Mail,
  MapPin,
  Megaphone,
  MessageCircle,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  UserX,
  Zap,
} from 'lucide-react';
import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { somarDias, tempoMedioEmTerapia } from '../app/analises';
import {
  type Alvo,
  agruparPorCategoria,
  alertaEtico,
  assuntoPreenchido,
  CAMPANHAS_PADRAO,
  CATEGORIA_COBRANCA,
  type Campanha,
  type Canal,
  type Categoria,
  campanhaDeCobranca,
  categoriaDe,
  type EstadoCampanhas,
  FILTRO_VAZIO,
  type Lista,
  listaDaCampanha,
  mesesTexto,
  PUBLICOS,
  type Publico,
  padraoDe,
  preencher,
  resultado,
  SESSAO_EXEMPLO,
} from '../app/campanhas';
import { sessaoDoDia } from '../app/confirmacao';
import { acessoDoEmail } from '../app/conta';
import {
  type DadosEnvio,
  type EmailVisual,
  montarHtmlDaSessao,
  textoDoVisual,
  visualInicial,
} from '../app/emailVisual';
import { semMetadados } from '../app/imagens';
import { linkEmail, linkWhatsApp } from '../app/mensagens';
import { usePix } from '../app/pix';
import { useSessao } from '../app/sessao';
import { EXEMPLO_SESSAO } from '../app/variaveisSessao';
import { ErroBanco, pedir } from '../banco/cliente';
import type { Provedor } from '../banco/protocolo';
import {
  type Acesso,
  AVISO_GOOGLE_NAO_VERIFICADO,
  entrarNaNuvem,
  GOOGLE_VERIFICADO,
  provedorLembrado,
} from '../nuvem/conta';
import { ENDERECO_INVALIDO, enviarEmail } from '../nuvem/email';
import { BotaoVariaveis } from './BotaoVariaveis';
import { BotoesConfirmar } from './Confirmar';
import { EditorVisual, paraBase64 } from './EmailVisual';
import { PublicoCampanha } from './PublicoCampanha';
import { CampoModeloMeta, EnvioWhatsAppApi, PainelWhatsAppApi } from './WhatsAppAutomatico';

const CANAL: Record<Canal, string> = { whatsapp: 'WhatsApp', email: 'e-mail' };

// Campanha nova (30/10): começa com o público montado por ela (só os ativos, sem outro filtro).
const NOVA: Campanha = {
  id: '',
  nome: '',
  publico: 'personalizado',
  assunto: '',
  texto: 'Olá, {nome}!\n\n{profissional}',
  filtro: FILTRO_VAZIO,
  categoria: 'relacionamento',
};

/** O cartão de categoria aberto, neste aparelho (`FECHADAS`: ela fechou todos). */
const CHAVE_ABERTA = 'psixia.campanhas.categoriaAberta';
const FECHADAS = '__fechadas__';

/** Valor do "Nova categoria…" na escolha da categoria (os ids de verdade nunca são assim). */
const NOVA_CATEGORIA = '__nova__';

/** Nome, CRP, cor e logo da clínica: a assinatura e o visual do e-mail. */
type Marca = Omit<DadosEnvio, 'nome'>;

const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] ?? '';

function useEstado() {
  const [estado, setEstado] = useState<EstadoCampanhas>();
  const [marca, setMarca] = useState<Marca>({
    profissional: '',
    crp: '',
    corClinica: COR_PADRAO,
    logo: null,
  });
  const recarregar = useCallback(async () => setEstado(await pedir('obterCampanhas', {})), []);
  useEffect(() => {
    void recarregar();
    void Promise.all([
      pedir('obterProfissional', {}),
      pedir('obterIdentidade', {}),
      pedir('obterImagens', {}),
    ]).then(async ([p, i, imgs]) => {
      // A logo vai dentro de cada e-mail: sem o EXIF da foto (06/11).
      const logo = imgs.logo && (await semMetadados(imgs.logo));
      setMarca({
        profissional: p?.nome ?? '',
        crp: p?.crp ?? '',
        corClinica: i.cor ?? COR_PADRAO,
        logo: logo ? { mime: logo.mime, base64: paraBase64(logo.bytes) } : null,
      });
    });
  }, [recarregar]);
  return { estado, setEstado, marca, profissional: marca.profissional, recarregar };
}

/**
 * `cobrar` (`2026-10`): veio do botão "Criar campanha" do detalhe do mês no Financeiro (pedido do
 * Bruno, 02/11). Abre uma campanha nova já com o público de quem deve aquele mês, na categoria
 * Cobranças; ela revisa o texto e grava.
 */
export function TelaCampanhas({ cobrar }: { cobrar?: string | undefined } = {}) {
  const { pacientes } = useSessao();
  const navegar = useNavigate();
  const { estado, setEstado, marca, profissional, recarregar } = useEstado();
  const pix = usePix();
  const [escolhida, setEscolhida] = useState<string>();
  const [editando, setEditando] = useState<Campanha | null>(null);
  useEffect(() => {
    if (!estado || !cobrar) return;
    const cobranca = estado.categorias.find(
      (x) => x.nome.toLocaleLowerCase('pt-BR') === CATEGORIA_COBRANCA.toLocaleLowerCase('pt-BR'),
    );
    setEditando({ ...campanhaDeCobranca(cobrar), categoria: cobranca?.id ?? NOVA_CATEGORIA });
    // Tira o ?cobrar do endereço: voltar ou recarregar não abre outra campanha nova.
    void navegar({ to: '/campanhas', search: {}, replace: true });
  }, [estado, cobrar, navegar]);
  // `so`: o e-mail com visual para um paciente só (o botão E-mail da linha dele).
  const [emMassa, setEmMassa] = useState<{
    tipo: 'email' | 'whatsapp' | 'whatsappApi';
    so?: string;
  } | null>(null);
  const [contaMeta, setContaMeta] = useState(false);
  const [organizando, setOrganizando] = useState(false);
  // Os grupos viram cartões (pedido do Bruno, 31/10): tocar num cartão mostra as campanhas dele
  // embaixo; tocar de novo fecha. O último aberto fica lembrado neste aparelho.
  const [aberta, setAberta] = useState<string | null>(() => {
    try {
      return localStorage.getItem(CHAVE_ABERTA);
    } catch {
      return null;
    }
  });
  const hoje = hojeLocal();

  function abrir(id: string | null) {
    // Fechar guarda FECHADAS (não null): com null caía no "abre o primeiro" e o cartão de
    // Lembretes nunca fechava (Bruno, 02/11).
    const valor = id ?? FECHADAS;
    setAberta(valor);
    setEmMassa(null);
    try {
      localStorage.setItem(CHAVE_ABERTA, valor);
    } catch {
      // Sem localStorage (modo privado): fica só enquanto o app está aberto.
    }
  }

  const campanhas = estado?.campanhas ?? [];
  const grupos = estado ? agruparPorCategoria(campanhas, estado.categorias) : [];
  // Sem escolha guardada, abre o primeiro cartão; uma categoria apagada também cai no primeiro.
  const grupoAberto =
    aberta === FECHADAS ? undefined : (grupos.find((g) => g.categoria.id === aberta) ?? grupos[0]);
  const atual = grupoAberto
    ? (grupoAberto.campanhas.find((c) => c.id === escolhida) ?? grupoAberto.campanhas[0])
    : undefined;
  const listas = useMemo(
    () =>
      estado
        ? new Map(campanhas.map((c) => [c.id, listaDaCampanha(c, pacientes, estado, hoje, pix)]))
        : new Map<string, Lista>(),
    [estado, campanhas, pacientes, hoje, pix],
  );

  if (!estado) return null;
  const lista = atual ? listas.get(atual.id) : undefined;

  /** O editor da campanha: em cima para uma campanha nova; no passo 3 para a que está aberta. */
  const editor = (campanha: Campanha) => (
    <EditorCampanha
      key={campanha.id || 'nova'}
      campanha={campanha}
      categorias={estado.categorias}
      metaLigada={!!estado.whatsappApi}
      exemplo={lista?.contatar[0]?.nome ?? pacientes[0]?.nome ?? 'Maria'}
      marca={marca}
      aoFechar={() => setEditando(null)}
      aoGravar={async (id) => {
        setEditando(null);
        setEscolhida(id);
        // Abre o cartão da categoria da campanha gravada, para ela aparecer.
        const novo = await pedir('obterCampanhas', {});
        setEstado(novo);
        const gravada = novo.campanhas.find((c) => c.id === id);
        if (gravada) abrir(categoriaDe(gravada, novo.categorias));
      }}
    />
  );

  return (
    <>
      <Cabecalho
        titulo="Campanhas"
        acao={
          <div className="flex flex-wrap gap-2">
            {/* Grupo F (06/11): os textos prontos para o WhatsApp Business. */}
            <Link to="/campanhas/whatsapp-business" className={estiloBotao({})}>
              <MessageCircle size={16} aria-hidden />
              Kit WhatsApp Business
            </Link>
            {/* Perfil no Google (briefing 2, 06/11): os textos para o Perfil da Empresa. */}
            <Link to="/campanhas/perfil-google" className={estiloBotao({})}>
              <MapPin size={16} aria-hidden />
              Perfil no Google
            </Link>
            <Botao onClick={() => setOrganizando((x) => !x)}>
              <FolderTree size={16} aria-hidden />
              Categorias
            </Botao>
            <Botao variante="primaria" onClick={() => setEditando({ ...NOVA })}>
              <Plus size={16} aria-hidden />
              Nova campanha
            </Botao>
          </div>
        }
      />
      <div className="flex flex-col gap-4 px-4 pt-4 pb-8 lg:px-6">
        {/* As explicações ficam no ⓘ (pedido do Bruno, 31/10); a garantia principal continua à vista. */}
        <p className="m-0 flex items-center gap-2 text-sm text-texto">
          <ShieldCheck size={18} aria-hidden className="shrink-0 text-primaria" />
          <span>Nada é enviado sem você confirmar.</span>
          <Info rotulo="Sobre as campanhas">
            Lembretes de sessão e mensagens para quem está se afastando ou parou de vir. Cada
            paciente recebe uma mensagem só dele, com o nome dele: ninguém vê o contato de outro
            paciente. Pacientes de alta não entram, e quem pedir para não receber fica de fora.
          </Info>
        </p>
        {contaMeta ? (
          <PainelWhatsAppApi
            config={estado.whatsappApi ?? null}
            aoMudar={recarregar}
            aoFechar={() => setContaMeta(false)}
          />
        ) : (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-texto-suave">WhatsApp:</span>
            {estado.whatsappApi ? (
              <Etiqueta tom="sucesso">automático ligado (API da Meta)</Etiqueta>
            ) : (
              <Etiqueta tom="neutro">fila grátis, um toque por paciente</Etiqueta>
            )}
            <Botao variante="fantasma" className="h-8 px-2.5" onClick={() => setContaMeta(true)}>
              <Zap size={15} aria-hidden />
              {estado.whatsappApi
                ? 'Configurar envio automático'
                : 'Ligar envio automático (pago à Meta)'}
            </Botao>
          </div>
        )}

        {editando && !editando.id && editor(editando)}

        {organizando && (
          <OrganizarCategorias
            categorias={estado.categorias}
            campanhas={campanhas}
            aoFechar={() => setOrganizando(false)}
            aoGravar={async () => {
              setOrganizando(false);
              await recarregar();
            }}
          />
        )}

        <Passo numero={1} titulo="Qual campanha você quer fazer?" />
        <ul
          aria-label="Categorias"
          className="m-0 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-3 xl:grid-cols-5"
        >
          {grupos.map(({ categoria, campanhas: daCategoria }) => {
            const ativa = categoria.id === grupoAberto?.categoria.id;
            const contatar = daCategoria.reduce(
              (t, c) => t + (listas.get(c.id)?.contatar.length ?? 0),
              0,
            );
            return (
              <li key={categoria.id || 'sem'}>
                <button
                  type="button"
                  aria-expanded={ativa}
                  aria-controls="campanhas-da-categoria"
                  onClick={() => abrir(ativa ? null : categoria.id)}
                  className={`flex h-full w-full flex-col gap-1 rounded-2xl border p-3 text-left transition-colors ${
                    ativa
                      ? 'border-primaria bg-info-fundo shadow-[inset_0_0_0_1px_var(--color-primaria)]'
                      : 'border-borda bg-superficie-elevada hover:bg-superficie'
                  }`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold break-words">{categoria.nome}</span>
                    <ChevronDown
                      size={16}
                      aria-hidden
                      className={`shrink-0 text-texto-suave transition-transform ${ativa ? 'rotate-180' : ''}`}
                    />
                  </span>
                  <span className="text-xs text-texto-suave tabular-nums">
                    {daCategoria.length} {daCategoria.length === 1 ? 'campanha' : 'campanhas'}
                    {contatar > 0 && ` · ${contatar} para contatar`}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        {grupoAberto && (
          <ul
            id="campanhas-da-categoria"
            aria-label={`Campanhas: ${grupoAberto.categoria.nome}`}
            className="m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2 xl:grid-cols-4"
          >
            {grupoAberto.campanhas.map((c) => {
              const l = listas.get(c.id);
              const r = resultado(c.id, estado.contatos, pacientes, c.publico);
              const ativa = c.id === atual?.id;
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    aria-pressed={ativa}
                    onClick={() => {
                      setEscolhida(c.id);
                      setEmMassa(null);
                    }}
                    className={`flex h-full w-full flex-col gap-1 rounded-2xl border p-3 text-left transition-colors ${
                      ativa
                        ? 'border-primaria bg-superficie-elevada shadow-[inset_0_0_0_1px_var(--color-primaria)]'
                        : 'border-borda bg-superficie-elevada hover:bg-superficie'
                    }`}
                  >
                    {/* Deixa claro que é uma campanha (mensagem para um grupo de pacientes), não
                        uma sessão: "Lembrete da sessão de amanhã" parecia sessão (Bruno, 02/11). */}
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-primaria uppercase">
                      <Megaphone size={13} aria-hidden className="shrink-0" />
                      Campanha
                    </span>
                    <span className="text-sm font-semibold">{c.nome}</span>
                    <span className="text-xs text-texto-suave">
                      Quem recebe: {PUBLICOS[c.publico].nome}
                    </span>
                    <span className="text-xs text-texto-suave tabular-nums">
                      {l?.contatar.length ?? 0}{' '}
                      {(l?.contatar.length ?? 0) === 1 ? 'paciente' : 'pacientes'} para contatar
                      {r.contatados > 0 &&
                        ` · ${r.contatados} contatados, ${r.voltaram} ${r.voltaram === 1 ? 'voltou' : 'voltaram'}`}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {atual && lista && (
          <section
            aria-label={atual.nome}
            className="flex flex-col gap-4 rounded-2xl border border-borda bg-superficie-elevada p-4"
          >
            <header className="flex flex-wrap items-start gap-2">
              <span
                aria-hidden
                className="flex size-8 shrink-0 items-center justify-center rounded-ui bg-info-fundo text-primaria"
              >
                <Megaphone size={16} />
              </span>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="text-[11px] font-semibold tracking-wide text-primaria uppercase">
                  Campanha
                </span>
                <h2 className="m-0 flex items-center gap-1.5 text-base font-semibold">
                  <span className="min-w-0 break-words">{atual.nome}</span>
                  <Info rotulo="Para quem é esta campanha">
                    {PUBLICOS[atual.publico].descricao}
                  </Info>
                </h2>
              </div>
            </header>
            <Resultado campanha={atual} estado={estado} />
            {atual.publico === 'tempo_medio' && <TempoMedio />}
            <Passo numero={2} titulo="Como você quer mandar?" />
            {lista.contatar.length === 0 && !emMassa && (
              <p className="m-0 text-sm text-texto-suave">
                Ninguém para contatar agora; veja o motivo no passo 4.
              </p>
            )}
            {!emMassa && lista.contatar.length > 0 && !/DD\/MM/.test(atual.texto) && (
              <div className="flex flex-wrap gap-2">
                <Botao
                  onClick={() => setEmMassa({ tipo: 'email' })}
                  disabled={!lista.contatar.some((a) => a.email)}
                >
                  <Send size={16} aria-hidden />
                  E-mail para todos ({lista.contatar.filter((a) => a.email).length})
                </Botao>
                <Botao
                  onClick={() => setEmMassa({ tipo: 'whatsapp' })}
                  disabled={!lista.contatar.some((a) => a.celular)}
                >
                  <ListOrdered size={16} aria-hidden />
                  WhatsApp em sequência, grátis ({lista.contatar.filter((a) => a.celular).length})
                </Botao>
                {estado.whatsappApi && (
                  <Botao
                    onClick={() => setEmMassa({ tipo: 'whatsappApi' })}
                    disabled={!atual.modeloMeta || !lista.contatar.some((a) => a.celular)}
                    title={
                      atual.modeloMeta
                        ? undefined
                        : 'Escreva o nome do modelo aprovado na Meta em Editar mensagem'
                    }
                  >
                    <Zap size={16} aria-hidden />
                    WhatsApp automático ({lista.contatar.filter((a) => a.celular).length})
                  </Botao>
                )}
              </div>
            )}
            {!emMassa && estado.whatsappApi && !atual.modeloMeta && lista.contatar.length > 0 && (
              <p className="m-0 flex items-center gap-1.5 text-xs text-texto-suave">
                WhatsApp automático: falta o modelo da Meta.
                <Info rotulo="Sobre o modelo da Meta">
                  Cadastre o texto como modelo na Meta e escreva o nome dele em Editar mensagem.
                </Info>
              </p>
            )}
            {emMassa?.tipo === 'whatsappApi' && estado.whatsappApi && atual.modeloMeta && (
              <EnvioWhatsAppApi
                key={atual.id}
                alvos={lista.contatar.filter((a) => a.celular)}
                campanha={{ ...atual, modeloMeta: atual.modeloMeta }}
                config={estado.whatsappApi}
                profissional={profissional}
                aoRegistrar={recarregar}
                aoFechar={() => setEmMassa(null)}
              />
            )}
            {emMassa?.tipo === 'email' && (
              <EnvioEmail
                key={`${atual.id}:${emMassa.so ?? ''}`}
                alvos={
                  emMassa.so
                    ? [...lista.contatar, ...lista.contatados].filter((a) => a.id === emMassa.so)
                    : lista.contatar.filter((a) => a.email)
                }
                campanha={atual}
                marca={marca}
                aoRegistrar={recarregar}
                aoFechar={() => setEmMassa(null)}
              />
            )}
            {emMassa?.tipo === 'whatsapp' && (
              <FilaWhatsApp
                key={atual.id}
                alvos={lista.contatar.filter((a) => a.celular)}
                campanha={atual}
                profissional={profissional}
                aoRegistrar={recarregar}
                aoFechar={() => setEmMassa(null)}
              />
            )}

            <Passo numero={3} titulo="Qual mensagem você quer enviar?" />
            {editando?.id === atual.id ? (
              editor(editando)
            ) : (
              <>
                {atual.visual && (
                  <p className="m-0 flex items-center gap-1.5">
                    <Etiqueta tom="info">E-mail com visual</Etiqueta>
                    <Info rotulo="Sobre o visual do e-mail">
                      O e-mail sai com imagens, botões e cores; o WhatsApp leva o texto abaixo.
                    </Info>
                  </p>
                )}
                <blockquote className="m-0 rounded-ui border-l-4 border-primaria bg-superficie px-3 py-2 text-sm whitespace-pre-line">
                  {preencher(
                    atual.texto,
                    lista.contatar[0]?.nome ?? 'Maria',
                    profissional,
                    lista.contatar[0]?.sessao ?? SESSAO_EXEMPLO,
                    lista.contatar[0]?.vars ?? EXEMPLO_SESSAO,
                  )}
                </blockquote>
                <AvisoSemNome texto={atual.texto} profissional={profissional} />
                {/DD\/MM/.test(atual.texto) && (
                  <p role="alert" className="m-0 rounded-ui bg-aviso-fundo p-2 text-sm text-aviso">
                    Antes de enviar, toque em Editar mensagem e troque DD/MM pelas datas.
                  </p>
                )}
                <Botao className="self-start" onClick={() => setEditando(atual)}>
                  Editar mensagem
                </Botao>
              </>
            )}
            <Passo numero={4} titulo="Quem vai receber" />
            <Grupo titulo="Para contatar" itens={lista.contatar} vazio={vazioDe(atual.publico)}>
              {(a) => (
                <LinhaAlvo
                  key={a.id}
                  alvo={a}
                  campanha={atual}
                  profissional={profissional}
                  aoMudar={recarregar}
                  aoEmailVisual={() => setEmMassa({ tipo: 'email', so: a.id })}
                />
              )}
            </Grupo>
            {lista.contatados.length > 0 && (
              <Grupo
                titulo="Já contatados"
                ajuda={`Voltam para a lista ${PUBLICOS[atual.publico].pausa} dias depois do contato, para não insistir.`}
                itens={lista.contatados}
              >
                {(a) => (
                  <LinhaAlvo
                    key={a.id}
                    alvo={a}
                    campanha={atual}
                    profissional={profissional}
                    aoMudar={recarregar}
                    aoEmailVisual={() => setEmMassa({ tipo: 'email', so: a.id })}
                  />
                )}
              </Grupo>
            )}
            {lista.naoQuerem.length > 0 && (
              <Grupo titulo="Pediram para não receber" itens={lista.naoQuerem}>
                {(a) => (
                  <li
                    key={a.id}
                    className="flex items-center gap-2 border-t border-borda-suave py-2.5"
                  >
                    <NomeAlvo alvo={a} />
                    <Botao
                      onClick={() =>
                        void pedir('definirNaoContatar', { pacienteId: a.id, dia: null }).then(
                          recarregar,
                        )
                      }
                    >
                      Incluir de novo
                    </Botao>
                  </li>
                )}
              </Grupo>
            )}
          </section>
        )}
        {CAMPANHAS_PADRAO.some((p) => !campanhas.some((c) => c.id === p.id)) && (
          <Botao
            variante="fantasma"
            className="self-start"
            onClick={() => void pedir('restaurarSugeridas', {}).then(recarregar)}
          >
            Trazer de volta as campanhas sugeridas apagadas
          </Botao>
        )}
      </div>
    </>
  );
}

/** O passo da história (pedido do Bruno, 31/10): campanha → como mandar → mensagem → quem. */
function Passo({ numero, titulo }: { numero: number; titulo: string }) {
  return (
    <h2 className="m-0 flex items-center gap-2 text-sm font-semibold">
      <span
        aria-hidden
        className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primaria text-xs text-white"
      >
        {numero}
      </span>
      {titulo}
    </h2>
  );
}

function vazioDe(p: Publico): string {
  if (p === 'sessao_amanha')
    return 'Ninguém tem sessão marcada para amanhã (ou todos já foram avisados).';
  if (p === 'se_afastando')
    return 'Ninguém se afastando agora. Quando um paciente faltar seguido, vier menos ou passar do costume sem vir, ele aparece aqui.';
  if (p === 'sem_proxima') return 'Todos os ativos que vieram há pouco já têm a próxima sessão.';
  if (p === 'inativos') return 'Nenhum inativo dos últimos 2 anos para contatar agora.';
  if (p === 'tempo_medio')
    return 'Ninguém está perto do tempo médio em terapia agora (ou ainda não há pacientes que saíram para calcular a média).';
  if (p === 'aniversariantes') return 'Ninguém faz aniversário nos próximos 7 dias.';
  if (p === 'aniversario_inativos') return 'Nenhum inativo faz aniversário nos próximos 7 dias.';
  if (p === 'faltou_sem_remarcar') return 'Ninguém faltou sem remarcar nos últimos 30 dias.';
  if (p === 'nao_voltou_inicio') return 'Todos que começaram nos últimos meses continuaram.';
  if (p === 'inativos_antigos') return 'Nenhum inativo de 2 a 5 anos atrás para contatar agora.';
  if (p === 'aniversario_terapia') return 'Ninguém completa ano de terapia nos próximos 7 dias.';
  if (p === 'personalizado')
    return 'Ninguém neste público agora. Toque em Editar mensagem para mudar quem recebe.';
  return 'Nenhum paciente ativo para contatar agora.';
}

/** O número que esta campanha quer aumentar. */
function TempoMedio() {
  const { pacientes } = useSessao();
  const medio = useMemo(() => tempoMedioEmTerapia(pacientes, hojeLocal()), [pacientes]);
  if (medio === null) return null;
  return (
    <p className="m-0 text-sm">
      Tempo médio em terapia de quem já saiu: <strong>{mesesTexto(medio)}</strong>{' '}
      <Info rotulo="Sobre o tempo médio" className="align-middle">
        A meta desta campanha é fazer esse número subir.
      </Info>
    </p>
  );
}

function Resultado({ campanha, estado }: { campanha: Campanha; estado: EstadoCampanhas }) {
  const { pacientes } = useSessao();
  const r = resultado(campanha.id, estado.contatos, pacientes, campanha.publico);
  if (!r.contatados) return null;
  const pct = Math.round((r.voltaram / r.contatados) * 100);
  if (campanha.publico === 'sessao_amanha')
    return (
      <p className="m-0 text-sm">
        <strong className="tabular-nums">{r.contatados}</strong>{' '}
        {r.contatados === 1 ? 'paciente avisado' : 'pacientes avisados'} ·{' '}
        <strong className="tabular-nums">{r.voltaram}</strong>{' '}
        {r.voltaram === 1 ? 'veio à sessão' : 'vieram à sessão'} ({pct}%)
      </p>
    );
  return (
    <p className="m-0 text-sm">
      <strong className="tabular-nums">{r.contatados}</strong>{' '}
      {r.contatados === 1 ? 'paciente contatado' : 'pacientes contatados'} ·{' '}
      <strong className="tabular-nums">{r.voltaram}</strong>{' '}
      {r.voltaram === 1 ? 'voltou ou marcou sessão' : 'voltaram ou marcaram sessão'} ({pct}%)
    </p>
  );
}

function Grupo({
  titulo,
  ajuda,
  itens,
  vazio,
  children,
}: {
  titulo: string;
  ajuda?: string;
  itens: Alvo[];
  vazio?: string;
  children: (a: Alvo) => ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="m-0 flex items-center gap-1.5 text-sm font-semibold">
        {titulo} <span className="font-normal text-texto-suave tabular-nums">({itens.length})</span>
        {ajuda && <Info rotulo={`Sobre: ${titulo}`}>{ajuda}</Info>}
      </h3>
      {itens.length === 0 ? (
        <p className="m-0 py-2 text-sm text-texto-suave">{vazio}</p>
      ) : (
        <ul aria-label={titulo} className="m-0 flex list-none flex-col p-0">
          {itens.map(children)}
        </ul>
      )}
    </div>
  );
}

function NomeAlvo({ alvo: a }: { alvo: Alvo }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col">
      <Link
        to="/pacientes/$id"
        params={{ id: a.id }}
        className="truncate text-sm font-semibold text-texto no-underline hover:underline"
      >
        {a.nome}
      </Link>
      <span className="text-xs text-texto-suave">{a.motivo}</span>
    </span>
  );
}

function LinhaAlvo({
  alvo: a,
  campanha,
  profissional,
  aoMudar,
  aoEmailVisual,
}: {
  alvo: Alvo;
  campanha: Campanha;
  profissional: string;
  aoMudar: () => Promise<void>;
  /** Com visual, o e-mail sai pela conta (o `mailto:` só leva texto). */
  aoEmailVisual: () => void;
}) {
  const texto = preencher(campanha.texto, a.nome, profissional, a.sessao, a.vars);
  const registrar = (canal: Canal) => void registrarContato(a.id, campanha.id, canal).then(aoMudar);
  // Grupo F (06/11): no lembrete de amanhã, pedir a confirmação e marcar "Confirmada".
  const { pacientes } = useSessao();
  const paciente = pacientes.find((p) => p.id === a.id);
  const aConfirmar =
    campanha.publico === 'sessao_amanha' && paciente
      ? sessaoDoDia(paciente, somarDias(hojeLocal(), 1))
      : null;
  return (
    <li className="flex flex-col gap-2 border-t border-borda-suave py-2.5 sm:flex-row sm:items-center">
      <NomeAlvo alvo={a} />
      <div className="flex flex-wrap items-center gap-1.5">
        {aConfirmar && (
          <BotoesConfirmar sessao={aConfirmar} paciente={{ nome: a.nome, celular: a.celular }} />
        )}
        {a.contato && (
          <span className="text-xs text-texto-suave">
            {CANAL[a.contato.canal]} em {dataBr(a.contato.em)}
          </span>
        )}
        {a.contato &&
          (a.voltou ? (
            <Etiqueta tom="sucesso">
              {campanha.publico === 'sessao_amanha' ? 'Veio' : 'Voltou'}
            </Etiqueta>
          ) : (
            <Etiqueta tom="neutro">Aguardando</Etiqueta>
          ))}
        {a.celular ? (
          <a
            href={linkWhatsApp(a.celular, texto)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => registrar('whatsapp')}
            aria-label={`WhatsApp para ${a.nome}`}
            className={estiloBotao({ variante: 'sucesso', tamanho: 'medio' })}
          >
            <MessageCircle size={15} aria-hidden />
            WhatsApp
          </a>
        ) : null}
        {a.email && campanha.visual ? (
          <button
            type="button"
            onClick={aoEmailVisual}
            aria-label={`E-mail para ${a.nome}`}
            className={estiloBotao({ tamanho: 'medio' })}
          >
            <Mail size={15} aria-hidden />
            E-mail
          </button>
        ) : a.email ? (
          <a
            href={linkEmail(
              a.email,
              assuntoPreenchido(campanha.assunto, a.nome, profissional, a.sessao, a.vars),
              texto,
            )}
            onClick={() => registrar('email')}
            aria-label={`E-mail para ${a.nome}`}
            className={estiloBotao({ tamanho: 'medio' })}
          >
            <Mail size={15} aria-hidden />
            E-mail
          </a>
        ) : null}
        {!a.celular && !a.email && (
          <Link
            to="/pacientes/$id/editar"
            params={{ id: a.id }}
            className="text-xs text-primaria no-underline hover:underline"
          >
            Sem celular nem e-mail: completar cadastro
          </Link>
        )}
        <button
          type="button"
          title="O paciente pediu para não receber mensagens"
          aria-label={`${a.nome} não quer receber mensagens`}
          onClick={() =>
            void pedir('definirNaoContatar', { pacienteId: a.id, dia: hojeLocal() }).then(aoMudar)
          }
          className={estiloBotao({ variante: 'fantasma', tamanho: 'medio', icone: true })}
        >
          <UserX size={16} aria-hidden />
        </button>
      </div>
    </li>
  );
}

function EditorCampanha({
  campanha,
  categorias,
  exemplo,
  marca,
  metaLigada,
  aoFechar,
  aoGravar,
}: {
  campanha: Campanha;
  categorias: Categoria[];
  metaLigada: boolean;
  exemplo: string;
  marca: Marca;
  aoFechar: () => void;
  aoGravar: (id: string) => Promise<void>;
}) {
  const [c, setC] = useState(campanha);
  // A campanha de cobrança chega com a categoria "nova" quando Cobranças ainda não existe.
  const [categoria, setCategoria] = useState(() =>
    campanha.categoria === NOVA_CATEGORIA ? NOVA_CATEGORIA : categoriaDe(campanha, categorias),
  );
  const [novaCategoria, setNovaCategoria] = useState(() =>
    campanha.categoria === NOVA_CATEGORIA ? CATEGORIA_COBRANCA : '',
  );
  const [erros, setErros] = useState<Record<string, string>>({});
  const mensagem = useRef<HTMLTextAreaElement>(null);
  const padrao = padraoDe(campanha.id);
  const profissional = marca.profissional;
  const alerta = alertaEtico(`${c.assunto} ${c.texto} ${c.visual ? textoDoVisual(c.visual) : ''}`);
  const muda = <K extends keyof Campanha>(k: K, v: Campanha[K]) => setC((x) => ({ ...x, [k]: v }));

  // Toque duplo no Salvar gravava duas campanhas iguais (teste 8.6, 26/11): uma gravação por vez.
  const gravando = useRef(false);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (gravando.current) return;
    gravando.current = true;
    try {
      let escolhida = categoria === NOVA_CATEGORIA ? '' : categoria;
      if (categoria === NOVA_CATEGORIA) {
        const nome = novaCategoria.trim();
        if (!nome) return setErros({ categoria: 'Dê um nome à categoria nova.' });
        const igual = categorias.find(
          (x) => x.nome.toLocaleLowerCase('pt-BR') === nome.toLocaleLowerCase('pt-BR'),
        );
        if (igual) escolhida = igual.id;
        else {
          const gravadas = await pedir('salvarCategorias', {
            categorias: [...categorias, { id: '', nome }],
          });
          escolhida = gravadas[gravadas.length - 1]?.id ?? '';
        }
      }
      await aoGravar(await pedir('salvarCampanha', { campanha: { ...c, categoria: escolhida } }));
    } catch (erro) {
      if (erro instanceof ErroBanco && erro.codigo === 'invalido') setErros(erro.campos);
      else throw erro;
    } finally {
      gravando.current = false;
    }
  }

  return (
    <form
      onSubmit={(e) => void salvar(e)}
      aria-label={campanha.id ? 'Editar campanha' : 'Nova campanha'}
      className="flex flex-col gap-3 rounded-2xl border border-primaria bg-superficie-elevada p-4"
    >
      <h2 className="m-0 text-base font-semibold">
        {campanha.id ? 'Editar campanha' : 'Nova campanha'}
      </h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <CampoTexto
          rotulo="Nome da campanha"
          value={c.nome}
          onChange={(e) => muda('nome', e.target.value)}
          {...(erros.nome ? { erro: erros.nome } : {})}
        />
        <CampoEscolha
          rotulo="Para quem"
          value={c.publico}
          onChange={(e) => {
            const publico = e.target.value as Publico;
            setC((x) =>
              publico === 'personalizado'
                ? { ...x, publico, filtro: x.filtro ?? FILTRO_VAZIO }
                : { ...x, publico },
            );
          }}
          opcoes={Object.entries(PUBLICOS).map(([valor, p]) => ({ valor, rotulo: p.nome }))}
          ajuda={PUBLICOS[c.publico].descricao}
        />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <CampoEscolha
          rotulo="Categoria"
          value={categoria}
          onChange={(e) => setCategoria(e.target.value)}
          opcoes={[
            ...categorias.map((x) => ({ valor: x.id, rotulo: x.nome })),
            ...(categorias.some((x) => x.id === categoria) || categoria === NOVA_CATEGORIA
              ? []
              : [{ valor: categoria, rotulo: 'Sem categoria' }]),
            { valor: NOVA_CATEGORIA, rotulo: 'Nova categoria…' },
          ]}
        />
        {categoria === NOVA_CATEGORIA && (
          <CampoTexto
            rotulo="Nome da categoria nova"
            value={novaCategoria}
            onChange={(e) => setNovaCategoria(e.target.value)}
            {...(erros.categoria ? { erro: erros.categoria } : {})}
          />
        )}
      </div>
      {c.publico === 'personalizado' && (
        <PublicoCampanha filtro={c.filtro ?? FILTRO_VAZIO} aoMudar={(f) => muda('filtro', f)} />
      )}
      {erros.filtro && (
        <p role="alert" className="m-0 rounded-ui bg-perigo-fundo p-2 text-sm text-perigo">
          {erros.filtro}
        </p>
      )}
      <CampoTexto
        rotulo="Assunto do e-mail"
        value={c.assunto}
        onChange={(e) => muda('assunto', e.target.value)}
      />
      <CampoArea
        ref={mensagem}
        rotulo="Mensagem"
        value={c.texto}
        onChange={(e) => muda('texto', e.target.value)}
        ajuda={`{nome} vira o primeiro nome do paciente e {profissional}, o seu nome.${c.publico === 'sessao_amanha' ? ' {data} e {horario} vêm da sessão de amanhã; {link}, o link da chamada (some na sessão presencial).' : ''} Não escreva nada clínico: outra pessoa pode ver a mensagem.`}
        rows={6}
        {...(erros.texto ? { erro: erros.texto } : {})}
      />
      <BotaoVariaveis
        campo={mensagem}
        valor={c.texto}
        aoMudar={(t) => muda('texto', t)}
        lembrete={c.publico === 'sessao_amanha'}
      />
      {alerta && (
        <p role="alert" className="m-0 rounded-ui bg-aviso-fundo p-2 text-sm text-aviso">
          {alerta}
        </p>
      )}
      <div className="flex flex-col gap-1">
        <span className="text-xs font-semibold text-texto-suave">Como fica</span>
        <blockquote className="m-0 rounded-ui border-l-4 border-primaria bg-superficie px-3 py-2 text-sm whitespace-pre-line">
          {preencher(c.texto, exemplo, profissional, SESSAO_EXEMPLO, EXEMPLO_SESSAO)}
        </blockquote>
        <AvisoSemNome texto={c.texto} profissional={profissional} />
      </div>
      {metaLigada && (
        <CampoModeloMeta
          texto={c.texto}
          utilidade={c.publico === 'sessao_amanha'}
          modelo={c.modeloMeta}
          aoMudar={(m) => muda('modeloMeta', m)}
          {...(erros.modeloMeta ? { erro: erros.modeloMeta } : {})}
        />
      )}
      <div className="flex items-center gap-1.5">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={!!c.visual}
            onChange={(e) => {
              const { visual: _, ...sem } = c;
              setC(e.target.checked ? { ...sem, visual: visualInicial(c.texto) } : sem);
            }}
            className="size-4 accent-[var(--primaria)]"
          />
          <span className="font-medium">E-mail com visual</span>
        </label>
        <Info rotulo="Sobre o visual do e-mail">
          Título, imagens com link, botões, cores e o logo da clínica. Sai pela sua conta Google ou
          Outlook; o WhatsApp continua com o texto acima.
        </Info>
      </div>
      {c.visual && (
        <EditorVisual
          visual={c.visual}
          aoMudar={(v: EmailVisual) => muda('visual', v)}
          marca={marca}
          exemplo={exemplo}
          lembrete={c.publico === 'sessao_amanha'}
        />
      )}
      {erros.visual && (
        <p role="alert" className="m-0 rounded-ui bg-perigo-fundo p-2 text-sm text-perigo">
          {erros.visual}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {padrao && (
          <Botao
            variante="fantasma"
            onClick={() => setC({ ...c, assunto: padrao.assunto, texto: padrao.texto })}
          >
            Voltar ao texto sugerido
          </Botao>
        )}
        {campanha.id && (
          <Botao
            variante="perigo"
            onClick={() =>
              void pedir('apagarCampanha', { id: campanha.id }).then(() => aoGravar(''))
            }
          >
            Apagar campanha
          </Botao>
        )}
        <Botao onClick={aoFechar}>Cancelar</Botao>
        <Botao type="submit" variante="primaria">
          Salvar
        </Botao>
      </div>
    </form>
  );
}

/** Criar, renomear, reordenar e apagar as categorias (31/10). */
function OrganizarCategorias({
  categorias,
  campanhas,
  aoFechar,
  aoGravar,
}: {
  categorias: Categoria[];
  campanhas: Campanha[];
  aoFechar: () => void;
  aoGravar: () => Promise<void>;
}) {
  const [lista, setLista] = useState(categorias);
  const [erro, setErro] = useState<string>();
  const quantas = (id: string) => campanhas.filter((c) => categoriaDe(c, categorias) === id).length;
  const troca = (i: number, j: number) =>
    setLista((l) => {
      const n = [...l];
      [n[i], n[j]] = [n[j] as Categoria, n[i] as Categoria];
      return n;
    });

  async function salvar(e: FormEvent) {
    e.preventDefault();
    try {
      await pedir('salvarCategorias', { categorias: lista });
      await aoGravar();
    } catch (falha) {
      if (falha instanceof ErroBanco && falha.codigo === 'invalido')
        setErro(Object.values(falha.campos).join(' '));
      else throw falha;
    }
  }

  return (
    <form
      onSubmit={(e) => void salvar(e)}
      aria-label="Categorias das campanhas"
      className="flex flex-col gap-3 rounded-2xl border border-primaria bg-superficie-elevada p-4"
    >
      <h2 className="m-0 flex items-center gap-1.5 text-base font-semibold">
        Categorias das campanhas
        <Info rotulo="Como usar as categorias">
          Para mudar uma campanha de categoria, abra a campanha e toque em Editar mensagem. Toque no
          nome de uma categoria na tela de campanhas para recolher ou abrir. Apagar uma categoria
          não apaga as campanhas: elas voltam para a categoria de origem ou ficam em Sem categoria.
        </Info>
      </h2>
      <ul aria-label="Categorias" className="m-0 flex list-none flex-col gap-2 p-0">
        {lista.map((cat, i) => {
          const n = cat.id ? quantas(cat.id) : 0;
          return (
            <li key={cat.id || `nova-${i}`} className="flex flex-wrap items-end gap-2">
              <div className="min-w-40 flex-1">
                <CampoTexto
                  rotulo={`Categoria ${i + 1}`}
                  value={cat.nome}
                  onChange={(e) =>
                    setLista((l) => l.map((x, k) => (k === i ? { ...x, nome: e.target.value } : x)))
                  }
                  ajuda={n ? `${n} ${n === 1 ? 'campanha' : 'campanhas'}` : 'Nenhuma campanha'}
                />
              </div>
              <div className="flex gap-1 pb-6">
                <Botao
                  variante="fantasma"
                  aria-label={`Subir ${cat.nome}`}
                  disabled={i === 0}
                  onClick={() => troca(i, i - 1)}
                >
                  <ArrowUp size={16} aria-hidden />
                </Botao>
                <Botao
                  variante="fantasma"
                  aria-label={`Descer ${cat.nome}`}
                  disabled={i === lista.length - 1}
                  onClick={() => troca(i, i + 1)}
                >
                  <ArrowDown size={16} aria-hidden />
                </Botao>
                <Botao
                  variante="fantasma"
                  aria-label={`Apagar ${cat.nome}`}
                  onClick={() => setLista((l) => l.filter((_, k) => k !== i))}
                >
                  <Trash2 size={16} aria-hidden />
                </Botao>
              </div>
            </li>
          );
        })}
      </ul>
      {erro && (
        <p role="alert" className="m-0 rounded-ui bg-perigo-fundo p-2 text-sm text-perigo">
          {erro}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Botao
          variante="fantasma"
          className="mr-auto"
          onClick={() => setLista((l) => [...l, { id: '', nome: '' }])}
        >
          <Plus size={16} aria-hidden />
          Nova categoria
        </Botao>
        <Botao onClick={aoFechar}>Cancelar</Botao>
        <Botao type="submit" variante="primaria">
          Salvar categorias
        </Botao>
      </div>
    </form>
  );
}

const registrarContato = (paciente: string, campanha: string, canal: Canal) =>
  pedir('registrarContatos', { contatos: [{ paciente, campanha, canal, em: hojeLocal() }] });

const espera = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** Um envio por vez, com uma pausa entre eles: o Gmail e o Outlook barram rajadas. */
const PAUSA_ENTRE_EMAILS_MS = 1200;
/** O Gmail gratuito aceita cerca de 500 por dia; um envio de cada vez fica bem abaixo disso. */
const MAX_POR_ENVIO = 100;

type Situacao = 'esperando' | 'enviando' | 'enviado' | { erro: string };

/** E-mail para todos: confere a lista, escolhe a conta e envia um e-mail por paciente. */
function EnvioEmail({
  alvos,
  campanha,
  marca,
  aoRegistrar,
  aoFechar,
}: {
  alvos: Alvo[];
  campanha: Campanha;
  marca: Marca;
  aoRegistrar: () => Promise<void>;
  aoFechar: () => void;
}) {
  // A lista fica parada durante o envio (quem recebe sai da lista "Para contatar").
  const [fixos] = useState(() => alvos.slice(0, MAX_POR_ENVIO));
  const [marcados, setMarcados] = useState(() => new Set(fixos.map((a) => a.id)));
  const [provedor, setProvedor] = useState<Provedor>(() => provedorLembrado() ?? 'google');
  const [acesso, setAcesso] = useState<Acesso | null>(null);
  const [situacao, setSituacao] = useState<Record<string, Situacao>>({});
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string>();

  useEffect(() => {
    let vivo = true;
    setAcesso(null);
    void acessoDoEmail(provedor).then((a) => vivo && setAcesso(a));
    return () => {
      vivo = false;
    };
  }, [provedor]);

  const profissional = marca.profissional;
  const visual = campanha.visual;
  const dadosDe = (alvo: Alvo) => ({ ...marca, nome: primeiroNome(alvo.nome), vars: alvo.vars });
  const html = (alvo: Alvo) =>
    visual ? montarHtmlDaSessao(visual, dadosDe(alvo), alvo.sessao) : undefined;
  const escolhidos = fixos.filter((a) => marcados.has(a.id) && situacao[a.id] !== 'enviado');
  const enviados = fixos.filter((a) => situacao[a.id] === 'enviado').length;

  async function enviar() {
    setErro(undefined);
    let a = acesso;
    if (!a) {
      try {
        // Direto do toque: o navegador só deixa abrir a janela do login assim.
        a = await entrarNaNuvem(provedor, false, 'email');
        setAcesso(a);
        // A renovação fica no banco cifrado: o próximo envio, mesmo depois do F5, não pede o login.
        if (a.renovacao)
          await pedir('guardarRenovacaoDoEmail', { provedor: a.provedor, renovacao: a.renovacao });
      } catch (e) {
        setErro(
          (e as Error).message === 'janela_bloqueada'
            ? 'O navegador bloqueou a janela do login. Permita janelas para este site e tente de novo.'
            : (e as Error).message,
        );
        return;
      }
    }
    setEnviando(true);
    try {
      for (const [i, alvo] of escolhidos.entries()) {
        if (i > 0) await espera(PAUSA_ENTRE_EMAILS_MS);
        setSituacao((s) => ({ ...s, [alvo.id]: 'enviando' }));
        try {
          await enviarEmail(
            a,
            alvo.email ?? '',
            assuntoPreenchido(campanha.assunto, alvo.nome, profissional, alvo.sessao, alvo.vars),
            preencher(campanha.texto, alvo.nome, profissional, alvo.sessao, alvo.vars),
            html(alvo),
          );
          setSituacao((s) => ({ ...s, [alvo.id]: 'enviado' }));
          await registrarContato(alvo.id, campanha.id, 'email');
        } catch (e) {
          const motivo = (e as Error).message;
          setSituacao((s) => ({ ...s, [alvo.id]: { erro: motivo } }));
          // Acesso vencido, API desligada ou limite do dia: os próximos falhariam igual.
          // Recusa de um e-mail só, ou endereço inválido deste paciente: segue para os outros.
          if (!/recusou \(\d+\)/.test(motivo) && motivo !== ENDERECO_INVALIDO) {
            setErro(motivo);
            if (/venceu/.test(motivo)) setAcesso(null);
            break;
          }
        }
      }
    } finally {
      setEnviando(false);
      await aoRegistrar();
    }
  }

  return (
    <section
      aria-label="E-mail para todos"
      className="flex flex-col gap-3 rounded-ui border border-primaria p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="m-0 flex-1 text-sm font-semibold">E-mail para todos</h3>
        <CampoEscolha
          rotulo="Enviar pela conta"
          value={provedor}
          onChange={(e) => setProvedor(e.target.value as Provedor)}
          opcoes={[
            { valor: 'google', rotulo: 'Google (Gmail)' },
            { valor: 'microsoft', rotulo: 'Microsoft (Outlook)' },
          ]}
          disabled={enviando}
        />
      </div>
      <p className="m-0 flex flex-wrap items-center gap-1.5 text-xs text-texto-suave">
        Um e-mail para cada paciente, pela sua conta.
        {alvos.length > MAX_POR_ENVIO &&
          ` Vão os primeiros ${MAX_POR_ENVIO}; os outros ficam para o próximo envio.`}
        <Info rotulo="Sobre o envio de e-mail">
          Sai do seu e-mail, com o assunto "{campanha.assunto}" e o nome do paciente no texto. Fica
          nos seus enviados.
          {!acesso &&
            ' Na primeira vez, o Psixia pede permissão para enviar e-mails pela sua conta.'}
          {!acesso &&
            provedor === 'google' &&
            !GOOGLE_VERIFICADO &&
            ` ${AVISO_GOOGLE_NAO_VERIFICADO}`}
        </Info>
      </p>
      {visual && fixos[0] && (
        <details className="text-sm">
          <summary className="cursor-pointer text-primaria">Ver o e-mail</summary>
          <iframe
            title="E-mail que será enviado"
            sandbox=""
            srcDoc={montarHtmlDaSessao(visual, dadosDe(fixos[0]), fixos[0].sessao, true).html}
            className="mt-2 h-[480px] w-full rounded-ui border border-borda bg-white"
          />
        </details>
      )}
      <ul
        aria-label="Quem vai receber"
        className="m-0 flex max-h-72 list-none flex-col overflow-y-auto p-0"
      >
        {fixos.map((a) => {
          const s = situacao[a.id];
          return (
            <li key={a.id} className="flex items-center gap-2 border-t border-borda-suave py-1.5">
              <input
                type="checkbox"
                aria-label={`Enviar para ${a.nome}`}
                checked={marcados.has(a.id)}
                disabled={enviando || s === 'enviado'}
                onChange={(e) =>
                  setMarcados((m) => {
                    const n = new Set(m);
                    if (e.target.checked) n.add(a.id);
                    else n.delete(a.id);
                    return n;
                  })
                }
                className="size-4 accent-[var(--primaria)]"
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm">{a.nome}</span>
                <span className="truncate text-xs text-texto-suave">{a.email}</span>
              </span>
              {s === 'enviando' && <Etiqueta tom="info">Enviando</Etiqueta>}
              {s === 'enviado' && <Etiqueta tom="sucesso">Enviado</Etiqueta>}
              {typeof s === 'object' && (
                <Etiqueta tom="perigo" titulo={s.erro}>
                  Não foi
                </Etiqueta>
              )}
            </li>
          );
        })}
      </ul>
      {erro && (
        <p role="alert" className="m-0 rounded-ui bg-perigo-fundo p-2 text-sm text-perigo">
          {erro}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {enviados > 0 && (
          <span className="mr-auto text-sm text-texto-suave tabular-nums">
            {enviados} de {fixos.length} enviados
          </span>
        )}
        <Botao onClick={aoFechar} disabled={enviando}>
          {enviados ? 'Fechar' : 'Cancelar'}
        </Botao>
        <Botao
          variante="primaria"
          onClick={() => void enviar()}
          disabled={enviando || escolhidos.length === 0}
        >
          <Send size={16} aria-hidden />
          {enviando
            ? 'Enviando…'
            : `Enviar ${escolhidos.length} ${escolhidos.length === 1 ? 'e-mail' : 'e-mails'}`}
        </Botao>
      </div>
    </section>
  );
}

/**
 * WhatsApp em sequência: o envio automático só existe pago (API oficial) ou por programas que levam
 * ao banimento do número. A fila abre o WhatsApp de um paciente por vez, com a mensagem pronta; ela
 * envia, volta e passa ao próximo.
 */
function FilaWhatsApp({
  alvos,
  campanha,
  profissional,
  aoRegistrar,
  aoFechar,
}: {
  alvos: Alvo[];
  campanha: Campanha;
  profissional: string;
  aoRegistrar: () => Promise<void>;
  aoFechar: () => void;
}) {
  const [fila] = useState(alvos);
  const [i, setI] = useState(0);
  const [abertos, setAbertos] = useState(0);
  const atual = fila[i];

  return (
    <section
      aria-label="WhatsApp em sequência"
      className="flex flex-col gap-3 rounded-ui border border-primaria p-3"
    >
      <h3 className="m-0 flex items-center gap-1.5 text-sm font-semibold">
        WhatsApp em sequência
        <Info rotulo="Como funciona a sequência">
          Toque em abrir, envie no WhatsApp e volte aqui: o próximo já fica pronto. O WhatsApp não
          permite envio automático sem pagar, e quem tenta por fora tem o número bloqueado.
        </Info>
      </h3>
      {atual ? (
        <>
          <p className="m-0 text-sm tabular-nums">
            Paciente {i + 1} de {fila.length}: <strong>{atual.nome}</strong>
          </p>
          <div className="flex flex-wrap gap-2">
            <a
              href={linkWhatsApp(
                atual.celular ?? '',
                preencher(campanha.texto, atual.nome, profissional, atual.sessao, atual.vars),
              )}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                setAbertos((n) => n + 1);
                setI((n) => n + 1);
                void registrarContato(atual.id, campanha.id, 'whatsapp');
              }}
              className={estiloBotao({ variante: 'sucesso' })}
            >
              <MessageCircle size={16} aria-hidden />
              Abrir WhatsApp de {atual.nome.split(' ')[0]}
            </a>
            <Botao onClick={() => setI((n) => n + 1)}>Pular</Botao>
            <Botao
              variante="fantasma"
              onClick={() => {
                aoFechar();
                void aoRegistrar();
              }}
            >
              Parar
            </Botao>
          </div>
        </>
      ) : (
        <div className="flex items-center gap-2">
          <p className="m-0 flex-1 text-sm">
            Fila concluída: {abertos} {abertos === 1 ? 'mensagem aberta' : 'mensagens abertas'} no
            WhatsApp.
          </p>
          <Botao
            onClick={() => {
              aoFechar();
              void aoRegistrar();
            }}
          >
            Fechar
          </Botao>
        </div>
      )}
    </section>
  );
}

/** {profissional} sem o nome preenchido sairia "Aqui é ." (teste geral, 02/11): avisa onde preencher. */
function AvisoSemNome({ texto, profissional }: { texto: string; profissional: string }) {
  if (!texto.includes('{profissional}') || profissional.trim()) return null;
  return (
    <p className="m-0 rounded-ui bg-aviso-fundo p-2 text-sm text-aviso">
      {'{profissional}'} vai sair em branco: o seu nome ainda não está em{' '}
      <Link to="/configuracoes/profissional" className="underline">
        Dados profissionais
      </Link>
      .
    </p>
  );
}
