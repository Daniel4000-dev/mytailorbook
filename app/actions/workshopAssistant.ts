'use server';

import { createClient } from '@/lib/supabase/server';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import {
  planWorkshopCommand,
  type AssistantPlanResult,
  type AssistantShopSnapshot,
} from '@/lib/ai/workshopAssistant';

export async function planWorkshopAssistantCommandAction(
  command: string,
  snapshot: AssistantShopSnapshot
): Promise<{ data?: AssistantPlanResult; error?: string }> {
  if (!FEATURE_FLAGS.aiWorkshopAssistant) {
    return { error: 'Workshop Assistant is not enabled yet.' };
  }

  const trimmed = (command || '').trim();
  if (!trimmed) {
    return { error: 'Please type or speak a command.' };
  }
  if (trimmed.length > 600) {
    return { error: 'Command is too long. Please keep it under 600 characters.' };
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { error: 'Please sign in to use the Workshop Assistant.' };
    }

    const plan = await planWorkshopCommand(trimmed, snapshot);
    return { data: plan };
  } catch (err) {
    return {
      error:
        err instanceof Error
          ? err.message
          : 'Could not process that request right now. Please try again.',
    };
  }
}
