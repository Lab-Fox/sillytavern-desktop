# Chat

A plain chat with an AI, in the launcher of SillyTavern Desktop. It has nothing to do with characters or SillyTavern's chats, and works while SillyTavern is stopped.

1. Turn the add-on on. **Chat** appears in the launcher's sidebar.
2. Click **Connect to an AI**, pick a service, and paste a key or pick one that is saved in SillyTavern.
3. Pick a model and write. Enter sends, Shift+Enter makes a new line.

**What it can do**

- **Edit** your message, or let the AI **answer again**. The older versions stay: `‹ 1 / 2 ›` switches between them, with everything that followed. Arrow up in the empty box edits your last message.
- **Continue** an answer that was cut off or stopped.
- **Search** all chats (Ctrl+F), other versions included.
- **Instructions** for all chats, and for one.
- **Files and pictures**: the clip button, drop, or paste. Text files and PDFs go along as text, pictures only to models that take them. A scanned PDF has no text: add pictures of its pages.
- **Long chats**: what no longer fits into the model is left out from the top, and a line shows where. This needs the model's size from the service; without it everything is sent.

- **AI apps on this PC**: what the launcher runs under AI apps (KoboldCpp, llama.cpp, ...) is there by itself while it runs, and so are Ollama and LM Studio at their usual addresses.
- **Web**: for one message, the model writes what to search for, the app searches and reads a few pages, and the answer names its sources. Off until you click it.
- **Tokens and price** of a chat, when the service tells them. What a subscription covers costs nothing.
- **Save as a file**: the chat as Markdown (point at it in the list).

**Where things go**

- Your messages go to the service you picked, and nowhere else. With **Web**, short searches go to DuckDuckGo (or Parallel or Exa when that fails), and the pages found are opened without your logins.
- A pasted key is encrypted by Windows. A key from SillyTavern stays there: the add-on remembers which one it is and reads it when you send. A key only goes to its own service.
- Chats are files in the add-on's folder (`user/chats`). Their files and pictures are in `user/files`. A deleted chat can be brought back for a minute, then it is gone with its files.

Markdown is drawn with [streaming-markdown](https://github.com/PaulRichez/streaming-markdown) (MIT). PDFs are read with Mozilla's [pdf.js](https://github.com/mozilla/pdf.js) (Apache 2.0), on this PC.
