// Trazer os dados para o app: da versão antiga (minhaclinica.db) ou pacientes de exemplo.
// O arquivo antigo é lido no próprio aparelho e não é alterado.
import type { Previa } from '@psixia/legacy-import';
import { Botao, estiloBotao } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import { FileSpreadsheet, FileUp, Sparkles, UserPlus } from 'lucide-react';
import { type ChangeEvent, useId, useState } from 'react';
import { useSessao } from '../app/sessao';
import { pedir } from '../banco/cliente';
import type { ResumoImportacao } from '../banco/protocolo';
import { PACIENTES_EXEMPLO } from '../dados/exemplo';

/** Grava os pacientes inventados do banco de exemplo (somam-se aos que já existem). */
async function gravarExemplo() {
  await pedir('gravarExemplo', {
    pacientes: PACIENTES_EXEMPLO.map((p) => ({
      codigo: p.codigo,
      nome: p.nome,
      status: p.status,
      nascimento: p.nascimento,
      ...(p.celular ? { celular: p.celular } : {}),
      ...(p.email ? { email: p.email } : {}),
      sessoes: p.sessoes,
    })),
  });
}

/**
 * O que aparece em Pacientes quando ainda não há nenhum: o caminho mais comum (cadastrar) em
 * destaque, a planilha logo abaixo, e a versão antiga e o exemplo recolhidos, para quem nunca teve o
 * app antigo não achar que precisa dele (relatório de usabilidade com leigos, 05/11).
 */
export function PrimeirosPassos() {
  const { recarregar } = useSessao();
  const [ocupado, setOcupado] = useState(false);

  async function exemplo() {
    setOcupado(true);
    try {
      await gravarExemplo();
      await recarregar();
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section aria-label="Vamos começar" className="flex flex-col gap-4 px-4 py-6">
      <div className="flex flex-col gap-1">
        <h2 className="m-0 text-lg font-bold tracking-tight">Vamos começar</h2>
        <p className="m-0 text-sm text-texto-suave">
          Você ainda não tem pacientes. Cadastre o primeiro ou traga a sua lista.
        </p>
      </div>
      <div className="flex flex-col gap-2 sm:max-w-md">
        <Link to="/pacientes/novo" className={`${estiloBotao({ variante: 'primaria' })} h-11`}>
          <UserPlus size={18} aria-hidden />
          Cadastrar meu primeiro paciente
        </Link>
        <Link
          to="/configuracoes/planilhas"
          className={`${estiloBotao({ variante: 'secundaria' })} h-11`}
        >
          <FileSpreadsheet size={18} aria-hidden />
          Trazer pacientes de uma planilha do Excel
        </Link>
      </div>
      <details className="border-t border-borda pt-3 sm:max-w-md">
        <summary className="cursor-pointer text-sm text-primaria">
          Usava o Psixia no computador antigo? Trazer meus pacientes de lá
        </summary>
        <ImportarDados mostrarExemplo={false} className="pt-3" />
      </details>
      <div className="flex flex-col gap-1 border-t border-borda pt-3 sm:max-w-md">
        <Botao
          variante="fantasma"
          onClick={exemplo}
          disabled={ocupado}
          // No celular o texto quebra linha em vez de empurrar a tela para o lado.
          className="h-auto! min-h-10 max-w-full self-start py-2 text-left whitespace-normal!"
        >
          <Sparkles size={16} aria-hidden />
          {ocupado ? 'Carregando…' : 'Só para treinar: usar pacientes de exemplo (inventados)'}
        </Botao>
        <p className="m-0 text-xs text-texto-suave">
          Nomes inventados, só para conhecer o app. Para tirá-los, apague o banco em Configurações ›
          Banco de dados antes de cadastrar os seus pacientes.
        </p>
      </div>
    </section>
  );
}

export function ImportarDados({
  mostrarExemplo = true,
  className = 'px-4 py-6',
  rotulo = 'Importar da versão antiga',
  aoImportar,
}: {
  mostrarExemplo?: boolean;
  /** O texto do botão; em Configurações o card já se chama "Importar da versão antiga". */
  rotulo?: string;
  /** Depois de importar (para a tela atualizar as contagens). */
  aoImportar?: () => void;
  /** Espaçamento em volta; em Configurações o card já dá o seu. */
  className?: string;
}) {
  const { recarregar, ultimaImportacao: resumo, definirUltimaImportacao: setResumo } = useSessao();
  const idArquivo = useId();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string>();

  async function importar(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = '';
    if (!arquivo) return;
    setOcupado(true);
    setErro(undefined);
    setResumo(undefined);
    try {
      // Consultório que já tem pacientes (cadastrados aqui ou os de exemplo): avisa antes.
      const previa = await pedir('previaImportacao', { bytes: await arquivo.arrayBuffer() });
      if (previa.pacientesNoBanco > 0 && !previa.jaImportou && !window.confirm(avisoPrevia(previa)))
        return;
      const bytes = await arquivo.arrayBuffer();
      setResumo(await pedir('importarLegado', { bytes, nome: arquivo.name }, [bytes]));
      await recarregar();
      aoImportar?.();
    } catch (falha) {
      setErro((falha as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  async function exemplo() {
    setOcupado(true);
    try {
      await gravarExemplo();
      await recarregar();
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className={`flex flex-col gap-3 ${className}`}>
      <label
        htmlFor={idArquivo}
        className={`${estiloBotao({ variante: 'primaria' })} h-11 ${
          ocupado ? 'pointer-events-none opacity-50' : ''
        }`}
      >
        <FileUp size={18} aria-hidden />
        {ocupado ? 'Importando…' : rotulo}
      </label>
      <input
        id={idArquivo}
        type="file"
        accept=".db,.sqlite,.sqlite3,application/x-sqlite3,application/octet-stream"
        className="sr-only"
        onChange={importar}
        disabled={ocupado}
      />
      <p className="m-0 text-xs text-texto-suave">
        Escolha o <code>minhaclinica.db</code>. No Windows ele fica na pasta <code>data</code> do
        app antigo, dentro de <code>Documentos</code>. O arquivo antigo não é alterado.
      </p>
      {mostrarExemplo && (
        <Botao variante="secundaria" onClick={exemplo} disabled={ocupado}>
          <Sparkles size={16} aria-hidden />
          Usar pacientes de exemplo (inventados)
        </Botao>
      )}
      {erro && (
        <p role="alert" className="m-0 rounded-ui bg-perigo-fundo p-3 text-sm text-perigo">
          {erro}
        </p>
      )}
      {resumo && <ResultadoImportacao resumo={resumo} />}
    </section>
  );
}

/** A pergunta antes de importar num consultório que já tem pacientes. */
export function avisoPrevia(p: Previa): string {
  const iguais =
    p.codigosIguais || p.cpfsIguais
      ? ` Do arquivo, ${p.codigosIguais} têm o mesmo código e ${p.cpfsIguais} o mesmo CPF de quem já está aqui: quem tem o código repetido ganha um código novo, e os CPFs repetidos aparecem no fim para você conferir.`
      : ' Nenhum código nem CPF do arquivo é igual aos daqui.';
  return `Este consultório já tem ${p.pacientesNoBanco} paciente(s), e o arquivo tem ${p.pacientesNoArquivo}. Os do arquivo se somam aos daqui.${iguais}\n\nSe os daqui são os pacientes de exemplo ou de teste, cancele e apague o banco atual antes (Configurações › Banco de dados).\n\nImportar assim mesmo?`;
}

/** Resultado da importação: fica visível até ser fechado, inclusive depois que a lista aparece. */
export function ResultadoImportacao({
  resumo,
  aoFechar,
}: {
  resumo: ResumoImportacao;
  aoFechar?: () => void;
}) {
  return (
    <div role="status" className="flex flex-col gap-2">
      <p
        className={`m-0 rounded-ui p-3 text-sm ${
          resumo.ok ? 'bg-sucesso-fundo text-sucesso' : 'bg-perigo-fundo text-perigo'
        }`}
      >
        {resumo.jaImportado
          ? 'Este arquivo já tinha sido importado. Nada foi duplicado.'
          : resumo.ok
            ? `Importado: ${resumo.pacientes} pacientes e ${resumo.sessoes} sessões. Conferência OK, nada se perdeu.`
            : 'A importação terminou com diferenças na conferência. Veja o relatório abaixo.'}
      </p>
      {resumo.conferir && (
        <div className="rounded-ui bg-aviso-fundo p-3 text-sm text-aviso">
          <p className="m-0 font-semibold">Confira estes pacientes:</p>
          <ul className="m-0 mt-1 pl-5">
            {resumo.conferir.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </div>
      )}
      <details>
        <summary className="cursor-pointer text-sm text-texto-suave">
          Relatório de conferência
        </summary>
        <pre className="mt-2 overflow-x-auto rounded-ui bg-superficie p-3 text-xs whitespace-pre-wrap">
          {resumo.texto}
        </pre>
      </details>
      {aoFechar && (
        <Botao variante="fantasma" onClick={aoFechar} className="self-start">
          Fechar aviso
        </Botao>
      )}
    </div>
  );
}
