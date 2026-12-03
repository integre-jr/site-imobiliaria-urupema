// GET /alugar/<tipo>/<cidade> — listagem do site antigo → /imoveis filtrada (lib/enderecos-antigos.js).
import { listagemAntiga } from '../../lib/enderecos-antigos.js';

export const onRequestGet = ({ request, params }) => listagemAntiga(request, 'aluguel', params.rota);
