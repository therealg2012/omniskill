/** Thin client for the OmniRoute OpenAI-compatible gateway. */

function headers(apiKey) {
  const h = { 'Content-Type': 'application/json' };
  if (apiKey) h.Authorization = `Bearer ${apiKey}`;
  return h;
}

export async function checkOmniRoute({ baseUrl, apiKey }) {
  const url = baseUrl.replace(/\/+$/, '');
  try {
    const res = await fetch(`${url}/models`, { headers: headers(apiKey) });
    if (!res.ok) {
      return { up: false, error: `HTTP ${res.status} from ${url}/models` };
    }
    const data = await res.json().catch(() => ({}));
    const models = (data.data || []).map((m) => m.id).slice(0, 40);
    return { up: true, models };
  } catch (err) {
    return { up: false, error: `Cannot reach ${url}. Is OmniRoute running? (${err.message})` };
  }
}

/**
 * Stream one chat completion. Calls onDelta(text) for each new token.
 * Returns { content, toolCalls, finishReason }.
 */
export async function streamChat({ baseUrl, apiKey, model, messages, tools, temperature, onDelta }) {
  const url = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const body = {
    model: model || 'auto',
    messages,
    stream: true,
    temperature: typeof temperature === 'number' ? temperature : 0.6,
  };
  if (tools && tools.length) {
    body.tools = tools;
    body.tool_choice = 'auto';
  }

  const res = await fetch(url, { method: 'POST', headers: headers(apiKey), body: JSON.stringify(body) });
  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => '');
    throw new Error(`OmniRoute error ${res.status}: ${text.slice(0, 600) || 'empty response'}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let content = '';
  let finishReason = null;
  const toolCalls = [];

  const handle = (raw) => {
    const data = raw.trim();
    if (!data || data === '[DONE]') return;
    let json;
    try {
      json = JSON.parse(data);
    } catch {
      return;
    }
    const choice = json.choices?.[0];
    if (!choice) return;
    if (choice.finish_reason) finishReason = choice.finish_reason;
    const delta = choice.delta || choice.message || {};
    if (typeof delta.content === 'string' && delta.content) {
      content += delta.content;
      onDelta?.(delta.content);
    }
    for (const call of delta.tool_calls || []) {
      const i = call.index ?? 0;
      if (!toolCalls[i]) toolCalls[i] = { id: '', type: 'function', function: { name: '', arguments: '' } };
      if (call.id) toolCalls[i].id = call.id;
      if (call.function?.name) toolCalls[i].function.name += call.function.name;
      if (call.function?.arguments) toolCalls[i].function.arguments += call.function.arguments;
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let index;
    while ((index = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, index).replace(/\r$/, '');
      buffer = buffer.slice(index + 1);
      if (line.startsWith('data:')) handle(line.slice(5));
    }
  }
  if (buffer.startsWith('data:')) handle(buffer.slice(5));

  const calls = toolCalls.filter((c) => c && c.function?.name);
  calls.forEach((c, i) => {
    if (!c.id) c.id = `call_${Date.now()}_${i}`;
  });
  return { content, toolCalls: calls, finishReason };
}
