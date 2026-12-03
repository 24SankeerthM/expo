import {
  blockConversation,
  endCall,
  markRead,
  reportConversation,
  sendMessage,
  startCall,
} from "@/app/messages/actions";
import { ThreadLive } from "@/components/thread-live";
import { inputCls } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { formatIst } from "@/lib/expo/status";
import { jitsiUrl } from "@/lib/jitsi";

export type Msg = { id: string; mine: boolean; body: string; created_at: string };
export type ActiveCall = { id: string; room: string } | null;

/** Shared thread UI for both roles. `title` is the other side's label (company name or buyer alias). */
export async function ThreadView({
  conversationId,
  title,
  subtitle,
  messages,
  call,
  callLabel,
  blocked = false,
  blockedByMe = false,
  whatsappUrl = null,
}: {
  conversationId: string;
  title: string;
  subtitle?: string;
  messages: Msg[];
  call: ActiveCall;
  callLabel: string;
  blocked?: boolean;
  blockedByMe?: boolean;
  whatsappUrl?: string | null;
}) {
  await markRead(conversationId);
  const url = call ? jitsiUrl(call.room, callLabel) : null;
  return (
    <div className="mt-4">
      <ThreadLive conversationId={conversationId} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-medium">{title}</h2>
          {subtitle && <p className="text-muted-foreground text-xs">{subtitle}</p>}
        </div>
        {blocked ? (
          <span className="rounded bg-red-100 px-2 py-1 text-xs text-red-900">Blocked</span>
        ) : call ? (
          <form action={endCall}>
            <input type="hidden" name="conversationId" value={conversationId} />
            <input type="hidden" name="callId" value={call.id} />
            <Button size="sm" variant="outline">
              End call
            </Button>
          </form>
        ) : (
          <form action={startCall}>
            <input type="hidden" name="conversationId" value={conversationId} />
            <Button size="sm">Start video call</Button>
          </form>
        )}
      </div>
      {url && (
        <iframe
          src={url}
          title="Video call"
          allow="camera; microphone; fullscreen; display-capture"
          className="mt-3 h-[480px] w-full rounded-md border"
        />
      )}
      <ul className="mt-4 grid max-h-[50vh] gap-2 overflow-y-auto rounded-md border p-3">
        {messages.length === 0 && (
          <li className="text-muted-foreground text-sm">No messages yet.</li>
        )}
        {messages.map((m) => (
          <li
            key={m.id}
            className={`max-w-[80%] rounded-lg px-3 py-2 text-sm ${m.mine ? "bg-primary text-primary-foreground ml-auto" : "bg-muted"}`}
          >
            <p className="whitespace-pre-line">{m.body}</p>
            <p className="mt-1 text-[10px] opacity-70">{formatIst(m.created_at)} IST</p>
          </li>
        ))}
      </ul>
      {whatsappUrl && (
        <a
          className="mt-3 inline-block text-sm underline"
          href={whatsappUrl}
          target="_blank"
          rel="noreferrer"
        >
          Continue on WhatsApp (the buyer chose to share their number)
        </a>
      )}
      <div className="mt-3 flex flex-wrap items-start gap-3 text-sm">
        {(!blocked || blockedByMe) && (
          <form action={blockConversation}>
            <input type="hidden" name="conversationId" value={conversationId} />
            <input type="hidden" name="block" value={blocked ? "0" : "1"} />
            <button className="underline">{blocked ? "Unblock" : "Block"}</button>
          </form>
        )}
        <details>
          <summary className="cursor-pointer underline">Report</summary>
          <form action={reportConversation} className="mt-2 grid max-w-xs gap-2">
            <input type="hidden" name="conversationId" value={conversationId} />
            <select name="reason" className={inputCls}>
              <option value="spam">Spam</option>
              <option value="harassment">Harassment</option>
              <option value="fraud">Fraud</option>
              <option value="inappropriate">Inappropriate</option>
              <option value="other">Other</option>
            </select>
            <input
              name="details"
              maxLength={1000}
              placeholder="What happened? (optional)"
              className={inputCls}
            />
            <Button size="sm" variant="outline">
              Report and block
            </Button>
          </form>
        </details>
      </div>
      {blocked ? (
        <p className="text-muted-foreground mt-3 text-sm">This conversation is blocked.</p>
      ) : (
        <form action={sendMessage} className="mt-3 flex gap-2">
          <input type="hidden" name="conversationId" value={conversationId} />
          <input
            name="body"
            required
            maxLength={2000}
            autoComplete="off"
            placeholder="Write a message"
            className={inputCls}
          />
          <Button>Send</Button>
        </form>
      )}
    </div>
  );
}
