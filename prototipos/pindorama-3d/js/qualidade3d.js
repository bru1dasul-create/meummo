// A qualidade do teste 3D (etapa 2; [arte], 23/12): três níveis fixos e a descida automática, numa conta pura (os
// testes rodam em node).
//
// `?q3d=alta`, `media` ou `baixa` fixa o nível (e desliga o automático). Sem nada, começa na alta (a nitidez do 2.5D) e
// só desce: depois de 5 s de 3D (os desenhos já compilados), a cada 3 s olha a mediana do tempo entre quadros; passou de
// 28 ms (abaixo de uns 36 quadros por segundo: com a tela de 60 Hz, preso em 30), desce um nível. Nunca sobe na mesma
// sessão (sem gangorra): quem quiser tentar de novo recarrega a página.

export const LEVELS = ['alta', 'media', 'baixa'];
/** A densidade da tela WebGL de cada nível (no máximo a do aparelho; a do 2.5D é até 2). */
export const LEVEL_DPR = { alta: 2, media: 1.5, baixa: 1.25 };
const OLD = { 1: 'alta', 2: 'media', 3: 'baixa' };

/** O nível pedido no endereço (`?q3d=alta`; o 1, 2 e 3 de antes também valem) ou null. */
export function levelFromUrl(text) {
  const m = /[?&#]q3d=([a-z0-9]+)/i.exec(text || '');
  if (!m) return null;
  const v = m[1].toLowerCase();
  return LEVELS.includes(v) ? v : OLD[v] || null;
}

/** Quanto esperar (ms) antes de medir, o tamanho de cada janela de medida e o limite da mediana. */
export const AUTO = { waitMs: 5000, windowMs: 3000, limitMs: 28 };

/** A descida automática: `note(intervalo, agora)` a cada quadro 3D; devolve o novo nível quando desce, senão null. */
export class AutoQuality {
  constructor(level = 'alta', fixed = false) {
    this.level = level;
    this.fixed = fixed;
    this.start = null;
    this.windowStart = null;
    this.samples = [];
    this.drops = 0;
  }

  note(intervalMs, now) {
    if (this.fixed) return null;
    if (this.start === null) this.start = now;
    if (now - this.start < AUTO.waitMs) return null;
    if (this.windowStart === null) this.windowStart = now;
    // (um intervalo enorme é a aba que ficou parada, não o desenho)
    if (intervalMs > 0 && intervalMs < 500) this.samples.push(intervalMs);
    if (now - this.windowStart < AUTO.windowMs) return null;
    const med = median(this.samples);
    this.samples = [];
    this.windowStart = now;
    const i = LEVELS.indexOf(this.level);
    if (med > AUTO.limitMs && i < LEVELS.length - 1) {
      this.level = LEVELS[i + 1];
      this.drops++;
      return this.level;
    }
    return null;
  }

  /** Recomeça a espera (o 3D parou e voltou: saiu da Toca, foi ver o 2.5D). */
  pause() {
    this.start = null;
    this.windowStart = null;
    this.samples = [];
  }
}

export function median(list) {
  if (!list.length) return 0;
  const s = [...list].sort((a, b) => a - b);
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
}
