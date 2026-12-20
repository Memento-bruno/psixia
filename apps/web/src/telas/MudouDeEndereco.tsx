// "O Psixia mudou de endereço" (18/11): no endereço antigo (workers.dev), depois da virada para o
// domínio próprio (app/endereco.ts). O banco do navegador é preso ao endereço do site: no endereço
// novo a psicóloga entra com a mesma conta e os dados vêm da nuvem. Por isso o botão para ir só
// aparece com tudo deste aparelho já salvo na nuvem; sem sincronização, o caminho é o backup.
import { Botao } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import { useEffect } from 'react';
import { APP_NOVO, DOMINIO, noEnderecoAntigo, situacaoDaMudanca } from '../app/endereco';
import { useSincronia } from '../app/sincronia';
import { pedir } from '../banco/cliente';

const CAIXA =
  'mx-4 mb-3 flex flex-col gap-2 rounded-2xl border border-primaria bg-superficie-elevada p-4 text-sm lg:mx-6';

/** Dentro do app: diz se já dá para ir e leva para o endereço novo. */
export function AvisoMudouDeEndereco() {
  if (!noEnderecoAntigo() || !APP_NOVO) return null;
  return <Aviso novo={APP_NOVO} />;
}

function Aviso({ novo }: { novo: string }) {
  const { situacao, rodada, rodar } = useSincronia();
  const estado = situacaoDaMudanca(situacao, rodada);
  // Ainda tem coisa para subir e nada rodando: pede uma rodada agora, sem esperar os 5 minutos.
  useEffect(() => {
    if (estado === 'salvando' && rodada.tipo !== 'rodando') void rodar();
  }, [estado, rodada.tipo, rodar]);

  return (
    <section aria-label="O Psixia mudou de endereço" className={CAIXA}>
      <h2 className="m-0 text-[15px] font-semibold">O Psixia mudou para {DOMINIO}</h2>
      {estado === 'pronto' && (
        <>
          <p className="m-0 text-texto-suave">
            Tudo deste aparelho já está salvo na sua nuvem. No endereço novo, entre com a mesma
            conta: seus dados aparecem lá. Depois, crie de novo o desbloqueio por digital ou rosto
            e, se usava o ícone na tela inicial, instale de novo.
          </p>
          <Botao variante="primaria" className="w-fit" onClick={() => window.location.assign(novo)}>
            Abrir o Psixia em {DOMINIO}
            <ArrowRight size={16} aria-hidden />
          </Botao>
        </>
      )}
      {estado === 'salvando' && (
        <p className="m-0 text-texto-suave">
          Salvando na sua nuvem o que ainda está só neste aparelho. Deixe esta tela aberta: o botão
          para mudar aparece quando terminar.
        </p>
      )}
      {estado === 'parado' && (
        <p className="m-0 text-texto-suave">
          Antes de mudar, as últimas alterações precisam subir para a nuvem.{' '}
          <Link to="/configuracoes/sincronizacao" className="font-medium text-primaria underline">
            Abra a Sincronização
          </Link>{' '}
          e resolva o aviso de lá; depois volte aqui.
        </p>
      )}
      {estado === 'sem_nuvem' && (
        <p className="m-0 text-texto-suave">
          Neste aparelho os dados estão só no navegador. Para levar tudo:{' '}
          <Link to="/configuracoes/banco" className="font-medium text-primaria underline">
            faça um backup
          </Link>
          , abra{' '}
          <a href={novo} className="font-medium text-primaria underline">
            o endereço novo
          </a>{' '}
          e restaure o backup lá.
        </p>
      )}
    </section>
  );
}

/** Na tela de entrada (antes de abrir o app): avisa e leva quem é novo direto ao endereço novo. */
export function AvisoMudouNaEntrada() {
  if (!noEnderecoAntigo() || !APP_NOVO) return null;
  return <AvisoNaEntrada novo={APP_NOVO} />;
}

/**
 * Sair do workers.dev (20/12): quem abre o endereço antigo sem nenhum dado do Psixia neste
 * navegador (link velho, ícone instalado antes da mudança, aparelho limpo) vai direto para o
 * endereço novo, sem precisar tocar em nada: não há nada aqui para perder. Quem tem dados aqui
 * continua vendo o aviso e só muda depois de tudo salvo na nuvem (o banco é preso ao endereço).
 */
function AvisoNaEntrada({ novo }: { novo: string }) {
  useEffect(() => {
    void pedir('modoDeEntrada', {})
      .then((m) => {
        if (m === null) location.replace(novo + location.search);
      })
      .catch(() => undefined);
  }, [novo]);
  return (
    <p className="m-0 rounded-ui bg-info-fundo px-3 py-2 text-sm text-texto">
      O Psixia mudou para{' '}
      <a href={novo} className="font-medium text-primaria underline">
        {DOMINIO}
      </a>
      . Se você já usava o Psixia aqui, entre primeiro: o app confere se tudo está salvo na nuvem e
      mostra o caminho.
    </p>
  );
}
