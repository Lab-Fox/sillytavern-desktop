# Card Image Fixer

Optional add-on for **SillyTavern Desktop** by **Lab-Fox** (Fox).

Finds character cards whose picture is missing, a placeholder, blank, tiny or damaged, and picture links inside cards that no longer work. It then helps you find a replacement. No AI and no API keys.

## Features

- **Scan:** looks through your character folder on this PC and lists the cards with a broken picture under **Broken**. **Any card** lets you change the picture of every other card, too.
- **Find a new picture:** **Search** looks on Chub.ai and on picture sites (Safebooru, Wallhaven, Danbooru, Konachan; Yande.re, Openverse and Wikimedia Commons can be switched on under **Sources**). When the card comes from Chub.ai, its own picture there comes first. Or use your own: paste it, give its address, or choose a file.
- **Crop and apply:** cut the picture to a portrait, see how it looks in the chat and on the card, then **Apply**. The card's text is not touched.
- **Links:** lists the picture links inside your cards. **Check all links** says which are OK, dead or not sure. Replace a dead one or take it out; the rest of the text stays as it is.
- **Undo:** the last 30 changes are under **Recent changes**.
- **In the card itself:** a button in SillyTavern's character form, and an entry when you right-click a card's picture (the button needs the app 1.9.2 or newer).

## Privacy

- Scanning happens on your PC.
- Nothing is searched before you click **Search**. The words in the search field then go to the chosen sites. **SFW** is the usual setting; **Allow NSFW** is your choice.
- **Check all links** asks the sites the links point to.
