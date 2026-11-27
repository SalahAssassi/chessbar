import { type NextRequest, NextResponse } from "next/server";

/**
 * Vérification optimiste : sans cookie de session, les pages de l'espace personnel
 * renvoient vers la connexion. Le vrai contrôle des droits reste fait par l'API.
 */
export function proxy(request: NextRequest) {
  const hasSession = request.cookies.has("cb_refresh") || request.cookies.has("cb_access");
  if (hasSession) return NextResponse.next();
  const login = new URL("/connexion", request.url);
  login.searchParams.set("suivant", request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.redirect(login);
}

export const config = { matcher: ["/espace/:path*"] };
