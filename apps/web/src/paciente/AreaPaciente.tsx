// A área do paciente (ADR 0029), no navegador dele:
// - entra com Google ou Microsoft (login da agenda, com a pasta do Psixia no Drive/OneDrive dele);
// - o cofre (a chave dele e a lista das psicólogas) mora nessa pasta; nada disso fica no servidor;
// - por psicóloga: o "Meu cadastro" primeiro e o que ela liberou; a resposta vai selada para ela
//   pela caixa da agenda e fica em PDF na pasta "Psixia/<psicóloga>" do Drive/OneDrive dele;
// - o acesso ao Drive vive só nesta aba (sessionStorage) e vence em até 1 hora.
import {
  type ArquivoNaNuvem,
  abrirCofre,
  aceitarConvite,
  type CofrePaciente,
  clienteCaixa,
  ErroCaixa,
  ErroNuvem,
  guardarDocumento,
  type ItemLiberado,
  idDeEnvio,
  itemRespondido,
  type NuvemPaciente,
  nuvemGoogle,
  nuvemMicrosoft,
  type PsicologaDoPaciente,
  psicologaDireta,
  sincronizar,
  somarAgenda,
} from '@psixia/area-paciente';
import {
  type DadosResposta,
  documentoPreenchido,
  lerConviteLink,
  TITULO_MEU_CADASTRO,
} from '@psixia/core';
import { lerFragmento } from '@psixia/crypto/envelope';
import { Botao, SeloPsixia } from '@psixia/ui';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  FileText,
  FolderOpen,
  Lock,
  LogOut,
  RefreshCw,
  TriangleAlert,
} from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ErroDaArea, Pedido } from '../responder/Responder';

type Provedor = 'google' | 'microsoft';

export type DadosPagina = {
  provedores: Provedor[];
  entrou?: {
    provedor: Provedor;
    nome: string;
    email: string;
    acesso: string;
    expiraEm: number;
    semDrive: boolean;
    adicionar: string;
  };
};

type Sessao = {
  provedor: Provedor;
  nome: string;
  email: string;
  acesso: string;
  /** Quando o acesso ao Drive vence (ms). */
  expira: number;
  semDrive: boolean;
};

const CHAVE_SESSAO = 'psixia.paciente.sessao';
const CHAVE_CONVITE = 'psixia.paciente.convite';
const CHAVE_ADICIONAR = 'psixia.paciente.adicionar';
const APELIDO = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;

const ler = (k: string) => {
  try {
    return sessionStorage.getItem(k);
  } catch {
    return null;
  }
};
const gravarAba = (k: string, v: string | null) => {
  try {
    if (v === null) sessionStorage.removeItem(k);
    else sessionStorage.setItem(k, v);
  } catch {
    // aba sem armazenamento: vale só enquanto a página estiver aberta
  }
};

function sessaoGuardada(): Sessao | null {
  try {
    const s = JSON.parse(ler(CHAVE_SESSAO) ?? 'null') as Sessao | null;
    // Margem de 2 min: o acesso não vence no meio de um envio.
    return s && s.expira - 120_000 > Date.now() ? s : null;
  } catch {
    return null;
  }
}

/** Lê o que veio na volta do login, no endereço (convite, agenda) e guarda nesta aba. */
function lerChegada(dados: DadosPagina): void {
  const url = new URL(location.href);
  if (dados.entrou) {
    const e = dados.entrou;
    gravarAba(
      CHAVE_SESSAO,
      JSON.stringify({
        provedor: e.provedor,
        nome: e.nome,
        email: e.email,
        acesso: e.acesso,
        expira: Date.now() + e.expiraEm * 1000,
        semDrive: e.semDrive,
      } satisfies Sessao),
    );
    if (APELIDO.test(e.adicionar)) gravarAba(CHAVE_ADICIONAR, e.adicionar);
  }
  const adicionar = url.searchParams.get('adicionar') ?? '';
  if (APELIDO.test(adicionar)) gravarAba(CHAVE_ADICIONAR, adicionar);
  const frag = url.hash.slice(1);
  if (frag) gravarAba(CHAVE_CONVITE, frag);
  // Nada de código do login, convite ou agenda no endereço (recarregar não usa de novo).
  if (url.pathname !== '/paciente' || url.search || url.hash) {
    const erro = url.searchParams.get('erro');
    history.replaceState(null, '', erro ? '/paciente?erro=login' : '/paciente');
  }
}

const nuvemDe = (s: Sessao): NuvemPaciente =>
  s.provedor === 'google' ? nuvemGoogle(s.acesso) : nuvemMicrosoft(s.acesso);

type Fase =
  | { fase: 'entrar'; aviso?: string }
  | { fase: 'sem_drive' }
  | { fase: 'carregando'; texto: string }
  | { fase: 'erro'; mensagem: string }
  | { fase: 'pronto' };

const NOME_PROVEDOR: Record<Provedor, string> = { google: 'Google', microsoft: 'Microsoft' };
const NOME_NUVEM: Record<Provedor, string> = { google: 'Google Drive', microsoft: 'OneDrive' };

export function AreaPaciente({ dados }: { dados: DadosPagina }) {
  const [fase, setFase] = useState<Fase>({ fase: 'carregando', texto: 'Abrindo…' });
  const [sessao, setSessao] = useState<Sessao | null>(null);
  const [cofre, setCofre] = useState<CofrePaciente | null>(null);
  const [aviso, setAviso] = useState('');
  const [aberta, setAberta] = useState<string | null>(null);
  const nuvem = useRef<NuvemPaciente | null>(null);
  const cliente = useRef(clienteCaixa());

  const sairPorTempo = useCallback((e: unknown) => {
    if (
      (e instanceof ErroNuvem && e.precisaEntrar) ||
      (e instanceof ErroCaixa && e.precisaEntrar)
    ) {
      gravarAba(CHAVE_SESSAO, null);
      setSessao(null);
      setFase({ fase: 'entrar', aviso: 'Sua sessão terminou. Entre de novo para continuar.' });
      return true;
    }
    return false;
  }, []);

  /** Grava o cofre no Drive/OneDrive dele (e só depois a página apaga algo da caixa). */
  const gravar = useCallback(async (novo: CofrePaciente) => {
    if (!nuvem.current) return;
    await nuvem.current.gravarCofre(novo);
    setCofre(novo);
  }, []);

  const atualizar = useCallback(
    async (atual: CofrePaciente) => {
      const s = await sincronizar(atual, cliente.current);
      if (s.mudou) await gravar(s.cofre);
      await s.confirmar();
      return s;
    },
    [gravar],
  );

  const carregar = useCallback(
    async (s: Sessao) => {
      try {
        setFase({ fase: 'carregando', texto: `Abrindo a sua pasta no ${NOME_NUVEM[s.provedor]}…` });
        nuvem.current = nuvemDe(s);
        let { cofre: c } = await abrirCofre(nuvem.current);
        let mudou = false;
        const avisos: string[] = [];
        const adicionar = ler(CHAVE_ADICIONAR);
        if (adicionar) {
          const somada = await somarAgenda(c, cliente.current, adicionar);
          if (somada) {
            c = somada.cofre;
            mudou ||= somada.mudou;
            setAberta(adicionar);
          } else avisos.push('Não achamos a agenda que você abriu. Ela pode ter saído do ar.');
          gravarAba(CHAVE_ADICIONAR, null);
        }
        const frag = ler(CHAVE_CONVITE);
        if (frag) {
          gravarAba(CHAVE_CONVITE, null);
          try {
            const convite = lerConviteLink(await lerFragmento(frag));
            const r = await aceitarConvite(c, cliente.current, convite);
            c = r.cofre;
            mudou = true;
            if (convite.agenda) setAberta(convite.agenda);
            avisos.push(
              `Pronto! Você entrou na área de ${r.nome}. O que ela liberar aparece aqui em instantes.`,
            );
          } catch (e) {
            if (e instanceof ErroCaixa && !e.precisaEntrar) avisos.push(e.message);
            else if (e instanceof ErroCaixa || e instanceof ErroNuvem) throw e;
            else avisos.push('O link do convite chegou cortado ou alterado. Peça um novo.');
          }
        }
        if (mudou) await gravar(c);
        else setCofre(c);
        setFase({ fase: 'carregando', texto: 'Vendo se chegou algo novo…' });
        const r = await atualizar(c);
        setCofre(r.cofre);
        setAviso(avisos.join(' '));
        setFase({ fase: 'pronto' });
      } catch (e) {
        if (sairPorTempo(e)) return;
        setFase({
          fase: 'erro',
          mensagem:
            e instanceof ErroNuvem || e instanceof ErroCaixa
              ? e.message
              : 'Não deu para abrir a sua área agora. Tente de novo em alguns minutos.',
        });
      }
    },
    [atualizar, gravar, sairPorTempo],
  );

  useEffect(() => {
    lerChegada(dados);
    const s = sessaoGuardada();
    setSessao(s);
    if (!s) {
      const erro = new URL(location.href).searchParams.get('erro');
      setFase({
        fase: 'entrar',
        ...(erro
          ? { aviso: 'O login foi cancelado ou não pôde ser confirmado. Tente de novo.' }
          : {}),
      });
      return;
    }
    if (s.semDrive) {
      setFase({ fase: 'sem_drive' });
      return;
    }
    void carregar(s);
  }, [dados, carregar]);

  async function sair() {
    await cliente.current.sair();
    gravarAba(CHAVE_SESSAO, null);
    setSessao(null);
    setCofre(null);
    setAberta(null);
    setFase({ fase: 'entrar' });
  }

  async function atualizarAgora() {
    if (!cofre) return;
    try {
      setFase({ fase: 'carregando', texto: 'Vendo se chegou algo novo…' });
      const r = await atualizar(cofre);
      setAviso(r.novas ? '' : 'Nada novo por enquanto.');
      setFase({ fase: 'pronto' });
    } catch (e) {
      if (!sairPorTempo(e)) {
        setAviso(e instanceof Error ? e.message : 'Não deu para atualizar agora.');
        setFase({ fase: 'pronto' });
      }
    }
  }

  const psicologa =
    cofre && (cofre.psicologas.find((p) => p.agenda === aberta) ?? psicologaDireta(cofre));

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-4 px-4 pt-4 pb-10">
      <header className="flex items-center gap-2.5">
        <SeloPsixia tamanho={32} />
        <span className="text-base font-bold">Área do paciente</span>
        {sessao && fase.fase !== 'entrar' && (
          <Botao
            variante="fantasma"
            tamanho="pequeno"
            className="ml-auto"
            onClick={() => void sair()}
          >
            <LogOut size={16} aria-hidden /> Sair
          </Botao>
        )}
      </header>
      {fase.fase === 'entrar' && <Entrar provedores={dados.provedores} aviso={fase.aviso} />}
      {fase.fase === 'sem_drive' && sessao && <SemDrive sessao={sessao} />}
      {fase.fase === 'carregando' && (
        <p className="text-sm text-texto-suave" role="status">
          {fase.texto}
        </p>
      )}
      {fase.fase === 'erro' && (
        <Aviso titulo="Não deu para abrir">
          {fase.mensagem}{' '}
          <button
            type="button"
            className="cursor-pointer text-primaria underline"
            onClick={() => sessao && void carregar(sessao)}
          >
            Tentar de novo
          </button>
        </Aviso>
      )}
      {fase.fase === 'pronto' && cofre && sessao && (
        <>
          {aviso && (
            <p role="status" className="m-0 rounded-2xl bg-info-fundo p-3 text-sm">
              {aviso}
            </p>
          )}
          {psicologa ? (
            <DaPsicologa
              key={psicologa.agenda}
              psicologa={psicologa}
              sessao={sessao}
              nuvem={nuvem.current as NuvemPaciente}
              voltar={cofre.psicologas.length > 1 ? () => setAberta('') : undefined}
              atualizar={() => void atualizarAgora()}
              respondido={async (pedidoId) => {
                await gravar(itemRespondido(cofre, psicologa.agenda, pedidoId));
              }}
              aoErro={sairPorTempo}
            />
          ) : (
            <Lista cofre={cofre} abrir={setAberta} atualizar={() => void atualizarAgora()} />
          )}
        </>
      )}
      <footer className="mt-auto pt-6 text-xs leading-relaxed text-texto-suave">
        <p className="m-0 flex items-start gap-1.5">
          <Lock size={14} className="mt-0.5 shrink-0" aria-hidden />
          Suas respostas são trancadas no seu aparelho antes de sair, e só o Psixia da sua psicóloga
          abre. Os seus documentos ficam na sua conta (
          {sessao ? NOME_NUVEM[sessao.provedor] : 'Google Drive ou OneDrive'}), na pasta Psixia. O
          nosso servidor não lê nada disso.
        </p>
        <p className="mt-2 mb-0">
          <a href="/_/privacidade.html" className="text-primaria underline">
            Aviso de privacidade
          </a>{' '}
          · Não é um serviço de emergência: em crise, ligue <a href="tel:188">188</a> (CVV) ou{' '}
          <a href="tel:192">192</a> (SAMU).
        </p>
      </footer>
    </div>
  );
}

// ─── Telas ────────────────────────────────────────────────────────────────────────────────────

function Entrar({ provedores, aviso }: { provedores: Provedor[]; aviso?: string | undefined }) {
  const convite = ler(CHAVE_CONVITE);
  const adicionar = ler(CHAVE_ADICIONAR) ?? '';
  const href = (p: Provedor) =>
    `/_/paciente/entrar?provedor=${p}${adicionar ? `&adicionar=${encodeURIComponent(adicionar)}` : ''}`;
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-borda bg-superficie-elevada p-5">
      <h1 className="m-0 text-xl font-bold">
        {convite ? 'Você recebeu um convite' : 'Entre na sua área'}
      </h1>
      {aviso && (
        <p role="alert" className="m-0 rounded-ui bg-aviso-fundo p-3 text-sm">
          {aviso}
        </p>
      )}
      <p className="m-0 text-sm leading-relaxed text-texto-suave">
        Aqui você atualiza o seu cadastro e responde o que a sua psicóloga liberar: questionários,
        termos, tarefas e o diário de humor. Tudo chega a ela sozinho, e uma cópia em PDF fica na
        sua própria conta.
      </p>
      <p className="m-0 text-sm leading-relaxed text-texto-suave">
        Ao entrar, o {provedores.includes('google') ? 'Google' : 'provedor'} vai pedir acesso só à
        pasta do Psixia no seu Drive (ou OneDrive). O Psixia não vê os seus outros arquivos.
      </p>
      {provedores.length === 0 ? (
        <p className="m-0 text-sm">O login ainda não está disponível. Tente mais tarde.</p>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row">
          {provedores.map((p) => (
            <a
              key={p}
              href={href(p)}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-ui bg-primaria px-4 font-semibold text-sobre-primaria no-underline shadow-ui hover:bg-primaria-forte"
            >
              Entrar com {NOME_PROVEDOR[p]}
            </a>
          ))}
        </div>
      )}
      <p className="m-0 text-xs text-texto-suave">
        Não tem conta Google nem Microsoft? Sem problema: a sua psicóloga pode mandar cada pedido
        por um link, como antes.
      </p>
    </section>
  );
}

function SemDrive({ sessao }: { sessao: Sessao }) {
  return (
    <Aviso titulo={`Falta a permissão da pasta no ${NOME_NUVEM[sessao.provedor]}`}>
      Na tela do {NOME_PROVEDOR[sessao.provedor]}, a opção da pasta do Psixia ficou desmarcada. Sem
      ela não dá para guardar a sua chave e os seus documentos. Entre de novo e deixe essa opção
      marcada.{' '}
      <a
        className="text-primaria underline"
        href={`/_/paciente/entrar?provedor=${sessao.provedor}`}
      >
        Entrar de novo
      </a>
    </Aviso>
  );
}

function Lista({
  cofre,
  abrir,
  atualizar,
}: {
  cofre: CofrePaciente;
  abrir: (agenda: string) => void;
  atualizar: () => void;
}) {
  if (cofre.psicologas.length === 0)
    return (
      <Aviso titulo="Nenhuma psicóloga por aqui ainda">
        Abra a agenda online da sua psicóloga e toque em “Área do paciente”, ou use o convite que
        ela mandar. Ela aparece aqui.
      </Aviso>
    );
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center">
        <h1 className="m-0 text-xl font-bold">Suas psicólogas</h1>
        <Botao variante="fantasma" tamanho="pequeno" className="ml-auto" onClick={atualizar}>
          <RefreshCw size={16} aria-hidden /> Atualizar
        </Botao>
      </div>
      {cofre.psicologas.map((p) => (
        <button
          key={p.agenda}
          type="button"
          onClick={() => abrir(p.agenda)}
          className="flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4 text-left hover:border-primaria"
        >
          <span className="flex flex-col">
            <span className="font-semibold">{p.nome}</span>
            <span className="text-xs text-texto-suave">{resumoDe(p)}</span>
          </span>
          <ChevronRight size={18} className="ml-auto text-texto-suave" aria-hidden />
        </button>
      ))}
    </section>
  );
}

function resumoDe(p: PsicologaDoPaciente): string {
  if (p.desligadaEm) return 'Área fechada por ela';
  if (!p.ligada) return 'Esperando ela liberar a sua área';
  const n = p.itens?.length ?? 0;
  return n ? `${n} ${n === 1 ? 'item para responder' : 'itens para responder'}` : 'Nada pendente';
}

/** "Meu cadastro" primeiro; o resto na ordem em que ela liberou. */
const ordenar = (itens: readonly ItemLiberado[]) =>
  [...itens].sort(
    (a, b) =>
      Number(b.pedido.titulo === TITULO_MEU_CADASTRO) -
        Number(a.pedido.titulo === TITULO_MEU_CADASTRO) || a.recebidoEm.localeCompare(b.recebidoEm),
  );

function DaPsicologa({
  psicologa,
  sessao,
  nuvem,
  voltar,
  atualizar,
  respondido,
  aoErro,
}: {
  psicologa: PsicologaDoPaciente;
  sessao: Sessao;
  nuvem: NuvemPaciente;
  voltar: (() => void) | undefined;
  atualizar: () => void;
  respondido: (pedidoId: string) => Promise<void>;
  aoErro: (e: unknown) => boolean;
}) {
  const [item, setItem] = useState<ItemLiberado | null>(null);
  const [enviado, setEnviado] = useState<{ titulo: string; pdf: string | null } | null>(null);
  const [docs, setDocs] = useState(false);
  const itens = ordenar(psicologa.itens ?? []);
  const cliente = useRef(clienteCaixa());

  async function aoEnviar(it: ItemLiberado, envelope: string, dados: DadosResposta) {
    try {
      await cliente.current.enviar(psicologa.agenda, {
        envelopes: [{ id: idDeEnvio(), envelope }],
      });
    } catch (e) {
      if (aoErro(e)) return;
      throw new ErroDaArea(
        e instanceof ErroCaixa && e.codigo === 'invalido'
          ? 'Esta resposta ficou grande demais para enviar. Encurte os textos e tente de novo.'
          : e instanceof Error
            ? e.message
            : 'Não deu para enviar. Tente de novo.',
      );
    }
    let pdf: string | null = null;
    try {
      pdf = await guardarDocumento(
        nuvem,
        psicologa,
        documentoPreenchido(it.pedido, dados, new Date().toISOString()),
      );
    } catch {
      // A resposta já foi; só a cópia em PDF não ficou (avisado na tela).
    }
    await respondido(it.pedido.id).catch(() => {});
    setItem(null);
    setEnviado({ titulo: it.pedido.titulo, pdf });
    window.scrollTo({ top: 0 });
  }

  if (docs)
    return (
      <Documentos
        psicologa={psicologa}
        sessao={sessao}
        nuvem={nuvem}
        voltar={() => setDocs(false)}
        aoErro={aoErro}
      />
    );

  if (item)
    return (
      <>
        <Voltar onClick={() => setItem(null)} texto={`Voltar para ${psicologa.nome}`} />
        <Pedido
          pedido={item.pedido}
          iniciais={item.valores}
          saudacao={false}
          aoEnviar={(envelope, dados) => aoEnviar(item, envelope, dados)}
        />
      </>
    );

  return (
    <>
      {voltar && <Voltar onClick={voltar} texto="Suas psicólogas" />}
      <section className="flex items-center gap-2">
        <h1 className="m-0 text-xl font-bold">{psicologa.nome}</h1>
        <Botao variante="fantasma" tamanho="pequeno" className="ml-auto" onClick={atualizar}>
          <RefreshCw size={16} aria-hidden /> Atualizar
        </Botao>
      </section>
      {enviado && (
        <section
          role="status"
          className="flex gap-3 rounded-2xl border border-borda bg-sucesso-fundo p-4 text-sm"
        >
          <Check size={20} className="mt-0.5 shrink-0 text-sucesso" aria-hidden />
          <p className="m-0 leading-relaxed">
            “{enviado.titulo}” foi para {psicologa.nome}.{' '}
            {enviado.pdf
              ? `Uma cópia em PDF ficou no seu ${NOME_NUVEM[sessao.provedor]}, na pasta Psixia.`
              : 'Não deu para guardar a cópia em PDF no seu Drive desta vez.'}
          </p>
        </section>
      )}
      {psicologa.desligadaEm ? (
        <Aviso titulo="Área fechada">
          {psicologa.nome} fechou a sua área. O que você já mandou continua com ela, e os seus
          documentos continuam no seu {NOME_NUVEM[sessao.provedor]}.
        </Aviso>
      ) : !psicologa.ligada ? (
        <Aviso titulo="Quase lá">
          A sua área com {psicologa.nome} abre quando ela confirmar o seu cadastro. Se você ainda
          não marcou horário com ela, peça pela agenda dela, ou peça a ela um convite.
        </Aviso>
      ) : itens.length === 0 ? (
        <p className="m-0 text-sm text-texto-suave">
          Nada para responder agora. Quando {psicologa.nome} liberar algo, aparece aqui.
        </p>
      ) : (
        <section className="flex flex-col gap-2" aria-label="Para responder">
          {itens.map((i) => (
            <button
              key={i.pedido.id}
              type="button"
              onClick={() => {
                setEnviado(null);
                setItem(i);
              }}
              className="flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4 text-left hover:border-primaria"
            >
              <FileText size={20} className="shrink-0 text-primaria" aria-hidden />
              <span className="flex flex-col">
                <span className="font-semibold">{i.pedido.titulo}</span>
                <span className="text-xs text-texto-suave">
                  {i.pedido.titulo === TITULO_MEU_CADASTRO
                    ? 'Confira e atualize os seus dados'
                    : i.pedido.conteudo.tipo === 'diario'
                      ? 'Fica aberto: anote os dias e envie quando quiser'
                      : 'Liberado pela sua psicóloga'}
                </span>
              </span>
              <ChevronRight size={18} className="ml-auto text-texto-suave" aria-hidden />
            </button>
          ))}
        </section>
      )}
      <Botao variante="secundaria" className="w-full sm:w-fit" onClick={() => setDocs(true)}>
        <FolderOpen size={16} aria-hidden /> Meus documentos
      </Botao>
    </>
  );
}

function Documentos({
  psicologa,
  sessao,
  nuvem,
  voltar,
  aoErro,
}: {
  psicologa: PsicologaDoPaciente;
  sessao: Sessao;
  nuvem: NuvemPaciente;
  voltar: () => void;
  aoErro: (e: unknown) => boolean;
}) {
  const [lista, setLista] = useState<ArquivoNaNuvem[] | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    nuvem
      .listarPdfs(psicologa.nome)
      .then(setLista)
      .catch((e) => {
        if (!aoErro(e)) setErro('Não deu para listar os seus documentos agora.');
      });
  }, [nuvem, psicologa.nome, aoErro]);

  async function baixar(a: ArquivoNaNuvem) {
    try {
      const bytes = await nuvem.baixarPdf(a.id);
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = a.nome;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      if (!aoErro(e)) setErro('Não deu para abrir este documento agora.');
    }
  }

  return (
    <>
      <Voltar onClick={voltar} texto={`Voltar para ${psicologa.nome}`} />
      <h1 className="m-0 text-xl font-bold">Meus documentos</h1>
      <p className="m-0 text-sm text-texto-suave">
        Cópias do que você mandou para {psicologa.nome}. Elas ficam no seu{' '}
        {NOME_NUVEM[sessao.provedor]}, na pasta Psixia.
      </p>
      {erro && (
        <p role="alert" className="m-0 rounded-ui bg-perigo-fundo p-3 text-sm text-perigo">
          {erro}
        </p>
      )}
      {lista === null && !erro && <p className="text-sm text-texto-suave">Carregando…</p>}
      {lista?.length === 0 && <p className="text-sm text-texto-suave">Nenhum documento ainda.</p>}
      {lista?.map((a) => (
        <button
          key={a.id}
          type="button"
          onClick={() => void baixar(a)}
          className="flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border border-borda bg-superficie-elevada p-3 text-left text-sm hover:border-primaria"
        >
          <FileText size={18} className="shrink-0 text-primaria" aria-hidden />
          {a.nome}
        </button>
      ))}
    </>
  );
}

function Voltar({ onClick, texto }: { onClick: () => void; texto: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex w-fit cursor-pointer items-center gap-1 text-sm text-primaria"
    >
      <ArrowLeft size={16} aria-hidden /> {texto}
    </button>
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
