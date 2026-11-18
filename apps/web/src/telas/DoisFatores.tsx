// Código do autenticador (opcional, pedido do Bruno em 13/11): uma camada a mais além da conta
// Google ou Microsoft. Quem liga em Configurações › Segurança passa a digitar o código de 6
// números do Google Authenticator (conta Google) ou do Microsoft Authenticator (conta Outlook)
// quando o Psixia for aberto pela conta: aparelho novo, ou depois do bloqueio sem digital. Só no
// primeiro login do dia em cada aparelho (Bruno, 13/11); depois disso, no mesmo dia, não pede mais.
// A digital, o rosto e o Windows Hello continuam abrindo direto: já são um segundo fator do
// próprio aparelho.
//
// O segredo fica no servidor do Psixia, cifrado, e o servidor é quem confere o código (com 5
// tentativas e trava de 15 minutos). Limite honesto: a chave dos dados continua na pasta do app da
// conta (ADR 0018), então isto barra quem abre o Psixia com a conta da psicóloga (o caso comum: o
// computador dela, uma sessão do Google esquecida aberta), não um programador que use a conta
// dela por fora do Psixia.
import { Botao, CampoTexto } from '@psixia/ui';
import { KeyRound } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { atualizarLicenca, chamarServidor, lembrarDoisFatores, useLicenca } from '../app/licenca';
import { svgQr } from '../app/qr';
import type { Provedor } from '../banco/protocolo';
import type { Acesso } from '../nuvem/conta';

export const NOME_AUTENTICADOR: Record<Provedor, string> = {
  google: 'Google Authenticator',
  microsoft: 'Microsoft Authenticator',
};

const SEM_CONTA = 'Entre de novo na sua conta e tente outra vez.';
const DIA_DO_CODIGO = 'psixia.2fa.dia';
/** O dia de hoje no relógio do aparelho (AAAA-MM-DD). */
const hoje = () => new Date().toLocaleDateString('sv-SE');

function codigoJaDadoHoje(): boolean {
  try {
    return localStorage.getItem(DIA_DO_CODIGO) === hoje();
  } catch {
    return false;
  }
}

/** O código certo vale para o resto do dia neste aparelho. */
export function marcarCodigoDeHoje(): void {
  try {
    localStorage.setItem(DIA_DO_CODIGO, hoje());
  } catch {
    // sem armazenamento: pede de novo na próxima vez
  }
}

/**
 * Esta conta pede o código? Pergunta ao servidor (que também traz a licença). Sem resposta: pede o
 * código só se este aparelho já sabe que ele está ligado; senão deixa passar (servidor fora do ar
 * não tranca ninguém fora dos próprios dados).
 */
export async function precisaDoCodigo(acesso: Acesso): Promise<'nao' | 'sim' | 'sem_resposta'> {
  const respondeu = await atualizarLicenca(acesso);
  if (codigoJaDadoHoje()) return 'nao';
  const ligado = (() => {
    try {
      return localStorage.getItem('psixia.2fa.ligado') === '1';
    } catch {
      return false;
    }
  })();
  if (respondeu) return ligado ? 'sim' : 'nao';
  return ligado ? 'sem_resposta' : 'nao';
}

/** A tela do código, antes de abrir os dados. */
export function PedirCodigo({
  acesso,
  semResposta = false,
  aoPassar,
  aoVoltar,
}: {
  acesso: Acesso;
  semResposta?: boolean;
  aoPassar: () => void;
  aoVoltar: () => void;
}) {
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState<string>(
    semResposta
      ? 'Não deu para conferir o código agora (sem internet?). Tente de novo ou abra com a digital.'
      : '',
  );
  const [conferindo, setConferindo] = useState(false);
  async function conferir(e: FormEvent) {
    e.preventDefault();
    setConferindo(true);
    setErro('');
    try {
      const r = await chamarServidor<{ ok?: boolean; reservasRestantes?: number }>(
        '/api/2fa/conferir',
        { codigo },
        acesso,
      );
      if (r.ok && r.j.ok) {
        marcarCodigoDeHoje();
        aoPassar();
        return;
      }
      setErro(
        r.j.mensagem ??
          (r.ok
            ? 'Código errado. Digite o código que aparece agora no aplicativo.'
            : 'Não deu para conferir o código agora. Tente de novo.'),
      );
    } catch {
      setErro('Não deu para conferir o código agora (sem internet?). Tente de novo.');
    }
    setCodigo('');
    setConferindo(false);
  }
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => void conferir(e)}>
      <p className="m-0 text-sm text-texto-suave">
        Abra o <strong>{NOME_AUTENTICADOR[acesso.provedor]}</strong> no celular e digite o código de
        6 números do Psixia. Perdeu o celular? Use um dos códigos de reserva.
      </p>
      <CampoTexto
        rotulo="Código do autenticador"
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
        value={codigo}
        onChange={(e) => setCodigo(e.target.value)}
        erro={erro || undefined}
        required
      />
      <Botao type="submit" variante="primaria" disabled={conferindo || !codigo.trim()}>
        {conferindo ? 'Conferindo…' : 'Continuar'}
      </Botao>
      <Botao variante="fantasma" onClick={aoVoltar}>
        Voltar
      </Botao>
    </form>
  );
}

type Passo =
  | { tipo: 'parado' }
  | { tipo: 'lendo'; segredo: string; endereco: string }
  | { tipo: 'reserva'; codigos: string[] }
  | { tipo: 'desligando' };

/** Configurações › Segurança: ligar ou desligar o código do autenticador. */
export function SecaoDoisFatores({ provedor }: { provedor: Provedor }) {
  const { doisFatores } = useLicenca();
  const [passo, setPasso] = useState<Passo>({ tipo: 'parado' });
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const app = NOME_AUTENTICADOR[provedor];

  async function chamar<T>(caminho: string, corpo: Record<string, unknown> = {}) {
    setOcupado(true);
    setErro('');
    try {
      const r = await chamarServidor<T>(caminho, corpo);
      if (r.j.erro === 'sem_conta') throw new Error(SEM_CONTA);
      if (!r.ok) throw new Error(r.j.mensagem ?? 'Não deu agora. Tente de novo.');
      return r.j;
    } finally {
      setOcupado(false);
    }
  }

  async function ligar() {
    try {
      const j = await chamar<{ segredo: string; endereco: string }>('/api/2fa/iniciar');
      setCodigo('');
      setPasso({ tipo: 'lendo', segredo: j.segredo, endereco: j.endereco });
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  }

  async function confirmar(e: FormEvent) {
    e.preventDefault();
    try {
      const j = await chamar<{ reserva: string[] }>('/api/2fa/confirmar', { codigo });
      lembrarDoisFatores(true);
      marcarCodigoDeHoje();
      setPasso({ tipo: 'reserva', codigos: j.reserva });
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  }

  async function desligar(e: FormEvent) {
    e.preventDefault();
    try {
      await chamar('/api/2fa/desligar', { codigo });
      lembrarDoisFatores(false);
      setPasso({ tipo: 'parado' });
      setCodigo('');
      void atualizarLicenca();
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <section className="flex flex-col gap-3 border-b border-borda px-4 py-4">
      <h2 className="m-0 flex items-center gap-2 text-sm font-semibold">
        <KeyRound size={16} aria-hidden className="text-primaria" />
        Código do autenticador
      </h2>
      {passo.tipo === 'lendo' ? (
        <form className="flex flex-col gap-3" onSubmit={(e) => void confirmar(e)}>
          <p className="m-0 text-sm">
            1. Instale o <strong>{app}</strong> no celular (grátis na loja de apps).
            <br />
            2. Toque em <strong>+</strong> e em <strong>Ler código QR</strong> (ou "Digitalizar um
            código QR") e aponte para o quadrado abaixo.
            <br />
            3. Digite o código de 6 números que aparecer para o Psixia.
          </p>
          <img
            src={`data:image/svg+xml;utf8,${encodeURIComponent(svgQr(passo.endereco))}`}
            alt="QR para o aplicativo autenticador"
            className="w-52 max-w-full rounded-ui bg-white p-2"
          />
          <p className="m-0 text-xs text-texto-suave">
            Abrindo no próprio celular? No aplicativo, escolha "Inserir chave de configuração" e
            digite: <code className="select-all break-all">{passo.segredo}</code>
          </p>
          <CampoTexto
            rotulo="Código de 6 números"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
            erro={erro || undefined}
            required
          />
          <div className="flex flex-wrap gap-2">
            <Botao type="submit" variante="primaria" disabled={ocupado || !codigo.trim()}>
              {ocupado ? 'Conferindo…' : 'Ligar o código'}
            </Botao>
            <Botao variante="fantasma" onClick={() => setPasso({ tipo: 'parado' })}>
              Cancelar
            </Botao>
          </div>
        </form>
      ) : passo.tipo === 'reserva' ? (
        <div className="flex flex-col gap-3">
          <p className="m-0 rounded-ui bg-sucesso-fundo p-3 text-sm text-sucesso" role="status">
            Código ligado. A partir de agora, ao abrir o Psixia pela conta, ele pede o código do{' '}
            {app}.
          </p>
          <p className="m-0 text-sm">
            <strong>Guarde estes códigos de reserva</strong> num lugar seguro (o gerenciador de
            senhas do celular serve). Cada um abre o Psixia uma vez se você perder o celular. Eles
            não aparecem de novo.
          </p>
          <pre className="m-0 rounded-ui bg-superficie p-3 font-mono text-sm">
            {passo.codigos.join('\n')}
          </pre>
          <div>
            <Botao variante="primaria" onClick={() => setPasso({ tipo: 'parado' })}>
              Guardei os códigos
            </Botao>
          </div>
        </div>
      ) : doisFatores ? (
        passo.tipo === 'desligando' ? (
          <form className="flex flex-col gap-3" onSubmit={(e) => void desligar(e)}>
            <CampoTexto
              rotulo={`Código do ${app} (ou um de reserva)`}
              inputMode="numeric"
              autoComplete="one-time-code"
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
              erro={erro || undefined}
              required
            />
            <div className="flex flex-wrap gap-2">
              <Botao type="submit" variante="perigo" disabled={ocupado || !codigo.trim()}>
                Desligar o código
              </Botao>
              <Botao variante="fantasma" onClick={() => setPasso({ tipo: 'parado' })}>
                Cancelar
              </Botao>
            </div>
          </form>
        ) : (
          <>
            <p className="m-0 text-sm">
              <strong>Ligado.</strong> Ao abrir o Psixia pela conta (aparelho novo, ou sem a
              digital), ele pede o código do {app} uma vez por dia em cada aparelho. A digital e o
              rosto abrem direto.
            </p>
            <div>
              <Botao onClick={() => setPasso({ tipo: 'desligando' })}>Desligar</Botao>
            </div>
          </>
        )
      ) : (
        <>
          <p className="m-0 text-sm text-texto-suave">
            Opcional. Uma camada a mais: além da conta, o primeiro login do dia pede o código de 6
            números do {app} no seu celular. Se alguém entrar na sua conta, ainda precisa do seu
            celular para abrir o Psixia. A digital e o rosto continuam abrindo direto.
          </p>
          <div>
            <Botao variante="secundaria" disabled={ocupado} onClick={() => void ligar()}>
              {ocupado ? 'Abrindo…' : 'Ligar o código'}
            </Botao>
          </div>
          {erro && (
            <p className="m-0 text-sm text-perigo" role="alert">
              {erro}
            </p>
          )}
        </>
      )}
    </section>
  );
}
