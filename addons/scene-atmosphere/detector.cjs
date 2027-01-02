'use strict';

const themes = require('./themes.cjs');

const NEGATION_RE = /\b(?:no|not|without|never|outside|left|leaving|away\s+from)(?:\s+(?:a|an|the|in|to|of))?\s*$/i;

const ERA_RULES = [
    { id: 'cyberpunk', re: /\b(?:cyberpunk|megacity|netrunner|cyberware|augment(?:ed|ation)?|arcology|corpo|neon[-\s]?city|dystopian\s+future|synthwave|chrome\s+arm)\b/i },
    { id: 'scifi', re: /\b(?:sci[-\s]?fi|starship|spaceship|space\s+station|orbital|airlock|hyperdrive|warp\s+drive|laser\s+(?:gun|rifle|pistol|cannon|turret|sword|fire)|androids|(?:an|the|combat|female|male|rogue)\s+android(?!\s+(?:phone|app|tablet|device|version|studio|auto|tv))|nebula|colony\s+ship|federation|terraforming)\b/i },
    { id: 'traditional_jp', re: /\b(?:edo|sengoku|kyoto|samurai|shogun|tatami|shoji|ryokan|onsen|torii|shrine\s+maiden|miko|kimono|yukata|futon|engawa|feudal\s+japan)\b/i },
    { id: 'medieval', re: /\b(?:medieval|middle\s+ages|feudal|hearth|candlelit|torch(?:light|es)?|cobblestone|blacksmith|knights?|squire|peasants?|(?:feudal|young|noble|high|border|castle)\s+lord|lord\s+(?:of\s+the|and\s+lady)|my\s+liege|duke|kingdom|tavern|innkeeper|mead|parchment|quill)\b/i },
    { id: 'fantasy', re: /\b(?:high[-\s]?fantasy|dark[-\s]?fantasy|fantasy|magic(?:al)?|mana|mage|wizard|sorcerer|witch|elf|elven|dwarf|dragon|adventurer(?:'s)?\s+guild|guild\s+hall|rune|spellbook|alchemy|isekai)\b/i },
    { id: 'gothic', re: /\b(?:gothic|victorian|vampire|blood\s+moon|catacomb|crypt|gargoyle|cathedral|manor|haunted|eldritch|lovecraft)\b/i },
    { id: 'modern', re: /\b(?:modern|contemporary|slice\s+of\s+life|smartphone|laptop|wifi|television|tv\b|microwave|fridge|sofa|couch|elevator|subway|apartment|condo|office|college|university|high\s+school|coffee\s+shop|cafe|café|streetlamp)\b/i },
];

const MODERN_FALLBACK_RE = /\b(?:apartment|sofa|couch|living\s+room|bedroom|kitchen|coffee|cafe|café|classroom|office|phone|home|house|hallway)\b/i;

const LOCATION_RULES = [
    { id: 'tavern', booru: 'tavern', web: 'medieval tavern interior', re: /\b(?:tavern|inn|pub|alehouse|bar\s+counter|innkeeper|mead\s+hall)\b/i },
    { id: 'castle', booru: 'castle', web: 'grand castle hall', re: /\b(?:castle|throne\s+room|palace|citadel|fortress|(?:castle|stone|inner|old|ancient|ruined)\s+keep|keep's|grand\s+hall|ballroom|royal\s+court)\b/i },
    { id: 'dungeon', booru: 'dungeon', web: 'dark dungeon cavern', re: /\b(?:dungeon|crypt|catacomb|labyrinth|prison\s+cell|abyss|underground\s+ruins|dark\s+cave|cavern)\b/i },
    { id: 'spaceship', booru: 'spaceship', web: 'spaceship bridge interior', re: /\b(?:spaceship|starship|space\s+station|command\s+bridge|cockpit|cargo\s+bay|airlock|orbital\s+station|corridor\s+deck)\b/i },
    { id: 'shrine', booru: 'shrine', web: 'japanese shrine', re: /\b(?:shrine|torii|temple\s+grounds|ryokan|onsen|zen\s+garden|pagoda)\b/i },
    { id: 'winter_cabin', booru: 'snow', web: 'winter cabin snow', re: /\b(?:winter\s+cabin|ski\s+chalet|snowy\s+cabin|frozen\s+lodge|igloo|mountain\s+hut)\b/i },
    { id: 'cafe', booru: 'cafe', web: 'cozy cafe interior', re: /\b(?:cafe|café|coffee\s+shop|bakery|tea\s+house|tea\s+shop|bistro)\b/i },
    { id: 'school', booru: 'classroom', web: 'anime classroom school', re: /\b(?:classroom|high\s+school|academy|campus|lecture\s+hall|school\s+rooftop|dormitory|library)\b/i },
    { id: 'forest', booru: 'forest', web: 'enchanted forest', re: /\b(?:forest|woods|woodland|glade|grove|(?:a|the|forest|moonlit|sunlit|small|quiet|mossy)\s+clearing(?!\s+(?:his|her|my|your|their|its|out|up))|jungle|pine\s+trees|deep\s+woods)\b/i },
    { id: 'beach', booru: 'beach', web: 'sunset beach ocean', re: /\b(?:beach|shoreline|coastline|seaside|boardwalk|tropical\s+island|sandy\s+shore|ocean\s+cliff)\b/i },
    { id: 'home', booru: 'indoors', web: 'cozy room', re: /\b(?:home|house|apartment|(?:my|his|her|your|our|their|tiny|shared|studio)\s+flat(?=[.,;!?]|\s+(?:is|was|with|and|in|on|door|above|near|to|when|where|after)\b|$)|condo|cottage|living\s+room|bedroom|kitchen|hearth|dining\s+room|(?:the|his|her|private|wood[-\s]panel+ed|father's)\s+study(?!\s+(?:group|hall|session|guide|of|on|in|that|shows?|for))|attic|hut|room)\b/i },
    { id: 'city', booru: 'cityscape', web: 'city street', re: /\b(?:city|street|alley(?:way)?|downtown|skyline|plaza|district|megacity|rooftop|avenue|market\s+square|sidewalk)\b/i },
];

const MOOD_RULES = [
    { id: 'rain', booru: 'rain', web: 'rainy', re: /\b(?:rain(?:y|ing|fall|drops)?|downpour|drizzle|thunderstorm|pouring\s+rain|puddles?|umbrella)\b/i },
    { id: 'snow', booru: 'snow', web: 'snowy winter', re: /\b(?:snow(?:y|ing|fall|flake)?|blizzard|frost|freezing\s+(?:cold|wind|rain|air|night)|winter\s+wind|icicles?)\b/i },
    { id: 'sunset', booru: 'sunset', web: 'sunset', re: /\b(?:sunset|dusk|twilight|golden\s+hour|setting\s+sun|orange\s+sky)\b/i },
    { id: 'night', booru: 'night', web: 'night', re: /\b(?:night(?:time)?|midnight|moonlit|moonlight|starry\s+sky|full\s+moon|late\s+evening|after\s+dark)\b/i },
    { id: 'day', booru: 'sunlight', web: 'daylight', re: /\b(?:morning|noon|midday|afternoon|bright\s+sun|sunlit|sunbeam|daylight)\b/i },
];

function matchScoreWithNegation(re, text) {
    if (!text) return 0;
    const flags = re.flags.includes('g') ? re.flags : `${re.flags}g`;
    const gre = new RegExp(re.source, flags);
    let hits = 0;
    let m;
    while ((m = gre.exec(text)) !== null) {
        const prefix = text.slice(Math.max(0, m.index - 24), m.index);
        if (NEGATION_RE.test(prefix)) continue;
        hits++;
        if (hits >= 4) break;
    }
    return hits;
}

function splitTailEmphasis(text) {
    const clean = String(text || '').trim();
    const sentences = clean.split(/(?<=[.!?])\s+/).filter(Boolean);
    if (sentences.length < 2) {
        return { firstHalf: '', tailHalf: clean };
    }
    const mid = Math.floor(sentences.length / 2);
    return {
        firstHalf: sentences.slice(0, mid).join(' '),
        tailHalf: sentences.slice(mid).join(' '),
    };
}

function keywordPresent(keyword, text) {
    if (!keyword || !text) return false;
    const escaped = String(keyword).trim().replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    if (!escaped) return false;
    // \b knows latin letters only. Japanese, Chinese and Thai have no spaces between words.
    const re = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u.test(keyword)
        ? new RegExp(escaped, 'iu')
        : new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, 'iu');
    return matchScoreWithNegation(re, text) > 0;
}

function scoreRules(rules, weightedBlocks) {
    const scores = new Map();
    for (const rule of rules) {
        let total = 0;
        for (const blk of weightedBlocks) {
            if (!blk.text || blk.weight <= 0) continue;
            const hits = matchScoreWithNegation(rule.re, blk.text);
            if (hits > 0) total += hits * blk.weight;
        }
        if (total > 0) scores.set(rule.id, total);
    }
    return scores;
}

function topKey(map) {
    let bestId = null;
    let bestVal = 0;
    for (const [id, val] of map.entries()) {
        if (val > bestVal) {
            bestVal = val;
            bestId = id;
        }
    }
    return { id: bestId, score: bestVal };
}

function buildSceneryChips(scene, theme) {
    const chips = [];
    const seen = new Set();
    const push = (id, label, booruTag, webTerm, active) => {
        const key = String(booruTag || id).toLowerCase();
        if (!key || seen.has(key)) return;
        seen.add(key);
        chips.push({ id: id || key, label, booruTag: booruTag || key, webTerm: webTerm || label, active: Boolean(active) });
    };

    push('scenery', 'scenery', 'scenery', 'scenery', true);
    push('no_humans', 'no humans', 'no_humans', '', true);

    if (scene.era === 'medieval' || scene.era === 'fantasy') {
        push(scene.era, scene.era, scene.era, scene.era, true);
    } else if (scene.era === 'cyberpunk') {
        push('cyberpunk', 'cyberpunk', 'cyberpunk', 'cyberpunk neon', true);
    } else if (scene.era === 'scifi') {
        push('scifi', 'sci-fi', 'science_fiction', 'sci-fi', true);
    } else if (scene.era === 'traditional_jp') {
        push('japanese', 'japanese', 'east_asian_architecture', 'japanese', true);
    }

    if (scene.location) {
        const locRule = LOCATION_RULES.find(r => r.id === scene.location);
        if (locRule) push(locRule.id, locRule.id.replace(/_/g, ' '), locRule.booru, locRule.web, true);
    }

    for (const m of scene.moods || []) {
        const mRule = MOOD_RULES.find(r => r.id === m);
        if (mRule) push(mRule.id, mRule.id, mRule.booru, mRule.web, chips.filter(c => c.active).length < 5);
    }

    if (theme && Array.isArray(theme.triggers?.keywords)) {
        for (const kw of theme.triggers.keywords.slice(0, 4)) {
            const clean = String(kw).trim();
            if (!clean) continue;
            push(`kw_${clean.replace(/\s+/g, '_')}`, clean, clean.replace(/\s+/g, '_'), clean, false);
        }
    }

    return chips;
}

function detectScene(input = {}, customThemes = []) {
    const card = input.card && typeof input.card === 'object' ? input.card : {};
    const cardText = [
        card.name || '',
        Array.isArray(card.tags) ? card.tags.join(' ') : '',
        card.scenario || '',
        card.description || '',
        card.first_mes || '',
    ].filter(Boolean).join('\n');

    const rawMsgs = Array.isArray(input.messages)
        ? input.messages.slice(-3).map(m => (typeof m === 'string' ? m : String(m?.text || '')))
        : [];

    // Weight messages by recency (newest gets strongest weight, second half of newest boosted)
    const msgBlocks = [];
    const len = rawMsgs.length;
    for (let i = 0; i < len; i++) {
        const ageFromEnd = len - 1 - i;
        if (ageFromEnd === 0) {
            const { firstHalf, tailHalf } = splitTailEmphasis(rawMsgs[i]);
            if (firstHalf) msgBlocks.push({ text: firstHalf, weight: 2.2 });
            if (tailHalf) msgBlocks.push({ text: tailHalf, weight: 4.8 });
        } else if (ageFromEnd === 1) {
            msgBlocks.push({ text: rawMsgs[i], weight: 1.8 });
        } else {
            msgBlocks.push({ text: rawMsgs[i], weight: 1.0 });
        }
    }

    const eraBlocks = [{ text: cardText, weight: 2.5 }, ...msgBlocks.map(b => ({ text: b.text, weight: b.weight * 0.7 }))];
    const locBlocks = [{ text: cardText, weight: rawMsgs.length > 0 ? 0.8 : 2.0 }, ...msgBlocks];
    const moodBlocks = [{ text: cardText, weight: 0.6 }, ...msgBlocks];

    const eraScores = scoreRules(ERA_RULES, eraBlocks);
    const locScores = scoreRules(LOCATION_RULES, locBlocks);
    const moodScores = scoreRules(MOOD_RULES, moodBlocks);

    let era = topKey(eraScores).id;
    const location = topKey(locScores).id;

    // Fallback: everyday indoor/modern clues default to 'modern' when no era explicitly stated
    if (!era && MODERN_FALLBACK_RE.test(`${rawMsgs.join('\n')}\n${cardText}`)) {
        era = 'modern';
    }

    const moods = Array.from(moodScores.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([id]) => id);

    const recentText = rawMsgs.join('\n');
    const combinedText = `${recentText}\n${cardText}`;

    const own = Array.isArray(customThemes) ? customThemes : [];
    const allThemes = [...themes.BUILTIN_THEMES.filter(b => !own.some(c => c.id === b.id)), ...own]; // (an edited built-in one counts once)
    const ranked = [];

    for (const theme of allThemes) {
        const trig = theme.triggers || {};
        const eras = Array.isArray(trig.eras) ? trig.eras : [];
        const locs = Array.isArray(trig.locations) ? trig.locations : [];
        const tMoods = Array.isArray(trig.moods) ? trig.moods : [];
        const kws = Array.isArray(trig.keywords) ? trig.keywords : [];

        let score = 0;
        let anchored = false; // an era, a place or a mood fits, not only a word
        const matchedKeywords = [];

        if (era && eras.length > 0) {
            if (eras.includes(era)) { score += 4; anchored = true; } else score -= 3;
        }
        if (location && locs.length > 0 && locs.includes(location)) {
            score += 5;
            anchored = true;
        }
        if (tMoods.length > 0) {
            for (const m of moods) {
                if (tMoods.includes(m)) { score += 3.5; anchored = true; }
            }
        }

        for (const kw of kws) {
            if (keywordPresent(kw, recentText)) {
                score += 2.2;
                matchedKeywords.push(kw);
            } else if (keywordPresent(kw, cardText)) {
                score += 1.0;
                matchedKeywords.push(kw);
            }
        }
        if (matchedKeywords.length > 0) {
            // Cap raw keyword boost at +8
            const excess = Math.max(0, matchedKeywords.length - 4) * 1.5;
            score -= excess;
        }

        // Custom user themes win naturally over generic built-ins when their keywords match
        if (!theme.builtin && matchedKeywords.length > 0) {
            score += 3;
        }

        const priority = Number(trig.priority) || 0;
        ranked.push({
            theme,
            score: Number(score.toFixed(2)),
            weak: Boolean(theme.builtin) && !anchored && matchedKeywords.length < 2,
            priority,
            matchedKeywords: Array.from(new Set(matchedKeywords)),
        });
    }

    ranked.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return b.priority - a.priority;
    });

    // Nothing fits: no theme, rather than the first one of the list.
    const winner = ranked[0]?.score > 0 ? ranked[0] : { theme: null, score: 0, matchedKeywords: [] };
    const second = ranked[1] || { score: 0 };
    const margin = Math.max(0, winner.score - Math.max(0, second.score));
    const confidence = winner.score <= 0
        ? 0
        : winner.weak ? 0.4 : Math.min(1, Number((0.45 + Math.min(0.35, winner.score * 0.03) + Math.min(0.20, margin * 0.04)).toFixed(2)));

    const scene = {
        era,
        location,
        moods,
        matchedKeywords: winner.matchedKeywords,
        themeId: winner.theme?.id || null,
        themeName: winner.theme?.name || '',
        confidence,
        alternatives: ranked.slice(1, 4).filter(r => r.score > 0).map(r => ({
            themeId: r.theme.id,
            themeName: r.theme.name,
            score: r.score,
        })),
    };
    scene.sceneryChips = buildSceneryChips(scene, winner.theme);
    return scene;
}

module.exports = {
    ERA_RULES,
    LOCATION_RULES,
    MOOD_RULES,
    detectScene,
    buildSceneryChips,
};
