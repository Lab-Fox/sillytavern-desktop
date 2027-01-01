# Chat

A plain chat with an AI, in the launcher of SillyTavern Desktop. It has nothing to do with characters or SillyTavern's chats, and works while SillyTavern is stopped.

1. Turn the add-on on. **Chat** appears in the launcher's sidebar.
2. Click **Connect to an AI**, pick a service, and paste a key or pick one that is saved in SillyTavern.
3. Pick a model and write. Enter sends, Shift+Enter makes a new line.

**Where things go**

- Your messages go to the service you picked, and nowhere else.
- A pasted key is encrypted by Windows. A key from SillyTavern stays there: the add-on remembers which one it is and reads it when you send. A key only goes to its own service.
- Chats are files in the add-on's folder (`user/chats`). A deleted one can be brought back for a minute, then it is gone.

Markdown is drawn with [streaming-markdown](https://github.com/PaulRichez/streaming-markdown) (MIT).
