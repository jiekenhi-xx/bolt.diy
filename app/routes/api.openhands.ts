import type { ActionFunctionArgs } from 'react-router';
import { ApiError, toApiErrorResponse, toMissingCredentialError } from '~/lib/.server/api/errors';
import { readJsonBody } from '~/lib/.server/api/read-body';
import { parseBody } from '~/lib/.server/api/schemas';
import { openHandsRequestSchema, openHandsTaskSchema } from '~/lib/api/openhands';

const CONVERSATIONS_URL = 'https://app.all-hands.dev/api/v1/app-conversations';

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== 'POST') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } });
  }

  try {
    const authorization = request.headers.get('Authorization');

    if (!authorization || !/^Bearer \S+$/.test(authorization)) {
      throw toMissingCredentialError('OpenHands');
    }

    const body = parseBody(openHandsRequestSchema, await readJsonBody(request, { maxBytes: 128 * 1024 }), 'OpenHands');
    const checking = 'taskId' in body;
    const url = checking ? `${CONVERSATIONS_URL}/start-tasks?ids=${body.taskId}` : CONVERSATIONS_URL;

    const response = await fetch(url, {
      method: checking ? 'GET' : 'POST',
      headers: { Authorization: authorization, 'Content-Type': 'application/json' },
      redirect: 'error',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]),
      body: checking
        ? undefined
        : JSON.stringify({
            initial_message: { content: [{ type: 'text', text: body.message }] },
            selected_repository: body.repository,
          }),
    });

    if (response.status === 401 || response.status === 403) {
      throw new ApiError('Check your OpenHands Cloud API key and repository access.', { status: response.status });
    }

    if (!response.ok) {
      throw new ApiError(`OpenHands Cloud request failed (HTTP ${response.status}).`, {
        status: response.status === 429 ? 429 : 502,
      });
    }

    const result: unknown = await response.json();
    const task = openHandsTaskSchema.safeParse(checking && Array.isArray(result) ? result[0] : result);

    if (!task.success || (checking && task.data.id !== body.taskId)) {
      throw new ApiError('OpenHands Cloud returned an invalid task status.', { status: 502 });
    }

    return Response.json(task.data, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof ApiError || request.signal.aborted) {
      return toApiErrorResponse(error, 'OpenHands');
    }

    return toApiErrorResponse(
      new ApiError('Could not confirm the task status. Check OpenHands Cloud before sending again.', {
        status: error instanceof Error && error.name === 'TimeoutError' ? 504 : 502,
        isRetryable: false,
      }),
      'OpenHands',
    );
  }
}
