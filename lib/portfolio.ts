/**
 * Helpers for bespoke portfolio outfit metadata serialization.
 * Allows rich categories, starting prices, and fabric notes to be stored
 * resiliently without requiring disruptive schema migrations.
 */

export function serializeOutfitCaption(
  caption: string,
  category?: string | null,
  startingPrice?: number | null,
  materials?: string | null
): string {
  if (!category && !startingPrice && !materials) {
    return caption.trim();
  }
  return JSON.stringify({
    caption: caption.trim() || null,
    category: category?.trim() || null,
    startingPrice: startingPrice ? Number(startingPrice) : null,
    materials: materials?.trim() || null,
  });
}

export function parseOutfitCaption(rawCaption: string | null | undefined, title?: string | null): {
  caption: string | null;
  category: string | null;
  startingPrice: number | null;
  materials: string | null;
} {
  let caption = rawCaption || null;
  let category: string | null = null;
  let startingPrice: number | null = null;
  let materials: string | null = null;

  if (rawCaption && rawCaption.startsWith('{') && rawCaption.endsWith('}')) {
    try {
      const parsed = JSON.parse(rawCaption);
      caption = parsed.caption || null;
      category = parsed.category || null;
      startingPrice = parsed.startingPrice ? Number(parsed.startingPrice) : null;
      materials = parsed.materials || null;
    } catch {
      // Fall through to plain text
    }
  }

  // Fallback category inference from title if not explicitly set
  if (!category && title) {
    const t = title.toLowerCase();
    if (t.includes('senator')) category = 'Senator';
    else if (t.includes('agbada')) category = 'Agbada';
    else if (t.includes('kaftan')) category = 'Kaftan';
    else if (t.includes('suit') || t.includes('tuxedo')) category = 'Bespoke Suit';
    else if (t.includes('two-piece') || t.includes('2-piece')) category = 'Two-Piece';
    else if (t.includes('boubou') || t.includes('bubu')) category = 'Boubou';
    else if (t.includes('safari')) category = 'Safari';
    else if (t.includes('dress') || t.includes('corset') || t.includes('skirt')) category = 'Womenswear';
  }

  return { caption, category, startingPrice, materials };
}
