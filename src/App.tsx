import { useEffect, useMemo, useRef, useState } from "react";
import { Menu, Moon, Plus, Sun } from "lucide-react";
import { ChatView } from "./components/ChatView";
import { Sidebar } from "./components/Sidebar";
import type { ChatMessage, ChatSession } from "./types/chat";

const STORAGE_KEY = "solstice_chat_sessions_v1";
const THEME_STORAGE_KEY = "solstice_chat_theme_v1";

function createId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function createEmptySession(): ChatSession {
  const now = Date.now();
  return {
    id: createId(),
    title: "New conversation",
    messages: [],
    createdAt: now,
    updatedAt: now,
  };
}

function buildTitleFromMessage(text: string): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= 44) return cleaned;
  return `${cleaned.slice(0, 41).trimEnd()}...`;
}

function loadInitialSessions(): ChatSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [createEmptySession()];
    const parsed = JSON.parse(raw) as ChatSession[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // Ignore corrupt storage
  }
  return [createEmptySession()];
}

function loadInitialTheme(): "light" | "dark" {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "dark" || saved === "light") return saved;
    if (window.matchMedia?.("(prefers-color-scheme: dark)").matches) return "dark";
  } catch {
    // Default to light
  }
  return "light";
}

export default function App() {
  const [sessions, setSessions] = useState<ChatSession[]>(loadInitialSessions);
  const [activeSessionId, setActiveSessionId] = useState<string>(() => {
    const initial = loadInitialSessions();
    const sorted = [...initial].sort((a, b) => b.updatedAt - a.updatedAt);
    return sorted[0].id;
  });
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [theme, setTheme] = useState<"light" | "dark">(loadInitialTheme);

  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
    } catch {
      // Ignore quota errors
    }
  }, [sessions]);

  const activeSession = useMemo(() => {
    return sessions.find((s) => s.id === activeSessionId) ?? sessions[0];
  }, [sessions, activeSessionId]);

  useEffect(() => {
    if (activeSession && activeSession.id !== activeSessionId) {
      setActiveSessionId(activeSession.id);
    }
  }, [activeSession, activeSessionId]);

  const handleNewChat = () => {
    if (isStreaming) {
      abortControllerRef.current?.abort();
      setIsStreaming(false);
    }
    setErrorMessage(null);

    const existingEmpty = sessions.find((s) => s.messages.length === 0);
    if (existingEmpty) {
      setActiveSessionId(existingEmpty.id);
      return;
    }

    const fresh = createEmptySession();
    setSessions((prev) => [fresh, ...prev]);
    setActiveSessionId(fresh.id);
  };

  const handleSelectSession = (id: string) => {
    if (isStreaming) {
      abortControllerRef.current?.abort();
      setIsStreaming(false);
    }
    setErrorMessage(null);
    setActiveSessionId(id);
  };

  const handleDeleteSession = (id: string) => {
    if (id === activeSessionId && isStreaming) {
      abortControllerRef.current?.abort();
      setIsStreaming(false);
    }
    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== id);
      if (remaining.length === 0) {
        const fresh = createEmptySession();
        setActiveSessionId(fresh.id);
        return [fresh];
      }
      if (id === activeSessionId) {
        const sorted = [...remaining].sort((a, b) => b.updatedAt - a.updatedAt);
        setActiveSessionId(sorted[0].id);
      }
      return remaining;
    });
  };

  const handleClearAll = () => {
    if (isStreaming) {
      abortControllerRef.current?.abort();
      setIsStreaming(false);
    }
    setErrorMessage(null);
    const fresh = createEmptySession();
    setSessions([fresh]);
    setActiveSessionId(fresh.id);
  };

  const runCompletion = async (sessionId: string, historyForApi: ChatMessage[], assistantMsgId: string) => {
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsStreaming(true);
    setErrorMessage(null);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: historyForApi.map((m) => ({ role: m.role, text: m.text })),
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error || `Request failed with status ${response.status}`);
      }

      if (!response.body) {
        throw new Error("Empty response stream from server.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";

        for (const rawEvent of events) {
          const line = rawEvent
            .split("\n")
            .find((l) => l.startsWith("data: "));
          if (!line) continue;

          const jsonText = line.slice(6).trim();
          if (!jsonText) continue;

          const parsed = JSON.parse(jsonText) as
            | { type: "delta"; text: string }
            | { type: "done" }
            | { type: "error"; error: string };

          if (parsed.type === "error") {
            throw new Error(parsed.error || "Failed to generate response.");
          }

          if (parsed.type === "delta" && parsed.text) {
            setSessions((prev) =>
              prev.map((session) => {
                if (session.id !== sessionId) return session;
                return {
                  ...session,
                  updatedAt: Date.now(),
                  messages: session.messages.map((m) =>
                    m.id === assistantMsgId ? { ...m, text: m.text + parsed.text } : m
                  ),
                };
              })
            );
          }
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setSessions((prev) =>
          prev.map((session) => {
            if (session.id !== sessionId) return session;
            return {
              ...session,
              messages: session.messages.filter(
                (m) => !(m.id === assistantMsgId && m.text.trim().length === 0)
              ),
            };
          })
        );
        return;
      }

      const message =
        err instanceof Error ? err.message : "Something went wrong while generating a reply.";
      setErrorMessage(message);

      setSessions((prev) =>
        prev.map((session) => {
          if (session.id !== sessionId) return session;
          return {
            ...session,
            messages: session.messages.filter(
              (m) => !(m.id === assistantMsgId && m.text.trim().length === 0)
            ),
          };
        })
      );
    } finally {
      abortControllerRef.current = null;
      setIsStreaming(false);
    }
  };

  const handleSendMessage = async (text: string) => {
    if (!activeSession || isStreaming) return;
    const trimmed = text.trim();
    if (!trimmed) return;

    const now = Date.now();
    const userMessage: ChatMessage = {
      id: createId(),
      role: "user",
      text: trimmed,
      createdAt: now,
    };
    const assistantMessage: ChatMessage = {
      id: createId(),
      role: "model",
      text: "",
      createdAt: now + 1,
    };

    const nextMessagesForApi = [...activeSession.messages, userMessage];
    const targetSessionId = activeSession.id;

    setSessions((prev) =>
      prev.map((session) => {
        if (session.id !== targetSessionId) return session;
        const isFirstMessage = session.messages.length === 0;
        return {
          ...session,
          title: isFirstMessage ? buildTitleFromMessage(trimmed) : session.title,
          updatedAt: now,
          messages: [...session.messages, userMessage, assistantMessage],
        };
      })
    );

    await runCompletion(targetSessionId, nextMessagesForApi, assistantMessage.id);
  };

  const handleStopStreaming = () => {
    abortControllerRef.current?.abort();
  };

  const handleRetryLast = async () => {
    if (!activeSession || isStreaming) return;
    const validHistory = activeSession.messages.filter((m) => !m.error && m.text.trim().length > 0);
    const lastMessage = validHistory[validHistory.length - 1];
    if (!lastMessage || lastMessage.role !== "user") return;

    const assistantMessage: ChatMessage = {
      id: createId(),
      role: "model",
      text: "",
      createdAt: Date.now(),
    };

    const targetSessionId = activeSession.id;
    setSessions((prev) =>
      prev.map((session) => {
        if (session.id !== targetSessionId) return session;
        return {
          ...session,
          messages: [...validHistory, assistantMessage],
        };
      })
    );

    await runCompletion(targetSessionId, validHistory, assistantMessage.id);
  };

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-slate-50 text-slate-900 dark:bg-[#0B0F17] dark:text-slate-100">
      <Sidebar
        sessions={sessions}
        activeSessionId={activeSession?.id ?? ""}
        isOpenMobile={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        onSelectSession={handleSelectSession}
        onNewChat={handleNewChat}
        onDeleteSession={handleDeleteSession}
        onClearAll={handleClearAll}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur-md sm:px-6 dark:border-slate-800 dark:bg-[#0B0F17]/95">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setIsMobileSidebarOpen(true)}
              aria-label="Open chat history"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 md:hidden dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <span className="font-display text-base font-semibold tracking-tight text-slate-950 whitespace-nowrap shrink-0 dark:text-white">
              Solstice
            </span>
          </div>

          <p className="hidden max-w-sm truncate text-sm font-medium text-slate-500 sm:block dark:text-slate-400">
            {activeSession?.title ?? "New conversation"}
          </p>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === "light" ? "dark" : "light"))}
              aria-label={theme === "light" ? "Switch to dark theme" : "Switch to light theme"}
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 dark:border-slate-800 dark:bg-[#131A26] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              {theme === "light" ? (
                <Moon className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Sun className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={handleNewChat}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 md:hidden dark:border-slate-800 dark:bg-[#131A26] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New chat</span>
            </button>
          </div>
        </header>

        <ChatView
          messages={activeSession?.messages ?? []}
          isStreaming={isStreaming}
          errorMessage={errorMessage}
          onSendMessage={handleSendMessage}
          onStopStreaming={handleStopStreaming}
          onRetryLast={handleRetryLast}
          onDismissError={() => setErrorMessage(null)}
        />
      </div>
    </div>
  );
}
