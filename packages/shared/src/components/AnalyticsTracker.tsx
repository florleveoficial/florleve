import { useEffect, useRef } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useStore } from "../lib/store";
import { useAuth } from "../lib/auth";
import {
  HEARTBEAT_MS,
  heartbeatAnalyticsSession,
  trackAnalyticsEvent,
  upsertAnalyticsSession,
  type FunnelStatus,
} from "../lib/analytics";

// Rastreamento de visitantes (Live View). Monta uma vez na raiz, dentro do
// StoreProvider. Uma subscription: nenhuma. Heartbeat controlado (30s) com
// cleanup. Reutiliza sessão do Supabase só para user_id (sem PII extra).
export function AnalyticsTracker() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { cart } = useStore();
  const { user } = useAuth();
  const cartCount = cart.reduce((sum, line) => sum + line.qty, 0);
  const startedCheckout = useRef(false);
  const lastCartCount = useRef(0);

  const status: FunnelStatus = pathname.startsWith("/checkout")
    ? "checkout"
    : cartCount > 0
      ? "cart"
      : "browsing";
  const statusRef = useRef(status);
  statusRef.current = status;
  const userId = user?.id ?? null;
  const userRef = useRef(userId);
  userRef.current = userId;

  // Sessão inicial + heartbeat.
  useEffect(() => {
    let cancelled = false;
    let timer: number | null = null;
    void upsertAnalyticsSession({
      status: statusRef.current,
      currentPage: pathname,
      userId: userRef.current,
    });
    timer = window.setInterval(() => {
      if (!cancelled) {
        void heartbeatAnalyticsSession({
          status: statusRef.current,
          currentPage: window.location.pathname,
          userId: userRef.current,
        });
      }
    }, HEARTBEAT_MS);
    const onHide = () => {
      void heartbeatAnalyticsSession({
        status: statusRef.current,
        currentPage: window.location.pathname,
        userId: userRef.current,
      });
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      cancelled = true;
      if (timer) window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
    };
    // Intencional: registra uma vez por montagem; status vai por ref.
  }, [pathname]);

  // Mudança de funil relevante: atualiza já (sem esperar o heartbeat).
  useEffect(() => {
    void heartbeatAnalyticsSession({ status, currentPage: pathname, userId });
  }, [status, pathname, userId]);

  // Entrada no checkout (uma vez por sessão de aba).
  useEffect(() => {
    if (pathname.startsWith("/checkout") && !startedCheckout.current) {
      startedCheckout.current = true;
      void trackAnalyticsEvent({ type: "checkout_started" });
    }
  }, [pathname]);

  // Crescimento da sacola → add_to_cart.
  useEffect(() => {
    if (cartCount > lastCartCount.current) {
      void trackAnalyticsEvent({ type: "add_to_cart", metadata: { qty: cartCount } });
    }
    lastCartCount.current = cartCount;
  }, [cartCount]);

  return null;
}
