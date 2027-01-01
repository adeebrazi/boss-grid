import { toast } from 'sonner';
import { PAUSE } from './chatRules';
import { report, supabase } from './supabase';

// Writes to the BOSS GRID team in the person's own chat with them (/chat/team), which the first message starts. True once everything is
// delivered; otherwise they were told why.
export async function tellTeam(messages: string[]) {
  if (!supabase) return void toast.error('Chat is not set up on this build.');
  for (const [part, body] of messages.entries()) {
    if (part) { // the chat takes one message every PAUSE seconds
      toast.info('Your list is long, so it goes in parts. Please keep this page open.', { id: 'parts' });
      await new Promise((done) => setTimeout(done, PAUSE * 1000));
    }
    const sent = await supabase.rpc('send_message', { p_id: null, p_body: body });
    if (!report(sent)) return;
    if (sent.data) return void toast.error(`Not delivered. ${sent.data as string}`);
  }
  return true;
}
