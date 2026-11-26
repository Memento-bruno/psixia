// Configurações › Google Agenda e Outlook › Agenda pública (ADR 0028, pedido do Bruno em 15/11):
// o link da agenda da psicóloga (bio de rede social, site, cartão, WhatsApp), com vários links
// para a mesma agenda (Instagram, site, cartão, campanha) e o código para incorporar no site dela, cada um com nome, para saber de onde veio o contato e desligar um
// sem derrubar os outros. Quem abre vê só horários livres e blocos "indisponível".

import { GUARDA_PEDIDO_MESES_OPCOES, sugerirApelido, VARIAVEIS_MODELO } from '@psixia/core';
import { Botao, CampoArea, CampoTexto, Info, Segmentado } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import { Globe, Plus } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import {
  AGENDA_URL,
  apagarAgendaNoServidor,
  apelidoLivre,
  criarAgendaNoServidor,
  ErroServidorAgenda,
  enderecoDaAgenda,
  esquecerUltimaPublicacao,
  publicarAgenda,
  type SituacaoPublicacao,
} from '../app/agendaPublica';
import {
  codigoIframe,
  codigoScript,
  EMBED_PADRAO,
  enderecoDoQuadro,
  type OpcoesEmbed,
} from '../app/embutirAgenda';
import { gravarPreferencias, usePreferencias } from '../app/preferencias';
import { svgQr } from '../app/qr';
import { useSessao } from '../app/sessao';
import type { ConfigAgendaPublica, LinkAgenda } from '../banco/agendaPublica';
import { ErroBanco, pedir } from '../banco/cliente';
import { BotaoCopiar } from './KitWhatsApp';

type Titulo = ConfigAgendaPublica['titulo'];

export function AgendaPublicaConfig() {
  const prefs = usePreferencias();
  const [config, setConfig] = useState<ConfigAgendaPublica | null | undefined>(undefined);
  // Um link da agenda que ela já colou em "Link de agendamento" também serve para incorporar,
  // mesmo que a agenda ainda não tenha sido criada neste aparelho.
  const colado = prefs.linkAgendamento?.trim().replace(/\/+$/, '') ?? '';
  const caminhoColado = colado.startsWith(`${AGENDA_URL}/`)
    ? colado.slice(AGENDA_URL.length + 1)
    : '';
  useEffect(() => {
    void pedir('obterAgendaPublica', {}).then(setConfig);
  }, []);
  return (
    <section
      aria-label="Agenda pública"
      className="flex flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4"
    >
      <h2 className="m-0 flex items-center gap-2 text-[15px] font-semibold">
        <Globe size={18} aria-hidden className="text-primaria" />
        Agenda pública
        <Info rotulo="Sobre a agenda pública">
          Um link da sua agenda para pôr na bio de uma rede social, no cartão ou mandar a quem pede
          horário, e um código para incorporar a agenda no seu site. Quem abre vê só os horários
          livres e blocos "indisponível", nunca o que ocupa a sua agenda: sessão, compromisso
          pessoal, pausa e folga ficam iguais. A grade é calculada neste aparelho e só ela vai para
          o servidor. As mudanças aparecem na página na hora cheia seguinte.
        </Info>
      </h2>
      {config === undefined ? null : config ? (
        <AgendaCriada config={config} aoMudar={setConfig} />
      ) : (
        <>
          {caminhoColado && (
            <Incorporar
              opcoes={[{ id: 'colado', nome: 'Seu link', caminho: caminhoColado }]}
              emUso={null}
            />
          )}
          <CriarAgenda aoCriar={setConfig} />
        </>
      )}
    </section>
  );
}

function CriarAgenda({ aoCriar }: { aoCriar: (c: ConfigAgendaPublica) => void }) {
  const { pacientes } = useSessao();
  const prefs = usePreferencias();
  const [apelido, setApelido] = useState('');
  const [titulo, setTitulo] = useState<Titulo>('Psicóloga');
  const [erro, setErro] = useState<string>();
  const [criando, setCriando] = useState(false);
  const [semDados, setSemDados] = useState(false);
  useEffect(() => {
    void pedir('obterProfissional', {}).then((p) => {
      setSemDados(!p?.nome?.trim() || !p.crp?.trim());
      if (p?.nome) setApelido((a) => a || sugerirApelido(p.nome));
    });
  }, []);

  async function criar(ev: FormEvent) {
    ev.preventDefault();
    setErro(undefined);
    const a = apelido.trim().toLowerCase();
    setCriando(true);
    try {
      const livre = await apelidoLivre(a);
      if (livre.reservado) throw new Error('Este endereço não pode ser usado. Escolha outro.');
      if (!livre.livre) throw new Error('Este endereço já é de outra agenda. Escolha outro.');
      const c = await pedir('prepararAgendaPublica', { apelido: a, titulo });
      await criarAgendaNoServidor(c);
      esquecerUltimaPublicacao();
      await publicarAgenda(pacientes, 'forcar');
      aoCriar(c);
    } catch (e) {
      if (e instanceof ErroBanco && e.codigo === 'invalido') setErro(e.campos.apelido);
      else setErro((e as Error).message);
    } finally {
      setCriando(false);
    }
  }

  return (
    <form onSubmit={(ev) => void criar(ev)} noValidate className="flex flex-col gap-3">
      {!prefs.horario && (
        <p className="m-0 rounded-ui bg-aviso-fundo p-3 text-sm text-aviso">
          Cadastre os{' '}
          <Link to="/configuracoes/horarios" className="font-semibold underline">
            horários de atendimento
          </Link>
          : a agenda pública só oferece horários dentro dos seus períodos.
        </p>
      )}
      {semDados && (
        <p className="m-0 rounded-ui bg-aviso-fundo p-3 text-sm text-aviso">
          Preencha nome completo e CRP em Dados profissionais: o CFP exige os dois em toda
          divulgação.
        </p>
      )}
      <CampoTexto
        rotulo="Endereço da sua agenda"
        ajuda="Letras minúsculas sem acento, números e hífen (3 a 40)."
        value={apelido}
        maxLength={40}
        autoCapitalize="none"
        spellCheck={false}
        onChange={(e) => setApelido(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
        erro={erro}
      />
      <p className="m-0 break-all text-xs text-texto-suave">
        {enderecoDaAgenda(apelido || 'seu-nome')}
      </p>
      <Segmentado<Titulo>
        rotulo="Como aparece"
        opcoes={[
          { valor: 'Psicóloga', rotulo: 'Psicóloga' },
          { valor: 'Psicólogo', rotulo: 'Psicólogo' },
        ]}
        valor={titulo}
        aoMudar={setTitulo}
      />
      <Botao
        type="submit"
        variante="primaria"
        className="self-start"
        disabled={criando || !prefs.horario || semDados || apelido.length < 3}
      >
        {criando ? 'Criando…' : 'Criar meu link'}
      </Botao>
    </form>
  );
}

function textoSituacao(s: SituacaoPublicacao | null): string | null {
  if (!s) return null;
  switch (s.tipo) {
    case 'publicada': {
      const h = new Date(s.visivelEm).toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      });
      return s.visivelEm <= s.quando + 1000
        ? 'Publicada. Já aparece na página.'
        : `Publicada. A página mostra a mudança a partir das ${h}.`;
    }
    case 'igual':
      return 'Nada mudou desde a última publicação.';
    case 'espera':
      return 'Publica sozinha na próxima hora.';
    case 'erro':
      return s.mensagem;
    default:
      return null;
  }
}

function AgendaCriada({
  config,
  aoMudar,
}: {
  config: ConfigAgendaPublica;
  aoMudar: (c: ConfigAgendaPublica | null) => void;
}) {
  const { pacientes } = useSessao();
  const prefs = usePreferencias();
  const [situacao, setSituacao] = useState<SituacaoPublicacao | null>(null);
  const [publicando, setPublicando] = useState(false);
  const [nomeLink, setNomeLink] = useState('');
  const [erroLink, setErroLink] = useState<string>();

  async function publicar(modo: 'agora' | 'forcar' = 'agora') {
    setPublicando(true);
    try {
      setSituacao(await publicarAgenda(pacientes, modo));
    } finally {
      setPublicando(false);
    }
  }

  async function mudarLink(id: string, acao: 'ligar' | 'desligar' | 'gerar_de_novo' | 'apagar') {
    aoMudar(await pedir('mudarLinkAgenda', { id, acao }));
    await publicar('forcar');
  }

  async function novoLink(ev: FormEvent) {
    ev.preventDefault();
    setErroLink(undefined);
    try {
      await pedir('criarLinkAgenda', { nome: nomeLink });
      setNomeLink('');
      aoMudar(await pedir('obterAgendaPublica', {}));
      await publicar('forcar');
    } catch (e) {
      if (e instanceof ErroBanco && e.codigo === 'invalido') setErroLink(e.campos.nome);
      else throw e;
    }
  }

  async function apagar() {
    if (
      !window.confirm(
        'Apagar a agenda pública? Todos os links saem do ar e o endereço fica livre para outra pessoa.',
      )
    )
      return;
    try {
      await apagarAgendaNoServidor();
    } catch (e) {
      if (!(e instanceof ErroServidorAgenda && e.status === 404)) {
        setSituacao({ tipo: 'erro', mensagem: (e as Error).message });
        return;
      }
    }
    await pedir('esquecerAgendaPublica', {});
    esquecerUltimaPublicacao();
    aoMudar(null);
  }

  const principal = enderecoDaAgenda(config.apelido);
  const texto = textoSituacao(situacao);
  return (
    <div className="flex flex-col gap-4">
      <IncorporarDaConfig config={config} aoMudar={aoMudar} />
      <ul aria-label="Links da agenda" className="m-0 flex list-none flex-col gap-2 p-0">
        {config.links.map((l) => (
          <ItemLink
            key={l.id}
            link={l}
            endereco={enderecoDaAgenda(config.apelido, l.id)}
            aoMudar={(acao) => void mudarLink(l.id, acao)}
          />
        ))}
      </ul>
      <form
        onSubmit={(ev) => void novoLink(ev)}
        noValidate
        className="flex flex-wrap items-end gap-2"
      >
        <CampoTexto
          rotulo="Novo link para a mesma agenda"
          ajuda="Um nome só para você saber de onde veio o contato (ex.: Instagram, Site, Cartão)."
          value={nomeLink}
          maxLength={40}
          onChange={(e) => setNomeLink(e.target.value)}
          erro={erroLink}
          placeholder="Instagram"
        />
        <Botao type="submit" variante="secundaria">
          <Plus size={14} aria-hidden /> Gerar link
        </Botao>
      </form>

      <div className="flex flex-wrap items-center gap-2">
        <Botao variante="primaria" disabled={publicando} onClick={() => void publicar('forcar')}>
          {publicando ? 'Publicando…' : 'Publicar agora'}
        </Botao>
        {prefs.linkAgendamento !== principal && (
          <Botao
            variante="secundaria"
            onClick={() => void gravarPreferencias({ linkAgendamento: principal })}
          >
            Usar nas mensagens ({'{link_agendamento}'})
          </Botao>
        )}
        {texto && (
          <span role="status" className="text-sm text-texto-suave">
            {texto}
          </span>
        )}
      </div>

      <Preferencias
        config={config}
        aoSalvar={(c) => {
          aoMudar(c);
          void publicar('agora');
        }}
      />

      <Botao variante="fantasma" className="self-start text-perigo" onClick={() => void apagar()}>
        Apagar agenda pública
      </Botao>
    </div>
  );
}

const CAMPO = 'min-h-11 rounded-ui border border-borda bg-superficie px-2 text-sm';

function Escolha<T extends string>({
  rotulo,
  valor,
  opcoes,
  aoMudar,
}: {
  rotulo: string;
  valor: T;
  opcoes: readonly (readonly [T, string])[];
  aoMudar: (v: T) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      {rotulo}
      <select className={CAMPO} value={valor} onChange={(e) => aoMudar(e.target.value as T)}>
        {opcoes.map(([v, nome]) => (
          <option key={v} value={v}>
            {nome}
          </option>
        ))}
      </select>
    </label>
  );
}

type OpcaoLink = { id: string; nome: string; caminho: string };

/** O link que já está nas mensagens ({link_agendamento}) vem primeiro; senão o principal; senão o 1º no ar. */
function linkInicial(opcoes: OpcaoLink[], emUso: string | null): string {
  const uso = emUso?.replace(/\/+$/, '');
  return (
    opcoes.find((o) => uso === `${AGENDA_URL}/${o.caminho}`)?.id ??
    opcoes.find((o) => o.id === 'principal')?.id ??
    opcoes[0]?.id ??
    ''
  );
}

function IncorporarDaConfig({
  config,
  aoMudar,
}: {
  config: ConfigAgendaPublica;
  aoMudar: (c: ConfigAgendaPublica) => void;
}) {
  const prefs = usePreferencias();
  const ativos = config.links.filter((l) => l.ativo);
  if (!ativos.length) {
    return (
      <section
        aria-label="Incorporar no seu site"
        className="flex flex-col gap-2 rounded-xl border border-borda p-3"
      >
        <h3 className="m-0 text-sm font-semibold">Incorporar no seu site</h3>
        <p className="m-0 text-sm text-texto-suave">
          Todos os links da agenda estão desligados. Ligue o link principal para pegar o código.
        </p>
        <Botao
          variante="secundaria"
          className="self-start"
          onClick={() =>
            void pedir('mudarLinkAgenda', {
              id: 'principal',
              acao: 'ligar',
            }).then(aoMudar)
          }
        >
          Ligar o link principal
        </Botao>
      </section>
    );
  }
  const opcoes = ativos.map((l) => ({
    id: l.id,
    nome: l.nome,
    caminho: enderecoDaAgenda(config.apelido, l.id).slice(AGENDA_URL.length + 1),
  }));
  return <Incorporar opcoes={opcoes} emUso={prefs.linkAgendamento} />;
}

function Incorporar({ opcoes, emUso }: { opcoes: OpcaoLink[]; emUso: string | null }) {
  const [id, setId] = useState(() => linkInicial(opcoes, emUso));
  const [op, setOp] = useState<OpcoesEmbed>(EMBED_PADRAO);
  const mudar = (p: Partial<OpcoesEmbed>) => setOp((o) => ({ ...o, ...p }));
  const escolhido = opcoes.find((l) => l.id === id) ?? opcoes[0];
  if (!escolhido) return null;
  const caminho = escolhido.caminho;
  const blocos = [
    {
      titulo: 'Código com ajuste automático de altura (recomendado)',
      codigo: codigoScript(caminho, op),
      rotulo: 'código de incorporação com ajuste de altura',
    },
    {
      titulo: 'Só o quadro (iframe), para editores que não aceitam script',
      codigo: codigoIframe(caminho, op),
      rotulo: 'código de incorporação em iframe',
    },
  ];
  const marcas = [
    ['cabecalho', 'Foto e nome'],
    ['login', 'Entrar (paciente)'],
    ['legenda', 'Legenda livre/indisponível'],
    ['titulo', 'Título "Horários"'],
  ] as const;
  return (
    <section
      aria-label="Incorporar no seu site"
      className="flex flex-col gap-3 rounded-xl border border-borda p-3"
    >
      <h3 className="m-0 flex items-center gap-2 text-sm font-semibold">
        Incorporar no seu site
        <Info rotulo="Sobre incorporar no site">
          Escolha o visual, veja a prévia e copie o código para a página do seu site (WordPress,
          Wix, Squarespace, Google Sites, HTML). As escolhas vão dentro do próprio código: nada fica
          guardado em servidor. O botão de entrar com Google ou Microsoft e o WhatsApp abrem numa
          aba nova, porque esses serviços não abrem dentro de outro site. O aviso de emergência e o
          de privacidade ficam sempre. Se o seu site tiver restrição de conteúdo externo, libere{' '}
          {AGENDA_URL.replace('https://', '')}.
        </Info>
      </h3>
      {opcoes.length > 1 && (
        <Escolha
          rotulo="Qual link incorporar"
          valor={escolhido.id}
          opcoes={opcoes.map((l) => [l.id, l.nome] as const)}
          aoMudar={setId}
        />
      )}
      <fieldset
        aria-label="Visual da agenda incorporada"
        className="m-0 grid grid-cols-2 gap-2 border-0 p-0 sm:grid-cols-3"
      >
        <Escolha
          rotulo="Tema"
          valor={op.tema}
          opcoes={[
            ['auto', 'Igual ao aparelho'],
            ['claro', 'Claro'],
            ['escuro', 'Escuro'],
          ]}
          aoMudar={(tema) => mudar({ tema })}
        />
        <Escolha
          rotulo="Fundo"
          valor={op.fundo}
          opcoes={[
            ['transparente', 'Transparente (usa o do site)'],
            ['padrao', 'Cinza do Psixia'],
          ]}
          aoMudar={(fundo) => mudar({ fundo })}
        />
        <Escolha
          rotulo="Fonte"
          valor={op.fonte}
          opcoes={[
            ['inter', 'Inter (Psixia)'],
            ['sistema', 'Do aparelho'],
            ['serifa', 'Com serifa'],
          ]}
          aoMudar={(fonte) => mudar({ fonte })}
        />
        <Escolha
          rotulo="Espaço entre horários"
          valor={op.dens}
          opcoes={[
            ['compacta', 'Compacto'],
            ['normal', 'Normal'],
            ['ampla', 'Folgado'],
          ]}
          aoMudar={(dens) => mudar({ dens })}
        />
        <label className="flex flex-col gap-1 text-sm">
          Cor principal
          <span className="flex items-center gap-2">
            <input
              type="color"
              aria-label="Cor principal"
              className="h-11 w-14 rounded-ui border border-borda bg-superficie p-1"
              value={/^[0-9a-fA-F]{6}$/.test(op.cor) ? `#${op.cor}` : '#2549b8'}
              onChange={(e) => mudar({ cor: e.target.value.slice(1) })}
            />
            {op.cor && (
              <Botao tamanho="medio" variante="fantasma" onClick={() => mudar({ cor: '' })}>
                Usar a do consultório
              </Botao>
            )}
          </span>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Cantos arredondados ({op.raio} px)
          <input
            type="range"
            min={0}
            max={32}
            step={2}
            value={op.raio}
            onChange={(e) => mudar({ raio: Number(e.target.value) })}
            className="min-h-11"
          />
        </label>
        <div className="col-span-2 flex flex-wrap gap-x-4 gap-y-1 sm:col-span-3">
          {marcas.map(([chave, nome]) => (
            <label key={chave} className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={op[chave]}
                onChange={(e) => mudar({ [chave]: e.target.checked })}
              />
              {nome}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-col gap-1">
        <span className="text-sm text-texto-suave">Prévia</span>
        <iframe
          title="Prévia da agenda incorporada"
          src={enderecoDoQuadro(caminho, op)}
          loading="lazy"
          className={`h-[34rem] w-full rounded-ui border border-borda ${op.tema === 'escuro' ? 'bg-neutral-900' : 'bg-white'}`}
        />
      </div>
      {blocos.map((b) => (
        <div key={b.rotulo} className="flex flex-col gap-1.5">
          <span className="text-sm text-texto-suave">{b.titulo}</span>
          <pre className="m-0 overflow-x-auto whitespace-pre-wrap break-all rounded-ui bg-superficie p-2 text-xs">
            {b.codigo}
          </pre>
          <div>
            <BotaoCopiar texto={b.codigo} rotulo={b.rotulo} />
          </div>
        </div>
      ))}
    </section>
  );
}

function ItemLink({
  link,
  endereco,
  aoMudar,
}: {
  link: LinkAgenda;
  endereco: string;
  aoMudar: (acao: 'ligar' | 'desligar' | 'gerar_de_novo' | 'apagar') => void;
}) {
  const [qr, setQr] = useState(false);
  const svg = qr ? svgQr(endereco) : '';
  const dataQr = svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : '';
  return (
    <li aria-label={link.nome} className="flex flex-col gap-2 rounded-xl border border-borda p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{link.nome}</span>
        <span className={`text-xs ${link.ativo ? 'text-sucesso' : 'text-texto-suave'}`}>
          {link.ativo ? 'No ar' : 'Desligado'}
        </span>
      </div>
      <span className="break-all text-sm">{endereco}</span>
      <div className="flex flex-wrap gap-1.5">
        <BotaoCopiar texto={endereco} rotulo={`link ${link.nome}`} />
        <a
          href={endereco}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center rounded-ui px-3 text-sm text-primaria"
        >
          Abrir
        </a>
        <Botao tamanho="medio" variante="fantasma" aria-expanded={qr} onClick={() => setQr(!qr)}>
          QR
        </Botao>
        <Botao
          tamanho="medio"
          variante="fantasma"
          onClick={() => aoMudar(link.ativo ? 'desligar' : 'ligar')}
        >
          {link.ativo ? 'Desligar' : 'Ligar'}
        </Botao>
        {link.id !== 'principal' && (
          <>
            <Botao
              tamanho="medio"
              variante="fantasma"
              aria-label={`Gerar de novo: ${link.nome}`}
              onClick={() => aoMudar('gerar_de_novo')}
            >
              Gerar de novo
            </Botao>
            <Botao
              tamanho="medio"
              variante="fantasma"
              aria-label={`Apagar link: ${link.nome}`}
              onClick={() => aoMudar('apagar')}
            >
              Apagar
            </Botao>
          </>
        )}
      </div>
      {qr && (
        <div className="flex flex-col items-start gap-2">
          <img src={dataQr} alt={`QR do link ${link.nome}`} width={180} height={180} />
          <a
            href={dataQr}
            download={`agenda-${link.nome.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.svg`}
            className="text-sm text-primaria"
          >
            Baixar o QR
          </a>
        </div>
      )}
    </li>
  );
}

function Preferencias({
  config,
  aoSalvar,
}: {
  config: ConfigAgendaPublica;
  aoSalvar: (c: ConfigAgendaPublica) => void;
}) {
  const [modo, setModo] = useState(config.modo);
  const [titulo, setTitulo] = useState<Titulo>(config.titulo);
  const [apresentacao, setApresentacao] = useState(config.apresentacao ?? '');
  const [whatsapp, setWhatsapp] = useState(config.whatsapp ? config.whatsapp.slice(2) : '');
  const [modelo, setModelo] = useState(config.modelo);
  const [guarda, setGuarda] = useState(String(config.guardaMeses));
  const [reservaLigada, setReservaLigada] = useState(config.reserva.ligada ? 'sim' : 'nao');
  const [maxFuturas, setMaxFuturas] = useState(String(config.reserva.maxFuturas));
  const [cancelarHoras, setCancelarHoras] = useState(String(config.reserva.cancelarHoras));
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvo, setSalvo] = useState(false);

  async function salvar(ev: FormEvent) {
    ev.preventDefault();
    setErros({});
    setSalvo(false);
    try {
      const c = await pedir('salvarAgendaPublica', {
        mudancas: {
          modo,
          titulo,
          apresentacao,
          whatsapp,
          modelo,
          guardaMeses: Number(guarda),
          reserva: {
            ligada: reservaLigada === 'sim',
            maxFuturas: Number(maxFuturas),
            cancelarHoras: Number(cancelarHoras),
          },
        },
      });
      setSalvo(true);
      aoSalvar(c);
    } catch (e) {
      if (e instanceof ErroBanco && e.codigo === 'invalido') setErros(e.campos);
      else throw e;
    }
  }

  return (
    <form
      onSubmit={(ev) => void salvar(ev)}
      noValidate
      aria-label="Como a agenda aparece"
      className="flex flex-col gap-3 border-t border-borda pt-3"
    >
      <h3 className="m-0 text-sm font-semibold">Como a agenda aparece</h3>
      <Segmentado
        rotulo="O que a página mostra"
        opcoes={[
          { valor: 'livres_e_bloqueios', rotulo: 'Livres e bloqueios' },
          { valor: 'so_livres', rotulo: 'Só os livres' },
        ]}
        valor={modo}
        aoMudar={setModo}
      />
      <Segmentado<Titulo>
        rotulo="Como aparece"
        opcoes={[
          { valor: 'Psicóloga', rotulo: 'Psicóloga' },
          { valor: 'Psicólogo', rotulo: 'Psicólogo' },
        ]}
        valor={titulo}
        aoMudar={setTitulo}
      />
      <CampoArea
        rotulo="Apresentação breve (opcional)"
        ajuda="Sem depoimentos, promessa de resultado ou preço (Código de Ética, art. 20)."
        value={apresentacao}
        maxLength={400}
        rows={3}
        onChange={(e) => setApresentacao(e.target.value)}
        erro={erros.apresentacao}
      />
      <CampoTexto
        rotulo="WhatsApp para agendamento"
        ajuda="Não aparece na página: só é entregue depois que a pessoa preenche a ficha."
        type="tel"
        inputMode="tel"
        value={whatsapp}
        onChange={(e) => setWhatsapp(e.target.value)}
        erro={erros.whatsapp}
        placeholder="(11) 98888-7777"
      />
      <CampoArea
        rotulo="Mensagem pronta do WhatsApp"
        ajuda={`Pode usar ${VARIAVEIS_MODELO.join(', ')}. Nunca vai CPF, e-mail ou valor.`}
        value={modelo}
        maxLength={400}
        rows={3}
        onChange={(e) => setModelo(e.target.value)}
        erro={erros.modelo}
      />
      <Segmentado
        rotulo="Guardar pedidos que não viram atendimento por"
        opcoes={GUARDA_PEDIDO_MESES_OPCOES.map((m) => ({
          valor: String(m),
          rotulo: `${m} meses`,
        }))}
        valor={guarda}
        aoMudar={setGuarda}
      />
      <p className="m-0 -mt-1 text-xs text-texto-suave">
        O prazo aparece na autorização que a pessoa marca. Vale para os pedidos novos; quem já pediu
        fica com o prazo que aceitou. Quem vira paciente segue a guarda do prontuário (5 anos).
      </p>
      <h3 className="m-0 mt-2 text-sm font-semibold">Reserva automática de quem já é paciente</h3>
      <Segmentado
        rotulo="Paciente liberado reserva sozinho"
        opcoes={[
          { valor: 'nao', rotulo: 'Desligada' },
          { valor: 'sim', rotulo: 'Ligada' },
        ]}
        valor={reservaLigada}
        aoMudar={setReservaLigada}
      />
      {reservaLigada === 'sim' && (
        <>
          <Segmentado
            rotulo="Horários futuros por paciente"
            opcoes={['1', '2', '3', '4'].map((n) => ({ valor: n, rotulo: n }))}
            valor={maxFuturas}
            aoMudar={setMaxFuturas}
          />
          <Segmentado
            rotulo="Pode cancelar até"
            opcoes={['12', '24', '48'].map((h) => ({
              valor: h,
              rotulo: `${h} h antes`,
            }))}
            valor={cancelarHoras}
            aoMudar={setCancelarHoras}
          />
        </>
      )}
      <p className="m-0 -mt-1 text-xs text-texto-suave">
        O paciente entra com Google ou Microsoft na página (só para dizer quem é) e fica liberado
        depois do 1º atendimento com presença, ou antes, se você tocar em "Liberar agora" na ficha
        dele. A reserva vira sessão na sua agenda na próxima vez que o app buscar os pedidos.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Botao type="submit" variante="primaria">
          Salvar
        </Botao>
        {salvo && (
          <span role="status" className="text-sm text-sucesso">
            Salvo.
          </span>
        )}
      </div>
    </form>
  );
}
