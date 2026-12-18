// ARQUIVO DA [ARTE]: o teste 3D (aprovado pelo dono em 17/12): a Toca da Cuca desenhada em 3D, ligada só com #3d (ou
// ?3d) no endereço e só na caverna. A escolha fica guardada neste navegador (como o ?heroi); #2d (ou ?2d) desliga. Sem
// WebGL2, sem a escolha, fora da caverna ou se o 3D não carregar, o jogo abre o desenho 2.5D de sempre.

const KEY = 'meummo.teste3d';
/** O mapa do teste (a Caverna Sagrada, com a Toca da Cuca). */
export const TEST_3D_MAP = 'caverna';

/**
 * A chave (`3d`, `2d`) está no endereço? Em maiúscula ou minúscula, depois de `?` ou de `#`, sozinha ou com outras
 * (`?3d&fps`, `?fps#3d`, `?3d#fps`): as mesmas regras do `?heroi` (classes.js), porque digitar no endereço no PC do
 * dono já deu problema.
 */
export function flagIn(search: string, hash: string, name: string): boolean {
  const where = `${search}&${hash.replace(/^#/, '')}`.toLowerCase();
  return new RegExp(`(^|[?&])${name}(=|&|$)`).test(where);
}

/** A escolha de agora: lê ?3d/#3d e ?2d/#2d do endereço (e guarda); sem nada, a guardada. O 2d ganha do 3d. */
export function wants3d(): boolean {
  if (typeof location === 'undefined') return false;
  const on = flagIn(location.search, location.hash, '3d');
  const off = flagIn(location.search, location.hash, '2d');
  try {
    if (off) localStorage.removeItem(KEY);
    else if (on) localStorage.setItem(KEY, '1');
    return localStorage.getItem(KEY) === '1';
  } catch {
    return on && !off; // (sem o armazenamento do navegador: só o endereço)
  }
}

/** O navegador tem WebGL2 (o Three.js de hoje só roda com ele)? */
function hasWebGL2(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!c.getContext('webgl2');
  } catch {
    return false;
  }
}

let loading: Promise<boolean> | null = null;
/**
 * Carrega o desenho 3D (um pedaço à parte: quem não usa o #3d não baixa nada). true = pronto (PD.View3D). Nunca falha:
 * se não carregar, dá false (e tenta de novo na próxima vez).
 */
export function load3d(): Promise<boolean> {
  if (!loading) {
    loading = hasWebGL2()
      ? import('./arte3d').then(
          () => true,
          (error: unknown) => {
            console.error('o teste 3D não carregou; fica o 2.5D', error);
            loading = null;
            return false;
          },
        )
      : Promise.resolve(false);
  }
  return loading;
}
