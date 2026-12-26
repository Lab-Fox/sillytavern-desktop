'use strict';

const META_TAGS = new Set([
    'nsfw', 'sfw', 'oc', 'original', 'original character', 'anypov', 'any pov',
    'malepov', 'male pov', 'fempov', 'fem pov', 'pov', 'proxy', 'proxy enabled',
    'no proxy', 'slowburn', 'slow burn', 'fluff', 'angst', 'smut', 'dead dove',
    'chub', 'v2', 'v3', 'lorebook', 'alt greetings', 'alt greeting',
    'multiple greetings', 'roleplay', 'rp', 'bot', 'character', 'female',
    'male', 'nonbinary', 'non-binary', 'english', 'translated', 'series',
    'scenario', 'rpg', 'multi', 'multiple', 'first person', 'third person',
    'second person', 'dominant', 'submissive', 'switch', 'yandere', 'tsundere',
    'kuudere', 'dandere', 'wholesome', 'comedy', 'drama', 'romance', 'adventure',
    'action', 'slice of life', 'hurt/comfort', 'enemies to lovers',
    'friends to lovers', 'roommates', 'limitless', 'limited', 'open world',
    'sandbox', 'text adventure', 'game', 'simulator', 'interactive', 'narrator',
    'gm', 'story', 'world', 'sfw/nsfw', 'nsfw/sfw', 'male/female',
]);

const GENERIC_NAME_RE = /\b(rpg|simulator|sim|scenario|world|adventure|sandbox|system|narrator|story|untitled|chapter|campaign|chronicles|tales?|realm|universe|gm|game\s*master|multiple|cast|collection|bot)\b/i;

const SCENARIO_NAME_RE = /\b(rpg|scenario|simulator|world|realm|kingdom|empire|academy|guild|dungeon|apocalypse|isekai|sandbox|system|narrator|gm|multiple|cast|tavern|city|village|survival|campaign|chronicles|university|school\s+life|setting|world\s*building)\b/i;

const APPEARANCE_HEADER_RE = /^(?:[#*\s-]*)(?:appearance|physical(?:\s+appearance|\s+description)?|looks|body|outfit|attire|clothing|wears?|hair|eyes|gender|sex|species|race|height|age)\s*[:\-–]/i;

const SECTION_HEADER_RE = /^(?:[#*\s-]*)(?:[a-z][a-z\s/&]{1,28})\s*[:\-–]/i;

const NEGATION_RE = /\b(?:no|not|without|never|lacks?|lacking|non[-\s]?)(?:\s+(?:a|an|the|any))?\s*$/i;

// Curated anime-OC + scenery visual lexicon.
// kind: 'subject' | 'hair_color' | 'hair_style' | 'eye_color' | 'species' | 'outfit' | 'setting' | 'mood'
const VISUAL_LEXICON = [
    // Hair colors
    { id: 'silver_hair', label: 'silver hair', booruTag: 'silver_hair', webTerm: 'silver hair', kind: 'hair_color', priority: 90, re: /\b(?:silver|ash[-\s]?white|platinum)[-\s]+hair(?:ed)?\b|\bhair\s*[:\-–]\s*(?:silver|platinum)\b/i },
    { id: 'white_hair', label: 'white hair', booruTag: 'white_hair', webTerm: 'white hair', kind: 'hair_color', priority: 89, re: /\b(?:white|snow[-\s]?white|ivory|alabaster)[-\s]+hair(?:ed)?\b|\bhair\s*[:\-–]\s*(?:white|snow[-\s]?white)\b/i },
    { id: 'black_hair', label: 'black hair', booruTag: 'black_hair', webTerm: 'black hair', kind: 'hair_color', priority: 88, re: /\b(?:black|raven|ebony|jet[-\s]?black|dark|obsidian)[-\s]+hair(?:ed)?\b|\bhair\s*[:\-–]\s*(?:black|raven|ebony|jet[-\s]?black|dark)\b/i },
    { id: 'blonde_hair', label: 'blonde hair', booruTag: 'blonde_hair', webTerm: 'blonde hair', kind: 'hair_color', priority: 88, re: /\b(?:blond(?:e)?|golden|honey[-\s]?blond(?:e)?)[-\s]+hair(?:ed)?\b|\bhair\s*[:\-–]\s*(?:blond(?:e)?|golden)\b/i },
    { id: 'red_hair', label: 'red hair', booruTag: 'red_hair', webTerm: 'red hair', kind: 'hair_color', priority: 88, re: /\b(?:red|crimson|scarlet|auburn|ginger|ruby)[-\s]+hair(?:ed)?\b|\bhair\s*[:\-–]\s*(?:red|crimson|scarlet|auburn|ginger)\b/i },
    { id: 'pink_hair', label: 'pink hair', booruTag: 'pink_hair', webTerm: 'pink hair', kind: 'hair_color', priority: 88, re: /\b(?:pink|rose|pastel[-\s]?pink|sakura)[-\s]+hair(?:ed)?\b|\bhair\s*[:\-–]\s*(?:pink|rose)\b/i },
    { id: 'blue_hair', label: 'blue hair', booruTag: 'blue_hair', webTerm: 'blue hair', kind: 'hair_color', priority: 88, re: /\b(?:blue|navy|sapphire|azure|cyan|cobalt|teal)[-\s]+hair(?:ed)?\b|\bhair\s*[:\-–]\s*(?:blue|navy|cyan|azure)\b/i },
    { id: 'purple_hair', label: 'purple hair', booruTag: 'purple_hair', webTerm: 'purple hair', kind: 'hair_color', priority: 88, re: /\b(?:purple|violet|lavender|lilac|amethyst|plum)[-\s]+hair(?:ed)?\b|\bhair\s*[:\-–]\s*(?:purple|violet|lavender)\b/i },
    { id: 'green_hair', label: 'green hair', booruTag: 'green_hair', webTerm: 'green hair', kind: 'hair_color', priority: 88, re: /\b(?:green|emerald|mint|lime|jade)[-\s]+hair(?:ed)?\b|\bhair\s*[:\-–]\s*(?:green|emerald|mint)\b/i },
    { id: 'brown_hair', label: 'brown hair', booruTag: 'brown_hair', webTerm: 'brown hair', kind: 'hair_color', priority: 86, re: /\b(?:brown|brunette|chestnut|chocolate|mahogany|caramel)[-\s]+hair(?:ed)?\b|\bhair\s*[:\-–]\s*(?:brown|chestnut|brunette)\b/i },
    { id: 'orange_hair', label: 'orange hair', booruTag: 'orange_hair', webTerm: 'orange hair', kind: 'hair_color', priority: 87, re: /\b(?:orange|copper|tangerine)[-\s]+hair(?:ed)?\b|\bhair\s*[:\-–]\s*(?:orange|copper)\b/i },

    // Hair styles
    { id: 'twintails', label: 'twintails', booruTag: 'twintails', webTerm: 'twintails', kind: 'hair_style', priority: 66, re: /\b(?:twin[-\s]?tails?|pigtails?)\b/i },
    { id: 'ponytail', label: 'ponytail', booruTag: 'ponytail', webTerm: 'ponytail', kind: 'hair_style', priority: 64, re: /\bpony[-\s]?tail\b/i },
    { id: 'braid', label: 'braid', booruTag: 'braid', webTerm: 'braided hair', kind: 'hair_style', priority: 62, re: /\b(?:braid(?:ed|s)?|plait(?:ed)?)\b/i },
    { id: 'bob_cut', label: 'bob cut', booruTag: 'bob_cut', webTerm: 'bob cut', kind: 'hair_style', priority: 62, re: /\bbob[-\s]?cut\b/i },
    { id: 'messy_hair', label: 'messy hair', booruTag: 'messy_hair', webTerm: 'messy hair', kind: 'hair_style', priority: 55, re: /\b(?:messy|disheveled|bedhead|scruffy)[-\s]+hair\b/i },
    { id: 'long_hair', label: 'long hair', booruTag: 'long_hair', webTerm: 'long hair', kind: 'hair_style', priority: 52, re: /\blong[-\s]+(?:[a-z]+[-\s]+)?hair\b|\bwaist[-\s]?length\s+hair\b|\bflowing\s+hair\b/i },
    { id: 'short_hair', label: 'short hair', booruTag: 'short_hair', webTerm: 'short hair', kind: 'hair_style', priority: 52, re: /\bshort[-\s]+(?:[a-z]+[-\s]+)?hair\b|\bpixie[-\s]?cut\b/i },

    // Eye colors
    { id: 'heterochromia', label: 'heterochromia', booruTag: 'heterochromia', webTerm: 'heterochromia', kind: 'eye_color', priority: 86, re: /\bheterochromi(?:a|c)\b/i },
    { id: 'red_eyes', label: 'red eyes', booruTag: 'red_eyes', webTerm: 'red eyes', kind: 'eye_color', priority: 84, re: /\b(?:red|crimson|scarlet|ruby|blood[-\s]?red)[-\s]+eyes?\b|\beyes?\s*[:\-–]\s*(?:red|crimson|scarlet|ruby)\b/i },
    { id: 'blue_eyes', label: 'blue eyes', booruTag: 'blue_eyes', webTerm: 'blue eyes', kind: 'eye_color', priority: 84, re: /\b(?:blue|sapphire|azure|icy[-\s]?blue|cerulean|cobalt|ocean[-\s]?blue)[-\s]+eyes?\b|\beyes?\s*[:\-–]\s*(?:blue|sapphire|azure)\b/i },
    { id: 'green_eyes', label: 'green eyes', booruTag: 'green_eyes', webTerm: 'green eyes', kind: 'eye_color', priority: 84, re: /\b(?:green|emerald|jade|olive)[-\s]+eyes?\b|\beyes?\s*[:\-–]\s*(?:green|emerald|jade)\b/i },
    { id: 'yellow_eyes', label: 'golden eyes', booruTag: 'yellow_eyes', webTerm: 'golden eyes', kind: 'eye_color', priority: 84, re: /\b(?:gold(?:en)?|yellow|amber|honey)[-\s]+eyes?\b|\beyes?\s*[:\-–]\s*(?:gold(?:en)?|yellow|amber)\b/i },
    { id: 'purple_eyes', label: 'purple eyes', booruTag: 'purple_eyes', webTerm: 'purple eyes', kind: 'eye_color', priority: 84, re: /\b(?:purple|violet|amethyst|lavender|lilac)[-\s]+eyes?\b|\beyes?\s*[:\-–]\s*(?:purple|violet|amethyst)\b/i },
    { id: 'pink_eyes', label: 'pink eyes', booruTag: 'pink_eyes', webTerm: 'pink eyes', kind: 'eye_color', priority: 84, re: /\b(?:pink|magenta|rose)[-\s]+eyes?\b|\beyes?\s*[:\-–]\s*(?:pink|magenta)\b/i },
    { id: 'brown_eyes', label: 'brown eyes', booruTag: 'brown_eyes', webTerm: 'brown eyes', kind: 'eye_color', priority: 80, re: /\b(?:brown|hazel|chestnut|chocolate)[-\s]+eyes?\b|\beyes?\s*[:\-–]\s*(?:brown|hazel)\b/i },
    { id: 'black_eyes', label: 'black eyes', booruTag: 'black_eyes', webTerm: 'black eyes', kind: 'eye_color', priority: 78, re: /\b(?:black|obsidian|pitch[-\s]?black|onyx)[-\s]+eyes?\b|\beyes?\s*[:\-–]\s*(?:black|obsidian|onyx)\b/i },
    { id: 'glowing_eyes', label: 'glowing eyes', booruTag: 'glowing_eyes', webTerm: 'glowing eyes', kind: 'eye_color', priority: 60, re: /\bglowing[-\s]+eyes?\b/i },

    // Species / fantasy traits
    { id: 'fox_girl', label: 'fox ears', booruTag: 'fox_ears', webTerm: 'fox girl', kind: 'species', priority: 82, re: /\b(?:kitsune|fox[-\s]?girl|fox[-\s]?ears?|fox[-\s]?tail)\b/i },
    { id: 'cat_girl', label: 'cat ears', booruTag: 'cat_ears', webTerm: 'cat girl', kind: 'species', priority: 82, re: /\b(?:neko|cat[-\s]?girl|cat[-\s]?ears?|feline\s+ears?)\b/i },
    { id: 'wolf_girl', label: 'wolf ears', booruTag: 'wolf_ears', webTerm: 'wolf girl', kind: 'species', priority: 82, re: /\b(?:wolf[-\s]?girl|wolf[-\s]?ears?|werewolf|lupine)\b/i },
    { id: 'bunny_girl', label: 'bunny ears', booruTag: 'rabbit_ears', webTerm: 'bunny girl', kind: 'species', priority: 80, re: /\b(?:bunny[-\s]?girl|rabbit[-\s]?ears?|bunny[-\s]?ears?)\b/i },
    { id: 'dragon_girl', label: 'dragon', booruTag: 'dragon_horns', webTerm: 'dragon', kind: 'species', priority: 80, re: /\b(?:dragon[-\s]?girl|dragon[-\s]?horns?|half[-\s]?dragon|dragonkin|dragon\s+wings?)\b/i },
    { id: 'elf', label: 'elf', booruTag: 'pointy_ears', webTerm: 'elf', kind: 'species', priority: 80, re: /\b(?:elf|elven|high[-\s]?elf|dark[-\s]?elf|half[-\s]?elf|point(?:ed|y)[-\s]?ears?)\b/i },
    { id: 'demon', label: 'demon', booruTag: 'horns', webTerm: 'demon', kind: 'species', priority: 79, re: /\b(?:demon(?:ess|ic)?|devil|oni|tiefling|fiend|curved\s+horns?|demon\s+horns?)\b/i },
    { id: 'succubus', label: 'succubus', booruTag: 'succubus', webTerm: 'succubus', kind: 'species', priority: 81, re: /\bsuccubus\b/i },
    { id: 'angel', label: 'angel', booruTag: 'angel_wings', webTerm: 'angel', kind: 'species', priority: 79, re: /\b(?:angel(?:ic)?|seraph|valkyrie|feathered\s+wings?|angel\s+wings?|halo)\b/i },
    { id: 'vampire', label: 'vampire', booruTag: 'vampire', webTerm: 'vampire', kind: 'species', priority: 79, re: /\b(?:vampire|vampiric|dhampir)\b/i },
    { id: 'android', label: 'android', booruTag: 'android', webTerm: 'android cybernetic', kind: 'species', priority: 77, re: /\b(?:android|cyborg|automaton|robot[-\s]?girl|mecha)\b/i },
    { id: 'ghost', label: 'ghost', booruTag: 'ghost', webTerm: 'ghost spirit', kind: 'species', priority: 75, re: /\b(?:ghost|spirit|phantom|specter|banshee)\b/i },
    { id: 'mermaid', label: 'mermaid', booruTag: 'mermaid', webTerm: 'mermaid', kind: 'species', priority: 79, re: /\b(?:mermaid|siren|merfolk)\b/i },

    // Outfits & archetypes
    { id: 'witch', label: 'witch', booruTag: 'witch', webTerm: 'witch', kind: 'outfit', priority: 78, re: /\b(?:witch|witchcraft|sorceress)\b/i },
    { id: 'maid', label: 'maid', booruTag: 'maid', webTerm: 'maid outfit', kind: 'outfit', priority: 78, re: /\b(?:maid(?:\s+outfit|\s+dress)?|housemaid)\b/i },
    { id: 'shrine_maiden', label: 'shrine maiden', booruTag: 'miko', webTerm: 'shrine maiden', kind: 'outfit', priority: 78, re: /\b(?:shrine[-\s]?maiden|miko)\b/i },
    { id: 'school_uniform', label: 'school uniform', booruTag: 'school_uniform', webTerm: 'school uniform', kind: 'outfit', priority: 72, re: /\b(?:school[-\s]?uniform|sailor[-\s]?uniform|blazer\s+uniform|academy\s+uniform)\b/i },
    { id: 'military_uniform', label: 'military uniform', booruTag: 'military_uniform', webTerm: 'military uniform', kind: 'outfit', priority: 74, re: /\b(?:military[-\s]?uniform|officer\s+uniform|admiral|general\s+uniform|commander)\b/i },
    { id: 'knight', label: 'knight', booruTag: 'knight', webTerm: 'knight', kind: 'outfit', priority: 76, re: /\b(?:knight|paladin|valiant\s+warrior)\b/i },
    { id: 'armor', label: 'armor', booruTag: 'armor', webTerm: 'armor', kind: 'outfit', priority: 70, re: /\b(?:armou?r(?:ed)?|plate\s+mail|breastplate)\b/i },
    { id: 'kimono', label: 'kimono', booruTag: 'kimono', webTerm: 'kimono', kind: 'outfit', priority: 75, re: /\b(?:kimono|yukata|haori)\b/i },
    { id: 'ninja', label: 'ninja', booruTag: 'ninja', webTerm: 'ninja', kind: 'outfit', priority: 75, re: /\b(?:ninja|shinobi|kunoichi)\b/i },
    { id: 'samurai', label: 'samurai', booruTag: 'samurai', webTerm: 'samurai', kind: 'outfit', priority: 75, re: /\b(?:samurai|ronin)\b/i },
    { id: 'pirate', label: 'pirate', booruTag: 'pirate', webTerm: 'pirate', kind: 'outfit', priority: 75, re: /\b(?:pirate|buccaneer|corsair)\b/i },
    { id: 'assassin', label: 'assassin', booruTag: 'assassin', webTerm: 'assassin', kind: 'outfit', priority: 74, re: /\b(?:assassin|rogue|hitman)\b/i },
    { id: 'mage', label: 'mage', booruTag: 'mage', webTerm: 'mage wizard', kind: 'outfit', priority: 73, re: /\b(?:mage|wizard|sorcerer|enchanter|warlock|archmage)\b/i },
    { id: 'nun', label: 'nun', booruTag: 'nun', webTerm: 'nun', kind: 'outfit', priority: 75, re: /\b(?:nun|abbess|sister\s+habit)\b/i },
    { id: 'nurse', label: 'nurse', booruTag: 'nurse', webTerm: 'nurse', kind: 'outfit', priority: 74, re: /\bnurse\b/i },
    { id: 'gothic', label: 'gothic', booruTag: 'gothic', webTerm: 'gothic', kind: 'outfit', priority: 70, re: /\b(?:gothic|goth|lolita\s+dress)\b/i },
    { id: 'glasses', label: 'glasses', booruTag: 'glasses', webTerm: 'glasses', kind: 'outfit', priority: 68, re: /\b(?:glasses|spectacles|eyewear)\b/i },
    { id: 'lab_coat', label: 'lab coat', booruTag: 'lab_coat', webTerm: 'lab coat', kind: 'outfit', priority: 68, re: /\b(?:lab[-\s]?coat|scientist)\b/i },
    { id: 'hoodie', label: 'hoodie', booruTag: 'hoodie', webTerm: 'hoodie', kind: 'outfit', priority: 60, re: /\bhoodie\b/i },
    { id: 'suit', label: 'suit', booruTag: 'suit', webTerm: 'suit', kind: 'outfit', priority: 62, re: /\b(?:business\s+suit|tailored\s+suit|tuxedo|three[-\s]?piece\s+suit|suit\s+and\s+tie)\b/i },
    { id: 'dress', label: 'dress', booruTag: 'dress', webTerm: 'dress', kind: 'outfit', priority: 58, re: /\b(?:gown|evening\s+dress|sundress|black\s+dress|white\s+dress|red\s+dress|dress)\b/i },
    { id: 'cloak', label: 'cloak', booruTag: 'cloak', webTerm: 'cloak', kind: 'outfit', priority: 60, re: /\b(?:cloak|cape|mantle)\b/i },
    { id: 'jacket', label: 'jacket', booruTag: 'jacket', webTerm: 'jacket', kind: 'outfit', priority: 54, re: /\b(?:leather\s+jacket|jacket|trench\s*coat|coat)\b/i },
    { id: 'sweater', label: 'sweater', booruTag: 'sweater', webTerm: 'sweater', kind: 'outfit', priority: 54, re: /\b(?:sweater|cardigan|turtleneck)\b/i },
    { id: 'sword', label: 'sword', booruTag: 'sword', webTerm: 'sword', kind: 'outfit', priority: 64, re: /\b(?:sword|katana|blade|rapier|greatsword)\b/i },
    { id: 'staff', label: 'staff', booruTag: 'staff', webTerm: 'magic staff', kind: 'outfit', priority: 62, re: /\b(?:magic(?:al)?\s+staff|wooden\s+staff|wand)\b/i },

    // Setting / Scenery
    { id: 'castle', label: 'castle', booruTag: 'castle', webTerm: 'castle', kind: 'setting', priority: 84, re: /\b(?:castle|citadel|fortress|stronghold|keep)\b/i },
    { id: 'palace', label: 'palace', booruTag: 'palace', webTerm: 'palace', kind: 'setting', priority: 80, re: /\bpalace\b/i },
    { id: 'cyberpunk', label: 'cyberpunk', booruTag: 'cyberpunk', webTerm: 'cyberpunk', kind: 'setting', priority: 82, re: /\b(?:cyberpunk|dystopian\s+city|neon[-\s]?city)\b/i },
    { id: 'forest', label: 'forest', booruTag: 'forest', webTerm: 'forest', kind: 'setting', priority: 80, re: /\b(?:forest|woods|woodland|jungle|grove)\b/i },
    { id: 'cityscape', label: 'cityscape', booruTag: 'cityscape', webTerm: 'city', kind: 'setting', priority: 78, re: /\b(?:cityscape|metropolis|skyline|downtown|bustling\s+city|city\s+streets?)\b/i },
    { id: 'tavern', label: 'tavern', booruTag: 'tavern', webTerm: 'fantasy tavern', kind: 'setting', priority: 82, re: /\b(?:tavern|inn|pub|alehouse)\b/i },
    { id: 'dungeon', label: 'dungeon', booruTag: 'dungeon', webTerm: 'dungeon', kind: 'setting', priority: 82, re: /\b(?:dungeon|catacomb|labyrinth|crypt)\b/i },
    { id: 'ruins', label: 'ruins', booruTag: 'ruins', webTerm: 'ancient ruins', kind: 'setting', priority: 80, re: /\b(?:ruins|ruined|crumbling\s+temple|ancient\s+city)\b/i },
    { id: 'temple', label: 'temple', booruTag: 'temple', webTerm: 'temple', kind: 'setting', priority: 78, re: /\b(?:temple|sanctuary|monastery)\b/i },
    { id: 'shrine', label: 'shrine', booruTag: 'shrine', webTerm: 'shrine', kind: 'setting', priority: 78, re: /\b(?:torii|shrine)\b/i },
    { id: 'church', label: 'cathedral', booruTag: 'church', webTerm: 'cathedral church', kind: 'setting', priority: 76, re: /\b(?:cathedral|church|chapel)\b/i },
    { id: 'village', label: 'village', booruTag: 'village', webTerm: 'village', kind: 'setting', priority: 76, re: /\b(?:village|hamlet|town)\b/i },
    { id: 'classroom', label: 'classroom', booruTag: 'classroom', webTerm: 'classroom', kind: 'setting', priority: 76, re: /\bclassroom\b/i },
    { id: 'school', label: 'academy', booruTag: 'school', webTerm: 'academy school', kind: 'setting', priority: 70, re: /\b(?:academy|high\s+school|university|campus)\b/i },
    { id: 'library', label: 'library', booruTag: 'library', webTerm: 'library', kind: 'setting', priority: 78, re: /\b(?:library|archives?|bookshelves)\b/i },
    { id: 'mansion', label: 'mansion', booruTag: 'mansion', webTerm: 'mansion', kind: 'setting', priority: 76, re: /\b(?:mansion|manor|estate|villa)\b/i },
    { id: 'cafe', label: 'cafe', booruTag: 'cafe', webTerm: 'cozy cafe', kind: 'setting', priority: 76, re: /\b(?:cafe|café|coffee\s+shop|bakery)\b/i },
    { id: 'bedroom', label: 'bedroom', booruTag: 'bedroom', webTerm: 'bedroom', kind: 'setting', priority: 66, re: /\bbedroom\b/i },
    { id: 'garden', label: 'garden', booruTag: 'garden', webTerm: 'garden', kind: 'setting', priority: 74, re: /\b(?:garden|courtyard|greenhouse)\b/i },
    { id: 'meadow', label: 'meadow', booruTag: 'meadow', webTerm: 'meadow field', kind: 'setting', priority: 74, re: /\b(?:meadow|flower\s+field|prairie|grassland)\b/i },
    { id: 'cave', label: 'cave', booruTag: 'cave', webTerm: 'cave cavern', kind: 'setting', priority: 76, re: /\b(?:cave|cavern|grotto)\b/i },
    { id: 'desert', label: 'desert', booruTag: 'desert', webTerm: 'desert', kind: 'setting', priority: 76, re: /\b(?:desert|dunes|oasis|wasteland)\b/i },
    { id: 'island', label: 'island', booruTag: 'island', webTerm: 'island', kind: 'setting', priority: 74, re: /\b(?:island|archipelago)\b/i },
    { id: 'ocean', label: 'ocean', booruTag: 'ocean', webTerm: 'ocean sea', kind: 'setting', priority: 74, re: /\b(?:ocean|sea|seaside|harbor|port\s+city|coast)\b/i },
    { id: 'beach', label: 'beach', booruTag: 'beach', webTerm: 'beach', kind: 'setting', priority: 76, re: /\b(?:beach|shoreline|tropical)\b/i },
    { id: 'mountain', label: 'mountain', booruTag: 'mountain', webTerm: 'mountains', kind: 'setting', priority: 74, re: /\b(?:mountain(?:s|ous)?|peaks?|cliff)\b/i },
    { id: 'snow', label: 'snow', booruTag: 'snow', webTerm: 'snow winter', kind: 'setting', priority: 72, re: /\b(?:snow(?:y|fall|ing)?|winter|blizzard|tundra|frozen)\b/i },
    { id: 'rain', label: 'rain', booruTag: 'rain', webTerm: 'rainy', kind: 'setting', priority: 70, re: /\b(?:rain(?:y|ing|fall)?|downpour|storm)\b/i },
    { id: 'spaceship', label: 'spaceship', booruTag: 'spaceship', webTerm: 'spaceship sci-fi', kind: 'setting', priority: 82, re: /\b(?:spaceship|starship|space\s+station|cockpit|hull)\b/i },
    { id: 'space', label: 'space', booruTag: 'space', webTerm: 'outer space', kind: 'setting', priority: 76, re: /\b(?:outer\s+space|galaxy|nebula|cosmos|orbital)\b/i },
    { id: 'steampunk', label: 'steampunk', booruTag: 'steampunk', webTerm: 'steampunk', kind: 'setting', priority: 78, re: /\bsteampunk\b/i },
    { id: 'medieval', label: 'medieval', booruTag: 'medieval', webTerm: 'medieval', kind: 'setting', priority: 72, re: /\bmedieval\b/i },
    { id: 'dark_fantasy', label: 'dark fantasy', booruTag: 'dark_fantasy', webTerm: 'dark fantasy', kind: 'setting', priority: 75, re: /\bdark[-\s]?fantasy\b/i },
    { id: 'sci_fi', label: 'sci-fi', booruTag: 'science_fiction', webTerm: 'sci-fi', kind: 'setting', priority: 70, re: /\b(?:sci[-\s]?fi|science\s+fiction|futuristic)\b/i },
    { id: 'fantasy', label: 'fantasy', booruTag: 'fantasy', webTerm: 'fantasy', kind: 'setting', priority: 66, re: /\b(?:high[-\s]?fantasy|fantasy\s+world|magical\s+kingdom|fantasy)\b/i },

    // Mood / lighting / time
    { id: 'night', label: 'night', booruTag: 'night', webTerm: 'night', kind: 'mood', priority: 65, re: /\b(?:night(?:time)?|midnight|starry\s+sky)\b/i },
    { id: 'moonlight', label: 'moonlight', booruTag: 'moonlight', webTerm: 'moonlight', kind: 'mood', priority: 64, re: /\b(?:moonlight|moonlit|full\s+moon)\b/i },
    { id: 'sunset', label: 'sunset', booruTag: 'sunset', webTerm: 'sunset', kind: 'mood', priority: 64, re: /\b(?:sunset|dusk|twilight|golden\s+hour)\b/i },
    { id: 'neon_lights', label: 'neon lights', booruTag: 'neon_lights', webTerm: 'neon lights', kind: 'mood', priority: 66, re: /\bneon(?:[-\s]+lights?)?\b/i },
    { id: 'cozy', label: 'cozy', booruTag: 'cozy', webTerm: 'cozy', kind: 'mood', priority: 54, re: /\b(?:cozy|warm\s+hearth|fireplace|candlelit)\b/i },
    { id: 'magic', label: 'magic', booruTag: 'magic', webTerm: 'magic', kind: 'mood', priority: 58, re: /\b(?:magic(?:al)?\s+circle|arcane|glowing\s+runes?|enchanted)\b/i },
];

const SOURCE_PATTERNS = [
    {
        site: 'chub',
        re: /https?:\/\/(?:www\.)?(?:chub\.ai|venus\.chub\.ai|characterhub\.org)\/characters\/([a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+)/gi,
        toUrl: id => `https://chub.ai/characters/${id}`,
    },
    {
        site: 'character-tavern',
        re: /https?:\/\/(?:www\.)?character-tavern\.com\/character\/([a-zA-Z0-9_./-]+)/gi,
        toUrl: id => `https://character-tavern.com/character/${id}`,
    },
    {
        site: 'janitor',
        re: /https?:\/\/(?:www\.)?(?:janitorai\.com|jannyai\.com)\/characters\/([a-zA-Z0-9_-]+)/gi,
        toUrl: id => `https://janitorai.com/characters/${id}`,
    },
    {
        site: 'risu',
        re: /https?:\/\/realm\.risuai\.net\/character\/([a-zA-Z0-9_-]+)/gi,
        toUrl: id => `https://realm.risuai.net/character/${id}`,
    },
    {
        site: 'pygmalion',
        re: /https?:\/\/(?:www\.)?pygmalion\.chat\/character\/([a-zA-Z0-9_-]+)/gi,
        toUrl: id => `https://pygmalion.chat/character/${id}`,
    },
];

function extractOriginalSources(card) {
    if (!card || typeof card !== 'object') return [];
    const out = [];
    const seen = new Set();
    const add = (site, idOrPath, url) => {
        const cleanId = String(idOrPath || '').replace(/[).,;!?'"/]+$/, '').trim();
        if (!cleanId) return;
        const key = `${site}\0${cleanId.toLowerCase()}`;
        if (seen.has(key)) return;
        seen.add(key);
        out.push({ site, id: cleanId, url: url || '' });
    };

    const ext = card.extensions && typeof card.extensions === 'object' ? card.extensions : {};
    if (ext.chub && typeof ext.chub === 'object') {
        if (typeof ext.chub.full_path === 'string' && ext.chub.full_path.trim()) {
            const fp = ext.chub.full_path.trim().replace(/^\/+|\/+$/g, '');
            add('chub', fp, `https://chub.ai/characters/${fp}`);
        } else if (ext.chub.id) {
            add('chub', String(ext.chub.id), '');
        }
    }
    if (typeof ext.source_url === 'string' && ext.source_url.trim()) {
        scanTextForSources(ext.source_url, add);
    }
    if (ext.character_tavern && typeof ext.character_tavern === 'object') {
        const pathVal = ext.character_tavern.path || ext.character_tavern.id;
        if (pathVal) add('character-tavern', String(pathVal), `https://character-tavern.com/character/${pathVal}`);
    }
    if (ext.janitor && typeof ext.janitor === 'object' && ext.janitor.id) {
        add('janitor', String(ext.janitor.id), `https://janitorai.com/characters/${ext.janitor.id}`);
    }
    if (ext.risuai && typeof ext.risuai === 'object' && ext.risuai.id) {
        add('risu', String(ext.risuai.id), `https://realm.risuai.net/character/${ext.risuai.id}`);
    }

    const texts = [];
    if (Array.isArray(card.source)) {
        for (const s of card.source) texts.push(String(s || ''));
    }
    if (typeof card.creator_notes === 'string') texts.push(card.creator_notes);
    if (typeof card.description === 'string') texts.push(card.description);

    for (const t of texts) {
        scanTextForSources(t, add);
    }
    return out;
}

function scanTextForSources(text, add) {
    if (!text || !text.includes('http')) return;
    for (const pat of SOURCE_PATTERNS) {
        pat.re.lastIndex = 0;
        let m;
        while ((m = pat.re.exec(text)) !== null) {
            const cleanId = m[1].replace(/[).,;!?'"/]+$/, '');
            add(pat.site, cleanId, pat.toUrl(cleanId));
        }
    }
}

function cleanCardName(name) {
    const original = String(name || '');
    let cleaned = original
        // Strip bracketed annotations
        .replace(/\[[^\]]*\]/g, ' ')
        .replace(/\([^)]*\)/g, ' ')
        .replace(/【[^】]*】/g, ' ')
        .replace(/\{[^}]*\}/g, ' ')
        // Strip pipe suffixes
        .replace(/\|.*$/g, ' ')
        // Strip creator suffixes
        .replace(/\bby\s+@?[\w.-]+$/i, ' ')
        // Strip version tags
        .replace(/\bv\d+(?:\.\d+)?\b/gi, ' ')
        // Strip emojis/pictographs/symbols while keeping letters/numbers/punctuation like apostrophes/hyphens
        .replace(/\p{Extended_Pictographic}/gu, ' ')
        .replace(/[\uFE0F\u200D]/g, '')
        // Strip surrounding punctuation
        .replace(/^[\s\-–—_•:.,!?'"~*]+|[\s\-–—_•:.,!?'"~*]+$/g, '')
        .replace(/\s+/g, ' ')
        .trim();

    const looksGeneric = !cleaned || cleaned.length < 2 || GENERIC_NAME_RE.test(cleaned);
    return { original, cleaned, looksGeneric };
}

function stripUserClauses(text) {
    if (!text) return '';
    // Split into lines and sentences; drop lines/sentences heavily describing {{user}}
    return String(text)
        .split(/\r?\n/)
        .filter(line => {
            const trimmed = line.trim();
            if (/^(?:[#*\s-]*)(?:user|player|pov)\s*(?:'s\s+\w+)?\s*[:\-–]/i.test(trimmed)) return false;
            return true;
        })
        .map(line => {
            const sentences = line.split(/(?<=[.!?])\s+/);
            return sentences
                .filter(s => {
                    if (!/\{\{\s*user\s*\}\}/i.test(s)) return true;
                    // Keep sentence if it also explicitly names {{char}} or looks mostly about char
                    if (/\{\{\s*char\s*\}\}/i.test(s)) {
                        return false; // Mixed clause; safer to exclude from char trait extraction
                    }
                    return false;
                })
                .join(' ');
        })
        .join('\n');
}

function splitDescriptionBlocks(text) {
    const appearanceLines = [];
    const otherLines = [];
    let inAppearance = false;

    for (const rawLine of String(text || '').split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line) {
            inAppearance = false;
            continue;
        }
        if (APPEARANCE_HEADER_RE.test(line)) {
            inAppearance = true;
            appearanceLines.push(line);
        } else if (SECTION_HEADER_RE.test(line) && !/^(?:hair|eyes|skin|body|build|height|age|outfit|clothes|clothing|attire|wears?|wearing|face|features?|accessories?|wings?|ears?|tail|horns?|weapons?|style)\b/i.test(line.replace(/^[#*\s-]+/, ''))) {
            inAppearance = false;
            otherLines.push(line);
        } else if (inAppearance) {
            appearanceLines.push(line);
        } else {
            otherLines.push(line);
        }
    }

    return {
        appearanceText: appearanceLines.join('\n'),
        otherText: otherLines.join('\n'),
        hasAppearanceHeader: appearanceLines.length > 0,
    };
}

function matchWithNegationGuard(re, text) {
    const flags = re.flags.includes('g') ? re.flags : `${re.flags}g`;
    const gre = new RegExp(re.source, flags);
    let hits = 0;
    let m;
    while ((m = gre.exec(text)) !== null) {
        const prefix = text.slice(Math.max(0, m.index - 18), m.index);
        if (NEGATION_RE.test(prefix)) continue;
        hits++;
        if (hits >= 3) break;
    }
    return hits;
}

function detectSubject(card, charDescNoUser, tagsLower) {
    // 1. Explicit Gender / Sex line
    const genderMatch = /(?:^|\n)[#*\s-]*(?:gender|sex)\s*[:\-–]\s*([^\n,;]+)/i.exec(charDescNoUser);
    if (genderMatch) {
        const g = genderMatch[1].trim().toLowerCase();
        if (/\b(?:female|woman|girl|she\/her|feminine|trans\s*woman)\b/.test(g)) return { id: '1girl', label: '1girl', booruTag: '1girl', webTerm: 'girl', kind: 'subject', priority: 100 };
        if (/\b(?:male|man|boy|he\/him|masculine|trans\s*man)\b/.test(g)) return { id: '1boy', label: '1boy', booruTag: '1boy', webTerm: 'boy', kind: 'subject', priority: 100 };
    }

    // 2. Tags
    const hasFemTag = tagsLower.some(t => ['female', 'woman', 'girl', '1girl', 'waifu', 'femsub', 'femdom', 'mother', 'sister', 'princess', 'queen', 'goddess', 'witch', 'maid'].includes(t));
    const hasMaleTag = tagsLower.some(t => ['male', 'man', 'boy', '1boy', 'husbando', 'father', 'brother', 'prince', 'king', 'god'].includes(t));
    const hasMultiTag = tagsLower.some(t => ['multiple', 'multi', 'cast', 'group', 'harem', 'couple', 'duo'].includes(t));
    if (hasMultiTag && hasFemTag && !hasMaleTag) return { id: 'multiple_girls', label: 'multiple girls', booruTag: 'multiple_girls', webTerm: 'anime girls', kind: 'subject', priority: 95 };
    if (hasMultiTag && hasMaleTag && !hasFemTag) return { id: 'multiple_boys', label: 'multiple boys', booruTag: 'multiple_boys', webTerm: 'anime boys', kind: 'subject', priority: 95 };
    if (hasMultiTag && hasFemTag && hasMaleTag) return { id: 'couple', label: 'couple', booruTag: 'couple', webTerm: 'couple', kind: 'subject', priority: 95 };
    if (hasFemTag && !hasMaleTag) return { id: '1girl', label: '1girl', booruTag: '1girl', webTerm: 'girl', kind: 'subject', priority: 95 };
    if (hasMaleTag && !hasFemTag) return { id: '1boy', label: '1boy', booruTag: '1boy', webTerm: 'boy', kind: 'subject', priority: 95 };

    // 3. Pronoun ratio in description + personality (stripped of {{user}} clauses)
    const sample = `${charDescNoUser}\n${stripUserClauses(card.personality || '')}`;
    const sheCount = (sample.match(/\b(?:she|her|hers|herself)\b/gi) || []).length;
    const heCount = (sample.match(/\b(?:he|him|his|himself)\b/gi) || []).length;
    if (sheCount >= 2 && sheCount >= heCount * 1.6) {
        return { id: '1girl', label: '1girl', booruTag: '1girl', webTerm: 'girl', kind: 'subject', priority: 85 };
    }
    if (heCount >= 2 && heCount >= sheCount * 1.6) {
        return { id: '1boy', label: '1boy', booruTag: '1boy', webTerm: 'boy', kind: 'subject', priority: 85 };
    }

    // 4. Explicit nouns
    if (/\b(?:young\s+woman|woman|girl|maiden|lady|princess|queen|witch|maid|miko|succubus|goddess)\b/i.test(sample)) {
        return { id: '1girl', label: '1girl', booruTag: '1girl', webTerm: 'girl', kind: 'subject', priority: 75 };
    }
    if (/\b(?:young\s+man|man|boy|gentleman|prince|king|lord|sir)\b/i.test(sample)) {
        return { id: '1boy', label: '1boy', booruTag: '1boy', webTerm: 'boy', kind: 'subject', priority: 75 };
    }
    return null;
}

function extractVisualTraits(card) {
    if (!card || typeof card !== 'object') {
        return { subject: null, traits: [], scenery: [], hasAppearanceHeader: false, cleanTags: [] };
    }

    const tags = Array.isArray(card.tags) ? card.tags : [];
    const tagsLower = tags.map(t => String(t).trim().toLowerCase()).filter(Boolean);
    const tagsText = tagsLower.join(' , ');

    const charDescNoUser = stripUserClauses(card.description || '');
    const charPersNoUser = stripUserClauses(card.personality || '');
    const blocks = splitDescriptionBlocks(charDescNoUser);
    const otherCharText = `${blocks.otherText}\n${charPersNoUser}`;
    const sceneText = `${card.scenario || ''}\n${card.first_mes || ''}`;

    const subject = detectSubject(card, charDescNoUser, tagsLower);

    const scoreMap = new Map();
    const record = (entry, score) => {
        if (score <= 0) return;
        const prev = scoreMap.get(entry.id);
        if (prev) {
            prev.score += score;
        } else {
            scoreMap.set(entry.id, {
                id: entry.id,
                label: entry.label,
                booruTag: entry.booruTag,
                webTerm: entry.webTerm,
                kind: entry.kind,
                priority: entry.priority,
                score,
            });
        }
    };

    for (const entry of VISUAL_LEXICON) {
        const isSceneryKind = entry.kind === 'setting' || entry.kind === 'mood';
        let score = 0;

        if (isSceneryKind) {
            const nameHits = matchWithNegationGuard(entry.re, card.name || '');
            const tagHits = matchWithNegationGuard(entry.re, tagsText);
            const sceneHits = matchWithNegationGuard(entry.re, sceneText);
            const descHits = matchWithNegationGuard(entry.re, charDescNoUser);
            score = nameHits * 3 + tagHits * 2 + sceneHits * 2 + descHits * 1;
        } else {
            const appHits = matchWithNegationGuard(entry.re, blocks.appearanceText);
            const tagHits = matchWithNegationGuard(entry.re, tagsText);
            const otherHits = matchWithNegationGuard(entry.re, otherCharText);
            const sceneHits = matchWithNegationGuard(entry.re, sceneText);
            score = appHits * 3 + tagHits * 2 + otherHits * 1 + sceneHits * 0.5;
        }

        record(entry, score);
    }

    const all = Array.from(scoreMap.values()).sort((a, b) => (b.score * 10 + b.priority) - (a.score * 10 + a.priority));
    const traits = all.filter(x => x.kind !== 'setting' && x.kind !== 'mood');
    const scenery = all.filter(x => x.kind === 'setting' || x.kind === 'mood');

    // Clean visual tags from card.tags (filtering meta-tags)
    const cleanTags = [];
    const seenTags = new Set();
    for (const raw of tags) {
        const trimmed = String(raw || '').trim();
        const low = trimmed.toLowerCase();
        if (!trimmed || trimmed.length < 2 || trimmed.length > 30) continue;
        if (META_TAGS.has(low)) continue;
        if (seenTags.has(low)) continue;
        seenTags.add(low);
        cleanTags.push(trimmed);
    }

    return {
        subject,
        traits,
        scenery,
        hasAppearanceHeader: blocks.hasAppearanceHeader,
        cleanTags,
    };
}

function classifyCardType(card) {
    if (!card || typeof card !== 'object') {
        return { type: 'character', confidence: 0, scores: { character: 0, scenario: 0 }, reasons: ['no card metadata'] };
    }

    const extracted = extractVisualTraits(card);
    const name = String(card.name || '');
    const tagsLower = (Array.isArray(card.tags) ? card.tags : []).map(t => String(t).trim().toLowerCase());
    const descNoUser = stripUserClauses(card.description || '');

    let charScore = 0;
    let scenScore = 0;
    const reasons = [];

    // Name signals
    if (SCENARIO_NAME_RE.test(name)) {
        scenScore += 4;
        reasons.push('scenario keyword in name');
    }

    // Tag signals
    const scenTags = tagsLower.filter(t => ['scenario', 'rpg', 'world', 'sandbox', 'simulator', 'narrator', 'gm', 'open world', 'text adventure', 'multiple', 'multi', 'cast', 'worldbuilding', 'setting', 'isekai', 'dungeon', 'kingdom'].includes(t));
    if (scenTags.length > 0) {
        scenScore += Math.min(5, scenTags.length * 2);
        reasons.push(`scenario tags (${scenTags.slice(0, 3).join(', ')})`);
    }

    // Appearance header is a very strong single-character signal
    if (extracted.hasAppearanceHeader) {
        charScore += 4;
        reasons.push('has appearance section');
    }

    // Physical traits vs scenery count
    const physCount = extracted.traits.length;
    const scenCount = extracted.scenery.length;
    if (physCount >= 2) {
        charScore += Math.min(5, physCount);
        reasons.push(`${physCount} physical visual traits`);
    } else if (physCount === 1) {
        charScore += 1.5;
    }
    if (scenCount >= 2) {
        scenScore += Math.min(5, scenCount * 1.2);
        reasons.push(`${scenCount} scenery/world traits`);
    }

    // Subject & pronoun dominance
    const sheCount = (descNoUser.match(/\b(?:she|her|hers)\b/gi) || []).length;
    const heCount = (descNoUser.match(/\b(?:he|him|his)\b/gi) || []).length;
    if (sheCount >= 3 && sheCount >= heCount * 1.8) {
        charScore += 3;
        reasons.push('female protagonist pronouns');
    } else if (heCount >= 3 && heCount >= sheCount * 1.8) {
        charScore += 3;
        reasons.push('male protagonist pronouns');
    } else if (sheCount <= 1 && heCount <= 1) {
        scenScore += 2;
        reasons.push('no single-protagonist pronouns');
    }

    // If description mentions "you are" / "welcome to" / "world of" heavily with no gender
    if (/\b(?:welcome to|world of|in this (?:world|realm|rpg|scenario|city|academy)|narrator|game\s*master)\b/i.test(`${descNoUser}\n${card.first_mes || ''}`)) {
        scenScore += 2.5;
        reasons.push('world/narrator framing');
    }

    const type = scenScore > charScore ? 'scenario' : 'character';
    const diff = Math.abs(scenScore - charScore);
    const total = Math.max(1, scenScore + charScore);
    const confidence = Math.min(1, Number((0.5 + (diff / total) * 0.5).toFixed(2)));

    return {
        type,
        confidence,
        scores: {
            character: Number(charScore.toFixed(1)),
            scenario: Number(scenScore.toFixed(1)),
        },
        reasons,
    };
}

function dedupeTagArray(tags) {
    const out = [];
    const seen = new Set();
    for (const t of tags) {
        const clean = String(t || '').trim().toLowerCase().replace(/\s+/g, '_');
        if (!clean || seen.has(clean)) continue;
        seen.add(clean);
        out.push(clean);
    }
    return out;
}

function buildQueriesFromActive(activeChips, cardType, style, cleanedName, customQuery = '') {
    const booruQueries = [];
    const webQueries = [];

    const custom = String(customQuery || '').trim();
    if (custom) {
        const customTags = dedupeTagArray(custom.split(/[,\s]+/).filter(t => t.length > 1)).slice(0, 4);
        if (customTags.length >= 2) {
            booruQueries.push(customTags);
            booruQueries.push(customTags.slice(0, 2));
        } else if (customTags.length === 1) {
            booruQueries.push(customTags);
        }
        webQueries.push(custom);
    }

    const booruTags = dedupeTagArray(activeChips.map(c => c.booruTag || c.label));
    if (booruTags.length >= 4) {
        booruQueries.push(booruTags.slice(0, 4));
    }
    if (booruTags.length >= 3) {
        booruQueries.push(booruTags.slice(0, 3));
    }
    if (booruTags.length >= 2) {
        booruQueries.push(booruTags.slice(0, 2));
    } else if (booruTags.length === 1) {
        booruQueries.push(booruTags.slice(0, 1));
    }

    // Also include a helpful 2-tag fallback mixing first anchor + last specific trait
    if (booruTags.length >= 3) {
        const pair = [booruTags[0], booruTags[booruTags.length - 1]];
        const key = pair.join(' ');
        if (!booruQueries.some(q => q.join(' ') === key)) {
            booruQueries.push(pair);
        }
    }

    const styleSuffix = style === 'realistic'
        ? (cardType === 'scenario' ? 'concept art landscape' : 'realistic portrait')
        : style === 'fantasy'
            ? (cardType === 'scenario' ? 'fantasy landscape concept art' : 'fantasy character art')
            : (cardType === 'scenario' ? 'anime scenery background landscape' : 'anime character illustration portrait');

    const webTerms = activeChips
        .filter(c => c.kind !== 'subject' && c.booruTag !== 'scenery' && c.booruTag !== 'no_humans')
        .map(c => c.webTerm || c.label)
        .slice(0, 4);

    if (webTerms.length > 0) {
        webQueries.push(`${webTerms.join(' ')} ${styleSuffix}`.trim());
        if (webTerms.length > 2) {
            webQueries.push(`${webTerms.slice(0, 2).join(' ')} ${styleSuffix}`.trim());
        }
    } else {
        webQueries.push(styleSuffix);
    }

    if (cleanedName && cleanedName.cleaned && !cleanedName.looksGeneric) {
        const nameHint = style === 'anime' ? 'anime illustration' : style === 'realistic' ? 'portrait' : 'art';
        webQueries.push(`${cleanedName.cleaned} ${nameHint}`);
    }

    // Deduplicate booruQueries and webQueries
    const uniqueBooru = [];
    const seenBooru = new Set();
    for (const q of booruQueries) {
        const key = q.join(' ');
        if (!key || seenBooru.has(key)) continue;
        seenBooru.add(key);
        uniqueBooru.push(q);
    }

    const uniqueWeb = [];
    const seenWeb = new Set();
    for (const q of webQueries) {
        const norm = q.trim();
        const key = norm.toLowerCase();
        if (!norm || seenWeb.has(key)) continue;
        seenWeb.add(key);
        uniqueWeb.push(norm);
    }

    return { booruQueries: uniqueBooru, webQueries: uniqueWeb };
}

function buildQueryPlan(card, opts = {}) {
    const style = opts.style || 'anime';
    const mode = opts.mode || 'auto';
    const rating = opts.rating || 'safe';

    const classification = classifyCardType(card);
    const cardType = (mode === 'character' || mode === 'scenario') ? mode : classification.type;
    const sources = extractOriginalSources(card);
    const cleanedName = cleanCardName(card?.name || '');
    const extracted = extractVisualTraits(card);

    const chips = [];
    const seenIds = new Set();
    const pushChip = (chip, active) => {
        const key = String(chip.booruTag || chip.id || chip.label).toLowerCase();
        if (!key || seenIds.has(key)) return;
        seenIds.add(key);
        chips.push({
            id: chip.id || key,
            label: chip.label,
            booruTag: chip.booruTag || key.replace(/\s+/g, '_'),
            webTerm: chip.webTerm || chip.label,
            kind: chip.kind || 'tag',
            active: Boolean(active),
        });
    };

    if (cardType === 'scenario') {
        pushChip({ id: 'scenery', label: 'scenery', booruTag: 'scenery', webTerm: 'scenery', kind: 'anchor' }, true);
        pushChip({ id: 'no_humans', label: 'no humans', booruTag: 'no_humans', webTerm: '', kind: 'anchor' }, true);

        let activeCount = 2;
        const maxActive = 5;
        for (const s of extracted.scenery) {
            const shouldActivate = activeCount < maxActive && (s.kind === 'setting' || activeCount >= 4);
            pushChip(s, shouldActivate);
            if (shouldActivate) activeCount++;
        }
        // If fewer than 4 active chips, activate remaining mood chips
        if (activeCount < 4) {
            for (const c of chips) {
                if (!c.active && c.kind === 'mood' && activeCount < 4) {
                    c.active = true;
                    activeCount++;
                }
            }
        }
        // Inactive optional character tags for user toggle
        for (const t of extracted.traits.slice(0, 6)) {
            pushChip(t, false);
        }
    } else {
        let activeCount = 0;
        if (extracted.subject) {
            pushChip(extracted.subject, true);
            activeCount++;
        }

        // Pick at most 1 primary hair color and 1 primary eye color as active by default
        const bestHair = extracted.traits.find(t => t.kind === 'hair_color');
        const bestEyes = extracted.traits.find(t => t.kind === 'eye_color');
        const bestSpecies = extracted.traits.find(t => t.kind === 'species');
        const bestOutfit = extracted.traits.find(t => t.kind === 'outfit');
        const bestHairStyle = extracted.traits.find(t => t.kind === 'hair_style');

        for (const pick of [bestHair, bestEyes, bestSpecies, bestOutfit, bestHairStyle]) {
            if (!pick) continue;
            const shouldActivate = activeCount < 5;
            pushChip(pick, shouldActivate);
            if (shouldActivate) activeCount++;
        }

        // Add remaining extracted character traits as inactive chips
        for (const t of extracted.traits) {
            pushChip(t, false);
        }
        // Add scenery traits as inactive chips so user can toggle environment context
        for (const s of extracted.scenery.slice(0, 5)) {
            pushChip(s, false);
        }
    }

    // Add clean card tags as inactive optional chips
    for (const tag of extracted.cleanTags.slice(0, 6)) {
        pushChip({
            id: `tag_${tag.toLowerCase().replace(/\s+/g, '_')}`,
            label: tag.toLowerCase(),
            booruTag: tag.toLowerCase().replace(/\s+/g, '_'),
            webTerm: tag.toLowerCase(),
            kind: 'tag',
        }, false);
    }

    const activeChips = chips.filter(c => c.active);
    const { booruQueries, webQueries } = buildQueriesFromActive(activeChips, cardType, style, cleanedName);

    return {
        cardType,
        classification,
        sources,
        cleanedName,
        chips,
        booruQueries,
        webQueries,
        rating,
        style,
    };
}

function rebuildQueriesFromChips(chips, opts = {}) {
    const style = opts.style || 'anime';
    const cardType = opts.cardType || 'character';
    const cleanedName = typeof opts.cleanedName === 'string'
        ? { cleaned: opts.cleanedName, looksGeneric: false }
        : (opts.cleanedName || null);
    const activeChips = (Array.isArray(chips) ? chips : []).filter(c => c && c.active);
    return buildQueriesFromActive(activeChips, cardType, style, cleanedName, opts.customQuery || '');
}

const STOP_WORDS = new Set([
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'your', 'you',
    'are', 'was', 'were', 'have', 'has', 'had', 'not', 'but', 'all', 'any',
    'can', 'will', 'just', 'like', 'about', 'over', 'under', 'here', 'there',
    'their', 'them', 'they', 'our', 'out', 'one', 'two', 'his', 'her', 'she',
    'him', 'its', 'who', 'what', 'when', 'where', 'image', 'img', 'pic', 'photo',
    'picture', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'http', 'https', 'www',
]);

function buildLinkQuery(linkInfo, card, opts = {}) {
    const style = opts.style || 'anime';
    const alt = String(linkInfo?.alt || '').trim();
    const snippet = String(linkInfo?.snippet || '').trim();
    const combinedText = `${alt} . ${snippet}`.trim();

    const syntheticCard = {
        name: alt,
        description: combinedText,
        personality: '',
        scenario: card?.scenario || '',
        first_mes: '',
        tags: [],
    };
    const extracted = extractVisualTraits(syntheticCard);
    const chips = [];
    const seen = new Set();
    const addChip = (c, active = true) => {
        const key = String(c.booruTag || c.label).toLowerCase();
        if (!key || seen.has(key)) return;
        seen.add(key);
        chips.push({
            id: c.id || key,
            label: c.label,
            booruTag: c.booruTag || key.replace(/\s+/g, '_'),
            webTerm: c.webTerm || c.label,
            kind: c.kind || 'tag',
            active,
        });
    };

    for (const t of extracted.traits.slice(0, 3)) addChip(t, true);
    for (const s of extracted.scenery.slice(0, 3)) addChip(s, true);

    // Pull up to 3 descriptive words from alt text if present
    if (alt) {
        const words = alt
            .toLowerCase()
            .replace(/[^a-z0-9\s-]/g, ' ')
            .split(/\s+/)
            .filter(w => w.length >= 3 && !STOP_WORDS.has(w));
        for (const w of words.slice(0, 3)) {
            addChip({ id: `alt_${w}`, label: w, booruTag: w, webTerm: w, kind: 'alt' }, true);
        }
    }

    // Fallback to parent card's traits/scenery if link text had no visual cues
    if (chips.length === 0 && card) {
        const parentPlan = buildQueryPlan(card, { style });
        for (const c of parentPlan.chips.filter(x => x.active).slice(0, 4)) {
            addChip(c, true);
        }
    }

    const active = chips.filter(c => c.active);
    const hasScenery = active.some(c => c.kind === 'setting' || c.kind === 'mood');
    const cardType = hasScenery && !active.some(c => c.kind === 'hair_color' || c.kind === 'eye_color')
        ? 'scenario'
        : 'character';
    const { booruQueries, webQueries } = buildQueriesFromActive(active, cardType, style, null);

    // Put raw alt query first if meaningful
    if (alt && alt.length >= 3 && !/^image$/i.test(alt)) {
        const altQuery = style === 'anime' ? `${alt} anime illustration` : alt;
        if (!webQueries.some(q => q.toLowerCase() === altQuery.toLowerCase())) {
            webQueries.unshift(altQuery);
        }
    }

    return { webQueries, booruQueries, chips };
}

module.exports = {
    META_TAGS,
    extractOriginalSources,
    cleanCardName,
    classifyCardType,
    extractVisualTraits,
    buildQueryPlan,
    rebuildQueriesFromChips,
    buildLinkQuery,
};
