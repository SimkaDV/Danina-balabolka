// Правила языка «ar»: запись js/langs/ar.js — огласовки, варианты алифа, та марбута,
// алиф максура, необязательный артикль ال, поиск в словаре, блокировка ввода, промпт, письменность.
import { group, test, assert } from '../runner.js';
import {
  getLang, validateLang, isKnownLang, LANG_CODES, langAttrs, canTypeLang, detectScript, transcriptionLabel,
} from '../../js/langs.js';
import { stripHarakat, foldArabic } from '../../js/langs/ar.js';
import { createWord } from '../../js/model.js';
import { DIR } from '../../js/game/options.js';
import { CHECK, checkAnswer } from '../../js/game/check.js';
import { createSession, MODE, DIRECTION } from '../../js/game/session.js';
import { matchesQuery, filterDictionary } from '../../js/dict.js';
import { buildImportPrompt } from '../../js/importer.js';

const NOW = new Date(2026, 11, 20, 12, 0);
const mk = (word, translations, extra = {}) => createWord({ id: word, word, translations, lang: 'ar', ...extra }, NOW);
const ar = getLang('ar');
const from = (input, w) => checkAnswer(input, w, DIR.FROM_RU, ar);

group('язык ar: запись в реестре', () => {
  test('запись без ошибок контракта', () => {
    assert.deepEqual(validateLang(ar), []);
  });
  test('включён и виден в интерфейсе', () => {
    assert.ok(ar.enabled);
    assert.ok(isKnownLang('ar'));
    assert.ok(LANG_CODES.includes('ar'));
  });
  test('литературный арабский: голос ar-SA, справа налево, Noto Sans Arabic', () => {
    assert.equal(ar.name, 'Арабский');
    assert.equal(ar.speech, 'ar-SA');
    assert.deepEqual(langAttrs('ar'), { lang: 'ar', dir: 'rtl' });
    assert.equal(ar.font.family, 'Noto Sans Arabic');
    assert.deepEqual([...ar.keys], [], 'спецсимволы не нужны: ввода нет');
  });
});

group('язык ar: normalize — без огласовок и татвиля', () => {
  test('с огласовками = без', () => {
    assert.equal(stripHarakat('كِتَابٌ'), 'كتاب');
    assert.equal(stripHarakat('مُهَنْدِسٌ'), 'مهندس');
    assert.equal(stripHarakat('اَلْمَدْرَسَةُ'), 'المدرسة');
    assert.equal(stripHarakat('مَدْرَسَةً'), 'مدرسة', 'танвин фатха');
    assert.equal(stripHarakat('شدّة'), 'شدة', 'шадда');
    assert.equal(stripHarakat('هٰذَا'), 'هذا', 'надстрочный алиф U+0670');
  });
  test('татвиль убирается', () => {
    assert.equal(stripHarakat('كتـــاب'), 'كتاب');
  });
  test('хамзу и буквы не трогает, кириллицу и латиницу тоже', () => {
    assert.equal(stripHarakat('أَسْئِلَة'), 'أسئلة');
    assert.equal(stripHarakat('книга kitāb'), 'книга kitāb');
  });
  test('точный ответ: с огласовками и без — верно в обе стороны', () => {
    assert.equal(from('كتاب', mk('كِتَاب', ['книга'])).result, CHECK.CORRECT);
    assert.equal(from('كِتَابٌ', mk('كتاب', ['книга'])).result, CHECK.CORRECT);
  });
});

group('язык ar: fold — «почти верно»', () => {
  test('варианты алифа أ إ آ ٱ → ا', () => {
    assert.equal(foldArabic('أحمد'), 'احمد');
    assert.equal(foldArabic('إسلام'), 'اسلام');
    assert.equal(foldArabic('آلة'), 'اله');
    assert.equal(foldArabic('ٱلْكِتَاب'), 'الكتاب');
  });
  test('та марбута ة ↔ ه', () => {
    assert.equal(foldArabic('مدرسة'), foldArabic('مدرسه'));
  });
  test('алиф максура ى ↔ ي', () => {
    assert.equal(foldArabic('مستشفى'), foldArabic('مستشفي'));
  });
  test('в проверке ответа — accent, разные буквы — неверно', () => {
    assert.equal(from('اسئلة', mk('أسئلة', ['вопросы'])).result, CHECK.ACCENT);
    assert.equal(from('مدرسه', mk('مَدْرَسَة', ['школа'])).result, CHECK.ACCENT);
    assert.equal(from('مستشفي', mk('مستشفى', ['больница'])).result, CHECK.ACCENT);
    assert.equal(from('قلم', mk('كتاب', ['книга'])).result, CHECK.WRONG);
  });
});

group('язык ar: артикль ال необязателен', () => {
  test('без артикля — верно', () => {
    const r = from('كتاب', mk('الكتاب', ['книга']));
    assert.equal(r.result, CHECK.CORRECT);
    assert.equal(r.matched, 'الكتاب');
  });
  test('с артиклем, когда в слове его нет, — верно', () => {
    assert.equal(from('الكتاب', mk('كتاب', ['книга'])).result, CHECK.CORRECT);
  });
  test('без артикля и с огласовками в слове — верно', () => {
    assert.equal(from('مهندس', mk('اَلْمُهَنْدِس', ['инженер'])).result, CHECK.CORRECT);
  });
  test('без артикля, но с другим алифом — почти верно', () => {
    assert.equal(from('اسئلة', mk('الأسئلة', ['вопросы'])).result, CHECK.ACCENT);
  });
});

group('язык ar: ответ по-русски (AR → RU)', () => {
  test('русские правила: опечатка в длинном слове засчитывается', () => {
    const w = mk('مهندس', ['инженер']);
    assert.equal(checkAnswer('инженер', w, DIR.TO_RU, ar).result, CHECK.CORRECT);
    assert.equal(checkAnswer('инжинер', w, DIR.TO_RU, ar).result, CHECK.TYPO);
  });
});

group('язык ar: поиск в словаре', () => {
  const words = [
    mk('كِتَاب', ['книга']),
    mk('مَدْرَسَة', ['школа']),
    mk('مُسْتَشْفًى', ['больница']),
    mk('أَسْئِلَة', ['вопросы']),
    mk('مُهَنْدِس', ['инженер'], { transcription: 'muhandis' }),
  ];
  const [book, school, hospital, questions, engineer] = words;
  test('без огласовок находит слово с огласовками', () => {
    assert.ok(matchesQuery(book, 'كتاب'));
    assert.ok(matchesQuery(engineer, 'مهند'), 'подстрока');
    assert.notOk(matchesQuery(book, 'قلم'));
  });
  test('с огласовками находит тоже', () => {
    assert.ok(matchesQuery(book, 'كِتَابٌ'));
  });
  test('варианты алифа, та марбута, алиф максура', () => {
    assert.ok(matchesQuery(questions, 'اسئلة'));
    assert.ok(matchesQuery(school, 'مدرسه'));
    assert.ok(matchesQuery(hospital, 'مستشفي'));
  });
  test('по переводу и транслитерации', () => {
    assert.ok(matchesQuery(book, 'книг'));
    assert.ok(matchesQuery(engineer, 'muhandis'));
  });
  test('filterDictionary: поиск без огласовок', () => {
    const found = filterDictionary(words, { query: 'كتاب', lang: 'ar' }, NOW);
    assert.deepEqual(found.map((w) => w.id), [book.id]);
  });
  test('filterDictionary: запрос с огласовками и с другим алифом', () => {
    const ids = (query) => filterDictionary(words, { query, lang: 'ar' }, NOW).map((w) => w.id);
    assert.deepEqual(ids('كِتَابٌ'), [book.id]);
    assert.deepEqual(ids('اسئلة'), [questions.id]);
    assert.deepEqual(ids('مستشفي'), [hospital.id]);
  });
});

group('язык ar: ввод на арабском выключен', () => {
  const words = [mk('كتاب', ['книга']), mk('قلم', ['ручка']), mk('بيت', ['дом']), mk('باب', ['дверь'])];
  test('canTypeLang и пояснение', () => {
    assert.equal(canTypeLang('ar'), false);
    assert.ok(ar.inputNote.includes('Выборе из 4'));
  });
  test('режим ввода: РУ → AR и микс дают только AR → RU', () => {
    for (const direction of [DIRECTION.FROM_RU, DIRECTION.MIX, DIRECTION.TO_RU]) {
      const s = createSession(words, { mode: MODE.INPUT, direction, rng: () => 0.1 });
      for (let i = 0; i < 6 && s.current(); i += 1) {
        assert.equal(s.current().dir, DIR.TO_RU, `${direction}, карточка ${i}`);
        assert.notOk(s.canFlip());
        s.dontKnow();
        s.next();
      }
    }
  });
  test('«Выбор из 4»: РУ → AR можно, варианты — арабские слова', () => {
    const s = createSession(words, { mode: MODE.CHOICE, direction: DIRECTION.FROM_RU });
    const c = s.current();
    assert.equal(c.dir, DIR.FROM_RU);
    assert.ok(s.canFlip());
    assert.equal(c.options.length, 4);
    assert.ok(c.options.every((o) => ar.script.test(o.text)));
  });
});

group('язык ar: промпт импорта', () => {
  const p = buildImportPrompt('ar');
  test('язык, транслитерация, огласовки, пример на арабском', () => {
    assert.ok(p.includes('Язык слов — арабский.'));
    assert.ok(p.includes('транскрипция — транслитерация'));
    assert.ok(p.includes('огласовки'));
    assert.ok(p.includes('ā ī ū'));
    assert.ok(p.includes('كِتَاب ; книга ; kitāb'));
    assert.ok(!p.includes('по IPA'));
  });
  test('пример — строка формата из 5 полей, слово и пример по-арабски', () => {
    const f = ar.promptExample.split(';').map((x) => x.trim());
    assert.equal(f.length, 5);
    assert.ok(ar.script.test(f[0]) && ar.script.test(f[4]));
  });
  test('подпись поля — «Транслитерация», необязательна', () => {
    assert.equal(transcriptionLabel('ar'), 'Транслитерация');
    assert.equal(ar.transcription.required, false);
  });
});

group('язык ar: подсказка языка при импорте', () => {
  test('арабские слова → ar', () => {
    assert.equal(detectScript(['كِتَاب', 'قلم', 'مدرسة']), 'ar');
    assert.equal(detectScript(['كتاب', 'قلم', 'house']), 'ar', 'больше половины');
  });
  test('меньше половины или латиница — нет подсказки', () => {
    assert.equal(detectScript(['كتاب', 'house', 'cat']), null);
    assert.equal(detectScript(['kitāb', 'qalam']), null);
  });
});
