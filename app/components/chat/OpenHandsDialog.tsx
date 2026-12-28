import { useState } from 'react';
import { Button } from '~/components/ui/Button';
import { Dialog, DialogDescription, DialogRoot, DialogTitle } from '~/components/ui/Dialog';
import { Input } from '~/components/ui/Input';
import { openHandsRequestSchema, openHandsTaskSchema, type OpenHandsTask } from '~/lib/api/openhands';

export default function OpenHandsDialog({ initialMessage, onClose }: { initialMessage: string; onClose: () => void }) {
  const [message, setMessage] = useState(initialMessage);
  const [repository, setRepository] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [task, setTask] = useState<OpenHandsTask>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    const request = openHandsRequestSchema.safeParse(
      task ? { taskId: task.id } : { message, repository: repository.trim() || undefined },
    );

    if (!request.success) {
      setError('Enter a task of up to 32,000 characters and use owner/repo for the optional repository.');
      return;
    }

    setBusy(true);
    setError('');

    try {
      const response = await fetch('/api/openhands', {
        method: 'POST',
        credentials: 'omit',
        redirect: 'error',
        headers: { Authorization: `Bearer ${apiKey.trim()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(request.data),
      });

      const data: unknown = await response.json();

      if (!response.ok) {
        const reason = data && typeof data === 'object' && 'message' in data ? data.message : undefined;
        setError(typeof reason === 'string' ? reason : `OpenHands request failed (HTTP ${response.status}).`);

        return;
      }

      setTask(openHandsTaskSchema.parse(data));
    } catch {
      setError('Could not confirm the task status. Check OpenHands Cloud before sending again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <DialogRoot open onOpenChange={onClose}>
      <Dialog className="max-w-[95vw] max-h-[90vh] overflow-y-auto p-6">
        <DialogTitle>Delegate to OpenHands Cloud</DialogTitle>
        <DialogDescription>
          Only the task text and optional repository are shared, not chat history, attachments or local files. Running
          the agent may use OpenHands credits.
        </DialogDescription>
        <div className="mt-4 flex flex-col gap-3 text-sm text-bolt-elements-textPrimary">
          {!task ? (
            <>
              <label>
                Task
                <textarea
                  className="block mt-1 p-2 w-full rounded-md bg-transparent border border-bolt-elements-borderColor"
                  rows={4}
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  disabled={busy}
                />
              </label>
              <label>
                Repository (optional)
                <Input
                  placeholder="owner/repo"
                  value={repository}
                  onChange={(event) => setRepository(event.target.value)}
                  disabled={busy}
                />
              </label>
              <label>
                OpenHands Cloud API key
                <Input
                  type="password"
                  autoComplete="off"
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  disabled={busy}
                />
              </label>
              <span className="text-xs text-bolt-elements-textSecondary">
                <a
                  className="underline"
                  href="https://app.all-hands.dev/settings/api-keys"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Create a Cloud API key
                </a>{' '}
                (not an LLM key). The key is discarded when you close this dialog.
              </span>
            </>
          ) : task.status === 'ERROR' ? (
            <p role="alert">OpenHands could not start the agent. Check your repository access and Cloud settings.</p>
          ) : task.status === 'READY' ? (
            <p role="status">
              The conversation is ready.{' '}
              <a
                className="underline"
                href={`https://app.all-hands.dev/conversations/${task.app_conversation_id}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Follow the task in OpenHands
              </a>
            </p>
          ) : (
            <p role="status">
              Task accepted: {task.status.toLowerCase().replaceAll('_', ' ')}. Closing this dialog does not cancel the
              task.
            </p>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
            {task?.status !== 'READY' && task?.status !== 'ERROR' && (
              <Button
                className="bg-purple-500 text-white hover:bg-purple-600"
                onClick={submit}
                disabled={busy || !apiKey.trim() || !message.trim()}
              >
                {task ? (busy ? 'Checking…' : 'Check status') : busy ? 'Sending…' : 'Send to OpenHands'}
              </Button>
            )}
          </div>
        </div>
      </Dialog>
    </DialogRoot>
  );
}
