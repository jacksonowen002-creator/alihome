/** Three bouncing dots shown while the other person is typing. */
export function TypingBubble({ name }: { name: string }) {
  return (
    <div className="typing" role="status" aria-label={`${name} is typing`}>
      <span className="typing-dots" aria-hidden="true"><i /><i /><i /></span>
      <span className="typing-label">{name} is typing…</span>
    </div>
  );
}
