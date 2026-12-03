// GET /imovel/<nome>/<código> — endereço de imóvel do site antigo → página nova (lib/enderecos-antigos.js).
import { imovelAntigo } from '../../../lib/enderecos-antigos.js';

export const onRequestGet = ({ request, env, params }) => imovelAntigo(env, request, params.codigo);
