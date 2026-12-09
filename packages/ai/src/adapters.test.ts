import { createEmptyProject } from '@studio/core';
import { describe, expect, it } from 'vitest';
import { createLLMAdapter, executeStudioToolCall, STUDIO_TOOLS } from './index.js';

describe('@studio/ai provider adapters & audit tool', () => {
  it('formats OpenAI tool calls and parses tool responses', async () => {
    let capturedUrl = '';
    let capturedBody: Record<string, unknown> = {};
    const mockFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedBody = JSON.parse(String(init?.body ?? '{}'));
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: '',
                tool_calls: [
                  {
                    id: 'call_1',
                    type: 'function',
                    function: { name: 'get_scene', arguments: '{"sceneId":"s1"}' },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const adapter = createLLMAdapter({
      provider: 'openai',
      apiKey: 'test-key',
      fetchImpl: mockFetch,
    });
    const res = await adapter.generate([{ role: 'user', content: 'Inspect scene' }], STUDIO_TOOLS);
    expect(capturedUrl).toBe('https://api.openai.com/v1/chat/completions');
    expect(Array.isArray(capturedBody.tools)).toBe(true);
    expect(res.toolCalls).toHaveLength(1);
    expect(res.toolCalls[0]).toEqual({
      id: 'call_1',
      name: 'get_scene',
      args: { sceneId: 's1' },
    });
  });

  it('formats Gemini functionDeclarations and parses functionCall parts', async () => {
    let capturedUrl = '';
    const mockFetch: typeof fetch = async (input) => {
      capturedUrl = String(input);
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    functionCall: {
                      name: 'audit_scene_layout',
                      args: { sceneId: 's1', frame: 0 },
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );
    };

    const adapter = createLLMAdapter({
      provider: 'gemini',
      apiKey: 'gem-key',
      fetchImpl: mockFetch,
    });
    const res = await adapter.generate(
      [
        { role: 'system', content: 'System prompt' },
        { role: 'user', content: 'Audit layout' },
      ],
      STUDIO_TOOLS,
    );
    expect(capturedUrl).toContain('generativelanguage.googleapis.com');
    expect(res.toolCalls[0].name).toBe('audit_scene_layout');
  });

  it('formats Anthropic tool_use blocks and executes audit_scene_layout tool', async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          content: [
            { type: 'text', text: 'Checking scene...' },
            { type: 'tool_use', id: 'tu_1', name: 'get_project_summary', input: {} },
          ],
        }),
        { status: 200 },
      );

    const adapter = createLLMAdapter({
      provider: 'anthropic',
      apiKey: 'ant-key',
      fetchImpl: mockFetch,
    });
    const res = await adapter.generate([{ role: 'user', content: 'Summary' }], STUDIO_TOOLS);
    expect(res.text).toBe('Checking scene...');
    expect(res.toolCalls[0].name).toBe('get_project_summary');

    const project = createEmptyProject();
    const auditOut = await executeStudioToolCall(project, {
      id: 'audit_1',
      name: 'audit_scene_layout',
      args: { sceneId: 's1', frame: 0 },
    });
    expect(auditOut.ok).toBe(true);
  });
});
