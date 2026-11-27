-- Additive only: configuração do app Meta editável pela tela (uma linha por
-- instalação). Sem linha, o .env continua valendo como antes.
CREATE TABLE "MetaAppConfig" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "appId" TEXT,
    "loginConfigId" TEXT,
    "instagramAppId" TEXT,
    "verifyToken" TEXT,
    "facebookAppSecretEnc" TEXT,
    "instagramAppSecretEnc" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MetaAppConfig_pkey" PRIMARY KEY ("id")
);
