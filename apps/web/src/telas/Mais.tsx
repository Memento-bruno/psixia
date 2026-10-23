import { aplicarTema, Botao, Cabecalho, lerTema, Segmentado, type Tema } from '@psieasy/ui';
import { Link } from '@tanstack/react-router';
import { ChevronRight, Lock } from 'lucide-react';
import { useState } from 'react';
import { BLOQUEIO_MINUTOS, useSessao } from '../app/sessao';
import { useSincronia } from '../app/sincronia';
import { FazerBackup, RestaurarBackup } from './Backup';
import { ImportarDados } from './Importar';

export function TelaMais() {
  const { bloquear, definirSituacao, recarregar } = useSessao();
  const sync = useSincronia();
  const [tema, setTema] = useState<Tema>(lerTema);
  const mudarTema = (t: Tema) => {
    aplicarTema(t);
    setTema(t);
  };
  return (
    <>
      <Cabecalho
        titulo="Configurações"
        acao={
          <Botao onClick={() => void bloquear()}>
            <Lock size={16} aria-hidden />
            Bloquear
          </Botao>
        }
      />
      <Link
        to="/configuracoes/sincronizacao"
        className="flex min-h-11 items-center gap-3 border-b border-borda px-4 py-3 text-texto no-underline hover:bg-superficie"
      >
        <span className="flex flex-1 flex-col gap-px">
          <span className="text-sm font-semibold">Sincronização</span>
          <span className="text-xs text-texto-suave">
            {sync.situacao?.ligada
              ? sync.situacao.conflitos > 0
                ? `Ligada · ${sync.situacao.conflitos} texto(s) em conflito`
                : 'Ligada: computador e celular com os mesmos dados'
              : 'Usar os mesmos dados no computador e no celular'}
          </span>
        </span>
        <ChevronRight size={16} aria-hidden className="text-texto-fraco" />
      </Link>
      <Link
        to="/configuracoes/agenda"
        className="flex min-h-11 items-center gap-3 border-b border-borda px-4 py-3 text-texto no-underline hover:bg-superficie"
      >
        <span className="flex flex-1 flex-col gap-px">
          <span className="text-sm font-semibold">Google Agenda e Outlook</span>
          <span className="text-xs text-texto-suave">
            As sessões da Agenda também na agenda do celular
          </span>
        </span>
        <ChevronRight size={16} aria-hidden className="text-texto-fraco" />
      </Link>
      <Link
        to="/configuracoes/profissional"
        className="flex min-h-11 items-center gap-3 border-b border-borda px-4 py-3 text-texto no-underline hover:bg-superficie"
      >
        <span className="flex flex-1 flex-col gap-px">
          <span className="text-sm font-semibold">Dados profissionais</span>
          <span className="text-xs text-texto-suave">
            Nome, CRP, logo e assinatura dos documentos
          </span>
        </span>
        <ChevronRight size={16} aria-hidden className="text-texto-fraco" />
      </Link>
      <Link
        to="/configuracoes/identidade"
        className="flex min-h-11 items-center gap-3 border-b border-borda px-4 py-3 text-texto no-underline hover:bg-superficie"
      >
        <span className="flex flex-1 flex-col gap-px">
          <span className="text-sm font-semibold">Identidade da clínica</span>
          <span className="text-xs text-texto-suave">
            A cor e o logo da clínica no app e nos documentos
          </span>
        </span>
        <ChevronRight size={16} aria-hidden className="text-texto-fraco" />
      </Link>
      <Link
        to="/configuracoes/documentos"
        className="flex min-h-11 items-center gap-3 border-b border-borda px-4 py-3 text-texto no-underline hover:bg-superficie"
      >
        <span className="flex flex-1 flex-col gap-px">
          <span className="text-sm font-semibold">Modelos de documento</span>
          <span className="text-xs text-texto-suave">
            O texto do recibo e da declaração, e documentos novos como atestado
          </span>
        </span>
        <ChevronRight size={16} aria-hidden className="text-texto-fraco" />
      </Link>
      <Link
        to="/configuracoes/formularios"
        className="flex min-h-11 items-center gap-3 border-b border-borda px-4 py-3 text-texto no-underline hover:bg-superficie"
      >
        <span className="flex flex-1 flex-col gap-px">
          <span className="text-sm font-semibold">Formulários</span>
          <span className="text-xs text-texto-suave">
            Montar a anamnese, o histórico e formulários novos do seu jeito
          </span>
        </span>
        <ChevronRight size={16} aria-hidden className="text-texto-fraco" />
      </Link>
      <Link
        to="/configuracoes/lixeira"
        className="flex min-h-11 items-center gap-3 border-b border-borda px-4 py-3 text-texto no-underline hover:bg-superficie"
      >
        <span className="flex flex-1 flex-col gap-px">
          <span className="text-sm font-semibold">Lixeira</span>
          <span className="text-xs text-texto-suave">
            Pacientes e sessões apagados, para restaurar
          </span>
        </span>
        <ChevronRight size={16} aria-hidden className="text-texto-fraco" />
      </Link>
      <Link
        to="/configuracoes/planilhas"
        className="flex min-h-11 items-center gap-3 border-b border-borda px-4 py-3 text-texto no-underline hover:bg-superficie"
      >
        <span className="flex flex-1 flex-col gap-px">
          <span className="text-sm font-semibold">Planilhas</span>
          <span className="text-xs text-texto-suave">
            Exportar para o Excel e cadastrar pacientes de uma planilha
          </span>
        </span>
        <ChevronRight size={16} aria-hidden className="text-texto-fraco" />
      </Link>
      <Link
        to="/configuracoes/palavras"
        className="flex min-h-11 items-center gap-3 border-b border-borda px-4 py-3 text-texto no-underline hover:bg-superficie"
      >
        <span className="flex flex-1 flex-col gap-px">
          <span className="text-sm font-semibold">Palavras ignoradas</span>
          <span className="text-xs text-texto-suave">
            As que não contam nas palavras mais frequentes do painel
          </span>
        </span>
        <ChevronRight size={16} aria-hidden className="text-texto-fraco" />
      </Link>
      <section className="flex flex-col gap-2 border-b border-borda px-4 py-4">
        <h2 className="m-0 text-sm font-semibold">Aparência</h2>
        <Segmentado<Tema>
          rotulo="Tema"
          valor={tema}
          aoMudar={mudarTema}
          opcoes={[
            { valor: 'claro', rotulo: 'Claro' },
            { valor: 'escuro', rotulo: 'Escuro' },
            { valor: 'automatico', rotulo: 'Automático' },
          ]}
        />
        <p className="m-0 text-xs text-texto-suave">
          Automático segue o tema do celular ou do computador.
        </p>
      </section>
      <Link
        to="/configuracoes/seguranca"
        className="flex min-h-11 items-center gap-3 border-b border-borda px-4 py-3 text-texto no-underline hover:bg-superficie"
      >
        <span className="flex flex-1 flex-col gap-px">
          <span className="text-sm font-semibold">Segurança</span>
          <span className="text-xs text-texto-suave">
            Kit de recuperação e troca de senha. O app se bloqueia sozinho depois de{' '}
            {BLOQUEIO_MINUTOS} minutos sem uso.
          </span>
        </span>
        <ChevronRight size={16} aria-hidden className="text-texto-fraco" />
      </Link>
      <section className="flex flex-col gap-3 border-b border-borda px-4 py-4">
        <h2 className="m-0 text-sm font-semibold">Backup</h2>
        <FazerBackup />
        <details className="mt-1">
          <summary className="cursor-pointer text-sm text-primaria">Restaurar um backup</summary>
          <div className="pt-3">
            <RestaurarBackup
              substitui
              aoRestaurar={(s) => {
                definirSituacao(s);
                void recarregar();
              }}
            />
          </div>
        </details>
      </section>
      <Link
        to="/configuracoes/ajuda"
        className="flex min-h-11 items-center gap-3 border-b border-borda px-4 py-3 text-texto no-underline hover:bg-superficie"
      >
        <span className="flex flex-1 flex-col gap-px">
          <span className="text-sm font-semibold">Ajuda e suporte</span>
          <span className="text-xs text-texto-suave">
            Dúvidas comuns e como pedir ajuda sem mandar dado de paciente
          </span>
        </span>
        <ChevronRight size={16} aria-hidden className="text-texto-fraco" />
      </Link>
      <section>
        <h2 className="m-0 px-4 pt-4 text-sm font-semibold">Dados do PsiEasy antigo</h2>
        <ImportarDados mostrarExemplo={false} />
      </section>
    </>
  );
}
