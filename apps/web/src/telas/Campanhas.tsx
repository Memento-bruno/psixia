// Campanhas (pedido do Bruno, 29/10): mensagens prontas para quem está se afastando e para quem
// parou de vir. O app monta a lista e o texto; a psicóloga toca em WhatsApp ou E-mail, o app dela
// abre com a mensagem escrita, e ela revisa e decide se envia. Um paciente por vez, nunca em massa.
import { dataBr, hojeLocal } from '@psieasy/core';
import { Botao, Cabecalho, CampoArea, CampoEscolha, CampoTexto, Etiqueta } from '@psieasy/ui';
import { Link } from '@tanstack/react-router';
import { Mail, Megaphone, MessageCircle, Plus, ShieldCheck, UserX } from 'lucide-react';
import { type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import {
  type Alvo,
  alertaEtico,
  type Campanha,
  type Canal,
  type EstadoCampanhas,
  listaDaCampanha,
  PUBLICOS,
  type Publico,
  padraoDe,
  preencher,
  resultado,
} from '../app/campanhas';
import { linkEmail, linkWhatsApp } from '../app/mensagens';
import { useSessao } from '../app/sessao';
import { ErroBanco, pedir } from '../banco/cliente';

const OBJETIVO: Record<(typeof PUBLICOS)[Publico]['objetivo'], string> = {
  reter: 'Evitar a saída',
  recuperar: 'Recuperar',
  relacionamento: 'Relacionamento',
};

const CANAL: Record<Canal, string> = { whatsapp: 'WhatsApp', email: 'e-mail' };

const NOVA: Campanha = { id: '', nome: '', publico: 'inativos', assunto: '', texto: '' };

function useEstado() {
  const [estado, setEstado] = useState<EstadoCampanhas>();
  const [profissional, setProfissional] = useState('');
  const recarregar = useCallback(async () => setEstado(await pedir('obterCampanhas', {})), []);
  useEffect(() => {
    void recarregar();
    void pedir('obterProfissional', {}).then((d) => setProfissional(d?.nome ?? ''));
  }, [recarregar]);
  return { estado, profissional, recarregar };
}

export function TelaCampanhas() {
  const { pacientes } = useSessao();
  const { estado, profissional, recarregar } = useEstado();
  const [escolhida, setEscolhida] = useState<string>();
  const [editando, setEditando] = useState<Campanha | null>(null);
  const hoje = hojeLocal();

  const campanhas = estado?.campanhas ?? [];
  const atual = campanhas.find((c) => c.id === escolhida) ?? campanhas[0];
  const listas = useMemo(
    () =>
      estado
        ? new Map(campanhas.map((c) => [c.id, listaDaCampanha(c, pacientes, estado, hoje)]))
        : new Map(),
    [estado, campanhas, pacientes, hoje],
  );

  if (!estado) return null;
  const lista = atual ? listas.get(atual.id) : undefined;

  return (
    <>
      <Cabecalho
        titulo="Campanhas"
        acao={
          <Botao variante="primaria" onClick={() => setEditando({ ...NOVA })}>
            <Plus size={16} aria-hidden />
            Nova campanha
          </Botao>
        }
      >
        <p className="m-0 text-sm text-texto-suave">
          Mensagens para quem está se afastando e para quem parou de vir.
        </p>
      </Cabecalho>
      <div className="flex flex-col gap-4 px-4 pb-8 lg:px-6">
        <p className="m-0 flex items-start gap-2 rounded-2xl bg-info-fundo p-3 text-sm text-texto">
          <ShieldCheck size={18} aria-hidden className="mt-0.5 shrink-0 text-primaria" />
          <span>
            Nada é enviado sozinho. Ao tocar em WhatsApp ou E-mail, o seu aplicativo abre com a
            mensagem pronta, e você revisa e decide se envia, um paciente por vez. Pacientes de alta
            não entram, e quem pedir para não receber fica de fora.
          </span>
        </p>

        {editando && (
          <EditorCampanha
            campanha={editando}
            exemplo={lista?.contatar[0]?.nome ?? pacientes[0]?.nome ?? 'Maria'}
            profissional={profissional}
            aoFechar={() => setEditando(null)}
            aoGravar={async (id) => {
              setEditando(null);
              setEscolhida(id);
              await recarregar();
            }}
          />
        )}

        <ul
          aria-label="Campanhas"
          className="m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2 xl:grid-cols-4"
        >
          {campanhas.map((c) => {
            const l = listas.get(c.id);
            const r = resultado(c.id, estado.contatos, pacientes);
            const ativa = c.id === atual?.id;
            return (
              <li key={c.id}>
                <button
                  type="button"
                  aria-pressed={ativa}
                  onClick={() => setEscolhida(c.id)}
                  className={`flex h-full w-full flex-col gap-1 rounded-2xl border p-3 text-left transition-colors ${
                    ativa
                      ? 'border-primaria bg-superficie-elevada shadow-[inset_0_0_0_1px_var(--color-primaria)]'
                      : 'border-borda bg-superficie-elevada hover:bg-superficie'
                  }`}
                >
                  <span className="text-[11px] font-semibold tracking-wide text-texto-suave uppercase">
                    {OBJETIVO[PUBLICOS[c.publico].objetivo]} · {PUBLICOS[c.publico].nome}
                  </span>
                  <span className="text-sm font-semibold">{c.nome}</span>
                  <span className="text-xs text-texto-suave tabular-nums">
                    {l?.contatar.length ?? 0} para contatar
                    {r.contatados > 0 &&
                      ` · ${r.contatados} contatados, ${r.voltaram} ${r.voltaram === 1 ? 'voltou' : 'voltaram'}`}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        {atual && lista && (
          <section
            aria-label={atual.nome}
            className="flex flex-col gap-4 rounded-2xl border border-borda bg-superficie-elevada p-4"
          >
            <header className="flex flex-wrap items-start gap-2">
              <span
                aria-hidden
                className="flex size-8 shrink-0 items-center justify-center rounded-ui bg-info-fundo text-primaria"
              >
                <Megaphone size={16} />
              </span>
              <div className="flex min-w-0 flex-1 flex-col">
                <h2 className="m-0 text-base font-semibold">{atual.nome}</h2>
                <p className="m-0 text-xs text-texto-suave">{PUBLICOS[atual.publico].descricao}</p>
              </div>
              <Botao onClick={() => setEditando(atual)}>Editar mensagem</Botao>
            </header>
            <Resultado campanha={atual} estado={estado} />
            <blockquote className="m-0 rounded-ui border-l-4 border-primaria bg-superficie px-3 py-2 text-sm whitespace-pre-line">
              {preencher(atual.texto, lista.contatar[0]?.nome ?? 'Maria', profissional)}
            </blockquote>

            <Grupo titulo="Para contatar" itens={lista.contatar} vazio={vazioDe(atual.publico)}>
              {(a) => (
                <LinhaAlvo
                  key={a.id}
                  alvo={a}
                  campanha={atual}
                  profissional={profissional}
                  aoMudar={recarregar}
                />
              )}
            </Grupo>
            {lista.contatados.length > 0 && (
              <Grupo
                titulo="Já contatados"
                ajuda={`Voltam para a lista ${PUBLICOS[atual.publico].pausa} dias depois do contato, para não insistir.`}
                itens={lista.contatados}
              >
                {(a) => (
                  <LinhaAlvo
                    key={a.id}
                    alvo={a}
                    campanha={atual}
                    profissional={profissional}
                    aoMudar={recarregar}
                  />
                )}
              </Grupo>
            )}
            {lista.naoQuerem.length > 0 && (
              <Grupo titulo="Pediram para não receber" itens={lista.naoQuerem}>
                {(a) => (
                  <li
                    key={a.id}
                    className="flex items-center gap-2 border-t border-borda-suave py-2.5"
                  >
                    <NomeAlvo alvo={a} />
                    <Botao
                      onClick={() =>
                        void pedir('definirNaoContatar', { pacienteId: a.id, dia: null }).then(
                          recarregar,
                        )
                      }
                    >
                      Incluir de novo
                    </Botao>
                  </li>
                )}
              </Grupo>
            )}
          </section>
        )}
      </div>
    </>
  );
}

function vazioDe(p: Publico): string {
  if (p === 'se_afastando')
    return 'Ninguém se afastando agora. Quando um paciente faltar seguido, vier menos ou passar do costume sem vir, ele aparece aqui.';
  if (p === 'sem_proxima') return 'Todos os ativos que vieram há pouco já têm a próxima sessão.';
  if (p === 'inativos') return 'Nenhum inativo dos últimos 2 anos para contatar agora.';
  if (p === 'aniversariantes') return 'Ninguém faz aniversário nos próximos 7 dias.';
  return 'Nenhum paciente ativo para contatar agora.';
}

function Resultado({ campanha, estado }: { campanha: Campanha; estado: EstadoCampanhas }) {
  const { pacientes } = useSessao();
  const r = resultado(campanha.id, estado.contatos, pacientes);
  if (!r.contatados) return null;
  const pct = Math.round((r.voltaram / r.contatados) * 100);
  return (
    <p className="m-0 text-sm">
      <strong className="tabular-nums">{r.contatados}</strong>{' '}
      {r.contatados === 1 ? 'paciente contatado' : 'pacientes contatados'} ·{' '}
      <strong className="tabular-nums">{r.voltaram}</strong>{' '}
      {r.voltaram === 1 ? 'voltou ou marcou sessão' : 'voltaram ou marcaram sessão'} ({pct}%)
    </p>
  );
}

function Grupo({
  titulo,
  ajuda,
  itens,
  vazio,
  children,
}: {
  titulo: string;
  ajuda?: string;
  itens: Alvo[];
  vazio?: string;
  children: (a: Alvo) => ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="m-0 text-sm font-semibold">
        {titulo} <span className="font-normal text-texto-suave tabular-nums">({itens.length})</span>
      </h3>
      {ajuda && <p className="m-0 text-xs text-texto-suave">{ajuda}</p>}
      {itens.length === 0 ? (
        <p className="m-0 py-2 text-sm text-texto-suave">{vazio}</p>
      ) : (
        <ul aria-label={titulo} className="m-0 flex list-none flex-col p-0">
          {itens.map(children)}
        </ul>
      )}
    </div>
  );
}

function NomeAlvo({ alvo: a }: { alvo: Alvo }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col">
      <Link
        to="/pacientes/$id"
        params={{ id: a.id }}
        className="truncate text-sm font-semibold text-texto no-underline hover:underline"
      >
        {a.nome}
      </Link>
      <span className="text-xs text-texto-suave">{a.motivo}</span>
    </span>
  );
}

const BOTAO_LINK =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-ui px-3 text-sm font-medium no-underline transition-colors';

function LinhaAlvo({
  alvo: a,
  campanha,
  profissional,
  aoMudar,
}: {
  alvo: Alvo;
  campanha: Campanha;
  profissional: string;
  aoMudar: () => Promise<void>;
}) {
  const texto = preencher(campanha.texto, a.nome, profissional);
  const registrar = (canal: Canal) =>
    void pedir('registrarContato', {
      contato: { paciente: a.id, campanha: campanha.id, canal, em: hojeLocal() },
    }).then(aoMudar);
  return (
    <li className="flex flex-col gap-2 border-t border-borda-suave py-2.5 sm:flex-row sm:items-center">
      <NomeAlvo alvo={a} />
      <div className="flex flex-wrap items-center gap-1.5">
        {a.contato && (
          <span className="text-xs text-texto-suave">
            {CANAL[a.contato.canal]} em {dataBr(a.contato.em)}
          </span>
        )}
        {a.contato &&
          (a.voltou ? (
            <Etiqueta tom="sucesso">Voltou</Etiqueta>
          ) : (
            <Etiqueta tom="neutro">Aguardando</Etiqueta>
          ))}
        {a.celular ? (
          <a
            href={linkWhatsApp(a.celular, texto)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => registrar('whatsapp')}
            aria-label={`WhatsApp para ${a.nome}`}
            className={`${BOTAO_LINK} bg-sucesso-fundo text-sucesso hover:brightness-95`}
          >
            <MessageCircle size={15} aria-hidden />
            WhatsApp
          </a>
        ) : null}
        {a.email ? (
          <a
            href={linkEmail(a.email, campanha.assunto, texto)}
            onClick={() => registrar('email')}
            aria-label={`E-mail para ${a.nome}`}
            className={`${BOTAO_LINK} bg-superficie text-texto hover:bg-borda`}
          >
            <Mail size={15} aria-hidden />
            E-mail
          </a>
        ) : null}
        {!a.celular && !a.email && (
          <Link
            to="/pacientes/$id/editar"
            params={{ id: a.id }}
            className="text-xs text-primaria no-underline hover:underline"
          >
            Sem celular nem e-mail: completar cadastro
          </Link>
        )}
        <button
          type="button"
          title="O paciente pediu para não receber mensagens"
          aria-label={`${a.nome} não quer receber mensagens`}
          onClick={() =>
            void pedir('definirNaoContatar', { pacienteId: a.id, dia: hojeLocal() }).then(aoMudar)
          }
          className="inline-flex size-9 items-center justify-center rounded-ui text-texto-suave hover:bg-superficie"
        >
          <UserX size={16} aria-hidden />
        </button>
      </div>
    </li>
  );
}

function EditorCampanha({
  campanha,
  exemplo,
  profissional,
  aoFechar,
  aoGravar,
}: {
  campanha: Campanha;
  exemplo: string;
  profissional: string;
  aoFechar: () => void;
  aoGravar: (id: string) => Promise<void>;
}) {
  const [c, setC] = useState(campanha);
  const [erros, setErros] = useState<Record<string, string>>({});
  const padrao = padraoDe(campanha.id);
  const alerta = alertaEtico(`${c.assunto} ${c.texto}`);
  const muda = <K extends keyof Campanha>(k: K, v: Campanha[K]) => setC((x) => ({ ...x, [k]: v }));

  async function salvar(e: FormEvent) {
    e.preventDefault();
    try {
      await aoGravar(await pedir('salvarCampanha', { campanha: c }));
    } catch (erro) {
      if (erro instanceof ErroBanco && erro.codigo === 'invalido') setErros(erro.campos);
      else throw erro;
    }
  }

  return (
    <form
      onSubmit={(e) => void salvar(e)}
      aria-label={campanha.id ? 'Editar campanha' : 'Nova campanha'}
      className="flex flex-col gap-3 rounded-2xl border border-primaria bg-superficie-elevada p-4"
    >
      <h2 className="m-0 text-base font-semibold">
        {campanha.id ? 'Editar campanha' : 'Nova campanha'}
      </h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <CampoTexto
          rotulo="Nome da campanha"
          value={c.nome}
          onChange={(e) => muda('nome', e.target.value)}
          {...(erros.nome ? { erro: erros.nome } : {})}
        />
        <CampoEscolha
          rotulo="Para quem"
          value={c.publico}
          onChange={(e) => muda('publico', e.target.value as Publico)}
          opcoes={Object.entries(PUBLICOS).map(([valor, p]) => ({ valor, rotulo: p.nome }))}
          ajuda={PUBLICOS[c.publico].descricao}
        />
      </div>
      <CampoTexto
        rotulo="Assunto do e-mail"
        value={c.assunto}
        onChange={(e) => muda('assunto', e.target.value)}
      />
      <CampoArea
        rotulo="Mensagem"
        value={c.texto}
        onChange={(e) => muda('texto', e.target.value)}
        ajuda="{nome} vira o primeiro nome do paciente e {profissional}, o seu nome. Não escreva nada clínico: outra pessoa pode ver a mensagem."
        rows={6}
        {...(erros.texto ? { erro: erros.texto } : {})}
      />
      {alerta && (
        <p role="alert" className="m-0 rounded-ui bg-aviso-fundo p-2 text-sm text-aviso">
          {alerta}
        </p>
      )}
      <div className="flex flex-col gap-1">
        <span className="text-xs font-semibold text-texto-suave">Como fica</span>
        <blockquote className="m-0 rounded-ui border-l-4 border-primaria bg-superficie px-3 py-2 text-sm whitespace-pre-line">
          {preencher(c.texto, exemplo, profissional)}
        </blockquote>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        {padrao && (
          <Botao
            variante="fantasma"
            onClick={() => setC({ ...c, assunto: padrao.assunto, texto: padrao.texto })}
          >
            Voltar ao texto sugerido
          </Botao>
        )}
        {campanha.id && (
          <Botao
            variante="perigo"
            onClick={() =>
              void pedir('apagarCampanha', { id: campanha.id }).then(() => aoGravar(''))
            }
          >
            Apagar campanha
          </Botao>
        )}
        <Botao onClick={aoFechar}>Cancelar</Botao>
        <Botao type="submit" variante="primaria">
          Salvar
        </Botao>
      </div>
    </form>
  );
}
