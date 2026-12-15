/* =======================================================================
   KEY WORDS for the ELC Story Spine lesson, in Vietnamese and Chinese.
   Read by story-spine.html (the deck) and story-spine-worksheet.html (the
   printed sheet), so the two cannot disagree. Edit here.

   vi       Vietnamese
   zh-Hans  Chinese, Simplified (Mainland)
   zh-Hant  Chinese, Traditional (Taiwan), its own entry, not a converted copy

   Drafted, not yet checked by a speaker of each language.

   SS_STEMS  every sentence starter the class sees, keyed by the English
             exactly as the deck writes it (with the … where it has one).
   SS_WORDS  the other key words on the slides, in the order they come up.
             The deck shows a slide's words from its "words" list.
   "story spine" stays out of any slide before the reveal.
   ======================================================================= */

const SS_STEMS = {
  "Once upon a time…":        { "vi":"Ngày xửa ngày xưa…",       "zh-Hans":"从前……",            "zh-Hant":"從前……" },
  "Every day…":               { "vi":"Mỗi ngày…",                "zh-Hans":"每天……",            "zh-Hant":"每天……" },
  "Until one day…":           { "vi":"Cho đến một ngày…",        "zh-Hans":"直到有一天……",      "zh-Hant":"直到有一天……" },
  "Because of that…":         { "vi":"Vì điều đó…",              "zh-Hans":"因为这样……",        "zh-Hant":"因為這樣……" },
  "Until finally…":           { "vi":"Cho đến cuối cùng…",       "zh-Hans":"直到最后……",        "zh-Hant":"直到最後……" },
  "And ever since then…":     { "vi":"Và kể từ đó…",             "zh-Hans":"从那以后……",        "zh-Hant":"從那以後……" },
  "Who and where":            { "vi":"Ai và ở đâu",              "zh-Hans":"谁，在哪里",        "zh-Hant":"誰，在哪裡" },
  "Usually… / Normally…":     { "vi":"Thường thì… / Bình thường…","zh-Hans":"通常…… / 平时……",  "zh-Hant":"通常…… / 平時……" },
  "But this time… / Then…":   { "vi":"Nhưng lần này… / Rồi…",    "zh-Hans":"但是这一次…… / 然后……", "zh-Hant":"但是這一次…… / 然後……" },
  "Now… / Since then…":       { "vi":"Bây giờ… / Kể từ đó…",     "zh-Hans":"现在…… / 从那以后……", "zh-Hant":"現在…… / 從那以後……" }
};

const SS_WORDS = {
  "partner":     { "vi":"bạn cùng cặp",       "zh-Hans":"搭档",     "zh-Hant":"搭檔" },
  "character":   { "vi":"nhân vật",           "zh-Hans":"角色",     "zh-Hant":"角色" },
  "change":      { "vi":"sự thay đổi",        "zh-Hans":"变化",     "zh-Hant":"變化" },
  "ending":      { "vi":"kết thúc",           "zh-Hans":"结局",     "zh-Hant":"結局" },
  "share":       { "vi":"chia sẻ",            "zh-Hans":"分享",     "zh-Hant":"分享" },
  "story spine": { "vi":"khung câu chuyện",   "zh-Hans":"故事骨架", "zh-Hant":"故事骨架" },
  "scene":       { "vi":"cảnh",               "zh-Hans":"场景",     "zh-Hant":"場景" },
  "paragraph":   { "vi":"đoạn văn",           "zh-Hans":"段落",     "zh-Hant":"段落" },
  "routine":     { "vi":"việc làm hằng ngày", "zh-Hans":"日常习惯", "zh-Hant":"日常習慣" },
  "feel":        { "vi":"cảm thấy",           "zh-Hans":"感觉",     "zh-Hant":"感覺" },
  "moment":      { "vi":"khoảnh khắc",        "zh-Hans":"时刻",     "zh-Hant":"時刻" },
  "cause":       { "vi":"nguyên nhân",        "zh-Hans":"原因",     "zh-Hant":"原因" },
  "underline":   { "vi":"gạch chân",          "zh-Hans":"画线",     "zh-Hant":"畫線" },
  "sentence":    { "vi":"câu",                "zh-Hans":"句子",     "zh-Hant":"句子" }
};

/* The labels for each language, as the class sees them. */
const SS_LANGS = [["vi","Tiếng Việt"],["zh-Hans","简体"],["zh-Hant","繁體"]];
