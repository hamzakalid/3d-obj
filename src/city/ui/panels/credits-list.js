// No DOM here.
/** One shape for what the parts of the city wrote down in their own ways. */
export function entries(raw) {
  const list = Array.isArray(raw) ? raw : raw?.works ?? raw?.items ?? raw?.files ?? [], text = v => (typeof v === 'string' ? v : Array.isArray(v) ? v.filter(i => typeof i === 'string').join(', ') : ''), out = new Map();
  for (const i of list) {
    if (!i || typeof i !== 'object') continue;
    const one = {name: text(i.name) || text(i.title) || text(i.what) || text(i.id), author: text(i.author) || text(i.by), url: [i.url, i.address, i.source, i.link].map(text).find(u => /^https:\/\//.test(u)) ?? '', licence: text(i.licence) || text(i.license)};
    if (one.name) out.set(`${one.name}|${one.author}|${one.url}`, one);
  }
  return [...out.values()];
}
