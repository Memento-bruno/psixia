// Sincronização com a nuvem do psicólogo (Fase 3): ligar neste aparelho, ver a situação, entrar
// com um aparelho novo e resolver conflitos de texto clínico.
import { dataBr } from '@psieasy/core';
import { SENHA_MINIMA } from '@psieasy/crypto/regras';
import { Botao, CampoArea, CampoTexto } from '@psieasy/ui';
import { Link } from '@tanstack/react-router';
import { Cloud, CloudOff, RefreshCw, TriangleAlert } from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { useSessao } from '../app/sessao';
import { type EstadoRodada, useSincronia } from '../app/sincronia';
import { ErroBanco, pedir } from '../banco/cliente';
import type { Provedor, Situacao } from '../banco/protocolo';
import type { ConflitoTela } from '../banco/sincronia';
import {
  type Acesso,
  acessoValido,
  entrarNaNuvem,
  entrarNestaJanela,
  NOME_PROVEDOR,
  provedorLembrado,
} from '../nuvem/conta';
import { CabecalhoInterno, Carregando } from './comum';
import { FormKitESenha } from './Kit';

/** `2026-10-21T17:30:00Z` → `21/10/2026 às 14:30` (no relógio do aparelho). */
export function quando(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${dataBr(`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`)} às ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function nomePadraoDoAparelho(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Celular Android' : 'Tablet Android';
  if (/Windows/.test(ua)) return 'Computador Windows';
  if (/Mac/.test(ua)) return 'Mac';
  return 'Este aparelho';
}

const mensagemErro = (e: unknown) =>
  e instanceof ErroBanco && e.codigo === 'senha_errada'
    ? e.message
    : e instanceof ErroBanco && e.codigo === 'nuvem_sem_acesso'
      ? 'O acesso à nuvem venceu. Escolha a nuvem de novo.'
      : e instanceof TypeError
        ? 'Sem conexão com a nuvem. Confira a internet e tente de novo.'
        : (e as Error).message;

/** Os dois botões de nuvem. Abre o login numa janela; se o navegador bloquear, oferece na mesma. */
function EscolherNuvem({
  aoEntrar,
  ocupado,
}: {
  aoEntrar: (a: Acesso) => void;
  ocupado?: boolean;
}) {
  const [abrindo, setAbrindo] = useState<Provedor>();
  const [bloqueada, setBloqueada] = useState<Provedor>();
  const [erro, setErro] = useState<string>();

  async function entrar(p: Provedor) {
    setErro(undefined);
    setBloqueada(undefined);
    setAbrindo(p);
    try {
      aoEntrar(await entrarNaNuvem(p));
    } catch (e) {
      if ((e as Error).message === 'janela_bloqueada') setBloqueada(p);
      else setErro((e as Error).message);
    } finally {
      setAbrindo(undefined);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {(['google', 'microsoft'] as const).map((p) => (
          <Botao
            key={p}
            variante="primaria"
            disabled={abrindo !== undefined || ocupado}
            onClick={() => void entrar(p)}
          >
            <Cloud size={16} aria-hidden />
            {abrindo === p ? 'Esperando o login…' : NOME_PROVEDOR[p]}
          </Botao>
        ))}
      </div>
      {abrindo && (
        <p className="m-0 text-xs text-texto-suave">
          O login abriu numa janela. Entre na conta e autorize; depois volte aqui.
        </p>
      )}
      {bloqueada && (
        <div className="flex flex-col gap-2 rounded-ui bg-aviso-fundo p-3 text-sm text-aviso">
          <p className="m-0">
            O navegador não deixou abrir a janela de login. Você pode entrar nesta mesma janela: o
            Psixia volta sozinho e pede a sua senha de novo.
          </p>
          <Botao className="w-fit" onClick={() => void entrarNestaJanela(bloqueada)}>
            Entrar nesta janela
          </Botao>
        </div>
      )}
      {erro && (
        <p className="m-0 text-sm text-perigo" role="alert">
          {erro}
        </p>
      )}
    </div>
  );
}

/** Senha e nome do aparelho, para entrar no consultório da nuvem (os dados daqui são trocados). */
function FormEntrar({
  acesso,
  substitui,
  aoEntrar,
}: {
  acesso: Acesso;
  substitui: boolean;
  aoEntrar: (s: Situacao) => void;
}) {
  const [senha, setSenha] = useState('');
  const [nome, setNome] = useState(nomePadraoDoAparelho);
  const [confirmado, setConfirmado] = useState(!substitui);
  const [entrando, setEntrando] = useState(false);
  const [erro, setErro] = useState<string>();
  const [peloKit, setPeloKit] = useState(false);

  async function entrarCom(senhaUsada: string, palavras?: string) {
    setEntrando(true);
    setErro(undefined);
    try {
      aoEntrar(
        await pedir('syncEntrar', {
          provedor: acesso.provedor,
          token: acesso.token,
          senha: senhaUsada,
          ...(palavras ? { palavras } : {}),
          nome: nome.trim() || nomePadraoDoAparelho(),
        }),
      );
      void navigator.storage?.persist?.();
    } catch (falha) {
      setErro(mensagemErro(falha));
      setEntrando(false);
    }
  }

  function entrar(e: FormEvent) {
    e.preventDefault();
    void entrarCom(senha);
  }

  const campoNome = (
    <CampoTexto
      rotulo="Nome deste aparelho"
      value={nome}
      onChange={(e) => setNome(e.target.value)}
      ajuda="Aparece na lista de aparelhos do consultório."
    />
  );

  if (peloKit) {
    return (
      <div className="flex flex-col gap-4">
        <p className="m-0 text-sm text-texto-suave">
          Esqueceu a senha? Com o kit de recuperação, este aparelho entra no consultório e a senha
          nova passa a valer em todos os aparelhos.
        </p>
        {campoNome}
        <FormKitESenha
          botao="Entrar com o kit"
          ocupado={entrando || !confirmado}
          erro={erro}
          aoEnviar={(palavras, nova) => void entrarCom(nova, palavras)}
        />
        <button
          type="button"
          className="w-fit text-sm text-primaria"
          onClick={() => {
            setErro(undefined);
            setPeloKit(false);
          }}
        >
          Entrar com a senha
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={entrar} className="flex flex-col gap-4">
      {substitui && (
        <label className="flex gap-2 rounded-ui bg-aviso-fundo p-3 text-sm text-aviso">
          <input
            type="checkbox"
            checked={confirmado}
            onChange={(e) => setConfirmado(e.target.checked)}
          />
          <span>
            Entendi: os dados que estão neste aparelho serão trocados pelos do consultório da nuvem.
            Se houver algo só aqui, faço um backup antes.
          </span>
        </label>
      )}
      <CampoTexto
        rotulo="Senha do Psixia"
        type="password"
        autoComplete="current-password"
        value={senha}
        onChange={(e) => setSenha(e.target.value)}
        ajuda="A mesma senha do Psixia no outro aparelho."
        erro={erro}
        required
      />
      {campoNome}
      <Botao
        type="submit"
        variante={substitui ? 'perigo' : 'primaria'}
        disabled={!senha || !confirmado || entrando}
        className="w-fit"
      >
        {entrando ? 'Baixando os dados…' : 'Entrar no consultório'}
      </Botao>
      <button
        type="button"
        className="w-fit text-sm text-primaria"
        onClick={() => {
          setErro(undefined);
          setPeloKit(true);
        }}
      >
        Esqueci a senha: entrar com o kit
      </button>
    </form>
  );
}

/** Na primeira tela de um aparelho novo: entrar no consultório que já está na nuvem. */
export function EntrarPelaNuvem({ aoEntrar }: { aoEntrar: (s: Situacao) => void }) {
  const [acesso, setAcesso] = useState<Acesso>();
  const [temConsultorio, setTemConsultorio] = useState<boolean>();
  const [erro, setErro] = useState<string>();

  const conferir = useCallback(async (a: Acesso) => {
    setAcesso(a);
    setErro(undefined);
    try {
      setTemConsultorio(
        await pedir('syncNuvemTemConsultorio', { provedor: a.provedor, token: a.token }),
      );
    } catch (e) {
      setErro(mensagemErro(e));
    }
  }, []);

  // Voltando do login "nesta janela", o acesso já está guardado.
  useEffect(() => {
    void acessoValido().then((a) => a && conferir(a));
  }, [conferir]);

  if (!acesso || erro) {
    return (
      <div className="flex flex-col gap-3">
        <p className="m-0 text-sm text-texto-suave">
          Escolha a nuvem onde o consultório foi ligado no outro aparelho.
        </p>
        <EscolherNuvem aoEntrar={(a) => void conferir(a)} />
        {erro && (
          <p className="m-0 text-sm text-perigo" role="alert">
            {erro}
          </p>
        )}
      </div>
    );
  }
  if (temConsultorio === undefined) return <Carregando />;
  if (!temConsultorio) {
    return (
      <div className="flex flex-col gap-3">
        <p className="m-0 rounded-ui bg-aviso-fundo p-3 text-sm text-aviso">
          Esta conta do {NOME_PROVEDOR[acesso.provedor]} ainda não tem um consultório do Psixia.
          Ligue a sincronização primeiro no aparelho que já tem os dados (Configurações ›
          Sincronização), com esta mesma conta.
        </p>
        <Botao className="w-fit" onClick={() => setAcesso(undefined)}>
          Escolher outra conta
        </Botao>
      </div>
    );
  }
  return <FormEntrar acesso={acesso} substitui={false} aoEntrar={aoEntrar} />;
}

/** Ligar a sincronização num aparelho que já tem dados. */
function LigarSincronizacao() {
  const app = useSessao();
  const sync = useSincronia();
  const [acesso, setAcesso] = useState<Acesso>();
  const [temConsultorio, setTemConsultorio] = useState<boolean>();
  const [senha, setSenha] = useState('');
  const [nome, setNome] = useState(nomePadraoDoAparelho);
  const [criando, setCriando] = useState(false);
  const [erro, setErro] = useState<string>();

  const conferir = useCallback(async (a: Acesso) => {
    setAcesso(a);
    setErro(undefined);
    try {
      setTemConsultorio(
        await pedir('syncNuvemTemConsultorio', { provedor: a.provedor, token: a.token }),
      );
    } catch (e) {
      setErro(mensagemErro(e));
      setAcesso(undefined);
    }
  }, []);

  useEffect(() => {
    void acessoValido().then((a) => a && conferir(a));
  }, [conferir]);

  async function criar(e: FormEvent) {
    e.preventDefault();
    if (!acesso) return;
    setCriando(true);
    setErro(undefined);
    try {
      await pedir('syncCriar', {
        provedor: acesso.provedor,
        token: acesso.token,
        senha,
        nome: nome.trim() || nomePadraoDoAparelho(),
      });
      setSenha('');
      await sync.atualizar();
      void sync.rodar();
    } catch (falha) {
      setErro(mensagemErro(falha));
    } finally {
      setCriando(false);
    }
  }

  return (
    <section className="flex flex-col gap-4 px-4 py-4">
      <p className="m-0 text-sm">
        Com a sincronização, o computador e o celular ficam com os mesmos dados. Eles passam pela
        pasta do Psixia no Google Drive ou no OneDrive da psicóloga, sempre cifrados com a senha:
        nem o Google, nem a Microsoft, nem o Psixia conseguem ler. Funciona sem internet: o que
        mudar vai quando a conexão voltar.
      </p>
      {!acesso ? (
        <>
          <h2 className="m-0 text-sm font-semibold">1. Escolha a nuvem</h2>
          <EscolherNuvem aoEntrar={(a) => void conferir(a)} />
          {erro && (
            <p className="m-0 text-sm text-perigo" role="alert">
              {erro}
            </p>
          )}
        </>
      ) : temConsultorio === undefined ? (
        <Carregando />
      ) : temConsultorio ? (
        <>
          <h2 className="m-0 text-sm font-semibold">
            2. Esta conta já tem um consultório do Psixia
          </h2>
          <p className="m-0 text-sm text-texto-suave">
            Outro aparelho já sincroniza por este {NOME_PROVEDOR[acesso.provedor]}. Para usar os
            mesmos dados aqui, entre no consultório.
          </p>
          <FormEntrar
            acesso={acesso}
            substitui
            aoEntrar={(s) => {
              app.definirSituacao(s);
              void app.recarregar();
              void sync.atualizar();
            }}
          />
          <Botao variante="fantasma" className="w-fit" onClick={() => setAcesso(undefined)}>
            Escolher outra conta
          </Botao>
        </>
      ) : (
        <form onSubmit={(e) => void criar(e)} className="flex flex-col gap-4">
          <h2 className="m-0 text-sm font-semibold">2. Confirme a senha deste aparelho</h2>
          <p className="m-0 text-sm text-texto-suave">
            Os dados deste aparelho vão para o {NOME_PROVEDOR[acesso.provedor]}, cifrados. Os outros
            aparelhos vão entrar com esta mesma senha.
          </p>
          <CampoTexto
            rotulo="Senha do Psixia"
            type="password"
            autoComplete="current-password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            erro={erro}
            ajuda={`A senha com que você abre o Psixia (pelo menos ${SENHA_MINIMA} caracteres).`}
            required
          />
          <CampoTexto
            rotulo="Nome deste aparelho"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
          />
          <Botao type="submit" variante="primaria" disabled={!senha || criando} className="w-fit">
            {criando ? 'Enviando os dados cifrados…' : 'Ligar a sincronização'}
          </Botao>
        </form>
      )}
    </section>
  );
}

function TextoRodada({ rodada }: { rodada: EstadoRodada }) {
  switch (rodada.tipo) {
    case 'rodando':
      return <>Sincronizando…</>;
    case 'sem_internet':
      return <>Sem internet. O que mudar fica guardado e vai quando a conexão voltar.</>;
    case 'entrar_de_novo':
      return <>O acesso à nuvem venceu (vale cerca de 1 hora). Toque para entrar de novo.</>;
    case 'erro':
      return <>A última tentativa deu erro: {rodada.mensagem}</>;
    case 'ok':
      return (
        <>
          Sincronizado {quando(rodada.em)}
          {rodada.resumo.enviadas + rodada.resumo.recebidas > 0
            ? ` (${rodada.resumo.enviadas} enviadas, ${rodada.resumo.recebidas} recebidas)`
            : ''}
          .
        </>
      );
    default:
      return null;
  }
}

/** Aparelho perdido ou roubado: deixa de receber o que vier daqui em diante. */
function DesligarAparelho({
  aparelho,
  aoDesligar,
}: {
  aparelho: { id: string; nome: string };
  aoDesligar: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [senha, setSenha] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string>();

  async function desligar(e: FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setErro(undefined);
    try {
      const acesso = await acessoValido();
      if (!acesso) throw new Error('Entre de novo na nuvem (botão acima) e tente outra vez.');
      await pedir('syncDesligarAparelho', {
        provedor: acesso.provedor,
        token: acesso.token,
        aparelho: aparelho.id,
        senha,
      });
      aoDesligar();
    } catch (falha) {
      setErro(mensagemErro(falha));
      setOcupado(false);
    }
  }

  if (!aberto) {
    return (
      <button
        type="button"
        className="mt-1 w-fit text-sm text-perigo"
        onClick={() => setAberto(true)}
      >
        Desligar {aparelho.nome} (perdido ou roubado)
      </button>
    );
  }
  return (
    <form onSubmit={(e) => void desligar(e)} className="mt-2 flex flex-col gap-3">
      <p className="m-0 rounded-ui bg-aviso-fundo p-3 text-sm text-aviso">
        {aparelho.nome} deixa de receber os dados daqui em diante, e o que ele ainda mandar é
        ignorado. Os outros aparelhos recebem uma chave nova sozinhos. Depois, faça um kit de
        recuperação novo: o atual deixa de valer na nuvem.
      </p>
      <CampoTexto
        rotulo="Senha do Psixia"
        type="password"
        autoComplete="current-password"
        value={senha}
        onChange={(e) => setSenha(e.target.value)}
        erro={erro}
        required
      />
      <div className="flex flex-wrap gap-2">
        <Botao type="button" onClick={() => setAberto(false)}>
          Cancelar
        </Botao>
        <Botao type="submit" variante="perigo" disabled={!senha || ocupado}>
          {ocupado ? 'Desligando…' : `Desligar ${aparelho.nome}`}
        </Botao>
      </div>
    </form>
  );
}

export function TelaSincronizacao() {
  const { situacao, rodada, rodar, atualizar } = useSincronia();
  const [desligando, setDesligando] = useState(false);
  const provedor = provedorLembrado();

  async function reconectar() {
    if (!provedor) return;
    try {
      await entrarNaNuvem(provedor, true);
      await rodar();
    } catch (e) {
      if ((e as Error).message === 'janela_bloqueada') await entrarNestaJanela(provedor, true);
    }
  }

  async function desligar() {
    if (
      !window.confirm(
        'Desligar a sincronização neste aparelho? Os dados continuam aqui, mas deixam de ir e vir da nuvem. Para voltar, será preciso entrar de novo no consultório.',
      )
    )
      return;
    setDesligando(true);
    try {
      await pedir('syncDesligar', {});
      await atualizar();
    } finally {
      setDesligando(false);
    }
  }

  const resumo = rodada.tipo === 'ok' ? rodada.resumo : undefined;
  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Configurações', link: { to: '/configuracoes' } }}
        titulo="Sincronização"
      />
      {!situacao ? (
        <Carregando />
      ) : !situacao.ligada ? (
        <LigarSincronizacao />
      ) : (
        <>
          <section className="flex flex-col gap-3 border-b border-borda px-4 py-4">
            <p className="m-0 flex items-center gap-2 text-sm font-semibold">
              {rodada.tipo === 'sem_internet' ? (
                <CloudOff size={16} aria-hidden />
              ) : (
                <Cloud size={16} aria-hidden className="text-primaria" />
              )}
              {provedor ? `Sincroniza pelo ${NOME_PROVEDOR[provedor]}` : 'Sincronização ligada'}
            </p>
            <p className="m-0 text-sm" role="status">
              <TextoRodada rodada={rodada} />
            </p>
            {situacao.pendentes > 0 && rodada.tipo !== 'rodando' && (
              <p className="m-0 text-xs text-texto-suave">
                {situacao.pendentes === 1
                  ? '1 alteração deste aparelho esperando para ir.'
                  : `${situacao.pendentes} alterações deste aparelho esperando para ir.`}
              </p>
            )}
            {resumo && resumo.recusados.length > 0 && (
              <p className="m-0 rounded-ui bg-perigo-fundo p-3 text-sm text-perigo" role="alert">
                {resumo.recusados.length} arquivo(s) da nuvem foram recusados porque não conferem
                (alterados por alguém ou danificados). Nada deles entrou neste aparelho.
              </p>
            )}
            {resumo?.relogioAdiantado && (
              <p className="m-0 rounded-ui bg-aviso-fundo p-3 text-sm text-aviso">
                Um dos aparelhos está com a data ou a hora adiantada em mais de um dia. Acerte o
                relógio dele para as edições ficarem na ordem certa.
              </p>
            )}
            {rodada.tipo === 'entrar_de_novo' && provedor ? (
              <Botao variante="primaria" className="w-fit" onClick={() => void reconectar()}>
                <Cloud size={16} aria-hidden />
                Entrar de novo no {NOME_PROVEDOR[provedor]}
              </Botao>
            ) : (
              <Botao
                className="w-fit"
                disabled={rodada.tipo === 'rodando'}
                onClick={() => void rodar()}
              >
                <RefreshCw size={16} aria-hidden />
                Sincronizar agora
              </Botao>
            )}
          </section>
          {situacao.conflitos > 0 && (
            <Link
              to="/configuracoes/conflitos"
              className="flex items-center gap-2 border-b border-borda bg-aviso-fundo px-4 py-3 text-sm text-aviso no-underline"
            >
              <TriangleAlert size={16} aria-hidden />
              {situacao.conflitos === 1
                ? '1 texto foi escrito em dois aparelhos ao mesmo tempo. Ver e escolher.'
                : `${situacao.conflitos} textos foram escritos em dois aparelhos ao mesmo tempo. Ver e escolher.`}
            </Link>
          )}
          <section className="border-b border-borda">
            <h2 className="m-0 px-4 pt-4 pb-1 text-sm font-semibold">Aparelhos do consultório</h2>
            <ul className="m-0 list-none p-0">
              {situacao.aparelhos.map((a) => (
                <li key={a.id} className="flex flex-col border-b border-borda-suave px-4 py-2.5">
                  <span className="text-[15px] font-semibold">
                    {a.nome}
                    {a.esteAparelho ? ' (este aparelho)' : ''}
                  </span>
                  <span className="text-xs text-texto-suave">
                    {a.desligadoEm
                      ? `Desligado em ${quando(a.desligadoEm)}`
                      : `Entrou em ${quando(a.pareadoEm)}`}
                  </span>
                  {!a.esteAparelho && !a.desligadoEm && (
                    <DesligarAparelho aparelho={a} aoDesligar={() => void rodar()} />
                  )}
                </li>
              ))}
            </ul>
            <p className="m-0 px-4 py-3 text-xs text-texto-suave">
              Para pôr outro aparelho, abra o Psixia nele e escolha "Já uso o Psixia em outro
              aparelho".
            </p>
          </section>
          <section className="px-4 py-4">
            <Botao variante="perigo" disabled={desligando} onClick={() => void desligar()}>
              Desligar a sincronização neste aparelho
            </Botao>
          </section>
        </>
      )}
    </>
  );
}

function CartaoConflito({ c, aoResolver }: { c: ConflitoTela; aoResolver: () => void }) {
  const [texto, setTexto] = useState(() =>
    c.versoes.map((v) => `[${v.nomeAparelho}, ${quando(v.em)}]\n${v.valor ?? ''}`).join('\n\n'),
  );
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string>();

  async function salvar(final: string | null) {
    setSalvando(true);
    setErro(undefined);
    try {
      await pedir('resolverConflito', {
        tabela: c.tabela,
        registro: c.registro,
        campo: c.campo,
        texto: final,
      });
      aoResolver();
    } catch (e) {
      setErro((e as Error).message);
      setSalvando(false);
    }
  }

  return (
    <li className="flex flex-col gap-3 border-b border-borda px-4 py-4">
      <div className="flex flex-col gap-0.5">
        {c.pacienteId ? (
          <Link
            to="/pacientes/$id"
            params={{ id: c.pacienteId }}
            className="text-[15px] font-semibold text-texto"
          >
            {c.paciente}
          </Link>
        ) : (
          <span className="text-[15px] font-semibold">{c.paciente}</span>
        )}
        <span className="text-xs text-texto-suave">{c.onde}</span>
      </div>
      {c.versoes.map((v) => (
        <div key={v.hlc} className="flex flex-col gap-2 rounded-ui bg-superficie p-3">
          <span className="text-xs text-texto-suave">
            Escrito no {v.nomeAparelho}, {quando(v.em)}
          </span>
          <p className="m-0 whitespace-pre-wrap text-sm">{v.valor || '(vazio)'}</p>
          <Botao className="w-fit" disabled={salvando} onClick={() => void salvar(v.valor)}>
            Ficar com esta
          </Botao>
        </div>
      ))}
      <CampoArea
        rotulo="Ou escreva a versão final"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        rows={8}
        erro={erro}
      />
      <Botao
        variante="primaria"
        className="w-fit"
        disabled={salvando}
        onClick={() => void salvar(texto)}
      >
        Salvar a versão final
      </Botao>
    </li>
  );
}

export function TelaConflitos() {
  const sync = useSincronia();
  const [lista, setLista] = useState<ConflitoTela[]>();
  const carregar = useCallback(() => pedir('conflitos', {}).then(setLista), []);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Sincronização', link: { to: '/configuracoes/sincronizacao' } }}
        titulo="Textos em conflito"
      />
      {lista === undefined ? (
        <Carregando />
      ) : lista.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-texto-suave">Nenhum conflito.</p>
      ) : (
        <>
          <p className="m-0 px-4 py-3 text-xs text-texto-suave">
            Estes textos foram escritos em dois aparelhos sem um ver o outro. Nada foi perdido: as
            duas versões estão aqui. Escolha uma ou escreva a versão final; ela vale em todos os
            aparelhos.
          </p>
          <ul className="m-0 list-none border-t border-borda p-0">
            {lista.map((c) => (
              <CartaoConflito
                key={`${c.tabela}:${c.registro}:${c.campo}`}
                c={c}
                aoResolver={() => {
                  void carregar();
                  void sync.atualizar().then(sync.rodar);
                }}
              />
            ))}
          </ul>
        </>
      )}
    </>
  );
}
