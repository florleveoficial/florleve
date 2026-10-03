import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function assertPersistableImageUrl(value: string): string {
  if (typeof value !== "string") throw new Error("Imagem invalida para persistencia.");
  const normalized = value.trim();
  if (!normalized || normalized.length > 2048 || /[\s\\\u0000-\u001f\u007f]/.test(normalized)) throw new Error("Imagem invalida para persistencia.");
  if (normalized.startsWith("https://")) {
    const url = new URL(normalized);
    if (!url.hostname || url.username || url.password) throw new Error("URL de imagem invalida.");
    return normalized;
  }
  // Single-root relative assets (e.g. /favicon.ico) remain compatible with the UI.
  if (!/^\/?[a-zA-Z0-9_-][a-zA-Z0-9/_.-]*$/.test(normalized) || normalized.split("/").some(part => part === ".." || part === ".")) {
    throw new Error("Envie a imagem ao Storage e salve apenas o path ou uma URL HTTPS.");
  }
  return normalized;
}

type ErrorLike = {
  message?: unknown;
  details?: unknown;
  hint?: unknown;
  code?: unknown;
};

function isErrorLike(value: unknown): value is ErrorLike {
  return (
    typeof value === "object" &&
    value !== null &&
    ("message" in value || "details" in value || "code" in value || "hint" in value)
  );
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === "string") {
    return error;
  }

  if (isErrorLike(error)) {
    const parts: string[] = [];
    if (typeof error.code === "string" && error.code) parts.push(`código ${error.code}`);
    if (typeof error.message === "string" && error.message) parts.push(error.message);
    if (typeof error.details === "string" && error.details)
      parts.push(`detalhes: ${error.details}`);
    if (typeof error.hint === "string" && error.hint) parts.push(`dica: ${error.hint}`);
    if (parts.length) return parts.join(" — ");
  }

  try {
    const serialized = JSON.stringify(error);
    return serialized === undefined ? "Erro desconhecido" : serialized;
  } catch {
    return "Erro desconhecido";
  }
}

export function logUnknownError(context: string, error: unknown): void {
  const shouldLogDiagnostic =
    (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.DEV) ||
    (typeof process !== "undefined" && process.env["NODE_ENV"] !== "production");

  if (!shouldLogDiagnostic) return;

  if (isErrorLike(error)) {
    console.error(`[${context}]`, {
      message: typeof error.message === "string" ? error.message : undefined,
      details: typeof error.details === "string" ? error.details : undefined,
      hint: typeof error.hint === "string" ? error.hint : undefined,
      code: typeof error.code === "string" ? error.code : undefined,
      stack: error instanceof Error ? error.stack : undefined,
    });
  } else {
    console.error(`[${context}]`, getErrorMessage(error));
  }
}

export function formatCurrency(value: number | null | undefined): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    Number(value ?? 0),
  );
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR").format(date);
}
