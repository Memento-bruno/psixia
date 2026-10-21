// Registrar e editar uma sessão. Presença e pagamento começam em branco: no app antigo a sessão
// nascia como "Faltou" e "Não paga", e esquecer de mudar virava falta e dívida que não existiam.
import { hojeLocal, lerReais, type Presenca } from '@psieasy/core';
import { Botao, CampoArea, CampoTexto, Segmentado } from '@psieasy/ui';
import { useNavigate } from '@tanstack/react-router';
import { Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { useFicha } from '../app/ficha';
import { useSessao } from '../app/sessao';
import { pedir } from '../banco/cliente';
import type { FichaPaciente } from '../banco/pacientes';
import type { DadosSessao, SessaoCompleta } from '../banco/sessoes';
import { CabecalhoInterno, Carregando, NaoEncontrado, NOME_PRESENCA } from './comum';

type Pago = 'sim' | 'nao';

const reais = (c: number | null) => (c === null ? '' : (c / 100).toFixed(2).replace('.', ','));

export function TelaSessao({ id, sessaoId }: { id: string; sessaoId?: string }) {
  const { ficha } = useFicha(id);
  if (ficha === undefined) return <Carregando />;
  if (ficha === null) return <NaoEncontrado />;
  const sessao = sessaoId ? ficha.sessoes.find((s) => s.id === sessaoId) : undefined;
  if (sessaoId && !sessao)
    return <p className="px-4 py-8 text-center text-sm text-texto-suave">Sessão não encontrada.</p>;
  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: ficha.nome, link: { to: '/pacientes/$id', params: { id } } }}
        titulo={sessao ? 'Sessão' : 'Nova sessão'}
        subtitulo={ficha.codigo}
      />
      <FormSessao ficha={ficha} {...(sessao ? { sessao } : {})} />
    </>
  );
}

function FormSessao({ ficha, sessao }: { ficha: FichaPaciente; sessao?: SessaoCompleta }) {
  const navegar = useNavigate();
  const app = useSessao();
  // Sessão nova: mesmo horário e duração da última, valor do cadastro (ou da última).
  const ultima = ficha.sessoes[0];
  const [data, setData] = useState(sessao ? (sessao.data ?? '') : hojeLocal());
  const [hora, setHora] = useState(
    sessao ? (sessao.hora_inicio ?? '') : (ultima?.hora_inicio ?? ''),
  );
  const [duracao, setDuracao] = useState(
    String(sessao ? (sessao.duracao_min ?? '') : (ultima?.duracao_min ?? 50)),
  );
  const [presenca, setPresenca] = useState<Presenca | null>(sessao?.presenca ?? null);
  const [paga, setPaga] = useState<Pago | null>(
    sessao?.paga === undefined || sessao.paga === null ? null : sessao.paga ? 'sim' : 'nao',
  );
  const [valor, setValor] = useState(
    reais(
      sessao
        ? sessao.valor_centavos
        : (ficha.valor_sessao_centavos ?? ultima?.valor_centavos ?? null),
    ),
  );
  const [evolucao, setEvolucao] = useState(sessao?.evolucao ?? '');
  const [objetivo, setObjetivo] = useState(sessao?.objetivo ?? '');
  const [observacoes, setObservacoes] = useState(sessao?.observacoes ?? '');
  const [erros, setErros] = useState<Record<string, string>>({});
  const [gravando, setGravando] = useState(false);

  const voltar = () => navegar({ to: '/pacientes/$id', params: { id: ficha.id } });

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const e2: Record<string, string> = {};
    if (!data) e2.data = 'Escolha a data.';
    const centavos = valor.trim() ? lerReais(valor) : null;
    if (valor.trim() && centavos === null) e2.valor = 'Valor inválido. Ex.: 150,00';
    const min = duracao.trim() ? Number(duracao) : null;
    if (min !== null && !(Number.isInteger(min) && min > 0 && min <= 600))
      e2.duracao = 'Duração em minutos.';
    setErros(e2);
    if (Object.keys(e2).length) return;
    const dados: DadosSessao = {
      data,
      hora_inicio: hora || null,
      duracao_min: min,
      presenca,
      paga: paga === null ? null : paga === 'sim',
      valor_centavos: centavos,
      objetivo,
      evolucao,
      observacoes,
    };
    setGravando(true);
    try {
      if (sessao) await pedir('editarSessao', { id: sessao.id, dados });
      else await pedir('criarSessao', { pacienteId: ficha.id, dados });
      await app.recarregar();
      await voltar();
    } finally {
      setGravando(false);
    }
  }

  async function mandarParaLixeira() {
    if (!sessao || !window.confirm('Mandar esta sessão para a lixeira?')) return;
    await pedir('arquivarSessoes', { ids: [sessao.id] });
    await app.recarregar();
    await voltar();
  }

  return (
    <form onSubmit={(e) => void salvar(e)} noValidate className="flex flex-col gap-4 px-4 py-4">
      <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)_minmax(0,2fr)] gap-3">
        <CampoTexto
          rotulo="Data"
          type="date"
          value={data}
          onChange={(e) => setData(e.target.value)}
          erro={erros.data}
        />
        <CampoTexto
          rotulo="Hora"
          type="time"
          value={hora}
          onChange={(e) => setHora(e.target.value)}
        />
        <CampoTexto
          rotulo="Minutos"
          inputMode="numeric"
          value={duracao}
          onChange={(e) => setDuracao(e.target.value)}
          erro={erros.duracao}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Presença</span>
        <Segmentado<Presenca>
          rotulo="Presença"
          valor={presenca}
          aoMudar={setPresenca}
          opcoes={(['presente', 'falta', 'falta_justificada'] as const).map((p) => ({
            valor: p,
            rotulo: p === 'falta_justificada' ? 'Justificada' : NOME_PRESENCA[p],
          }))}
        />
        {presenca === null && (
          <p className="m-0 text-xs text-texto-suave">Marque depois da sessão.</p>
        )}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-start gap-3">
        <CampoTexto
          rotulo="Valor"
          inputMode="decimal"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          erro={erros.valor}
          placeholder="150,00"
        />
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Pagamento</span>
          <Segmentado<Pago>
            rotulo="Pagamento"
            valor={paga}
            aoMudar={setPaga}
            opcoes={[
              { valor: 'sim', rotulo: 'Paga' },
              { valor: 'nao', rotulo: 'Não paga' },
            ]}
          />
        </div>
      </div>
      <CampoArea
        rotulo="Evolução"
        value={evolucao}
        onChange={(e) => setEvolucao(e.target.value)}
        rows={6}
      />
      <CampoTexto
        rotulo="Objetivo"
        value={objetivo}
        onChange={(e) => setObjetivo(e.target.value)}
      />
      <CampoArea
        rotulo="Observações"
        value={observacoes}
        onChange={(e) => setObservacoes(e.target.value)}
        rows={2}
      />
      <div className="mt-2 flex flex-wrap gap-2">
        <Botao type="submit" variante="primaria" disabled={gravando} className="flex-1">
          {sessao ? 'Salvar sessão' : 'Registrar sessão'}
        </Botao>
        {sessao && (
          <Botao variante="perigo" onClick={() => void mandarParaLixeira()}>
            <Trash2 size={16} aria-hidden />
            Lixeira
          </Botao>
        )}
      </div>
    </form>
  );
}
