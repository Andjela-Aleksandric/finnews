import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { handlePortfolioRequest, parseAllowedOrigins, type PortfolioRow, type PortfolioStore } from "./handler.ts";

Deno.serve(async (req) => {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceRole) {
    return new Response(JSON.stringify({ error: "Cloud service is not configured." }), {
      status: 503,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }

  const allowedOrigins = parseAllowedOrigins(Deno.env.get("ALLOWED_ORIGINS"));
  const saltPepper = Deno.env.get("PORTFOLIO_SALT_PEPPER") || `salt-pepper:${serviceRole}`;
  const supabase = createClient(url, serviceRole, { auth: { persistSession: false } });

  const store: PortfolioStore = {
    async consumeAttempt(bucketKey, nowIso, limit, windowSeconds) {
      const { data, error } = await supabase.rpc("consume_portfolio_attempt", {
        p_bucket_key: bucketKey,
        p_now: nowIso,
        p_limit: limit,
        p_window_seconds: windowSeconds,
      });
      if (error) {
        console.error("portfolio rate limit:", error.message);
        throw error;
      }
      return Boolean(data);
    },
    async read(portfolioId) {
      const { data, error } = await supabase
        .from("saved_portfolios")
        .select("portfolio_id, display_name, salt, verifier, iv, cipher, iterations, updated_at")
        .eq("portfolio_id", portfolioId)
        .maybeSingle();
      if (error) {
        console.error("portfolio read:", error.message);
        throw error;
      }
      return (data as PortfolioRow | null) ?? null;
    },
    async insert(row) {
      const { error } = await supabase.from("saved_portfolios").insert(row);
      if (error) {
        if (error.code === "23505") return { conflict: true };
        console.error("portfolio insert:", error.message);
        throw error;
      }
      return {};
    },
    async update(portfolioId, values) {
      const { error } = await supabase.from("saved_portfolios").update(values).eq("portfolio_id", portfolioId);
      if (error) {
        console.error("portfolio update:", error.message);
        throw error;
      }
    },
  };

  return handlePortfolioRequest(req, store, { allowedOrigins, saltPepper });
});
