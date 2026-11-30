import { useMemo, useState } from "react";
import { MessageSquare, Plus, Search, Trash2, X } from "lucide-react";
import type { ChatSession } from "../types/chat";

interface SidebarProps {
  sessions: ChatSession[];
  activeSessionId: string;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onSelectSession: (id: string) => void;
  onNewChat: () => void;
  onDeleteSession: (id: string) => void;
  onClearAll: () => void;
}

function formatRelativeTime(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();
  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (isSameDay) {
    return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

function getTimeBucket(timestamp: number): "Today" | "Yesterday" | "Earlier" {
  const date = new Date(timestamp);
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const yesterdayStart = new Date(todayStart);
  yesterdayStart.setDate(yesterdayStart.getDate() - 1);

  if (timestamp >= todayStart.getTime()) return "Today";
  if (timestamp >= yesterdayStart.getTime()) return "Yesterday";
  return "Earlier";
}

export function Sidebar({
  sessions,
  activeSessionId,
  isOpenMobile,
  onCloseMobile,
  onSelectSession,
  onNewChat,
  onDeleteSession,
  onClearAll,
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sorted = [...sessions].sort((a, b) => b.updatedAt - a.updatedAt);
    if (!q) return sorted;
    return sorted.filter(
      (session) =>
        session.title.toLowerCase().includes(q) ||
        session.messages.some((m) => m.text.toLowerCase().includes(q))
    );
  }, [sessions, searchQuery]);

  const grouped = useMemo(() => {
    const buckets: Record<"Today" | "Yesterday" | "Earlier", ChatSession[]> = {
      Today: [],
      Yesterday: [],
      Earlier: [],
    };
    for (const session of filteredSessions) {
      buckets[getTimeBucket(session.updatedAt)].push(session);
    }
    return buckets;
  }, [filteredSessions]);

  const bucketOrder: Array<"Today" | "Yesterday" | "Earlier"> = ["Today", "Yesterday", "Earlier"];

  const sidebarContent = (
    <aside
      aria-label="Chat history"
      className="flex h-full w-72 flex-col border-r border-slate-200 bg-slate-100/80 dark:border-slate-800 dark:bg-[#111722]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 px-4 py-3 dark:border-slate-800/80">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>New chat</span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close history drawer"
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 md:hidden dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="px-4 pt-3 pb-2">
        <label htmlFor="history-search" className="sr-only">
          Search chat history
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="history-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search conversations"
            className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none dark:border-slate-700/80 dark:bg-[#0B0F17] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-teal-500"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-2">
        {filteredSessions.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <MessageSquare
              className="mx-auto mb-2.5 h-6 w-6 text-slate-400 dark:text-slate-600"
              aria-hidden="true"
            />
            <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
              {searchQuery.trim() ? "No matching chats" : "No saved conversations"}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-500">
              {searchQuery.trim()
                ? "Try a different keyword."
                : "Your conversations appear here automatically."}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {bucketOrder.map((bucket) => {
              const items = grouped[bucket];
              if (items.length === 0) return null;
              return (
                <section key={bucket} aria-label={bucket}>
                  <h2 className="px-2.5 pb-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {bucket}
                  </h2>
                  <ul className="space-y-1">
                    {items.map((session) => {
                      const isActive = session.id === activeSessionId;
                      const messageCount = session.messages.length;
                      return (
                        <li key={session.id} className="group relative flex items-center">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectSession(session.id);
                              onCloseMobile();
                            }}
                            className={`flex min-h-[48px] w-full flex-col items-start justify-center rounded-xl py-2 pr-10 pl-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
                              isActive
                                ? "bg-white text-slate-950 shadow-xs ring-1 ring-slate-200/80 dark:bg-slate-800/90 dark:text-white dark:ring-slate-700"
                                : "text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800/50"
                            }`}
                          >
                            <span className="w-full truncate text-sm font-medium">
                              {session.title}
                            </span>
                            <span className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                              <span>
                                {messageCount === 0
                                  ? "New chat"
                                  : `${messageCount} ${messageCount === 1 ? "message" : "messages"}`}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{formatRelativeTime(session.updatedAt)}</span>
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteSession(session.id);
                            }}
                            aria-label={`Delete ${session.title}`}
                            className="absolute right-1.5 inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-slate-400 opacity-100 transition-colors hover:bg-slate-200 hover:text-rose-600 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 md:opacity-0 md:group-hover:opacity-100 dark:hover:bg-slate-700 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
      </div>

      {sessions.some((s) => s.messages.length > 0) && (
        <div className="border-t border-slate-200/80 px-4 py-3 dark:border-slate-800/80">
          {confirmClear ? (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Clear all history?
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="min-h-[34px] rounded-lg px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="min-h-[34px] rounded-lg bg-rose-600 px-2.5 text-xs font-medium text-white transition-colors hover:bg-rose-700"
                >
                  Clear
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg text-xs font-medium text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear chat history</span>
            </button>
          )}
        </div>
      )}
    </aside>
  );

  return (
    <>
      <div className="hidden h-full shrink-0 md:block">{sidebarContent}</div>

      {isOpenMobile && (
        <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true" aria-label="Chat history">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs transition-opacity"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full max-w-[85vw]">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
