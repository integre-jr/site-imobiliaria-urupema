// Limpa o texto que vem do site antigo. A Tecimob manda HTML escapado dentro do CDATA
// ("&lt;br&gt;"), que apareceria escrito na descrição, além de uma linha interna "Chave do anúncio".
const ENTIDADES = { lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', bull: '•', ndash: '–', mdash: '—', hellip: '…', amp: '&' };
const decodificar = (t) => t.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (tudo, e) => {
  if (e[0] !== '#') return ENTIDADES[e.toLowerCase()] ?? tudo;
  const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return n <= 0x10ffff ? String.fromCodePoint(n) : tudo;
});

export function textoImportado(bruto) {
  const comHtml = String(bruto || '').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>');
  const semTags = comHtml
    .replace(/\r\n?/g, '\n')
    .replace(/<br\s*\/?>|<\/(p|div|li|ul|ol|h[1-6])>/gi, '\n')
    .replace(/<\/?[a-z][^<>]*>/gi, '');
  return decodificar(semTags)
    .replace(/^[^\S\n]*Chave do anúncio:.*$/gim, '')
    .replace(/[^\S\n]+$|^[^\S\n]+/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
