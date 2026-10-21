// Baixa o SQLite3 Multiple Ciphers oficial (zip da página de releases do utelle), confere o
// SHA-256 fixado em fonte.json e copia só os arquivos usados para vendor/ (ADR 0002).
//   node scripts/vendorizar.mjs            baixa e grava vendor/ (para trocar de versão)
//   node scripts/vendorizar.mjs --conferir baixa de novo e confere que vendor/ é igual ao oficial
// Sem rede, `node scripts/conferir.mjs` confere vendor/ contra vendor/SHA256SUMS.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';

const fonte = JSON.parse(readFileSync(new URL('../fonte.json', import.meta.url), 'utf8'));
const conferir = process.argv.includes('--conferir');
const sha256 = (b) => createHash('sha256').update(b).digest('hex');

const resposta = await fetch(fonte.url);
if (!resposta.ok) throw new Error(`download falhou: HTTP ${resposta.status}`);
const zip = Buffer.from(await resposta.arrayBuffer());
if (sha256(zip) !== fonte.sha256) {
  throw new Error(`SHA-256 do zip não confere: ${sha256(zip)} (esperado ${fonte.sha256})`);
}

/** Lê os arquivos de um zip pelo diretório central (só "stored" e "deflate"). */
function lerZip(buf) {
  const fim = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const total = buf.readUInt16LE(fim + 10);
  let p = buf.readUInt32LE(fim + 16);
  const arquivos = new Map();
  for (let i = 0; i < total; i++) {
    const metodo = buf.readUInt16LE(p + 10);
    const tamanho = buf.readUInt32LE(p + 20);
    const nomeLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const comentarioLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const nome = buf.toString('utf8', p + 46, p + 46 + nomeLen);
    const inicio = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const dados = buf.subarray(inicio, inicio + tamanho);
    arquivos.set(nome, metodo === 0 ? dados : inflateRawSync(dados));
    p += 46 + nomeLen + extraLen + comentarioLen;
  }
  return arquivos;
}

const conteudo = lerZip(zip);
const somas = [];
let diferentes = 0;
for (const [origem, destino] of Object.entries(fonte.arquivos)) {
  const dados = conteudo.get(origem);
  if (!dados) throw new Error(`arquivo ausente no zip: ${origem}`);
  const caminho = new URL(`../vendor/${destino}`, import.meta.url);
  if (conferir) {
    if (sha256(readFileSync(caminho)) !== sha256(dados)) {
      console.error(`DIFERENTE do oficial: vendor/${destino}`);
      diferentes++;
    }
  } else {
    writeFileSync(caminho, dados);
  }
  somas.push(`${sha256(dados)}  ${destino}`);
}
if (conferir) {
  if (diferentes) process.exit(1);
  console.log(
    `vendor/ igual ao zip oficial ${fonte.versao} (SHA-256 ${fonte.sha256.slice(0, 16)}…)`,
  );
} else {
  writeFileSync(new URL('../vendor/SHA256SUMS', import.meta.url), `${somas.join('\n')}\n`);
  console.log(`vendor/ atualizado com o SQLite3MC ${fonte.versao} (SQLite ${fonte.sqlite})`);
}
