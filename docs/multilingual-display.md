# Multilingual display and discovery

Device language is used when neither an explicit URL language nor a saved choice exists. URL > saved choice > navigator.languages > English. Chinese script/region selects Simplified or Traditional. Japanese reading modes are manual choices, not device languages.

Languages: ja, en, es, zh-CN, zh-TW, ko, pt, bn. Japanese display modes: ja-hira, ja-ruby. Bengali is the language requested as Bangladesh language.

Additional dictionaries were machine-translated from game display text with user-authorized Google translation, then placeholders, titles, button labels and key dynamic messages were reviewed. Account data, saves, player names and credentials were not sent. Runtime uses same-origin static dictionaries; no live translation calls. Native-speaker editorial review is still useful for literary nuance.

Japanese readings are generated offline using kuromoji/IPADIC; see src/locales/READINGS-NOTICE.txt. Reading markup uses DOM ruby/rt, not HTML string injection. Runtime-composed text uses known phrase readings.

Search: languages/<locale>/index.html contains static localized content, self-canonical URL, reciprocal hreflang and a localized game link. Sitemap includes all pages. Indexing and ranking depend on search engines. Reference: https://developers.google.com/search/docs/specialty/international/localized-versions

Validation: dictionaries and template placeholders; title/home/game on 390x844, 320x568 and 844x390; device locale detection; saved preference; unchanged player name interpolation; usage tracking regression.
