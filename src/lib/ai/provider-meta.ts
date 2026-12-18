import type { AiTaskRoute, EncryptedUserApiKeys } from "@/db/schema";
import { decryptSecret } from "@/lib/security/encryption";

export interface UserApiKeys {
  gemini?: string;
  openai?: string;
  nvidia?: string;
  openaiCompatibleKey?: string;
  openaiCompatibleBaseUrl?: string;
  ollamaBaseUrl?: string;
}

export type ProviderId = AiTaskRoute["provider"];
export type AiTaskType =
  | "research"
  | "classification"
  | "summarization"
  | "verification";

export interface ProviderStatus {
  id: ProviderId;
  label: string;
  configured: boolean;
  note: string;
}

export function decryptUserApiKeys(
  encrypted?: EncryptedUserApiKeys | null,
): UserApiKeys {
  if (!encrypted) return {};
  return {
    gemini: encrypted.gemini
      ? (decryptSecret(encrypted.gemini) ?? undefined)
      : undefined,
    openai: encrypted.openai
      ? (decryptSecret(encrypted.openai) ?? undefined)
      : undefined,
    nvidia: encrypted.nvidia
      ? (decryptSecret(encrypted.nvidia) ?? undefined)
      : undefined,
    openaiCompatibleKey: encrypted.openaiCompatibleKey
      ? (decryptSecret(encrypted.openaiCompatibleKey) ?? undefined)
      : undefined,
    openaiCompatibleBaseUrl: encrypted.openaiCompatibleBaseUrl || undefined,
    ollamaBaseUrl: encrypted.ollamaBaseUrl || undefined,
  };
}

/**
 * Returns provider configuration status without leaking owner/server env secrets
 * or internal endpoint URLs to guests or non-owner members.
 */
export function getProviderAvailability(
  userKeys?: UserApiKeys,
  allowServerKeys = false,
): ProviderStatus[] {
  const hasGemini = Boolean(
    userKeys?.gemini || (allowServerKeys && process.env.GOOGLE_GENERATIVE_AI_API_KEY),
  );
  const hasOpenai = Boolean(
    userKeys?.openai || (allowServerKeys && process.env.OPENAI_API_KEY),
  );
  const hasNvidia = Boolean(
    userKeys?.nvidia || (allowServerKeys && process.env.NVIDIA_NIM_API_KEY),
  );
  const compatUrl =
    userKeys?.openaiCompatibleBaseUrl ||
    (allowServerKeys ? process.env.OPENAI_COMPAT_BASE_URL : undefined);
  const hasCompat = Boolean(
    compatUrl &&
      (userKeys?.openaiCompatibleKey ||
        (allowServerKeys && process.env.OPENAI_COMPAT_API_KEY)),
  );
  const ollamaUrl =
    userKeys?.ollamaBaseUrl ||
    (allowServerKeys ? process.env.OLLAMA_BASE_URL : undefined);

  return [
    {
      id: "gemini",
      label: "Google Gemini API",
      configured: hasGemini,
      note: userKeys?.gemini
        ? "Persönlicher BYOK-Schlüssel aktiv"
        : hasGemini
          ? "Server-Schlüssel konfiguriert"
          : "Optional: Eigener API-Schlüssel (Gemini Free Tier)",
    },
    {
      id: "openai",
      label: "OpenAI API",
      configured: hasOpenai,
      note: userKeys?.openai
        ? "Persönlicher BYOK-Schlüssel aktiv"
        : hasOpenai
          ? "Server-Schlüssel konfiguriert"
          : "Optional: Eigener API-Schlüssel",
    },
    {
      id: "nvidia",
      label: "NVIDIA NIM API",
      configured: hasNvidia,
      note: userKeys?.nvidia
        ? "Persönlicher BYOK-Schlüssel aktiv"
        : hasNvidia
          ? "Server-Schlüssel konfiguriert"
          : "Optional: Eigener NIM-Schlüssel",
    },
    {
      id: "openai-compatible",
      label: "OpenRouter / Groq / Kompatibel",
      configured: hasCompat,
      note: hasCompat
        ? userKeys?.openaiCompatibleBaseUrl
          ? `Endpunkt: ${userKeys.openaiCompatibleBaseUrl}`
          : "Server-Endpunkt konfiguriert"
        : "Optional: OpenRouter, Groq oder kompatible URL",
    },
    {
      id: "ollama",
      label: "Lokales Ollama",
      configured: Boolean(ollamaUrl),
      note: ollamaUrl
        ? userKeys?.ollamaBaseUrl
          ? `Endpunkt: ${userKeys.ollamaBaseUrl}`
          : "Server-Ollama konfiguriert"
        : "Nur für selbst gehostete Instanzen oder öffentlichen Tunnel",
    },
  ];
}
