// Trazer os dados para o app: da versão antiga (minhaclinica.db) ou pacientes de exemplo.
// O arquivo antigo é lido no próprio aparelho e não é alterado.
import type { Previa } from '@psixia/legacy-import';
import { Botao, estiloBotao } from '@psixia/ui';
import { FileUp, Sparkles } from 'lucide-react';
import { type ChangeEvent, useId, useState } from 'react';
import { useSessao } from '../app/sessao';
import { pedir } from '../banco/cliente';
import type { ResumoImportacao } from '../banco/protocolo';
import { PACIENTES_EXEMPLO } from '../dados/exemplo';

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
