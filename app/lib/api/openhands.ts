import { z } from 'zod';

// Cloud serializes UUIDs as compact hex, while the API reference also uses hyphenated UUIDs.
const openHandsId = z.union([z.string().regex(/^[a-f0-9]{32}$/i), z.guid()]);

export const openHandsRequestSchema = z.union([
  z.strictObject({
    message: z.string().trim().min(1).max(32_000),
    repository: z
      .string()
      .trim()
      .regex(/^[\w-]+\/[\w.-]+$/)
      .max(256)
      .optional(),
  }),
  z.strictObject({ taskId: openHandsId }),
]);

// A start task is not a conversation. Only READY supplies a usable conversation link.
export const openHandsTaskSchema = z
  .object({
    id: openHandsId,
    status: z.enum([
      'WORKING',
      'WAITING_FOR_SANDBOX',
      'PREPARING_REPOSITORY',
      'RUNNING_SETUP_SCRIPT',
      'SETTING_UP_GIT_HOOKS',
      'SETTING_UP_SKILLS',
      'STARTING_CONVERSATION',
      'READY',
      'ERROR',
    ]),
    app_conversation_id: openHandsId.nullish(),
  })
  .refine((task) => task.status !== 'READY' || !!task.app_conversation_id);

export type OpenHandsTask = z.infer<typeof openHandsTaskSchema>;
