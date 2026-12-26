/*
 * Blur Shield — размытие чувствительных данных на странице.
 *
 * Клик по иконке расширения (или Alt+Shift+B) размывает email, телефоны,
 * банковские карты, имена и свои слова на активной вкладке. Повторный клик
 * возвращает страницу в исходный вид. Все данные обрабатываются локально.
 */

/* --------------------------------------------------------------------------
 * Функция ниже выполняется в контексте страницы через
 * browser.scripting.executeScript({ func: blurShieldMain }).
 * Она обязана быть самодостаточной: никаких внешних переменных и функций.
 * -------------------------------------------------------------------------- */
function blurShieldMain(command, incomingSettings) {
  'use strict';

  const G = globalThis;
  const STATE_KEY = '__blurShieldState_v1';
  const ZERO = () => ({ email: 0, phone: 0, card: 0, name: 0, custom: 0 });

  let state = G[STATE_KEY];
  if (!state) {
    state = {
      active: false,
      wrappers: [],
      stats: ZERO(),
      observer: null,
      timer: null,
      ignoreUntil: 0,
      settings: null,
      customRe: null
    };
    G[STATE_KEY] = state;
  }

  const normaliseSettings = (raw) => {
    const src = raw && typeof raw === 'object' ? raw : {};
    const rawBlur = Number(src.blur);
    return {
      emails: src.emails !== false,
      phones: src.phones !== false,
      cards: src.cards !== false,
      names: src.names !== false,
      extraWords: typeof src.extraWords === 'string' ? src.extraWords.slice(0, 24000) : '',
      blur: Number.isFinite(rawBlur) ? Math.min(16, Math.max(4, Math.round(rawBlur))) : 8
    };
  };

  /* ----------------------------- словари имён ----------------------------- */
  const RU_FIRST = new Set([
    'александр', 'алексей', 'анатолий', 'андрей', 'антон', 'аркадий', 'арсений', 'артем', 'артём',
    'артур', 'борис', 'вадим', 'валентин', 'валерий', 'василий', 'виктор', 'виталий', 'владимир',
    'владислав', 'вячеслав', 'геннадий', 'георгий', 'глеб', 'григорий', 'даниил', 'данила', 'денис',
    'дмитрий', 'евгений', 'егор', 'иван', 'игнат', 'игорь', 'илья', 'иннокентий', 'кирилл', 'константин',
    'лев', 'леонид', 'максим', 'марк', 'матвей', 'михаил', 'никита', 'николай', 'олег', 'павел', 'петр',
    'роман', 'ростислав', 'руслан', 'семен', 'сергей', 'станислав', 'степан', 'тимофей', 'тимур', 'федор',
    'филипп', 'эдуард', 'юрий', 'ярослав', 'александра', 'алёна', 'алена', 'алина', 'алла', 'анастасия',
    'ангелина', 'анна', 'антонина', 'валентина', 'валерия', 'варвара', 'вера', 'вероника', 'виктория',
    'галина', 'дарья', 'диана', 'екатерина', 'елена', 'елизавета', 'жанна', 'зоя', 'инна', 'ирина',
    'карина', 'кристина', 'ксения', 'лариса', 'лидия', 'лилия', 'любовь', 'людмила', 'маргарита',
    'марина', 'мария', 'надежда', 'наталья', 'наталия', 'нина', 'оксана', 'ольга', 'полина', 'раиса',
    'светлана', 'софья', 'софия', 'тамара', 'татьяна', 'ульяна', 'юлия', 'яна', 'алиса', 'кира', 'милана',
    'ева', 'мирослава', 'стефания', 'эвелина', 'агния', 'арина', 'василиса', 'дина', 'зинаида', 'клава',
    'луиза', 'нелли', 'роза', 'эльвира', 'эмма', 'ямина'
  ]);

  const RU_SURNAMES = new Set([
    'иванов', 'смирнов', 'кузнецов', 'попов', 'васильев', 'петров', 'соколов', 'михайлов', 'новиков',
    'федоров', 'морозов', 'волков', 'алексеев', 'лебедев', 'семенов', 'егоров', 'павлов', 'козлов',
    'степанов', 'николаев', 'орлов', 'андреев', 'макаров', 'никитин', 'захаров', 'зайцев', 'соловьев',
    'борисов', 'яковлев', 'григорьев', 'романов', 'воробьев', 'сергеев', 'кузьмин', 'фролов', 'александров',
    'дмитриев', 'королев', 'гусев', 'киселев', 'ильин', 'максимов', 'поляков', 'сорокин', 'виноградов',
    'ковалев', 'белов', 'медведев', 'антонов', 'тарасов', 'жуков', 'баранов', 'филиппов', 'комаров',
    'давыдов', 'беляев', 'герасимов', 'богданов', 'осипов', 'сидоров', 'матвеев', 'титов', 'марков',
    'миронов', 'крылов', 'куликов', 'карпов', 'власов', 'мельников', 'денисов', 'гаврилов', 'тихонов',
    'казаков', 'афанасьев', 'данилов', 'савельев', 'тимофеев', 'фомин', 'чернов', 'абрамов', 'мартынов',
    'ефимов', 'федотов', 'щербаков', 'назаров', 'калинин', 'исаев', 'чернышев', 'быков', 'маслов',
    'родионов', 'коновалов', 'лазарев', 'воронин', 'климов', 'филатов', 'пономарев', 'голубев', 'кудрявцев',
    'прохоров', 'наумов', 'потапов', 'журавлев', 'овчинников', 'трофимов', 'леонов', 'соболев', 'ермаков',
    'колесников', 'гончаров', 'емельянов', 'никифоров', 'грачев', 'котов', 'гришин', 'ефремов', 'архипов',
    'громов', 'кириллов', 'малышев', 'панов', 'моисеев', 'румянцев', 'акимов', 'кондратьев', 'бирюков',
    'горбунов', 'анисимов', 'еремин', 'тихомиров', 'галкин', 'лукьянов', 'михеев', 'скворцов', 'юдин',
    'белоусов', 'нестеров', 'симонов', 'прокофьев', 'харитонов', 'князев', 'цветков', 'левин', 'митрофанов',
    'воронов', 'аксенов', 'софронов', 'мальцев', 'логинов', 'горшков', 'савин', 'краснов', 'майоров',
    'демидов', 'елисеев', 'рыбаков', 'сафонов', 'платонов', 'баженов', 'воронцов', 'шестаков', 'гущин',
    'навальный', 'шойгу', 'лавров', 'песков', 'мишустин', 'путин', 'медведева', 'иванова', 'петрова',
    'смирнова', 'кузнецова', 'попова', 'соколова', 'михайлова', 'новикова', 'федорова', 'морозова',
    'волкова', 'алексеева', 'лебедева', 'семенова', 'егорова', 'павлова', 'козлова', 'степанова',
    'николаева', 'орлова', 'андреева', 'макарова', 'никитина', 'захарова', 'зайцева', 'соловьева',
    'борисова', 'яковлева', 'григорьева', 'романова', 'воробьева', 'сергеева', 'кузьмина', 'фролова',
    'александрова', 'дмитриева', 'королева', 'гусева', 'киселева', 'ильина', 'максимова', 'полякова',
    'сорокина', 'виноградова', 'ковалева', 'белова', 'медведева', 'антонова', 'тарасова', 'жукова',
    'баранова', 'филиппова', 'комарова', 'давыдова', 'беляева', 'герасимова', 'богданова', 'осипова',
    'сидорова', 'матвеева', 'титова', 'маркова', 'миронова', 'крылова', 'куликова', 'карпова', 'власова',
    'мельникова', 'денисова', 'гаврилова', 'тихонова', 'казакова', 'афанасьева', 'данилова', 'савельева',
    'тимофеева', 'фомина', 'чернова', 'абрамова', 'мартынова', 'ефимова', 'федотова', 'щербакова',
    'назарова', 'калинина', 'исаева', 'чернышева', 'быкова', 'маслова', 'родионова', 'коновалова',
    'лазарева', 'воронина', 'климова', 'филатова', 'пономарева', 'голубева', 'кудрявцева', 'прохорова',
    'наумова', 'потапова', 'журавлева', 'овчинникова', 'трофимова', 'леонова', 'соболева', 'ермакова',
    'колесникова', 'гончарова', 'емельянова', 'никифорова', 'грачева', 'котова', 'гришина', 'ефремова',
    'архипова', 'громова', 'кириллова', 'малышева', 'панова', 'моисеева', 'румянцева', 'акимова',
    'кондратьева', 'бирюкова', 'горбунова', 'анисимова', 'еремина', 'тихомирова', 'галкина', 'лукьянова',
    'михеева', 'скворцова', 'юдина', 'белоусова', 'нестерова', 'симонова', 'прокофьева', 'харитонова',
    'князева', 'цветкова', 'левина', 'митрофанова', 'воронова', 'аксенова', 'софронова', 'мальцева',
    'логинова', 'горшкова', 'савина', 'краснова', 'майорова', 'демидова', 'елисеева', 'рыбакова',
    'сафонова', 'платонова', 'баженова', 'воронцова', 'шестакова'
  ]);

  const EN_FIRST = new Set([
    'aaron', 'adam', 'adrian', 'alan', 'albert', 'alex', 'alexander', 'alfred', 'alice', 'alicia',
    'allison', 'amanda', 'amber', 'amy', 'andrea', 'andrew', 'angela', 'anna', 'anne', 'anthony',
    'antonio', 'arthur', 'ashley', 'austin', 'barbara', 'benjamin', 'betty', 'beverly', 'billy',
    'blake', 'brandon', 'brenda', 'brian', 'bruce', 'bryan', 'carl', 'carol', 'carolyn', 'catherine',
    'charles', 'charlotte', 'chloe', 'chris', 'christian', 'christina', 'christine', 'christopher',
    'claire', 'daniel', 'danielle', 'david', 'deborah', 'debra', 'dennis', 'diana', 'diane', 'donald',
    'donna', 'dorothy', 'douglas', 'dylan', 'edward', 'elizabeth', 'emily', 'emma', 'eric', 'ethan',
    'eugene', 'evelyn', 'frank', 'gabriel', 'gary', 'george', 'gerald', 'grace', 'gregory', 'hannah',
    'harold', 'harry', 'helen', 'henry', 'isabella', 'jack', 'jacob', 'jacqueline', 'james', 'jane',
    'janet', 'jason', 'jeffrey', 'jennifer', 'jeremy', 'jerry', 'jesse', 'jessica', 'joan', 'joe',
    'john', 'jonathan', 'jordan', 'jose', 'joseph', 'joshua', 'joyce', 'juan', 'judith', 'judy',
    'julia', 'julie', 'justin', 'karen', 'katherine', 'kathleen', 'kathryn', 'kayla', 'keith', 'kelly',
    'kenneth', 'kevin', 'kimberly', 'kyle', 'larry', 'laura', 'lauren', 'lawrence', 'leo', 'liam',
    'lily', 'linda', 'lisa', 'logan', 'louis', 'lucas', 'lucy', 'luis', 'luke', 'lydia', 'madison',
    'margaret', 'maria', 'marie', 'marilyn', 'mario', 'martha', 'martin', 'mary', 'mason', 'matthew',
    'megan', 'melissa', 'michael', 'michelle', 'mildred', 'monica', 'nancy', 'nathan', 'natalie',
    'nicholas', 'nicole', 'noah', 'olivia', 'oliver', 'pamela', 'patricia', 'patrick', 'paul', 'paula',
    'peter', 'philip', 'rachel', 'ralph', 'randy', 'raymond', 'rebecca', 'richard', 'robert', 'roger',
    'ronald', 'rose', 'roy', 'russell', 'ruth', 'ryan', 'samantha', 'samuel', 'sandra', 'sara', 'sarah',
    'scott', 'sean', 'sharon', 'shirley', 'sophia', 'stephanie', 'stephen', 'steven', 'susan', 'suzanne',
    'taylor', 'teresa', 'terry', 'theresa', 'thomas', 'timothy', 'tyler', 'victoria', 'vincent',
    'virginia', 'walter', 'wayne', 'william', 'willie', 'zachary', 'zoe'
  ]);

  const STOP_WORDS = new Set([
    // русские служебные и типовые слова сайтов/заголовков
    'россия', 'москва', 'петербург', 'санкт', 'новости', 'главная', 'контакты', 'контакт', 'политика',
    'конфиденциальности', 'конфиденциальность', 'условия', 'договор', 'оферта', 'каталог', 'магазин',
    'корзина', 'войти', 'регистрация', 'поиск', 'меню', 'статьи', 'статья', 'блог', 'поддержка',
    'помощь', 'скачать', 'читаить', 'читать', 'далее', 'подробнее', 'купить', 'заказать', 'цена',
    'акция', 'скидка', 'доставка', 'оплата', 'отзывы', 'компания', 'адрес', 'телефон', 'почта', 'сайт',
    'страница', 'личный', 'кабинет', 'настройки', 'профиль', 'выход', 'добавить', 'удалить', 'сохранить',
    'отправить', 'закрыть', 'открыть', 'назад', 'вперед', 'сегодня', 'завтра', 'вчера', 'январь',
    'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь',
    'декабрь', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье',
    'онлайн', 'бесплатно', 'скидки', 'категории', 'популярное', 'рекомендуем', 'подписаться', 'поделиться',
    'комментарии', 'комментарий', 'ответить', 'цитата', 'ссылка', 'источник', 'автор', 'фото', 'видео',
    'новое', 'лучшее', 'топ', 'все', 'ещё', 'еще', 'более', 'менее', 'это', 'этот', 'эта', 'эти', 'как',
    'что', 'где', 'когда', 'почему', 'зачем', 'или', 'для', 'при', 'без', 'под', 'над', 'про', 'через',
    'после', 'перед', 'между', 'также', 'только', 'уже', 'есть', 'был', 'была', 'было', 'были', 'будет',
    'будут', 'можно', 'нужно', 'надо', 'очень', 'самый', 'самая', 'самое', 'свои', 'свой', 'своя', 'наши',
    'наш', 'наша', 'наше', 'ваши', 'ваш', 'ваша', 'ваше', 'его', 'её', 'ее', 'их', 'они', 'она', 'оно',
    'официальный', 'сайт', 'интернет', 'магазин', 'описание', 'характеристики', 'отзывы', 'вопросы',
    'ответы', 'полезное', 'интересное', 'сейчас', 'сегодня', 'время', 'год', 'года', 'лет', 'день',
    'дня', 'дней', 'неделя', 'месяц', 'руб', 'рублей', 'цена', 'стоимость', 'номер', 'версия', 'обновление',
    'скачать', 'приложение', 'программа', 'сервис', 'проект', 'работа', 'услуги', 'доставка', 'оплата',
    'гарантия', 'возврат', 'вход', 'регистрация', 'подписка', 'рассылка', 'cookie', 'cookies', 'политика',
    'соглашение', 'правообладателям', 'обратная', 'связь', 'карта', 'схема', 'проезд', 'режим', 'часы',
    'выходные', 'праздники', 'акции', 'распродажа', 'хиты', 'новинки', 'бренды', 'производители',
    // английские служебные и типовые слова
    'the', 'and', 'for', 'with', 'from', 'this', 'that', 'these', 'those', 'your', 'you', 'our', 'we',
    'they', 'them', 'their', 'his', 'her', 'its', 'are', 'was', 'were', 'will', 'would', 'could',
    'should', 'can', 'may', 'might', 'have', 'has', 'had', 'not', 'but', 'all', 'any', 'more', 'most',
    'other', 'some', 'such', 'only', 'own', 'same', 'than', 'too', 'very', 'just', 'also', 'into', 'over',
    'under', 'about', 'after', 'before', 'between', 'through', 'during', 'without', 'within', 'home',
    'about', 'contact', 'contacts', 'privacy', 'policy', 'terms', 'service', 'services', 'login', 'log',
    'sign', 'signin', 'signup', 'register', 'search', 'menu', 'news', 'blog', 'shop', 'cart', 'account',
    'profile', 'settings', 'help', 'support', 'download', 'upload', 'share', 'follow', 'subscribe',
    'learn', 'get', 'start', 'try', 'free', 'pro', 'premium', 'online', 'today', 'now', 'best', 'top',
    'more', 'view', 'see', 'open', 'close', 'next', 'previous', 'back', 'continue', 'save', 'cancel',
    'delete', 'edit', 'add', 'create', 'update', 'submit', 'send', 'buy', 'order', 'price', 'sale',
    'official', 'website', 'web', 'site', 'page', 'welcome', 'hello', 'hi', 'error', 'success', 'loading',
    'read', 'click', 'here', 'new', 'your', 'my', 'all', 'features', 'pricing', 'products', 'product',
    'company', 'careers', 'press', 'partners', 'resources', 'documentation', 'docs', 'api', 'status',
    'community', 'events', 'explore', 'discover', 'trending', 'popular', 'latest', 'featured', 'recommended',
    'categories', 'category', 'tags', 'tag', 'author', 'comments', 'comment', 'reply', 'source', 'photo',
    'video', 'photos', 'videos', 'images', 'image', 'gallery', 'faq', 'support', 'feedback', 'newsletter',
    'copyright', 'rights', 'reserved', 'terms', 'conditions', 'use', 'using', 'made', 'built', 'powered',
    'please', 'thanks', 'thank', 'welcome', 'language', 'english', 'russian', 'russia', 'moscow', 'london',
    'america', 'europe', 'asia', 'world', 'global', 'international', 'united', 'states', 'kingdom',
    'january', 'february', 'march', 'april', 'june', 'july', 'august', 'september', 'october', 'november',
    'december', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
    'google', 'yandex', 'microsoft', 'apple', 'amazon', 'facebook', 'telegram', 'youtube', 'instagram',
    'github', 'firefox', 'chrome', 'windows', 'android', 'iphone', 'linux'
  ]);

  // Для поиска по словарям «ё» приравниваем к «е».
  const fold = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е');

  const asciiFirst = new Set(Array.from(EN_FIRST).map(fold));
  const asciiSurnames = new Set();
  const ruFirst = new Set(Array.from(RU_FIRST).map(fold));
  const ruSurnames = new Set(Array.from(RU_SURNAMES).map(fold));

  const isPatronymic = (word) => {
    const w = fold(word);
    if (w.length < 5) return false;
    return /(ович|евич|ьич|овна|евна|ична|инична)$/.test(w);
  };
  const isCapitalised = (word) => /^[A-ZА-ЯЁ]/.test(word);

  /* ------------------------------ диапазоны ------------------------------ */
  const addMatches = (text, re, category, ranges, validate) => {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text)) !== null) {
      if (!m[0].length) { re.lastIndex += 1; continue; }
      if (!validate || validate(m[0], m)) {
        ranges.push({ start: m.index, end: m.index + m[0].length, category });
      }
    }
  };

  const BAD_TLDS = /\.(png|jpe?g|gif|svg|webp|bmp|ico|avif|css|m?js|json|xml|html?|woff2?|ttf|eot|mp4|webm|mp3|ogg|pdf|zip|rar)$/i;
  const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,24}/gi;
  const CARD_RE = /(?<!\d)(?:\d[ -]?){13,19}(?!\d)/g;
  const PHONE_RE = /(?<!\d)(?:\+?\d[\d\s().-]{8,20}\d)(?!\d)/g;

  const luhnValid = (digits) => {
    let sum = 0;
    let alt = false;
    for (let i = digits.length - 1; i >= 0; i--) {
      let n = digits.charCodeAt(i) - 48;
      if (n < 0 || n > 9) return false;
      if (alt) { n *= 2; if (n > 9) n -= 9; }
      sum += n;
      alt = !alt;
    }
    return sum % 10 === 0;
  };

  const validateEmail = (raw) => {
    const email = raw.replace(/^[<("']+|[.,;:)\]"'>]+$/g, '').toLowerCase();
    return email.length <= 254 && !BAD_TLDS.test(email);
  };

  const validateCard = (raw) => {
    const digits = raw.replace(/\D/g, '');
    if (digits.length < 13 || digits.length > 19) return false;
    return luhnValid(digits);
  };

  const validatePhone = (raw) => {
    const digits = raw.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 15) return false;
    const trimmed = raw.trim();
    const hasPlus = trimmed.startsWith('+');
    const hasSeparator = /[\s().-]/.test(trimmed);
    // Длинные слитные числа без «+» — скорее ID/номер заказа, чем телефон.
    if (!hasPlus && !hasSeparator && digits.length > 11) return false;
    // Отсекаем даты и IP-подобные последовательности.
    if (!hasPlus && /^\d{1,4}\.\d{1,2}\.\d{2,4}/.test(trimmed)) return false;
    if (digits.length === 10 && trimmed.includes('.')) return false;
    return true;
  };

  const collectNameRanges = (text, ranges) => {
    // Инициалы + фамилия: «И. Иванов», «И.И. Иванов», «А. С. Пушкин».
    const initialsRe = /(?<![A-Za-zА-Яа-яЁё])([А-ЯЁA-Z])\.(?:\s?([А-ЯЁA-Z])\.)?\s+([А-ЯЁA-Z][а-яёa-z-]{2,40})(?![A-Za-zА-Яа-яЁё])/g;
    let m;
    while ((m = initialsRe.exec(text)) !== null) {
      const surname = m[3];
      const key = fold(surname);
      if (STOP_WORDS.has(key)) continue;
      ranges.push({ start: m.index, end: m.index + m[0].length, category: 'name' });
    }

    // Пары/тройки слов: «Иван Петров», «Иван Петрович Сидоров», «Петров Иван».
    const wordRe = /[A-Za-zА-Яа-яЁё][A-Za-zА-Яа-яЁё'’-]*/g;
    const tokens = [];
    while ((m = wordRe.exec(text)) !== null) {
      tokens.push({
        raw: m[0],
        lower: fold(m[0]),
        start: m.index,
        end: m.index + m[0].length,
        cap: isCapitalised(m[0])
      });
    }
    const isNameWord = (t) => t.cap && t.raw.length >= 2 && (
      ruFirst.has(t.lower) || asciiFirst.has(t.lower) || ruSurnames.has(t.lower) || asciiSurnames.has(t.lower)
    );
    const secondOk = (t) => t.cap && t.raw.length >= 2 && (
      !STOP_WORDS.has(t.lower) || ruFirst.has(t.lower) || asciiFirst.has(t.lower) ||
      ruSurnames.has(t.lower) || isPatronymic(t.raw)
    );
    const gapOk = (a, b) => /^\s+$/.test(text.slice(a.end, b.start));

    for (let i = 0; i < tokens.length; i++) {
      const t1 = tokens[i];
      const t2 = tokens[i + 1];
      const t3 = tokens[i + 2];
      if (!t1.cap || !t2 || !gapOk(t1, t2)) continue;

      const firstIsName = ruFirst.has(t1.lower) || asciiFirst.has(t1.lower);
      const firstIsSurname = ruSurnames.has(t1.lower) || asciiSurnames.has(t1.lower);
      const secondIsFirst = ruFirst.has(t2.lower) || asciiFirst.has(t2.lower);

      let consumed = 0;
      if (firstIsName && secondOk(t2)) {
        consumed = 1;
        if (t3 && gapOk(t2, t3) && secondOk(t3) && (isPatronymic(t2.raw) || isPatronymic(t3.raw))) {
          consumed = 2;
        }
      } else if (firstIsSurname && secondIsFirst) {
        consumed = 1;
        if (t3 && gapOk(t2, t3) && secondOk(t3) && isPatronymic(t3.raw)) {
          consumed = 2;
        }
      }

      if (consumed) {
        const last = tokens[i + consumed];
        ranges.push({ start: t1.start, end: last.end, category: 'name' });
        i += consumed;
      }
    }
  };

  const compileCustom = (extraWords) => {
    const lines = String(extraWords || '')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    const seen = new Set();
    const words = [];
    for (const line of lines) {
      const w = line.slice(0, 120);
      const key = w.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      words.push(w);
      if (words.length >= 200) break;
    }
    if (!words.length) return null;
    words.sort((a, b) => b.length - a.length);
    const parts = words.map((w) => {
      let esc = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
      const pre = /^[\p{L}\p{N}_]/u.test(w) ? '(?<![\\p{L}\\p{N}_])' : '';
      const post = /[\p{L}\p{N}_]$/u.test(w) ? '(?![\\p{L}\\p{N}_])' : '';
      return pre + esc + post;
    });
    try {
      return new RegExp(parts.join('|'), 'giu');
    } catch (e) {
      try { return new RegExp(parts.join('|'), 'gi'); } catch (e2) { return null; }
    }
  };

  /* --------------------------- обёртка текста ---------------------------- */
  const shouldSkip = (el) => {
    if (!el || el.nodeType !== 1) return true;
    if (el.closest('script,style,noscript,template,textarea,option,select,title,svg,math,[data-blur-shield="1"],[data-blur-shield-ui="1"]')) return true;
    if (el.isContentEditable) return true;
    if (el.closest('[contenteditable="true"],[contenteditable=""]')) return true;
    return false;
  };

  const wrapNode = (node, settings, st) => {
    const text = node.nodeValue;
    const parent = node.parentElement;
    if (!parent || !text || text.length < 3) return;
    const ranges = [];

    if (settings.emails) addMatches(text, EMAIL_RE, 'email', ranges, validateEmail);
    if (settings.cards) addMatches(text, CARD_RE, 'card', ranges, validateCard);
    if (settings.phones) addMatches(text, PHONE_RE, 'phone', ranges, validatePhone);
    if (st.customRe) addMatches(text, st.customRe, 'custom', ranges);
    if (settings.names) collectNameRanges(text, ranges);
    if (!ranges.length) return;

    ranges.sort((a, b) => (a.start - b.start) || ((b.end - b.start) - (a.end - a.start)));
    const accepted = [];
    let lastEnd = 0;
    for (const r of ranges) {
      if (r.start >= lastEnd && r.end > r.start) {
        accepted.push(r);
        lastEnd = r.end;
      }
    }
    if (!accepted.length) return;

    const cs = getComputedStyle(parent);
    const fontSize = parseFloat(cs.fontSize) || 16;
    const base = Number(settings.blur) || 8;
    const radius = Math.max(base, Math.min(32, fontSize * 0.4));
    const filter = 'blur(' + radius.toFixed(1) + 'px)';

    const frag = document.createDocumentFragment();
    let cursor = 0;
    for (const r of accepted) {
      if (r.start > cursor) frag.appendChild(document.createTextNode(text.slice(cursor, r.start)));
      const span = document.createElement('span');
      span.setAttribute('data-blur-shield', '1');
      span.setAttribute('data-blur-shield-cat', r.category);
      span.textContent = text.slice(r.start, r.end);
      span.style.setProperty('filter', filter, 'important');
      span.style.setProperty('user-select', 'none', 'important');
      span.style.setProperty('-webkit-user-select', 'none', 'important');
      span.style.setProperty('cursor', 'default', 'important');
      frag.appendChild(span);
      st.wrappers.push(span);
      st.stats[r.category] = (st.stats[r.category] || 0) + 1;
      cursor = r.end;
    }
    if (cursor < text.length) frag.appendChild(document.createTextNode(text.slice(cursor)));
    parent.replaceChild(frag, node);
  };

  const scanAndWrap = (settings, st) => {
    if (!document.body || !document.createTreeWalker) return;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || !/\S/.test(node.nodeValue)) return NodeFilter.FILTER_REJECT;
        if (!node.parentElement || shouldSkip(node.parentElement)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    const nodes = [];
    while (walker.nextNode()) {
      nodes.push(walker.currentNode);
      if (nodes.length >= 80000) break;
    }
    for (const node of nodes) {
      if (!node.isConnected) continue;
      try { wrapNode(node, settings, st); } catch (e) { /* не ломаем страницу из-за одного узла */ }
    }
    st.ignoreUntil = performance.now() + 120;
  };

  const totalStats = (stats) => {
    return (stats.email || 0) + (stats.phone || 0) + (stats.card || 0) + (stats.name || 0) + (stats.custom || 0);
  };

  const stopObserver = () => {
    if (state.observer) {
      try { state.observer.disconnect(); } catch (e) { /* ignore */ }
      state.observer = null;
    }
    if (state.timer) { clearTimeout(state.timer); state.timer = null; }
  };

  const clearAll = () => {
    stopObserver();
    const spans = document.querySelectorAll('[data-blur-shield="1"]');
    for (const span of spans) {
      const parent = span.parentNode;
      if (!parent) continue;
      parent.replaceChild(document.createTextNode(span.textContent || ''), span);
      parent.normalize();
    }
    state.wrappers = [];
    state.active = false;
    state.stats = ZERO();
    state.settings = null;
    state.customRe = null;
    state.ignoreUntil = performance.now() + 120;
  };

  const startObserver = () => {
    stopObserver();
    if (!document.body || typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(() => {
      if (!state.active || !state.settings) return;
      if (state.timer) return;
      state.timer = setTimeout(() => {
        state.timer = null;
        if (!state.active || !state.settings) return;
        try { scanAndWrap(state.settings, state); } catch (e) { /* ignore */ }
      }, 250);
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    state.observer = observer;
  };

  const applySettings = (rawSettings) => {
    if (state.active) clearAll();
    const settings = normaliseSettings(rawSettings);
    const st = {
      active: true,
      wrappers: [],
      stats: ZERO(),
      settings,
      customRe: compileCustom(settings.extraWords),
      observer: null,
      timer: null,
      ignoreUntil: 0
    };
    state.active = true;
    state.wrappers = st.wrappers;
    state.stats = st.stats;
    state.settings = settings;
    state.customRe = st.customRe;
    state.ignoreUntil = 0;
    scanAndWrap(settings, state);
    startObserver();
    return { active: true, count: totalStats(state.stats), stats: Object.assign({}, state.stats) };
  };

  if (command === 'status') {
    return {
      active: !!state.active,
      count: totalStats(state.stats),
      stats: Object.assign({}, state.stats),
      settings: state.settings
    };
  }

  if (command === 'clear') {
    clearAll();
    return { active: false, count: 0, stats: ZERO() };
  }

  if (command === 'toggle') {
    if (state.active) {
      clearAll();
      return { active: false, count: 0, stats: ZERO() };
    }
    return applySettings(incomingSettings);
  }

  if (command === 'apply') {
    return applySettings(incomingSettings);
  }

  return { active: !!state.active, count: totalStats(state.stats), stats: Object.assign({}, state.stats) };
}

/* --------------------------------------------------------------------------
 * Фоновая часть: настройки, переключатель по клику, бейдж, меню, hotkey.
 * -------------------------------------------------------------------------- */
const DEFAULT_SETTINGS = {
  emails: true,
  phones: true,
  cards: true,
  names: true,
  extraWords: '',
  blur: 8
};

async function getSettings() {
  try {
    const data = await browser.storage.local.get('settings');
    const saved = data && data.settings && typeof data.settings === 'object' ? data.settings : {};
    const rawBlur = Number(saved.blur);
    return {
      emails: saved.emails !== false,
      phones: saved.phones !== false,
      cards: saved.cards !== false,
      names: saved.names !== false,
      extraWords: typeof saved.extraWords === 'string' ? saved.extraWords.slice(0, 24000) : '',
      blur: Number.isFinite(rawBlur) ? Math.min(16, Math.max(4, Math.round(rawBlur))) : 8
    };
  } catch (e) {
    return Object.assign({}, DEFAULT_SETTINGS);
  }
}

async function setBadge(tabId, text, color) {
  try {
    await browser.action.setBadgeBackgroundColor({ tabId, color: color || '#0f9d8a' });
    await browser.action.setBadgeText({ tabId, text: text || '' });
  } catch (e) { /* вкладка могла закрыться */ }
}

async function toggleTab(tab) {
  if (!tab || typeof tab.id !== 'number') return;
  const tabId = tab.id;
  try {
    const settings = await getSettings();
    const results = await browser.scripting.executeScript({
      target: { tabId },
      func: blurShieldMain,
      args: ['toggle', settings]
    });
    const res = results && results[0] && results[0].result;
    if (!res) throw new Error('empty result');
    if (res.active) {
      const count = Number(res.count) || 0;
      const label = count === 0 ? '0' : (count > 999 ? '999+' : String(count));
      await setBadge(tabId, label, '#0f9d8a');
      try { await browser.action.setTitle({ tabId, title: 'Blur Shield: размыто ' + count + ' — клик, чтобы показать' }); } catch (e) {}
    } else {
      await setBadge(tabId, '', '#0f9d8a');
      try { await browser.action.setTitle({ tabId, title: 'Blur Shield — размыть / показать данные' }); } catch (e) {}
    }
  } catch (err) {
    // Внутренние страницы Firefox, about:, PDF-viewer и т.п. недоступны для activeTab.
    await setBadge(tabId, '!', '#d9534f');
    try { await browser.action.setTitle({ tabId, title: 'Blur Shield: на этой странице размытие недоступно' }); } catch (e) {}
    setTimeout(() => {
      setBadge(tabId, '', '#0f9d8a');
      try { browser.action.setTitle({ tabId, title: 'Blur Shield — размыть / показать данные' }); } catch (e) {}
    }, 2500);
  }
}

browser.action.onClicked.addListener((tab) => {
  void toggleTab(tab);
});

browser.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-blur') return;
  try {
    const tabs = await browser.tabs.query({ active: true, currentWindow: true });
    if (tabs && tabs[0]) await toggleTab(tabs[0]);
  } catch (e) { /* ignore */ }
});

async function setupMenus() {
  try {
    await browser.menus.removeAll();
    await browser.menus.create({
      id: 'blur-shield-options',
      title: 'Настройки Blur Shield…',
      contexts: ['action']
    });
  } catch (e) { /* ignore */ }
}

browser.runtime.onInstalled.addListener((details) => {
  void setupMenus();
  if (details && (details.reason === 'install' || details.reason === 'update')) {
    browser.storage.local.remove(['pendingUpdate', 'updateConsent']).catch(() => {});
  }
});

/* --------------------------------------------------------------------------
 * Обновления: применяем только после явного разрешения пользователя в
 * настройках. Само скачивание и проверку выполняет Firefox (AMO / update_url).
 * -------------------------------------------------------------------------- */
browser.runtime.onUpdateAvailable.addListener(async (details) => {
  const version = details && details.version ? String(details.version) : '';
  if (!version) return;
  try {
    await browser.storage.local.set({ pendingUpdate: version });
    const data = await browser.storage.local.get('updateConsent');
    const consent = data && data.updateConsent;
    if (consent && consent.version === version) {
      setTimeout(() => {
        try { browser.runtime.reload(); } catch (e) { /* ignore */ }
      }, 400);
    }
  } catch (e) { /* ignore */ }
});

browser.runtime.onMessage.addListener((message) => {
  if (!message || message.type !== 'bs-apply-update') return undefined;
  return (async () => {
    try {
      const data = await browser.storage.local.get(['updateConsent', 'pendingUpdate']);
      const consent = data && data.updateConsent;
      const pending = data && data.pendingUpdate;
      const wanted = message.version ? String(message.version) : '';
      if (consent && pending && consent.version === pending && (!wanted || wanted === pending)) {
        setTimeout(() => {
          try { browser.runtime.reload(); } catch (e) { /* ignore */ }
        }, 400);
        return { reloading: true, version: pending };
      }
      return {
        reloading: false,
        pending: pending || null,
        consent: consent ? consent.version : null
      };
    } catch (e) {
      return { reloading: false };
    }
  })();
});

browser.menus.onClicked.addListener((info) => {
  if (info.menuItemId === 'blur-shield-options') {
    void browser.runtime.openOptionsPage();
  }
});

browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading' || typeof changeInfo.url === 'string') {
    void setBadge(tabId, '', '#0f9d8a');
  }
});
