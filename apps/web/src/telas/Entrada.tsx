// Primeira abertura (criar a senha) e abertura com senha. Nada do banco aparece antes daqui.
import { SENHA_MINIMA } from '@psieasy/crypto/regras';
import { Botao, CampoTexto } from '@psieasy/ui';
import { Lock } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { useSessao } from '../app/sessao';
import { ErroBanco, pedir } from '../banco/cliente';
import { RestaurarBackup } from './Backup';
import { EntrarComBiometria } from './Biometria';
import { FazerKit, RecuperarComKit } from './Kit';
import { EntrarPelaNuvem } from './Sincronizacao';
import { RecuperarPeloSuporte, useMestra } from './Suporte';

function Moldura({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6 px-4 py-10">
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="flex size-12 items-center justify-center rounded-ui bg-superficie text-primaria">
          <Lock size={22} aria-hidden />
        </span>
        <h1 className="m-0 text-[22px] font-bold tracking-tight">{titulo}</h1>
      </div>
      {children}
    </main>
  );
}

export function TelaCriarSenha() {
  const { definirSituacao } = useSessao();
  const [senha, setSenha] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [erro, setErro] = useState<string>();
  const [criando, setCriando] = useState(false);
  const [kit, setKit] = useState(false);
  const mestra = useMestra().situacao;

  const curta = [...senha].length < SENHA_MINIMA;
  const diferente = confirmar !== '' && confirmar !== senha;

  async function criar(e: FormEvent) {
    e.preventDefault();
    if (curta || senha !== confirmar) return;
    setCriando(true);
    setErro(undefined);
    try {
      await pedir('criar', { senha });
      // Pede ao navegador para não apagar os dados quando faltar espaço.
      void navigator.storage?.persist?.();
      // Antes de entrar, o kit de recuperação: sem ele, uma senha esquecida perde os dados.
      setKit(true);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : String(falha));
      setCriando(false);
    }
  }

  if (kit) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-6 px-4 py-10">
        <h1 className="m-0 text-[22px] font-bold tracking-tight">Kit de recuperação</h1>
        <FazerKit aoTerminar={() => definirSituacao('aberto')} />
      </main>
    );
  }

  return (
    <Moldura titulo="Crie a senha do PsiEasy">
      <p className="m-0 text-center text-sm text-texto-suave">
        Os dados ficam só neste aparelho, cifrados com esta senha.
      </p>
      <form onSubmit={criar} className="flex flex-col gap-4">
        <CampoTexto
          rotulo="Senha"
          type="password"
          autoComplete="new-password"
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          ajuda={`Pelo menos ${SENHA_MINIMA} caracteres. Uma frase curta é fácil de lembrar.`}
          required
        />
        <CampoTexto
          rotulo="Repita a senha"
          type="password"
          autoComplete="new-password"
          value={confirmar}
          onChange={(e) => setConfirmar(e.target.value)}
          erro={diferente ? 'As senhas não são iguais.' : erro}
          required
        />
        <p className="m-0 rounded-ui bg-aviso-fundo p-3 text-xs text-aviso">
          {mestra?.disponivel
            ? 'Anote a senha num lugar seguro. Se perder a senha e o kit de recuperação, o suporte do PsiEasy consegue destravar os dados a seu pedido (dá para desligar isso em Mais › Segurança).'
            : 'Ninguém consegue recuperar esta senha, nem o suporte do PsiEasy. Anote num lugar seguro.'}
        </p>
        <Botao type="submit" variante="primaria" disabled={curta || senha !== confirmar || criando}>
          {criando ? 'Criando…' : 'Criar e entrar'}
        </Botao>
      </form>
      <details className="border-t border-borda pt-4">
        <summary className="cursor-pointer text-center text-sm text-primaria">
          Já uso o PsiEasy em outro aparelho
        </summary>
        <div className="pt-4">
          <EntrarPelaNuvem aoEntrar={definirSituacao} />
        </div>
      </details>
      <details className="border-t border-borda pt-4">
        <summary className="cursor-pointer text-center text-sm text-primaria">
          Já usa o PsiEasy 2? Restaure um backup
        </summary>
        <div className="pt-4">
          <RestaurarBackup substitui={false} aoRestaurar={definirSituacao} />
        </div>
      </details>
    </Moldura>
  );
}

export function TelaDesbloquear() {
  const { definirSituacao } = useSessao();
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<string>();
  const [abrindo, setAbrindo] = useState(false);
  const mestra = useMestra().situacao;
  const [suporteAberto, setSuporteAberto] = useState(false);

  async function abrir(e: FormEvent) {
    e.preventDefault();
    setAbrindo(true);
    setErro(undefined);
    try {
      definirSituacao(await pedir('desbloquear', { senha }));
    } catch (falha) {
      setErro(
        falha instanceof ErroBanco && falha.codigo === 'senha_errada'
          ? 'Senha errada. Tente de novo.'
          : String((falha as Error).message),
      );
      setSenha('');
      setAbrindo(false);
    }
  }

  return (
    <Moldura titulo="PsiEasy bloqueado">
      <EntrarComBiometria aoAbrir={definirSituacao} />
      <form onSubmit={abrir} className="flex flex-col gap-4">
        <CampoTexto
          rotulo="Senha"
          type="password"
          autoComplete="current-password"
          autoFocus
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          erro={erro}
          required
        />
        <Botao type="submit" variante="primaria" disabled={senha === '' || abrindo}>
          {abrindo ? 'Abrindo…' : 'Entrar'}
        </Botao>
      </form>
      <details className="border-t border-borda pt-4">
        <summary className="cursor-pointer text-center text-sm text-primaria">
          Esqueci a senha
        </summary>
        <div className="flex flex-col gap-3 pt-4">
          <p className="m-0 text-sm text-texto-suave">
            Digite as palavras do kit de recuperação e escolha uma senha nova.
          </p>
          <RecuperarComKit aoAbrir={definirSituacao} />
          {mestra?.copia && (
            <details
              className="border-t border-borda pt-4"
              onToggle={(e) => setSuporteAberto(e.currentTarget.open)}
            >
              <summary className="cursor-pointer text-sm text-primaria">
                Perdi também o kit: pedir ao suporte
              </summary>
              {/* Só montado aberto: os campos de senha nova não se confundem com os do kit. */}
              {suporteAberto && (
                <div className="pt-4">
                  <RecuperarPeloSuporte
                    botao="Abrir com o arquivo do suporte"
                    fazerPedido={() => pedir('pedidoDeRecuperacao', {})}
                    aoEnviar={async (texto, senha, nova) =>
                      definirSituacao(await pedir('destravarComArquivo', { texto, senha, nova }))
                    }
                  />
                </div>
              )}
            </details>
          )}
        </div>
      </details>
    </Moldura>
  );
}
