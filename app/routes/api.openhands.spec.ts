import type { ActionFunctionArgs } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { action } from './api.openhands';

const taskId = '550e8400e29b41d4a716446655440000';
const conversationId = '660e8400e29b41d4a716446655440001';
const endpoint = 'https://app.all-hands.dev/api/v1/app-conversations';

function submit(body: unknown, authorization = 'Bearer test-key') {
  const request = new Request('http://localhost/api/openhands', {
    method: 'POST',
    headers: { Authorization: authorization, Cookie: 'other=private', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  return action({ request } as ActionFunctionArgs);
}

afterEach(() => vi.restoreAllMocks());

it('sends only the selected task and repository to OpenHands, then checks the start task without resubmitting', async () => {
  const ready = { id: taskId, status: 'READY', app_conversation_id: conversationId };

  const fetchMock = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json({ id: taskId, status: 'WORKING', sandbox_id: 'private' }))
    .mockResolvedValueOnce(Response.json([ready]));

  const started = await submit({ message: ' Fix the tests ', repository: 'team/project' });
  expect(await started.json()).toEqual({ id: taskId, status: 'WORKING' });
  expect(fetchMock).toHaveBeenCalledWith(
    endpoint,
    expect.objectContaining({
      method: 'POST',
      headers: { Authorization: 'Bearer test-key', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        initial_message: { content: [{ type: 'text', text: 'Fix the tests' }] },
        selected_repository: 'team/project',
      }),
    }),
  );

  const checked = await submit({ taskId });
  expect(await checked.json()).toEqual(ready);
  expect(fetchMock).toHaveBeenLastCalledWith(
    `${endpoint}/start-tasks?ids=${taskId}`,
    expect.objectContaining({ method: 'GET', body: undefined }),
  );
});

it('rejects missing credentials, extra context and invalid task input before contacting OpenHands', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected network call'));

  expect((await submit({ message: 'Task' }, '')).status).toBe(401);
  expect((await submit({ message: 'Task', files: {} })).status).toBe(400);
  expect((await submit({ message: '  ' })).status).toBe(400);
  expect((await submit({ message: 'Task', repository: 'https://example.com/repo' })).status).toBe(400);
  expect((await submit({ taskId: 'bad-id' })).status).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
});

it('keeps upstream errors private and rejects incomplete or mismatched status responses', async () => {
  vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response('private details', { status: 403 }))
    .mockResolvedValueOnce(Response.json([{ id: taskId, status: 'READY' }]))
    .mockResolvedValueOnce(Response.json([{ id: conversationId, status: 'WORKING' }]));

  const denied = await submit({ message: 'Task' });
  expect(denied.status).toBe(403);
  expect(await denied.text()).not.toContain('private details');
  expect((await submit({ taskId })).status).toBe(502);
  expect((await submit({ taskId })).status).toBe(502);
});
