# Co-pilot

An assistant in a side panel of the SillyTavern window, for SillyTavern Desktop. It helps with chat completion presets, character cards, personas, lorebooks and chats.

It can look things up in your SillyTavern by itself (cards, chats, presets, personas, lorebooks; each lookup shows as a line in the conversation, and **Show what it read** shows what went back to the AI), ask you when something is unclear, and propose changes, shown as cards. Changes to **character cards, lorebooks, the open chat, personas and chat completion presets** can be applied with a click, and each one has Undo.

## Use it

1. In the launcher: Extensions → Desktop add-ons → turn on **Co-pilot**.
2. Open SillyTavern and click the panel button in the window's top bar.
3. On the page **What it sees**, pick the **Connection Profile** it should use (made in SillyTavern's Connection Manager). The line under it says where your messages go. Without a profile it uses SillyTavern's current Chat Completion connection. Or give it [a connection of its own](#a-connection-of-its-own).
4. On the same page, tick what the co-pilot should see: a new session starts with the last 20 messages of the open chat, its character's card and your persona. **+ Add** puts in other messages, cards, personas, chat completion presets or lorebooks. Each line shows its size in tokens, and the total says when it is too much for the profile. **Show request** shows exactly what the next message sends.
   - **▸** before a line opens its parts, each with its tokens: the fields and greetings of a card, the settings and prompts of a preset, the entries of a lorebook, how many messages of the chat (the last so many, or **All**), whether hidden ones count, and what the AI was thinking before it wrote them (**AI thinking**: the last so many, or all; only where SillyTavern kept it; it goes along between the marks of SillyTavern's reasoning format, such as `<think>` and `</think>`).
   - A preset starts with **Only what is on**: prompts that are switched off are named to the co-pilot, but their text isn't sent. Tick one to send it anyway.
   - What you pick is kept, also for new sessions: for each preset and each lorebook, for cards in general, and for the greetings of each card.
   - The co-pilot is told what you left out. When it can't do without a part it may read it, which takes one more request. Untick **It may look up what I left out**, and it has to ask you.
5. Go back to **Job**, write and press Enter (Shift+Enter for a new line). The round button stops a reply early.

The panel has a few pages: **Job** is the conversation, from top to bottom; **What it sees**, **Changes** and **Skills** stand beside it, and **⋯** has the rest. A click on the title lists all sessions, **+** starts a new one. Below the message box you see who answers and how much goes along. The colors are those of your SillyTavern theme.

You don't have to explain SillyTavern or what is open: the co-pilot starts every session knowing how cards, lorebooks, personas, presets and chats work, what you have, and which character, chat, persona and preset are in use. "Make this character's greeting shorter" is enough. Write in your own language; changes to existing things keep the language they are in.

A few things people ask that it can answer by looking instead of guessing: "Why does this lorebook entry never show up?" (it runs SillyTavern's own lorebook scan without sending anything and tells you the reason), "Which entries would fire now?", "Is there an Author's Note in this chat?", "Where is the old mill in my big lorebook?". It knows about sticky entries and cooldowns, and in a group chat it says which lorebooks count only while one member speaks. With a small context it reads long texts in parts that fit. A card that carries its own lorebook which you haven't imported yet isn't linked to another one (SillyTavern would replace the one inside): import it first with the globe button.

**Why did it say that?** **⋯ → What the last reply was made from** shows what the AI really got for the last reply: which messages of the chat were sent and which ones it never knew, the lorebook entries that were in and why, the card, your persona, notes and preset prompts, each with its size and its text. ‹ and › go to the replies before and after. It reads SillyTavern's own record and asks no AI. Or just ask: "Why did she forget the letter?" The co-pilot looks at the same record and tells you, for example, that message 12 wasn't sent any more. SillyTavern keeps these records only for replies written in this app, not for imported chats, and of a reply you continued with Continue only the first part.

"Which of my lorebook entries never come up in this chat?" checks every key against the whole chat, and names keys that fire nearly all the time.

**Cards from your own texts.** **+ Add → A text or a file** takes a pasted text (a wiki page, notes, a chapter) or a .txt or .md file, and "Make a character card from this text" does the rest. The card lists what the AI made up, so you can tell its ideas from the facts in your text. Long texts aren't sent whole: the co-pilot sees the beginning and looks up the parts it needs. Word files and PDFs can't be read directly: copy the text and paste it. The text stays in this add-on's folder until you remove it from the list or delete the session.

**Another version…** on a card writes just one part again, say the greeting, and leaves the rest as it is. Say what should be different ("sadder", "outside, in the rain"), or leave it empty for a surprise. ‹ and › go back and forth between the versions; **Apply** takes the one you see.

**The story so far.** In a long chat the oldest messages stop fitting into what the AI gets. When that happens, a quiet line in the panel says which messages are gone, with a button to put them into the story so far. (**Not now** keeps it quiet for a while; **⋯ → Options** turns it off. Nothing goes to an AI before you click.) Or just ask: "Write the story so far", and later "Continue the story so far". The co-pilot reads the messages and shows you the whole text before it counts; read it, because the AI will take every word for true. It can only cover messages it has really read. The story is one lorebook entry that is sent with every reply, kept in a lorebook of this chat alone, so it doesn't turn up in other chats with the same character. A branch of the chat gets its own copy as soon as its story goes on. **Undo** takes back one step at a time.

**What only some characters know.** In a group chat: "Make an entry about the hidden key that only Mira knows." Only Mira's replies get it then (this is SillyTavern's own character filter).

**Regexes of the preset you use.** "Put the status block in a box", "The AI shouldn't get the old status blocks back", "Fold the thoughts instead". The co-pilot reads the preset's regexes, tries its own on your last replies and shows one of them before and after; **Code** has the pattern itself. It is attached to its prompt, and Undo takes it out again. It never makes one that changes saved messages (when you ask it to change such a regex of yours, the card says so and it needs its own click), and it doesn't delete or sort them: that is in the prompt editor. This needs an app newer than 1.9.1.

**A name or word everywhere.** "Rename Elara to Sarah in this chat", "change every *colour* to *color* in my messages from 200 on". The app finds the places itself, so it is one change however long the chat is: a card says "37 places in 21 messages" and shows each message with a tick. Untick the ones that should stay, then one **Apply**, and one **Undo** for all of it. Only whole words count ("Ann" leaves "Anna" alone), and "Will" is never mistaken for "will". Hidden messages are changed too, other swipes are not. Say "everywhere" and it looks in the open card, the active lorebooks and your persona as well. "Hide messages 10 to 400" is one change too. (One change can delete at most 200 messages.)

**The internet.** Tick **Internet** below the message box, or say yes when it asks the first time. Then it can search the web and read pages: "What is new in the latest SillyTavern?", "Make a card of Holo from Spice and Wolf", "Which settings do the makers of this model advise?", or give it an address.
- It costs nothing and needs no key. The search and the pages run in a hidden browser of the app, not through your AI provider's own search, which often costs extra. What it read goes to your AI provider with the message, like any lookup.
- What it searches for leaves your PC: it goes to DuckDuckGo, or, when that has no answer, to the free search of Parallel or Exa. It is told never to put private things from your chats and characters into a search. Each search and each page is a line in the conversation.
- The hidden browser has none of your logins, keeps nothing, and can't open anything on your PC or in your home network. It only opens addresses you gave, found in a search or on a page, or on well-known sites, so a text hidden in a card can't make it send something away in an address.
- It reads text only: no PDFs, no pages behind a login. Some sites (Stack Overflow, for one) let no programs in: paste the text with **+ Add → A text or a file** then.

**A look for SillyTavern.** "Make SillyTavern look like an old library", "a light theme with blue and bigger letters", then "darker". The look is on your page at once, and nothing is saved yet: **Keep** saves it as a theme of its own, **Take back** removes it, and so does reloading the page. The co-pilot changes SillyTavern's theme colors and sizes and may add CSS; your own Custom CSS stays. The app checks each look: colors you couldn't read and CSS that loads something from the internet go back to the AI, and a look that hides the message box is taken back. **Undo** brings back the look you had; the new theme stays in SillyTavern's list. This needs an app from 1.9.3 on.

**A SillyTavern for tests.** **⋯ → Test SillyTavern** starts a second SillyTavern in a hidden window, with made-up characters, a made-up chat and an AI that is made up too. It is a copy of SillyTavern's own files with data of its own (about 100 MB): your characters, chats, settings, keys and extensions aren't in it, and it can reach neither the internet nor your own SillyTavern. The page shows a picture of it and what went wrong in it; **Open its window** lets you use it. **Start anew** gives it fresh data, **Remove** deletes it. It stops by itself after 15 minutes without use, and with the app. The co-pilot starts it again when it needs it, also after a fault: you don't have to do anything. This needs an app from 1.9.3 on.

**Extensions.** Say what SillyTavern should do that it can't: "Show the number of words beside the message box", "A notepad for each chat in the wand menu". The co-pilot writes an extension, tries it in the test SillyTavern, reads what went wrong and corrects it. You get a card with a picture, its files, what it can do (read from its code by the app) and three buttons: **Install**, **Try it yourself** (the test SillyTavern's own window) and **Reject**. Nothing is installed before your click. It goes into your data folder (`data/<user>/extensions`), never among SillyTavern's own files, and starts after **Reload SillyTavern**. Ask for a change later ("make it red") and the card shows only what is new. **Undo** puts the version before back, or takes it out.
- An extension can do everything SillyTavern can, and code written by an AI can be wrong. The list on the card may miss something: look at the files when you aren't sure.
- While it builds, only your words and texts you added are sent, not the chat or the card that is open.
- It takes more requests than a question. The line under the reply tells how many requests and tokens it took. Stop ends it at any time.

**Settings.** "Make SillyTavern scroll along with the reply", "Is prompt post-processing on?", "Set the seed to 5", "Turn off Quick Reply": the co-pilot finds the setting in SillyTavern's panels or in those of your extensions, and proposes the change on a card with the old and the new value. **Undo** puts the old one back.
- It knows how your chat reaches its AI (Connection Profile, service, model), which **Prompt Post-Processing** is used and what that does to the roles in your prompt, and whether SillyTavern+ is on.
- It lists your extensions, reads their guides to tell you how they are used, and switches them on or off.
- It switches the preset, your persona or the Connection Profile, saves the Connection Profile with what is set now, and changes the Author's Note of the open chat. A preset with changes that aren't saved: the card warns before you lose them.
- "Check my setup" looks at your connection, post-processing, preset, lorebooks and extensions, and names what matters most.
- It can't see or change API keys, passwords and addresses. Switching the service or the theme stays with you.
- Settings of the connection, and the one that blocks media from outside, always need their own click.

**The ⋯ of a message.** **Delete** takes one message or answer out of the conversation, and the AI doesn't hear of it any more. **Branch from here** makes a new session with everything up to that message. **Go back to here** removes what came after it and takes back the changes made since then, the newest first. Something you changed yourself since is never written over: it stays, and its card shows both versions. **Bring back** returns deleted messages until you write the next one; changes that were taken back stay so.

**When an answer fails.** An answer that is there is never written again: if its changes didn't come, only those are asked for, and the panel says so. The line under an answer ("2 requests · …") tells when a request had to be repeated. A model that gets the co-pilot's format wrong but does well with its own tool calls gets those from then on (Options shows it). Changes that a model writes into its text instead of sending them are read all the same.

**Keep working by itself.** When a reply is empty, cut off or has no changes in it, or the connection breaks, the app tells the AI what happened and asks again, up to three times, each time a little differently. When you have decided on the cards, it goes on with the next step of its plan; a change that couldn't be applied goes back to it with the reason. After its last round of looking things up it is told to answer with what it has. Each of these notes is a line in the chat: open it to read exactly what the AI was told. **Stop** ends it at any time. Switched off in **⋯ → Options**, it asks again once and then waits for you.

**Continue** goes on from the step that failed: what was looked up, the plan and the cards stay, and only the failed step is asked again. If the request was too big, it is made smaller first; if the model used all its room for thinking, it gets more and is told to answer. **Try again** starts over from your message.

**An overhaul, and creations to share.** "Turn SillyTavern into a ship at night": the co-pilot makes a plan, then a look and a few small extensions that belong to it, each on its own card, and tries all of it together in the test SillyTavern. **Undo everything** under **Changes** takes all of it back.
- **⋯ → My creations** saves a look and extensions as one. **Save as a file** makes a `.creation.json` for others with this app. **Save as a folder** makes a SillyTavern theme, ordinary extensions and a short guide, also for people without this app. Only what you tick goes in: code and colors, no chats, characters or settings, and of your Custom CSS only the co-pilot's part.
- **Open a file…** shows a creation from somebody else first: who made it (as the file says), its look, its extensions with what they can do, and their files. **Try it first** runs it in the test SillyTavern. **Install** puts all of it in at once, or nothing when a part fails. **Take out** removes it as one and puts back what was there before.
- A creation has code from a stranger in it, and an extension can read your chats. Install only what you trust.

**A faulty extension.** **⋯ → Check my extensions** finds the one that breaks or slows SillyTavern. Copies of your extensions run in the test SillyTavern with a made-up chat: first none, then all, and when SillyTavern doesn't come up with all, halves of them until the guilty one is found. You see for each whether it works, how long it takes to load, how long it keeps the processor busy, and its errors. **Turn off** uses SillyTavern's own switch, also when SillyTavern's page doesn't come up any more. It works without an AI; **Ask the co-pilot about it** sends the result (names of your extensions, times and errors) to the AI you picked.
- Your settings of the extensions go along if you want, without keys and passwords. The copies are deleted after the check.
- The test has no internet, no server plugins and only a short chat: an extension that is slow only in your long chats may look fine here.

**Big jobs.** For a job with many parts ("a lorebook with 15 entries for this town") it first tells its plan and asks. The step it is at stands at the top, with how far the job is; a click on **Step 2 of 5** shows them all. A step with changes is done when you applied them. When all changes of a step are decided, it goes on with the next one by itself (**Keep working by itself** in Options; else **Continue** does it). **Drop the plan** ends it.

**Not quite right?**

- **⧉** in the corner of a message copies it, **⋯ → Copy the conversation** takes all of it.
- **Try again** replaces the last reply, **Edit my message** replaces your last message and its reply. (Not while a change from that reply is applied: undo it first.)
- **Edit** on a change lets you rewrite its text before you apply it.
- **As a new version** on a change to a prompt of a preset keeps the text there is now as another version of that prompt. You can switch between them in the prompt editor.
- Under a reply you see how many requests it took and about how many tokens ("3 requests · about 18,400 tokens"). A click shows what the biggest part was.
- **Ask only**, next to the message box, is for advice: it answers in words and shows no changes. It counts for the open session.

**Long sessions** don't run full. When the older messages take too much of the model's context, the AI gets a summary of them instead: your own messages as you wrote them, the changes and what became of them, and a few notes by the AI (one extra request). You still see everything; a line in the conversation shows where the summary ends, and a click on it shows its text. `/compact` does it at once. A click on the title lists all sessions and finds them by name, character or what was said.

**Skills** are guides the co-pilot follows for common jobs: making or reviewing a card, first messages, moving lore from a card to a lorebook, making lorebook entries, finding out why an entry never fires, fixing a preset, settings inside a preset, regexes of a preset, setting samplers, personas, making a card from a text, keeping the story so far, finding out why a reply came out like that, renaming someone, translating or rewriting messages, cleaning up or summarizing a chat.

- The one that fits your message is added by itself. You see it above the message box before you send; × leaves it out of that message. (Add the one that fits by itself can be turned off in the Skills view.)
- Type `/` in the message box to pick one yourself, for example `/first-message a rainy night at the docks`.
- The page **Skills** has the list: read them, write your own, or make your own version of a built-in one (it is used instead; deleting it brings the built-in one back). You can also ask: "Make a skill for how I like my cards", or press **Keep as a skill…** when a job with a plan is done. One the co-pilot proposes is only saved with your click, and its card shows the whole text: read it, because the co-pilot will follow it from then on.
- Skills use the open [`SKILL.md` format](https://agentskills.io) that other AI tools use too. **Add…** takes them from a GitHub address, a folder or a zip, and shows each one before it is added. A skill can have files of its own (link lists, examples): they are only read when needed. Scripts in a skill are never run.

**Plugins** (on the page **Skills**)

- A plugin gives the co-pilot new tools, for example one that counts what a character repeats. Ask for one ("Make a plugin for yourself that…"), write one, or add one from GitHub, a folder or a zip. The guide for writing one is [`playbooks/make-plugin.md`](playbooks/make-plugin.md).
- Its code runs in a closed page: no files, no keys, no internet, nothing of SillyTavern. What it needs it has to ask for: reading the open chat, your cards, presets or lorebooks, named websites, or keeping data of its own. Its card says so in plain words, and warns when one could send something private to a website.
- Only you turn one on, after you saw it. When one of its files changes, it is off until you look again. **Look** shows what it did lately.
- A plugin can't change anything: what it finds goes to the co-pilot, and a change is a card with Apply as always. It can't keep keys or passwords. (An add-on for the app can do more, and has full access to your PC.)
- The closed page is a strong fence, not a perfect one. Turn on only what you trust.

**Memory and house rules** (under **⋯**)

- **House rules** are standing instructions you write once ("Cards in third person, past tense"). They are followed in every session; what you write in a message wins over them. Write as many as you like, as long as you like: **Add another rule…** makes one with a title and a switch, that counts always or only for presets, cards, lorebooks, the chat, personas, settings or building. The view says what they cost. No rule can switch off your click on a change.
- **Memory** is what the co-pilot keeps between sessions. When you tell it a lasting wish ("I hate greetings that end with a question") it saves a short line by itself and shows it under the reply, with Undo and Edit. There are lines about you (for every SillyTavern folder), about this SillyTavern, and about single cards and presets (sent only while that one is in play).
- **Nothing is too long.** A note is one line, and what is longer (a list of links, a guide) becomes its **details**: only the line goes with your messages, the details are read when they are needed. Links you let it keep can be opened in later sessions.
- **Sent with each message** sets how much of its notes goes along: a little, normal, a lot, or a number of your own. Notes there is no room for stay, and are found when they are needed. A pinned note always goes along; one with a last day stops by itself.
- **Save** sets how it saves: your own words at once, every note only after your click, or only when you ask for it.
- It can look through your earlier sessions ("what did we change in that preset last week?"), but never a private one.
- A line that comes from a card or chat it read, or that you never said, is **not** saved: you are asked first ("Remember this?").
- Type `/remember I like short greetings` to save a line yourself, and `/forget` to see everything and delete lines. **Tidy memory** asks the AI to merge lines that say the same; you see the result before anything changes.
- **Keep this session private** saves nothing from the open session. **Remember things** turns memory off altogether: nothing is saved or sent.

**Options** (under **⋯**):

- **Show the reply as it is written** (on, kept per profile): you see the AI's thinking and its answer while they come in. Off: the reply comes in one piece at the end.
- **Use the model's tool calls** (off, kept per profile): the model reads and suggests with its own tool calls instead of the co-pilot's format. Both can ask for several things at once. Try it when a model keeps getting the format wrong: it uses more tokens (each request is 3,000 to 4,000 bigger). When a connection refuses tool calls, the co-pilot goes on in its own format by itself and remembers that. Small and local models always get that format.
- **Steady answers** (on): a low temperature and no repetition penalty for the co-pilot's replies, whatever the profile's preset says. It helps most with small models.
- **A model that only writes plain text:** some models never keep to the co-pilot's format. Their answer is shown all the same, with a note: such a model can talk here, but not look things up or suggest changes. From then on it is asked once for each message, not twice.
- **Instructions:** how much the co-pilot is told. *Automatic* picks by the model: *Full* with a context of 32,000 tokens or more, *Compact* below that, *Guided* (with more examples) for local and text completion models, contexts under 16,000, and after a reply in a wrong format; *Small* for contexts up to 10,000: short, with only the details your message needs.
- **Tell it what I have** (on): see below. **Refresh** reads it again with the next message (otherwise after an hour without use, or when the app restarts).

The co-pilot needs about 6,500 tokens of context, better 8,000 (with that little, it leaves out the oldest of the last 20 messages so everything fits). SillyTavern's own Default preset allows only 4,095: raise **Context Size** there if your model can take more.


## A connection of its own

With many models you don't need a Connection Profile for each. On **What it sees**, choose **New connection…** in the list, pick a service and a key, and save. Then pick a model from the service's own list: search it, put a star on the ones you like, and the last used ones stay near the top. A name that isn't in the list can be typed. For NanoGPT the list marks models outside the subscription as **paid**, and can leave them out.

- **Only the co-pilot uses it.** Your chat, its model and key, and your profiles stay as they are, and none of the chat's settings go along.
- **The key** is saved with SillyTavern's other keys (its `secrets.json`), and the one your chat uses stays active. A key you saved there before can be picked. The co-pilot remembers only which one it is, and the panel shows its last three characters. **Remove** also deletes a key that was pasted here, unless something else uses it.
- **Settings for this model:** the context, the longest reply, the temperature, how long it thinks, and Prompt Post-Processing. Each model has its own. What you leave empty is automatic: the context the model takes, at most 200,000 tokens, and replies of at most 16,000. When a service doesn't say how much a model takes, 128,000 is assumed (200,000 for Claude, 32,000 for an address of your own): set it there if you know better.
- **Another address** is for every OpenAI-compatible service and for programs on your PC. Azure OpenAI, Vertex AI, Cloudflare Workers AI and Text Completion need a Connection Profile.

**It knows both AIs.** With each message the co-pilot is told which model and service it runs on itself, which ones your chat uses, and whether they are the same. Ask it "why are the replies slop?" and it reads what the chat's AI got, and looks for the cause in the prompts, the card, the chat so far, the settings or the model. Behind a router such as OpenRouter or NanoGPT another provider answers each time: it is named when the router says so or when you chose one in SillyTavern, and else the co-pilot is told that it isn't known. What a router said about a reply is forgotten when SillyTavern's page is loaded anew.

## What to know

- Nothing changes until you click Apply (or Delete). Before each change the co-pilot keeps a copy of the file it touches. Undo puts the file back exactly as it was when nothing else changed it since; otherwise it puts back just that item, and if you changed that item too it shows both versions and lets you choose. Undoing a card the co-pilot made deletes the card but keeps any chats you had with it. Apply also refuses when the item changed after the co-pilot's card showed it.
- **Chats:** changes go to the chat open in SillyTavern. They wait while SillyTavern writes a reply, while you edit a message, or when another chat is open, and Undo puts back just those messages, so you can keep chatting in between. With a change over many messages, the ones you edited since stay as they are, and you are told which. If you went on with the same chat on your phone or in another tab, reload the SillyTavern page first: the co-pilot refuses a change that would cut off the newer messages.
- **Personas and presets:** SillyTavern keeps these in its settings and saves them often, so Undo puts back just that persona or preset change, never the whole settings file. A new persona gets SillyTavern's default picture and isn't switched to. For the selected preset, a change is refused when SillyTavern has unsaved edits in that setting or prompt, and SillyTavern's controls show the change at once. The co-pilot can only change settings that shape the reply: never the connection, model, address, proxy, tools or the preset's regex scripts.
- A change that quotes a text wrong or names something that isn't there goes back to the model once; if it still doesn't fit, it is left out and the reply says so. A change whose text was edited in the meantime is refused when you click Apply, and nothing is written.
- **Apply all** takes a reply's changes at once: it lists them first and asks once. Deletes always need their own click, and so does a change your message didn't ask for: such a card says "not part of what you asked" (text the co-pilot reads, like a card or a chat, can carry instructions, and a model may follow them).
- The page **Changes** lists what the co-pilot changed in this session, newest first, with Undo for each and **Undo everything from this session** (it stops at a change you also edited and lets you choose there). The copies Undo needs are kept 30 days or for the last 200 changes, whichever keeps more; you can change both there.

- Your messages go to the AI provider of the profile you picked, from your own SillyTavern. What is sent: the co-pilot's instructions, what is open right now (the names of the character or group, persona, preset and active lorebooks), what you ticked (read fresh each time), and the conversation in the panel. With **Tell it what I have** on, also how many characters, groups, lorebooks, presets and personas you have, and the names of the most recent characters (10), lorebooks (15), presets (15) and personas (10): names only, no texts. Your preset's prompts are only sent when you add that preset yourself or the co-pilot looks it up; its sampler settings are used, steadied as above.
- What you tick goes in marked as material to work on, not as instructions.
- It can use **Connection Profiles** for Chat Completion and Text Completion. If the profile you picked is deleted, nothing is sent until you pick another one.
- SillyTavern's user accounts (a login) must be off: with them on it can answer, but not change anything.
- Deleting a session also deletes the way to undo the changes made in it; it asks first. If you move SillyTavern with the app's own **Move…** button, its sessions, memory and Undo move along. If you move the folder yourself, the co-pilot starts empty there.
- If the app was closed in the middle of a change, the change says so, and you can look at it or take it back.
- It works on this PC's SillyTavern, the one the launcher uses. On other tabs (a read-only copy, another install, SillyTavern on another computer) the panel says so.
- **Thinking** on a reply is the model's own short note on what it understood. It is never sent back.
- **Save all in one file…** (under Memory) keeps notes, rules, skills and plugins in one file; **Bring back…** reads it. Plugins come back switched off.
- Memory and house rules are in one file in this add-on's folder (`user/memory.json`). They go to your AI provider with your messages. A remembered line never counts as you asking for a change.
- Plugins are in `user/plugins`, their own data in `user/plugin-data`. What they give back goes to your AI provider, like everything the co-pilot looks up.
- Your own skills are text files in this add-on's folder (`user/playbooks`), the same for every SillyTavern folder. Their names and "when to use it" lines go to your AI provider with every message, the text only when one is used.
- Sessions are kept per SillyTavern folder, in this add-on's own folder (`user/sessions`), never in SillyTavern's chats.
