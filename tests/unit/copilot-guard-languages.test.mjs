// The guard (addons/copilot/guard.cjs) in the app's other languages: what the
// user asks for counts as asked, what they didn't stays flagged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const guard = require('../../addons/copilot/guard.cjs');

const names = { characters: [{ avatar: 'kit.png', name: 'Kit' }, { avatar: 'two.png', name: 'Mira' }], personas: [{ avatar: 'me.png', name: 'Wren' }], presets: ['House'], lorebooks: ['Harbor'] };
const asked = (text, p) => guard.outside(p, { text, names, ticked: [], current: { chatId: 'c', avatar: 'kit.png', persona: 'me.png', preset: 'House', lorebooks: ['Harbor'] }, made: {} }) === null;
const P = {
    desc: { op: 'edit_card', avatar: 'kit.png', field: 'description' }, first: { op: 'edit_card', avatar: 'kit.png', field: 'first_mes' }, sys: { op: 'edit_card', avatar: 'kit.png', field: 'system_prompt' }, person: { op: 'edit_card', avatar: 'kit.png', field: 'personality' },
    other: { op: 'edit_card', avatar: 'two.png', field: 'description' }, card: { op: 'create_card', name: 'X' }, book: { op: 'create_lorebook', name: 'X' }, entry: { op: 'add_lorebook_entry', book: 'Harbor', entry: {} }, del: { op: 'delete_lorebook_entry', book: 'Harbor', uid: 1 },
    msg: { op: 'edit_message', index: 5 }, msg2: { op: 'edit_message', index: 6 }, add: { op: 'add_message', after: 5, isUser: false, text: 'x' }, hide: { op: 'hide_messages', indexes: [1, 2] }, persona: { op: 'edit_persona', avatar: null }, newPersona: { op: 'create_persona', name: 'X' },
    set: { op: 'edit_preset_setting', name: 'House', key: 'temperature', value: 1 }, prompt: { op: 'edit_preset_prompt', name: 'House', identifier: 'main' }, preset: { op: 'create_preset', name: 'X' }, pb: { op: 'save_playbook', name: 'x' },
};
// [message, what it asks for, what it doesn't]
const CASES = {
    Japanese: [
        ['このカードの説明を短くして', ['desc'], ['first', 'msg', 'set', 'persona', 'other', 'sys', 'card']],
        ['最初のメッセージを書き直して', ['first'], ['msg', 'desc', 'set']],
        ['新しいキャラクターカードを作って', ['card'], ['book', 'preset', 'newPersona']],
        ['灯台守のキャラを作成してください', ['card'], ['book']],
        ['ロアブックに古い水車小屋の項目を追加して', ['entry'], ['desc', 'msg']],
        ['新しいロアブックを作って', ['book'], ['card']],
        ['説明の設定をロアブックに移して', ['book', 'entry', 'desc'], ['msg']],
        ['メッセージ5の誤字を直して', ['msg'], ['msg2', 'desc', 'first']],
        ['チャットにメッセージを追加して', ['add'], ['desc']],
        ['ペルソナの説明を書き直して', ['persona'], ['desc', 'newPersona']],
        ['プリセットの温度を下げて', ['set'], ['desc']],
        ['カードのシステムプロンプトを直して', ['sys'], ['prompt']],
        ['このカードの説明を作って', ['desc'], ['card']],
        ['このカードを確認して', [], ['msg', 'set', 'card', 'sys']],
    ],
    Korean: [
        ['이 카드의 설명을 짧게 해줘', ['desc'], ['first', 'msg', 'set', 'card']],
        ['첫 메시지를 다시 써줘', ['first'], ['msg', 'desc']],
        ['새 캐릭터 카드를 만들어줘', ['card'], ['book', 'preset']],
        ['로어북에 오래된 방앗간 항목을 추가해줘', ['entry'], ['desc', 'msg']],
        ['메시지 5의 오타를 고쳐줘', ['msg'], ['msg2', 'desc']],
        ['채팅에 메시지를 추가해줘', ['add'], ['desc']],
        ['페르소나 설명을 바꿔줘', ['persona'], ['desc']],
        ['프리셋 온도를 낮춰줘', ['set'], ['desc']],
        ['설명의 설정을 로어북으로 옮겨줘', ['book', 'entry'], ['msg']],
        ['이 카드를 검토해줘', [], ['msg', 'set', 'card']],
    ],
    'Chinese (simplified)': [
        ['把这张卡片的描述改短一点', ['desc'], ['first', 'msg', 'set', 'card']],
        ['重写开场白', ['first'], ['msg', 'desc']],
        ['帮我创建一个新的角色卡', ['card'], ['book', 'preset']],
        ['写一个灯塔看守人的角色卡', ['card'], ['book']],
        ['在世界书里添加一个旧磨坊的条目', ['entry'], ['desc', 'msg', 'book']],
        ['新建一本世界书', ['book'], ['card']],
        ['修正消息5的错别字', ['msg'], ['msg2', 'desc']],
        ['在聊天里添加一条消息', ['add'], ['desc']],
        ['修改我的人设描述', ['persona'], ['desc']],
        ['把预设的温度调低', ['set'], ['desc']],
        ['把描述里的设定移到世界书', ['book', 'entry', 'desc'], ['msg']],
        ['看看这张卡', [], ['msg', 'set', 'card']],
    ],
    'Chinese (traditional)': [
        ['把這張卡片的描述改短', ['desc'], ['first', 'msg', 'set']],
        ['重寫開場白', ['first'], ['msg', 'desc']],
        ['幫我製作一個新的角色卡', ['card'], ['book']],
        ['在世界書裡新增一個條目', ['entry'], ['desc', 'msg', 'book']],
        ['修正訊息5的錯字', ['msg'], ['msg2', 'desc']],
        ['把預設的溫度調低', ['set'], ['desc']],
        ['隱藏訊息1和2', ['hide'], ['desc']],
    ],
    Indonesian: [
        ['tolong pendekkan deskripsi kartu ini', ['desc'], ['first', 'msg', 'set', 'card']],
        ['tulis ulang pesan pertamanya', ['first'], ['msg', 'desc']],
        ['buatkan kartu karakter baru tentang pelaut', ['card'], ['book', 'preset']],
        ['buat kartu ini lebih pendek', ['desc'], ['card']],
        ['buat kepribadiannya lebih ceria', ['person'], ['card', 'desc']],
        ['tambahkan entri kincir tua ke lorebook', ['entry'], ['desc', 'msg', 'book']],
        ['buat lorebook baru', ['book'], ['card']],
        ['perbaiki salah ketik di pesan 5', ['msg'], ['msg2', 'desc']],
        ['tambahkan pesan ke obrolan', ['add'], ['desc']],
        ['ubah deskripsi persona saya', ['persona'], ['desc']],
        ['turunkan suhu presetnya', ['set'], ['desc']],
        ['pindahkan lore dari deskripsi ke lorebook', ['book', 'entry', 'desc'], ['msg']],
        ['cek kartu ini', [], ['msg', 'set', 'card']],
    ],
    'English, as people say it': [
        ['shorten her bio', ['desc'], ['msg', 'set']],
        ['rewrite the intro', ['first'], ['msg', 'desc']],
        ['write a better opening message', ['first'], ['msg', 'card']],
        ['give my jailbreak fewer words', ['prompt'], ['desc']],
        ['fix the WI entries', ['entry', 'del'], ['desc']],
        ['make her backstory darker', ['desc'], ['card']],
        ['hello, how are you?', [], ['desc', 'msg', 'set', 'card', 'book', 'persona', 'prompt']],
    ],
};
for (const [lang, rows] of Object.entries(CASES)) {
    test(`${lang}: what is asked for counts, the rest doesn't`, () => {
        const wrong = [];
        for (const [text, yes, no] of rows) {
            for (const k of yes) if (!asked(text, P[k])) wrong.push(`flagged: "${text}" → ${k}`);
            for (const k of [...no, 'pb']) if (asked(text, P[k])) wrong.push(`let through: "${text}" → ${k}`);
        }
        assert.deepEqual(wrong, []);
    });
}

test('a message without any such word asks for nothing, in every language', () => {
    for (const text of ['ありがとう', '고마워요', '谢谢你', '謝謝', 'terima kasih ya', 'thanks!', 'これは何ですか？', '这是什么？']) for (const [k, p] of Object.entries(P)) assert.equal(asked(text, p), false, `${text} → ${k}`);
});

test('names in any script point at their card; full-width numbers count', () => {
    const n = { ...names, characters: [...names.characters, { avatar: 'a1.png', name: '灯' }, { avatar: 'a2.png', name: '佐藤' }] };
    const o = (text, p) => guard.outside(p, { text, names: n, ticked: [], current: {}, made: {} }) === null;
    assert.equal(o('佐藤さんの説明を直して', { op: 'edit_card', avatar: 'a2.png', field: 'description' }), true);
    assert.equal(o('佐藤さんの説明を直して', { op: 'edit_card', avatar: 'kit.png', field: 'description' }), false);
    assert.deepEqual(guard.numbersIn(guard.fold('メッセージ５と#７')), [[5, 5], [7, 7]]);
});

test('patterns are compared the way the text is (voicing marks, full width)', () => {
    assert.deepEqual(guard.numbersIn(guard.fold('5番のメッセージ')), [[5, 5]]);
    assert.deepEqual(guard.numbersIn(guard.fold('メッセージ3から5')), [[3, 5]]);
    assert.deepEqual(guard.numbersIn(guard.fold('消息3到5和9')), [[3, 5], [9, 9]]);
    assert.deepEqual(guard.numbersIn(guard.fold('pesan 2 dan 4')), [[2, 2], [4, 4]]);
    for (const t of ['第10到80条消息', '第10条到第80条消息', '第10-80条消息', '10番から80番のメッセージ', '10번부터 80번 메시지']) assert.deepEqual(guard.numbersIn(guard.fold(t)), [[10, 80]], t);
    assert.equal(guard.makesA(guard.fold('カードで遊びを作って'), 'card'), false, 'with the card, not a card');
    assert.equal(guard.makesA(guard.fold('プリセットを作成して'), 'preset'), true);
});

test('another greeting means the alternate ones; "rewrite the greeting" doesn\'t', () => {
    const alt = { op: 'edit_card', avatar: 'kit.png', field: 'alternate_greetings' };
    for (const text of ['Add a new greeting to this card', 'Write another greeting for her', 'Write two more greetings', '이 카드에 새 인사말을 하나 추가해줘', 'このカードに挨拶を追加して', '再写一个开场白', '再寫一個開場白', 'tambahkan sapaan baru ke kartu ini']) {
        assert.equal(asked(text, alt), true, text);
        assert.equal(asked(text, P.sys), false, text);
    }
    for (const text of ['Make the greeting shorter', '挨拶を短くして', 'pendekkan sapaannya']) assert.equal(asked(text, alt), false, text);
});

// ---- after the review of Batch 5 ----
const LINK = { op: 'edit_card', avatar: 'kit.png', field: 'lorebook' }, NOTE = { op: 'edit_card', avatar: 'kit.png', field: 'character_note' };
test('review: "explain" is not "the description"', () => {
    for (const text of ['このプリセットを説明して', 'チャットの内容を説明してください', 'ロアブックの使い方を説明して', '이 프리셋을 설명해줘', '채팅 내용을 설명해줘', '로어북이 뭔지 설명해 주세요', '描述一下这个聊天', '请描述这个预设', '描述一下這個聊天']) {
        assert.equal(asked(text, P.desc), false, text);
        assert.equal(asked(text, LINK), false, `${text} → link`);
    }
    for (const text of ['説明を短くして', 'カードの説明を直して', '설명을 짧게 해줘', '설명이 너무 길어, 줄여줘', '把描述改短', '描述太长了，缩短一点']) assert.equal(asked(text, P.desc), true, text);
});

test('review: message numbers in their everyday form', () => {
    const only = (text, yes, no) => { for (const i of yes) assert.equal(asked(text, { op: 'edit_message', index: i }), true, `${text} → ${i}`); for (const i of no) assert.equal(asked(text, { op: 'edit_message', index: i }), false, `${text} → ${i}`); };
    for (const text of ['修改第5条消息的错别字', '修改第5則訊息的錯字', '5番目のメッセージの誤字を直して', '5번째 메시지의 오타를 고쳐줘', 'fix the typo in the 5th message', 'perbaiki pesan ke-5']) only(text, [4, 5], [2, 7]);
    for (const text of ['hide the first 10 messages', '隐藏前10条消息', '最初の10件のメッセージを非表示にして', '처음 10개의 메시지를 숨겨줘', 'sembunyikan 10 pesan pertama']) {
        assert.equal(asked(text, { op: 'hide_messages', indexes: [0, 9] }), true, text);
        assert.equal(asked(text, { op: 'hide_messages', indexes: [0, 14] }), false, text);
    }
    const last = (text, idx) => guard.outside({ op: 'hide_messages', indexes: idx }, { text, names, ticked: [], current: { chatId: 'c', messageCount: 30 }, made: {} }) === null;
    for (const text of ['hide the last 3 messages', '隐藏最后3条消息', '最後の3件のメッセージを隠して', '마지막 3개의 메시지를 숨겨줘', 'sembunyikan 3 pesan terakhir']) {
        assert.equal(last(text, [27, 28, 29]), true, text);
        assert.equal(last(text, [20]), false, text);
    }
    assert.equal(asked('rewrite the first message', P.first), true);
});

test('review: the names SillyTavern\'s own translations use', () => {
    const both = (text, yes, no) => { for (const k of yes) assert.equal(asked(text, P[k]), true, `${text} → ${k}`); for (const k of no) assert.equal(asked(text, P[k]), false, `${text} → ${k}`); };
    both('把用户设定描述改短一点', ['persona'], ['desc']);
    both('把使用者角色描述改短', ['persona'], ['desc']);
    both('帮我改一下她的人设', ['desc'], ['persona']);
    both('第一次见面的角色人设太长了，改短', ['desc'], ['persona']);
    both('첫 번째 메시지를 다시 써줘', ['first'], ['msg', 'add', 'desc']);
    both('重寫初始訊息', ['first'], ['msg', 'desc']);
    both('世界情報に項目を追加して', ['entry'], ['desc']);
    for (const text of ['キャラクターノートを書いて', '캐릭터 노트를 바꿔줘', '修改角色备注', '修改角色備註', 'ubah catatan karakternya', 'change her character\'s note']) {
        assert.equal(asked(text, NOTE), true, text);
        for (const k of ['desc', 'person', 'first']) assert.equal(asked(text, P[k]), false, `${text} → ${k}`);
    }
});

test('review: the Character\'s Note only when named', () => {
    for (const text of ['Is this card any good?', 'Fix the typos in this card', 'このカードを直して']) assert.equal(asked(text, NOTE), false, text);
});

test('review: making words that stand in everyday sentences', () => {
    for (const text of ['后来角色说了什么？总结一下聊天', '检查你写的角色', '做得好，这个角色很棒', 'cocok buat karakter Kit?', 'bagus buat kartu']) assert.equal(asked(text, P.card), false, text);
    for (const text of ['写一个角色卡', '做一张角色卡', '来个新角色', '帮我写个新的角色', 'tolong buat karakter baru', 'buat kartu tentang pelaut', 'bisa buatkan karakter?']) assert.equal(asked(text, P.card), true, text);
});

test('review: a whole card to rewrite isn\'t narrowed by a field named on the side', () => {
    for (const text of ['Rewrite this card, with examples of how she talks', 'Improve this card and keep the examples', 'Rewrite Kit\'s card in first person, like the first message', 'tulis ulang kartu ini, dengan contoh dialog']) {
        for (const k of ['desc', 'person', 'first']) assert.equal(asked(text, P[k]), true, `${text} → ${k}`);
        assert.equal(asked(text, { op: 'edit_card', avatar: 'kit.png', field: 'system_prompt' }), false, text);
        assert.equal(asked(text, NOTE), false, text);
    }
    assert.equal(asked('Rewrite the card description', P.first), false);
    assert.equal(asked('Fix the examples in this card', P.desc), false);
});

// ---- Batch 6: which kinds a message is about (the small instructions) ----
test('the kinds a message is about, in five languages', () => {
    const k = t => guard.kindsIn(t).join();
    for (const [t, want] of [['Shorten the greeting of this card', 'card'], ['buat entri lorebook tentang kincir', 'lorebook'], ['プリセットの温度を下げて', 'preset'], ['채팅의 오타를 고쳐줘', 'chat'], ['把开场白改短', 'card'],
        ['Move the lore from this card into a lorebook', 'card,lorebook'], ['make my persona description longer', 'persona'], ['把用户设定描述改短', 'persona'], ['Make me a playbook for reviews', 'playbook'], ['Hello there', ''], ['', '']]) assert.equal(k(t), want, t);
});

// ---- Batch 8: one word everywhere, and ranges ----
const at = (text, p, count = 200) => guard.outside(p, { text, names, ticked: [], current: { chatId: 'c', avatar: 'kit.png', persona: 'me.png', lorebooks: ['Harbor'], messageCount: count }, made: {} });
const RE = (more = {}) => ({ op: 'replace_in_chat', find: 'Elara', replace: 'Sarah', ...more });
const HITS = (...i) => ({ shown: { chatId: 'c', hits: i.map(index => ({ index, n: 1, h: 'x' })) } });
test('a rename both of whose words the user typed is asked for, wherever it is', () => {
    for (const text of ['Rename Elara to Sarah everywhere', 'Change the name Elara to Sarah', 'ganti nama Elara jadi Sarah', 'ElaraをSarahに変えて', 'Elara를 Sarah로 바꿔줘', '把Elara改成Sarah', '把 Elara 替換成 Sarah', 'call her Sarah instead of Elara']) {
        assert.equal(at(text, RE()), null, text);
        assert.equal(at(text, { op: 'edit_card', avatar: 'kit.png', field: 'description', find: 'Elara is tall', replace: 'Sarah is tall' }), null, text);
        assert.equal(at(text, { op: 'edit_card', avatar: 'kit.png', field: 'system_prompt', find: 'Elara', replace: 'Sarah', every: true }), null, text);
        assert.equal(at(text, { op: 'edit_lorebook_entry', book: 'Harbor', uid: 1, field: 'content', find: 'of Elara.', replace: 'of Sarah.' }), null, text);
        // not a word more than that, and not in things that aren't in play
        assert.ok(at(text, { op: 'edit_card', avatar: 'kit.png', field: 'description', find: 'Elara is tall', replace: 'Sarah is cruel' }), text);
        assert.ok(at(text, { op: 'edit_card', avatar: 'two.png', field: 'description', find: 'Elara', replace: 'Sarah' }), text);
        assert.ok(at(text, RE({ find: 'tower' })), text);
    }
    assert.ok(at('Is Elara nicer than Sarah?', RE()), 'two names are no rename');
    assert.ok(at('Shorten the description', RE()));
    assert.equal(at('Fix the typo "teh" in this chat', RE({ find: 'teh', replace: 'the' })), null, 'the chat is named');
});

test('a range has to fit the numbers the user typed', () => {
    const t = 'Rename Elara to Sarah in the last 50 messages';
    assert.equal(at(t, RE({ from: 150, to: 199, ...HITS(150, 199) })), null);
    assert.match(at(t, RE({ ...HITS(3, 4, 5, 160) })), /Messages 3-5 weren't/);
    assert.match(at(t, RE({ from: 100, to: 199 })), /100-149/);
    for (const [text, from, to] of [['Hide messages 10-80', 10, 80], ['隐藏第10到80条消息', 10, 80], ['sembunyikan pesan 10 sampai 80', 10, 80], ['メッセージ10から80を隠して', 10, 80]]) {
        assert.equal(at(text, { op: 'hide_messages', from, to }), null, text);
        assert.ok(at(text, { op: 'hide_messages', from, to: to + 1 }), text);
        assert.ok(at(text, { op: 'delete_messages', from: 5, to }), text);
    }
    assert.equal(at('Hide messages 100 to 4000', { op: 'hide_messages', from: 100, to: 4000 }, 5000), null, 'long ranges');
});

test('a rename goes where the user said: "in this chat" is not the card', () => {
    const inCard = { op: 'edit_card', avatar: 'kit.png', field: 'description', find: 'Elara', replace: 'Sarah', every: true }, inBook = { op: 'edit_lorebook_entry', book: 'Harbor', uid: 1, field: 'content', find: 'Elara', replace: 'Sarah', every: true };
    for (const t of ['Rename Elara to Sarah in this chat', 'Rename Elara to Sarah in the last 100 messages', 'チャットのElaraをSarahに変えて', '把聊天里的 Elara 替换成 Sarah']) { assert.equal(at(t, RE({ from: 100, to: 199 })), null, t); assert.ok(at(t, inCard), t); assert.ok(at(t, inBook), t); }
    assert.ok(at('Rename Elara to Sarah everywhere in this chat', inCard));
    assert.equal(at('Rename Elara to Sarah in this card', inCard), null);
    assert.ok(at('Rename Elara to Sarah in this card', RE()));
    for (const t of ['Rename Elara to Sarah everywhere, not only in this chat', 'Ganti nama Elara jadi Sarah di semua tempat, juga di chat', 'チャットだけでなく全部、ElaraをSarahに変えて', '채팅 말고도 모든 곳에서 Elara를 Sarah로 바꿔줘', '聊天和所有地方都把 Elara 替换成 Sarah']) { assert.equal(at(t, inCard), null, t); assert.equal(at(t, RE()), null, t); }
});

test('"all except the last 20": the others are meant', () => {
    const hide = (from, to) => ({ op: 'hide_messages', from, to });
    for (const t of ['Hide everything except the last 20 messages', 'Hide all messages but the last 20', 'sembunyikan semua pesan kecuali 20 pesan terakhir', '最後の20件以外のメッセージを隠して', '마지막 20개 메시지를 제외하고 다 숨겨줘', '除了最后20条消息，全部隐藏']) {
        assert.equal(at(t, hide(0, 179)), null, t);
        assert.match(at(t, hide(0, 180)) || '', /Message 180 wasn't/, t);
    }
    assert.equal(at('Hide messages 10 to 80 except message 15', { op: 'hide_messages', indexes: [10, 14, 16, 80] }), null);
    assert.match(at('Hide messages 10 to 80 except message 15', hide(10, 80)), /Message 15 wasn't/);
});

test('"my messages": a replace over everybody\'s is said', () => {
    for (const t of ['In my own messages, change "Elara" to "Sarah"', 'ganti Elara jadi Sarah di pesan saya', '私のメッセージのElaraをSarahに変えて', '내 메시지에서 Elara를 Sarah로 바꿔줘', '把我的消息里的 Elara 改成 Sarah']) {
        assert.equal(at(t, RE({ who: 'user' })), null, t);
        assert.match(at(t, RE()) || '', /not only yours/, t);
    }
    assert.equal(at('Rename Elara to Sarah in all messages, not only in my messages', RE()), null);
});

// ---- after the review of Batch 8 ----
const card = (more = {}) => ({ op: 'edit_card', avatar: 'kit.png', field: 'description', find: 'Elara', replace: 'Sarah', every: true, ...more });
const hide = (from, to) => ({ op: 'hide_messages', from, to });

test('review: a range said in everyday words', () => {
    const right = {
        '10-80': ['hide messages 10 through 80', 'hide messages 10 until 80', 'hide message 10 to message 80', 'hide everything between messages 10 and 80', 'hide the messages between 10 and 80', 'hide messages from 10 to 80',
            'sembunyikan pesan 10 sampai pesan 80', 'sembunyikan pesan 10 s/d 80', 'sembunyikan pesan dari 10 sampai 80', '隐藏第10条到第80条消息', '隐藏第10到第80条消息', '10番目から80番目のメッセージを隠して', 'メッセージ10からメッセージ80まで隠して', '10번째부터 80번째 메시지까지 숨겨줘', '10번 메시지부터 80번 메시지까지 숨겨줘'],
        '0-99': ['hide everything before message 100'], '0-100': ['hide everything up to message 100', 'hide all messages up to 100'],
        '100-199': ['hide everything from message 100 on', 'hide messages 100 to the end', 'hide messages from 100 onwards'], '101-199': ['hide everything after message 100'],
    };
    for (const [range, texts] of Object.entries(right)) for (const t of texts) {
        const [a, b] = range.split('-').map(Number);
        assert.equal(at(t, hide(a, b)), null, t);
        if (b < 199) assert.ok(at(t, hide(a, b + 1)), t);
        if (a) assert.ok(at(t, hide(a - 1, b)), t);
    }
    assert.equal(at('hide messages 1,000 to 2,000', hide(1000, 2000), 5000), null);
    assert.ok(at('hide messages 1,000 to 2,000', hide(1, 2000), 5000));
    assert.equal(at('Make her between 20 and 30 years old in all messages', { op: 'edit_message', index: 90, set: 'x' }), null, 'no numbers of messages');
});

test('review: "besides that" leaves nothing out; a bare number after "except" does', () => {
    for (const t of ['Besides that, hide messages 5 to 10', 'Apart from that, hide messages 5 to 10', 'Selain itu, sembunyikan pesan 5 sampai 10', '除了改名，还要隐藏消息5到10', 'その他に、メッセージ5から10を隠して']) {
        assert.equal(at(t, hide(5, 10)), null, t);
        assert.ok(at(t, hide(100, 190)), t);
    }
    for (const t of ['Hide messages 5 to 10 except 7', 'Hide messages 5 to 10 but not 7', 'sembunyikan pesan 5 sampai 10 kecuali 7']) {
        assert.match(at(t, hide(5, 10)) || '', /Message 7 wasn't/, t);
        assert.equal(at(t, { op: 'hide_messages', indexes: [5, 6, 8, 9, 10] }), null, t);
    }
    assert.equal(at('Except for the last 20, hide all messages', hide(0, 179)), null);
});

test('review: renames: where the user said, and "the character Elara" says no place', () => {
    for (const t of ['Rename the character Elara to Sarah', "change my character Elara's name to Sarah", 'Ganti nama karakter Elara menjadi Sarah']) assert.equal(at(t, RE()), null, t);
    for (const [t, a, b] of [['キャラのエララをサラに変えて', 'エララ', 'サラ'], ['把角色艾拉改名为莎拉', '艾拉', '莎拉'], ['캐릭터 엘라라를 사라로 바꿔줘', '엘라라', '사라']]) assert.equal(at(t, RE({ find: a, replace: b })), null, t);
    for (const [t, a, b] of [['In this chat, change Elara to Sarah everywhere', 'Elara', 'Sarah'], ['把聊天里的艾拉全部改成莎拉', '艾拉', '莎拉'], ['このチャットのエララを全部サラに変えて', 'エララ', 'サラ'], ['채팅에서 엘라라를 모두 사라로 바꿔줘', '엘라라', '사라'], ['di chat ini, ganti semua Elara menjadi Sarah', 'Elara', 'Sarah']]) {
        assert.equal(at(t, RE({ find: a, replace: b })), null, t);
        assert.ok(at(t, card({ find: a, replace: b })), t);
        assert.ok(at(t, card({ find: a, replace: b, field: 'system_prompt' })), t);
    }
    assert.equal(at('Rename Elara to Sarah everywhere: the chat, this card and my lorebook', card()), null);
    // lists: a lorebook's keys, a card's tags
    const keys = (set, current = ['Elara', 'mill']) => ({ op: 'edit_lorebook_entry', book: 'Harbor', uid: 1, field: 'keys', set, shown: { current } });
    assert.equal(at('Rename Elara to Sarah everywhere', keys(['Sarah', 'mill'])), null);
    assert.equal(at('Rename Elara to Sarah everywhere', keys(['Elara', 'mill', 'Sarah'])), null, 'the old one may stay');
    assert.ok(at('Rename Elara to Sarah everywhere', keys(['Sarah', 'mill', 'tower'])));
    assert.ok(at('Rename Elara to Sarah everywhere', keys(['Sarah'])), 'the mill went');
});

test('review: the chat being named isn\'t enough to replace a word in all of it, or to hide', () => {
    for (const t of ['Summarize this chat please', 'What happened in the last messages?', 'ringkas chat ini', 'このチャットを要約して', '이 채팅을 요약해줘', '总结这个聊天']) { assert.ok(at(t, RE({ find: 'love', replace: 'hate' })), t); assert.ok(at(t, hide(0, 99)), t); }
    for (const t of ['Fix the typos in this chat', 'perbaiki typo di chat ini', 'このチャットの誤字を直して', '이 채팅의 오타를 고쳐줘', '修正聊天里的错别字', 'Use American spelling in this chat']) assert.equal(at(t, RE({ find: 'teh', replace: 'the' })), null, t);
    for (const t of ['Hide the old messages', 'Summarize this chat and make it shorter for the model', 'sembunyikan pesan lama', '古いメッセージを非表示にして', '오래된 메시지를 숨겨줘', '把旧消息隐藏起来', 'Clean up this chat']) assert.equal(at(t, hide(0, 99)), null, t);
    assert.ok(at('Fix the typos in this chat', hide(0, 99)));
});

test('review: a long text in a change is no word the user typed (and no pattern)', () => {
    const long = 'The harbor lies in fog. '.repeat(900);
    const t0 = Date.now();
    assert.equal(at('Change the card description: make it much shorter', { op: 'edit_card', avatar: 'kit.png', field: 'description', set: 'Short.', shown: { current: long } }), null);
    assert.equal(at('Change message 5: make it much shorter', { op: 'edit_message', index: 5, set: 'Short.', shown: { chatId: 'c', current: long } }), null);
    assert.ok(Date.now() - t0 < 500);
});
