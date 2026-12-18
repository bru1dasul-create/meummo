// O liga/desliga do teste 3D (src/client/novo/teste3d.ts, da [arte]): a chave no endereço e a escolha guardada no
// navegador. É o único pedaço do teste 3D que roda para todo jogador que entra na caverna.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { flagIn, wants3d } from '../src/client/novo/teste3d';

/** O armazenamento do navegador, de mentira (`fail`: bloqueado, como no modo privado de alguns navegadores). */
function fakeStorage(fail = false) {
  const data = new Map<string, string>();
  const guard = (): void => {
    if (fail) throw new Error('armazenamento bloqueado');
  };
  return {
    data,
    getItem(key: string): string | null {
      guard();
      return data.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      guard();
      data.set(key, value);
    },
    removeItem(key: string): void {
      guard();
      data.delete(key);
    },
  };
}

/** Abre o jogo neste endereço (com este armazenamento). */
function at(url: string, storage = fakeStorage()) {
  const u = new URL(url, 'http://localhost:5173/');
  vi.stubGlobal('location', { search: u.search, hash: u.hash });
  vi.stubGlobal('localStorage', storage);
  return storage;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('teste 3D: a chave no endereço', () => {
  const on = (url: string): boolean => {
    const u = new URL(url, 'http://localhost:5173/');
    return flagIn(u.search, u.hash, '3d');
  };

  it('liga com ?3d e #3d, em maiúscula ou minúscula, junto de outras chaves', () => {
    for (const url of ['/?3d', '/#3d', '/?3D', '/#3D', '/?3d&fps', '/?fps&3d', '/?fps#3d', '/?3d#fps', '/?heroi=Beto#3d', '/?3d=1']) {
      expect(on(url), url).toBe(true);
    }
  });

  it('não confunde com as outras chaves do jogo', () => {
    for (const url of ['/', '/?antigo', '/?heroi', '/?heroi=Beto', '/?provisorio', '/?fps', '/?novo&provisorio', '/?a=3d', '/?x3d', '/?3dx', '/#fps']) {
      expect(on(url), url).toBe(false);
    }
  });
});

describe('teste 3D: a escolha guardada', () => {
  it('?3d liga e fica guardado; sem nada, vale o guardado; #2d desliga e apaga', () => {
    const storage = at('/?3d');
    expect(wants3d()).toBe(true);
    expect(storage.data.get('meummo.teste3d')).toBe('1');
    at('/', storage);
    expect(wants3d()).toBe(true);
    at('/#2d', storage);
    expect(wants3d()).toBe(false);
    expect(storage.data.has('meummo.teste3d')).toBe(false);
    at('/', storage);
    expect(wants3d()).toBe(false);
  });

  it('o 2d ganha do 3d no mesmo endereço', () => {
    const storage = at('/?3d#2d');
    expect(wants3d()).toBe(false);
    expect(storage.data.has('meummo.teste3d')).toBe(false);
  });

  it('com o armazenamento bloqueado, vale só o endereço', () => {
    at('/?3d', fakeStorage(true));
    expect(wants3d()).toBe(true);
    at('/', fakeStorage(true));
    expect(wants3d()).toBe(false);
    at('/?3d&2d', fakeStorage(true));
    expect(wants3d()).toBe(false);
  });

  it('quem nunca ligou não liga sem querer', () => {
    at('/?heroi=Beto');
    expect(wants3d()).toBe(false);
    at('/?novo&provisorio#fps');
    expect(wants3d()).toBe(false);
  });
});
