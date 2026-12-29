// Everything the bridge knows about languages: one row for each language AquaPlay speaks, by code, all with
// the same fields. "|" separates entries.

const FIELDS = ['button', 'panel', 'genres', 'season', 'episode', 'film', 'series', 'show', 'empty', 'adult'] as const;
type Field = typeof FIELDS[number];
type Row = Record<Field, string>;

/** What the entries of `panel` and `genres` stand for, in order. */
export const PANEL = ['Red', 'refresh', 'matches', 'smaller', 'scroll', 'search databases', 'min', 'TV programme', 'The text ends here', 'Similar titles', 'Possible match', 'Machine translation', 'Looking it up', 'Not found in film databases', 'Could not reach the lookup service'];
export const GENRES = ['Action', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Documentary', 'Drama', 'Family', 'Fantasy', 'History', 'Horror', 'Music', 'Mystery', 'Romance', 'Sci-Fi', 'Thriller', 'War', 'Western', 'Biography', 'Sport'];

export const LANGUAGES: Record<string, Row> = {
  ar: {
    button: 'عرض المزيد|عرض أقل',
    panel: 'أحمر|تحديث|النتائج|أصغر|تمرير|البحث في قواعد البيانات|دقيقة|برنامج تلفزيوني|ينتهي النص هنا|عناوين مشابهة|نتيجة محتملة|ترجمة آلية|جارٍ البحث|غير موجود في قواعد بيانات الأفلام|تعذر الوصول إلى خدمة البحث',
    genres: 'أكشن|مغامرة|رسوم متحركة|كوميديا|جريمة|وثائقي|دراما|عائلي|فانتازيا|تاريخي|رعب|موسيقى|غموض|رومانسي|خيال علمي|إثارة|حربي|غربي|سيرة ذاتية|رياضة',
    season: 'الموسم|موسم', episode: 'الحلقة|حلقة', film: 'فيلم', series: 'مسلسل', show: 'أخبار|الأخبار|الطقس|برنامج حواري|مسابقة', empty: 'لا توجد معلومات|لا توجد بيانات|غير متوفر', adult: 'للكبار|إباحي',
  },
  cs: {
    button: 'Zobrazit více|Zobrazit méně',
    panel: 'Červené|obnovit|výsledky|zmenšit|posun|hledat v databázích|min|Televizní pořad|Text zde končí|Podobné názvy|Možná shoda|Strojový překlad|Hledá se|Ve filmových databázích nenalezeno|Vyhledávací služba není dostupná',
    genres: 'Akční|Dobrodružný|Animovaný|Komedie|Krimi|Dokument|Drama|Rodinný|Fantasy|Historický|Horor|Hudební|Mysteriózní|Romantický|Sci-Fi|Thriller|Válečný|Western|Životopisný|Sport',
    season: 'série|řada', episode: 'díl|epizoda', film: 'film', series: 'seriál', show: 'zprávy|počasí|talk show|soutěž', empty: 'žádné informace|žádná data|není k dispozici', adult: 'dospěl|eroti',
  },
  de: {
    button: 'Mehr anzeigen|Weniger anzeigen',
    panel: 'Rot|neu suchen|Treffer|kleiner|blättern|in Datenbanken suchen|Min.|Fernsehsendung|Der Text endet hier|Ähnliche Titel|Möglicher Treffer|Maschinelle Übersetzung|Wird gesucht|In Filmdatenbanken nicht gefunden|Suchdienst nicht erreichbar',
    genres: 'Action|Abenteuer|Animation|Komödie|Krimi|Dokumentarfilm|Drama|Familie|Fantasy|Historie|Horror|Musik|Mystery|Liebesfilm|Science-Fiction|Thriller|Kriegsfilm|Western|Biografie|Sport',
    season: 'Staffel', episode: 'Folge', film: 'Spielfilm|Film', series: 'Serie', show: 'Nachrichten|Wetterbericht|Talkshow|Quizshow', empty: 'keine Informationen|keine Daten|nicht verfügbar', adult: 'erwachsen|eroti',
  },
  el: {
    button: 'Εμφάνιση περισσότερων|Εμφάνιση λιγότερων',
    panel: 'Κόκκινο|ανανέωση|αποτελέσματα|μικρότερο|κύλιση|αναζήτηση σε βάσεις|λεπτά|Τηλεοπτική εκπομπή|Το κείμενο τελειώνει εδώ|Παρόμοιοι τίτλοι|Πιθανή αντιστοιχία|Αυτόματη μετάφραση|Αναζήτηση|Δεν βρέθηκε σε βάσεις ταινιών|Η υπηρεσία αναζήτησης δεν αποκρίνεται',
    genres: 'Δράση|Περιπέτεια|Κινούμενα σχέδια|Κωμωδία|Έγκλημα|Ντοκιμαντέρ|Δράμα|Οικογενειακή|Φαντασία|Ιστορική|Τρόμος|Μουσική|Μυστήριο|Ρομαντική|Επιστημονική φαντασία|Θρίλερ|Πολεμική|Γουέστερν|Βιογραφία|Αθλητικά',
    season: 'Σεζόν|Κύκλος', episode: 'Επεισόδιο', film: 'ταινία', series: 'σειρά', show: 'ειδήσεις|καιρός|τοκ σόου|τηλεπαιχνίδι', empty: 'χωρίς πληροφορίες|δεν υπάρχουν δεδομένα|μη διαθέσιμο', adult: 'ενηλίκ|ερωτικ',
  },
  en: {
    button: 'Show more|Show less',
    panel: PANEL.join('|'), genres: GENRES.join('|'),
    season: 'Season', episode: 'Episode|Ep', film: 'Film|Movie', series: 'Series|TV series', show: 'News|Weather forecast|Talk show|Game show', empty: 'no information|no info|no data|no programme|no program|no title|not available|n/a|tba|tbd', adult: 'adult|erotic',
  },
  es: {
    button: 'Mostrar más|Mostrar menos',
    panel: 'Rojo|actualizar|resultados|más pequeño|desplazar|buscar en bases de datos|min|Programa de televisión|El texto termina aquí|Títulos similares|Posible coincidencia|Traducción automática|Buscando|No se encontró en las bases de cine|No se pudo acceder al servicio de búsqueda',
    genres: 'Acción|Aventura|Animación|Comedia|Crimen|Documental|Drama|Familiar|Fantasía|Historia|Terror|Música|Misterio|Romance|Ciencia ficción|Suspense|Bélica|Western|Biografía|Deporte',
    season: 'Temporada', episode: 'Episodio|Capítulo', film: 'Película|Cine', series: 'Serie', show: 'Noticias|Telediario|Concurso', empty: 'sin información|sin datos|no disponible', adult: 'adulto|erótic',
  },
  fa: {
    button: 'نمایش بیشتر|نمایش کمتر',
    panel: 'قرمز|تازه‌سازی|نتایج|کوچک‌تر|پیمایش|جستجو در پایگاه‌ها|دقیقه|برنامه تلویزیونی|متن اینجا تمام می‌شود|عنوان‌های مشابه|نتیجه احتمالی|ترجمه ماشینی|در حال جستجو|در پایگاه‌های فیلم یافت نشد|سرویس جستجو در دسترس نیست',
    genres: 'اکشن|ماجراجویی|پویانمایی|کمدی|جنایی|مستند|درام|خانوادگی|فانتزی|تاریخی|ترسناک|موسیقی|معمایی|عاشقانه|علمی‌تخیلی|هیجان‌انگیز|جنگی|وسترن|زندگی‌نامه|ورزشی',
    season: 'فصل', episode: 'قسمت', film: 'فیلم', series: 'سریال', show: 'اخبار|هواشناسی|گفتگو|مسابقه', empty: 'بدون اطلاعات|بدون داده|در دسترس نیست', adult: 'بزرگسال|اروتیک',
  },
  fi: {
    button: 'Näytä lisää|Näytä vähemmän',
    panel: 'Punainen|päivitä|tulokset|pienempi|vieritä|hae tietokannoista|min|TV-ohjelma|Teksti päättyy tähän|Samankaltaisia nimiä|Mahdollinen osuma|Konekäännös|Haetaan|Ei löytynyt elokuvatietokannoista|Hakupalvelu ei vastaa',
    genres: 'Toiminta|Seikkailu|Animaatio|Komedia|Rikos|Dokumentti|Draama|Perhe|Fantasia|Historia|Kauhu|Musiikki|Mysteeri|Romantiikka|Scifi|Trilleri|Sota|Lännenelokuva|Elämäkerta|Urheilu',
    season: 'Kausi', episode: 'Jakso', film: 'Elokuva', series: 'Sarja', show: 'Uutiset|Sää|Keskusteluohjelma|Visailu', empty: 'ei tietoja|ei saatavilla|ei ohjelmatietoja', adult: 'aikuis|eroti',
  },
  fr: {
    button: 'Afficher plus|Afficher moins',
    panel: 'Rouge|actualiser|résultats|réduire|défiler|chercher dans les bases|min|Émission de télévision|Le texte s’arrête ici|Titres similaires|Résultat possible|Traduction automatique|Recherche en cours|Introuvable dans les bases de films|Service de recherche injoignable',
    genres: 'Action|Aventure|Animation|Comédie|Policier|Documentaire|Drame|Famille|Fantastique|Histoire|Horreur|Musique|Mystère|Romance|Science-fiction|Thriller|Guerre|Western|Biographie|Sport',
    season: 'Saison', episode: 'Épisode', film: 'Film|Cinéma', series: 'Série', show: 'Journal télévisé|Météo|Jeu télévisé', empty: 'aucune information|aucune donnée|pas de programme|non disponible', adult: 'adulte|érotique',
  },
  he: {
    button: 'הצג עוד|הצג פחות',
    panel: 'אדום|רענון|תוצאות|קטן יותר|גלילה|חיפוש במאגרים|דק׳|תוכנית טלוויזיה|הטקסט מסתיים כאן|שמות דומים|התאמה אפשרית|תרגום מכונה|מחפש|לא נמצא במאגרי הסרטים|שירות החיפוש אינו זמין',
    genres: 'פעולה|הרפתקאות|אנימציה|קומדיה|פשע|תיעודי|דרמה|משפחה|פנטזיה|היסטוריה|אימה|מוזיקה|מסתורין|רומנטיקה|מדע בדיוני|מתח|מלחמה|מערבון|ביוגרפיה|ספורט',
    season: 'עונה', episode: 'פרק', film: 'סרט', series: 'סדרה', show: 'חדשות|מזג האוויר|תוכנית אירוח|שעשועון', empty: 'אין מידע|אין נתונים|לא זמין', adult: 'למבוגרים|ארוטי',
  },
  hi: {
    button: 'और दिखाएं|कम दिखाएं',
    panel: 'लाल|ताज़ा करें|परिणाम|छोटा|स्क्रॉल|डेटाबेस में खोजें|मिनट|टीवी कार्यक्रम|पाठ यहाँ समाप्त होता है|मिलते-जुलते शीर्षक|संभावित मिलान|मशीनी अनुवाद|खोज जारी है|फ़िल्म डेटाबेस में नहीं मिला|खोज सेवा उपलब्ध नहीं है',
    genres: 'एक्शन|रोमांच|एनिमेशन|कॉमेडी|अपराध|वृत्तचित्र|नाटक|पारिवारिक|फंतासी|इतिहास|डरावनी|संगीत|रहस्य|प्रेम|विज्ञान कथा|थ्रिलर|युद्ध|वेस्टर्न|जीवनी|खेल',
    season: 'सीज़न|सीजन', episode: 'एपिसोड', film: 'फ़िल्म|फिल्म', series: 'धारावाहिक', show: 'समाचार|मौसम|टॉक शो|गेम शो', empty: 'कोई जानकारी नहीं|कोई डेटा नहीं|उपलब्ध नहीं', adult: 'वयस्क|कामुक',
  },
  hu: {
    button: 'Több megjelenítése|Kevesebb megjelenítése',
    panel: 'Piros|frissítés|találatok|kisebb|görgetés|keresés adatbázisokban|perc|Tévéműsor|A szöveg itt véget ér|Hasonló címek|Lehetséges találat|Gépi fordítás|Keresés|Nem található a filmadatbázisokban|A keresőszolgáltatás nem érhető el',
    genres: 'Akció|Kaland|Animáció|Vígjáték|Krimi|Dokumentum|Dráma|Családi|Fantasy|Történelmi|Horror|Zene|Rejtély|Romantikus|Sci-Fi|Thriller|Háborús|Western|Életrajz|Sport',
    season: 'évad', episode: 'rész|epizód', film: 'film|játékfilm', series: 'sorozat', show: 'Hírek|Híradó|Időjárás|Vetélkedő', empty: 'nincs információ|nincs adat|nem elérhető', adult: 'felnőtt|eroti',
  },
  id: {
    button: 'Tampilkan lebih banyak|Tampilkan lebih sedikit',
    panel: 'Merah|segarkan|hasil|perkecil|gulir|cari di basis data|mnt|Acara TV|Teks berakhir di sini|Judul serupa|Kemungkinan cocok|Terjemahan mesin|Mencari|Tidak ditemukan di basis data film|Layanan pencarian tidak dapat dihubungi',
    genres: 'Aksi|Petualangan|Animasi|Komedi|Kejahatan|Dokumenter|Drama|Keluarga|Fantasi|Sejarah|Horor|Musik|Misteri|Romantis|Fiksi ilmiah|Menegangkan|Perang|Koboi|Biografi|Olahraga',
    season: 'Musim', episode: 'Episode', film: 'Film', series: 'Serial', show: 'Berita|Cuaca|Bincang-bincang|Kuis', empty: 'tidak ada informasi|tidak ada data|tidak tersedia', adult: 'dewasa|eroti',
  },
  it: {
    button: 'Mostra altro|Mostra meno',
    panel: 'Rosso|aggiorna|risultati|più piccolo|scorri|cerca nei database|min|Programma televisivo|Il testo finisce qui|Titoli simili|Possibile corrispondenza|Traduzione automatica|Ricerca in corso|Non trovato nei database dei film|Servizio di ricerca non raggiungibile',
    genres: 'Azione|Avventura|Animazione|Commedia|Giallo|Documentario|Drammatico|Famiglia|Fantastico|Storico|Orrore|Musica|Mistero|Romantico|Fantascienza|Thriller|Guerra|Western|Biografico|Sport',
    season: 'Stagione', episode: 'Episodio|Puntata', film: 'Film', series: 'Serie', show: 'Notizie|Telegiornale|Meteo|Quiz', empty: 'nessuna informazione|nessun dato|non disponibile', adult: 'adulti|erotic',
  },
  ja: {
    button: 'もっと見る|表示を減らす',
    panel: '赤|更新|検索結果|縮小|スクロール|データベースを検索|分|テレビ番組|テキストはここまでです|似たタイトル|一致の可能性|機械翻訳|検索中|映画データベースに見つかりません|検索サービスに接続できません',
    genres: 'アクション|アドベンチャー|アニメーション|コメディ|犯罪|ドキュメンタリー|ドラマ|ファミリー|ファンタジー|歴史|ホラー|音楽|ミステリー|ロマンス|SF|スリラー|戦争|西部劇|伝記|スポーツ',
    season: 'シーズン|期', episode: '話', film: '映画', series: '連続ドラマ', show: 'ニュース|天気予報|トークショー|クイズ', empty: '情報なし|データなし|番組情報はありません', adult: 'アダルト|エロティ',
  },
  ko: {
    button: '더 보기|간략히 보기',
    panel: '빨간색|새로 고침|검색 결과|작게|스크롤|데이터베이스 검색|분|TV 프로그램|텍스트가 여기서 끝납니다|비슷한 제목|일치 가능성|기계 번역|검색 중|영화 데이터베이스에 없습니다|검색 서비스에 연결할 수 없습니다',
    genres: '액션|모험|애니메이션|코미디|범죄|다큐멘터리|드라마|가족|판타지|역사|공포|음악|미스터리|로맨스|SF|스릴러|전쟁|서부극|전기|스포츠',
    season: '시즌', episode: '회|화', film: '영화', series: '연속극', show: '뉴스|날씨|토크쇼|퀴즈', empty: '정보 없음|데이터 없음|이용할 수 없음', adult: '성인|에로틱',
  },
  nl: {
    button: 'Meer tonen|Minder tonen',
    panel: 'Rood|vernieuwen|resultaten|kleiner|scrollen|zoeken in databases|min|Televisieprogramma|De tekst eindigt hier|Vergelijkbare titels|Mogelijke overeenkomst|Machinevertaling|Bezig met zoeken|Niet gevonden in filmdatabases|Zoekdienst niet bereikbaar',
    genres: 'Actie|Avontuur|Animatie|Komedie|Misdaad|Documentaire|Drama|Familie|Fantasy|Geschiedenis|Horror|Muziek|Mysterie|Romantiek|Sciencefiction|Thriller|Oorlog|Western|Biografie|Sport',
    season: 'Seizoen', episode: 'Aflevering', film: 'Speelfilm|Film', series: 'Serie', show: 'Nieuws|Journaal|Weerbericht|Praatprogramma|Quiz', empty: 'geen informatie|geen gegevens|niet beschikbaar', adult: 'volwassen|eroti',
  },
  pl: {
    button: 'Pokaż więcej|Pokaż mniej',
    panel: 'Czerwony|odśwież|wyniki|mniejsze|przewijanie|szukaj w bazach|min|Program telewizyjny|Tekst kończy się tutaj|Podobne tytuły|Możliwe dopasowanie|Tłumaczenie maszynowe|Wyszukiwanie|Nie znaleziono w bazach filmów|Usługa wyszukiwania niedostępna',
    genres: 'Akcja|Przygodowy|Animacja|Komedia|Kryminał|Dokument|Dramat|Familijny|Fantasy|Historyczny|Horror|Muzyka|Tajemnica|Romans|Sci-Fi|Thriller|Wojenny|Western|Biograficzny|Sport',
    season: 'Sezon', episode: 'Odcinek', film: 'Film', series: 'Serial', show: 'Wiadomości|Pogoda|Talk-show|Teleturniej', empty: 'brak informacji|brak danych|niedostępne', adult: 'dorosł|eroty',
  },
  pt: {
    button: 'Mostrar mais|Mostrar menos',
    panel: 'Vermelho|atualizar|resultados|menor|rolar|pesquisar em bancos de dados|min|Programa de TV|O texto termina aqui|Títulos semelhantes|Possível correspondência|Tradução automática|Pesquisando|Não encontrado nos bancos de filmes|Serviço de pesquisa indisponível',
    genres: 'Ação|Aventura|Animação|Comédia|Policial|Documentário|Drama|Família|Fantasia|História|Terror|Música|Mistério|Romance|Ficção científica|Suspense|Guerra|Faroeste|Biografia|Esporte',
    season: 'Temporada', episode: 'Episódio|Capítulo', film: 'Filme', series: 'Série', show: 'Notícias|Telejornal|Previsão do tempo|Concurso', empty: 'sem informação|sem informações|sem dados|não disponível', adult: 'adulto|erótic',
  },
  ro: {
    button: 'Afișează mai mult|Afișează mai puțin',
    panel: 'Roșu|reîmprospătare|rezultate|mai mic|derulare|caută în baze de date|min|Program de televiziune|Textul se termină aici|Titluri similare|Posibilă potrivire|Traducere automată|Se caută|Negăsit în bazele de filme|Serviciul de căutare nu răspunde',
    genres: 'Acțiune|Aventură|Animație|Comedie|Crimă|Documentar|Dramă|Familie|Fantezie|Istoric|Groază|Muzică|Mister|Romantic|SF|Thriller|Război|Western|Biografie|Sport',
    season: 'Sezonul', episode: 'Episodul', film: 'Film', series: 'Serial', show: 'Știri|Prognoza meteo|Concurs', empty: 'fără informații|fără date|indisponibil', adult: 'adulți|eroti',
  },
  ru: {
    button: 'Показать больше|Показать меньше',
    panel: 'Красная|обновить|результаты|меньше|прокрутка|поиск в базах|мин|Телепередача|Текст здесь заканчивается|Похожие названия|Возможное совпадение|Машинный перевод|Ищем|В кинобазах не найдено|Сервис поиска недоступен',
    genres: 'Боевик|Приключения|Мультфильм|Комедия|Криминал|Документальный|Драма|Семейный|Фэнтези|История|Ужасы|Музыка|Детектив|Мелодрама|Фантастика|Триллер|Военный|Вестерн|Биография|Спорт',
    season: 'Сезон', episode: 'Серия', film: 'Фильм', series: 'Сериал', show: 'Новости|Погода|Ток-шоу|Викторина', empty: 'нет информации|нет данных|недоступно', adult: 'взросл|эроти',
  },
  sv: {
    button: 'Visa mer|Visa mindre',
    panel: 'Röd|uppdatera|träffar|mindre|rulla|sök i databaser|min|TV-program|Texten slutar här|Liknande titlar|Möjlig träff|Maskinöversättning|Söker|Hittades inte i filmdatabaser|Söktjänsten kan inte nås',
    genres: 'Action|Äventyr|Animerat|Komedi|Kriminal|Dokumentär|Drama|Familj|Fantasy|Historia|Skräck|Musik|Mysterium|Romantik|Science fiction|Thriller|Krig|Västern|Biografi|Sport',
    season: 'Säsong', episode: 'Avsnitt', film: 'Långfilm|Film', series: 'Serie', show: 'Nyheter|Väder|Pratshow|Frågesport', empty: 'ingen information|inga uppgifter|ej tillgängligt', adult: 'vuxen|eroti',
  },
  tr: {
    button: 'Daha fazla göster|Daha az göster',
    panel: 'Kırmızı|yenile|sonuçlar|küçült|kaydır|veritabanlarında ara|dk|Televizyon programı|Metin burada bitiyor|Benzer başlıklar|Olası eşleşme|Makine çevirisi|Aranıyor|Film veritabanlarında bulunamadı|Arama hizmetine ulaşılamıyor',
    genres: 'Aksiyon|Macera|Animasyon|Komedi|Suç|Belgesel|Dram|Aile|Fantastik|Tarih|Korku|Müzik|Gizem|Romantik|Bilim kurgu|Gerilim|Savaş|Kovboy|Biyografi|Spor',
    season: 'Sezon', episode: 'Bölüm', film: 'Film', series: 'Dizi', show: 'Haberler|Hava durumu|Sohbet programı|Yarışma', empty: 'bilgi yok|veri yok|mevcut değil', adult: 'yetişkin|eroti',
  },
  uk: {
    button: 'Показати більше|Показати менше',
    panel: 'Червона|оновити|результати|менше|прокрутка|пошук у базах|хв|Телепередача|Текст тут закінчується|Схожі назви|Можливий збіг|Машинний переклад|Шукаємо|У кінобазах не знайдено|Сервіс пошуку недоступний',
    genres: 'Бойовик|Пригоди|Анімація|Комедія|Кримінал|Документальний|Драма|Сімейний|Фентезі|Історія|Жахи|Музика|Детектив|Мелодрама|Фантастика|Трилер|Військовий|Вестерн|Біографія|Спорт',
    season: 'Сезон', episode: 'Серія', film: 'Фільм', series: 'Серіал', show: 'Новини|Погода|Ток-шоу|Вікторина', empty: 'немає інформації|немає даних|недоступно', adult: 'доросл|ероти',
  },
  vi: {
    button: 'Xem thêm|Thu gọn',
    panel: 'Đỏ|làm mới|kết quả|thu nhỏ|cuộn|tìm trong cơ sở dữ liệu|phút|Chương trình truyền hình|Văn bản kết thúc tại đây|Tên tương tự|Có thể trùng khớp|Bản dịch máy|Đang tìm|Không có trong cơ sở dữ liệu phim|Không kết nối được dịch vụ tìm kiếm',
    genres: 'Hành động|Phiêu lưu|Hoạt hình|Hài|Tội phạm|Tài liệu|Chính kịch|Gia đình|Giả tưởng|Lịch sử|Kinh dị|Âm nhạc|Bí ẩn|Lãng mạn|Khoa học viễn tưởng|Giật gân|Chiến tranh|Miền Tây|Tiểu sử|Thể thao',
    season: 'Mùa', episode: 'Tập', film: 'Phim', series: 'Phim bộ', show: 'Tin tức|Thời sự|Thời tiết|Trò chơi truyền hình', empty: 'không có thông tin|không có dữ liệu|không khả dụng', adult: 'người lớn|khiêu dâm',
  },
  zh: {
    button: '展开|收起',
    panel: '红色键|刷新|匹配结果|缩小|滚动|搜索数据库|分钟|电视节目|文字到此结束|相似标题|可能匹配|机器翻译|正在搜索|电影数据库中未找到|无法连接搜索服务',
    genres: '动作|冒险|动画|喜剧|犯罪|纪录片|剧情|家庭|奇幻|历史|恐怖|音乐|悬疑|爱情|科幻|惊悚|战争|西部|传记|体育',
    season: '季', episode: '集', film: '电影', series: '电视剧', show: '新闻|天气预报|脱口秀|问答节目', empty: '暂无信息|暂无数据|没有节目信息', adult: '成人|情色',
  },
};

// Alphabets written letter by letter, in Latin.
export const LATIN_FOR: Record<string, string> = {};
for (const [letters, latin] of [
  ['αβγδεζηθικλμνξοπρσςτυφχψω', 'a v g d e z i th i k l m n x o p r s s t y f ch ps o'],
  ['абвгдеёжзийклмнопрстуфхцчшщъыьэюяіїєґўјљњћђџѓќѕ', 'a b v g d e e zh z i y k l m n o p r s t u f kh ts ch sh shch _ y _ e yu ya i yi ye g u j lj nj c dj dz g k dz'],
]) latin.split(' ').forEach((l, i) => { LATIN_FOR[letters[i]] = l.replace('_', ''); });

/** Two Greek letters that stand for one Latin sound, most of them only where a word begins. */
export const PAIR_FOR: Record<string, string> = { 'μπ': 'b', 'ντ': 'd', 'γκ': 'g', 'τζ': 'j' };
export const PAIRS = /(?<!\p{L})(?:μπ|ντ|γκ)|τζ/gu;

/** Stands before a number that counts something (Chinese, Japanese). */
export const ORDINAL = '第';

/**
 * Words of your own, put in by the build from local/words.json: any field above ("news*" also finds what starts
 * with it), `says`, what a description says only of a TV programme, and `marks`, what stands for
 * a kind and a genre in front of a title ("Com.": "movie comedy").
 */
interface More extends Partial<Record<Field, string>> { says?: string; marks?: Record<string, string> }
declare const __MORE_WORDS__: More | undefined;
const MORE: More = typeof __MORE_WORDS__ === 'undefined' ? {} : __MORE_WORDS__;
const entries = (text = ''): string[] => text.split('|').filter(Boolean);
export const MARKS = MORE.marks || {}, SAYS = entries(MORE.says);

const unique = (words: string[]) => words.filter((w, i) => words.indexOf(w) === i);
/** The entries of one field in one language, English for a language AquaPlay does not have. */
export const wordsIn = (lang: string, field: Field): string[] => entries((LANGUAGES[lang] || LANGUAGES.en)[field]);
/** One field in every language. */
export const everyWord = (field: Field): string[] => unique(Object.keys(LANGUAGES).flatMap((l) => wordsIn(l, field)).concat(entries(MORE[field])));
/** One genre in every language. */
export const everyGenre = (name: string): string[] => Object.keys(LANGUAGES).map((l) => wordsIn(l, 'genres')[GENRES.indexOf(name)]);

const UNSPACED = /[\u0e00-\u0e7f\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
export const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
/** A counter such as 話 or 회: one character that only means something after a number. */
export const isCounter = (w: string) => w.length === 1 && UNSPACED.test(w);
/**
 * A pattern (flags "iu") for any of these words, standing alone or only starting there; "*" is any letters.
 * Scripts without spaces have no such edges.
 */
export function anyOf(words: string[], edge: 'whole' | 'start'): string {
  const some = (list: string[]) => list.map((w) => w.split('*').map(literal).join('\\p{L}*')).join('|') || '(?!)';
  const joined = words.filter((w) => UNSPACED.test(w)), spaced = words.filter((w) => !UNSPACED.test(w));
  return `(?:${some(joined)}|(?<![\\p{L}\\p{M}\\p{N}])(?:${some(spaced)})${edge === 'whole' ? '(?![\\p{L}\\p{M}\\p{N}])' : ''})`;
}
