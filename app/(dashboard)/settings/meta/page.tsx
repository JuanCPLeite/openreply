import Link from "next/link";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  canManageBilling,
  getCurrentWorkspaceContext,
} from "@/lib/workspace-access";
import {
  getMetaAppConfigStatus,
  saveMetaAppConfig,
  type FieldSource,
} from "@/lib/meta/app-config";
import { getBaseUrl, getMissingInstagramOAuthEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

const SOURCE_LABEL: Record<FieldSource, string> = {
  saved: "salvo aqui",
  env: "vem do .env",
  empty: "não configurado",
};

async function save(formData: FormData) {
  "use server";
  const context = await getCurrentWorkspaceContext();
  if (!context || !canManageBilling(context.role)) redirect("/settings");

  const text = (name: string) => String(formData.get(name) ?? "");
  // Segredo: vazio mantém o salvo; a caixa "remover" apaga.
  const secret = (name: string): string | null | undefined => {
    if (formData.get(`${name}_remove`)) return null;
    const value = text(name).trim();
    return value ? value : undefined;
  };

  await saveMetaAppConfig({
    appId: text("appId"),
    loginConfigId: text("loginConfigId"),
    instagramAppId: text("instagramAppId"),
    verifyToken: text("verifyToken"),
    facebookAppSecret: secret("facebookAppSecret"),
    instagramAppSecret: secret("instagramAppSecret"),
  });
  revalidatePath("/settings/meta");
  redirect("/settings/meta?saved=1");
}

function Source({ value }: { value: FieldSource }) {
  return (
    <span
      className={`text-xs ${value === "empty" ? "text-error" : "text-muted"}`}
    >
      {SOURCE_LABEL[value]}
    </span>
  );
}

const inputClass =
  "w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground";

export default async function MetaSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  const context = await getCurrentWorkspaceContext();
  if (!context) redirect("/login");
  const params = await searchParams;

  if (!canManageBilling(context.role)) {
    return (
      <div className="panel rounded p-6">
        <p className="text-sm text-muted">
          Só o dono da instalação pode ver e alterar o app Meta.
        </p>
      </div>
    );
  }

  const { values, sources } = await getMetaAppConfigStatus();
  const missing = getMissingInstagramOAuthEnv();
  const base = getBaseUrl();

  const copyRows = [
    ["URL de callback do webhook", `${base}/api/webhook`],
    ["URI de redirecionamento OAuth", `${base}/api/instagram/callback`],
  ];

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/settings"
          className="text-xs text-muted hover:text-foreground"
        >
          ← Configurações
        </Link>
        <h1 className="mt-2 text-xl font-semibold">App Meta</h1>
        <p className="text-sm text-muted">
          Credenciais do app que conecta as contas do Instagram. O que for
          salvo aqui vale mais que o .env e entra em uso em segundos, sem
          reiniciar.
        </p>
      </div>

      {params.saved && (
        <p className="rounded border border-border p-3 text-sm" role="status">
          Configuração salva.
        </p>
      )}

      <section className="panel rounded p-4 sm:p-6">
        <h2 className="text-base font-semibold mb-2">Situação</h2>
        {missing.length === 0 ? (
          <p className="text-sm">Pronto para conectar contas do Instagram.</p>
        ) : (
          <p className="text-sm text-error">Faltam: {missing.join(", ")}</p>
        )}
      </section>

      <section className="panel rounded p-4 sm:p-6">
        <h2 className="text-base font-semibold mb-4">
          Endereços para colar no painel da Meta
        </h2>
        <div className="space-y-3">
          {copyRows.map(([label, value]) => (
            <div key={label}>
              <p className="text-xs text-muted">{label}</p>
              <code className="block break-all rounded border border-border bg-surface px-3 py-2 text-sm">
                {value}
              </code>
            </div>
          ))}
        </div>
      </section>

      <form action={save} className="panel space-y-5 rounded p-4 sm:p-6">
        <h2 className="text-base font-semibold">Credenciais</h2>

        <label className="block space-y-1">
          <span className="flex justify-between text-sm font-medium">
            ID do app (META_APP_ID) <Source value={sources.appId} />
          </span>
          <input
            name="appId"
            defaultValue={values.appId}
            className={inputClass}
            autoComplete="off"
          />
        </label>

        <label className="block space-y-1">
          <span className="flex justify-between text-sm font-medium">
            ID de configuração do login (META_LOGIN_CONFIG_ID){" "}
            <Source value={sources.loginConfigId} />
          </span>
          <input
            name="loginConfigId"
            defaultValue={values.loginConfigId}
            className={inputClass}
            autoComplete="off"
          />
        </label>

        <label className="block space-y-1">
          <span className="flex justify-between text-sm font-medium">
            Chave secreta do app (FACEBOOK_APP_SECRET){" "}
            <Source value={sources.facebookAppSecret} />
          </span>
          <input
            name="facebookAppSecret"
            type="password"
            className={inputClass}
            autoComplete="new-password"
            placeholder={
              sources.facebookAppSecret === "empty"
                ? ""
                : "•••••••• (deixe vazio para manter)"
            }
          />
          {sources.facebookAppSecret === "saved" && (
            <span className="flex items-center gap-2 text-xs text-muted">
              <input type="checkbox" name="facebookAppSecret_remove" /> remover
              o valor salvo
            </span>
          )}
        </label>

        <label className="block space-y-1">
          <span className="flex justify-between text-sm font-medium">
            Token de verificação do webhook (WEBHOOK_VERIFY_TOKEN){" "}
            <Source value={sources.verifyToken} />
          </span>
          <input
            name="verifyToken"
            defaultValue={values.verifyToken}
            className={inputClass}
            autoComplete="off"
          />
        </label>

        <details className="rounded border border-border p-3">
          <summary className="cursor-pointer text-sm font-medium">
            Login do Instagram (alternativa ao Unified login)
          </summary>
          <div className="mt-4 space-y-5">
            <label className="block space-y-1">
              <span className="flex justify-between text-sm font-medium">
                ID do app do Instagram (INSTAGRAM_APP_ID){" "}
                <Source value={sources.instagramAppId} />
              </span>
              <input
                name="instagramAppId"
                defaultValue={values.instagramAppId}
                className={inputClass}
                autoComplete="off"
              />
            </label>
            <label className="block space-y-1">
              <span className="flex justify-between text-sm font-medium">
                Chave secreta do app do Instagram (INSTAGRAM_APP_SECRET){" "}
                <Source value={sources.instagramAppSecret} />
              </span>
              <input
                name="instagramAppSecret"
                type="password"
                className={inputClass}
                autoComplete="new-password"
                placeholder={
                  sources.instagramAppSecret === "empty"
                    ? ""
                    : "•••••••• (deixe vazio para manter)"
                }
              />
              {sources.instagramAppSecret === "saved" && (
                <span className="flex items-center gap-2 text-xs text-muted">
                  <input type="checkbox" name="instagramAppSecret_remove" />{" "}
                  remover o valor salvo
                </span>
              )}
            </label>
          </div>
        </details>

        <button
          type="submit"
          className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:border-border-hover"
        >
          Salvar
        </button>
      </form>
    </div>
  );
}
