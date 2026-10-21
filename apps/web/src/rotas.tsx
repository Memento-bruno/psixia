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
  useRouterState,
} from '@tanstack/react-router';
import { CalendarDays, Ellipsis, Users, Wallet } from 'lucide-react';
import { useSessao } from './app/sessao';
import { TelaCriarSenha, TelaDesbloquear } from './telas/Entrada';
import { TelaFinanceiro } from './telas/Financeiro';
import { TelaHoje } from './telas/Hoje';
import { TelaMais } from './telas/Mais';
import { TelaPacientes } from './telas/Pacientes';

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
  createRoute({ getParentRoute: () => raiz, path: '/financeiro', component: TelaFinanceiro }),
  createRoute({ getParentRoute: () => raiz, path: '/mais', component: TelaMais }),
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
