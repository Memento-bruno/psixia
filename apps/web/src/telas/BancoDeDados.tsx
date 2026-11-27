// Configurações › Banco de dados: tudo o que mexe no banco num lugar só (pedido do Bruno, 31/10):
// backup e restauração, importar da versão antiga, planilhas, o banco de exemplo e apagar o banco
// atual.
import { hojeLocal } from '@psixia/core';
import { Botao, CampoTexto } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import {
  ChevronRight,
  DatabaseZap,
  HardDriveDownload,
  History,
  type LucideIcon,
  Sheet,
  Sparkles,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { acessoDaConta, contaRecusada, depoisDeEntrar, recusarAcesso } from '../app/conta';
import { useSessao } from '../app/sessao';
import type { ApagadoDoBanco } from '../banco/apagarDados';
import { pedir } from '../banco/cliente';
import type { ResumoImportacao } from '../banco/protocolo';
import type { Acesso } from '../nuvem/conta';
import { FazerBackup, RestaurarBackup } from './Backup';
import { BotoesConta, nomePadraoDoAparelho } from './Conta';
import { CabecalhoInterno } from './comum';
import { ImportarDados, ResultadoImportacao } from './Importar';

export function TelaBancoDeDados() {
  const { definirSituacao, recarregar } = useSessao();
  const [dados, setDados] = useState<ApagadoDoBanco>();
  const contar = () => void pedir('contarDados', {}).then(setDados);
  useEffect(contar, []);
  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Configurações', link: { to: '/configuracoes' } }}
        titulo="Banco de dados"
        subtitulo={
          dados ? `${dados.pacientes} pacientes e ${dados.sessoes} sessões neste consultório` : ' '
        }
        info="O banco de dados guarda os pacientes, as sessões, o prontuário e as configurações. Ele fica cifrado neste aparelho e, com a sincronização, na sua conta Google ou Microsoft."
      />
      <div className="grid grid-cols-1 items-start gap-4 px-4 pt-4 pb-8 lg:px-6 xl:grid-cols-2">
        <Cartao icone={HardDriveDownload} titulo="Backup">
          <FazerBackup />
          <details className="mt-1">
            <summary className="cursor-pointer text-sm text-primaria">Restaurar um backup</summary>
            <div className="pt-3">
              <RestaurarBackup
                substitui
                aoRestaurar={(s) => {
                  definirSituacao(s);
                  void recarregar();
                  contar();
                }}
              />
            </div>
          </details>
        </Cartao>
        <Cartao icone={History} titulo="Importar da versão antiga">
          <ImportarDados
            mostrarExemplo={false}
            className=""
            rotulo="Escolher o arquivo minhaclinica.db"
            aoImportar={contar}
          />
        </Cartao>
        <Cartao icone={Sparkles} titulo="Banco de exemplo">
          <BancoDeExemplo dados={dados} aoCarregar={contar} />
        </Cartao>
        <Link
          to="/configuracoes/planilhas"
          className="group flex items-center gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4 text-texto no-underline transition-colors hover:border-primaria hover:bg-superficie"
        >
          <Selo icone={Sheet} />
          <span className="flex flex-1 flex-col gap-1">
            <span className="text-sm font-semibold">Planilhas</span>
            <span className="text-xs text-texto-suave">
              Exportar para o Excel e cadastrar pacientes de uma planilha
            </span>
          </span>
          <ChevronRight
            size={16}
            aria-hidden
            className="text-texto-fraco group-hover:text-primaria"
          />
        </Link>
      </div>
      {/* Separado de tudo, no fim da tela e em vermelho (relatório de usabilidade, item 12): o
          único botão daqui que não tem volta não fica ao lado do backup. */}
      <section aria-label="Zona de perigo" className="flex flex-col gap-2 px-4 pt-4 pb-8 lg:px-6">
        <h2 className="m-0 px-1 text-xs font-semibold tracking-wide text-perigo uppercase">
          Zona de perigo
        </h2>
        <ApagarBanco
          dados={dados}
          aoApagar={() => {
            void recarregar();
            contar();
          }}
        />
      </section>
    </>
  );
}

function Selo({ icone: Icone, perigo = false }: { icone: LucideIcon; perigo?: boolean }) {
  return (
    <span
      aria-hidden
      className={`flex size-9 shrink-0 items-center justify-center rounded-ui ${
        perigo ? 'bg-perigo-fundo text-perigo' : 'bg-info-fundo text-primaria'
      }`}
    >
      <Icone size={18} />
    </span>
  );
}

function Cartao({
  icone,
  titulo,
  perigo = false,
  children,
}: {
  icone: LucideIcon;
  titulo: string;
  perigo?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={titulo}
      className={`flex flex-col gap-3 rounded-2xl border bg-superficie-elevada p-4 ${
        perigo ? 'border-perigo/40' : 'border-borda'
      }`}
    >
      <h2 className="m-0 flex items-center gap-3 text-sm font-semibold">
        <Selo icone={icone} perigo={perigo} />
        {titulo}
      </h2>
      {children}
    </section>
  );
}

/** 100 pacientes inventados, no formato da versão antiga, entrando pela importação. */
function BancoDeExemplo({
  dados,
  aoCarregar,
}: {
  dados: ApagadoDoBanco | undefined;
  aoCarregar: () => void;
}) {
  const { recarregar } = useSessao();
  const [ocupado, setOcupado] = useState(false);
  const [resumo, setResumo] = useState<ResumoImportacao>();
  const [erro, setErro] = useState<string>();
  const temDados = (dados?.pacientes ?? 0) > 0;

  async function carregar() {
    setOcupado(true);
    setErro(undefined);
    setResumo(undefined);
    try {
      setResumo(await pedir('carregarExemplo', { hoje: hojeLocal() }));
      await recarregar();
      aoCarregar();
    } catch (falha) {
      setErro((falha as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <>
      <p className="m-0 text-xs text-texto-suave">
        Um consultório inventado com 100 pacientes, sessões até hoje, anamneses e históricos, para
        conhecer o app ou mostrar a alguém. Nenhum dado é de pessoa real: os e-mails são do domínio
        example.com e os celulares usam DDDs que não existem no Brasil.
      </p>
      {temDados && (
        <p className="m-0 rounded-ui bg-aviso-fundo p-3 text-xs text-aviso">
          Os pacientes de exemplo se somam aos {dados?.pacientes} que já estão aqui. Para ver só o
          exemplo, apague o banco atual antes (no fim desta tela).
        </p>
      )}
      <Botao
        variante="secundaria"
        className="w-fit"
        disabled={ocupado}
        onClick={() => void carregar()}
      >
        <Sparkles size={16} aria-hidden />
        {ocupado ? 'Carregando o exemplo…' : 'Carregar banco de exemplo'}
      </Botao>
      {erro && (
        <p role="alert" className="m-0 rounded-ui bg-perigo-fundo p-3 text-sm text-perigo">
          {erro}
        </p>
      )}
      {resumo && <ResultadoImportacao resumo={resumo} aoFechar={() => setResumo(undefined)} />}
    </>
  );
}

const PALAVRA = 'APAGAR';

/**
 * Apagar o banco atual: pede o backup antes, explica o que acontece com a nuvem, e só apaga com a
 * caixa marcada e a palavra APAGAR digitada.
 */
function ApagarBanco({
  dados,
  aoApagar,
}: {
  dados: ApagadoDoBanco | undefined;
  aoApagar: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [entendi, setEntendi] = useState(false);
  const [palavra, setPalavra] = useState('');
  const [entrar, setEntrar] = useState(false);
  const [apagando, setApagando] = useState(false);
  const [erro, setErro] = useState<string>();
  const [apagado, setApagado] = useState<ApagadoDoBanco>();
  // Trava dos 5 anos (Res. CFP 01/2009): quantos pacientes ainda estão no prazo de guarda.
  const [protegidos, setProtegidos] = useState<number>();
  const [guardaOk, setGuardaOk] = useState(false);
  useEffect(() => {
    if (aberto) void pedir('contarProtegidos', {}).then(setProtegidos);
    else setGuardaOk(false);
  }, [aberto]);
  const pronto =
    entendi &&
    palavra.trim().toUpperCase() === PALAVRA &&
    !apagando &&
    protegidos !== undefined &&
    (protegidos === 0 || guardaOk);
  /** Segundo passo: depois da caixa e da palavra, uma última pergunta com o número de pacientes. */
  const [ultimoPasso, setUltimoPasso] = useState(false);

  async function apagar(acesso: Acesso) {
    setApagando(true);
    setErro(undefined);
    try {
      const r = await pedir('apagarDados', {
        provedor: acesso.provedor,
        token: acesso.token,
        nome: nomePadraoDoAparelho(),
      });
      await depoisDeEntrar(acesso);
      setApagado(r);
      setAberto(false);
      setEntendi(false);
      setPalavra('');
      setEntrar(false);
      setUltimoPasso(false);
      aoApagar();
    } catch (falha) {
      if (contaRecusada(falha)) await recusarAcesso(acesso);
      setErro((falha as Error).message);
    } finally {
      setApagando(false);
    }
  }

  /** Usa o acesso à conta que já existe; sem ele (sem internet, ou vencido), pede para entrar. */
  async function comecar() {
    const acesso = await acessoDaConta();
    if (acesso) await apagar(acesso);
    else setEntrar(true);
  }

  return (
    <Cartao icone={DatabaseZap} titulo="Apagar o banco atual" perigo>
      <p className="m-0 text-xs text-texto-suave">
        Remove todos os pacientes
        {dados ? ` (${dados.pacientes}, com ${dados.sessoes} sessões)` : ''}, o prontuário, os
        documentos emitidos e a lixeira. Ficam as configurações: dados profissionais, modelos,
        formulários, convênios, identidade e campanhas. Use para recomeçar ou para trocar o banco de
        exemplo pelo seu.
      </p>
      {apagado && (
        <p role="status" className="m-0 rounded-ui bg-sucesso-fundo p-3 text-sm text-sucesso">
          Banco apagado: {apagado.pacientes} pacientes e {apagado.sessoes} sessões removidos.
        </p>
      )}
      {!aberto ? (
        <Botao
          variante="perigo"
          className="w-fit"
          disabled={dados?.pacientes === 0}
          onClick={() => {
            setApagado(undefined);
            setAberto(true);
          }}
        >
          Apagar o banco atual…
        </Botao>
      ) : (
        <div className="flex flex-col gap-3 rounded-ui border border-perigo/40 p-3">
          <div className="flex flex-col gap-2">
            <p className="m-0 text-sm font-semibold">1. Faça um backup antes</p>
            <p className="m-0 text-xs text-texto-suave">
              Depois de apagar, só um backup traz os dados de volta. Não há lixeira para isso.
            </p>
            <FazerBackup />
          </div>
          <div className="flex flex-col gap-2">
            <p className="m-0 text-sm font-semibold">2. O que acontece com a nuvem</p>
            <p className="m-0 text-xs text-texto-suave">
              A cópia cifrada na sua conta Google ou Microsoft também é trocada pelo consultório
              vazio. Os outros aparelhos que entram nesta conta (celular, outro computador) ficam
              vazios na próxima sincronização. Os arquivos de backup que você já baixou não são
              apagados e continuam podendo ser restaurados aqui mesmo, em Backup.
            </p>
          </div>
          {!!protegidos && (
            <div className="flex flex-col gap-2">
              <p className="m-0 text-sm font-semibold">3. Prazo de guarda do prontuário</p>
              <p className="m-0 text-xs text-texto-suave">
                {protegidos} {protegidos === 1 ? 'paciente tem' : 'pacientes têm'} registro com
                menos de 5 anos desde o último atendimento. A Resolução CFP 01/2009 pede que o
                prontuário fique guardado por esse prazo. Se for o banco de exemplo, pode apagar.
              </p>
              <label className="flex gap-2 rounded-ui bg-perigo-fundo p-3 text-sm text-perigo">
                <input
                  type="checkbox"
                  checked={guardaOk}
                  onChange={(e) => {
                    setGuardaOk(e.target.checked);
                    setUltimoPasso(false);
                  }}
                />
                <span>
                  Sei do prazo de guarda e tenho um backup (ou são dados de exemplo): apagar mesmo
                  assim.
                </span>
              </label>
            </div>
          )}
          <label className="flex gap-2 rounded-ui bg-perigo-fundo p-3 text-sm text-perigo">
            <input
              type="checkbox"
              checked={entendi}
              onChange={(e) => {
                setEntendi(e.target.checked);
                setUltimoPasso(false);
              }}
            />
            <span>
              Entendi: os pacientes somem deste e de todos os aparelhos da conta, e só voltam por um
              backup.
            </span>
          </label>
          <CampoTexto
            rotulo={`Para confirmar, digite ${PALAVRA}`}
            value={palavra}
            autoComplete="off"
            onChange={(e) => {
              setPalavra(e.target.value);
              setUltimoPasso(false);
            }}
          />
          {ultimoPasso && !entrar ? (
            <div
              role="alertdialog"
              aria-label="Última confirmação"
              className="flex flex-col gap-3 rounded-ui border-2 border-perigo bg-superficie-elevada p-3"
            >
              <p className="m-0 text-sm font-semibold text-perigo">
                Última confirmação: apagar agora
                {dados ? ` ${dados.pacientes} pacientes e ${dados.sessoes} sessões` : ' o banco'}{' '}
                deste e de todos os aparelhos da conta?
              </p>
              <p className="m-0 text-xs text-texto-suave">Isso não pode ser desfeito.</p>
              <div className="flex flex-wrap gap-2">
                <Botao variante="perigo" disabled={apagando} onClick={() => void comecar()}>
                  {apagando ? 'Apagando…' : 'Sim, apagar tudo'}
                </Botao>
                <Botao
                  variante="secundaria"
                  disabled={apagando}
                  onClick={() => setUltimoPasso(false)}
                >
                  Não, voltar
                </Botao>
              </div>
            </div>
          ) : entrar ? (
            <>
              <p className="m-0 text-sm text-texto-suave">
                Entre na conta deste consultório para trocar a cópia da nuvem:
              </p>
              <BotoesConta ocupado={!pronto} aoAcesso={(a) => void apagar(a)} />
            </>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Botao variante="perigo" disabled={!pronto} onClick={() => setUltimoPasso(true)}>
                Apagar definitivamente
              </Botao>
              <Botao
                variante="fantasma"
                disabled={apagando}
                onClick={() => {
                  setAberto(false);
                  setEntendi(false);
                  setPalavra('');
                  setUltimoPasso(false);
                  setErro(undefined);
                }}
              >
                Cancelar
              </Botao>
            </div>
          )}
        </div>
      )}
      {erro && (
        <p role="alert" className="m-0 rounded-ui bg-perigo-fundo p-3 text-sm text-perigo">
          {erro}
        </p>
      )}
    </Cartao>
  );
}
