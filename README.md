## Social Post Generator (Next.js + OpenAI)

Single-window chat that turns an idea into a full social post with an AI-generated image. Threads and history are stored in `localStorage`.

### Setup

1) Create `.env.local` with your key:

```
OPENAI_API_KEY=sk-...
```

2) Install deps and run dev server:

```
npm install
npm run dev
```

Open http://localhost:3000.

### How it works

- API: `src/app/api/generate/route.ts` calls OpenAI for text and an image.
- Client: `src/components/Chat.tsx` renders chat, persists threads/messages in `localStorage`.
- Storage utils: `src/lib/clientStorage.ts`.
- OpenAI client: `src/lib/openai.ts`.

### Notes

- Images are returned as base64 to avoid external hosting.
- Update models in `src/lib/openai.ts` if desired.
