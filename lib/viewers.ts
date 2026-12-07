export type Viewer = { id: string; name: string; color: number };

export function validViewers(value: unknown): value is Viewer[] {
  return Array.isArray(value) && value.length >= 1 && value.length <= 5 &&
    value.every(p => p && typeof p.id === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p.id) &&
      typeof p.name === 'string' && p.name.trim().length > 0 && p.name.length <= 24 &&
      Number.isInteger(p.color) && p.color >= 0 && p.color < 5) &&
    new Set(value.map(p => p.id)).size === value.length;
}
