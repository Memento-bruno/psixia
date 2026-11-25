// Dados profissionais › Atendimento online (cadastro e-Psi, Res. CFP 11/2018) e Divulgação ética
// (Código de Ética, art. 20): checklist e modelos de bio para o Instagram e o Perfil de Empresa no
// Google (grupo G, 06/11).
import { dataBr, hojeLocal } from '@psixia/core';
import { Botao, CampoTexto, Etiqueta, Info } from '@psixia/ui';
import { Check, CircleHelp, Copy, Megaphone, Video, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AVISO_ONLINE, biosModelo, checklistDivulgacao, situacaoEpsi } from '../app/conformidade';
import { pedir } from '../banco/cliente';
import type { DadosProfissional } from '../banco/profissional';
import { TRATAMENTO_PADRAO, type Tratamento } from '../banco/tratamento';
import { SECAO } from './comum';

export function SecaoEpsi() {
  const [numero, setNumero] = useState<string>();
  const [validade, setValidade] = useState('');
  const [salvo, setSalvo] = useState(false);
  const [erro, setErro] = useState<string>();
  useEffect(() => {
    void pedir('obterConfigConformidade', {}).then((c) => {
      setNumero(c.epsi?.numero ?? '');
      setValidade(c.epsi?.validade ?? '');
    });
  }, []);
  if (numero === undefined) return null;
  const situacao = situacaoEpsi(
    numero ? { numero, validade: validade || null } : null,
    hojeLocal(),
  );

  async function salvar() {
    setErro(undefined);
    try {
      await pedir('salvarEpsi', {
        epsi: numero?.trim() ? { numero: numero, validade: validade || null } : null,
      });
      setSalvo(true);
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  return (
    <section aria-label="Atendimento online" className={SECAO}>
      <h2 className="m-0 flex items-center gap-2 text-sm font-semibold">
        <Video size={16} aria-hidden className="text-primaria" />
        Atendimento online
        <Info rotulo="Sobre o cadastro e-Psi">{AVISO_ONLINE}</Info>
        {situacao === 'vencido' && <Etiqueta tom="perigo">e-Psi vencido</Etiqueta>}
        {situacao === 'vencendo' && <Etiqueta tom="aviso">e-Psi vence em breve</Etiqueta>}
      </h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <CampoTexto
          rotulo="Nº do cadastro e-Psi"
          value={numero}
          onChange={(e) => {
            setNumero(e.target.value);
            setSalvo(false);
          }}
          ajuda="O cadastro no site e-Psi do CFP é obrigatório para atender online."
        />
        <CampoTexto
          rotulo="Validade do cadastro e-Psi"
          type="date"
          value={validade}
          onChange={(e) => {
            setValidade(e.target.value);
            setSalvo(false);
          }}
          erro={erro}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Botao className="w-fit" onClick={() => void salvar()}>
          Salvar e-Psi
        </Botao>
        {salvo && (
          <span role="status" className="text-sm text-sucesso">
            Salvo{validade ? `: vale até ${dataBr(validade)}` : ''}.
          </span>
        )}
      </div>
    </section>
  );
}

export function SecaoDivulgacao() {
  const [p, setP] = useState<DadosProfissional | null>();
  const [trat, setTrat] = useState<Tratamento>(TRATAMENTO_PADRAO);
  const [online, setOnline] = useState(false);
  const [copiado, setCopiado] = useState<string>();
  useEffect(() => {
    void pedir('obterProfissional', {}).then(setP);
    void pedir('obterTratamento', {}).then(setTrat);
    void pedir('obterConfigConformidade', {}).then((c) => setOnline(!!c.epsi?.numero));
  }, []);
  if (p === undefined) return null;
  const dados = {
    nome: p?.nome ?? '',
    crp: p?.crp ?? '',
    cidade: p?.cidade ?? null,
    uf: p?.uf ?? null,
    genero: trat.genero,
    titulo: trat.titulo,
  };
  const itens = checklistDivulgacao(dados);
  const bios = biosModelo(dados, online);

  async function copiar(id: string, texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(id);
      setTimeout(() => setCopiado(undefined), 2000);
    } catch {
      // Sem permissão: o texto está à mostra para copiar à mão.
    }
  }

  return (
    <section aria-label="Divulgação ética" className={SECAO}>
      <h2 className="m-0 flex items-center gap-2 text-sm font-semibold">
        <Megaphone size={16} aria-hidden className="text-primaria" />
        Divulgação ética
        <Info rotulo="Sobre a divulgação">
          O que o Código de Ética do Psicólogo (art. 20) pede em qualquer propaganda: site,
          Instagram, Google, cartão. O que o app consegue conferir já vem marcado.
        </Info>
      </h2>
      <ul aria-label="Checklist de divulgação" className="m-0 flex list-none flex-col gap-2 p-0">
        {itens.map((i) => {
          const Icone = i.ok === true ? Check : i.ok === false ? X : CircleHelp;
          return (
            <li key={i.id} className="flex items-start gap-2 text-sm">
              <Icone
                size={16}
                aria-hidden
                className={`mt-0.5 shrink-0 ${i.ok === true ? 'text-sucesso' : i.ok === false ? 'text-perigo' : 'text-texto-fraco'}`}
              />
              <span className="flex-1">
                {i.texto}
                {i.ok === false && <span className="text-perigo"> (preencha acima)</span>}
              </span>
              <Info rotulo="Por quê">{i.dica}</Info>
            </li>
          );
        })}
      </ul>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {bios.map((b) => (
          <div
            key={b.id}
            className="flex min-w-0 flex-col gap-2 rounded-ui border border-borda bg-superficie-elevada p-3"
          >
            <span className="flex items-center justify-between gap-2 text-sm font-medium">
              Modelo de bio: {b.titulo}
              <span
                className={`text-xs tabular-nums ${b.texto.length > b.limite ? 'text-perigo' : 'text-texto-suave'}`}
              >
                {b.texto.length}/{b.limite}
              </span>
            </span>
            <p className="m-0 rounded-ui bg-superficie p-2 text-sm whitespace-pre-wrap break-words">
              {b.texto}
            </p>
            <Botao
              tamanho="medio"
              className="w-fit"
              aria-label={`Copiar bio do ${b.titulo}`}
              onClick={() => void copiar(b.id, b.texto)}
            >
              <Copy size={15} aria-hidden />
              {copiado === b.id ? 'Copiado' : 'Copiar'}
            </Botao>
          </div>
        ))}
      </div>
    </section>
  );
}
