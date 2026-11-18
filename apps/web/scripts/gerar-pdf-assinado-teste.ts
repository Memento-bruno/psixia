// Gera os PDFs assinados INVENTADOS dos testes (tests/arquivos/assinado-*.pdf), como sai do
// assinador do gov.br: dicionário /Sig com /ByteRange e /Contents (PKCS#7 destacado). As
// autoridades certificadoras e as pessoas são de mentira; nada aqui é certificado de verdade.
// Precisa do openssl. Uso: pnpm --filter @psixia/web exec tsx scripts/gerar-pdf-assinado-teste.ts
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const pasta = mkdtempSync(join(tmpdir(), 'pdf-assinado-'));
const ssl = (...args: string[]) => execFileSync('openssl', args, { cwd: pasta, stdio: 'pipe' });
const LUGAR = 8192; // bytes reservados para a assinatura (em hexa, o dobro)

function certificados(prefixo: string, ac: string, pessoa: string, ec: boolean) {
  const chave = (arq: string) =>
    ec
      ? ssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', arq)
      : ssl('genrsa', '-out', arq, '2048');
  chave(`${prefixo}-ac.key`);
  ssl(
    'req',
    '-x509',
    '-new',
    '-utf8',
    '-key',
    `${prefixo}-ac.key`,
    '-days',
    '3650',
    '-subj',
    `/C=BR/O=Teste Inventado/CN=${ac}`,
    '-out',
    `${prefixo}-ac.crt`,
  );
  chave(`${prefixo}.key`);
  ssl(
    'req',
    '-new',
    '-utf8',
    '-key',
    `${prefixo}.key`,
    '-subj',
    `/C=BR/O=Teste Inventado/CN=${pessoa}`,
    '-out',
    `${prefixo}.csr`,
  );
  ssl(
    'x509',
    '-req',
    '-in',
    `${prefixo}.csr`,
    '-CA',
    `${prefixo}-ac.crt`,
    '-CAkey',
    `${prefixo}-ac.key`,
    '-CAcreateserial',
    '-days',
    '3650',
    '-out',
    `${prefixo}.crt`,
  );
}

/** Assina `partes` (o PDF sem o miolo do /Contents) com o certificado de `prefixo`. */
function assinar(prefixo: string, partes: Buffer): string {
  writeFileSync(join(pasta, 'dados.bin'), partes);
  ssl(
    'cms',
    '-sign',
    '-binary',
    '-md',
    'sha256',
    '-in',
    'dados.bin',
    '-signer',
    `${prefixo}.crt`,
    '-inkey',
    `${prefixo}.key`,
    '-certfile',
    `${prefixo}-ac.crt`,
    '-outform',
    'DER',
    '-out',
    'assinatura.der',
  );
  const hex = readFileSync(join(pasta, 'assinatura.der')).toString('hex');
  if (hex.length > LUGAR * 2) throw new Error('assinatura maior que o lugar reservado');
  return hex.padEnd(LUGAR * 2, '0');
}

/** Junta ao PDF `antes` um objeto de assinatura e assina tudo (atualização incremental). */
function comAssinatura(antes: string, numObj: number, prefixo: string, quando: string): Buffer {
  const marca = '/ByteRange [0 0000000000 0000000000 0000000000]';
  const obj =
    `${numObj} 0 obj\n<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /adbe.pkcs7.detached\n` +
    `${marca}\n/M (D:${quando})\n/Contents <${'0'.repeat(LUGAR * 2)}> >>\nendobj\n`;
  const inicioObj = Buffer.byteLength(antes, 'latin1');
  let texto = antes + obj;
  texto += `xref\n${numObj} 1\n${String(inicioObj).padStart(10, '0')} 00000 n \ntrailer\n<< /Size ${numObj + 1} /Root 1 0 R >>\nstartxref\n${Buffer.byteLength(texto, 'latin1')}\n%%EOF\n`;
  const buf = Buffer.from(texto, 'latin1');
  const a = buf.indexOf('/Contents <', inicioObj) + '/Contents '.length;
  const b = a + LUGAR * 2 + 2;
  const faixa = `/ByteRange [0 ${String(a).padStart(10, '0')} ${String(b).padStart(10, '0')} ${String(buf.length - b).padStart(10, '0')}]`;
  buf.write(faixa, buf.indexOf(marca, inicioObj), 'latin1');
  const hex = assinar(prefixo, Buffer.concat([buf.subarray(0, a), buf.subarray(b)]));
  buf.write(hex, a + 1, 'latin1');
  return buf;
}

function pdfBase(): string {
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> >>',
    '<< /Length 60 >>\nstream\nBT /F1 14 Tf 72 760 Td (Documento inventado para teste) Tj ET\nendstream',
  ];
  let t = '%PDF-1.7\n%\xe2\xe3\xcf\xd3\n';
  const pos: number[] = [];
  objs.forEach((o, i) => {
    pos.push(Buffer.byteLength(t, 'latin1'));
    t += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(t, 'latin1');
  t += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const p of pos) t += `${String(p).padStart(10, '0')} 00000 n \n`;
  t += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return t;
}

certificados(
  'govbr',
  'AC Inventada do Governo Federal do Brasil (teste)',
  'JOANA INVENTADA ARAÚJO:00000000000',
  false,
);
certificados('ec', 'AC Inventada de Teste', 'Paciente Inventado de Souza', true);

const destino = join(import.meta.dirname, '..', 'tests', 'arquivos');
const um = comAssinatura(pdfBase(), 5, 'govbr', "20261106143000-03'00'");
writeFileSync(join(destino, 'assinado-govbr-inventado.pdf'), um);
// A psicóloga assinou e depois o paciente também (com outro certificado, de curva elíptica).
const dois = comAssinatura(um.toString('latin1'), 6, 'ec', "20261107090000-03'00'");
writeFileSync(join(destino, 'assinado-duas-pessoas-inventado.pdf'), dois);
rmSync(pasta, { recursive: true, force: true });
console.log(`PDFs assinados de teste em ${destino}`);
