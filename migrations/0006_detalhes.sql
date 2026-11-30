-- Áreas, cômodos e "Outras informações" do anúncio (pedido de 29/11/2026), em JSON.
-- As chaves e os rótulos ficam em DETALHES (lib/imoveis.js).
ALTER TABLE imoveis ADD COLUMN detalhes TEXT NOT NULL DEFAULT '{}';

-- O feed da Tecimob repetia a área do terreno como área útil nos terrenos: tira a duplicata.
UPDATE imoveis SET area_util = NULL WHERE tipo = 'terreno' AND area_util = area_total;
