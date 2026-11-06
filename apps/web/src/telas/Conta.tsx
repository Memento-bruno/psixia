// Entrar pela conta Google ou Microsoft (ADR 0018, escolha do Bruno em 28/10): os botões, o login
// "nesta janela" quando o navegador bloqueia a janela, e a oferta da digital depois de entrar.
import { Botao } from '@psixia/ui';
import { Fingerprint } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { aparelhoTemBiometria, cancelou, criarPasskey } from '../app/passkey';
import { pedir } from '../banco/cliente';
import type { Provedor } from '../banco/protocolo';
import {
  type Acesso,
  acessoQueVoltou,
  EVENTO_ACESSO,
  entrarNaNuvem,
  entrarNestaJanela,
  type Resposta,
} from '../nuvem/conta';

export const NOME_CONTA: Record<Provedor, string> = {
  google: 'Google',
  microsoft: 'Microsoft (Outlook)',
};

/** Onde os dados ficam, cifrados, em cada conta. */
export const PASTA_DA_CONTA: Record<Provedor, string> = {
  google: 'Google Drive',
  microsoft: 'OneDrive',
};

function LogoGoogle() {
  return (
    <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden>
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
      />
    </svg>
  );
}

function LogoMicrosoft() {
  return (
    <svg viewBox="0 0 23 23" width="16" height="16" aria-hidden>
      <path fill="#f35325" d="M1 1h10v10H1z" />
      <path fill="#81bc06" d="M12 1h10v10H12z" />
      <path fill="#05a6f0" d="M1 12h10v10H1z" />
      <path fill="#ffba08" d="M12 12h10v10H12z" />
    </svg>
  );
}

/**
 * Os botões "Entrar com Google" e "Entrar com Microsoft". Abre o login numa janela (ainda dentro do
 * toque, senão o Safari bloqueia); se o navegador bloquear, oferece entrar nesta mesma janela, e a
 * tela continua sozinha quando o login volta. `reconectar`: o aparelho já entrou antes (o login
 * não pede para escolher a conta nem a permissão de novo).
 */
export function BotoesConta({
  provedores = ['google', 'microsoft'],
  reconectar = false,
  ocupado = false,
  aoAcesso,
}: {
  provedores?: readonly Provedor[];
  reconectar?: boolean;
  ocupado?: boolean;
  aoAcesso: (a: Acesso) => void;
}) {
  const [abrindo, setAbrindo] = useState<Provedor>();
  const [bloqueada, setBloqueada] = useState<Provedor>();
  const [erro, setErro] = useState<string>();
  const avisar = useRef(aoAcesso);
  const cancelarLogin = useRef<AbortController | undefined>(undefined);
  avisar.current = aoAcesso;

  // Voltando do login "nesta janela" (a página recarregou), ou com o login terminado pela ponte.
  useEffect(() => {
    void acessoQueVoltou('conta').then((r) => {
      if (r?.acesso) avisar.current(r.acesso);
      else if (r?.erro) setErro(r.erro);
    });
    const aoRecado = (ev: Event) => {
      const r = (ev as CustomEvent<Resposta & { finalidade: string }>).detail;
      if (r.finalidade !== 'conta') return;
      if (r.acesso) avisar.current(r.acesso);
      else if (r.erro) setErro(r.erro);
    };
    window.addEventListener(EVENTO_ACESSO, aoRecado);
    return () => window.removeEventListener(EVENTO_ACESSO, aoRecado);
  }, []);

  async function entrar(p: Provedor) {
    setErro(undefined);
    setBloqueada(undefined);
    setAbrindo(p);
    const cancelar = new AbortController();
    cancelarLogin.current = cancelar;
    try {
      avisar.current(await entrarNaNuvem(p, reconectar, 'conta', cancelar.signal));
    } catch (e) {
      const m = (e as Error).message;
      if (m === 'janela_bloqueada') setBloqueada(p);
      else if (m !== 'cancelado') setErro(m);
    } finally {
      setAbrindo(undefined);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {provedores.map((p) => (
        <Botao
          key={p}
          variante={provedores.length === 1 ? 'primaria' : 'secundaria'}
          className="justify-center"
          disabled={abrindo !== undefined || ocupado}
          onClick={() => void entrar(p)}
        >
          {p === 'google' ? <LogoGoogle /> : <LogoMicrosoft />}
          {abrindo === p ? 'Esperando o login…' : `Entrar com ${NOME_CONTA[p]}`}
        </Botao>
      ))}
      {abrindo && (
        <p className="m-0 text-center text-xs text-texto-suave">
          O login abriu numa janela. Entre na conta e autorize; depois volte aqui.
        </p>
      )}
      {abrindo && (
        <Botao
          variante="secundaria"
          className="justify-center"
          onClick={() => cancelarLogin.current?.abort()}
        >
          Cancelar
        </Botao>
      )}
      {bloqueada && (
        <div className="flex flex-col gap-2 rounded-ui bg-aviso-fundo p-3 text-sm text-aviso">
          <p className="m-0">
            O navegador não deixou abrir a janela de login. Dá para entrar nesta mesma janela: o
            Psixia continua sozinho quando o login terminar.
          </p>
          <Botao
            className="w-fit"
            onClick={() =>
              entrarNestaJanela(bloqueada, reconectar, 'conta').catch((e: Error) =>
                setErro(e.message),
              )
            }
          >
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

/**
 * Depois de entrar: oferece abrir pela digital, pelo rosto ou pelo Windows Hello neste aparelho
 * (assim o dia a dia não pede o login, e o app abre sem internet). Some sozinha se o aparelho não
 * tem, ou se já está ligada.
 */
export function OferecerDigital({ aoTerminar }: { aoTerminar: () => void }) {
  const [tem, setTem] = useState<boolean>();
  const [ligando, setLigando] = useState(false);
  const [erro, setErro] = useState<string>();
  const terminar = useRef(aoTerminar);
  terminar.current = aoTerminar;

  useEffect(() => {
    void Promise.all([aparelhoTemBiometria(), pedir('passkeys', {})]).then(([t, lista]) => {
      if (!t || lista.length > 0) terminar.current();
      else setTem(true);
    });
  }, []);

  async function ligar() {
    setLigando(true);
    setErro(undefined);
    try {
      await pedir('ligarPasskey', await criarPasskey());
      terminar.current();
    } catch (e) {
      if (!cancelou(e)) setErro((e as Error).message);
      setLigando(false);
    }
  }

  if (!tem) return null;
  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 text-center text-sm text-texto-suave">
        Para o dia a dia, o Psixia pode abrir com a digital, o rosto ou o Windows Hello deste
        aparelho, sem entrar na conta toda vez. Assim ele abre também sem internet.
      </p>
      <Botao variante="primaria" onClick={() => void ligar()} disabled={ligando}>
        <Fingerprint size={18} aria-hidden />
        {ligando ? 'Ligando…' : 'Abrir com a digital ou o rosto'}
      </Botao>
      <Botao variante="fantasma" onClick={() => terminar.current()} disabled={ligando}>
        Agora não
      </Botao>
      {erro && (
        <p className="m-0 text-sm text-perigo" role="alert">
          {erro}
        </p>
      )}
    </div>
  );
}

/** O nome do aparelho na lista do consultório (Configurações › Sincronização). */
export function nomePadraoDoAparelho(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Celular Android' : 'Tablet Android';
  if (/Windows/.test(ua)) return 'Computador Windows';
  if (/Mac/.test(ua)) return 'Mac';
  return 'Este aparelho';
}
