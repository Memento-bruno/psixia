// Backup em arquivo: fazer (Configurações) e restaurar (Configurações, ou na primeira abertura de
// um aparelho novo). O arquivo vai cifrado e, desde 28/10 (ADR 0018), abre entrando na mesma conta
// Google ou Microsoft; os de antes abrem com a senha de quando foram feitos.
import { dataBr } from '@psixia/core';
import { Botao, CampoTexto, estiloBotao, Info } from '@psixia/ui';
import { Download, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { acessoDaConta, contaRecusada, depoisDeEntrar, recusarAcesso } from '../app/conta';
import { ErroBanco, pedir } from '../banco/cliente';
import type { Provedor, Situacao } from '../banco/protocolo';
import { entregar } from '../documentos/emitir';
import type { Acesso } from '../nuvem/conta';
import { BotoesConta, NOME_CONTA, nomePadraoDoAparelho } from './Conta';

const DIAS_PARA_LEMBRAR = 7;

/** `2026-10-21T17:30:00Z` → `21/10/2026 às 14:30` (no relógio do aparelho). */
function quando(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  const data = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  return `${dataBr(data)} às ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function FazerBackup() {
  const [ultimo, setUltimo] = useState<string | null>();
  const [fazendo, setFazendo] = useState(false);
  const [erro, setErro] = useState<string>();

  useEffect(() => {
    pedir('ultimoBackup', {}).then(setUltimo);
  }, []);

  async function fazer() {
    setFazendo(true);
    setErro(undefined);
    try {
      const { bytes, criadoEm } = await pedir('exportarBackup', {});
      const nome = `Psixia backup ${quando(criadoEm).replace(/\//g, '-').replace(' às ', ' ').replace(':', 'h')}.psixia`;
      await entregar(new File([bytes], nome, { type: 'application/octet-stream' }));
      setUltimo(criadoEm);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setFazendo(false);
    }
  }

  const atrasado =
    ultimo === null ||
    (ultimo !== undefined && Date.now() - Date.parse(ultimo) > DIAS_PARA_LEMBRAR * 86_400_000);
  return (
    <div className="flex flex-col gap-2">
      <p
        className={`m-0 text-xs ${atrasado ? 'rounded-ui bg-aviso-fundo p-3 text-aviso' : 'text-texto-suave'}`}
      >
        {ultimo === undefined
          ? ' '
          : ultimo === null
            ? 'Nenhum backup feito ainda. Se este aparelho quebrar ou o navegador apagar os dados, tudo se perde.'
            : `Último backup: ${quando(ultimo)}.${atrasado ? ' Faça um novo.' : ''}`}
      </p>
      <div className="flex items-center gap-2">
        <Botao
          variante="primaria"
          disabled={fazendo}
          onClick={() => void fazer()}
          className="w-fit"
        >
          <Download size={16} aria-hidden />
          {fazendo ? 'Fazendo o backup…' : 'Fazer backup agora'}
        </Botao>
        <Info rotulo="Onde guardar o backup">
          Guarde o arquivo fora deste aparelho (pendrive ou e-mail para você mesmo). Ele vai cifrado
          e só abre entrando na sua conta.
        </Info>
      </div>
      {erro && (
        <p className="m-0 text-sm text-perigo" role="alert">
          {erro}
        </p>
      )}
    </div>
  );
}

/**
 * Escolher o arquivo, ver de quando é e restaurar entrando na conta (o backup de antes de 28/10
 * pede também a senha daquele dia). Restaurar troca os dados de todos os aparelhos da conta: o
 * consultório recomeça a partir do backup. `substitui`: há dados neste aparelho (Configurações).
 */
export function RestaurarBackup({
  substitui,
  aoRestaurar,
}: {
  substitui: boolean;
  aoRestaurar: (s: Situacao) => void;
}) {
  const [arquivo, setArquivo] = useState<{
    bytes: ArrayBuffer;
    criadoEm: string;
    pelaConta: Provedor | null;
  }>();
  const [senha, setSenha] = useState('');
  const [confirmado, setConfirmado] = useState(false);
  const [entrar, setEntrar] = useState(false);
  const [erro, setErro] = useState<string>();
  const [restaurando, setRestaurando] = useState(false);
  const [restaurado, setRestaurado] = useState(false);

  async function escolher(f: File | undefined) {
    setErro(undefined);
    setArquivo(undefined);
    setEntrar(false);
    if (!f) return;
    const bytes = await f.arrayBuffer();
    try {
      setArquivo({ bytes, ...(await pedir('lerBackup', { bytes: bytes.slice(0) })) });
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  async function restaurar(acesso: Acesso) {
    if (!arquivo) return;
    setRestaurando(true);
    setErro(undefined);
    try {
      // Copia: o worker fica com os bytes, e a tela pode tentar de novo se a senha estiver errada.
      const bytes = arquivo.bytes.slice(0);
      const situacao = await pedir(
        'restaurarBackup',
        {
          bytes,
          provedor: acesso.provedor,
          token: acesso.token,
          nome: nomePadraoDoAparelho(),
          ...(arquivo.pelaConta ? {} : { senha }),
        },
        [bytes],
      );
      await depoisDeEntrar(acesso);
      setRestaurado(true);
      setArquivo(undefined);
      setSenha('');
      setRestaurando(false);
      aoRestaurar(situacao);
      void navigator.storage?.persist?.();
    } catch (falha) {
      if (contaRecusada(falha)) await recusarAcesso(acesso);
      setErro(
        falha instanceof ErroBanco && falha.codigo === 'senha_errada'
          ? 'Senha errada. Use a senha de quando o backup foi feito.'
          : (falha as Error).message,
      );
      setRestaurando(false);
    }
  }

  /** No app aberto, usa o acesso que já existe; sem ele (ou num aparelho novo), pede o login. */
  async function comecar() {
    const acesso = substitui ? await acessoDaConta() : null;
    if (acesso && (!arquivo?.pelaConta || arquivo.pelaConta === acesso.provedor)) {
      await restaurar(acesso);
    } else setEntrar(true);
  }

  const pronto = arquivo && (arquivo.pelaConta || senha) && confirmado && !restaurando;
  return (
    <div className="flex flex-col gap-3">
      <label className={`${estiloBotao()} w-fit`}>
        <Upload size={16} aria-hidden />
        Escolher o arquivo do backup
        <input
          type="file"
          // Aceita também os backups de antes de 01/11 (.psieasy, nome antigo).
          accept=".psixia,.solaf,.psieasy"
          className="sr-only"
          aria-label="Escolher o arquivo do backup"
          onChange={(e) => void escolher(e.target.files?.[0])}
        />
      </label>
      {arquivo && (
        <>
          <p className="m-0 text-sm">
            Backup de {quando(arquivo.criadoEm)}
            {arquivo.pelaConta ? `, da conta ${NOME_CONTA[arquivo.pelaConta]}` : ''}.
          </p>
          {!arquivo.pelaConta && (
            <CampoTexto
              rotulo="Senha de quando o backup foi feito"
              type="password"
              autoComplete="current-password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
            />
          )}
          <label className="flex gap-2 rounded-ui bg-aviso-fundo p-3 text-sm text-aviso">
            <input
              type="checkbox"
              checked={confirmado}
              onChange={(e) => setConfirmado(e.target.checked)}
            />
            <span>
              Entendi: os dados {substitui ? 'deste e ' : ''}de todos os aparelhos que entram nesta
              conta voltam a ser os do backup. O que foi feito depois dele se perde.
            </span>
          </label>
          {entrar ? (
            <>
              <p className="m-0 text-sm text-texto-suave">
                Entre na conta onde os dados vão ficar
                {arquivo.pelaConta ? ` (a ${NOME_CONTA[arquivo.pelaConta]} do backup)` : ''}:
              </p>
              <BotoesConta
                provedores={arquivo.pelaConta ? [arquivo.pelaConta] : ['google', 'microsoft']}
                ocupado={!pronto}
                aoAcesso={(a) => void restaurar(a)}
              />
            </>
          ) : (
            <Botao
              variante={substitui ? 'perigo' : 'primaria'}
              disabled={!pronto}
              className="w-fit"
              onClick={() => void comecar()}
            >
              {restaurando ? 'Restaurando…' : 'Restaurar este backup'}
            </Botao>
          )}
        </>
      )}
      {restaurado && (
        <p className="m-0 text-sm text-sucesso" role="status">
          Backup restaurado.
        </p>
      )}
      {erro && (
        <p className="m-0 text-sm text-perigo" role="alert">
          {erro}
        </p>
      )}
    </div>
  );
}
