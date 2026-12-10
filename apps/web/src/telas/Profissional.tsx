// Dados que saem no recibo e na declaração: nome, CRP, CPF, cidade, logo e assinatura. E a foto
// do profissional, que aparece no círculo do alto.
import { codigoPix, formatarCpf, mascararCpf, recebedorPix } from '@psixia/core';
import { Botao, CampoTexto, estiloBotao, Info } from '@psixia/ui';
import { useNavigate } from '@tanstack/react-router';
import { ImagePlus, QrCode, Trash2 } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { prepararImagem } from '../app/imagens';
import { EVENTO_PIX } from '../app/pix';
import { svgQr } from '../app/qr';
import { ErroBanco, pedir } from '../banco/cliente';
import type { DadosProfissional, Imagem, TipoImagem } from '../banco/profissional';
import {
  type Genero,
  NOME_GENERO,
  TITULOS,
  TRATAMENTO_PADRAO,
  type Tratamento,
  tituloDe,
} from '../banco/tratamento';
import { BotaoCopiar } from './Copiar';
import { CabecalhoInterno, Carregando, CorpoTela, SECAO } from './comum';
import { SecaoDivulgacao, SecaoEpsi } from './ProfissionalConformidade';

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
        info="Saem no recibo e na declaração. Endereço, telefone e e-mail saem numa linha no pé do documento."
      />
      <CorpoTela colunas>
        {/* Duas colunas: o formulário alto à esquerda, foto/logo embaixo dele; os outros cartões empilhados à direita. */}
        <div className="flex min-w-0 flex-col gap-4">
          <form
            onSubmit={(e) => void salvar(e)}
            noValidate
            className={SECAO}
            data-tutorial="profissional"
          >
            <h2 className="m-0 text-sm font-semibold">Dados para os documentos</h2>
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
                autoComplete="off"
                placeholder="000.000.000-00"
                value={c.cpf}
                onChange={(e) => mudar('cpf')({ target: { value: mascararCpf(e.target.value) } })}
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
            <Botao type="submit" variante="primaria" disabled={gravando} className="w-fit">
              Salvar dados
            </Botao>
          </form>
          <section className={SECAO}>
            <h2 className="m-0 text-sm font-semibold">Foto, logo e assinatura</h2>
            {/* Lado a lado onde couber (31/10); no celular, uma embaixo da outra. */}
            <div className="flex flex-wrap gap-x-10 gap-y-5">
              <EscolherImagem tipo="foto" rotulo="Foto" />
              <EscolherImagem tipo="logo" rotulo="Logo" />
              <EscolherImagem tipo="assinatura" rotulo="Assinatura" />
            </div>
          </section>
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <SecaoTratamento />
          <SecaoPix />
          {/* Grupo G (06/11): e-Psi do atendimento online e divulgação ética. */}
          <SecaoEpsi />
          <SecaoDivulgacao />
        </div>
      </CorpoTela>
    </>
  );
}

/**
 * Pix (grupo fiscal, 06/11): a chave e o recebedor do BR Code. O código é montado no aparelho, sem
 * banco nem API: vale para o "Copiar Pix" das cobranças, a variável {pix} e o QR do recibo.
 */
function SecaoPix() {
  const [c, setC] = useState<{ chave: string; nome: string; cidade: string; noRecibo: boolean }>();
  const [erros, setErros] = useState<Record<string, string>>({});
  const [gravando, setGravando] = useState(false);
  const [salvo, setSalvo] = useState(false);
  useEffect(() => {
    void Promise.all([pedir('obterPix', {}), pedir('obterProfissional', {})]).then(([p, pro]) =>
      setC({
        chave: p.chave ?? '',
        // Sem nada gravado ainda, sugere o nome e a cidade dos dados profissionais.
        nome: p.nome ?? (p.chave ? '' : (pro?.nome ?? '')),
        cidade: p.cidade ?? (p.chave ? '' : (pro?.cidade ?? '')),
        noRecibo: p.noRecibo,
      }),
    );
  }, []);
  if (!c) return null;
  const recebedor = recebedorPix({ pix_chave: c.chave, pix_nome: c.nome, pix_cidade: c.cidade });
  let codigo = '';
  try {
    codigo = recebedor ? codigoPix(recebedor) : '';
  } catch {
    codigo = '';
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!c) return;
    setGravando(true);
    setSalvo(false);
    try {
      const nulo = (s: string) => (s.trim() ? s.trim() : null);
      await pedir('salvarPix', {
        dados: {
          chave: nulo(c.chave),
          nome: nulo(c.nome),
          cidade: nulo(c.cidade),
          noRecibo: c.noRecibo,
        },
      });
      setErros({});
      setSalvo(true);
      window.dispatchEvent(new Event(EVENTO_PIX));
    } catch (erro) {
      if (erro instanceof ErroBanco && erro.codigo === 'invalido') setErros(erro.campos);
      else throw erro;
    } finally {
      setGravando(false);
    }
  }

  return (
    <section aria-labelledby="secao-pix" className={SECAO}>
      <div className="flex items-center gap-1.5">
        <h2 id="secao-pix" className="m-0 text-sm font-semibold">
          Pix
        </h2>
        <Info rotulo="Sobre o Pix">
          Com a chave Pix, as cobranças ganham o botão "Copiar Pix" (o copia e cola já com o valor
          em aberto), as mensagens podem usar a variável {'{pix}'} e o recibo pode levar o QR Code.
          O código é montado aqui no aparelho, no padrão do Banco Central; o Psixia não vê nem
          recebe pagamentos. Confira o nome de quem recebe ao pagar o primeiro teste.
        </Info>
      </div>
      <form onSubmit={(e) => void salvar(e)} noValidate className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <CampoTexto
            rotulo="Chave Pix"
            value={c.chave}
            autoComplete="off"
            onChange={(e) => setC({ ...c, chave: e.target.value })}
            erro={erros.chave}
            placeholder="CPF, celular, e-mail ou aleatória"
          />
          {c.chave.trim() && (
            <>
              <CampoTexto
                rotulo="Nome de quem recebe"
                value={c.nome}
                maxLength={60}
                onChange={(e) => setC({ ...c, nome: e.target.value })}
                erro={erros.nome}
                ajuda="Como aparece no banco. No código vão até 25 letras, sem acento."
              />
              <CampoTexto
                rotulo="Cidade de quem recebe"
                value={c.cidade}
                maxLength={40}
                onChange={(e) => setC({ ...c, cidade: e.target.value })}
                erro={erros.cidade}
              />
            </>
          )}
        </div>
        <label className="flex w-fit items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-primaria"
            checked={c.noRecibo}
            onChange={(e) => setC({ ...c, noRecibo: e.target.checked })}
          />
          Pôr o QR do Pix no recibo em PDF
        </label>
        {codigo && (
          <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-superficie p-3">
            <img
              src={`data:image/svg+xml;utf8,${encodeURIComponent(svgQr(codigo))}`}
              alt="QR Code do Pix, sem valor"
              className="size-28 rounded-ui bg-white"
            />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <span className="flex items-center gap-1.5 text-xs text-texto-suave">
                <QrCode size={14} aria-hidden />
                Prévia, sem valor (quem paga digita o valor)
              </span>
              <code className="text-xs break-all text-texto-suave">{codigo}</code>
              <BotaoCopiar texto={codigo} rotulo="Copiar Pix" icone="pix" />
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Botao type="submit" variante="primaria" disabled={gravando}>
            Salvar Pix
          </Botao>
          {salvo && (
            <span role="status" className="text-sm text-sucesso">
              Pix salvo.
            </span>
          )}
        </div>
      </form>
    </section>
  );
}

/** Avisa o resto do app (o logo no alto, a cor do logo, a foto no círculo) que a imagem mudou. */
export const EVENTO_IMAGEM = 'psixia:imagem';

/** Lado, em pixels, da foto guardada: o círculo do alto tem 40 px, isto cobre telas de 4x. */
const LADO_FOTO = 256;

/**
 * A foto do celular tem vários MB e às vezes nem é PNG/JPG (HEIC, WebP). Aqui ela vira um quadrado
 * de 256 px, cortado no centro, em JPEG: fica com poucos KB, cabe no limite e sincroniza rápido.
 */
async function reduzirFoto(arquivo: File): Promise<Imagem> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(arquivo);
  } catch {
    throw new Error('Não deu para abrir essa imagem. Tente uma foto em JPG ou PNG.');
  }
  const lado = Math.min(bitmap.width, bitmap.height);
  const saida = Math.min(LADO_FOTO, lado);
  const canvas = document.createElement('canvas');
  canvas.width = saida;
  canvas.height = saida;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Não deu para preparar a foto neste navegador.');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, saida, saida);
  ctx.drawImage(
    bitmap,
    (bitmap.width - lado) / 2,
    (bitmap.height - lado) / 2,
    lado,
    lado,
    0,
    0,
    saida,
    saida,
  );
  bitmap.close();
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.88));
  if (!blob) throw new Error('Não deu para preparar a foto neste navegador.');
  return { mime: 'image/jpeg', bytes: new Uint8Array(await blob.arrayBuffer()) };
}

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

  // Só a leitura mais recente vale: uma resposta atrasada não apaga a imagem recém-escolhida.
  const leitura = useRef(0);
  const carregar = () => {
    const n = ++leitura.current;
    return pedir('obterImagens', {}).then((imgs) => {
      const img = imgs[tipo] ?? null;
      if (n === leitura.current) setImagem(img);
      return img;
    });
  };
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
      // Logo e assinatura vão para os pacientes: redesenhadas, sem o EXIF da foto (06/11).
      const imagem =
        tipo === 'foto'
          ? await reduzirFoto(arquivo)
          : await prepararImagem({
              mime: arquivo.type,
              bytes: new Uint8Array(await arquivo.arrayBuffer()),
            });
      // Sem transferir os bytes: a prévia usa a mesma imagem logo em seguida.
      await pedir('salvarImagem', { tipo, imagem });
      // A prévia mostra o que foi gravado sem esperar uma nova leitura (o banco pode estar ocupado
      // com outra coisa), e uma leitura antiga que chegue depois não a apaga.
      leitura.current++;
      setImagem(imagem);
      aoMudar?.(imagem);
      window.dispatchEvent(new Event(EVENTO_IMAGEM));
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  async function remover() {
    await pedir('removerImagem', { tipo });
    leitura.current++;
    setImagem(null);
    aoMudar?.(null);
    window.dispatchEvent(new Event(EVENTO_IMAGEM));
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="flex items-center gap-1.5 text-sm font-medium">
        {rotulo}
        {tipo === 'assinatura' && (
          <Info rotulo="Sobre a assinatura">
            Uma foto da assinatura em papel branco, em PNG ou JPG. Sem ela, o documento sai com a
            linha para assinar à mão.
          </Info>
        )}
        {tipo === 'foto' && (
          <Info rotulo="Sobre a foto">
            Aparece no círculo do canto de cima, no lugar das suas iniciais. Não sai nos documentos.
            Pode ser qualquer foto: o Psixia corta no centro e diminui sozinho.
          </Info>
        )}
      </span>
      <div className="flex items-center gap-3">
        <div
          className={`flex h-16 items-center justify-center overflow-hidden border border-borda bg-white ${
            tipo === 'foto' ? 'w-16 rounded-full' : 'w-40 rounded-ui'
          }`}
        >
          {url ? (
            <img
              src={url}
              alt={rotulo}
              className={
                tipo === 'foto' ? 'size-full object-cover' : 'max-h-full max-w-full object-contain'
              }
            />
          ) : (
            <span className="text-xs text-texto-fraco">Sem {rotulo.toLowerCase()}</span>
          )}
        </div>
        <label className={estiloBotao()}>
          <ImagePlus size={16} aria-hidden />
          {imagem ? 'Trocar' : 'Escolher'}
          <input
            type="file"
            accept={tipo === 'foto' ? 'image/*' : 'image/png,image/jpeg'}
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
    </div>
  );
}

/** Como o profissional quer ser chamado: vale para a bio e para os textos gerados (25/11). */
function SecaoTratamento() {
  const [t, setT] = useState<Tratamento>();
  const [salvo, setSalvo] = useState(false);
  useEffect(() => {
    void pedir('obterTratamento', {}).then(setT);
  }, []);
  if (!t) return null;
  const escolher = async (novo: Tratamento) => {
    setT(novo);
    setSalvo(false);
    await pedir('salvarTratamento', novo);
    setSalvo(true);
  };
  const titulos = TITULOS[t.genero];
  const atual = tituloDe(t);
  return (
    <section aria-label="Como ser chamado" className={SECAO}>
      <h2 className="m-0 flex items-center gap-2 text-sm font-semibold">
        Como ser chamado
        <Info rotulo="Sobre o tratamento">
          Usado nos textos que o Psixia monta por você: modelos de bio, aviso de privacidade, carta
          de destino dos arquivos e resposta a pedidos de exclusão.
        </Info>
      </h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm">
          Gênero
          <select
            className="rounded-ui border border-borda bg-superficie px-3 py-2"
            value={t.genero}
            onChange={(e) => void escolher({ genero: e.target.value as Genero, titulo: null })}
          >
            {(Object.keys(NOME_GENERO) as Genero[]).map((g) => (
              <option key={g} value={g}>
                {NOME_GENERO[g]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Título
          <select
            className="rounded-ui border border-borda bg-superficie px-3 py-2"
            value={atual}
            onChange={(e) => void escolher({ ...t, titulo: e.target.value })}
          >
            {titulos.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </label>
      </div>
      {salvo && (
        <p role="status" className="m-0 text-sm text-sucesso">
          Salvo.
        </p>
      )}
    </section>
  );
}
