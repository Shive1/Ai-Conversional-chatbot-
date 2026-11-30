import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, Copy, RefreshCw, Square } from "lucide-react";
import type { ChatMessage, StarterPrompt } from "../types/chat";
import { MessageContent } from "./MessageContent";

interface ChatViewProps {
  messages: ChatMessage[];
  isStreaming: boolean;
  errorMessage: string | null;
  onSendMessage: (text: string) => void;
  onStopStreaming: () => void;
  onRetryLast: () => void;
  onDismissError: () => void;
}

const STARTER_PROMPTS: StarterPrompt[] = [
  {
    id: "greeting",
    title: "Say hello",
    subtitle: "Start with a warm introduction and see what Solstice can help with",
    prompt: "Hi Solstice! What kinds of questions can you help me with today?",
  },
  {
    id: "explain",
    title: "Explain a concept simply",
    subtitle: "Break down how APIs work in plain, everyday terms",
    prompt: "Can you explain how a web API works using a simple everyday analogy?",
  },
  {
    id: "draft",
    title: "Draft a clear message",
    subtitle: "Write a polite, concise follow-up email after a project meeting",
    prompt: "Help me write a short, friendly follow-up email thanking a team after our kickoff meeting.",
  },
  {
    id: "plan",
    title: "Plan a study session",
    subtitle: "Outline a practical 45-minute routine for learning JavaScript",
    prompt: "Give me a focused 45-minute study plan for practicing JavaScript fundamentals.",
  },
];

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function formatMessageTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
}

export function ChatView({
  messages,
  isStreaming,
  errorMessage,
  onSendMessage,
  onStopStreaming,
  onRetryLast,
  onDismissError,
}: ChatViewProps) {
  const [draft, setDraft] = useState("");
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [showScrollButton, setShowScrollButton] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const bottomAnchorRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const adjustTextareaHeight = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  };

  useEffect(() => {
    adjustTextareaHeight();
  }, [draft]);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const distanceFromBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    if (distanceFromBottom < 140) {
      bottomAnchorRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isStreaming]);

  const handleScroll = () => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const distanceFromBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    setShowScrollButton(distanceFromBottom > 180);
  };

  const scrollToBottom = () => {
    bottomAnchorRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || isStreaming) return;
    onSendMessage(trimmed);
    setDraft("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleCopyMessage = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMessageId(id);
      window.setTimeout(() => setCopiedMessageId(null), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const isEmpty = messages.length === 0;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-slate-50 dark:bg-[#0B0F17]">
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 md:py-10"
      >
        <div className="mx-auto w-full max-w-3xl">
          {isEmpty ? (
            <div className="flex min-h-[54vh] flex-col justify-center py-6">
              <div className="max-w-xl">
                <h1 className="text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl dark:text-white">
                  {getTimeGreeting()}. How can I help today?
                </h1>
                <p className="mt-3 text-base leading-relaxed text-slate-600 dark:text-slate-400">
                  Ask a question, explore a topic, or draft something clear. Your conversation
                  history stays organized on the left so you can pick up anytime.
                </p>
              </div>

              <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {STARTER_PROMPTS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSendMessage(item.prompt)}
                    className="group flex min-h-[84px] flex-col items-start justify-between rounded-2xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-teal-600/50 hover:bg-slate-50/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 dark:border-slate-800 dark:bg-[#131A26] dark:hover:border-teal-500/50 dark:hover:bg-slate-800/80"
                  >
                    <span className="text-sm font-semibold text-slate-900 group-hover:text-teal-700 dark:text-slate-100 dark:group-hover:text-teal-400">
                      {item.title}
                    </span>
                    <span className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {item.subtitle}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-6 pb-4" role="log" aria-live="polite" aria-label="Conversation">
              {messages.map((msg, idx) => {
                const isUser = msg.role === "user";
                const isLastAssistant = !isUser && idx === messages.length - 1;
                const showThinkingDots = isLastAssistant && isStreaming && msg.text.length === 0;

                if (isUser) {
                  return (
                    <div key={msg.id} className="flex flex-col items-end">
                      <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-teal-700 px-4 py-3 text-[15px] leading-relaxed text-white sm:max-w-[75%] dark:bg-teal-600">
                        <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                      </div>
                      <span className="mt-1.5 px-1 text-xs text-slate-400 tabular-nums dark:text-slate-500">
                        You · {formatMessageTime(msg.createdAt)}
                      </span>
                    </div>
                  );
                }

                return (
                  <article key={msg.id} className="flex items-start gap-3 sm:gap-4">
                    <div
                      aria-hidden="true"
                      className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white font-display text-xs font-bold text-teal-700 dark:border-slate-700 dark:bg-[#131A26] dark:text-teal-400"
                    >
                      S
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="rounded-2xl border border-slate-200/90 bg-white px-4 py-3.5 sm:px-5 sm:py-4 dark:border-slate-800 dark:bg-[#131A26]">
                        {showThinkingDots ? (
                          <div className="flex items-center gap-1.5 py-1.5" aria-label="Generating response">
                            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:-0.3s] dark:bg-slate-500" />
                            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:-0.15s] dark:bg-slate-500" />
                            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 dark:bg-slate-500" />
                          </div>
                        ) : msg.error ? (
                          <p className="text-sm text-rose-600 dark:text-rose-400">{msg.text}</p>
                        ) : (
                          <MessageContent text={msg.text} />
                        )}
                      </div>

                      {!showThinkingDots && msg.text.length > 0 && (
                        <div className="mt-1.5 flex items-center justify-between px-1">
                          <span className="text-xs text-slate-400 tabular-nums dark:text-slate-500">
                            Solstice · {formatMessageTime(msg.createdAt)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyMessage(msg.id, msg.text)}
                            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-2 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            {copiedMessageId === msg.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
              <div ref={bottomAnchorRef} />
            </div>
          )}
        </div>
      </div>

      {showScrollButton && (
        <div className="pointer-events-none absolute right-0 bottom-36 left-0 flex justify-center">
          <button
            type="button"
            onClick={scrollToBottom}
            aria-label="Scroll to latest message"
            className="pointer-events-auto inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-slate-200 bg-white/95 px-3.5 py-2 text-xs font-medium text-slate-700 shadow-sm backdrop-blur-sm transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 dark:border-slate-700 dark:bg-slate-800/95 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Latest</span>
          </button>
        </div>
      )}

      <div className="border-t border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6 sm:py-4 dark:border-slate-800 dark:bg-[#0B0F17]/95">
        <div className="mx-auto w-full max-w-3xl">
          {errorMessage && (
            <div
              role="alert"
              className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
            >
              <span className="flex-1">{errorMessage}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onRetryLast}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-rose-700 px-3 text-xs font-medium text-white transition-colors hover:bg-rose-800"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Retry</span>
                </button>
                <button
                  type="button"
                  onClick={onDismissError}
                  className="min-h-[34px] rounded-lg px-2.5 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-100 dark:text-rose-300 dark:hover:bg-rose-900/50"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="flex items-end gap-2 rounded-2xl border border-slate-300 bg-white p-2 shadow-xs focus-within:border-teal-600 focus-within:ring-2 focus-within:ring-teal-600/15 dark:border-slate-700 dark:bg-[#131A26] dark:focus-within:border-teal-500 dark:focus-within:ring-teal-500/20"
          >
            <label htmlFor="chat-input" className="sr-only">
              Type your message
            </label>
            <textarea
              id="chat-input"
              ref={textareaRef}
              rows={1}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask a question or say hello..."
              className="max-h-40 min-h-[44px] flex-1 resize-none bg-transparent px-2.5 py-2.5 text-[15px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
            />

            {isStreaming ? (
              <button
                type="button"
                onClick={onStopStreaming}
                aria-label="Stop response"
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 dark:bg-slate-200 dark:text-slate-900 dark:hover:bg-white"
              >
                <Square className="h-4 w-4 fill-current" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!draft.trim()}
                aria-label="Send message"
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 dark:bg-teal-600 dark:hover:bg-teal-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-600"
              >
                <ArrowUp className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </form>

          <p className="mt-2 hidden text-center text-xs text-slate-400 sm:block dark:text-slate-500">
            Press Enter to send · Shift + Enter for a new line
          </p>
        </div>
      </div>
    </div>
  );
}
