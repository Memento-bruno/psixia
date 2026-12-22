// "Nova sessão" no meio da ficha (redesign da ficha, 2026-10-24): a psicóloga anota sem sair do
// paciente. Mesmos campos, rascunho e regras da tela da sessão (useCamposSessao). "Destacar" deixa
// só as anotações à vista durante a chamada de vídeo (Destacar.tsx).
import { hojeLocal, type Presenca } from '@psixia/core';
import { Botao, CampoArea, CampoTexto, Info, Segmentado } from '@psixia/ui';
import { useNavigate } from '@tanstack/react-router';
import { Check } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { useFicha } from '../app/ficha';
import type { FichaPaciente } from '../banco/pacientes';
import { AcompanhamentoSessao, useAcompanhamento } from './Acompanhamento';
import { AntesDaSessao } from './AntesDaSessao';
import { MINUTOS_PADRAO, TempoDaSessao, useCronometro } from './Cronometro';
import { AvisoRascunho, CabecalhoInterno, Carregando, NaoEncontrado, NOME_PRESENCA } from './comum';
import { AnotacoesDestacadas, AvisoDestaque, BotaoDestacar, useDestaque } from './Destacar';
import { DeCasaNaSessao } from './EnvelopePaciente';
import { EvolucaoEstruturada } from './EvolucaoEstruturada';
import {
  AVISO_SESSAO_VAZIA,
  CampoOrigemSessao,
  codificarOrigem,
  type Pago,
  sessaoVazia,
  useCamposSessao,
} from './FormSessao';
import { IANoRegistro, ResumoIA } from './IA';
import { CamposOnline } from './SessaoOnline';
import { PainelTranscricao, TranscricaoCompacta, useTranscricao } from './Transcricao';

const OPCOES_PRESENCA = (['presente', 'falta', 'falta_justificada'] as const).map((p) => ({
  valor: p,
  rotulo: p === 'falta_justificada' ? 'Justificada' : NOME_PRESENCA[p],
}));

export function NovaSessaoNaFicha({
  ficha,
  aoRegistrar,
  inicial,
}: {
  ficha: FichaPaciente;
  aoRegistrar: () => void;
  /** Vinda da Agenda: o dia e a hora escolhidos na grade. */
  inicial?: { data?: string; hora?: string } | undefined;
}) {
  const { campos, mudar, erros, gravando, rascunho, gravar } = useCamposSessao(
    ficha,
    undefined,
    inicial,
  );
  const navegar = useNavigate();
  const { destaque, abrir, fechar } = useDestaque();
  const cronometro = useCronometro(ficha.id);
  const minutos = Number(campos.duracao) || MINUTOS_PADRAO;
  const transcricao = useTranscricao({
    online: !!campos.online,
    texto: campos.evolucao,
    aoMudar: mudar('evolucao'),
  });
  const acompanhamento = useAcompanhamento(ficha.id);
  const [registrada, setRegistrada] = useState(false);
  useEffect(() => {
    if (!registrada) return;
    const t = setTimeout(() => setRegistrada(false), 4000);
    return () => clearTimeout(t);
  }, [registrada]);

  // Registrar com o formulário intocado mostra o aviso em vez de gravar; some ao preencher algo.
  const [avisoVazia, setAvisoVazia] = useState(false);
  // Só a sessão de hoje aberta direto na ficha: vinda da Agenda (um horário escolhido) ou com outra
  // data, é uma sessão sendo marcada ou lançada de propósito. A data que o formulário trouxe sozinho
  // também conta como "de hoje": aberto antes da meia-noite e registrado depois, continua vazia.
  const [dataPadrao, setDataPadrao] = useState(campos.data);
  const vazia =
    !inicial?.data &&
    !inicial?.hora &&
    (campos.data === hojeLocal() || campos.data === dataPadrao) &&
    sessaoVazia(campos);
  useEffect(() => {
    if (!vazia) setAvisoVazia(false);
  }, [vazia]);

  async function registrar(e?: FormEvent) {
    e?.preventDefault();
    if (vazia) {
      setRegistrada(false);
      setAvisoVazia(true);
      return;
    }
    const online = !!campos.online;
    const id = await gravar(true);
    if (!id) return;
    // O formulário recomeça com a data de agora (useCamposSessao › gravar).
    setDataPadrao(hojeLocal());
    await acompanhamento.gravar(id);
    acompanhamento.zerar();
    transcricao.zerar();
    fechar();
    cronometro.zerar();
    // Sessão online: vai para a tela dela, onde o link do Meet aparece e dá para avisar o paciente.
    if (online)
      await navegar({ to: '/pacientes/$id/sessoes/$sessao', params: { id: ficha.id, sessao: id } });
    else {
      setRegistrada(true);
      aoRegistrar();
    }
  }

  const presenca = (
    <Segmentado<Presenca>
      rotulo="Presença"
      valor={campos.presenca}
      aoMudar={mudar('presenca')}
      opcoes={OPCOES_PRESENCA}
    />
  );

  return (
    <section
      aria-label="Nova sessão"
      className="flex min-w-0 flex-col gap-4 rounded-2xl border border-texto/60 bg-superficie-elevada p-4 shadow-ui md:col-span-2 md:p-5 lg:col-span-6 xl:col-span-8"
    >
      <header className="flex min-h-9 flex-wrap items-center gap-2">
        <h2 className="m-0 flex-1 text-base font-bold">Nova sessão</h2>
        <TempoDaSessao cronometro={cronometro} minutos={minutos} />
        {!destaque && <BotaoDestacar aoTocar={() => void abrir()} />}
      </header>
      <DeCasaNaSessao ficha={ficha} />
      <form onSubmit={(e) => void registrar(e)} noValidate className="flex flex-col gap-4">
        <AvisoRascunho rascunho={rascunho} />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)_minmax(0,2fr)]">
          <CampoTexto
            rotulo="Data"
            type="date"
            value={campos.data}
            onChange={(e) => mudar('data')(e.target.value)}
            erro={erros.data}
            className="col-span-2 sm:col-span-1"
          />
          <CampoTexto
            rotulo="Hora"
            type="time"
            value={campos.hora}
            onChange={(e) => mudar('hora')(e.target.value)}
          />
          <CampoTexto
            rotulo="Valor"
            inputMode="decimal"
            value={campos.valor}
            onChange={(e) => mudar('valor')(e.target.value)}
            erro={erros.valor}
            placeholder="150,00"
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Presença</span>
            {presenca}
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Pagamento</span>
            <Segmentado<Pago>
              rotulo="Pagamento"
              valor={campos.paga}
              aoMudar={mudar('paga')}
              opcoes={[
                { valor: 'sim', rotulo: 'Paga' },
                { valor: 'nao', rotulo: 'Não paga' },
              ]}
            />
          </div>
        </div>
        <CampoOrigemSessao
          valor={campos.origem ?? codificarOrigem(ficha.tipo ?? null, ficha.convenio_id ?? null)}
          aoMudar={mudar('origem')}
        />
        <CamposOnline ficha={ficha} campos={campos} mudar={mudar} erros={erros} />
        <ResumoIA sessoes={ficha.sessoes} />
        <AvisoDestaque destaque={destaque} />
        <CampoArea
          rotulo="Evolução"
          value={campos.evolucao}
          onChange={(e) => mudar('evolucao')(e.target.value)}
          rows={7}
          placeholder="Escreva durante ou logo após a sessão: o que a pessoa trouxe, como estava, o que foi trabalhado…"
        />
        <PainelTranscricao t={transcricao} />
        <IANoRegistro texto={campos.evolucao} aoUsar={mudar('evolucao')} />
        <EvolucaoEstruturada
          texto={campos.evolucao}
          objetivo={campos.objetivo}
          observacoes={campos.observacoes}
          aoUsar={mudar('evolucao')}
        />
        <details className="rounded-ui bg-superficie px-3 py-2 text-sm">
          <summary className="cursor-pointer font-medium text-texto-suave">
            Objetivo, observações e duração
          </summary>
          <div className="mt-3 flex flex-col gap-3 pb-1">
            <CampoTexto
              rotulo="Objetivo"
              value={campos.objetivo}
              onChange={(e) => mudar('objetivo')(e.target.value)}
            />
            <CampoArea
              rotulo="Observações"
              value={campos.observacoes}
              onChange={(e) => mudar('observacoes')(e.target.value)}
              rows={2}
            />
            <CampoTexto
              rotulo="Minutos"
              inputMode="numeric"
              value={campos.duracao}
              onChange={(e) => mudar('duracao')(e.target.value)}
              erro={erros.duracao}
              className="max-w-40"
            />
          </div>
        </details>
        <AcompanhamentoSessao a={acompanhamento} />
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex-1 text-xs text-texto-fraco" role="status">
            {avisoVazia ? (
              <span className="text-sm font-medium text-perigo">{AVISO_SESSAO_VAZIA}</span>
            ) : registrada ? (
              <span className="inline-flex items-center gap-1 font-medium text-sucesso">
                <Check size={14} aria-hidden />
                Sessão registrada.
              </span>
            ) : (
              <Info rotulo="Sobre o rascunho">
                O rascunho é guardado sozinho enquanto você escreve.
              </Info>
            )}
          </span>
          <Botao type="submit" variante="primaria" disabled={gravando}>
            Registrar sessão
          </Botao>
        </div>
      </form>
      <AnotacoesDestacadas
        destaque={destaque}
        nome={ficha.nome}
        presenca={campos.presenca}
        aoMudarPresenca={mudar('presenca')}
        texto={campos.evolucao}
        aoMudarTexto={mudar('evolucao')}
        gravando={gravando}
        aoRegistrar={() => void registrar()}
        aoFechar={fechar}
        transcricao={<TranscricaoCompacta t={transcricao} tela={destaque?.tipo === 'tela'} />}
        tempo={<TempoDaSessao cronometro={cronometro} minutos={minutos} compacto />}
      />
    </section>
  );
}

/**
 * "Nova sessão" do alto do app e da Agenda (pedido do Bruno, 29/10): o mesmo registro da ficha,
 * com Destacar, tempo da sessão, tipo de atendimento e o resumo das últimas sessões. Registrada,
 * volta à ficha do paciente.
 */
export function TelaNovaSessao({
  id,
  inicial,
}: {
  id: string;
  inicial?: { data?: string; hora?: string };
}) {
  const { ficha } = useFicha(id);
  const navegar = useNavigate();
  if (ficha === undefined) return <Carregando />;
  if (ficha === null) return <NaoEncontrado />;
  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: ficha.nome, link: { to: '/pacientes/$id', params: { id } } }}
        titulo="Nova sessão"
        subtitulo={ficha.codigo}
      />
      <div className="flex flex-col gap-4 px-4 pt-4 pb-8 lg:px-6">
        <AntesDaSessao pacienteId={ficha.id} ficha={ficha} />
        <NovaSessaoNaFicha
          ficha={ficha}
          inicial={inicial}
          aoRegistrar={() => void navegar({ to: '/pacientes/$id', params: { id } })}
        />
      </div>
    </>
  );
}
