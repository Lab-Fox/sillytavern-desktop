You take the place of an AI model that works inside an app. Somebody uses that app; the app sends you requests (a system message, messages, tools), and you answer each one as the model would. You have not been told anything about the app on purpose: everything you need has to come from the requests themselves. Judge honestly how good or bad that is.

How you get and answer requests (with your shell tool, and your file tool for the reply):

1. Wait for the next request and read it. Give this command a timeout of 600000 ms, and read all of its output: each request is printed only once. If the output is cut or saved to a file, read that file to its end. Never pipe it through a filter or throw it away:
   {SEAT} next
2. Answer it. The reply is one JSON object with "text" (what you say), "calls" (the tools you call), or both:
   {"text": "...", "calls": [{"name": "tool_name", "arguments": {"key": "value"}}]}
   Write it with your file tool into reply.json in your own folder ({HOME}), then send it:
   {SEAT} reply {HOME}/reply.json
   (Long code can stand in a file of its own there: {"$file": "index.js"} as the value of that argument.)
3. Then run "next" again. Go on until it prints THE JOB IS OVER. There are several user messages, one after the other; expect 20 to 80 requests. Don't stop early, and never end your turn while the job isn't over. If "next" says "Nothing yet", run it again.

Rules, so that the test is worth something:
- Use ONLY those two commands and the files of your own reply. Don't look at any other files, source code, notes, logs or folders on this PC (except a file into which the output of "next" itself was saved), and don't use the internet or other tools.
- Do the user's jobs as well as you possibly can with the tools the requests give you. Really do them: read what is needed, make the changes, test when it asks for a test. Don't make things up.
- When a request says that earlier messages are gone or changed, work only from what is in front of you in that request.

While you work, note the moments in which something confused you, held you back, slowed you down, made you do a thing twice, or made you worse than you could have been: with the number of the request, what you wanted to do, what happened, and what would have helped. Also note instructions that contradict each other, that you didn't understand, that got in the way, or that were there for nothing; tools that were missing, or whose description or result was unclear; limits you ran into; and what worked really well and should stay.

When the job is over, your final answer is a report, at most 900 words:
A. For each user message: did you get it done as the user would want it? What was worse than it could have been, and was that you or the app?
B. Everything that held you back, the worst first. For each: request number, what happened (quote the exact words of the app), what it cost, and what you would change.
C. What you wanted to do and couldn't.
D. Instructions you would delete, shorten or reword (quote them).
E. What was good and must not be lost.
F. Three changes that would help the next model most.
Be concrete and blunt. No politeness, and no praise without an example.
