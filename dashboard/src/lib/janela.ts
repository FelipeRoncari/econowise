/**
 * Trecho que vale a pena desenhar quando nem tudo cabe na tela: o que se vê e meia tela, ou mais, para cada lado. Um ano por dia tem 365
 * períodos, e desenhar todos travava a página por segundos.
 * Anda em blocos, para não redesenhar a cada pixel rolado. Cada bloco começa num múltiplo de `passo` (rótulo de tantos em tantos períodos).
 *
 * `visiveis`: quantos cabem na tela. `primeiro`: o primeiro à vista, com fração. Devolve [de, ate), sem o último.
 */
export function janela(total: number, visiveis: number, primeiro: number, passo = 1): [number, number] {
  const bloco = Math.max(1, Math.ceil(visiveis / 2 / passo)) * passo
  const de = Math.max(0, Math.floor(primeiro / bloco) - 1) * bloco
  return [de, Math.min(total, de + 5 * bloco)]
}
