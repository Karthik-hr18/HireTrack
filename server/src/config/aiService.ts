
/**
 * Configuration for communication with the Python AI service.
 */

interface AIServiceConfig {
  baseUrl: string;
  token: string;
  timeoutMs: number;
}

export const getAIServiceConfig = (): AIServiceConfig => {
  const serviceUrl = process.env.AI_SERVICE_URL?.trim();
  const serviceToken = process.env.AI_SERVICE_TOKEN?.trim();

  // Validate required configuration
  if (!serviceUrl) {
    throw new Error('AI_SERVICE_URL is not configured.');
  }

  if (!serviceToken) {
    throw new Error('AI_SERVICE_TOKEN is not configured.');
  }

  // Validate service URL
  let parsedUrl: URL;

  try {
    parsedUrl = new URL(serviceUrl);
  } catch {
    throw new Error('AI_SERVICE_URL must be a valid URL.');
  }

  if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
    throw new Error('AI_SERVICE_URL must use HTTP or HTTPS.');
  }

  // Configure request timeout
  const timeoutMs = Number(process.env.AI_SERVICE_TIMEOUT_MS || 15000);

  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error('AI_SERVICE_TIMEOUT_MS must be a positive number.');
  }

  return {
    baseUrl: parsedUrl.toString().replace(/\/+$/, ''),
    token: serviceToken,
    timeoutMs,
  };
};
