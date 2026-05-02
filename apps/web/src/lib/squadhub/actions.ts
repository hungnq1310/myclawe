"use server";

import {
  checkHealth,
  getConfig,
  patchConfig,
  saveTelegramBotToken as saveTelegramBotTokenClient,
  removeTelegramBotToken as removeTelegramBotTokenClient,
  probeTelegramToken,
  approvePairingCode as approvePairingCodeClient,
  parseToolText,
} from "@clawe/shared/squadhub";
import type { SquadhubConnection } from "@clawe/shared/squadhub";
import { getConnection } from "./connection";

export async function checkSquadhubHealth() {
  return checkHealth(getConnection());
}

export async function getSquadhubConfig() {
  return getConfig(getConnection());
}

export async function validateTelegramToken(botToken: string) {
  return probeTelegramToken(botToken);
}

export async function saveTelegramBotToken(botToken: string) {
  const probeResult = await probeTelegramToken(botToken);
  if (!probeResult.ok) {
    return {
      ok: false as const,
      error: {
        type: "invalid_token",
        message: probeResult.error || "Invalid bot token",
      },
    };
  }
  return saveTelegramBotTokenClient(getConnection(), botToken);
}

export async function approvePairingCode(
  code: string,
  channel: string = "telegram",
) {
  const result = await approvePairingCodeClient(getConnection(), channel, code);

  if (!result.ok) {
    return {
      ok: false as const,
      error: { type: "tool_error", message: result.error.message },
    };
  }

  const data = parseToolText<{
    ok: boolean;
    id?: string;
    approved?: boolean;
    error?: string;
  }>(result);

  if (!data?.ok) {
    return {
      ok: false as const,
      error: {
        type: "not_found",
        message: data?.error || "Invalid or expired pairing code",
      },
    };
  }

  return {
    ok: true as const,
    result: { id: data.id, approved: data.approved },
  };
}

export async function removeTelegramBot() {
  return removeTelegramBotTokenClient(getConnection());
}

/**
 * Patch API keys into squadhub gateway config via patchConfig.
 * Sets keys as env vars in the config — the gateway resolves these
 * as fallback credentials for each provider.
 *
 * Also configures provider settings in models.config for Gemini
 * and OpenAI-compatible providers.
 */
export async function patchApiKeys(
  anthropicApiKey?: string,
  openaiApiKey?: string,
  geminiApiKey?: string,
  openaiCompatibleApiKey?: string,
  openaiCompatibleBaseUrl?: string,
  connection?: SquadhubConnection,
) {
  const conn = connection ?? getConnection();
  const env: Record<string, string> = {};

  if (anthropicApiKey) {
    env.ANTHROPIC_API_KEY = anthropicApiKey;
  }
  if (openaiApiKey) {
    env.OPENAI_API_KEY = openaiApiKey;
  }
  if (geminiApiKey) {
    env.GEMINI_API_KEY = geminiApiKey;
  }
  if (openaiCompatibleApiKey) {
    env.OPENAI_COMPATIBLE_KEY = openaiCompatibleApiKey;
  }
  if (openaiCompatibleBaseUrl) {
    env.OPENAI_COMPATIBLE_BASE_URL = openaiCompatibleBaseUrl;
  }

  if (Object.keys(env).length === 0) return;

  await patchConfig(conn, { env });

  const providersConfig: Record<string, unknown> = {};

  if (geminiApiKey) {
    providersConfig.gemini = {
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      apiKey: "${GEMINI_API_KEY}",
      models: [
        {
          id: "gemini-2.5-flash",
          name: "Gemini 2.5 Flash",
          api: "openai-completions",
          reasoning: true,
          input: ["text", "image"],
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
          contextWindow: 1048576,
          maxTokens: 65536,
        },
        {
          id: "gemini-2.5-pro",
          name: "Gemini 2.5 Pro",
          api: "openai-completions",
          reasoning: true,
          input: ["text", "image"],
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
          contextWindow: 1048576,
          maxTokens: 65536,
        },
      ],
    };
  }

  if (openaiCompatibleApiKey && openaiCompatibleBaseUrl) {
    const providerId = "openai-custom";
    providersConfig[providerId] = {
      baseUrl: "${OPENAI_COMPATIBLE_BASE_URL}",
      apiKey: "${OPENAI_COMPATIBLE_KEY}",
      models: [
        {
          id: "gpt-4o",
          name: "GPT-4o",
          api: "openai-completions",
          input: ["text", "image"],
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
          contextWindow: 128000,
          maxTokens: 4096,
        },
        {
          id: "gpt-4o-mini",
          name: "GPT-4o Mini",
          api: "openai-completions",
          input: ["text", "image"],
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
          contextWindow: 128000,
          maxTokens: 16384,
        },
      ],
    };
  }

  if (Object.keys(providersConfig).length > 0) {
    await patchConfig(conn, {
      models: { providers: providersConfig },
    });
  }
}
