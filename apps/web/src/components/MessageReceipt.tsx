import { Check, CheckCheck } from 'lucide-react';
import { getReceiptInfo, type Conversation, type Message } from '@funtime/shared';

interface MessageReceiptProps {
  message: Message;
  conversation: Conversation;
  currentUserId: number;
  variant?: 'bubble' | 'sidebar';
}

/** Renders WhatsApp-style single tick (sent), double tick (delivered), or blue double tick (read). */
export function MessageReceipt({
  message,
  conversation,
  currentUserId,
  variant = 'bubble',
}: MessageReceiptProps) {
  const { status, label } = getReceiptInfo(message, conversation, currentUserId);

  const iconClass =
    variant === 'bubble'
      ? status === 'read'
        ? 'w-3.5 h-3.5 text-[#53bdeb] shrink-0'
        : 'w-3.5 h-3.5 text-[#667781] dark:text-[#aebac1] shrink-0'
      : status === 'read'
        ? 'w-3.5 h-3.5 text-[#53bdeb] shrink-0'
        : 'w-3.5 h-3.5 text-[#667781] dark:text-[#8696a0] shrink-0';

  const strokeWidth = status === 'read' ? 2.4 : 2.1;

  return (
    <span className="inline-flex items-center" title={label} aria-label={label}>
      {status === 'sent' ? (
        <Check className={iconClass} strokeWidth={strokeWidth} />
      ) : (
        <CheckCheck className={iconClass} strokeWidth={strokeWidth} />
      )}
    </span>
  );
}
