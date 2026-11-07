// Perfil no Google (briefing 2, grupo perfil-google, 06/11): em Campanhas, ao lado do Kit WhatsApp
// Business. Monta o que a psicóloga copia para o Perfil da Empresa no Google (grátis): nome,
// categoria, descrição revisada pelas regras de publicidade do CFP, serviços, horário, link de
// agendamento e o checklist de fotos. A IA do aparelho pode sugerir a descrição; ela revisa. Nada é
// enviado ao Google pelo Psixia.
import { Botao, CampoArea, CampoTexto, estiloBotao, Info, Segmentado } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import {
  Camera,
  CircleAlert,
  CircleCheck,
  ExternalLink,
  House,
  ListChecks,
  MapPin,
  RotateCcw,
  Sparkles,
  Star,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { enderecoTexto, expedienteTexto } from '../app/kitWhatsApp';
import {
  CATEGORIA_EXTRA,
  CATEGORIA_PRINCIPAL,
  conferirPublicidade,
  type DadosDescricao,
  descricaoSugerida,
  entradaDaIA,
  fotosDa,
  horarioPorDia,
  horarioTexto,
  INSTRUCAO_DESCRICAO,
  LIMITE_DESCRICAO,
  LINK_CRIAR_PERFIL,
  limparRespostaIA,
  PASSOS_PERFIL_GOOGLE,
  SERVICOS,
} from '../app/perfilGoogle';
import { usePreferencias } from '../app/preferencias';
import { pedir } from '../banco/cliente';
import type { ModalidadePerfil, PerfilGoogle } from '../banco/perfilGoogle';
import type { DadosProfissional } from '../banco/profissional';
import { CabecalhoInterno } from './comum';
import { AndamentoLivre, SEM_IA, useIALivre } from './IA';
import { BotaoCopiar } from './KitWhatsApp';

const CARTAO =
  'flex min-w-0 flex-col gap-2 rounded-2xl border border-borda bg-superficie-elevada p-4';

export function TelaPerfilGoogle() {
  const prefs = usePreferencias();
  const [profissional, setProfissional] = useState<DadosProfissional | null>(null);
  const [perfil, setPerfil] = useState<PerfilGoogle | null>(null);
  useEffect(() => {
    void pedir('obterProfissional', {}).then(setProfissional);
    void pedir('obterPerfilGoogle', {}).then(setPerfil);
  }, []);
  // A tela fica com o que ela escolheu; a resposta do banco não volta para o estado, senão uma
  // gravação que termina depois de outra apagaria o toque seguinte (dois serviços marcados rápido).
  async function gravar(mudancas: Partial<PerfilGoogle>) {
    setPerfil((p) => (p ? { ...p, ...mudancas } : p));
    await pedir('salvarPerfilGoogle', { mudancas });
  }
  if (!perfil) return null;

  const dados: DadosDescricao = {
    profissional,
    modalidade: perfil.modalidade,
    temas: perfil.temas,
    servicos: perfil.servicos,
    linkAgendamento: prefs.linkAgendamento,
  };
  const endereco = enderecoTexto(profissional);
  const faltando = [
    !profissional?.nome && 'seu nome',
    !profissional?.crp && 'o CRP',
    !profissional?.cidade && 'a cidade',
  ].filter(Boolean);
  const servicos = SERVICOS.filter((s) => perfil.servicos.includes(s.id));

  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Campanhas', link: { to: '/campanhas' } }}
        titulo="Perfil no Google"
        info="O Perfil da Empresa no Google é grátis e faz o consultório aparecer na busca e no Google Maps. Aqui o Psixia monta os textos com os seus dados para você copiar e colar lá. O Psixia não envia nada ao Google."
      />
      <div className="flex flex-col gap-4 px-4 py-4 lg:px-6">
        {faltando.length > 0 && (
          <p className="m-0 rounded-ui bg-aviso-fundo p-3 text-sm text-aviso">
            Falta {faltando.join(', ')} em{' '}
            <Link to="/configuracoes/profissional" className="underline">
              Dados profissionais
            </Link>
            : os textos mostram um espaço entre colchetes para você completar.
          </p>
        )}

        <section aria-label="Passo a passo" className={CARTAO}>
          <h2 className="m-0 flex items-center gap-2 text-base font-semibold">
            <ListChecks size={18} aria-hidden className="text-primaria" />
            Como criar o perfil
          </h2>
          <ol className="m-0 flex flex-col gap-1.5 pl-5 text-sm">
            {PASSOS_PERFIL_GOOGLE.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ol>
          <a
            href={LINK_CRIAR_PERFIL}
            target="_blank"
            rel="noopener noreferrer"
            className={`${estiloBotao({ variante: 'primaria' })} w-fit`}
          >
            <ExternalLink size={16} aria-hidden />
            Abrir o Perfil da Empresa no Google
          </a>
        </section>

        <section aria-label="Como você atende" className={CARTAO}>
          <h2 className="m-0 text-base font-semibold">Como você atende</h2>
          <Segmentado<ModalidadePerfil>
            rotulo="Atendimento"
            valor={perfil.modalidade}
            aoMudar={(m) => void gravar({ modalidade: m })}
            opcoes={[
              { valor: 'presencial', rotulo: 'Presencial' },
              { valor: 'online', rotulo: 'Online' },
              { valor: 'ambos', rotulo: 'Os dois' },
            ]}
          />
          <CampoTemas valor={perfil.temas ?? ''} aoGravar={(temas) => void gravar({ temas })} />
          <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
            <legend className="mb-1.5 text-sm font-medium">Serviços que você oferece</legend>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {SERVICOS.map((s) => (
                <label key={s.id} className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4 shrink-0"
                    checked={perfil.servicos.includes(s.id)}
                    onChange={(e) =>
                      void gravar({
                        servicos: e.target.checked
                          ? [...perfil.servicos, s.id]
                          : perfil.servicos.filter((x) => x !== s.id),
                      })
                    }
                  />
                  {s.nome}
                </label>
              ))}
            </div>
          </fieldset>
        </section>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <Campo
            titulo="Nome de exibição"
            texto={profissional?.nome?.trim() || '[seu nome]'}
            info='Use o nome com que você atende. Não acrescente cidade ou palavras como "psicóloga perto de mim": o Google pode suspender perfis com palavras a mais no nome.'
          />
          <Campo
            titulo="Categoria principal"
            texto={CATEGORIA_PRINCIPAL}
            info={`Digite "${CATEGORIA_PRINCIPAL}" e escolha na lista do Google. Se quiser, acrescente "${CATEGORIA_EXTRA}" como categoria adicional.`}
          >
            <span className="flex flex-wrap items-center gap-2 text-xs text-texto-suave">
              Categoria adicional: {CATEGORIA_EXTRA}
              <BotaoCopiar texto={CATEGORIA_EXTRA} rotulo="Categoria adicional" />
            </span>
          </Campo>
        </div>

        <Descricao
          dados={dados}
          salva={perfil.descricao}
          crp={profissional?.crp ?? null}
          aoGravar={(descricao) => void gravar({ descricao })}
        />

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <section aria-label="Serviços" className={CARTAO}>
            <h2 className="m-0 flex items-center gap-1.5 text-[15px] font-semibold">
              Serviços
              <Info rotulo="Onde colar os serviços">
                Em Editar perfil › Serviços, toque em "Adicionar serviço personalizado" para cada
                um. Deixe sem preço: o Código de Ética não permite usar o preço como propaganda.
              </Info>
            </h2>
            {servicos.length ? (
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {servicos.map((s) => (
                  <li key={s.id} className="flex flex-col gap-1">
                    <span className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium">
                      {s.nome}
                      <BotaoCopiar texto={s.nome} rotulo={s.nome} />
                    </span>
                    <span className="flex flex-wrap items-center justify-between gap-2 text-xs text-texto-suave">
                      <span className="min-w-0 flex-1">{s.descricao}</span>
                      <BotaoCopiar texto={s.descricao} rotulo={`descrição de ${s.nome}`} />
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="m-0 text-sm text-texto-suave">
                Marque os serviços que você oferece em "Como você atende".
              </p>
            )}
          </section>

          <section aria-label="Horário de atendimento" className={CARTAO}>
            <header className="flex flex-wrap items-center gap-2">
              <h2 className="m-0 flex min-w-0 flex-1 items-center gap-1.5 text-[15px] font-semibold">
                Horário de atendimento
                <Info rotulo="Onde colar o horário">
                  Em Editar perfil › Horário, marque os dias e coloque o horário de cada um. Vem do
                  horário de atendimento de Configurações › Google Agenda e Outlook.
                </Info>
              </h2>
              {prefs.expediente && (
                <BotaoCopiar
                  texto={horarioTexto(prefs.expediente) ?? ''}
                  rotulo="Horário de atendimento"
                />
              )}
            </header>
            {prefs.expediente ? (
              <>
                <p className="m-0 text-xs text-texto-suave">{expedienteTexto(prefs.expediente)}</p>
                <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-sm">
                  {horarioPorDia(prefs.expediente)?.map((h) => (
                    <div key={h.dia} className="contents">
                      <dt className="text-texto-suave">{h.dia}</dt>
                      <dd className="m-0">{h.horario}</dd>
                    </div>
                  ))}
                </dl>
              </>
            ) : (
              <p className="m-0 text-sm text-texto-suave">
                Cadastre o horário em{' '}
                <Link to="/configuracoes/agenda" className="text-primaria underline">
                  Google Agenda e Outlook
                </Link>{' '}
                para ele aparecer aqui.
              </p>
            )}
          </section>

          <Campo
            titulo="Link de agendamento"
            texto={prefs.linkAgendamento ?? ''}
            info="No perfil, cole em Editar perfil › Contato, no campo do site ou em Links de agendamento. Assim a pessoa marca o primeiro horário sem precisar ligar."
          >
            {!prefs.linkAgendamento && (
              <p className="m-0 text-sm text-texto-suave">
                Sem link ainda. Cadastre em{' '}
                <Link to="/configuracoes/agenda" className="text-primaria underline">
                  Google Agenda e Outlook
                </Link>
                .
              </p>
            )}
          </Campo>

          <Campo
            titulo="Telefone"
            texto={profissional?.telefone ?? ''}
            info="O perfil é público: prefira o número do consultório, o mesmo do WhatsApp Business."
          >
            {!profissional?.telefone && (
              <p className="m-0 text-sm text-texto-suave">
                Sem telefone em{' '}
                <Link to="/configuracoes/profissional" className="text-primaria underline">
                  Dados profissionais
                </Link>
                .
              </p>
            )}
          </Campo>
        </div>

        <Endereco endereco={endereco} modalidade={perfil.modalidade} />

        <Fotos
          modalidade={perfil.modalidade}
          feitas={perfil.fotos}
          aoMudar={(fotos) => void gravar({ fotos })}
        />

        <section aria-label="Avaliações no Google" className={CARTAO}>
          <h2 className="m-0 flex items-center gap-2 text-base font-semibold">
            <Star size={18} aria-hidden className="text-primaria" />
            Avaliações e atendimento online
          </h2>
          <ul className="m-0 flex flex-col gap-1.5 pl-5 text-sm">
            <li>
              Não peça avaliação a pacientes: funciona como depoimento e pode expor quem está em
              atendimento.
            </li>
            <li>
              Ao responder uma avaliação, não confirme que a pessoa é ou foi sua paciente. Uma
              resposta curta e geral basta.
            </li>
            <li>
              Atende online? Mantenha o cadastro no e-Psi do CFP em dia, como pede a Resolução CFP
              11/2018.
            </li>
          </ul>
        </section>
      </div>
    </>
  );
}

/** Um campo para copiar: título, ⓘ, o texto e o botão Copiar. */
function Campo({
  titulo,
  texto,
  info,
  children,
}: {
  titulo: string;
  texto: string;
  info: string;
  children?: ReactNode;
}) {
  return (
    <section aria-label={titulo} className={CARTAO}>
      <header className="flex flex-wrap items-center gap-2">
        <h2 className="m-0 flex min-w-0 flex-1 items-center gap-1.5 text-[15px] font-semibold">
          {titulo}
          <Info rotulo={`Sobre: ${titulo}`}>{info}</Info>
        </h2>
        {texto && <BotaoCopiar texto={texto} rotulo={titulo} />}
      </header>
      {texto && (
        <p className="m-0 rounded-ui border-l-4 border-primaria bg-superficie px-3 py-2 text-sm break-words">
          {texto}
        </p>
      )}
      {children}
    </section>
  );
}

function CampoTemas({ valor, aoGravar }: { valor: string; aoGravar: (t: string) => void }) {
  const [texto, setTexto] = useState(valor);
  return (
    <CampoTexto
      rotulo="Público e temas (opcional)"
      ajuda="Em poucas palavras, quem você atende e os temas mais comuns. Ex.: adultos e adolescentes, ansiedade, luto, mudanças de vida. Entra na descrição."
      value={texto}
      maxLength={160}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={() => {
        if (texto.trim() !== valor.trim()) aoGravar(texto);
      }}
      placeholder="Ex.: adultos, ansiedade, luto"
    />
  );
}

function Descricao({
  dados,
  salva,
  crp,
  aoGravar,
}: {
  dados: DadosDescricao;
  salva: string | null;
  crp: string | null;
  aoGravar: (d: string | null) => void;
}) {
  const sugerida = descricaoSugerida(dados);
  // `null`: usa a sugestão do Psixia (que muda junto com os dados acima).
  const [editada, setEditada] = useState<string | null>(salva);
  const texto = editada ?? sugerida;
  const avisos = conferirPublicidade(texto, crp);
  const ia = useIALivre();
  async function sugerirComIA() {
    const r = await ia.rodar(
      INSTRUCAO_DESCRICAO,
      entradaDaIA(dados),
      'Escrevendo uma sugestão de descrição…',
    );
    if (r === null) return;
    const limpa = limparRespostaIA(r);
    setEditada(limpa);
    aoGravar(limpa);
  }
  return (
    <section aria-label="Descrição" className={CARTAO}>
      <header className="flex flex-wrap items-center gap-2">
        <h2 className="m-0 flex min-w-0 flex-1 items-center gap-1.5 text-[15px] font-semibold">
          Descrição
          <Info rotulo="Sobre a descrição">
            Em Editar perfil › Descrição da empresa (até {LIMITE_DESCRICAO} caracteres). O Psixia
            monta o texto com os seus dados e confere as regras de publicidade do psicólogo (Código
            de Ética, art. 20, e Resolução CFP 03/2007): sem promessa de cura ou de resultado, sem
            depoimento, sem preço ou promoção, com nome e CRP. A conferência ajuda, mas quem
            responde pelo texto é você: leia antes de colar.
          </Info>
        </h2>
        <BotaoCopiar texto={texto} rotulo="Descrição" />
      </header>
      <CampoArea
        rotulo="Texto da descrição"
        value={texto}
        rows={7}
        onChange={(e) => setEditada(e.target.value)}
        onBlur={() => {
          if ((editada ?? null) !== salva) aoGravar(editada?.trim() ? editada : null);
        }}
      />
      <p
        className={`m-0 text-xs ${texto.length > LIMITE_DESCRICAO ? 'text-perigo' : 'text-texto-suave'}`}
      >
        {texto.length} de {LIMITE_DESCRICAO} caracteres
      </p>
      {avisos.length ? (
        <ul aria-label="Pontos a revisar" className="m-0 flex list-none flex-col gap-1 p-0">
          {avisos.map((a) => (
            <li key={a.id} className="flex items-start gap-1.5 text-sm text-aviso">
              <CircleAlert size={16} aria-hidden className="mt-0.5 shrink-0" />
              {a.texto}
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 flex items-center gap-1.5 text-sm text-sucesso" role="status">
          <CircleCheck size={16} aria-hidden className="shrink-0" />
          Nenhum problema encontrado nas regras de publicidade.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {ia.situacao === 'indisponivel' ? (
          <span className="flex items-center gap-1.5 text-xs text-texto-suave">
            Sugerir com IA: não disponível neste aparelho.
            <Info rotulo="Por que não há IA">{SEM_IA}</Info>
          </span>
        ) : (
          ia.situacao && (
            <Botao
              variante="suave"
              tamanho="medio"
              disabled={!!ia.pensando}
              onClick={() => void sugerirComIA()}
            >
              <Sparkles size={15} aria-hidden />
              Sugerir com IA
            </Botao>
          )
        )}
        {editada !== null && (
          <Botao
            variante="fantasma"
            tamanho="medio"
            onClick={() => {
              setEditada(null);
              aoGravar(null);
            }}
          >
            <RotateCcw size={15} aria-hidden />
            Voltar ao texto do Psixia
          </Botao>
        )}
      </div>
      <AndamentoLivre pensando={ia.pensando} />
      {ia.erro && (
        <p className="m-0 text-xs text-perigo" role="alert">
          {ia.erro}
        </p>
      )}
    </section>
  );
}

function Endereco({
  endereco,
  modalidade,
}: {
  endereco: string | null;
  modalidade: ModalidadePerfil | null;
}) {
  return (
    <section aria-label="Endereço" className={CARTAO}>
      <header className="flex flex-wrap items-center gap-2">
        <h2 className="m-0 flex min-w-0 flex-1 items-center gap-2 text-[15px] font-semibold">
          <MapPin size={18} aria-hidden className="text-primaria" />
          Endereço
        </h2>
        {endereco && <BotaoCopiar texto={endereco} rotulo="Endereço" />}
      </header>
      {endereco && (
        <p className="m-0 rounded-ui border-l-4 border-primaria bg-superficie px-3 py-2 text-sm break-words">
          {endereco}
        </p>
      )}
      <div className="flex gap-2 rounded-ui bg-aviso-fundo p-3 text-sm text-aviso">
        <House size={18} aria-hidden className="mt-0.5 shrink-0" />
        <div className="flex flex-col gap-1.5">
          <p className="m-0 font-semibold">É o endereço da sua casa?</p>
          <p className="m-0">
            O perfil é público. O Google pede o endereço para verificar, mas você pode não
            mostrá-lo: em Editar perfil › Local, apague o endereço da empresa e informe a área de
            atendimento (sua cidade ou bairros). Assim aparece só a região, não a rua.
          </p>
          {modalidade === 'online' && (
            <p className="m-0">
              Atende só online? O Google pede que a empresa tenha contato pessoal com os clientes;
              um perfil só online pode não ser aceito.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

function Fotos({
  modalidade,
  feitas,
  aoMudar,
}: {
  modalidade: ModalidadePerfil | null;
  feitas: string[];
  aoMudar: (f: string[]) => void;
}) {
  const fotos = fotosDa(modalidade);
  const prontas = fotos.filter((f) => feitas.includes(f.id)).length;
  return (
    <section aria-label="Fotos" className={CARTAO}>
      <h2 className="m-0 flex items-center gap-2 text-base font-semibold">
        <Camera size={18} aria-hidden className="text-primaria" />
        Fotos
        <span className="text-sm font-normal text-texto-suave">
          {prontas} de {fotos.length}
        </span>
        <Info rotulo="Sobre as fotos">
          Em Editar perfil › Fotos. Perfis com fotos passam mais confiança. Nunca use fotos de
          pacientes, de sessões ou de telas e papéis com nomes.
        </Info>
      </h2>
      <ul aria-label="Checklist de fotos" className="m-0 flex list-none flex-col gap-1 p-0">
        {fotos.map((f) => (
          <li key={f.id}>
            <label className="flex min-h-11 items-start gap-2 py-1 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-4 shrink-0"
                checked={feitas.includes(f.id)}
                onChange={(e) =>
                  aoMudar(e.target.checked ? [...feitas, f.id] : feitas.filter((x) => x !== f.id))
                }
              />
              <span className="flex flex-col">
                <span className="font-medium">{f.nome}</span>
                <span className="text-xs text-texto-suave">{f.dica}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}
