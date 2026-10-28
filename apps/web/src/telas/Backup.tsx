// Backup em arquivo: fazer (Mais) e restaurar (Mais, ou na primeira abertura de um aparelho novo).
// O arquivo vai cifrado; só abre com a senha que valia quando ele foi feito.
import { dataBr } from '@psieasy/core';
import { Botao, CampoTexto } from '@psieasy/ui';
import { Download, Upload } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { ErroBanco, pedir } from '../banco/cliente';
import type { Situacao } from '../banco/protocolo';
import { entregar } from '../documentos/emitir';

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
      <Botao variante="primaria" disabled={fazendo} onClick={() => void fazer()} className="w-fit">
        <Download size={16} aria-hidden />
        {fazendo ? 'Fazendo o backup…' : 'Fazer backup agora'}
      </Botao>
      <p className="m-0 text-xs text-texto-suave">
        Guarde o arquivo fora deste aparelho (pendrive, e-mail para você mesmo ou nuvem). Ele vai
        cifrado e só abre com a sua senha atual.
      </p>
      {erro && (
        <p className="m-0 text-sm text-perigo" role="alert">
          {erro}
        </p>
      )}
    </div>
  );
}

/**
 * Escolher o arquivo, ver de quando é, digitar a senha daquele dia e restaurar.
 * `substitui`: há dados no aparelho que serão trocados pelos do backup (pede confirmação).
 */
export function RestaurarBackup({
  substitui,
  aoRestaurar,
}: {
  substitui: boolean;
  aoRestaurar: (s: Situacao) => void;
}) {
  const [arquivo, setArquivo] = useState<{ bytes: ArrayBuffer; criadoEm: string }>();
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<string>();
  const [restaurando, setRestaurando] = useState(false);
  const [restaurado, setRestaurado] = useState(false);

  async function escolher(f: File | undefined) {
    setErro(undefined);
    setArquivo(undefined);
    if (!f) return;
    const bytes = await f.arrayBuffer();
    try {
      const { criadoEm } = await pedir('lerBackup', { bytes: bytes.slice(0) });
      setArquivo({ bytes, criadoEm });
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  async function restaurar(e: FormEvent) {
    e.preventDefault();
    if (!arquivo) return;
    if (
      substitui &&
      !window.confirm(
        `Trocar TODOS os dados deste aparelho pelos do backup de ${quando(arquivo.criadoEm)}? O que foi feito depois dele se perde.`,
      )
    )
      return;
    setRestaurando(true);
    setErro(undefined);
    try {
      // Copia: o worker fica com os bytes, e a tela pode tentar de novo se a senha estiver errada.
      const bytes = arquivo.bytes.slice(0);
      const situacao = await pedir('restaurarBackup', { bytes, senha }, [bytes]);
      setRestaurado(true);
      setArquivo(undefined);
      setSenha('');
      setRestaurando(false);
      aoRestaurar(situacao);
      void navigator.storage?.persist?.();
    } catch (falha) {
      setErro(
        falha instanceof ErroBanco && falha.codigo === 'senha_errada'
          ? 'Senha errada. Use a senha de quando o backup foi feito.'
          : (falha as Error).message,
      );
      setRestaurando(false);
    }
  }

  return (
    <form onSubmit={(e) => void restaurar(e)} className="flex flex-col gap-3">
      <label className="inline-flex h-10 w-fit cursor-pointer items-center gap-1.5 rounded-ui bg-superficie px-3.5 text-sm font-medium hover:bg-borda">
        <Upload size={16} aria-hidden />
        Escolher o arquivo do backup
        <input
          type="file"
          // Aceita também os backups de antes do nome Psixia (.psieasy).
          accept=".psixia,.psieasy"
          className="sr-only"
          aria-label="Escolher o arquivo do backup"
          onChange={(e) => void escolher(e.target.files?.[0])}
        />
      </label>
      {arquivo && (
        <>
          <p className="m-0 text-sm">Backup de {quando(arquivo.criadoEm)}.</p>
          <CampoTexto
            rotulo="Senha de quando o backup foi feito"
            type="password"
            autoComplete="current-password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
          />
          <Botao
            type="submit"
            variante={substitui ? 'perigo' : 'primaria'}
            disabled={!senha || restaurando}
            className="w-fit"
          >
            {restaurando ? 'Restaurando…' : 'Restaurar este backup'}
          </Botao>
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
    </form>
  );
}
