export type MessageRole = "user" | "model";

export interface ChatMessage {
  id: string;
  role: MessageRole;
  text: string;
  createdAt: number;
  error?: boolean;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}

export interface StarterPrompt {
  id: string;
  title: string;
  subtitle: string;
  prompt: string;
}
