// Cada tela tem seu endereço (rota). No app antigo, telas abertas podiam continuar valendo para o
// paciente anterior (mapa do legado §14); aqui a tela sempre sabe de quem é pelo endereço.
// Endereços com # (hash): funcionam offline e em qualquer subpasta, sem configurar o servidor.
import { Shell } from '@psieasy/ui';
import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  redirect,
  useParams,
  useRouterState,
} from '@tanstack/react-router';
import { CalendarDays, ChartColumn, Ellipsis, Users, Wallet } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSessao } from './app/sessao';
import { useTelaLarga } from './app/telaLarga';
import { pedir } from './banco/cliente';
import { TelaAjuda } from './telas/Ajuda';
import { TelaCriarSenha, TelaDesbloquear, TelaNaoAbriu } from './telas/Entrada';
import { TelaFicha } from './telas/Ficha';
import { TelaFinanceiro } from './telas/Financeiro';
import { TelaEditarPaciente, TelaNovoPaciente } from './telas/FormPaciente';
import { TelaSessao } from './telas/FormSessao';
import { TelaEditarFormulario, TelaFormularios } from './telas/Formularios';
import { TelaHoje } from './telas/Hoje';
import { TelaIdentidade } from './telas/Identidade';
import { AvisosSeguranca, TelaSeguranca } from './telas/Kit';
import { TelaLixeira } from './telas/Lixeira';
import { TelaMais } from './telas/Mais';
import { TelaEditarModeloDocumento, TelaModelosDocumento } from './telas/ModelosDocumento';
import { ListaPacientes, TelaPacientes } from './telas/Pacientes';
import { Painel } from './telas/Painel';
import { TelaPalavras } from './telas/Palavras';
import { TelaPlanilhas } from './telas/Planilhas';
import { EVENTO_IMAGEM, TelaProfissional } from './telas/Profissional';
import { TelaConflitos, TelaSincronizacao } from './telas/Sincronizacao';

const NAVEGACAO = [
  { para: '/hoje', rotulo: 'Hoje', icone: CalendarDays },
  { para: '/pacientes', rotulo: 'Pacientes', icone: Users },
  { para: '/painel', rotulo: 'Painel', icone: ChartColumn },
  { para: '/financeiro', rotulo: 'Financeiro', icone: Wallet },
  { para: '/mais', rotulo: 'Mais', icone: Ellipsis },
] as const;

function Raiz() {
  const { situacao, erroAoAbrir } = useSessao();
  if (erroAoAbrir) return <TelaNaoAbriu mensagem={erroAoAbrir} />;
  if (situacao === 'carregando') return null;
  if (situacao === 'novo') return <TelaCriarSenha />;
  if (situacao === 'bloqueado') return <TelaDesbloquear />;
  return <AppAberto />;
}

/** O logo da clínica, se houver, para a barra lateral do computador. */
function useLogo(): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let atual: string | undefined;
    const carregar = () =>
      pedir('obterImagens', {}).then(({ logo }) => {
        if (atual) URL.revokeObjectURL(atual);
        atual = logo
          ? URL.createObjectURL(new Blob([logo.bytes as BlobPart], { type: logo.mime }))
          : undefined;
        setUrl(atual);
      });
    void carregar();
    window.addEventListener(EVENTO_IMAGEM, carregar);
    return () => {
      window.removeEventListener(EVENTO_IMAGEM, carregar);
      if (atual) URL.revokeObjectURL(atual);
    };
  }, []);
  return url;
}

function AppAberto() {
  const caminho = useRouterState({ select: (s) => s.location.pathname });
  const logo = useLogo();
  return (
    <Shell
      {...(logo
        ? { marca: <img src={logo} alt="" className="size-8 rounded-ui object-contain" /> }
        : {})}
      itens={NAVEGACAO.map((n) => ({
        rotulo: n.rotulo,
        icone: n.icone,
        ativo: caminho.startsWith(n.para),
        link: (conteudo, classe) => (
          <Link
            key={n.para}
            to={n.para}
            className={classe}
            aria-current={caminho.startsWith(n.para) ? 'page' : undefined}
          >
            {conteudo}
          </Link>
        ),
      }))}
    >
      <AvisosSeguranca />
      <Outlet />
    </Shell>
  );
}

const raiz = createRootRoute({ component: Raiz });

/** No computador, as telas de paciente ficam ao lado da lista (como no app antigo). */
function ComLista() {
  const larga = useTelaLarga();
  if (!larga) return <Outlet />;
  return (
    <div className="grid min-h-dvh grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)]">
      <aside
        aria-label="Pacientes"
        className="sticky top-0 h-dvh border-r border-borda bg-superficie-elevada"
      >
        <ListaPacientes lateral />
      </aside>
      <div className="min-w-0">
        <Outlet />
      </div>
    </div>
  );
}

const comLista = createRoute({ getParentRoute: () => raiz, id: 'comLista', component: ComLista });

const rotas = [
  createRoute({
    getParentRoute: () => raiz,
    path: '/',
    beforeLoad: () => {
      throw redirect({ to: '/pacientes' });
    },
  }),
  createRoute({ getParentRoute: () => raiz, path: '/hoje', component: TelaHoje }),
  createRoute({ getParentRoute: () => comLista, path: '/pacientes', component: TelaPacientes }),
  createRoute({
    getParentRoute: () => comLista,
    path: '/pacientes/novo',
    component: TelaNovoPaciente,
  }),
  createRoute({
    getParentRoute: () => comLista,
    path: '/pacientes/$id',
    component: function Ficha() {
      const { id } = useParams({ from: '/comLista/pacientes/$id' });
      return <TelaFicha key={id} id={id} />;
    },
  }),
  createRoute({
    getParentRoute: () => comLista,
    path: '/pacientes/$id/editar',
    component: function Editar() {
      const { id } = useParams({ from: '/comLista/pacientes/$id/editar' });
      return <TelaEditarPaciente key={id} id={id} />;
    },
  }),
  createRoute({
    getParentRoute: () => comLista,
    path: '/pacientes/$id/sessoes/nova',
    component: function NovaSessao() {
      const { id } = useParams({ from: '/comLista/pacientes/$id/sessoes/nova' });
      return <TelaSessao key={id} id={id} />;
    },
  }),
  createRoute({
    getParentRoute: () => comLista,
    path: '/pacientes/$id/sessoes/$sessao',
    component: function EditarSessao() {
      const { id, sessao } = useParams({ from: '/comLista/pacientes/$id/sessoes/$sessao' });
      return <TelaSessao key={sessao} id={id} sessaoId={sessao} />;
    },
  }),
  createRoute({ getParentRoute: () => raiz, path: '/painel', component: () => <Painel /> }),
  createRoute({ getParentRoute: () => raiz, path: '/financeiro', component: TelaFinanceiro }),
  createRoute({ getParentRoute: () => raiz, path: '/mais', component: TelaMais }),
  createRoute({ getParentRoute: () => raiz, path: '/mais/seguranca', component: TelaSeguranca }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/mais/profissional',
    component: TelaProfissional,
  }),
  createRoute({ getParentRoute: () => raiz, path: '/mais/identidade', component: TelaIdentidade }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/mais/documentos',
    component: TelaModelosDocumento,
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/mais/documentos/$id',
    component: function EditarModeloDocumento() {
      const { id } = useParams({ from: '/mais/documentos/$id' });
      return <TelaEditarModeloDocumento key={id} id={id} />;
    },
  }),
  createRoute({ getParentRoute: () => raiz, path: '/mais/lixeira', component: TelaLixeira }),
  createRoute({ getParentRoute: () => raiz, path: '/mais/ajuda', component: TelaAjuda }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/mais/formularios',
    component: TelaFormularios,
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/mais/formularios/$id',
    component: function EditarFormulario() {
      const { id } = useParams({ from: '/mais/formularios/$id' });
      return <TelaEditarFormulario key={id} id={id} />;
    },
  }),
  createRoute({ getParentRoute: () => raiz, path: '/mais/planilhas', component: TelaPlanilhas }),
  createRoute({ getParentRoute: () => raiz, path: '/mais/palavras', component: TelaPalavras }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/mais/sincronizacao',
    component: TelaSincronizacao,
  }),
  createRoute({ getParentRoute: () => raiz, path: '/mais/conflitos', component: TelaConflitos }),
];

export const roteador = createRouter({
  routeTree: raiz.addChildren([
    ...rotas.filter((r) => r.options.getParentRoute() !== comLista),
    comLista.addChildren(rotas.filter((r) => r.options.getParentRoute() === comLista)),
  ]),
  history: createHashHistory(),
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof roteador;
  }
}
