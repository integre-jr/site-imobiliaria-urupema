// GET /api/admin/instagram/previa?imovel=<id ou ref> — tudo o que o modal de publicação precisa
// (spec 9.2): fotos do anúncio, legenda gerada pelo modelo, se já houve post e a situação da conta.
import { carregarImovel, listarFotos } from '../../../../lib/anuncios.js';
import { lerConfig } from '../../../../lib/config.js';
import { um } from '../../../../lib/db.js';
import { erro, json } from '../../../../lib/http.js';
import { TIPOS } from '../../../../lib/imoveis.js';
import { gerarLegenda, MAX_HASHTAGS, MAX_LEGENDA } from '../../../../lib/instagram/legenda.js';
import { limiteUso } from '../../../../lib/instagram/index.js';

// Chamada da capa: "À venda · Casa", "Para alugar · Chácara / Sítio"…
const CHAMADA = { venda: 'À venda', aluguel: 'Para alugar', venda_aluguel: 'Venda ou aluguel' };

export async function onRequestGet({ request, env, data }) {
  const im = await carregarImovel(env, new URL(request.url).searchParams.get('imovel'));
  if (!im) return erro('Anúncio não encontrado.', 404);
  const c = data.instagram;
  const conectado = !!c && Date.parse(c.expiraEm) > Date.now();
  let limite = null;
  if (conectado) {
    try { limite = await limiteUso(env, data.igApp, c); } catch (e) { console.error(e); }
  }
  const anterior = await um(env.DB, "SELECT criado_em, permalink FROM instagram_posts WHERE imovel_id = ? AND status = 'publicado' ORDER BY id DESC LIMIT 1", im.id);
  const cfg = await lerConfig(env);
  const temPreco = !!(im.preco_venda || im.preco_aluguel);
  return json({
    imovel: { id: im.id, ref: im.ref, titulo: im.titulo, status: im.status },
    fotos: await listarFotos(env, im.id),
    legenda: gerarLegenda(im, cfg),
    // Mesma legenda com o preço escondido, para a opção "Sem preço" do post.
    legenda_sem_preco: temPreco ? gerarLegenda({ ...im, preco_venda: null, preco_aluguel: null }, cfg) : null,
    // O que vai escrito na capa (desenhada no navegador, em postar.js).
    capa: {
      chamada: `${CHAMADA[im.finalidade] || ''} · ${TIPOS[im.tipo]?.rotulo || ''}`,
      titulo: im.titulo,
      preco_venda: im.finalidade !== 'aluguel' ? im.preco_venda : null,
      preco_aluguel: im.finalidade !== 'venda' ? im.preco_aluguel : null,
      area: im.area_util || im.area_total || null,
      local: [im.bairro, `${im.cidade}/${im.uf}`].filter(Boolean).join(' · '),
      // Fotos trazidas do site antigo têm a marca d'água dele na borda direita: o post corta essa faixa.
      cortar_marca: im.origem === 'importado',
    },
    anterior,
    modo: data.igApp.modo,
    conectado,
    conta: c?.conta ?? null,
    limite,
    max_legenda: MAX_LEGENDA,
    max_hashtags: MAX_HASHTAGS,
    pode_gerenciar: data.usuario.papel === 'admin',
  });
}
