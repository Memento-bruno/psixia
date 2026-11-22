// Cada tela tem seu endereço (rota). No app antigo, telas abertas podiam continuar valendo para o
// paciente anterior (mapa do legado §14); aqui a tela sempre sabe de quem é pelo endereço.
// Endereços com # (hash): funcionam offline e em qualquer subpasta, sem configurar o servidor.
import { type ItemNavegacao, Shell } from '@psixia/ui';
import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Navigate,
  Outlet,
  redirect,
  useParams,
  useRouterState,
  useSearch,
} from '@tanstack/react-router';
import {
  CalendarDays,
  House,
  LifeBuoy,
  Megaphone,
  Settings,
  UserRound,
  Users,
  Wallet,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useAgendaExternaAutomatica } from './app/agendaExterna';
import { useAgendaPublicaAutomatica } from './app/agendaPublica';
import { emDemonstracao, pediuDemonstracao } from './app/demonstracao';
import { useSessao } from './app/sessao';
import { pedir } from './banco/cliente';
import { TelaAgenda } from './telas/Agenda';
import { AvisoAgendaLigada, TelaAgendaExterna } from './telas/AgendaExterna';
import { TelaAjuda } from './telas/Ajuda';
import { Atalhos } from './telas/Atalhos';
import { TelaBancoDeDados } from './telas/BancoDeDados';
import { TelaCampanhas } from './telas/Campanhas';
import { TelaConvenios } from './telas/Convenios';
import { ABAS_DESPESAS, type AbaDespesas, TelaDespesas } from './telas/Despesas';
import { TelaDocumentoCfp } from './telas/DocumentoCfp';
import {
  TelaDemonstracao,
  TelaDesbloquear,
  TelaEntrar,
  TelaNaoAbriu,
  TelaPassarParaConta,
} from './telas/Entrada';
import { TelaFicha } from './telas/Ficha';
import { TelaFinanceiro } from './telas/Financeiro';
import { TelaMesFinanceiro } from './telas/FinanceiroMes';
import { TelaEditarPaciente, TelaNovoPaciente } from './telas/FormPaciente';
import { TelaSessao } from './telas/FormSessao';
import { TelaEditarFormulario, TelaFormularios } from './telas/Formularios';
import { TelaHorarios } from './telas/HorarioAtendimento';
import { TelaIdentidade } from './telas/Identidade';
import { TelaKitWhatsApp } from './telas/KitWhatsApp';
import { TelaLgpd } from './telas/Lgpd';
import { AvisoLicenca, TelaLicenca, useLicencaNoApp } from './telas/Licenca';
import { TelaListaEspera } from './telas/ListaEspera';
import { TelaLixeira } from './telas/Lixeira';
import { TelaMais } from './telas/Mais';
import { TelaEditarModeloDocumento, TelaModelosDocumento } from './telas/ModelosDocumento';
import { AvisoMudouDeEndereco } from './telas/MudouDeEndereco';
import { TelaNovaSessao } from './telas/NovaSessao';
import { ListaPacientes, TelaPacientes } from './telas/Pacientes';
import { Painel } from './telas/Painel';
import { TelaPalavras } from './telas/Palavras';
import { TelaPedidosHorario } from './telas/PedidosHorario';
import { TelaPerfilGoogle } from './telas/PerfilGoogle';
import { TelaPlanilhas } from './telas/Planilhas';
import { EVENTO_IMAGEM, TelaProfissional } from './telas/Profissional';
import { TelaEditarQuestionario, TelaQuestionarios } from './telas/Questionarios';
import { TelaReceber } from './telas/ReceberRespostas';
import { type AbaFiscal, TelaRecibosFiscais } from './telas/RecibosFiscais';
import { TelaEditarContatoRede, TelaRede } from './telas/Rede';
import { TelaSairLimpando } from './telas/SairLimpando';
import { TelaSeguranca } from './telas/Seguranca';
import { TelaConflitos, TelaSincronizacao } from './telas/Sincronizacao';
import { TelaSupervisao } from './telas/Supervisao';
import { TelaTarefas } from './telas/TarefasCasa';
import { TelaTranscricao } from './telas/Transcricao';
import { Tutorial } from './telas/Tutorial';

// Redesign (2026-10-23): o Início (painel) abre o app. Mesmas abas no PC e no celular (31/10).
const NAVEGACAO = [
  { para: '/painel', rotulo: 'Início', icone: House },
  { para: '/agenda', rotulo: 'Agenda', icone: CalendarDays },
  { para: '/pacientes', rotulo: 'Pacientes', icone: Users },
  { para: '/campanhas', rotulo: 'Campanhas', icone: Megaphone },
  { para: '/financeiro', rotulo: 'Financeiro', icone: Wallet },
  { para: '/configuracoes', rotulo: 'Configurações', icone: Settings },
] as const;
/** Página pública de suporte e feedback (abre noutra aba, para o app continuar como está). */
const LINK_SUPORTE = `/suporte?o=app&v=${encodeURIComponent(__VERSAO_APP__)}`;
const CHAVE_GAVETA = 'psixia.gaveta';

/** A gaveta de pacientes: aberta ou fechada, lembrada neste aparelho; Ctrl+K abre e vai à busca. */
function useGaveta() {
  const [aberta, setAberta] = useState(() => {
    try {
      return localStorage.getItem(CHAVE_GAVETA) === '1';
    } catch {
      return false;
    }
  });
  const mudar = useCallback((a: boolean) => {
    setAberta(a);
    try {
      localStorage.setItem(CHAVE_GAVETA, a ? '1' : '0');
    } catch {
      // sem armazenamento: vale até fechar o app
    }
  }, []);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        mudar(true);
        requestAnimationFrame(() =>
          document.querySelector<HTMLInputElement>('#gaveta-pacientes input[type=search]')?.focus(),
        );
      } else if (e.key === 'Escape' && window.matchMedia('(max-width: 1023px)').matches)
        mudar(false);
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [mudar]);
  return { aberta, alternar: () => mudar(!aberta) };
}

function Raiz() {
  const { situacao, erroAoAbrir } = useSessao();
  if (erroAoAbrir) return <TelaNaoAbriu mensagem={erroAoAbrir} />;
  if (situacao === 'carregando') return null;
  if (situacao !== 'aberto' && pediuDemonstracao()) return <TelaDemonstracao />;
  if (situacao === 'novo') return <TelaEntrar />;
  if (situacao === 'bloqueado') return <TelaDesbloquear />;
  return <Aberto />;
}

/** Aparelho de antes de 28/10, aberto com a senha: primeiro passa a entrar pela conta. */
function Aberto() {
  const { recarregar } = useSessao();
  const [comSenha, setComSenha] = useState<boolean>();
  useEffect(() => {
    void pedir('modoDeEntrada', {}).then((m) => setComSenha(m?.modo === 'senha'));
  }, []);
  if (emDemonstracao()) return <AppAberto />;
  if (comSenha === undefined) return null;
  if (comSenha) {
    // A passagem já sincroniza: o que outros aparelhos fizeram chega nela.
    const terminar = () => void recarregar().finally(() => setComSenha(false));
    return <TelaPassarParaConta aoTerminar={terminar} />;
  }
  return <AppAberto />;
}

/**
 * Uma imagem guardada (o logo da clínica, a foto do profissional) como URL para `<img>`, relida
 * quando ela é trocada em Configurações.
 */
function useImagem(tipo: 'logo' | 'foto'): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let atual: string | undefined;
    const carregar = () =>
      pedir('obterImagens', {}).then((imgs) => {
        const img = imgs[tipo];
        if (atual) URL.revokeObjectURL(atual);
        atual = img
          ? URL.createObjectURL(new Blob([img.bytes as BlobPart], { type: img.mime }))
          : undefined;
        setUrl(atual);
      });
    void carregar();
    window.addEventListener(EVENTO_IMAGEM, carregar);
    return () => {
      window.removeEventListener(EVENTO_IMAGEM, carregar);
      if (atual) URL.revokeObjectURL(atual);
    };
  }, [tipo]);
  return url;
}

/**
 * O círculo da ponta direita do alto (31/10): a foto do profissional, ou as iniciais quando não
 * há foto, que levam aos dados dele. Relido a cada troca de página, para refletir o nome assim que for salvo.
 */
function Perfil({ caminho }: { caminho: string }) {
  const [nome, setNome] = useState('');
  const foto = useImagem('foto');
  // biome-ignore lint/correctness/useExhaustiveDependencies: relê o nome a cada troca de página
  useEffect(() => {
    void pedir('obterProfissional', {}).then((p) => setNome(p?.nome.trim() ?? ''));
  }, [caminho]);
  // "Dra. Ana Teste" vira AT: o título não entra nas iniciais.
  const partes = nome
    .split(/\s+/)
    .filter((p, i) => p && !(i === 0 && /^(dra?|psic[oó]?|prof[ae]?|sra?)\.?$/i.test(p)));
  const iniciais = `${partes[0]?.[0] ?? ''}${partes.length > 1 ? (partes.at(-1)?.[0] ?? '') : ''}`;
  const ativo = caminho.startsWith('/configuracoes/profissional');
  return (
    <Link
      to="/configuracoes/profissional"
      aria-label={nome ? `Seus dados profissionais (${nome})` : 'Seus dados profissionais'}
      title={nome || 'Seus dados profissionais'}
      className={`flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full text-xs font-bold no-underline max-md:size-11 ring-2 ring-offset-2 ring-offset-superficie-elevada transition-colors md:size-10 ${
        ativo
          ? 'bg-primaria text-sobre-primaria ring-primaria'
          : 'bg-info-fundo text-primaria ring-borda hover:ring-primaria'
      }`}
    >
      {foto ? (
        <img src={foto} alt="" className="size-full object-cover" />
      ) : iniciais ? (
        iniciais.toUpperCase()
      ) : (
        <UserRound size={18} aria-hidden />
      )}
    </Link>
  );
}

function AppAberto() {
  useAgendaExternaAutomatica();
  useAgendaPublicaAutomatica();
  useLicencaNoApp();
  const caminho = useRouterState({ select: (s) => s.location.pathname });
  const logo = useImagem('logo');
  const gaveta = useGaveta();
  const itens = NAVEGACAO;
  return (
    <Shell
      {...(logo
        ? {
            marca: (
              <img
                src={logo}
                alt="Logo da clínica"
                className="h-9 max-w-32 rounded-ui bg-white object-contain px-1"
              />
            ),
          }
        : {})}
      gaveta={{ ...gaveta, conteudo: <ListaPacientes lateral /> }}
      atalhos={<Atalhos />}
      perfil={<Perfil caminho={caminho} />}
      itens={[
        ...itens.map(
          (n): ItemNavegacao => ({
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
          }),
        ),
        {
          rotulo: 'Suporte',
          icone: LifeBuoy,
          ativo: false,
          link: (conteudo, classe) => (
            <a key="suporte" href={LINK_SUPORTE} target="_blank" rel="noopener" className={classe}>
              {conteudo}
            </a>
          ),
        },
      ]}
      rodape={
        <a href={LINK_SUPORTE} target="_blank" rel="noopener" className="underline">
          Suporte e feedback
        </a>
      }
    >
      {emDemonstracao() && (
        <p
          role="status"
          className="m-0 mb-3 rounded-ui bg-aviso-fundo p-2 text-center text-xs text-aviso"
        >
          Modo demonstração: pacientes inventados, nada é salvo e tudo some ao fechar a aba.
        </p>
      )}
      <AvisoLicenca />
      <AvisoMudouDeEndereco />
      {/* Cada tela entra subindo de leve (estilo.css, .anim-tela). */}
      <div key={caminho} className="anim-tela">
        <Outlet />
      </div>
      <AvisoAgendaLigada />
      {!emDemonstracao() && <Tutorial />}
    </Shell>
  );
}

const raiz = createRootRoute({ component: Raiz });

/** O app abre no Início; sem pacientes ainda, abre em Pacientes, onde está a importação. */
function Abertura() {
  const { pacientes, carregado } = useSessao();
  if (!carregado) return null;
  return <Navigate to={pacientes.length ? '/painel' : '/pacientes'} replace />;
}

const rotas = [
  createRoute({
    getParentRoute: () => raiz,
    path: '/',
    component: Abertura,
  }),
  createRoute({ getParentRoute: () => raiz, path: '/agenda', component: TelaAgenda }),
  // Endereço antigo de Hoje (antes da Agenda).
  createRoute({
    getParentRoute: () => raiz,
    path: '/hoje',
    beforeLoad: () => {
      throw redirect({ to: '/agenda' });
    },
  }),
  createRoute({ getParentRoute: () => raiz, path: '/pacientes', component: TelaPacientes }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/pacientes/novo',
    // Grupo F (06/11): vindo da lista de espera (`espera`) ou de um compromisso de fora (nome e
    // e-mail de quem marcou), o cadastro já vem preenchido.
    validateSearch: (
      s: Record<string, unknown>,
    ): { espera?: string; nome?: string; email?: string } => ({
      ...(typeof s.espera === 'string' ? { espera: s.espera } : {}),
      ...(typeof s.nome === 'string' ? { nome: s.nome } : {}),
      ...(typeof s.email === 'string' ? { email: s.email } : {}),
    }),
    component: function NovoPaciente() {
      const busca = useSearch({ from: '/pacientes/novo' });
      return <TelaNovoPaciente {...busca} />;
    },
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/pacientes/supervisao',
    // `paciente`: veio da ficha, já com o paciente escolhido.
    validateSearch: (s: Record<string, unknown>): { paciente?: string } =>
      typeof s.paciente === 'string' ? { paciente: s.paciente } : {},
    component: function Supervisao() {
      const { paciente } = useSearch({ from: '/pacientes/supervisao' });
      return <TelaSupervisao paciente={paciente} />;
    },
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/pacientes/$id',
    // `secao` abre a ficha numa seção; `aplicar`, já aplicando aquele questionário.
    validateSearch: (s: Record<string, unknown>): { secao?: string; aplicar?: string } => ({
      ...(typeof s.secao === 'string' ? { secao: s.secao } : {}),
      ...(typeof s.aplicar === 'string' ? { aplicar: s.aplicar } : {}),
    }),
    component: function Ficha() {
      const { id } = useParams({ from: '/pacientes/$id' });
      const busca = useSearch({ from: '/pacientes/$id' });
      return <TelaFicha key={id} id={id} secaoInicial={busca.secao} aplicar={busca.aplicar} />;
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
  // Documentos no padrão do CFP (grupo C): o assistente da Resolução CFP 06/2019.
  createRoute({
    getParentRoute: () => raiz,
    path: '/pacientes/$id/documentos/$especie',
    component: function DocumentoCfp() {
      const { id, especie } = useParams({ from: '/pacientes/$id/documentos/$especie' });
      return <TelaDocumentoCfp key={`${id}-${especie}`} id={id} especie={especie} />;
    },
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/pacientes/$id/sessoes/nova',
    // A Agenda abre a sessão nova já com o dia e a hora escolhidos na grade.
    validateSearch: (s: Record<string, unknown>): { data?: string; hora?: string } => ({
      ...(typeof s.data === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.data) ? { data: s.data } : {}),
      ...(typeof s.hora === 'string' && /^\d{2}:\d{2}$/.test(s.hora) ? { hora: s.hora } : {}),
    }),
    component: function NovaSessao() {
      const { id } = useParams({ from: '/pacientes/$id/sessoes/nova' });
      const inicial = useSearch({ from: '/pacientes/$id/sessoes/nova' });
      return <TelaNovaSessao key={id} id={id} inicial={inicial} />;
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
  createRoute({
    getParentRoute: () => raiz,
    path: '/campanhas',
    validateSearch: (s: Record<string, unknown>): { cobrar?: string } =>
      typeof s.cobrar === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s.cobrar)
        ? { cobrar: s.cobrar }
        : {},
    component: function Campanhas() {
      const { cobrar } = useSearch({ from: '/campanhas' });
      return <TelaCampanhas cobrar={cobrar} />;
    },
  }),
  createRoute({ getParentRoute: () => raiz, path: '/painel', component: () => <Painel /> }),
  // Endereço antigo de Mais (antes do redesign).
  createRoute({
    getParentRoute: () => raiz,
    path: '/mais',
    beforeLoad: () => {
      throw redirect({ to: '/configuracoes' });
    },
  }),
  createRoute({ getParentRoute: () => raiz, path: '/financeiro', component: TelaFinanceiro }),
  // Despesas e impostos (grupo B, 06/11/2026): `aba` abre numa das seções.
  createRoute({
    getParentRoute: () => raiz,
    path: '/financeiro/despesas',
    validateSearch: (s: Record<string, unknown>): { aba?: AbaDespesas } =>
      ABAS_DESPESAS.includes(s.aba as AbaDespesas) ? { aba: s.aba as AbaDespesas } : {},
    component: function Despesas() {
      const { aba } = useSearch({ from: '/financeiro/despesas' });
      return <TelaDespesas aba={aba} />;
    },
  }),
  // Grupo fiscal (06/11): Receita Saúde (arquivo em lote) e NFS-e (dados para copiar) do mês.
  createRoute({
    getParentRoute: () => raiz,
    path: '/financeiro/recibos',
    validateSearch: (s: Record<string, unknown>): { mes?: string; aba?: AbaFiscal } => ({
      ...(typeof s.mes === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s.mes) ? { mes: s.mes } : {}),
      ...(s.aba === 'nfse' || s.aba === 'receita' ? { aba: s.aba } : {}),
    }),
    component: function RecibosFiscais() {
      const { mes, aba } = useSearch({ from: '/financeiro/recibos' });
      return <TelaRecibosFiscais {...(mes ? { mes } : {})} aba={aba ?? 'receita'} />;
    },
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/financeiro/$mes',
    component: function MesFinanceiro() {
      const { mes } = useParams({ from: '/financeiro/$mes' });
      return <TelaMesFinanceiro key={mes} mes={mes} />;
    },
  }),
  createRoute({ getParentRoute: () => raiz, path: '/configuracoes', component: TelaMais }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/configuracoes/seguranca',
    component: TelaSeguranca,
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/configuracoes/licenca',
    component: TelaLicenca,
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/configuracoes/profissional',
    component: TelaProfissional,
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/configuracoes/identidade',
    component: TelaIdentidade,
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/configuracoes/documentos',
    component: TelaModelosDocumento,
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/configuracoes/documentos/$id',
    component: function EditarModeloDocumento() {
      const { id } = useParams({ from: '/configuracoes/documentos/$id' });
      return <TelaEditarModeloDocumento key={id} id={id} />;
    },
  }),
  // Prontuário e LGPD (grupo G).
  createRoute({ getParentRoute: () => raiz, path: '/configuracoes/lgpd', component: TelaLgpd }),
  // Documentos no padrão do CFP (grupo C): a rede de encaminhamento.
  createRoute({
    getParentRoute: () => raiz,
    path: '/configuracoes/rede',
    component: TelaRede,
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/configuracoes/rede/$id',
    component: function EditarContatoRede() {
      const { id } = useParams({ from: '/configuracoes/rede/$id' });
      return <TelaEditarContatoRede key={id} id={id} />;
    },
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/configuracoes/lixeira',
    component: TelaLixeira,
  }),
  createRoute({ getParentRoute: () => raiz, path: '/configuracoes/ajuda', component: TelaAjuda }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/configuracoes/formularios',
    component: TelaFormularios,
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/configuracoes/formularios/$id',
    component: function EditarFormulario() {
      const { id } = useParams({ from: '/configuracoes/formularios/$id' });
      return <TelaEditarFormulario key={id} id={id} />;
    },
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/configuracoes/questionarios',
    // `paciente`: veio da ficha; o voltar e o "Aplicar" levam de volta a ele.
    validateSearch: (s: Record<string, unknown>): { paciente?: string } =>
      typeof s.paciente === 'string' ? { paciente: s.paciente } : {},
    component: function Questionarios() {
      const { paciente } = useSearch({ from: '/configuracoes/questionarios' });
      return <TelaQuestionarios paciente={paciente} />;
    },
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/configuracoes/questionarios/$id',
    validateSearch: (s: Record<string, unknown>): { paciente?: string } =>
      typeof s.paciente === 'string' ? { paciente: s.paciente } : {},
    component: function EditarQuestionario() {
      const { id } = useParams({ from: '/configuracoes/questionarios/$id' });
      const { paciente } = useSearch({ from: '/configuracoes/questionarios/$id' });
      return <TelaEditarQuestionario key={id} id={id} paciente={paciente} />;
    },
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/configuracoes/sair',
    component: TelaSairLimpando,
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/configuracoes/banco',
    component: TelaBancoDeDados,
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/configuracoes/planilhas',
    component: TelaPlanilhas,
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/configuracoes/convenios',
    component: TelaConvenios,
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/configuracoes/transcricao',
    component: TelaTranscricao,
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/configuracoes/palavras',
    component: TelaPalavras,
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/configuracoes/agenda',
    component: TelaAgendaExterna,
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/configuracoes/horarios',
    component: TelaHorarios,
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/configuracoes/sincronizacao',
    component: TelaSincronizacao,
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/configuracoes/conflitos',
    component: TelaConflitos,
  }),
  // ─── Envelope cifrado: o paciente responde de casa (ADR 0026) ───
  createRoute({ getParentRoute: () => raiz, path: '/receber', component: () => <TelaReceber /> }),
  createRoute({
    getParentRoute: () => raiz,
    // O link de volta que o paciente manda: a resposta (cifrada) vem no fragmento do endereço.
    path: '/receber/$envelope',
    component: function Receber() {
      const { envelope } = useParams({ from: '/receber/$envelope' });
      return <TelaReceber envelope={envelope} />;
    },
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/configuracoes/tarefas',
    component: TelaTarefas,
  }),
  // ─── Grupo F: agenda, WhatsApp e convênios (06/11) ───
  createRoute({
    getParentRoute: () => raiz,
    path: '/pacientes/espera',
    component: TelaListaEspera,
  }),
  // Agenda pública (ADR 0028): as fichas que chegaram pela página.
  createRoute({
    getParentRoute: () => raiz,
    path: '/agenda/pedidos',
    component: TelaPedidosHorario,
  }),
  createRoute({
    getParentRoute: () => raiz,
    path: '/campanhas/whatsapp-business',
    component: TelaKitWhatsApp,
  }),
  // ─── Perfil no Google (briefing 2, 06/11) ───
  createRoute({
    getParentRoute: () => raiz,
    path: '/campanhas/perfil-google',
    component: TelaPerfilGoogle,
  }),
];

/** Endereço que não existe (link antigo, digitado errado): em português e com caminho de volta. */
function TelaNaoExiste() {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
      <p className="m-0 text-sm text-texto-suave">Essa tela não existe no Psixia.</p>
      <Link to="/painel" className="text-sm text-primaria">
        Voltar para o Início
      </Link>
    </div>
  );
}

export const roteador = createRouter({
  routeTree: raiz.addChildren(rotas),
  history: createHashHistory(),
  defaultNotFoundComponent: TelaNaoExiste,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof roteador;
  }
}
