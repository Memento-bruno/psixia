// Dados que saem no recibo e na declaração: nome, CRP, CPF, cidade, logo e assinatura.
import { formatarCpf } from '@psieasy/core';
import { Botao, CampoTexto } from '@psieasy/ui';
import { useNavigate } from '@tanstack/react-router';
import { ImagePlus, Trash2 } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { ErroBanco, pedir } from '../banco/cliente';
import type { DadosProfissional, Imagem, TipoImagem } from '../banco/profissional';
import { CabecalhoInterno, Carregando } from './comum';

type Campos = Record<keyof DadosProfissional, string>;

const vazio: Campos = {
  nome: '',
  crp: '',
  cpf: '',
  telefone: '',
  email: '',
  cidade: '',
  uf: '',
  cnpj: '',
  nascimento: '',
  logradouro: '',
  numero: '',
  cep: '',
};

export function TelaProfissional() {
  const navegar = useNavigate();
  const [c, setC] = useState<Campos>();
  const [erros, setErros] = useState<Record<string, string>>({});
  const [gravando, setGravando] = useState(false);

  useEffect(() => {
    pedir('obterProfissional', {}).then((p) => {
      if (!p) return setC(vazio);
      const texto = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v ?? ''])) as Campos;
      setC({ ...texto, cpf: p.cpf ? formatarCpf(p.cpf) : '' });
    });
  }, []);

  if (!c) return <Carregando />;
  const mudar = (k: keyof Campos) => (e: { target: { value: string } }) =>
    setC({ ...c, [k]: e.target.value });

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!c) return;
    const nulo = (s: string) => (s.trim() ? s : null);
    setGravando(true);
    try {
      await pedir('salvarProfissional', {
        dados: Object.fromEntries(
          Object.entries(c).map(([k, v]) => [k, k === 'nome' || k === 'crp' ? v : nulo(v)]),
        ) as DadosProfissional,
      });
      await navegar({ to: '/configuracoes' });
    } catch (erro) {
      if (erro instanceof ErroBanco && erro.codigo === 'invalido') setErros(erro.campos);
      else throw erro;
    } finally {
      setGravando(false);
    }
  }

  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Configurações', link: { to: '/configuracoes' } }}
        titulo="Dados profissionais"
        subtitulo="Saem no recibo e na declaração."
      />
      <form onSubmit={(e) => void salvar(e)} noValidate className="flex flex-col gap-4 px-4 py-4">
        <CampoTexto
          rotulo="Nome como sai nos documentos"
          value={c.nome}
          onChange={mudar('nome')}
          erro={erros.nome}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <CampoTexto
            rotulo="CRP"
            value={c.crp}
            onChange={mudar('crp')}
            erro={erros.crp}
            placeholder="06/123456"
          />
          <CampoTexto
            rotulo="CPF (opcional)"
            inputMode="numeric"
            value={c.cpf}
            onChange={mudar('cpf')}
            erro={erros.cpf}
            ajuda="Alguns planos de saúde pedem no recibo."
          />
          <CampoTexto
            rotulo="CNPJ (opcional)"
            inputMode="numeric"
            value={c.cnpj}
            onChange={mudar('cnpj')}
            erro={erros.cnpj}
          />
          <CampoTexto
            rotulo="Data de nascimento"
            type="date"
            value={c.nascimento}
            onChange={mudar('nascimento')}
          />
          <CampoTexto rotulo="Endereço" value={c.logradouro} onChange={mudar('logradouro')} />
          <CampoTexto rotulo="Número" value={c.numero} onChange={mudar('numero')} />
          <CampoTexto rotulo="Cidade" value={c.cidade} onChange={mudar('cidade')} />
          <CampoTexto rotulo="UF" value={c.uf} onChange={mudar('uf')} maxLength={2} />
          <CampoTexto
            rotulo="CEP"
            inputMode="numeric"
            value={c.cep}
            onChange={mudar('cep')}
            erro={erros.cep}
          />
          <CampoTexto
            rotulo="Telefone"
            type="tel"
            value={c.telefone}
            onChange={mudar('telefone')}
          />
          <CampoTexto rotulo="E-mail" type="email" value={c.email} onChange={mudar('email')} />
        </div>
        <p className="m-0 text-xs text-texto-suave">
          Endereço, telefone e e-mail saem numa linha no pé do recibo e da declaração.
        </p>
        <Botao type="submit" variante="primaria" disabled={gravando}>
          Salvar dados
        </Botao>
      </form>
      <section className="flex flex-col gap-4 border-t border-borda px-4 py-4">
        <h2 className="m-0 text-sm font-semibold">Logo e assinatura</h2>
        <EscolherImagem tipo="assinatura" rotulo="Assinatura" />
        <EscolherImagem tipo="logo" rotulo="Logo" />
      </section>
    </>
  );
}

/** Avisa o resto do app (o logo na barra lateral, a cor do logo) que a imagem mudou. */
export const EVENTO_IMAGEM = 'psixia:imagem';

export function EscolherImagem({
  tipo,
  rotulo,
  aoMudar,
}: {
  tipo: TipoImagem;
  rotulo: string;
  aoMudar?: (imagem: Imagem | null) => void;
}) {
  const [imagem, setImagem] = useState<Imagem | null>();
  const [erro, setErro] = useState<string>();
  const [url, setUrl] = useState<string>();

  const carregar = () =>
    pedir('obterImagens', {}).then((imgs) => {
      setImagem(imgs[tipo] ?? null);
      return imgs[tipo] ?? null;
    });
  // biome-ignore lint/correctness/useExhaustiveDependencies: carrega uma vez por tipo
  useEffect(() => {
    void carregar();
  }, [tipo]);

  useEffect(() => {
    if (!imagem) return setUrl(undefined);
    const u = URL.createObjectURL(new Blob([imagem.bytes as BlobPart], { type: imagem.mime }));
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [imagem]);

  async function escolher(arquivo: File | undefined) {
    if (!arquivo) return;
    setErro(undefined);
    try {
      const bytes = new Uint8Array(await arquivo.arrayBuffer());
      await pedir('salvarImagem', { tipo, imagem: { mime: arquivo.type, bytes } }, [bytes.buffer]);
      aoMudar?.(await carregar());
      window.dispatchEvent(new Event(EVENTO_IMAGEM));
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  async function remover() {
    await pedir('removerImagem', { tipo });
    aoMudar?.(await carregar());
    window.dispatchEvent(new Event(EVENTO_IMAGEM));
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">{rotulo}</span>
      <div className="flex items-center gap-3">
        <div className="flex h-16 w-40 items-center justify-center overflow-hidden rounded-ui border border-borda bg-white">
          {url ? (
            <img src={url} alt={rotulo} className="max-h-full max-w-full object-contain" />
          ) : (
            <span className="text-xs text-texto-fraco">Sem {rotulo.toLowerCase()}</span>
          )}
        </div>
        <label className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-ui bg-superficie px-3.5 text-sm font-medium hover:bg-borda">
          <ImagePlus size={16} aria-hidden />
          {imagem ? 'Trocar' : 'Escolher'}
          <input
            type="file"
            accept="image/png,image/jpeg"
            className="sr-only"
            aria-label={`Escolher ${rotulo.toLowerCase()}`}
            onChange={(e) => void escolher(e.target.files?.[0])}
          />
        </label>
        {imagem && (
          <Botao
            variante="fantasma"
            aria-label={`Remover ${rotulo.toLowerCase()}`}
            onClick={() => void remover()}
          >
            <Trash2 size={16} aria-hidden />
          </Botao>
        )}
      </div>
      {erro && <p className="m-0 text-xs text-perigo">{erro}</p>}
      {tipo === 'assinatura' && !imagem && (
        <p className="m-0 text-xs text-texto-suave">
          Uma foto da assinatura em papel branco, em PNG ou JPG. Sem ela, o documento sai com a
          linha para assinar à mão.
        </p>
      )}
    </div>
  );
}
