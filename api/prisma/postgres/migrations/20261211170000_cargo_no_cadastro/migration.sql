-- Cargo escolhido no cadastro: pedido à espera da liderança e cargo aprovado (título no perfil)
ALTER TABLE "users" ADD COLUMN "cargoTitle" TEXT;
ALTER TABLE "users" ADD COLUMN "cargoRequest" TEXT;
ALTER TABLE "users" ADD COLUMN "cargoAskedAt" TIMESTAMP(3);
