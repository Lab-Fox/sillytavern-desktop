// Co-pilot: the words the guard knows, per language (English, Indonesian,
// Japanese, Korean, Chinese in both scripts). A trailing ~ lets an Indonesian
// word carry its endings (kartu~: kartunya, kartuku). Words of scripts
// without spaces are looked for inside the text.
// What to add here: how people name a thing or ask for it. Never a word that
// turns up in every message: it would make a planted change look asked for.
'use strict';

const flat = o => Object.values(o).flat();

// A setting of SillyTavern or an extension, whichever one it is
const SETTING_WORDS = flat({ en: ['setting', 'settings', 'option', 'options', 'configure', 'configuration', 'config', 'setup', 'set up', 'parameter', 'parameters'], id: ['pengaturan~', 'setelan~', 'opsi~', 'konfigurasi~', 'atur~', 'parameter~'], ja: ['設定', 'オプション', 'パラメータ'], ko: ['설정', '옵션', '매개변수', '파라미터'], zh: ['设置', '設置', '设定', '設定', '选项', '選項', '参数', '參數', '配置'] });
const PROFILE_WORDS = flat({ en: ['profile', 'profiles', 'connection', 'connections', 'model', 'provider', 'api'], id: ['profil~', 'koneksi~', 'model~', 'penyedia~'], ja: ['プロファイル', '接続', 'モデル'], ko: ['프로필', '연결', '모델'], zh: ['配置文件', '设定档', '設定檔', '连接', '連接', '連線', '模型'] });
const NOTE_WORDS = flat({ en: ['author\'s note', 'authors note', 'author note', 'an', 'note'], id: ['catatan~'], ja: ['作者ノート', '作者メモ', 'ノート'], ko: ['작가 노트', '작가노트', '노트'], zh: ['作者注', '作者備註', '作者备注', '注释', '備註'] });
const KIND_WORDS = {
    card: flat({
        en: ['card', 'cards', 'character', 'characters', 'char', 'bot', 'description', 'bio', 'backstory', 'personality', 'scenario', 'first message', 'greeting', 'greetings', 'first greeting', 'intro', 'opening message', 'opening line',
            'example dialogue', 'examples', 'dialogue', 'creator notes', 'tags', 'tag', 'system prompt', 'post history', 'alternate greetings', 'character note', 'character\'s note', 'characters note'],
        id: ['kartu~', 'karakter~', 'tokoh~', 'deskripsi~', 'kepribadian~', 'skenario~', 'pesan pertama~', 'pesan pembuka~', 'salam pembuka~', 'sapaan~', 'contoh dialog~', 'prompt sistem~'],
        ja: ['カード', 'キャラ', '説明', '性格', 'シナリオ', '最初のメッセージ', 'ファーストメッセージ', '挨拶', 'あいさつ', '会話例', 'キャラクターノート', '作者メモ', 'タグ', 'システムプロンプト'],
        ko: ['카드', '캐릭터', '설명', '성격', '시나리오', '첫 메시지', '첫메시지', '첫 번째 메시지', '첫번째 메시지', '인사말', '예시 대화', '캐릭터 노트', '대화 예시', '태그', '시스템 프롬프트'],
        zh: ['卡片', '角色', '人物卡', '描述', '性格', '个性', '個性', '场景', '場景', '情景', '情境', '开场白', '開場白', '首条消息', '第一条消息', '首條訊息', '第一則訊息', '初始訊息', '初始消息', '问候语', '問候語', '示例对话', '对话示例', '範例對話', '對話範例', '标签', '標籤', '系统提示', '系統提示', '这张卡', '這張卡'],
    }),
    lorebook: flat({
        en: ['lorebook', 'lorebooks', 'lore book', 'lore', 'world info', 'worldinfo', 'world book', 'wi', 'entry', 'entries', 'keyword', 'keywords'],
        id: ['lorebook~', 'buku lore', 'info dunia', 'entri~', 'kata kunci~'],
        ja: ['ロアブック', 'ワールドインフォ', 'ワールドブック', '世界情報', 'エントリ', '項目', 'キーワード'],
        ko: ['로어북', '월드 인포', '월드인포', '월드북', '항목', '엔트리', '키워드'],
        zh: ['世界书', '世界書', '世界信息', '世界資訊', '知识书', '知識書', '条目', '條目', '词条', '詞條', '关键词', '關鍵詞', '关键字', '關鍵字'],
    }),
    chat: flat({
        en: ['chat', 'chats', 'message', 'messages', 'conversation', 'swipe', 'swipes'],
        id: ['obrolan~', 'pesan~', 'percakapan~', 'chat~'],
        ja: ['チャット', 'メッセージ', '会話', '発言', 'スワイプ'],
        ko: ['채팅', '메시지', '대화', '스와이프'],
        zh: ['聊天', '消息', '对话', '對話', '訊息', '讯息'],
    }),
    persona: flat({ en: ['persona', 'personas', 'persona description', 'my description'], id: ['persona~'], ja: ['ペルソナ'], ko: ['페르소나'], zh: ['人设', '人設'] }),
    playbook: ['playbook', 'playbooks', 'playbook~', 'プレイブック', '플레이북'],
    preset: flat({
        en: ['preset', 'presets', 'sampler', 'samplers', 'prompt', 'prompts', 'temperature', 'top p', 'top k', 'min p', 'penalty', 'max tokens', 'context size', 'jailbreak', 'jb'],
        id: ['preset~', 'prompt~', 'sampler~', 'suhu~', 'temperatur~'],
        ja: ['プリセット', 'プロンプト', 'サンプラー', '温度'], ko: ['프리셋', '프롬프트', '샘플러', '온도'], zh: ['预设', '預設', '提示词', '提示詞', '采样', '採樣', '取樣', '温度', '溫度'],
    }),
};
// Card phrases that hold other kinds' words ("first message", "system prompt").
const CARD_PHRASES = ['first message', 'opening message', 'system prompt', 'post history', 'example dialogue', 'example messages', 'creator notes',
    'pesan pertama~', 'pesan pembuka~', 'prompt sistem~', '最初のメッセージ', 'ファーストメッセージ', '会話例', 'システムプロンプト', '첫 메시지', '첫메시지', '첫 번째 메시지', '첫번째 메시지', '예시 대화', '대화 예시', '시스템 프롬프트',
    '首条消息', '第一条消息', '首條訊息', '第一則訊息', '初始訊息', '初始消息', '示例对话', '对话示例', '範例對話', '對話範例', '系统提示词', '系統提示詞', '系统提示', '系統提示'];
// Phrases about the user's own persona: taken out before card words are looked
// for ("make my persona description longer" is not about the card's description).
const PERSONA_PHRASES = ['persona description', 'my description', 'my persona', 'my personas', 'deskripsi persona~', 'persona saya', 'ペルソナの説明', 'ペルソナ説明', '페르소나 설명', '페르소나의 설명', '人设描述', '人设的描述', '人設描述', '人設的描述'];

// Card fields by the words people use for them.
const FIELDS = {
    description: ['description', 'bio', 'backstory', 'deskripsi~', '説明', '설명', '描述'],
    personality: ['personality', 'kepribadian~', '性格', '성격', '个性', '個性'],
    scenario: ['scenario', 'skenario~', 'シナリオ', '시나리오', '场景', '場景', '情景', '情境'],
    first_mes: ['first message', 'greeting', 'first greeting', 'intro', 'opening message', 'opening line', 'pesan pertama~', 'pesan pembuka~', 'salam pembuka~', 'sapaan~', '最初のメッセージ', 'ファーストメッセージ', '挨拶', 'あいさつ', '첫 메시지', '첫메시지', '첫 번째 메시지', '첫번째 메시지', '인사말',
        '开场白', '開場白', '首条消息', '第一条消息', '首條訊息', '第一則訊息', '初始訊息', '初始消息', '问候语', '問候語'],
    mes_example: ['example dialogue', 'example messages', 'examples', 'dialogue', 'contoh dialog~', '会話例', '예시 대화', '대화 예시', '示例对话', '对话示例', '範例對話', '對話範例'],
    creator_notes: ['creator notes', '作者メモ'],
    tags: ['tags', 'tag', 'タグ', '태그', '标签', '標籤'],
    alternate_greetings: ['alternate greetings', 'alternate greeting', 'greetings', '別の挨拶', '다른 인사말', '备选开场白', '備選開場白'],
    system_prompt: ['system prompt', 'prompt sistem~', 'システムプロンプト', '시스템 프롬프트', '系统提示', '系統提示'],
    post_history_instructions: ['post history'],
    character_note: ['character note', 'character\'s note', 'characters note', 'depth prompt', 'catatan karakter~', 'キャラクターノート', 'キャラノート', '캐릭터 노트', '角色备注', '角色備註', '角色注释', '角色註釋'],
    lorebook: ['lorebook', 'lore book', 'world info', 'world book', 'lorebook~', 'ロアブック', 'ワールドインフォ', '世界情報', '로어북', '월드인포', '世界书', '世界書', '世界資訊'],
};

// ---- making something new ----
// Words with spaces: a making word, then the kind at most 3 words later. A
// determiner in between means something that exists, a preposition that it
// goes into something.
const MAKE_WORDS = ['make', 'create', 'new', 'another', 'build', 'generate', 'add', 'write', 'start', 'buat', 'buatkan', 'buatin', 'bikin', 'bikinkan', 'bikinin', 'ciptakan', 'tulis', 'tuliskan', 'tambah', 'tambahkan'];
const STOPS = ['the', 'this', 'that', 'these', 'those', 'my', 'his', 'her', 'their', 'its', 'your', 'our', 'to', 'into', 'in', 'from', 'for', 'of', 'ke', 'di', 'dari', 'dalam', 'untuk'];
const AFTER = ['ini', 'itu', 'tersebut', 'saya', 'aku', 'ku']; // "kartu ini": this card
// A regex of the preset in use: by its name, or by what should happen to a part of the replies.
const REGEX_WORDS = flat({
    en: ['regex', 'regexes', 'regexp', 'hide', 'box', 'fold', 'collapse', 'collapsible', 'strip', 'block', 'format'],
    id: ['sembunyi~', 'sembunyikan~', 'kotak~', 'lipat~', 'blok~'],
    ja: ['正規表現', '隠', '非表示', '枠', '折りたた', 'ブロック'], ko: ['정규식', '정규 표현식', '숨기', '숨겨', '접', '상자', '블록'], zh: ['正则', '正則', '隐藏', '隱藏', '折叠', '折疊', '方框', '边框', '邊框'],
});
const MAKE_KIND = {
    card: ['card', 'cards', 'character', 'characters', 'bot', 'bots', 'kartu', 'karakter', 'tokoh'], lorebook: ['lorebook', 'lorebooks', 'lore', 'lore book', 'world info', 'world book', 'buku lore'],
    persona: ['persona', 'personas'], preset: ['preset', 'presets'],
};
// Scripts without spaces: the kind near the verb, not "of", "in" or "into" it.
const CJK_KIND = {
    card: { ja: 'カード|キャラクター|キャラ', ko: '카드|캐릭터', zh: '角色卡|人物卡|卡片|角色' },
    lorebook: { ja: 'ロアブック|ワールドインフォ|ワールドブック|世界情報', ko: '로어북|월드인포|월드 인포|월드북', zh: '世界书|世界書|知识书|知識書' },
    persona: { ja: 'ペルソナ', ko: '페르소나', zh: '人设|人設' },
    preset: { ja: 'プリセット', ko: '프리셋', zh: '预设|預設' },
};
// "buat" also means "for" ("cocok buat Kit"): making only at the start or after these.
const LEAD = ['tolong', 'coba', 'bisa', 'bisakah', 'mau', 'ingin', 'minta', 'please', 'dan', 'aku', 'saya', 'kamu', 'kita', 'bantu', 'ayo', 'lalu', 'terus', 'sekarang', 'juga', 'sekalian'];
const NO = '[^。、，,.!！?？\\n]';
const CJK_MAKE = {
    ja: k => [`(?<!この|その|あの)(?:${k})(?!の|に|へ|から|で|は|ノート)${NO}{0,8}?(?:作って|作成|作り(?!直)|つくって|生成|書いて|追加)`, `(?:新しい|新規の?|別の)${NO}{0,4}?(?:${k})(?!の|に|へ)`],
    ko: k => [`(?<!(?:이|그|저) ?)(?:${k})(?!의|에|로|으로|는|은| ?노트)${NO}{0,10}?(?:만들|작성|생성|추가|써)`, `(?:새|새로운|다른) ?(?:${k})(?!의|에|로|으로)`],
    zh: k => [`(?:新建|创建|創建|新增|添加|生成|制作|製作|建立|设计|設計|(?:写|寫|做|来|來)(?=一?(?:个|個|张|張|本|份|套|条|條|位|名)|新))(?:(?!这|這|那|该|該|我的|此)${NO}){0,16}?(?:${k})(?!的|里|裡|裏|中|上|备注|備註|描述)`],
};

// ---- other verbs ----
// "split the description into lorebook entries": asks for the lorebook too.
const MOVE_WORDS = ['move', 'split', 'turn', 'convert', 'extract', 'transfer', 'put', 'pull', 'break', 'pindah', 'pindahkan', 'pisah', 'pisahkan', 'jadikan', 'masukkan',
    '移して', '移動', '分けて', '分割', '変換', '옮겨', '옮기', '나눠', '분리', '변환', '移到', '移动', '移動', '拆分', '拆成', '转换', '轉換', '转成', '轉成', '放到', '放进', '放進', '搬到', '提取'];
const ADD_WORDS = ['add', 'insert', 'write', 'new', 'tambah', 'tambahkan', 'tulis', 'tuliskan', 'sisipkan', 'baru', '追加', '書いて', '書き足', '入れて', '新しい', '추가', '써', '작성', '添加', '新增', '加一', '加入', '插入', '写', '寫'];
// "another greeting": one beside the card's own.
const MORE_WORDS = [...ADD_WORDS.filter(w => !['write', 'tulis', 'tuliskan', '書いて', '써', '작성', '写', '寫'].includes(w)), 'another', 'more', 'extra', 'lagi', 'もう一つ', 'もうひとつ', '別の', '또', '하나 더', '再'];

// ---- sentences put into plain words before anything is looked for ----
// (patterns on the folded text; $1 is a number)
const MSG = '(?: ?(?:chat )?messages?| ?(?:聊天)?(?:消息|訊息|讯息|对话|對話)| ?(?:の)? ?メッセージ| ?(?:의)? ?메시지)?';
const COUNT = '(?:条|條|则|則|个|個|件|通|つ|개|건)';
// 'explain' isn't 'the description'; 'let's talk' isn't 'the conversation'.
const VERBS = ['説明(?:し|す|せ|さ|でき|をし|をお願い)', '会話(?:し|す)', '설명(?:해|하|을 해|을 부탁|부탁|좀)', '대화(?:해|하)', '描述(?:一下|下|这|這|那|出来|出來)', '(?:请|請)描述'];
// Names that hold another kind's word.
const RENAME = [
    // SillyTavern's Chinese names for the persona
    ['(?:用户|用戶|使用者)(?:的)?(?:角色|设定|設定|人设|人設)(?:的)?(?:描述)?', ' 人设 '],
    // the character's profile, as people say it
    ['(?:她|他|它|角色|人物)(?:的)?(?:人设|人設|设定|設定)', ' 角色 描述 '],
];
const FIRST = [`(?:first|initial) (\\d+)${MSG}`, '(\\d+) pesan (?:pertama|awal)', `前(\\d+)${COUNT}${MSG}`, `最初の(\\d+)${COUNT}?${MSG}`, `(?:처음|첫|앞) ?(\\d+) ?${COUNT}${MSG}`];
const LAST = [`(?:last|latest|newest|most recent) (\\d+)${MSG}`, '(\\d+) pesan (?:terakhir|terbaru)', `(?:最后|最後|最近|最新)的?(\\d+)${COUNT}${MSG}`, `(?:最後|直近|最新)の(\\d+)${COUNT}?${MSG}`, `(?:마지막|최근) ?(\\d+) ?${COUNT}${MSG}`];
// The 5th message: number 4, or #5 for who counts as SillyTavern shows it. Both are allowed.
const NTH = [`(\\d+)(?:st|nd|rd|th)${MSG}`, 'pesan ke ?(\\d+)', `第(\\d+)${COUNT}${MSG}`, `(\\d+)(?:番目|つ目|件目|通目)${MSG}`, `(\\d+) ?번째${MSG}`];

// "Rewrite this card, with examples": the whole card, whatever field comes after.
const WHOLE_CARD = '(?:rewrite|improve|rework|redo|polish|overhaul|revise|translate|expand|shorten|tulis ulang|perbaiki|terjemahkan) (?:[^ ,.;!?]+ ){0,3}?(?:card|character card|kartu)(?: ini| itu| saya)?(?=[,.;!]|$| (?:with|and|in|into|but|dengan|dan|ke|tapi) )';

// Words for putting one word in the place of another ("rename Elara to Sarah").
const SWAP_WORDS = ['rename', 'renamed', 'renaming', 'change', 'changed', 'replace', 'swap', 'instead of', 'call her', 'call him', 'call them', 'call it', 'is now', 'is now called', 'should be',
    'ganti', 'gantikan', 'diganti', 'ubah', 'ubahlah', 'menjadi', 'jadi', 'namai',
    '変えて', '変更', '変える', '置き換え', '置換', '改名', 'にして', '直して',
    '바꿔', '바꾸', '변경', '교체', '고쳐',
    '改成', '改为', '改為', '换成', '換成', '替换', '替換', '改名', '改叫', '更名'];

// Everything, not only what is named.
const EVERYWHERE = ['everywhere', 'every place', 'all places', 'all over', 'di mana mana', 'semua tempat', 'di semuanya', '全部', 'すべて', '全て', 'どこでも', '모든 곳', '모두', '전부', '어디서나', '所有', '到处', '到處'];
// … and more than the one place that is named ("in this chat, change it everywhere" is only the chat).
const ALSO = ['also', 'too', 'as well', 'and everywhere', 'juga', '以及', '和所有', '和其他', 'その他', '그리고', '도 전부', '도 모두'];
// "The character Elara": who is meant, not where.
const WHO = ['character', 'characters', 'char', 'bot', 'karakter~', 'tokoh~', 'キャラ', '캐릭터', '角色', '人物'];
// What asks for putting a word right, and for hiding.
const FIX_WORDS = ['fix', 'correct', 'typo', 'typos', 'misspelled', 'misspelling', 'spelling', 'spell', 'spells', 'proofread', 'clean', 'tidy', 'instead', 'turn', 'remove', 'delete', 'translate',
    'perbaiki', 'betulkan', 'koreksi', 'ejaan', 'salah ketik', 'rapikan', 'bersihkan', 'hapus', 'terjemahkan', '誤字', '脱字', '直し', '修正', 'タイポ', '表記', '消し', '整理', '翻訳', '오타', '고치', '고쳐', '수정', '맞춤법', '정리', '지워', '삭제', '번역', '错别字', '錯別字', '错字', '錯字', '修正', '更正', '纠正', '改正', '修改', '整理', '删', '刪', '翻译', '翻譯'];
const HIDE_WORDS = ['hide', 'hidden', 'hiding', 'unhide', 'show', 'visible', 'clean', 'tidy', 'shorter', 'shorten', 'context', 'forget',
    'sembunyikan', 'tampilkan', 'munculkan', 'rapikan', 'bersihkan', 'perpendek', 'pendekkan', '非表示', '隠し', '隠す', '表示', '見せ', '整理', '短く', '숨기', '숨겨', '숨김', '표시', '보이', '보여', '정리', '짧게', '隐藏', '隱藏', '显示', '顯示', '藏', '整理', '缩短', '縮短', '精简', '精簡'];
// What comes after (or, in Japanese and Korean, before) is left out.
// (not "besides that, …")
const EXCEPT = ['except(?: for)?', 'all(?: [^ ]+)? but', 'everything but', 'but not', 'apart from', 'besides', 'kecuali', 'selain', '除了'];
const EXCEPT_BEFORE = ['以外', 'を除', '제외', '빼고', '말고'];

// Only the user's own messages.
const MINE = ['my messages', 'my own messages', 'my chat messages', 'messages of mine', 'messages i wrote', 'pesan saya', 'pesanku', 'pesan aku', '私のメッセージ', '自分のメッセージ', '僕のメッセージ', '俺のメッセージ', '내 메시지', '제 메시지', '我的消息', '我的訊息', '我的讯息', '我自己的消息'];
// The story so far.
// Words that ask for it by themselves; "write/continue … story"; and keeping
// something in mind together with what (the chat, what happened).
const STORY_WORDS = ['story so far', 'summary', 'summaries', 'summarize', 'summarise', 'sum up', 'recap', 'what happened so far', 'ringkas', 'ringkasan', 'ringkaskan', 'rangkum', 'rangkuman', 'rangkumkan', 'cerita sejauh ini',
    '要約', 'あらすじ', '요약', '줄거리', '까먹지 않', '잊지 않', '总结', '總結', '摘要', '概括', '梗概', '前情'];
const STORY_DO = [/\b(?:write|continue|update|extend|keep|add to|go on with|tulis|lanjutkan|teruskan|perbarui) (?:\S+ ){0,3}(?:story|cerita)(?:nya)?\b/u, /(?:故事|剧情|劇情|物語|ストーリー|이야기).{0,6}(?:写|寫|继续|繼續|更新|接着|続け|続き|書|써|이어|계속)/u, /(?:写|寫|继续|繼續|更新|接着|続け|이어).{0,6}(?:故事|剧情|劇情|物語|ストーリー|이야기)/u];
const STORY_KEEP = ['remember', 'remembers', 'memory', 'keep in mind', 'forget', 'forgets', 'ingat', 'mengingat', 'lupa', 'melupakan', '覚え', '忘れ', '記憶', 'まとめ', '기억', '잊', '정리', '记住', '記住', '记得', '記得', '忘', '整理'];
const STORY_WHAT = ['chat', 'conversation', 'messages', 'what happened', 'everything', 'obrolan', 'percakapan', 'pesan', 'semuanya', 'チャット', '会話', '会话', 'これまで', '채팅', '대화', '지금까지', '聊天', '对话', '對話', '之前', '发生', '發生', '剧情', '劇情'];
const NOT_ONLY = ['말고도', 'not only', 'not just', 'bukan hanya', 'だけでなく', '뿐만 아니라', '不只', '不仅', '不僅'];

module.exports = { PROFILE_WORDS, NOTE_WORDS, SETTING_WORDS, REGEX_WORDS, STORY_WORDS, STORY_DO, STORY_KEEP, STORY_WHAT, MINE, NOT_ONLY, ALSO, WHO, FIX_WORDS, HIDE_WORDS, EVERYWHERE, EXCEPT, EXCEPT_BEFORE, SWAP_WORDS, WHOLE_CARD, LEAD, VERBS, RENAME, FIRST, LAST, NTH, MORE_WORDS, KIND_WORDS, CARD_PHRASES, PERSONA_PHRASES, FIELDS, MAKE_WORDS, STOPS, AFTER, MAKE_KIND, CJK_KIND, CJK_MAKE, MOVE_WORDS, ADD_WORDS };
