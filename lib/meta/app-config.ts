import { prisma } from "@/lib/db/client";
import { decryptToken, encryptToken } from "@/lib/meta/oauth";

/**
 * Credenciais do app Meta guardadas no banco (tela Configurações → App Meta).
 *
 * O resto do código lê `process.env.*`. Em vez de trocar cada leitura, esta
 * camada aplica o que está salvo por cima do ambiente e devolve o valor do
 * .env quando o campo é limpo. Precedência: banco > .env. Cada rota do web que
 * usa essas variáveis chama `applyMetaAppConfig()` antes.
 */

const CONFIG_ID = "default";
const CACHE_MS = 10_000;

export const META_FIELDS = {
  appId: "META_APP_ID",
  loginConfigId: "META_LOGIN_CONFIG_ID",
  instagramAppId: "INSTAGRAM_APP_ID",
  verifyToken: "WEBHOOK_VERIFY_TOKEN",
} as const;

export const META_SECRET_FIELDS = {
  facebookAppSecretEnc: "FACEBOOK_APP_SECRET",
  instagramAppSecretEnc: "INSTAGRAM_APP_SECRET",
} as const;

type PlainKey = keyof typeof META_FIELDS;
type SecretKey = keyof typeof META_SECRET_FIELDS;

const ENV_NAMES: string[] = [
  ...Object.values(META_FIELDS),
  ...Object.values(META_SECRET_FIELDS),
];

// Valores do .env como estavam quando o processo subiu.
let baseline: Record<string, string | undefined> | null = null;
let lastLoad = 0;

function captureBaseline(): Record<string, string | undefined> {
  if (!baseline) {
    baseline = {};
    for (const name of ENV_NAMES) baseline[name] = process.env[name];
  }
  return baseline;
}

function setEnv(name: string, value: string | undefined) {
  if (value) process.env[name] = value;
  else delete process.env[name];
}

export async function applyMetaAppConfig(force = false): Promise<void> {
  const original = captureBaseline();
  if (!force && Date.now() - lastLoad < CACHE_MS) return;

  try {
    const row = await prisma.metaAppConfig.findUnique({
      where: { id: CONFIG_ID },
    });

    for (const [key, envName] of Object.entries(META_FIELDS)) {
      const saved = row?.[key as PlainKey]?.trim();
      setEnv(envName, saved || original[envName]);
    }
    for (const [key, envName] of Object.entries(META_SECRET_FIELDS)) {
      const encrypted = row?.[key as SecretKey];
      let saved: string | undefined;
      if (encrypted) {
        try {
          saved = decryptToken(encrypted);
        } catch {
          saved = undefined; // chave de criptografia trocada: cai para o .env
        }
      }
      setEnv(envName, saved || original[envName]);
    }
    lastLoad = Date.now();
  } catch {
    // Banco indisponível ou tabela ausente: segue só com o .env.
  }
}

export interface MetaAppConfigInput {
  appId: string;
  loginConfigId: string;
  instagramAppId: string;
  verifyToken: string;
  // undefined = manter o salvo; null = remover.
  facebookAppSecret?: string | null;
  instagramAppSecret?: string | null;
}

export async function saveMetaAppConfig(input: MetaAppConfigInput) {
  const data: Record<string, string | null> = {
    appId: input.appId.trim() || null,
    loginConfigId: input.loginConfigId.trim() || null,
    instagramAppId: input.instagramAppId.trim() || null,
    verifyToken: input.verifyToken.trim() || null,
  };
  if (input.facebookAppSecret !== undefined) {
    data.facebookAppSecretEnc = input.facebookAppSecret
      ? encryptToken(input.facebookAppSecret.trim())
      : null;
  }
  if (input.instagramAppSecret !== undefined) {
    data.instagramAppSecretEnc = input.instagramAppSecret
      ? encryptToken(input.instagramAppSecret.trim())
      : null;
  }
  await prisma.metaAppConfig.upsert({
    where: { id: CONFIG_ID },
    create: { id: CONFIG_ID, ...data },
    update: data,
  });
  await applyMetaAppConfig(true);
}

export type FieldSource = "saved" | "env" | "empty";

/** De onde vem o valor de cada campo, sem expor segredos. */
export async function getMetaAppConfigStatus() {
  await applyMetaAppConfig(true);
  const original = captureBaseline();
  const row = await prisma.metaAppConfig.findUnique({
    where: { id: CONFIG_ID },
  });
  const source = (saved: unknown, envName: string): FieldSource =>
    saved ? "saved" : original[envName] ? "env" : "empty";

  return {
    values: {
      appId: process.env.META_APP_ID ?? "",
      loginConfigId: process.env.META_LOGIN_CONFIG_ID ?? "",
      instagramAppId: process.env.INSTAGRAM_APP_ID ?? "",
      verifyToken: process.env.WEBHOOK_VERIFY_TOKEN ?? "",
    },
    sources: {
      appId: source(row?.appId, "META_APP_ID"),
      loginConfigId: source(row?.loginConfigId, "META_LOGIN_CONFIG_ID"),
      instagramAppId: source(row?.instagramAppId, "INSTAGRAM_APP_ID"),
      verifyToken: source(row?.verifyToken, "WEBHOOK_VERIFY_TOKEN"),
      facebookAppSecret: source(
        row?.facebookAppSecretEnc,
        "FACEBOOK_APP_SECRET"
      ),
      instagramAppSecret: source(
        row?.instagramAppSecretEnc,
        "INSTAGRAM_APP_SECRET"
      ),
    },
  };
}
