/** Texto en minúsculas y sin tildes, para buscar sin importar acentos. */
export function sinTildes(texto: string): string {
  return texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}
