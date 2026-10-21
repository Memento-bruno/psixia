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
import { CalendarDays, Ellipsis, Users, Wallet } from 'lucide-react';
import { useSessao } from './app/sessao';
import { TelaCriarSenha, TelaDesbloquear } from './telas/Entrada';
import { TelaFicha } from './telas/Ficha';
import { TelaFinanceiro } from './telas/Financeiro';
import { TelaEditarPaciente, TelaNovoPaciente } from './telas/FormPaciente';
import { TelaSessao } from './telas/FormSessao';
import { TelaHoje } from './telas/Hoje';
import { TelaLixeira } from './telas/Lixeira';
import { TelaMais } from './telas/Mais';
import { TelaPacientes } from './telas/Pacientes';
import { TelaProfissional } from './telas/Profissional';

const NAVEGACAO = [
  { para: '/hoje', rotulo: 'Hoje', icone: CalendarDays },
  { para: '/pacientes', rotulo: 'Pacientes', icone: Users },
  { para: '/financeiro', rotulo: 'Financeiro', icone: Wallet },
  { para: '/mais', rotulo: 'Mais', icone: Ellipsis },
] as const;

function Raiz() {
  const { situacao } = useSessao();
  if (situacao === 'carregando') return null;
  if (situacao === 'novo') return <TelaCriarSenha />;
  if (situacao === 'bloqueado') return <TelaDesbloquear />;
  return <AppAberto />;
}

function AppAberto() {
  const caminho = useRouterState({ select: (s) => s.location.pathname });
  return (
    <Shell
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
      <Outlet />
    </Shell>
  );
}

const raiz = createRootRoute({ component: Raiz });

const rotas = [
  createRoute({
    getParentRoute: () => raiz,
    path: '/',
    beforeLoad: () => {
      throw redirect({ to: '/pacientes' });
    },
  }),
  createRoute({ getParentRoute: () => raiz, path: '/hoje', component: TelaHoje }),
  createRoute({ getParentRoute: () => raiz, path: '/pacientes', component: TelaPacientes }),
  createRoute({ getParentRoute: () => raiz, path: '/pacientes/novo', component: TelaNovoPaciente }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/pacientes/$id',
    component: function Ficha() {
      const { id } = useParams({ from: '/pacientes/$id' });
      return <TelaFicha key={id} id={id} />;
    },
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/pacientes/$id/editar',
    component: function Editar() {
      const { id } = useParams({ from: '/pacientes/$id/editar' });
      return <TelaEditarPaciente key={id} id={id} />;
    },
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/pacientes/$id/sessoes/nova',
    component: function NovaSessao() {
      const { id } = useParams({ from: '/pacientes/$id/sessoes/nova' });
      return <TelaSessao key={id} id={id} />;
    },
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/pacientes/$id/sessoes/$sessao',
    component: function EditarSessao() {
      const { id, sessao } = useParams({ from: '/pacientes/$id/sessoes/$sessao' });
      return <TelaSessao key={sessao} id={id} sessaoId={sessao} />;
    },
  }),
  createRoute({ getParentRoute: () => raiz, path: '/financeiro', component: TelaFinanceiro }),
  createRoute({ getParentRoute: () => raiz, path: '/mais', component: TelaMais }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/mais/profissional',
    component: TelaProfissional,
  }),
  createRoute({ getParentRoute: () => raiz, path: '/mais/lixeira', component: TelaLixeira }),
];

export const roteador = createRouter({
  routeTree: raiz.addChildren(rotas),
  history: createHashHistory(),
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof roteador;
  }
}
