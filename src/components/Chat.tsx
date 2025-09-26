"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { v4 as uuidv4 } from "uuid";
import type { ChatMessage, Thread } from "@/types/chat";
import {
  createThread,
  deleteThread as deleteThreadFromStorage,
  loadMessages,
  loadThreads,
  saveMessages,
  saveThreads,
} from "@/lib/clientStorage";

type GenerateResponse = { text: string; imageBase64: string; imageMimeType?: string };

function extractErrorMessage(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (typeof value === "object" && value !== null && "error" in value) {
    const err = (value as { error?: unknown }).error;
    return typeof err === "string" ? err : undefined;
  }
  return undefined;
}

export default function Chat() {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [idea, setIdea] = useState("");
  const [shouldGenerateImage, setShouldGenerateImage] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);

  // Load threads on mount
  useEffect(() => {
    const existing = loadThreads();
    setThreads(existing);
    if (existing.length > 0) {
      setActiveThreadId(existing[0].id);
      setMessages(loadMessages(existing[0].id));
    }
  }, []);

  // Persist threads when they change
  useEffect(() => {
    saveThreads(threads);
  }, [threads]);

  // Persist messages for active thread
  useEffect(() => {
    if (!activeThreadId) return;
    saveMessages(activeThreadId, messages);
  }, [activeThreadId, messages]);

  // Auto-scroll to the latest message whenever messages update or the thread changes
  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container) return;
    container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
  }, [messages, activeThreadId]);

  function handleCopyText(message: ChatMessage) {
    if (!message.text) return;
    navigator.clipboard
      .writeText(message.text)
      .then(() => {
        setCopiedMessageId(message.id);
        setTimeout(() => setCopiedMessageId((prev) => (prev === message.id ? null : prev)), 1500);
      })
      .catch(() => {
        setError("Failed to copy text to clipboard.");
      });
  }

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) ?? null,
    [threads, activeThreadId]
  );

  function handleNewThread() {
    const title = "New thread";
    const t = createThread(title);
    const nextThreads = [t, ...threads];
    setThreads(nextThreads);
    setActiveThreadId(t.id);
    setMessages([]);
  }

  function handleSelectThread(id: string) {
    setActiveThreadId(id);
    setMessages(loadMessages(id));
  }

  function handleDeleteThread(id: string) {
    deleteThreadFromStorage(id);
    const remaining = threads.filter((t) => t.id !== id);
    setThreads(remaining);
    if (remaining.length > 0) {
      setActiveThreadId(remaining[0].id);
      setMessages(loadMessages(remaining[0].id));
    } else {
      setActiveThreadId(null);
      setMessages([]);
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const trimmed = idea.trim();
    if (!trimmed) return;

    let threadId = activeThreadId;
    if (!threadId) {
      const title = trimmed.slice(0, 48);
      const t = createThread(title);
      threadId = t.id;
      setThreads((prev) => [t, ...prev]);
      setActiveThreadId(threadId);
    } else {
      // update title on first user message if default title
      const current = threads.find((t) => t.id === threadId);
      if (current && (current.title === "New thread" || current.title.length < 4)) {
        const updated: Thread = { ...current, title: trimmed.slice(0, 48), updatedAt: new Date().toISOString() };
        setThreads((prev) => [updated, ...prev.filter((t) => t.id !== current.id)]);
      }
    }

    const userMsg: ChatMessage = {
      id: uuidv4(),
      role: "user",
      text: trimmed,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setIdea("");
    setIsLoading(true);

    try {
      const historyPayload = messages
        .slice(-10)
        .filter((m) => m.role === "user" || m.role === "assistant")
        .map((m) => ({ role: m.role, text: m.text }));

      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idea: trimmed, history: historyPayload, generateImage: shouldGenerateImage }),
      });
      if (!res.ok) {
        let messageFromServer: string | undefined;
        try {
          const errorData: unknown = await res.json();
          messageFromServer = extractErrorMessage(errorData);
        } catch {
          messageFromServer = undefined;
        }
        throw new Error(messageFromServer ?? `Request failed: ${res.status}`);
      }
      const data: GenerateResponse = await res.json();
      console.log("[Chat] Generate response", {
        textLen: data?.text?.length,
        hasB64: Boolean(data?.imageBase64),
        b64Len: data?.imageBase64?.length,
        mime: data?.imageMimeType ?? "image/png",
      });

      const assistantMsg: ChatMessage = {
        id: uuidv4(),
        role: "assistant",
        text: data.text,
        imageBase64: data.imageBase64 ?? undefined,
        imageMimeType: (data.imageBase64 ? (data.imageMimeType ?? "image/png") : undefined) as string | undefined,
        createdAt: new Date().toISOString(),
      };
      if (assistantMsg.imageBase64) {
        const src = `data:${assistantMsg.imageMimeType ?? "image/png"};base64,${assistantMsg.imageBase64.slice(0, 64)}...`;
        console.log("[Chat] Preview data URL prefix", src);
      }
      setMessages((prev) => [...prev, assistantMsg]);

      // bump updatedAt for thread
      if (threadId) {
        setThreads((prev) => {
          const t = prev.find((x) => x.id === threadId)!;
          const updated: Thread = { ...t, updatedAt: new Date().toISOString() };
          return [updated, ...prev.filter((x) => x.id !== t.id)];
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Unexpected error";
      setError(msg);
    } finally {
      setIsLoading(false);
      setShouldGenerateImage(false);
    }
  }

  return (
    <div className="h-screen bg-[#101113] text-stone-100 overflow-hidden">
      <main className="mx-auto flex h-full w-full max-w-6xl flex-col gap-8 px-4 py-8 sm:py-10 lg:py-14 overflow-hidden">
        <header className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.4em] text-stone-500">Social Studio</p>
            <h1 className="text-3xl font-semibold text-stone-50 sm:text-4xl">AI Social Post Designer</h1>
            <p className="mt-2 max-w-2xl text-sm text-stone-400">
              Capture an idea, keep iterations in tidy threads, and optionally pair the copy with a generated visual.
            </p>
          </div>
          {activeThread ? (
            <div className="rounded-xl border border-stone-800 bg-[#17181b] px-4 py-3 text-sm text-stone-300">
              <p className="text-xs uppercase tracking-wide text-stone-500">Active thread</p>
              <p className="mt-1 max-w-[240px] truncate font-medium text-stone-100">{activeThread.title}</p>
            </div>
          ) : null}
        </header>

        <div className="grid flex-1 gap-6 overflow-hidden lg:grid-cols-[280px_1fr]">
          <aside className="flex h-full flex-col rounded-xl border border-stone-800 bg-[#17181b] p-4 shadow-sm overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-[0.3em] text-stone-500">Threads</span>
              <button
                onClick={handleNewThread}
                type="button"
                className="rounded-lg border border-stone-700 bg-[#1d1e21] px-3 py-1.5 text-xs font-medium text-stone-100 transition hover:border-stone-600 hover:bg-[#222326]"
              >
                New thread
              </button>
            </div>

            <div className="mt-4 flex-1 space-y-2 overflow-y-auto pr-1">
              {threads.length === 0 ? (
                <p className="rounded-lg border border-stone-800 bg-[#1b1c1f] px-3 py-4 text-xs text-stone-400">
                  Start a thread to collect posts for a campaign or theme.
                </p>
              ) : (
                threads.map((t) => {
                  const isActive = t.id === activeThreadId;
                  return (
                    <button
                      key={t.id}
                      onClick={() => handleSelectThread(t.id)}
                      className={`w-full rounded-lg border px-3 py-2 text-left transition ${
                        isActive
                          ? "border-stone-500/60 bg-stone-600/20 text-stone-50"
                          : "border-stone-800 bg-[#1b1c1f] text-stone-200 hover:border-stone-500/50 hover:bg-[#202124]"
                      }`}
                    >
                      <div className="truncate text-sm font-medium">{t.title}</div>
                      <div className="mt-1 text-xs text-stone-500">
                        {new Date(t.updatedAt ?? t.createdAt).toLocaleString()}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {activeThread ? (
              <button
                onClick={() => handleDeleteThread(activeThread.id)}
                type="button"
                className="mt-4 w-full rounded-lg border border-rose-500/50 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-200 transition hover:border-rose-400/80 hover:bg-rose-500/20"
              >
                Delete thread
              </button>
            ) : null}
          </aside>

          <section className="flex h-full flex-col rounded-xl border border-stone-800 bg-[#17181b] shadow-sm overflow-hidden">
            <div
              ref={messagesContainerRef}
              className="flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-6"
            >
              {messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-stone-400">
                  <div className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-stone-800 bg-[#1b1c1f] text-lg">💡</div>
                  <p className="text-sm font-medium text-stone-200">No messages yet</p>
                  <p className="max-w-xs text-xs text-stone-500">
                    Share your first idea to start brainstorming. Toggle the image button when you want artwork alongside the copy.
                  </p>
                </div>
              ) : (
                <ul className="space-y-4">
                  {messages.map((m) => {
                    const isUser = m.role === "user";
                    return (
                      <li key={m.id} className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
                        <div
                          className={`max-w-[90%] rounded-xl border px-4 py-3 text-sm leading-relaxed shadow-sm sm:max-w-[75%] ${
                            isUser
                              ? "border-stone-500/60 bg-stone-600/20 text-stone-50"
                              : "border-stone-800 bg-[#1b1c1f] text-stone-100"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] uppercase tracking-[0.2em] text-stone-500">
                            <span>{isUser ? "You" : "AI"}</span>
                            <div className="flex items-center gap-2 text-[10px] normal-case">
                              <span>{new Date(m.createdAt).toLocaleString()}</span>
                              {!isUser ? (
                                <button
                                  type="button"
                                  onClick={() => handleCopyText(m)}
                                  className="rounded border border-stone-700 px-2 py-1 text-xs text-stone-300 transition hover:border-stone-500 hover:text-stone-100"
                                >
                                  {copiedMessageId === m.id ? "Copied" : "Copy"}
                                </button>
                              ) : null}
                            </div>
                          </div>
                          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-inherit">
                            {m.text}
                          </p>
                          {m.imageBase64 ? (
                            <div className="mt-3 space-y-2">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={`data:${m.imageMimeType ?? "image/png"};base64,${m.imageBase64}`}
                                alt="Generated"
                                className="w-full rounded-lg border border-stone-800 object-cover"
                              />
                              <div className="flex justify-end">
                                <a
                                  href={`data:${m.imageMimeType ?? "image/png"};base64,${m.imageBase64}`}
                                  download={`post-${m.id}.${(m.imageMimeType ?? "image/png").split("/")[1]}`}
                                  className="rounded-lg border border-stone-700 px-3 py-1 text-xs font-medium text-stone-200 transition hover:border-stone-500 hover:text-stone-100"
                                >
                                  Download image
                                </a>
                              </div>
                            </div>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <form onSubmit={handleSubmit} className="border-t border-stone-800 bg-[#17181b] px-4 py-4 sm:px-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <input
                  type="text"
                  placeholder="Enter your idea..."
                  value={idea}
                  onChange={(e) => setIdea(e.target.value)}
                  className="w-full rounded-lg border border-stone-800 bg-[#111214] px-4 py-3 text-sm text-stone-100 placeholder:text-stone-500 focus:border-stone-500 focus:outline-none focus:ring-2 focus:ring-stone-500/30"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShouldGenerateImage((prev) => !prev)}
                    disabled={isLoading}
                    className={`rounded-lg border px-4 py-2 text-xs font-medium transition ${
                      shouldGenerateImage
                        ? "border-stone-500/60 bg-stone-600/25 text-stone-50"
                        : "border-stone-700 bg-[#1a1b1e] text-stone-400"
                    } disabled:opacity-50`}
                  >
                    {shouldGenerateImage ? "Image: on" : "Image: off"}
                  </button>
                  <button
                    type="submit"
                    disabled={isLoading}
                    className="rounded-lg bg-stone-200 px-5 py-2.5 text-sm font-medium text-stone-900 transition hover:bg-stone-100 disabled:opacity-50"
                  >
                    {isLoading ? "Generating..." : "Generate"}
                  </button>
                </div>
              </div>
              {error ? (
                <div className="mt-2 text-xs text-rose-300">{error}</div>
              ) : null}
            </form>
          </section>
        </div>
      </main>
    </div>
  );
}


