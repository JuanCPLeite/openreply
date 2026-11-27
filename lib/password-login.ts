import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db/client";
import { ensureWorkspaceForUser } from "@/lib/workspace";
import { isEmailAllowedToSignIn } from "@/lib/env";

const SESSION_DAYS = 30;

/** O login por senha só existe quando ADMIN_PASSWORD está definida. */
export function isPasswordLoginEnabled(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD);
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

/**
 * Valida e-mail + senha e abre uma sessão de banco (a mesma que o Auth.js usa
 * no link mágico). Devolve false sem distinguir "e-mail" de "senha" errados.
 */
export async function signInWithPassword(
  emailInput: string,
  password: string
): Promise<boolean> {
  const expected = process.env.ADMIN_PASSWORD;
  const email = emailInput.trim().toLowerCase();
  if (!expected || !email || !password) return false;

  const passwordOk = timingSafeEqual(digest(password), digest(expected));
  if (!passwordOk || !isEmailAllowedToSignIn(email)) {
    await new Promise((resolve) => setTimeout(resolve, 800));
    return false;
  }

  let user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    user = await prisma.user.create({
      data: { email, emailVerified: new Date() },
    });
  }
  await ensureWorkspaceForUser(user.id, user.email);

  const sessionToken = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await prisma.session.create({
    data: { sessionToken, userId: user.id, expires },
  });

  const secure = (process.env.NEXTAUTH_URL ?? "").startsWith("https://");
  const jar = await cookies();
  jar.set(`${secure ? "__Secure-" : ""}authjs.session-token`, sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    expires,
  });
  return true;
}
