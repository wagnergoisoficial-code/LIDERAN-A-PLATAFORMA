-- Um amigo falou com a pessoa: quem comentou ou orou, para o celular tocar num aviso só
ALTER TABLE "notifications" ADD COLUMN "friendId" TEXT;
