export type Role = "user" | "assistant";

export interface ChatMessage {
  id: string;
  role: Role;
  text: string;
  imageBase64?: string | null;
  imageMimeType?: string | null;
  createdAt: string; // ISO string
}

export interface Thread {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}


