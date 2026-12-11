-- Masculino/feminino no cadastro e posts em nome do setor (Liderança, Secretaria, Vértice, Projeto Ester)
ALTER TABLE "users" ADD COLUMN "gender" TEXT;
ALTER TABLE "posts" ADD COLUMN "sector" TEXT;
