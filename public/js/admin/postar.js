// Modal "Postar no Instagram" (spec 9.2): capa com a identidade do site + 0, 2 ou 4 fotos do anúncio,
// com ou sem preço; revisar a legenda e publicar. O navegador gera cada imagem em 1080×1350
// (4:5, o formato vertical do feed), envia para /api/admin/instagram/midias, cria o post (/publicar)
// e acompanha até sair (/concluir).
// Usado pela lista de anúncios, pelo formulário do anúncio e pela página do imóvel.
import { api, ErroApi, irParaLogin, toast } from './api.js';

const W = 1080;
const H = 1350;
const MAX_BYTES = 950 * 1024;   // o servidor aceita até 1 MB por imagem

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

const dataBR = (iso) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
const contarHashtags = (t) => (t.match(/#[^\s#]+/g) || []).length;

// Cores e fontes do site (styles.css).
const COR = { forest: '#1E3A2B', forest900: '#16281E', gold: '#C6A34E', creme: '#FAF9F6', branco: '#FFFFFF' };
const DISPLAY = '"Plus Jakarta Sans", system-ui, sans-serif';
const CORPO = 'Inter, system-ui, sans-serif';
const milhar = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const m2 = (n) => String(Math.round(n * 100) / 100).replace('.', ',') + ' m²';

async function abrirImagem(url) {
  let res;
  try {
    res = await fetch(url, { credentials: 'same-origin' });
  } catch {
    throw new Error('Não consegui abrir uma das fotos. Confira a internet e tente de novo.');
  }
  if (!res.ok) throw new Error('Não consegui abrir uma das fotos do anúncio.');
  return createImageBitmap(await res.blob());
}

// Desenha a foto cobrindo o quadro inteiro (corta as bordas, mantém o centro).
// cortarMarca: ignora os 12% da direita, onde o site antigo carimbou a marca d'água
// (um quadrado de 10% da largura, colado na borda, no meio da altura).
function cobrir(ctx, bmp, cortarMarca) {
  const sw = cortarMarca ? bmp.width * 0.88 : bmp.width;
  const sh = bmp.height;
  const escala = Math.max(W / sw, H / sh);
  const w = sw * escala;
  const h = sh * escala;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, sw, sh, (W - w) / 2, (H - h) / 2, w, h);
}

async function paraJpeg(canvas) {
  for (const q of [0.88, 0.78, 0.66]) {
    const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', q));
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  throw new Error('Uma das fotos ficou grande demais para o Instagram.');
}

const novoCanvas = () => {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  return [canvas, canvas.getContext('2d')];
};

// Foto do carrossel → JPEG 1080×1350, cobrindo o quadro.
async function gerar45(url, cortarMarca) {
  const bmp = await abrirImagem(url);
  try {
    const [canvas, ctx] = novoCanvas();
    cobrir(ctx, bmp, cortarMarca);
    return await paraJpeg(canvas);
  } finally {
    bmp.close?.();
  }
}

function pilula(ctx, x, y, w, h) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
  ctx.fill();
}

// Diminui a fonte até o texto caber na largura.
function caber(ctx, texto, peso, tamanho, familia, largura) {
  let t = tamanho;
  do { ctx.font = `${peso} ${t}px ${familia}`; t -= 2; } while (ctx.measureText(texto).width > largura && t > 20);
}

// Quebra o texto em até "max" linhas que caibam na largura (a última ganha reticências).
function linhas(ctx, texto, largura, max) {
  const palavras = texto.split(/\s+/);
  const out = [];
  let atual = '';
  for (const p of palavras) {
    const teste = atual ? atual + ' ' + p : p;
    if (ctx.measureText(teste).width <= largura || !atual) atual = teste;
    else { out.push(atual); atual = p; }
  }
  if (atual) out.push(atual);
  if (out.length > max) {
    out.length = max;
    while (ctx.measureText(out[max - 1] + '…').width > largura) out[max - 1] = out[max - 1].replace(/\s*\S+$/, '');
    out[max - 1] += '…';
  }
  return out;
}

function iconeArea(ctx, x, y, s) {          // quadrado de cantos, como nas plantas
  const c = s * 0.32;
  ctx.beginPath();
  for (const [px, py, dx, dy] of [[x, y, 1, 1], [x + s, y, -1, 1], [x, y + s, 1, -1], [x + s, y + s, -1, -1]]) {
    ctx.moveTo(px + dx * c, py);
    ctx.lineTo(px, py);
    ctx.lineTo(px, py + dy * c);
  }
  ctx.stroke();
}

function iconePino(ctx, x, y, s) {
  const r = s * 0.36;
  const cx = x + s / 2;
  const cy = y + r + 1;
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI * 0.85, Math.PI * 0.15);
  ctx.lineTo(cx, y + s);
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.38, 0, Math.PI * 2);
  ctx.stroke();
}

let logo;
const carregarLogo = () => (logo ||= abrirImagem('/imagens/logo_urupema_icon.png').catch(() => null));

// Capa do post: a foto principal inteira, a marca no alto e um painel verde com finalidade,
// preço (opcional), área e localização. Mesmas cores e fontes do site.
async function gerarCapa(url, capa, ref, comPreco) {
  await Promise.all([
    document.fonts.load(`800 80px ${DISPLAY}`), document.fonts.load(`700 30px ${DISPLAY}`), document.fonts.load(`500 34px ${CORPO}`),
  ]).catch(() => {});
  const [bmp, marca] = await Promise.all([abrirImagem(url), carregarLogo()]);
  try {
    const [canvas, ctx] = novoCanvas();
    cobrir(ctx, bmp, capa.cortar_marca);

    // Sombra suave no alto (a marca aparece em qualquer foto) e o painel verde embaixo.
    let g = ctx.createLinearGradient(0, 0, 0, 260);
    g.addColorStop(0, 'rgba(22,40,30,.45)');
    g.addColorStop(1, 'rgba(22,40,30,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, 260);
    g = ctx.createLinearGradient(0, 760, 0, 1010);
    g.addColorStop(0, 'rgba(22,40,30,0)');
    g.addColorStop(1, 'rgba(22,40,30,.97)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 760, W, 250);
    ctx.fillStyle = 'rgba(22,40,30,.97)';
    ctx.fillRect(0, 1009, W, H - 1009);

    // Marca: pílula creme com o ícone e o nome, como no topo do site.
    ctx.font = `800 30px ${DISPLAY}`;
    const wNome = ctx.measureText('URUPEMA').width;
    ctx.font = `700 13px ${DISPLAY}`;
    ctx.letterSpacing = '3px';
    const wSub = ctx.measureText('NEGÓCIOS IMOBILIÁRIOS').width;
    const wIcone = marca ? 54 * (marca.width / marca.height) : 0;
    const wPilula = 28 + wIcone + (marca ? 16 : 0) + Math.max(wNome, wSub) + 32;
    ctx.fillStyle = COR.creme;
    pilula(ctx, 56, 56, wPilula, 96);
    if (marca) ctx.drawImage(marca, 84, 77, wIcone, 54);
    const xt = 84 + wIcone + (marca ? 16 : 0);
    ctx.fillStyle = COR.forest;
    ctx.textBaseline = 'alphabetic';
    ctx.letterSpacing = '0px';
    ctx.font = `800 30px ${DISPLAY}`;
    ctx.fillText('URUPEMA', xt, 104);
    ctx.font = `700 13px ${DISPLAY}`;
    ctx.letterSpacing = '3px';
    ctx.fillStyle = '#6B7075';
    ctx.fillText('NEGÓCIOS IMOBILIÁRIOS', xt, 128);
    ctx.letterSpacing = '0px';

    // Chamada dourada: "À VENDA · CASA".
    const X = 64;
    const largura = W - 2 * X;
    ctx.font = `800 26px ${DISPLAY}`;
    ctx.letterSpacing = '2px';
    const chamada = capa.chamada.toUpperCase();
    const wCh = ctx.measureText(chamada).width + 48;
    ctx.fillStyle = COR.gold;
    pilula(ctx, X, 940, wCh, 56);
    ctx.fillStyle = COR.forest900;
    ctx.fillText(chamada, X + 24, 978);
    ctx.letterSpacing = '0px';

    // Preço (ou o título, quando vai sem preço).
    const venda = comPreco && capa.preco_venda;
    const aluguel = comPreco && !venda && capa.preco_aluguel;
    if (venda || aluguel) {
      const valor = 'R$ ' + milhar(venda || aluguel);
      caber(ctx, valor, 800, 92, DISPLAY, largura - (aluguel ? 110 : 0));
      ctx.fillStyle = COR.gold;
      ctx.fillText(valor, X, 1110);
      if (aluguel) {
        const w = ctx.measureText(valor).width;
        ctx.font = `600 40px ${DISPLAY}`;
        ctx.fillStyle = COR.branco;
        ctx.fillText('/mês', X + w + 10, 1110);
      }
    } else {
      ctx.font = `700 50px ${DISPLAY}`;
      ctx.fillStyle = COR.branco;
      const ls = linhas(ctx, capa.titulo, largura, 2);
      ls.forEach((l, i) => ctx.fillText(l, X, (ls.length === 1 ? 1100 : 1068) + i * 60));
    }

    // Área e localização, com ícones dourados.
    ctx.strokeStyle = COR.gold;
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.font = `500 34px ${CORPO}`;
    ctx.fillStyle = COR.branco;
    let x = X;
    const yTexto = 1196;
    if (capa.area) {
      iconeArea(ctx, x, yTexto - 30, 34);
      ctx.fillText(m2(capa.area), x + 50, yTexto);
      x += 50 + ctx.measureText(m2(capa.area)).width + 44;
    }
    if (capa.local) {
      iconePino(ctx, x, yTexto - 32, 34);
      const resto = W - X - x - 48;
      caber(ctx, capa.local, 500, 34, CORPO, resto);
      ctx.fillText(capa.local, x + 46, yTexto);
    }

    // Linha dourada fina e o código do imóvel.
    ctx.fillStyle = 'rgba(198,163,78,.55)';
    ctx.fillRect(X, 1246, largura, 2);
    ctx.font = `600 24px ${DISPLAY}`;
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.fillText('Fale com a Urupema · link na bio', X, 1296);
    ctx.textAlign = 'right';
    ctx.fillText(ref, W - X, 1296);
    ctx.textAlign = 'left';

    return await paraJpeg(canvas);
  } finally {
    bmp.close?.();
  }
}

// Fotos do post: 1 = só a capa; 3 = capa, a do meio e a última; 5 = capa e mais 4 espalhadas pelo anúncio.
function escolherFotos(fotos, n) {
  const ult = fotos.length - 1;
  const pos = n === 1 ? [0] : n === 3 ? [0, Math.round(ult / 2), ult] : [0, Math.round(ult / 4), Math.round(ult / 2), Math.round((3 * ult) / 4), ult];
  return [...new Set(pos)].map((i) => fotos[i]);
}

async function enviarMidias(blobs) {
  const dados = new FormData();
  blobs.forEach((b, i) => dados.append('f', b, `post-${i + 1}.jpg`));
  let r;
  try {
    r = await fetch('/api/admin/instagram/midias', { method: 'POST', headers: { 'X-Urupema': '1' }, body: dados, credentials: 'same-origin' });
  } catch {
    throw new ErroApi('Sem conexão. Confira a internet e tente de novo.', 0);
  }
  const corpo = await r.json().catch(() => ({}));
  if (r.status === 401) irParaLogin();
  if (!r.ok) throw new ErroApi(corpo.erro || 'Não foi possível enviar as fotos.', r.status);
  return corpo.ids;
}

export async function abrirPostInstagram(idOuRef) {
  const dlg = el('dialog', 'adm-dialog ig-post');
  dlg.setAttribute('aria-labelledby', 'ig-post-titulo');
  const titulo = el('h2', '', 'Postar no Instagram');
  titulo.id = 'ig-post-titulo';
  const corpo = el('div', 'ig-post__corpo');
  corpo.append(el('p', 'gaveta__intro', 'Carregando…'));
  dlg.append(titulo, corpo);
  document.body.append(dlg);
  let ocupado = false;
  dlg.addEventListener('cancel', (e) => { if (ocupado) e.preventDefault(); });   // não fecha no meio da publicação
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();

  let pv;
  try {
    pv = await api(`/api/admin/instagram/previa?imovel=${encodeURIComponent(idOuRef)}`);
  } catch {
    dlg.close();
    return;
  }
  titulo.textContent = `Postar ${pv.imovel.ref} no Instagram`;

  const fechar = el('button', 'btn btn--outline btn--sm', 'Fechar');
  fechar.type = 'button';
  fechar.addEventListener('click', () => dlg.close());
  const rodapeSimples = () => { const d = el('div', 'adm-form__acoes'); d.append(fechar); return d; };

  const demo = () => {
    const p = el('p', 'ig-demo');
    p.append(el('span', 'tag tag--admin', 'Modo demonstração'), ' O post é simulado: nada vai para o Instagram de verdade.');
    return p;
  };

  // ---------- Impedimentos ----------
  const avisos = [];
  if (!pv.conectado) {
    avisos.push(pv.pode_gerenciar
      ? 'Nenhuma conta do Instagram conectada. Conecte a conta da imobiliária na gaveta Instagram e tente de novo.'
      : 'Nenhuma conta do Instagram conectada. Peça ao administrador para conectar a conta na gaveta Instagram.');
  }
  if (!['ativo', 'reservado'].includes(pv.imovel.status)) avisos.push('Publique o anúncio no site antes de postar: o post leva as pessoas para a página dele.');
  if (!pv.fotos.length) avisos.push('Este anúncio ainda não tem fotos. Adicione pelo menos uma.');
  if (avisos.length) {
    corpo.replaceChildren(...(pv.modo === 'mock' ? [demo()] : []), ...avisos.map((a) => el('p', 'form-erro', a)));
    corpo.querySelectorAll('.form-erro').forEach((e) => { e.hidden = false; });
    if (!pv.conectado && pv.pode_gerenciar) {
      const ir = el('button', 'btn btn--primary btn--sm', 'Abrir gaveta Instagram');
      ir.type = 'button';
      ir.addEventListener('click', () => { dlg.close(); document.dispatchEvent(new CustomEvent('urupema:abrir-instagram')); });
      const acoes = rodapeSimples();
      acoes.prepend(ir);
      corpo.append(acoes);
    } else {
      corpo.append(rodapeSimples());
    }
    return;
  }

  // ---------- Formulário ----------
  const form = el('form', 'adm-form');
  form.noValidate = true;
  const erroBox = el('div', 'form-erro');
  erroBox.setAttribute('role', 'alert');
  erroBox.hidden = true;

  const info = el('p', 'gaveta__intro');
  info.textContent = `Conta ${pv.conta || 'conectada'}` + (pv.limite ? ` · ${pv.limite.usados} de ${pv.limite.limite} posts usados nas últimas 24 h` : '');
  if (pv.anterior) {
    info.append(el('br'), `Este imóvel já foi postado em ${dataBR(pv.anterior.criado_em)}. Vai sair um post novo (repost).`);
  }

  // Opções do post: quantas fotos (1, 3 ou 5) e se a capa mostra o preço. A prévia mostra como vai ficar.
  const temPreco = !!(pv.capa.preco_venda || pv.capa.preco_aluguel);
  const grupoFotos = el('fieldset', 'ig-post__fotos');
  grupoFotos.append(el('legend', '', 'Como vai ficar o post'));

  const radios = (nome, opcoes, marcado) => {
    const d = el('div', 'ig-opcoes');
    for (const [valor, rotulo, desligado] of opcoes) {
      const lbl = el('label', 'check');
      const r = el('input');
      r.type = 'radio';
      r.name = nome;
      r.value = valor;
      r.checked = valor === marcado;
      r.disabled = !!desligado;
      lbl.append(r, ' ' + rotulo);
      d.append(lbl);
    }
    return d;
  };
  const nFotos = pv.fotos.length;
  const qtdPadrao = nFotos >= 3 ? '3' : '1';
  const optQtd = radios('ig-qtd', [
    ['1', '1 foto (só a capa)'],
    ['3', '3 fotos', nFotos < 3],
    ['5', '5 fotos', nFotos < 5],
  ], qtdPadrao);
  const optPreco = radios('ig-preco', [['sim', 'Com preço', !temPreco], ['nao', 'Sem preço']], temPreco ? 'sim' : 'nao');
  const linhaOpcoes = el('div', 'ig-opcoes__linha');
  const bloco = (rotulo, conteudo) => { const b = el('div'); b.append(el('strong', 'ig-opcoes__rotulo', rotulo), conteudo); return b; };
  linhaOpcoes.append(bloco('Fotos', optQtd), bloco('Preço na capa', optPreco));

  const previa = el('ul', 'ig-previa');
  const contFotos = el('span', 'hint');
  const qtd = () => Number(form.elements['ig-qtd'].value);
  const comPreco = () => form.elements['ig-preco'].value === 'sim';
  const escolhidas = () => escolherFotos(pv.fotos, qtd());

  let urlCapa = null;
  let geracao = 0;
  async function atualizarPrevia() {
    const minha = ++geracao;
    const fotos = escolhidas();
    contFotos.textContent = fotos.length === 1
      ? 'Post simples: só a capa.'
      : `Carrossel com ${fotos.length} imagens: a capa e mais ${fotos.length - 1} fotos do anúncio (a do meio e a última${fotos.length > 3 ? ', e mais duas entre elas' : ''}).`;
    const itens = fotos.map((f, i) => {
      const li = el('li', i ? 'ig-previa__foto' : 'ig-previa__capa');
      const img = el('img');
      img.alt = i ? `Foto ${i + 1} do post` : 'Capa do post';
      if (i) img.src = f.p;
      li.append(img, el('span', 'ig-foto__n', String(i + 1)));
      return li;
    });
    previa.replaceChildren(...itens);
    try {
      const blob = await gerarCapa(fotos[0].g, pv.capa, pv.imovel.ref, comPreco());
      if (minha !== geracao) return;
      if (urlCapa) URL.revokeObjectURL(urlCapa);
      urlCapa = URL.createObjectURL(blob);
      itens[0].querySelector('img').src = urlCapa;
    } catch (err) {
      if (minha === geracao) contFotos.textContent = err.message;
    }
  }
  grupoFotos.append(linhaOpcoes, previa, contFotos);

  const campoLegenda = el('div', 'form-field');
  const lblLeg = el('label', '', 'Legenda');
  lblLeg.htmlFor = 'ig-post-legenda';
  const legenda = el('textarea', 'textarea');
  legenda.id = 'ig-post-legenda';
  legenda.name = 'legenda';
  legenda.rows = 10;
  legenda.maxLength = pv.max_legenda;
  legenda.value = pv.legenda;
  const contLeg = el('span', 'hint');
  const contar = () => {
    const n = contarHashtags(legenda.value);
    contLeg.textContent = `${legenda.value.length} de ${pv.max_legenda} caracteres · ${n} de ${pv.max_hashtags} hashtags`;
    contLeg.classList.toggle('is-alerta', n > pv.max_hashtags);
  };
  legenda.addEventListener('input', contar);
  contar();
  grupoFotos.addEventListener('change', (e) => {
    if (e.target.name === 'ig-preco' && pv.legenda_sem_preco) {
      const [de, para] = comPreco() ? [pv.legenda_sem_preco, pv.legenda] : [pv.legenda, pv.legenda_sem_preco];
      if (legenda.value === de) { legenda.value = para; contar(); }
    }
    atualizarPrevia();
  });
  dlg.addEventListener('close', () => { if (urlCapa) URL.revokeObjectURL(urlCapa); });
  campoLegenda.append(lblLeg, legenda, contLeg);

  const progresso = el('p', 'ig-post__progresso');
  progresso.setAttribute('aria-live', 'polite');
  const acoes = el('div', 'adm-form__acoes');
  const publicar = el('button', 'btn btn--primary btn--sm', 'Publicar no Instagram');
  publicar.type = 'submit';
  acoes.append(fechar, publicar);

  form.append(erroBox, info, grupoFotos, campoLegenda, progresso, acoes);
  corpo.replaceChildren(...(pv.modo === 'mock' ? [demo()] : []), form);
  atualizarPrevia();

  // Reaproveita as imagens já enviadas se a pessoa tentar de novo com as mesmas fotos.
  let cache = { chave: '', ids: null };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    erroBox.hidden = true;
    const fotos = escolhidas();
    if (!legenda.value.trim()) { mostrar('Escreva a legenda do post.'); return; }
    if (contarHashtags(legenda.value) > pv.max_hashtags) { mostrar(`Use no máximo ${pv.max_hashtags} hashtags.`); return; }

    ocupado = true;
    form.querySelectorAll('button, input, textarea').forEach((b) => { b.disabled = true; });
    try {
      const chave = fotos.map((f) => f.id).join(',') + (comPreco() ? ':preco' : '');
      if (cache.chave !== chave) {
        const blobs = [];
        for (const [i, f] of fotos.entries()) {
          progresso.textContent = i ? `Preparando a foto ${i + 1} de ${fotos.length}…` : 'Preparando a capa…';
          blobs.push(i ? await gerar45(f.g, pv.capa.cortar_marca) : await gerarCapa(f.g, pv.capa, pv.imovel.ref, comPreco()));
        }
        progresso.textContent = 'Enviando as fotos…';
        cache = { chave, ids: await enviarMidias(blobs) };
      }
      progresso.textContent = 'Enviando o post ao Instagram…';
      const p = await api('/api/admin/instagram/publicar', {
        metodo: 'POST', semToast: true,
        dados: { imovel_id: pv.imovel.id, legenda: legenda.value, midias: cache.ids },
      });
      progresso.textContent = 'O Instagram está processando as fotos…';
      let r = { status: 'publicando' };
      for (let i = 0; i < 100 && r.status === 'publicando'; i++) {
        if (i) await esperar(3000);
        r = await api('/api/admin/instagram/concluir', { metodo: 'POST', semToast: true, dados: { post_id: p.post_id } });
      }
      if (r.status !== 'publicado') throw new Error('O Instagram ainda não terminou. Confira o histórico na gaveta Instagram daqui a pouco.');
      sucesso(r.permalink);
    } catch (err) {
      if (!(err instanceof ErroApi && err.status === 401)) mostrar(err.message);
      progresso.textContent = '';
      publicar.textContent = 'Tentar de novo';
    } finally {
      ocupado = false;
      form.querySelectorAll('button, input, textarea').forEach((b) => { b.disabled = false; });
    }
  });

  function mostrar(msg) {
    erroBox.textContent = msg;
    erroBox.hidden = false;
    erroBox.scrollIntoView({ block: 'nearest' });
  }

  function sucesso(link) {
    const ok = el('div', 'ig-post__ok');
    ok.append(el('strong', '', pv.modo === 'mock' ? 'Post simulado com sucesso!' : 'Publicado no Instagram!'));
    ok.append(el('p', '', pv.modo === 'mock'
      ? 'No modo demonstração nada vai para o Instagram. O post entrou no histórico da gaveta Instagram.'
      : 'O post já aparece no perfil da imobiliária.'));
    const d = el('div', 'adm-form__acoes');
    if (link) {
      const a = el('a', 'btn btn--primary btn--sm', pv.modo === 'mock' ? 'Ver a página do imóvel' : 'Ver o post');
      a.href = link;
      a.target = '_blank';
      a.rel = 'noopener';
      d.append(a);
    }
    d.append(fechar);
    corpo.replaceChildren(ok, d);
    toast(pv.modo === 'mock' ? 'Post simulado publicado.' : 'Post publicado no Instagram.');
    document.dispatchEvent(new CustomEvent('urupema:instagram-postado'));
  }
}
