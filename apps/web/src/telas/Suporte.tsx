// Recuperação pelo suporte (chave mestra, ADR 0011): perdeu a senha E o kit. O app faz um pedido que
// leva só a chave dos dados trancada para a chave do suporte (nenhum dado de paciente). O suporte
// devolve um arquivo e passa uma senha provisória por outro canal; com os dois, a psicóloga escolhe
// uma senha nova. Dá para desligar em Mais › Segurança.
import { Botao, CampoTexto } from '@psieasy/ui';
import { Download, LifeBuoy, Upload } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { pedir } from '../banco/cliente';
import { entregar } from '../documentos/emitir';
import { CamposSenhaNova, senhaNovaOk } from './Kit';

type SituacaoMestra = { disponivel: boolean; ligada: boolean; copia: boolean };

export function useMestra() {
  const [s, setS] = useState<SituacaoMestra>();
  const carregar = useCallback(async () => setS(await pedir('mestraSituacao', {})), []);
  useEffect(() => {
    void carregar();
  }, [carregar]);
  return { situacao: s, carregar };
}

/**
 * Os dois passos: baixar o pedido para mandar ao suporte; depois, o arquivo de volta, a senha
 * provisória e a senha nova.
 */
export function RecuperarPeloSuporte({
  fazerPedido,
  aoEnviar,
  botao,
}: {
  fazerPedido: () => Promise<string>;
  aoEnviar: (texto: string, provisoria: string, nova: string) => Promise<void>;
  botao: string;
}) {
  const [texto, setTexto] = useState<string>();
  const [provisoria, setProvisoria] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string>();
  const [baixado, setBaixado] = useState(false);

  async function baixar() {
    setErro(undefined);
    try {
      const pedido = await fazerPedido();
      await entregar(
        new File([pedido], 'PsiEasy pedido de recuperacao.json', { type: 'application/json' }),
      );
      setBaixado(true);
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  async function enviar() {
    if (!texto || !senhaNovaOk(senha, confirmar)) return;
    setOcupado(true);
    setErro(undefined);
    try {
      await aoEnviar(texto, provisoria, senha);
    } catch (e) {
      setErro((e as Error).message);
      setOcupado(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <p className="m-0 text-sm">
          <strong>1.</strong> Baixe o pedido e mande ao suporte do PsiEasy (e-mail ou WhatsApp). Ele
          não tem dados de pacientes: só a chave trancada.
        </p>
        <Botao className="w-fit" onClick={() => void baixar()}>
          <Download size={16} aria-hidden />
          Baixar o pedido de recuperação
        </Botao>
        {baixado && (
          <p className="m-0 text-xs text-sucesso" role="status">
            Pedido baixado. Mande o arquivo ao suporte.
          </p>
        )}
      </div>
      <form
        aria-label="Arquivo do suporte"
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void enviar();
        }}
      >
        <p className="m-0 text-sm">
          <strong>2.</strong> O suporte devolve um arquivo e diz uma senha provisória (por
          telefone).
        </p>
        <label className="inline-flex h-10 w-fit cursor-pointer items-center gap-1.5 rounded-ui bg-superficie px-3.5 text-sm font-medium hover:bg-borda">
          <Upload size={16} aria-hidden />
          {texto ? 'Arquivo do suporte escolhido' : 'Escolher o arquivo do suporte'}
          <input
            type="file"
            accept=".json,application/json"
            className="sr-only"
            aria-label="Escolher o arquivo do suporte"
            onChange={(e) => void e.target.files?.[0]?.text().then(setTexto)}
          />
        </label>
        <CampoTexto
          rotulo="Senha provisória do suporte"
          type="password"
          autoComplete="off"
          value={provisoria}
          onChange={(e) => setProvisoria(e.target.value)}
          erro={erro}
          required
        />
        <CamposSenhaNova {...{ senha, confirmar, setSenha, setConfirmar }} />
        <Botao
          type="submit"
          variante="primaria"
          disabled={!texto || !provisoria || !senhaNovaOk(senha, confirmar) || ocupado}
        >
          {ocupado ? 'Abrindo…' : botao}
        </Botao>
      </form>
    </div>
  );
}

/** Mais › Segurança. Só aparece quando este app tem a chave do suporte. */
export function SecaoSuporte() {
  const { situacao, carregar } = useMestra();
  const [ocupado, setOcupado] = useState(false);
  if (!situacao?.disponivel) return null;

  async function definir(ligada: boolean) {
    setOcupado(true);
    try {
      await pedir('definirMestra', { ligada });
      await carregar();
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="flex flex-col gap-3 border-b border-borda px-4 py-4">
      <h2 className="m-0 text-sm font-semibold">Recuperação pelo suporte</h2>
      <p className="m-0 text-sm text-texto-suave">
        {situacao.ligada
          ? 'Ligada. Se você perder a senha e o kit, o suporte do PsiEasy consegue destravar os dados a seu pedido. Para isso, o suporte guarda uma chave capaz de abrir os dados deste consultório.'
          : 'Desligada. Se você perder a senha e o kit, ninguém consegue abrir os dados, nem o suporte.'}
      </p>
      <p className="m-0 text-xs text-texto-suave">
        O suporte só vê algo se você mandar o pedido de recuperação. A escolha vale para todos os
        aparelhos do consultório.
      </p>
      <Botao
        className="w-fit"
        variante={situacao.ligada ? 'secundaria' : 'primaria'}
        disabled={ocupado}
        onClick={() => void definir(!situacao.ligada)}
      >
        <LifeBuoy size={16} aria-hidden />
        {situacao.ligada
          ? 'Desligar a recuperação pelo suporte'
          : 'Ligar a recuperação pelo suporte'}
      </Botao>
    </section>
  );
}
