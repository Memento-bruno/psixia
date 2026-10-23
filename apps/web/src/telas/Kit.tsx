// Kit de recuperação, troca de senha e "esqueci a senha" (Fase 3). O kit são 24 palavras que abrem
// os dados quando a senha se perde; o app só aceita o kit depois de a pessoa conferir 3 palavras.
import { dataBr } from '@psieasy/core';
import { fraquezaDaSenha, SENHA_MINIMA } from '@psieasy/crypto/regras';
import { Botao, CampoArea, CampoTexto } from '@psieasy/ui';
import { Link, useRouterState } from '@tanstack/react-router';
import { KeyRound, TriangleAlert } from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useSessao } from '../app/sessao';
import { useSincronia } from '../app/sincronia';
import { ErroBanco, pedir } from '../banco/cliente';
import type { Seguranca, Situacao } from '../banco/protocolo';
import { SecaoBiometria } from './Biometria';
import { CabecalhoInterno, Carregando } from './comum';

const normalizar = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

function sortearPosicoes(): number[] {
  const todas = Array.from({ length: 24 }, (_, i) => i);
  const escolhidas: number[] = [];
  const acaso = crypto.getRandomValues(new Uint32Array(3));
  for (const n of acaso) escolhidas.push(...todas.splice(n % todas.length, 1));
  return escolhidas.sort((a, b) => a - b);
}

async function baixarPdf(palavras: string[]) {
  const [{ gerarPdfKit }, { renderSVG }] = await Promise.all([
    import('../documentos/pdf'),
    import('uqr'),
  ]);
  const hoje = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  const criadoEm = dataBr(`${hoje.getFullYear()}-${p(hoje.getMonth() + 1)}-${p(hoje.getDate())}`);
  const pdf = await gerarPdfKit({ palavras, criadoEm }, renderSVG(palavras.join(' ')));
  // Só baixa: nada de "compartilhar", que mandaria o kit para um aplicativo de mensagens.
  const url = URL.createObjectURL(new Blob([pdf as BlobPart], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Kit de recuperacao do Psixia.pdf';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Mostra as palavras, oferece o PDF e só termina depois de conferir 3 palavras. */
export function FazerKit({ aoTerminar }: { aoTerminar: () => void }) {
  const [palavras, setPalavras] = useState<string[]>();
  const [etapa, setEtapa] = useState<'ver' | 'conferir'>('ver');
  const [posicoes, setPosicoes] = useState<number[]>([]);
  const [respostas, setRespostas] = useState<Record<number, string>>({});
  const [erro, setErro] = useState<string>();
  const [baixando, setBaixando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const pediu = useRef(false);

  useEffect(() => {
    if (pediu.current) return;
    pediu.current = true;
    pedir('novoKit', {}).then(setPalavras, (e) => setErro((e as Error).message));
  }, []);

  if (!palavras) return erro ? <p className="m-0 text-sm text-perigo">{erro}</p> : <Carregando />;

  async function pdf() {
    setBaixando(true);
    setErro(undefined);
    try {
      await baixarPdf(palavras as string[]);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setBaixando(false);
    }
  }

  async function conferir(e: FormEvent) {
    e.preventDefault();
    const erradas = posicoes.filter(
      (i) => normalizar(respostas[i] ?? '') !== (palavras as string[])[i],
    );
    if (erradas.length > 0) {
      setErro(
        `${erradas.map((i) => `A palavra ${i + 1}`).join(', ')} não confere. Olhe o kit de novo.`,
      );
      return;
    }
    setSalvando(true);
    setErro(undefined);
    try {
      await pedir('confirmarKit', {});
      aoTerminar();
    } catch (falha) {
      setErro((falha as Error).message);
      setSalvando(false);
    }
  }

  if (etapa === 'ver') {
    return (
      <div className="flex flex-col gap-4">
        <p className="m-0 text-sm">
          Se a senha for esquecida, estas 24 palavras são o único jeito de abrir os dados. Imprima o
          PDF (ou copie à mão, na ordem) e guarde o papel num lugar seguro.
        </p>
        <ol
          aria-label="Palavras do kit"
          className="m-0 grid list-none grid-cols-2 gap-x-3 gap-y-1.5 rounded-ui border border-borda p-3 sm:grid-cols-3"
        >
          {palavras.map((p, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a posição é a identidade (palavras podem repetir).
            <li key={`${i}-${p}`} className="flex items-baseline gap-1.5 text-sm">
              <span className="w-6 text-right text-xs text-texto-fraco tabular-nums">{i + 1}.</span>
              <span className="font-semibold">{p}</span>
            </li>
          ))}
        </ol>
        <p className="m-0 rounded-ui bg-aviso-fundo p-3 text-xs text-aviso">
          Não fotografe e não mande por mensagem: quem tiver estas palavras abre os dados dos
          pacientes. Depois de imprimir, apague o PDF do aparelho.
        </p>
        <div className="flex flex-wrap gap-2">
          <Botao onClick={() => void pdf()} disabled={baixando}>
            {baixando ? 'Gerando o PDF…' : 'Baixar o PDF para imprimir'}
          </Botao>
          <Botao
            variante="primaria"
            onClick={() => {
              setPosicoes(sortearPosicoes());
              setRespostas({});
              setErro(undefined);
              setEtapa('conferir');
            }}
          >
            Já guardei o kit
          </Botao>
        </div>
        {erro && (
          <p className="m-0 text-sm text-perigo" role="alert">
            {erro}
          </p>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void conferir(e)} className="flex flex-col gap-4">
      <p className="m-0 text-sm">
        Para ter certeza de que o kit foi guardado certo, digite estas palavras olhando o papel.
      </p>
      {posicoes.map((i) => (
        <CampoTexto
          key={i}
          rotulo={`Palavra ${i + 1}`}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={respostas[i] ?? ''}
          onChange={(e) => setRespostas((r) => ({ ...r, [i]: e.target.value }))}
          required
        />
      ))}
      {erro && (
        <p className="m-0 text-sm text-perigo" role="alert">
          {erro}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Botao type="button" onClick={() => setEtapa('ver')}>
          Ver as palavras de novo
        </Botao>
        <Botao type="submit" variante="primaria" disabled={salvando}>
          {salvando ? 'Salvando…' : 'Conferir e terminar'}
        </Botao>
      </div>
    </form>
  );
}

function CamposSenhaNova({
  senha,
  confirmar,
  setSenha,
  setConfirmar,
  rotulo = 'Senha nova',
}: {
  senha: string;
  confirmar: string;
  setSenha: (s: string) => void;
  setConfirmar: (s: string) => void;
  rotulo?: string;
}) {
  return (
    <>
      <CampoTexto
        rotulo={rotulo}
        type="password"
        autoComplete="new-password"
        value={senha}
        onChange={(e) => setSenha(e.target.value)}
        ajuda={`Pelo menos ${SENHA_MINIMA} caracteres. Uma frase curta é fácil de lembrar.`}
        erro={avisoDaSenha(senha)}
        required
      />
      <CampoTexto
        rotulo="Repita a senha nova"
        type="password"
        autoComplete="new-password"
        value={confirmar}
        onChange={(e) => setConfirmar(e.target.value)}
        erro={confirmar !== '' && confirmar !== senha ? 'As senhas não são iguais.' : undefined}
        required
      />
    </>
  );
}

/** O porquê de a senha ser fraca, só depois de ela ter o tamanho mínimo (antes, a ajuda basta). */
export const avisoDaSenha = (senha: string) =>
  [...senha].length >= SENHA_MINIMA ? (fraquezaDaSenha(senha) ?? undefined) : undefined;

const senhaNovaOk = (senha: string, confirmar: string) =>
  fraquezaDaSenha(senha) === null && senha === confirmar;

/** As 24 palavras e uma senha nova. Serve à tela de bloqueio e à entrada pela nuvem. */
export function FormKitESenha({
  aoEnviar,
  botao,
  ocupado,
  erro,
}: {
  aoEnviar: (palavras: string, senha: string) => void;
  botao: string;
  ocupado: boolean;
  erro?: string | undefined;
}) {
  const [palavras, setPalavras] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmar, setConfirmar] = useState('');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (senhaNovaOk(senha, confirmar)) aoEnviar(palavras, senha);
      }}
      className="flex flex-col gap-4"
    >
      <CampoArea
        rotulo="As 24 palavras do kit"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        value={palavras}
        onChange={(e) => setPalavras(e.target.value)}
        ajuda="Na ordem do papel, separadas por espaço. Números e acentos não fazem diferença."
        erro={erro}
        required
      />
      <CamposSenhaNova {...{ senha, confirmar, setSenha, setConfirmar }} />
      <Botao
        type="submit"
        variante="primaria"
        disabled={!palavras.trim() || !senhaNovaOk(senha, confirmar) || ocupado}
      >
        {ocupado ? 'Abrindo…' : botao}
      </Botao>
    </form>
  );
}

/** Tela de bloqueio › Esqueci a senha. */
export function RecuperarComKit({ aoAbrir }: { aoAbrir: (s: Situacao) => void }) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string>();
  return (
    <FormKitESenha
      botao="Abrir com o kit"
      ocupado={ocupado}
      erro={erro}
      aoEnviar={async (palavras, nova) => {
        setOcupado(true);
        setErro(undefined);
        try {
          aoAbrir(await pedir('recuperarComKit', { palavras, nova }));
        } catch (e) {
          setErro((e as Error).message);
          setOcupado(false);
        }
      }}
    />
  );
}

function TrocarSenha({ sincroniza }: { sincroniza: boolean }) {
  const [atual, setAtual] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string>();
  const [pronto, setPronto] = useState(false);

  async function trocar(e: FormEvent) {
    e.preventDefault();
    if (!senhaNovaOk(senha, confirmar)) return;
    setOcupado(true);
    setErro(undefined);
    setPronto(false);
    try {
      await pedir('trocarSenha', { atual, nova: senha });
      setAtual('');
      setSenha('');
      setConfirmar('');
      setPronto(true);
    } catch (falha) {
      setErro((falha as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <form onSubmit={(e) => void trocar(e)} className="flex flex-col gap-4">
      <CampoTexto
        rotulo="Senha atual"
        type="password"
        autoComplete="current-password"
        value={atual}
        onChange={(e) => setAtual(e.target.value)}
        erro={erro}
        required
      />
      <CamposSenhaNova {...{ senha, confirmar, setSenha, setConfirmar }} />
      {sincroniza && (
        <p className="m-0 text-xs text-texto-suave">
          A senha nova vale para todos os aparelhos do consultório. Nos outros, o Psixia pede a
          senha nova uma vez, depois da próxima sincronização.
        </p>
      )}
      <Botao
        type="submit"
        variante="primaria"
        className="w-fit"
        disabled={!atual || !senhaNovaOk(senha, confirmar) || ocupado}
      >
        {ocupado ? 'Trocando…' : 'Trocar a senha'}
      </Botao>
      {pronto && (
        <p className="m-0 text-sm text-sucesso" role="status">
          Senha trocada. O kit de recuperação continua valendo.
        </p>
      )}
    </form>
  );
}

function textoDoKit(s: Seguranca): string {
  if (!s.kitCriadoEm) {
    return 'Ainda não há kit. Sem ele, se a senha for esquecida, os dados não podem ser abertos.';
  }
  const feito = `Kit feito em ${dataBr(s.kitCriadoEm.slice(0, 10))}.`;
  return s.kitValeNaNuvem
    ? `${feito} Só vale o kit mais recente.`
    : `${feito} A sincronização foi ligada depois dele, e ele não abre o consultório na nuvem: faça um kit novo.`;
}

/** Configurações › Segurança. */
export function TelaSeguranca() {
  const sync = useSincronia();
  const [s, setS] = useState<Seguranca>();
  const [fazendo, setFazendo] = useState(false);
  const carregar = useCallback(async () => setS(await pedir('seguranca', {})), []);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Configurações', link: { to: '/configuracoes' } }}
        titulo="Segurança"
      />
      <section className="flex flex-col gap-3 border-b border-borda px-4 py-4">
        <h2 className="m-0 text-sm font-semibold">Kit de recuperação</h2>
        {!s ? (
          <Carregando />
        ) : fazendo ? (
          <FazerKit
            aoTerminar={() => {
              setFazendo(false);
              void carregar();
            }}
          />
        ) : (
          <>
            <p
              className={`m-0 text-sm ${!s.kitCriadoEm || !s.kitValeNaNuvem ? 'text-aviso' : 'text-texto-suave'}`}
            >
              {textoDoKit(s)}
            </p>
            <Botao
              className="w-fit"
              variante={s.kitCriadoEm && s.kitValeNaNuvem ? 'secundaria' : 'primaria'}
              onClick={() => setFazendo(true)}
            >
              <KeyRound size={16} aria-hidden />
              {s.kitCriadoEm ? 'Fazer um kit novo' : 'Fazer o kit agora'}
            </Botao>
            {s.kitCriadoEm && (
              <p className="m-0 text-xs text-texto-suave">
                Um kit novo substitui o antigo, que deixa de abrir os dados.
              </p>
            )}
          </>
        )}
      </section>
      <SecaoBiometria />
      <section className="flex flex-col gap-3 px-4 py-4">
        <h2 className="m-0 text-sm font-semibold">Trocar a senha</h2>
        <p className="m-0 text-xs text-texto-suave">
          Os dados não são cifrados de novo: só a chave deles passa a abrir com a senha nova.
        </p>
        <TrocarSenha sincroniza={!!sync.situacao?.ligada} />
      </section>
    </>
  );
}

/** Senha trocada em outro aparelho: este passa a usar a mesma. */
function AdotarSenha({ aoTerminar }: { aoTerminar: () => void }) {
  const [senha, setSenha] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string>();
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setOcupado(true);
        setErro(undefined);
        try {
          await pedir('adotarSenha', { senha });
          aoTerminar();
        } catch (falha) {
          setErro(falha instanceof ErroBanco ? falha.message : String((falha as Error).message));
          setOcupado(false);
        }
      }}
      className="flex flex-wrap items-end gap-2"
    >
      <CampoTexto
        rotulo="Senha nova do Psixia"
        type="password"
        autoComplete="current-password"
        value={senha}
        onChange={(e) => setSenha(e.target.value)}
        erro={erro}
        className="min-w-56 flex-1"
        required
      />
      <Botao type="submit" variante="primaria" disabled={!senha || ocupado}>
        {ocupado ? 'Conferindo…' : 'Usar a senha nova'}
      </Botao>
    </form>
  );
}

/** Avisos no alto do app: falta o kit, ou a senha mudou em outro aparelho. */
export function AvisosSeguranca() {
  const caminho = useRouterState({ select: (r) => r.location.pathname });
  const { rodada } = useSincronia();
  const { situacao } = useSessao();
  const [s, setS] = useState<Seguranca>();
  const carregar = useCallback(async () => {
    try {
      setS(await pedir('seguranca', {}));
    } catch {
      // Bloqueou no meio: o aviso volta quando abrir de novo.
    }
  }, []);
  const ultimaRodada = rodada.tipo === 'ok' ? rodada.em : null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: recarrega ao mudar de tela e a cada sincronização.
  useEffect(() => {
    if (situacao === 'aberto') void carregar();
  }, [carregar, caminho, ultimaRodada, situacao]);

  if (!s) return null;
  if (s.senhaTrocada) {
    return (
      <div
        role="alert"
        className="flex flex-col gap-2 border-b border-borda bg-aviso-fundo px-4 py-3 text-sm"
      >
        <p className="m-0 flex gap-2 text-aviso">
          <TriangleAlert size={16} aria-hidden className="mt-0.5 shrink-0" />A senha do Psixia foi
          trocada em outro aparelho. Digite a senha nova para usar a mesma aqui.
        </p>
        <AdotarSenha aoTerminar={() => void carregar()} />
      </div>
    );
  }
  if (caminho === '/configuracoes/seguranca' || (s.kitCriadoEm && s.kitValeNaNuvem)) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-borda bg-aviso-fundo px-4 py-2 text-sm text-aviso">
      <KeyRound size={16} aria-hidden className="shrink-0" />
      <span className="flex-1">
        {s.kitCriadoEm
          ? 'O kit de recuperação precisa ser refeito para valer na sincronização.'
          : 'Falta o kit de recuperação: sem ele, uma senha esquecida perde os dados.'}
      </span>
      <Link to="/configuracoes/seguranca" className="font-semibold text-primaria">
        Fazer o kit
      </Link>
    </div>
  );
}
