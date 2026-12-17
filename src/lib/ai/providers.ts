import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { generateObject, type LanguageModel } from "ai";
import { and, gte, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import { db } from "@/db";
import {
  aiUsageLogs,
  type AiConfig,
  type AiTaskRoute,
  type EncryptedUserApiKeys,
} from "@/db/schema";
import { decryptSecret } from "@/lib/security/encryption";
import { assertSafeExternalUrl } from "@/lib/security/ssrf";
import { getBerlinMidnightUtc } from "@/lib/timezone";

export interface UserApiKeys {
  gemini?: string;
  openai?: string;
  nvidia?: string;
  openaiCompatibleKey?: string;
  openaiCompatibleBaseUrl?: string;
  ollamaBaseUrl?: string;
}

export function decryptUserApiKeys(
  encrypted?: EncryptedUserApiKeys | null,
): UserApiKeys {
  if (!encrypted) return {};
  return {
    gemini: encrypted.gemini ? (decryptSecret(encrypted.gemini) ?? undefined) : undefined,
    openai: encrypted.openai ? (decryptSecret(encrypted.openai) ?? undefined) : undefined,
    nvidia: encrypted.nvidia ? (decryptSecret(encrypted.nvidia) ?? undefined) : undefined,
    openaiCompatibleKey: encrypted.openaiCompatibleKey
      ? (decryptSecret(encrypted.openaiCompatibleKey) ?? undefined)
      : undefined,
    openaiCompatibleBaseUrl: encrypted.openaiCompatibleBaseUrl || undefined,
    ollamaBaseUrl: encrypted.ollamaBaseUrl || undefined,
  };
}

export type ProviderId = AiTaskRoute["provider"];
export type AiTaskType = "research" | "classification" | "summarization" | "verification";

export interface ProviderStatus {
  id: ProviderId;
  label: string;
  configured: boolean;
  note: string;
}

export function getProviderAvailability(userKeys?: UserApiKeys): ProviderStatus[] {
  const hasGemini = Boolean(userKeys?.gemini || process.env.GOOGLE_GENERATIVE_AI_API_KEY);
  const hasOpenai = Boolean(userKeys?.openai || process.env.OPENAI_API_KEY);
  const hasNvidia = Boolean(userKeys?.nvidia || process.env.NVIDIA_NIM_API_KEY);
  const compatUrl = userKeys?.openaiCompatibleBaseUrl || process.env.OPENAI_COMPAT_BASE_URL;
  const hasCompat = Boolean(
    compatUrl && (userKeys?.openaiCompatibleKey || process.env.OPENAI_COMPAT_API_KEY),
  );
  const ollamaUrl = userKeys?.ollamaBaseUrl || process.env.OLLAMA_BASE_URL;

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
        ? `Endpunkt: ${compatUrl}`
        : "Optional: OpenRouter, Groq oder kompatible URL",
    },
    {
      id: "ollama",
      label: "Lokales Ollama",
      configured: Boolean(ollamaUrl),
      note: ollamaUrl
        ? `Lokal: ${ollamaUrl}`
        : "Optional: http://localhost:11434/v1",
    },
  ];
}

export function isProviderConfigured(
  provider: ProviderId,
  userKeys?: UserApiKeys,
  allowServerKeys = true,
): boolean {
  switch (provider) {
    case "gemini":
      return Boolean(
        userKeys?.gemini || (allowServerKeys && process.env.GOOGLE_GENERATIVE_AI_API_KEY),
      );
    case "openai":
      return Boolean(
        userKeys?.openai || (allowServerKeys && process.env.OPENAI_API_KEY),
      );
    case "nvidia":
      return Boolean(
        userKeys?.nvidia || (allowServerKeys && process.env.NVIDIA_NIM_API_KEY),
      );
    case "openai-compatible":
      return Boolean(
        (userKeys?.openaiCompatibleBaseUrl ||
          (allowServerKeys && process.env.OPENAI_COMPAT_BASE_URL)) &&
          (userKeys?.openaiCompatibleKey ||
            (allowServerKeys && process.env.OPENAI_COMPAT_API_KEY)),
      );
    case "ollama":
      return Boolean(
        userKeys?.ollamaBaseUrl || (allowServerKeys && process.env.OLLAMA_BASE_URL),
      );
  }
}

async function buildLanguageModel(
  provider: ProviderId,
  model: string,
  userKeys?: UserApiKeys,
  allowServerKeys = true,
): Promise<LanguageModel> {
  switch (provider) {
    case "gemini": {
      const google = createGoogleGenerativeAI({
        apiKey:
          userKeys?.gemini ||
          (allowServerKeys ? process.env.GOOGLE_GENERATIVE_AI_API_KEY : undefined),
      });
      return google(model);
    }
    case "openai": {
      const openai = createOpenAI({
        apiKey:
          userKeys?.openai ||
          (allowServerKeys ? process.env.OPENAI_API_KEY : undefined),
      });
      return openai(model);
    }
    case "nvidia": {
      const nim = createOpenAICompatible({
        name: "nvidia-nim",
        baseURL:
          process.env.NVIDIA_NIM_BASE_URL ||
          "https://integrate.api.nvidia.com/v1",
        apiKey:
          userKeys?.nvidia ||
          (allowServerKeys ? process.env.NVIDIA_NIM_API_KEY : undefined),
      });
      return nim(model);
    }
    case "openai-compatible": {
      const baseURL =
        userKeys?.openaiCompatibleBaseUrl ||
        (allowServerKeys ? process.env.OPENAI_COMPAT_BASE_URL : undefined) ||
        "https://api.openai.com/v1";
      await assertSafeExternalUrl(baseURL);
      const compat = createOpenAICompatible({
        name: "openai-compatible",
        baseURL,
        apiKey:
          userKeys?.openaiCompatibleKey ||
          (allowServerKeys ? process.env.OPENAI_COMPAT_API_KEY : undefined),
      });
      return compat(model);
    }
    case "ollama": {
      const baseURL =
        userKeys?.ollamaBaseUrl ||
        (allowServerKeys ? process.env.OLLAMA_BASE_URL : undefined) ||
        "http://localhost:11434/v1";
      if (!allowServerKeys) {
        await assertSafeExternalUrl(baseURL);
      }
      const ollama = createOpenAICompatible({
        name: "ollama",
        baseURL,
        apiKey: "ollama",
      });
      return ollama(model);
    }
  }
}

export function estimateCostUsd(
  provider: ProviderId,
  model: string,
  promptTokens: number,
  completionTokens: number,
): number {
  if (provider === "ollama") return 0;
  const m = model.toLowerCase();
  let inputPer1M = 0.2;
  let outputPer1M = 0.8;

  if (m.includes("pro") || m.includes("gpt-4.1") && !m.includes("mini")) {
    inputPer1M = 1.5;
    outputPer1M = 6.0;
  } else if (m.includes("lite") || m.includes("nano")) {
    inputPer1M = 0.08;
    outputPer1M = 0.3;
  } else if (m.includes("flash") || m.includes("mini")) {
    inputPer1M = 0.15;
    outputPer1M = 0.6;
  }

  return (
    (promptTokens / 1_000_000) * inputPer1M +
    (completionTokens / 1_000_000) * outputPer1M
  );
}

export async function checkDailyBudget(
  userId: number,
  dailyTokenLimit: number,
  dailySpendLimitUsd: number,
): Promise<{ allowed: boolean; tokensToday: number; spendTodayUsd: number }> {
  const startOfDay = getBerlinMidnightUtc();

  const [row] = await db
    .select({
      tokens: sql<number>`COALESCE(SUM(${aiUsageLogs.totalTokens}), 0)::int`,
      spend: sql<number>`COALESCE(SUM(${aiUsageLogs.estimatedCostUsd}), 0)::real`,
    })
    .from(aiUsageLogs)
    .where(
      and(
        eq(aiUsageLogs.userId, userId),
        gte(aiUsageLogs.createdAt, startOfDay),
      ),
    );

  const tokensToday = Number(row?.tokens ?? 0);
  const spendTodayUsd = Number(row?.spend ?? 0);
  const allowed =
    tokensToday < dailyTokenLimit && spendTodayUsd < dailySpendLimitUsd;

  return { allowed, tokensToday, spendTodayUsd };
}

export async function runStructuredAiTask<T>(opts: {
  userId: number;
  task: AiTaskType;
  aiConfig: AiConfig;
  userKeys?: UserApiKeys;
  allowServerKeys?: boolean;
  schema: z.ZodType<T>;
  system: string;
  prompt: string;
  dailyTokenLimit?: number;
  dailySpendLimitUsd?: number;
}): Promise<{
  data: T;
  provider: ProviderId;
  model: string;
} | null> {
  const allowServerKeys = opts.allowServerKeys ?? true;
  const budget = await checkDailyBudget(
    opts.userId,
    opts.dailyTokenLimit ?? 250000,
    opts.dailySpendLimitUsd ?? 2.5,
  );
  if (!budget.allowed) {
    return null;
  }

  const route = opts.aiConfig[opts.task];
  const candidates: Array<{ provider: ProviderId; model: string }> = [];

  if (isProviderConfigured(route.provider, opts.userKeys, allowServerKeys)) {
    candidates.push({ provider: route.provider, model: route.model });
  }
  if (
    route.fallbackProvider &&
    route.fallbackProvider !== "none" &&
    route.fallbackModel &&
    isProviderConfigured(route.fallbackProvider, opts.userKeys, allowServerKeys)
  ) {
    candidates.push({
      provider: route.fallbackProvider,
      model: route.fallbackModel,
    });
  }

  // Also check any other configured provider as a last-resort fallback
  for (const fallback of [
    { provider: "gemini" as const, model: "gemini-2.5-flash" },
    { provider: "openai" as const, model: "gpt-4.1-mini" },
    { provider: "nvidia" as const, model: "meta/llama-3.3-70b-instruct" },
    { provider: "openai-compatible" as const, model: "llama-3.3-70b-versatile" },
    { provider: "ollama" as const, model: "llama3.2" },
  ]) {
    if (
      isProviderConfigured(fallback.provider, opts.userKeys, allowServerKeys) &&
      !candidates.some((c) => c.provider === fallback.provider)
    ) {
      candidates.push(fallback);
    }
  }

  if (candidates.length === 0) {
    return null;
  }

  const maxTotalAttempts = 4;
  let totalAttempts = 0;

  for (const candidate of candidates) {
    const maxRetries = Math.max(0, Math.min(2, opts.aiConfig.maxRetries ?? 1));
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (totalAttempts >= maxTotalAttempts) return null;
      totalAttempts += 1;
      const started = Date.now();
      try {
        const model = await buildLanguageModel(
          candidate.provider,
          candidate.model,
          opts.userKeys,
          allowServerKeys,
        );
        const result = await generateObject({
          model,
          schema: opts.schema,
          system: opts.system,
          prompt: opts.prompt,
          abortSignal: AbortSignal.timeout(opts.aiConfig.timeoutMs || 30000),
        });

        const promptTokens = result.usage?.inputTokens ?? 0;
        const completionTokens = result.usage?.outputTokens ?? 0;
        const totalTokens = promptTokens + completionTokens;
        const cost = estimateCostUsd(
          candidate.provider,
          candidate.model,
          promptTokens,
          completionTokens,
        );

        await db.insert(aiUsageLogs).values({
          userId: opts.userId,
          provider: candidate.provider,
          model: candidate.model,
          task: opts.task,
          promptTokens,
          completionTokens,
          totalTokens,
          estimatedCostUsd: cost,
          latencyMs: Date.now() - started,
          success: true,
        });

        return {
          data: result.object,
          provider: candidate.provider,
          model: candidate.model,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unknown AI error";
        await db.insert(aiUsageLogs).values({
          userId: opts.userId,
          provider: candidate.provider,
          model: candidate.model,
          task: opts.task,
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          estimatedCostUsd: 0,
          latencyMs: Date.now() - started,
          success: false,
          errorMessage: msg.slice(0, 400),
        });
      }
    }
  }

  return null;
}
