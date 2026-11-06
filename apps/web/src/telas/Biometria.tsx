// Abrir o app com digital, rosto ou Windows Hello: ligar em Configurações › Segurança e usar na tela de
// bloqueio. Sem ela, o app abre entrando na conta.
import { Botao } from '@psixia/ui';
import { Fingerprint } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { conferirSeFoiDesligado } from '../app/conta';
import { aparelhoTemBiometria, cancelou, criarPasskey, lerSegredo } from '../app/passkey';
import { pedir } from '../banco/cliente';
import type { Situacao } from '../banco/protocolo';
import { quando } from './Sincronizacao';

type Ligada = { id: string; sal: string; criadoEm: string };

/** Na tela de bloqueio: aparece só se a digital foi ligada neste aparelho. */
export function EntrarComBiometria({ aoAbrir }: { aoAbrir: (s: Situacao) => void }) {
  const [ligada, setLigada] = useState<Ligada>();
  const [abrindo, setAbrindo] = useState(false);
  const [erro, setErro] = useState<string>();

  useEffect(() => {
    void Promise.all([pedir('passkeys', {}), aparelhoTemBiometria()]).then(([lista, tem]) => {
      if (tem) setLigada(lista[0]);
    });
  }, []);

  if (!ligada) return null;

  async function abrir() {
    if (!ligada) return;
    setAbrindo(true);
    setErro(undefined);
    try {
      const prf = await lerSegredo(ligada.id, ligada.sal);
      const s = await pedir('desbloquearComPasskey', { id: ligada.id, prf });
      // A digital abre sem a conta: com internet, confere antes se o aparelho foi desligado.
      await conferirSeFoiDesligado();
      aoAbrir(s);
    } catch (e) {
      if (!cancelou(e)) setErro((e as Error).message);
      setAbrindo(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Botao variante="primaria" onClick={() => void abrir()} disabled={abrindo}>
        <Fingerprint size={18} aria-hidden />
        {abrindo ? 'Abrindo…' : 'Entrar com digital, rosto ou Windows Hello'}
      </Botao>
      {erro && (
        <p className="m-0 text-sm text-perigo" role="alert">
          {erro}
        </p>
      )}
    </div>
  );
}

/** Configurações › Segurança. */
export function SecaoBiometria() {
  const [tem, setTem] = useState<boolean>();
  const [ligada, setLigada] = useState<Ligada | null>();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string>();

  const carregar = useCallback(async () => {
    const [lista, t] = await Promise.all([pedir('passkeys', {}), aparelhoTemBiometria()]);
    setTem(t);
    setLigada(lista[0] ?? null);
  }, []);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function ligar() {
    setOcupado(true);
    setErro(undefined);
    try {
      await pedir('ligarPasskey', await criarPasskey());
      await carregar();
    } catch (e) {
      if (!cancelou(e)) setErro((e as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  async function desligar() {
    setOcupado(true);
    try {
      await pedir('desligarPasskey', {});
      await carregar();
    } finally {
      setOcupado(false);
    }
  }

  if (tem === undefined || ligada === undefined) return null;
  return (
    <section className="flex flex-col gap-3 border-b border-borda px-4 py-4">
      <h2 className="m-0 text-sm font-semibold">Digital, rosto ou Windows Hello</h2>
      {ligada ? (
        <>
          <p className="m-0 text-sm text-texto-suave">
            Ligado neste aparelho desde {quando(ligada.criadoEm)}. Sem a digital, entre pela conta.
          </p>
          <Botao className="w-fit" onClick={() => void desligar()} disabled={ocupado}>
            Desligar
          </Botao>
        </>
      ) : tem ? (
        <>
          <p className="m-0 text-sm text-texto-suave">
            Abre o Psixia sem entrar na conta toda vez, só neste aparelho, e também sem internet.
          </p>
          <Botao className="w-fit" onClick={() => void ligar()} disabled={ocupado}>
            <Fingerprint size={16} aria-hidden />
            {ocupado ? 'Ligando…' : 'Ligar neste aparelho'}
          </Botao>
        </>
      ) : (
        <p className="m-0 text-sm text-texto-suave">
          Este aparelho ou navegador não oferece digital, rosto ou Windows Hello. O Psixia abre
          entrando na conta.
        </p>
      )}
      {erro && (
        <p className="m-0 text-sm text-perigo" role="alert">
          {erro}
        </p>
      )}
    </section>
  );
}
