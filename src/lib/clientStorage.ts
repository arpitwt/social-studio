import { v4 as uuidv4 } from "uuid";
import type { ChatMessage, Thread } from "@/types/chat";

const THREADS_KEY = "cg:threads:v1";
const THREAD_MESSAGES_PREFIX = "cg:thread:v1:";

function isBrowser(): boolean {
  return typeof window !== "undefined" && !!window.localStorage;
}

export function loadThreads(): Thread[] {
  if (!isBrowser()) return [];
  const raw = window.localStorage.getItem(THREADS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as Thread[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveThreads(threads: Thread[]): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(THREADS_KEY, JSON.stringify(threads));
}

export function loadMessages(threadId: string): ChatMessage[] {
  if (!isBrowser()) return [];
  const key = THREAD_MESSAGES_PREFIX + threadId;
  const raw = window.localStorage.getItem(key);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as ChatMessage[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveMessages(threadId: string, messages: ChatMessage[]): void {
  if (!isBrowser()) return;
  const key = THREAD_MESSAGES_PREFIX + threadId;
  window.localStorage.setItem(key, JSON.stringify(messages));
}

export function createThread(title: string): Thread {
  const now = new Date().toISOString();
  return {
    id: uuidv4(),
    title,
    createdAt: now,
    updatedAt: now,
  };
}

export function deleteThread(threadId: string): void {
  if (!isBrowser()) return;
  const key = THREAD_MESSAGES_PREFIX + threadId;
  window.localStorage.removeItem(key);
  const threads = loadThreads().filter((t) => t.id !== threadId);
  saveThreads(threads);
}


