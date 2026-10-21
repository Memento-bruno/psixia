// Kit de recuperação (Fase 3): as 24 palavras numeradas e o QR com as mesmas palavras, para
// imprimir e guardar em papel. Os dados chegam por sys.inputs.dados (JSON) e o QR por sys.inputs.qr.

#let d = json(bytes(sys.inputs.dados))

#set document(title: "Kit de recuperação do PsiEasy")
#set page(paper: "a4", margin: (x: 2.2cm, y: 2cm))
#set text(font: "Inter", size: 11pt, lang: "pt", region: "BR")
#set par(leading: 0.7em)

#text(size: 18pt, weight: "bold", fill: rgb("#2549b8"))[Kit de recuperação do PsiEasy]
#v(-0.4em)
#text(fill: rgb("#5b6170"))[Feito em #d.criadoEm]

#v(0.6em)
#rect(width: 100%, inset: 10pt, radius: 6pt, fill: rgb("#fff4e0"), stroke: none)[
  *Guarde esta folha em papel, num lugar seguro e longe do computador.* Com estas palavras é
  possível abrir todos os dados dos pacientes, sem a senha. Não fotografe, não mande por
  mensagem e não deixe este arquivo no computador nem na nuvem: depois de imprimir, apague-o.
]

#v(0.8em)
#grid(
  columns: (1fr, auto),
  column-gutter: 1cm,
  grid(
    columns: (1fr, 1fr, 1fr),
    row-gutter: 0.9em,
    column-gutter: 0.6em,
    ..d.palavras.enumerate().map(((i, p)) => [
      #box(width: 1.6em, align(right, text(fill: rgb("#5b6170"), str(i + 1) + ".")))
      #h(0.3em)
      #text(size: 13pt, weight: "bold", p)
    ]),
  ),
  align(center)[
    #image(sys.inputs.qr, width: 4.2cm)
    #text(size: 8pt, fill: rgb("#5b6170"))[As mesmas 24 palavras]
  ],
)

#v(1.2em)
== Quando usar
- *Esqueceu a senha:* na tela de bloqueio, toque em "Esqueci a senha" e digite as 24 palavras na
  ordem. Depois, crie uma senha nova.
- *Perdeu ou trocou de aparelho* (com a sincronização ligada): no aparelho novo, toque em "Já uso
  o PsiEasy em outro aparelho", entre na mesma conta de nuvem e escolha "Esqueci a senha".

== Importante
- Só vale o kit mais recente. Se fizer um kit novo, rasgue este.
- Sem a senha e sem este kit, ninguém consegue abrir os dados, nem o suporte do PsiEasy.
