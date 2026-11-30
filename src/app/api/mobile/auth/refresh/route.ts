import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { failJson } from "@/lib/api-errors";

type Body = {
  refresh_token?: string;
};

function methodNotAllowed() {
  return NextResponse.json({ message: "Method not allowed" }, { status: 405 });
}

export function GET() {
  return methodNotAllowed();
}

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as Body;
    const refreshToken = String(body.refresh_token ?? "").trim();

    if (!refreshToken) {
      return NextResponse.json(
        { message: "refresh_token is required" },
        { status: 400 },
      );
    }

    const supabase = await createClient();
    const { data, error } = await supabase.auth.refreshSession({
      refresh_token: refreshToken,
    });

    if (error || !data.session) {
      // The apps log the user out on 401, so 401 is kept for one thing only: the
      // refresh token itself was refused. If the auth service could not be
      // reached or failed, that is 503: the session may be fine, try again later.
      const status = Number((error as { status?: number } | null)?.status ?? 0);
      const unreachable =
        Boolean(error) &&
        (status === 0 || status >= 500 || status === 429 || String((error as { name?: string }).name ?? "") === "AuthRetryableFetchError");
      if (unreachable) {
        return failJson({
          error,
          req,
          route: "/api/mobile/auth/refresh",
          status: 503,
          userMessage: "We couldn't reach Hayame just now. Please try again.",
        });
      }
      return failJson({
        error,
        req,
        route: "/api/mobile/auth/refresh",
        status: 401,
        userMessage: "We couldn't refresh your session. Please sign in again.",
      });
    }

    return NextResponse.json({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    });
  } catch (error: any) {
    return failJson({
      error,
      req,
      route: "/api/mobile/auth/refresh",
      // Something broke on our side, not the session: never a reason to log anyone out.
      status: 503,
      userMessage: "We couldn't refresh your session. Please try again.",
    });
  }
}
