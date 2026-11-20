// Configurações › Segurança (ADR 0018): por qual conta o Psixia entra, a digital deste aparelho e o
// bloqueio automático. Sem senha nem kit de recuperação desde 28/10.
import { ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BLOQUEIO_MINUTOS } from '../app/sessao';
import { pedir } from '../banco/cliente';
import type { ModoDeEntrada } from '../banco/protocolo';
import { SecaoBiometria } from './Biometria';
import { NOME_CONTA, PASTA_DA_CONTA } from './Conta';
import { CabecalhoInterno, Carregando, CorpoTela, SECAO } from './comum';
import { SecaoDoisFatores } from './DoisFatores';

export function TelaSeguranca() {
  const [modo, setModo] = useState<ModoDeEntrada | null>();
  useEffect(() => {
    void pedir('modoDeEntrada', {}).then(setModo);
  }, []);

  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Configurações', link: { to: '/configuracoes' } }}
        titulo="Segurança"
      />
      <CorpoTela colunas>
        <section className={SECAO}>
          <h2 className="m-0 flex items-center gap-2 text-sm font-semibold">
            <ShieldCheck size={16} aria-hidden className="text-primaria" />
            Conta
          </h2>
          {modo === undefined ? (
            <Carregando />
          ) : modo?.modo === 'conta' ? (
            <>
              <p className="m-0 text-sm">
                O Psixia entra pela sua conta <strong>{NOME_CONTA[modo.provedor]}</strong>. Os dados
                ficam cifrados numa pasta só do Psixia no {PASTA_DA_CONTA[modo.provedor]}, e a chave
                deles fica nessa mesma pasta: nem o Google, nem a Microsoft, nem o Psixia leem os
                prontuários pela internet.
              </p>
              <p className="m-0 rounded-ui bg-aviso-fundo p-3 text-sm text-aviso">
                Quem entrar na sua conta consegue abrir os prontuários. Deixe ligada a verificação
                em duas etapas da conta e não compartilhe a senha dela.
              </p>
            </>
          ) : (
            <p className="m-0 text-sm text-texto-suave">Este aparelho ainda abre com a senha.</p>
          )}
        </section>
        {modo?.modo === 'conta' && <SecaoDoisFatores provedor={modo.provedor} />}
        <SecaoBiometria />
        <section className={SECAO}>
          <h2 className="m-0 text-sm font-semibold">Bloqueio automático</h2>
          <p className="m-0 text-sm text-texto-suave">
            Depois de {BLOQUEIO_MINUTOS} minutos sem uso, o Psixia se fecha. Para abrir de novo, use
            a digital (ou o rosto) ou entre na conta.
          </p>
        </section>
      </CorpoTela>
    </>
  );
}
