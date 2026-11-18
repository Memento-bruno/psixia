// O login no iPhone que voltou no Safari (ADR 0018, atualização de 06/11): o Safari mostra um
// código de 6 números, e o Psixia instalado pede esse código antes de continuar. Fica montado no
// app inteiro, porque o login pode ter começado em qualquer tela (conta, agenda, campanhas).
import { Botao, CampoTexto } from '@psixia/ui';
import { type FormEvent, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  desistirDoCodigo,
  enviarCodigoDoLogin,
  loginEsperandoCodigo,
  ouvirLoginEsperandoCodigo,
} from '../nuvem/conta';

export function PedirCodigoDoLogin() {
  const estado = useSyncExternalStore(ouvirLoginEsperandoCodigo, loginEsperandoCodigo, () => null);
  return estado ? <Dialogo key={estado} estado={estado} /> : null;
}

function Dialogo({ estado }: { estado: string }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState<string>();
  const [conferindo, setConferindo] = useState(false);
  useEffect(() => {
    dialogo.current?.showModal();
  }, []);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setConferindo(true);
    const r = await enviarCodigoDoLogin(estado, codigo);
    // Deu certo (ou acabou): o diálogo some sozinho.
    setConferindo(false);
    setErro(r ?? undefined);
    if (r) setCodigo('');
  }

  return (
    <dialog
      ref={dialogo}
      aria-label="Continuar o login"
      // Esc ou o "voltar": é desistir.
      onCancel={(e) => {
        e.preventDefault();
        desistirDoCodigo(estado);
      }}
      className="m-auto w-[min(24rem,calc(100vw-2rem))] rounded-2xl border border-borda bg-superficie-elevada p-0 text-texto shadow-ui backdrop:bg-black/40"
    >
      <form onSubmit={(e) => void enviar(e)} noValidate className="flex flex-col gap-3 p-4">
        <div className="flex flex-col gap-1">
          <h2 className="m-0 text-base font-semibold">Continuar o login</h2>
          <p className="m-0 text-sm text-texto-suave">
            O login terminou no Safari, que mostrou um código de 6 números. Digite aqui esse código.
          </p>
        </div>
        <CampoTexto
          rotulo="Código do Safari"
          inputMode="numeric"
          autoComplete="off"
          enterKeyHint="done"
          placeholder="000 000"
          // Aceita colar "123 456": fica só com os números.
          value={codigo}
          onChange={(e) => {
            setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6));
            setErro(undefined);
          }}
          erro={erro}
          className="[&_input]:text-center [&_input]:text-2xl [&_input]:tracking-[0.3em]"
        />
        <p className="m-0 text-xs text-texto-suave">
          Se você não tocou em Entrar agora há pouco, toque em Cancelar.
        </p>
        <div className="flex justify-end gap-2">
          <Botao type="button" variante="fantasma" onClick={() => desistirDoCodigo(estado)}>
            Cancelar
          </Botao>
          <Botao type="submit" variante="primaria" disabled={conferindo || codigo.length !== 6}>
            {conferindo ? 'Conferindo…' : 'Continuar'}
          </Botao>
        </div>
      </form>
    </dialog>
  );
}
