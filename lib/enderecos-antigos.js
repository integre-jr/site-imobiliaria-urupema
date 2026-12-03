// Endereços do site antigo (Tecimob) → páginas do site novo, com 301 (o Google transfere a posição).
// Só têm efeito depois que o domínio imoveisemurupema.com.br apontar para este site.
//   /imovel/<nome>/<código>      → /imovel/UR-xxxx (o código antigo ficou em imoveis.id_externo na importação)
//   /comprar|alugar/<tipo>/<cidade> → /imoveis?finalidade=…&tipo=…
// /sobre, /contato, /financie e /negocie têm o mesmo endereço nos dois sites.
import { um } from './db.js';
import { SQL_PUBLICO } from './imoveis.js';

const TIPOS_ANTIGOS = {
  casa: 'casa', apartamento: 'apartamento', chacara: 'chacara', sitio: 'chacara', fazenda: 'chacara',
  terreno: 'terreno', area: 'terreno', pousada: 'comercial', 'sala-comercial': 'sala',
};

const mover = (request, caminho) => Response.redirect(new URL(caminho, request.url).href, 301);

export async function imovelAntigo(env, request, codigo) {
  const im = /^\d{1,7}$/.test(codigo)
    ? await um(env.DB, `SELECT i.ref FROM imoveis i WHERE i.origem = 'importado' AND i.id_externo = ? AND ${SQL_PUBLICO}`, codigo)
    : null;
  return mover(request, im ? `/imovel/${im.ref}` : '/imoveis');   // vendido ou fora do site → listagem
}

export function listagemAntiga(request, finalidade, partes) {
  const q = new URLSearchParams({ finalidade });
  const tipo = TIPOS_ANTIGOS[partes?.[0]];
  if (tipo) q.set('tipo', tipo);
  return mover(request, `/imoveis?${q}`);
}
