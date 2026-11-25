// Configurações › Prontuário e LGPD (grupo G, 06/11): a guarda de 5 anos e os pedidos de exclusão,
// o kit LGPD (aviso de privacidade e registro das operações de tratamento, gerados pelo que o app
// faz) e o destino dos arquivos (Código de Ética, art. 15), com a carta para a colega.
import { dataBr } from '@psixia/core';
import { Botao, CampoTexto, Etiqueta } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import {
  Copy,
  FileDown,
  FileText,
  HeartHandshake,
  type LucideIcon,
  ShieldCheck,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import {
  avisoDePrivacidade,
  cartaDestino,
  type Psicologa,
  paraTexto,
  registroDeOperacoes,
  type SecaoTexto,
  type UsoDoApp,
} from '../app/conformidade';
import { pedir } from '../banco/cliente';
import type { DestinoArquivos, LembretePedido } from '../banco/conformidade';
import type { DadosProfissional } from '../banco/profissional';
import { TRATAMENTO_PADRAO, type Tratamento } from '../banco/tratamento';
import { documentoSemPaciente } from '../documentos/conformidade';
import { entregar, FaltaProfissional } from '../documentos/emitir';
import { NOME_CONTA } from './Conta';
import { CabecalhoInterno, Carregando } from './comum';

function Cartao({
  icone: Icone,
  titulo,
  children,
}: {
  icone: LucideIcon;
  titulo: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={titulo}
      className="flex min-w-0 flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4"
    >
      <h2 className="m-0 flex items-center gap-3 text-sm font-semibold">
        <span
          aria-hidden
          className="flex size-9 shrink-0 items-center justify-center rounded-ui bg-info-fundo text-primaria"
        >
          <Icone size={18} />
        </span>
        {titulo}
      </h2>
      {children}
    </section>
  );
}

const psicologa = (p: DadosProfissional | null, t: Tratamento): Psicologa => ({
  genero: t.genero,
  titulo: t.titulo,
  nome: p?.nome || 'Seu nome',
  crp: p?.crp || '00/000000',
  email: p?.email ?? null,
  telefone: p?.telefone ?? null,
  cidade: p?.cidade ?? null,
  uf: p?.uf ?? null,
});

export function TelaLgpd() {
  const [prof, setProf] = useState<DadosProfissional | null>();
  const [trat, setTrat] = useState<Tratamento>(TRATAMENTO_PADRAO);
  const [uso, setUso] = useState<UsoDoApp>();
  const [conta, setConta] = useState<string | null>(null);
  useEffect(() => {
    void pedir('obterProfissional', {}).then(setProf);
    void pedir('obterTratamento', {}).then(setTrat);
    void Promise.all([
      pedir('modoDeEntrada', {}),
      pedir('obterAgendasExternas', {}),
      pedir('obterCampanhas', {}),
      pedir('obterAgendaPublica', {}),
    ]).then(([modo, agendas, campanhas, publica]) => {
      const provedor = modo?.modo === 'conta' ? modo.provedor : null;
      setConta(provedor ? NOME_CONTA[provedor] : null);
      setUso({
        nuvem: provedor,
        agendaGoogle: agendas.some((a) => a.provedor === 'google' && a.sessoes),
        agendaOutlook: agendas.some((a) => a.provedor === 'microsoft' && a.sessoes),
        whatsappApi: !!campanhas.whatsappApi,
        agendaPublica: publica ? { guardaMeses: publica.guardaMeses } : null,
      });
    });
  }, []);

  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Configurações', link: { to: '/configuracoes' } }}
        titulo="Prontuário e LGPD"
        info="O que o Conselho Federal de Psicologia e a Lei Geral de Proteção de Dados pedem, num lugar só. Os textos são modelos: revise antes de usar. Isto não substitui orientação jurídica."
      />
      {prof === undefined || !uso ? (
        <Carregando />
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 px-4 pt-4 pb-8 lg:px-6 xl:grid-cols-2">
          <Guarda />
          <Destino
            psicologa={psicologa(prof, trat)}
            conta={conta}
            incompleto={!prof?.nome || !prof.crp}
          />
          <ModeloTexto
            icone={FileText}
            titulo="Aviso de privacidade para pacientes"
            sobre="Entregue no início do atendimento (junto do contrato, por exemplo). Diz quem cuida dos dados, para quê, por quanto tempo e quais são os direitos do paciente."
            secoes={avisoDePrivacidade(psicologa(prof, trat))}
          />
          <ModeloTexto
            icone={FileText}
            titulo="Registro das operações de tratamento"
            sobre="O registro que a LGPD pede (art. 37), montado a partir do que está ligado no seu Psixia: nuvem, agenda e WhatsApp. Guarde com seus documentos e atualize quando ligar ou desligar algo."
            secoes={registroDeOperacoes(psicologa(prof, trat), uso)}
          />
        </div>
      )}
    </>
  );
}

function Guarda() {
  const [protegidos, setProtegidos] = useState<number>();
  const [pedidos, setPedidos] = useState<LembretePedido[]>();
  useEffect(() => {
    void pedir('contarProtegidos', {}).then(setProtegidos);
    void pedir('listarPedidosExclusao', {}).then(setPedidos);
  }, []);
  return (
    <Cartao icone={ShieldCheck} titulo="Guarda do prontuário">
      <p className="m-0 text-sm text-texto-suave">
        A Resolução CFP 01/2009 pede a guarda do prontuário por no mínimo 5 anos desde o último
        atendimento. O Psixia avisa antes de apagar o que ainda está no prazo
        {protegidos !== undefined
          ? `: hoje, ${protegidos} ${protegidos === 1 ? 'paciente' : 'pacientes'}.`
          : '.'}
      </p>
      <h3 className="m-0 text-xs font-semibold tracking-wide text-texto-suave uppercase">
        Pedidos de exclusão
      </h3>
      {pedidos === undefined ? null : pedidos.length === 0 ? (
        <p className="m-0 text-sm text-texto-suave">
          Nenhum. Quando um paciente pedir, registre na ficha dele, em Prontuário.
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Pedidos de exclusão">
          {pedidos.map((p) => (
            <li key={p.pacienteId} className="flex flex-wrap items-center gap-2 text-sm">
              <Link
                to="/pacientes/$id"
                params={{ id: p.pacienteId }}
                search={{ secao: 'prontuario' }}
                className="font-semibold text-primaria no-underline"
              >
                {p.nome}
              </Link>
              <span className="text-xs text-texto-suave tabular-nums">
                pedido em {dataBr(p.pedidoEm)}; apagar a partir de {dataBr(p.aPartirDe)}
              </span>
              {p.liberado && <Etiqueta tom="aviso">Já pode apagar</Etiqueta>}
            </li>
          ))}
        </ul>
      )}
    </Cartao>
  );
}

function useCopiar() {
  const [copiado, setCopiado] = useState(false);
  return {
    copiado,
    copiar: async (texto: string) => {
      try {
        await navigator.clipboard.writeText(texto);
        setCopiado(true);
        setTimeout(() => setCopiado(false), 2000);
      } catch {
        // Sem permissão: o texto está à mostra para copiar à mão.
      }
    },
  };
}

function useBaixar() {
  const [estado, setEstado] = useState<{ gerando?: true; erro?: string; semProfissional?: true }>(
    {},
  );
  return {
    estado,
    baixar: async (fazer: () => Promise<File>) => {
      setEstado({ gerando: true });
      try {
        await entregar(await fazer());
        setEstado({});
      } catch (e) {
        setEstado({
          erro: (e as Error).message,
          ...(e instanceof FaltaProfissional ? { semProfissional: true as const } : {}),
        });
      }
    },
  };
}

function ErroPdf({ estado }: { estado: { erro?: string; semProfissional?: true } }) {
  if (!estado.erro) return null;
  return (
    <p role="alert" className="m-0 rounded-ui bg-perigo-fundo p-3 text-sm text-perigo">
      {estado.erro}{' '}
      {estado.semProfissional && (
        <Link to="/configuracoes/profissional" className="font-semibold text-perigo">
          Abrir Dados profissionais
        </Link>
      )}
    </p>
  );
}

function ModeloTexto({
  icone,
  titulo,
  sobre,
  secoes,
}: {
  icone: LucideIcon;
  titulo: string;
  sobre: string;
  secoes: SecaoTexto[];
}) {
  const { copiado, copiar } = useCopiar();
  const { estado, baixar } = useBaixar();
  return (
    <Cartao icone={icone} titulo={titulo}>
      <p className="m-0 text-sm text-texto-suave">{sobre}</p>
      <details className="rounded-ui bg-superficie px-3 py-2">
        <summary className="cursor-pointer text-sm font-medium text-primaria">Ver o texto</summary>
        <div className="flex flex-col gap-3 pt-2">
          {secoes.map((s) => (
            <div key={s.titulo} className="flex flex-col gap-1">
              <h3 className="m-0 text-sm font-semibold">{s.titulo}</h3>
              {s.itens.map((i) => (
                <p key={i.pergunta} className="m-0 text-sm break-words">
                  <strong className="font-medium">{i.pergunta}:</strong> {i.resposta}
                </p>
              ))}
            </div>
          ))}
        </div>
      </details>
      <div className="flex flex-wrap gap-2">
        <Botao
          variante="suave"
          disabled={estado.gerando}
          onClick={() =>
            void baixar(() =>
              documentoSemPaciente(titulo, 'Modelo gerado pelo Psixia', () => secoes),
            )
          }
        >
          <FileDown size={16} aria-hidden />
          {estado.gerando ? 'Gerando…' : 'Baixar PDF'}
        </Botao>
        <Botao onClick={() => void copiar(paraTexto(titulo, secoes))}>
          <Copy size={16} aria-hidden />
          {copiado ? 'Copiado' : 'Copiar texto'}
        </Botao>
      </div>
      <ErroPdf estado={estado} />
    </Cartao>
  );
}

const DESTINO_VAZIO: DestinoArquivos = { nome: '', crp: '', telefone: '', email: '' };

function Destino({
  psicologa: p,
  conta,
  incompleto,
}: {
  psicologa: Psicologa;
  conta: string | null;
  incompleto: boolean;
}) {
  const [d, setD] = useState<DestinoArquivos>();
  const [salvo, setSalvo] = useState<DestinoArquivos | null>(null);
  const [erro, setErro] = useState<string>();
  const [ok, setOk] = useState(false);
  const { estado, baixar } = useBaixar();
  useEffect(() => {
    void pedir('obterConfigConformidade', {}).then((c) => {
      setSalvo(c.destino);
      setD(c.destino ?? DESTINO_VAZIO);
    });
  }, []);
  if (!d) return null;
  const mudar = (k: keyof DestinoArquivos) => (e: { target: { value: string } }) => {
    setD({ ...d, [k]: e.target.value });
    setOk(false);
  };

  async function salvar() {
    if (!d) return;
    setErro(undefined);
    try {
      const vaziaTudo = !d.nome.trim() && !d.crp.trim();
      await pedir('salvarDestino', { destino: vaziaTudo ? null : d });
      const c = await pedir('obterConfigConformidade', {});
      setSalvo(c.destino);
      setOk(true);
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  return (
    <Cartao icone={HeartHandshake} titulo="Destino dos arquivos">
      <p className="m-0 text-sm text-texto-suave">
        O Código de Ética (art. 15) pede que você indique uma colega psicóloga para cuidar dos
        prontuários se você interromper o trabalho. O Psixia gera a carta para ela; imprima, assine
        e guarde num envelope lacrado com seus documentos.
      </p>
      <p className="m-0 rounded-ui bg-aviso-fundo p-3 text-xs text-aviso">
        Os dados abrem só pela sua conta {conta ?? 'Google ou Microsoft'}, e os backups também só
        abrem com ela. Não existe chave reserva nem cópia num servidor do Psixia. Para a colega
        conseguir acessar, quem cuidar das suas coisas precisa chegar à sua conta (por exemplo, pelo
        Gerenciador de contas inativas do Google) e aos backups.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <CampoTexto rotulo="Nome da colega" value={d.nome} onChange={mudar('nome')} />
        <CampoTexto
          rotulo="CRP da colega"
          value={d.crp}
          onChange={mudar('crp')}
          placeholder="06/123456"
        />
        <CampoTexto
          rotulo="Telefone da colega"
          type="tel"
          value={d.telefone ?? ''}
          onChange={mudar('telefone')}
        />
        <CampoTexto
          rotulo="E-mail da colega"
          type="email"
          value={d.email ?? ''}
          onChange={mudar('email')}
        />
      </div>
      {erro && (
        <p role="alert" className="m-0 text-sm text-perigo">
          {erro}
        </p>
      )}
      {ok && (
        <p role="status" className="m-0 text-sm text-sucesso">
          Destino salvo.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Botao variante="primaria" onClick={() => void salvar()}>
          Salvar destino
        </Botao>
        <Botao
          variante="suave"
          disabled={!salvo || estado.gerando || incompleto}
          title={incompleto ? 'Preencha seu nome e CRP em Dados profissionais' : undefined}
          onClick={() =>
            salvo &&
            void baixar(() =>
              documentoSemPaciente(
                'Carta sobre o destino dos arquivos',
                `Para ${salvo.nome}, CRP ${salvo.crp}`,
                () => cartaDestino(p, salvo, conta),
              ),
            )
          }
        >
          <FileDown size={16} aria-hidden />
          {estado.gerando ? 'Gerando…' : 'Gerar carta para a colega'}
        </Botao>
      </div>
      <ErroPdf estado={estado} />
    </Cartao>
  );
}
