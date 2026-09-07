import { useEffect, useRef, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import {
  ROUTE_LOADING_DELAY,
  ROUTE_LOADING_MIN_DURATION,
  ROUTE_LOADING_SLOW_THRESHOLD,
} from "../lib/route-loading";

/**
 * GlobalPageLoader — tela de carregamento global para navegação entre rotas.
 *
 * Aparece SOMENTE quando a navegação demora mais que ROUTE_LOADING_DELAY (180ms).
 * Se a página carrega em < 180ms, o loader nunca é exibido.
 * Após aparecer, fica visível por pelo menos ROUTE_LOADING_MIN_DURATION (350ms)
 * para evitar flicker.
 *
 * Usa useRouterState({ select: s => s.isPending }) do TanStack Router v1.170
 * para detectar navegação SPA. Não bloqueia request, não atrasa página,
 * não usa setTimeout fixo.
 */
export function GlobalPageLoader() {
  const isPending = useRouterState({
    select: (s) => s.status === "pending",
  });

  const [visible, setVisible] = useState(false);
  const [canHide, setCanHide] = useState(false);
  const pendingAtRef = useRef<number | null>(null);
  const showTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cleanup todos os timers ao desmontar
  useEffect(() => {
    return () => {
      if (showTimerRef.current) clearTimeout(showTimerRef.current);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, []);

  // Efeito principal: reage a mudanças em isPending
  useEffect(() => {
    if (isPending) {
      // Navegação começou — agendar aparição após delay
      if (!visible && pendingAtRef.current === null) {
        pendingAtRef.current = Date.now();
        showTimerRef.current = setTimeout(() => {
          setVisible(true);
          setCanHide(false);

          // Após tempo mínimo, permitir esconder
          hideTimerRef.current = setTimeout(() => {
            setCanHide(true);
          }, ROUTE_LOADING_MIN_DURATION);
        }, ROUTE_LOADING_DELAY);
      }
    } else {
      // Navegação terminou — limpar timer de aparição se ainda não mostrou
      if (showTimerRef.current) {
        clearTimeout(showTimerRef.current);
        showTimerRef.current = null;
      }

      if (visible) {
        if (canHide) {
          // Já passou do tempo mínimo — esconder imediatamente
          setVisible(false);
          setCanHide(false);
          pendingAtRef.current = null;
        } else {
          // Ainda dentro do tempo mínimo — esperar para esconder
          const elapsed = pendingAtRef.current
            ? Date.now() - pendingAtRef.current
            : 0;
          const remaining = Math.max(ROUTE_LOADING_MIN_DURATION - elapsed, 0);

          hideTimerRef.current = setTimeout(() => {
            setVisible(false);
            setCanHide(false);
            pendingAtRef.current = null;
          }, remaining);
        }
      } else {
        pendingAtRef.current = null;
      }
    }
  }, [isPending, visible, canHide]);

  // Texto dinâmico: muda após ROUTE_LOADING_SLOW_THRESHOLD
  const [isSlow, setIsSlow] = useState(false);
  const slowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (visible && !isSlow) {
      slowTimerRef.current = setTimeout(() => {
        setIsSlow(true);
      }, ROUTE_LOADING_SLOW_THRESHOLD);
    } else if (!visible) {
      if (slowTimerRef.current) clearTimeout(slowTimerRef.current);
      setIsSlow(false);
    }

    return () => {
      if (slowTimerRef.current) clearTimeout(slowTimerRef.current);
    };
  }, [visible, isSlow]);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Carregando página"
      className="global-loader-active fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-[#FAF8FC]"
      style={{
        animation: "globalLoaderFadeIn 200ms ease-out forwards",
      }}
    >
      {/* Logo com animação suave */}
      <div
        className="select-none"
        style={{ animation: "globalLoaderPulse 2s ease-in-out infinite" }}
      >
        <img
          src="/florleve.png"
          alt="Flor Leve"
          width={130}
          height={48}
          loading="eager"
          decoding="async"
          draggable={false}
          className="h-12 w-[130px] object-contain"
        />
      </div>

      {/* Texto de carregamento */}
      <p className="mt-6 text-sm font-medium tracking-wide text-[#8A7B94]">
        {isSlow ? (
          <>
            Ainda estamos carregando…
            <span className="mt-1 block text-xs font-normal text-[#B0A6BC]">
              Isso pode levar alguns instantes.
            </span>
          </>
        ) : (
          <span className="flex items-center gap-2">
            Carregando
            <span className="inline-flex gap-0.5">
              <span
                className="inline-block size-1 rounded-full bg-[#C4B5FD]"
                style={{ animation: "globalLoaderDot 1.2s ease-in-out infinite" }}
              />
              <span
                className="inline-block size-1 rounded-full bg-[#C4B5FD]"
                style={{
                  animation: "globalLoaderDot 1.2s ease-in-out 0.2s infinite",
                }}
              />
              <span
                className="inline-block size-1 rounded-full bg-[#C4B5FD]"
                style={{
                  animation: "globalLoaderDot 1.2s ease-in-out 0.4s infinite",
                }}
              />
            </span>
          </span>
        )}
      </p>

      {/* Barra de progresso animada */}
      <div className="mt-5 h-0.5 w-28 overflow-hidden rounded-full bg-[#E9E1F1]">
        <div
          className="h-full rounded-full bg-gradient-to-r from-[#C4B5FD] via-[#A78BFA] to-[#C4B5FD]"
          style={{ animation: "globalLoaderBar 1.5s ease-in-out infinite" }}
        />
      </div>

      {/* CSS Keyframes — inline para manter componente autônomo */}
      <style>{`
        @keyframes globalLoaderFadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes globalLoaderPulse {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.7; transform: scale(1.02); }
        }
        @keyframes globalLoaderBar {
          0% { transform: translateX(-100%); }
          50% { transform: translateX(0%); }
          100% { transform: translateX(100%); }
        }
        @keyframes globalLoaderDot {
          0%, 80%, 100% { opacity: 0.3; transform: scale(0.8); }
          40% { opacity: 1; transform: scale(1); }
        }
        @media (prefers-reduced-motion: reduce) {
          .global-loader-active,
          .global-loader-active * {
            animation-duration: 0.01ms !important;
            animation-iteration-count: 1 !important;
            transition-duration: 0.01ms !important;
          }
        }
      `}</style>
    </div>
  );
}
