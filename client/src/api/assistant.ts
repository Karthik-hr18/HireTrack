import type { AssistantChatRequest, AssistantChatResponse } from '@hiretrack/shared';

const API_BASE_URL = import.meta.env.VITE_API_URL || '';

export async function askCandidateAssistantApi(
  payload: AssistantChatRequest
): Promise<AssistantChatResponse> {
  const response = await fetch(`${API_BASE_URL}/api/assistant/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    throw new Error(errorBody.message || 'Failed to get response from Hiring Assistant.');
  }

  return (await response.json()) as AssistantChatResponse;
}