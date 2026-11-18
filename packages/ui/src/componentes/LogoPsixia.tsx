// O papagaio-do-mar do Psixia (2026-10-23), redesenhado em vetor a partir do LOGO.png do Bruno.
// Fica no próprio código: abre sem internet e pega a cor do tema (currentColor).
const CAMINHO =
  'M85 807C174 798 280 749 340 689C372 656 391 623 400 584C404 568 404 523 400 509C392 478 379 452 357 428C332 401 306 382 250 353C199 326 186 317 163 296C148 281 140 270 133 256C120 230 119 197 130 170C150 122 197 84 248 74C259 71 290 70 303 72C362 79 414 114 428 158C438 187 435 228 422 268C408 308 387 335 355 352C347 357 347 358 353 360C377 369 430 371 464 365C504 357 568 335 582 324C600 310 591 267 560 221C540 191 500 146 448 94C397 45 354 21 294 10C279 8 229 8 213 11C97 32 15 125 9 240C8 253 8 353 8 520L8 780L11 785C17 798 26 805 42 807C51 808 73 808 85 807ZM327 197C338 193 343 186 345 175C348 155 336 140 316 140C294 140 280 159 288 180C290 186 298 196 304 198C310 200 321 199 327 197Z';

export function LogoPsixia({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 599 816" className={className} aria-hidden="true" focusable="false">
      <path fill="currentColor" fillRule="evenodd" d={CAMINHO} />
    </svg>
  );
}

/** O logo branco num círculo da cor da clínica (sempre redondo, pedido do Bruno em 26/10). */
export function SeloPsixia({ tamanho = 32 }: { tamanho?: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-primaria text-sobre-primaria"
      style={{ width: tamanho, height: tamanho }}
    >
      <LogoPsixia className="h-[62%]" />
    </span>
  );
}
