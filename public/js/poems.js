// Lower verses (shimo-no-ku) from the Ogura Hyakunin Isshu, in historical kana.
// These are the halves printed on the grab cards (torifuda) in competitive karuta.
export const POEMS = [
  { number: 1, poet: 'Emperor Tenji', lower: 'わがころもでは つゆにぬれつつ' },
  { number: 2, poet: 'Empress Jitō', lower: 'ころもほすてふ あまのかぐやま' },
  { number: 3, poet: 'Kakinomoto no Hitomaro', lower: 'ながながしよを ひとりかもねむ' },
  { number: 4, poet: 'Yamabe no Akahito', lower: 'ふじのたかねに ゆきはふりつつ' },
  { number: 5, poet: 'Sarumaru no Taifu', lower: 'こゑきくときぞ あきはかなしき' },
  { number: 7, poet: 'Abe no Nakamaro', lower: 'みかさのやまに いでしつきかも' },
  { number: 9, poet: 'Ono no Komachi', lower: 'わがみよにふる ながめせしまに' },
  { number: 10, poet: 'Semimaru', lower: 'しるもしらぬも あふさかのせき' },
  { number: 12, poet: 'Archbishop Henjō', lower: 'をとめのすがた しばしとどめむ' },
  { number: 16, poet: 'Ariwara no Yukihira', lower: 'まつとしきかば いまかへりこむ' },
  { number: 17, poet: 'Ariwara no Narihira', lower: 'からくれなゐに みづくくるとは' },
  { number: 18, poet: 'Fujiwara no Toshiyuki', lower: 'ゆめのかよひぢ ひとめよくらむ' },
  { number: 21, poet: 'Sosei', lower: 'ありあけのつきを まちいでつるかな' },
  { number: 22, poet: "Fun'ya no Yasuhide", lower: 'むべやまかぜを あらしといふらむ' },
  { number: 23, poet: 'Ōe no Chisato', lower: 'わがみひとつの あきにはあらねど' },
  { number: 24, poet: 'Sugawara no Michizane', lower: 'もみぢのにしき かみのまにまに' },
  { number: 32, poet: 'Harumichi no Tsuraki', lower: 'ながれもあへぬ もみぢなりけり' },
  { number: 33, poet: 'Ki no Tomonori', lower: 'しづごころなく はなのちるらむ' },
  { number: 35, poet: 'Ki no Tsurayuki', lower: 'はなぞむかしの かににほひける' },
  { number: 36, poet: 'Kiyohara no Fukayabu', lower: 'くものいづこに つきやどるらむ' },
  { number: 40, poet: 'Taira no Kanemori', lower: 'ものやおもふと ひとのとふまで' },
  { number: 41, poet: 'Mibu no Tadami', lower: 'ひとしれずこそ おもひそめしか' },
  { number: 61, poet: 'Ise no Taifu', lower: 'けふここのへに にほひぬるかな' },
  { number: 69, poet: 'Nōin', lower: 'たつたのかはの にしきなりけり' },
  { number: 77, poet: 'Retired Emperor Sutoku', lower: 'われてもすゑに あはむとぞおもふ' },
];

// The upper verses as printed on the reader's card, one line per column, for the poems that
// have their own sequence
export const READING_LINES = {
  17: ['ちはやぶる', '神代もきかず', '竜田川'],
  77: ['瀬をはやみ', '岩にせかるる', '滝川の'],
};
