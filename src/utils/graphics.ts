// 内存信息并非所有浏览器都提供，缺省时仍按核心数和输入方式选取画质。
const { deviceMemory } = navigator as Navigator & { deviceMemory?: number };
export const compactGraphics = navigator.hardwareConcurrency <= 4 ||
  (deviceMemory !== undefined && deviceMemory <= 4) ||
  window.matchMedia('(pointer: coarse)').matches;
