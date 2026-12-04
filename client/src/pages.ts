// The trust pages linked from the footer: About, Privacy Policy,
// Contact, Terms of Use, Disclaimer and Cookie Policy. The copy states
// only what this portal actually does — it aggregates headlines and
// summaries from publishers' public feeds, keeps bookmarks, reading
// history, newsletter subscriptions and contact-form messages in its
// own database, and remembers the reader's language and theme in the
// browser. No email address, phone number, office address, staff name
// or founding date is stated anywhere: none was supplied, and the
// Contact page works through its form instead. Bodies are written in
// English and Bangla in full; in the other eight interface languages
// the page titles and chrome are localized (EXTRA_STRINGS) and the
// body falls back to English.

export type PageKey =
  | "about"
  | "faq"
  | "privacy"
  | "contact"
  | "terms"
  | "disclaimer"
  | "cookies";

export type PageSection = { heading: string; paragraphs: string[] };
export type PageDoc = { updated: string; sections: PageSection[] };

const en: Record<PageKey, PageDoc> = {
  about: {
    updated: "Last updated: 5 December 2026",
    sections: [
      {
        heading: "What The Bangladesh Times is",
        paragraphs: [
          "The Bangladesh Times is an online news portal that brings the day's reporting together in one calm, readable front page. It follows more than fifty news wires and publisher feeds — among them the BBC, Al Jazeera, The New York Times, The Guardian, Prothom Alo, the Dhaka Tribune, The Daily Star, BBC Bangla and Reuters — and refreshes them every 15 minutes, while the live blog updates every minute, so the edition you open is always the latest news.",
          "Every headline and summary on this portal belongs to the publisher that produced it, and every story links onward to the full report on the publisher's own website. The Bangladesh Times does not rewrite wire copy or present other newsrooms' reporting as its own.",
        ],
      },
      {
        heading: "What you can do here",
        paragraphs: [
          "Read the front page, the live blog and the sections — World, Bangladesh, Opinion, Business, Technology, Sports, Entertainment, Health, Science and Bangla — search the archive, save stories to read later, and look back over what you have read. You can also comment on stories, react to them, share any story, and turn on breaking-news push notifications. The portal reads in ten languages: English by default, with Bangla, Hindi, Urdu, Arabic, Spanish, French, German, Russian and Chinese a tap away, and story headlines and summaries are translated into the language you choose.",
          "Each morning at 7:00 AM Dhaka time, subscribers receive The Morning Briefing by email: the most-read stories of the last day, the weather for Dhaka and Khulna, and the day's prayer times. The prayer strip on the front page shows Dhaka and Khulna prayer times in both Dhaka time and UTC, calculated with the Hanafi school used across Bangladesh.",
        ],
      },
      {
        heading: "How to reach us",
        paragraphs: [
          "Corrections, tips and questions are welcome through the form on the Contact page, or by email at info@thebangladeshtimes.asf.run. If a story summary misstates something, tell us which story it is and what should change, and we will look at it against the publisher's original.",
        ],
      },
      {
        heading: "Developed by",
        paragraphs: [
          "The Bangladesh Times was developed by Tahsinullah Riyad, a full-stack developer (MERN — MongoDB, Express, React, Node.js). You can reach him at tahsinullahriyad@gmail.com.",
        ],
      },
    ],
  },
  faq: {
    updated: "Last updated: 5 December 2026",
    sections: [
      {
        heading: "What is The Bangladesh Times?",
        paragraphs: [
          "The Bangladesh Times is an online news portal that gathers the day's reporting from more than fifty publishers — including the BBC, Al Jazeera, The New York Times, The Guardian, Prothom Alo, the Dhaka Tribune, The Daily Star, BBC Bangla and Reuters — on one front page. Every headline and summary belongs to the publisher that produced it, and every story links to the full report on the publisher's own website.",
        ],
      },
      {
        heading: "Who developed The Bangladesh Times?",
        paragraphs: [
          "The Bangladesh Times was developed by Tahsinullah Riyad, a full-stack developer (MERN — MongoDB, Express, React, Node.js). You can reach him at tahsinullahriyad@gmail.com, and the portal itself at info@thebangladeshtimes.asf.run.",
        ],
      },
      {
        heading: "How often is the news updated?",
        paragraphs: [
          "News is refreshed every 15 minutes, automatically — no approval is needed for each refresh. The live blog updates every minute. The Morning Briefing email is sent daily at 7:00 AM Dhaka time.",
        ],
      },
      {
        heading: "Which languages can I read it in?",
        paragraphs: [
          "Ten languages: English, Bangla, Hindi, Urdu, Arabic, Spanish, French, German, Russian and Chinese. Headlines and summaries are translated into the language you choose; in English mode, no Bangla is shown.",
        ],
      },
      {
        heading: "How do I subscribe to The Morning Briefing?",
        paragraphs: [
          "Enter your email address in the newsletter box on the front page. The Morning Briefing arrives daily at 7:00 AM Dhaka time with the most-read stories, Dhaka and Khulna weather, and the day's prayer times. You can unsubscribe from the same box at any time.",
        ],
      },
      {
        heading: "Is reading The Bangladesh Times free?",
        paragraphs: [
          "Yes. Reading the portal is free, and there is no reader account or password to read the news.",
        ],
      },
      {
        heading: "Does the portal write its own news?",
        paragraphs: [
          "Mostly it gathers headlines and summaries from publishers, with attribution and a link to the source. Articles written and published by the portal itself are labelled as its own original articles.",
        ],
      },
      {
        heading: "How do I contact the portal?",
        paragraphs: [
          "Write to info@thebangladeshtimes.asf.run, or use the form on the Contact page. For a correction, please name the story and say what is wrong.",
        ],
      },
      {
        heading: "Can I save or share a story?",
        paragraphs: [
          "Yes. Every story can be saved to read later and shared from the reader, and you can comment on stories and react to them.",
        ],
      },
    ],
  },
  privacy: {
    updated: "Last updated: 4 December 2026",
    sections: [
      {
        heading: "What this policy covers",
        paragraphs: [
          "This policy explains what information The Bangladesh Times holds about its readers, why, and the choices you have. The portal has no reader accounts and never asks for a password. Reading the news here does not require you to identify yourself.",
        ],
      },
      {
        heading: "What we store, and why",
        paragraphs: [
          "Saved stories and reading history: when you bookmark a story or open one in the reader, the portal stores that story's reference in its own database so the Saved and Recently Read pages work. You can clear your reading history from the Recently Read page at any time.",
          "Newsletter subscriptions: if you subscribe to The Morning Briefing, we store the email address you give us for one purpose — sending you that briefing. Briefings are sent with subscribers' addresses hidden from one another. You can unsubscribe from the newsletter box on the front page, and your address is then removed.",
          "Contact messages: if you write to us through the Contact page, we store your name, email address, subject and message so we can read it and reply. We do not use contact details for marketing.",
          "Preferences on your device: your chosen language and light or dark theme are remembered in your own browser's local storage. They never leave your device and you can clear them by clearing your browser's site data.",
        ],
      },
      {
        heading: "What we do not do",
        paragraphs: [
          "We do not sell, rent or trade reader information. No third-party advertising network is loaded and no advertising cookies are set. Any advertisement shown on the portal is the portal's own house advertisement, placed by its own team; no space on any page is sold to outside advertisers. Story photographs are served from the publishers' own content networks; those networks receive the same request any image on the web receives.",
          "We do not build profiles of readers, and we do not combine information across services.",
        ],
      },
      {
        heading: "How long we keep information",
        paragraphs: [
          "Newsletter addresses are kept until you unsubscribe. Contact messages are kept while they are being answered and for a reasonable period afterwards. Saved stories and reading history remain until you clear them or the underlying story leaves the portal's cache.",
        ],
      },
      {
        heading: "Your choices",
        paragraphs: [
          "You may unsubscribe from the briefing, clear your reading history, turn push notifications off from the switch in the footer or from your browser's site settings, and ask through the Contact page what information we hold that relates to you, or ask for it to be deleted. We will respond to reasonable requests through the address you provide.",
        ],
      },
      {
        heading: "Changes to this policy",
        paragraphs: [
          "If this policy changes, the new version will be published on this page with a new date at the top.",
        ],
      },
    ],
  },
  contact: {
    updated: "",
    sections: [
      {
        heading: "Write to the newsroom",
        paragraphs: [
          "Use the form below for corrections, news tips, questions about the portal, or anything else you would like us to see. Your message is stored by the portal and read by its team; if a reply is needed, we will write back to the email address you give.",
          "For a correction, please name the story and say what is wrong. For a news tip, tell us what happened, where and when — and how we can check it.",
        ],
      },
    ],
  },
  terms: {
    updated: "Last updated: 4 December 2026",
    sections: [
      {
        heading: "Accepting these terms",
        paragraphs: [
          "By using The Bangladesh Times you accept these Terms of Use. If you do not agree with them, please do not use the portal.",
        ],
      },
      {
        heading: "The service",
        paragraphs: [
          "The Bangladesh Times is a news aggregation and reading service. It collects headlines, summaries and photographs from publishers' public feeds, presents them with attribution, and links every story to the full report at its source. The service is provided free of charge and may change, pause or end at any time.",
        ],
      },
      {
        heading: "Ownership of content",
        paragraphs: [
          "Headlines, summaries, photographs and articles remain the property of the publishers and journalists who created them. The Bangladesh Times claims no ownership over publisher content. The portal's own name, logo and page design belong to The Bangladesh Times. You may read and share links to stories freely; republishing publisher content requires the publisher's own permission.",
        ],
      },
      {
        heading: "Acceptable use",
        paragraphs: [
          "Please use the portal lawfully and as intended: do not attempt to disrupt the service, overload its systems, scrape it at a scale that degrades it for others, misrepresent yourself in messages to us, or use the contact form to send unlawful, abusive or deceptive material.",
        ],
      },
      {
        heading: "Accounts and subscriptions",
        paragraphs: [
          "The portal offers no reader accounts. A newsletter subscription is an agreement to receive The Morning Briefing at the address you provide; you may end it at any time from the front page, and we may end the briefing service at any time.",
        ],
      },
      {
        heading: "Liability",
        paragraphs: [
          "The portal is provided as is. To the extent the law allows, The Bangladesh Times is not liable for losses arising from reliance on aggregated headlines or summaries, from interruptions to the service, or from the content of publishers' websites reached through our links. Nothing in these terms limits liability that cannot be limited by law.",
        ],
      },
      {
        heading: "Changes to these terms",
        paragraphs: [
          "If these terms change, the new version will be published on this page with a new date at the top. Continuing to use the portal after a change means you accept the new terms.",
        ],
      },
    ],
  },
  disclaimer: {
    updated: "Last updated: 4 December 2026",
    sections: [
      {
        heading: "News content",
        paragraphs: [
          "The Bangladesh Times republishes headlines and summaries produced by independent publishers and news agencies. We work to present them faithfully, but we cannot guarantee that every summary is complete, current or entirely accurate, and developing stories change after publication. For the full and authoritative account of any story, follow the link to the publisher's own report.",
          "Views expressed in the Opinion section are those of their authors and their publishers, not of The Bangladesh Times.",
        ],
      },
      {
        heading: "Translations",
        paragraphs: [
          "When you read in a language other than a story's own, headlines and summaries are machine-translated so the whole page reads in your language. Translation can slightly alter wording or nuance; the publisher's original text prevails.",
        ],
      },
      {
        heading: "Markets, weather and prayer times",
        paragraphs: [
          "The markets ticker, weather and prayer times are drawn from third-party services — exchange and index figures from their published sources, prayer times from the Aladhan service calculated with the Hanafi school. They are provided for general information, may be delayed or differ slightly from official local announcements, and are not financial advice or a religious ruling. For prayer, follow your local mosque's announced times where they differ.",
        ],
      },
      {
        heading: "External links",
        paragraphs: [
          "Stories and references link to publishers' and other third-party websites. The Bangladesh Times does not control those sites and is not responsible for their content, availability or privacy practices.",
        ],
      },
    ],
  },
  cookies: {
    updated: "Last updated: 4 December 2026",
    sections: [
      {
        heading: "The short version",
        paragraphs: [
          "The Bangladesh Times sets no tracking or advertising cookies. The only things remembered about your visit are stored in your own browser, by the portal itself, to make the site work the way you left it.",
        ],
      },
      {
        heading: "What is stored on your device",
        paragraphs: [
          "Language: the interface language you choose is kept in your browser's local storage so the portal opens in that language next time. Theme: your light or dark choice is kept the same way. Neither is a tracking cookie, neither identifies you, and neither is sent to advertisers or analytics services.",
          "Your saved stories, reading history and newsletter subscription are stored on the portal's server, not in cookies.",
        ],
      },
      {
        heading: "Third parties",
        paragraphs: [
          "Story photographs load from the publishers' own content networks, which may use their own technical cookies under their own policies; we do not control those.",
        ],
      },
      {
        heading: "Managing storage",
        paragraphs: [
          "You can erase everything the portal stores on your device at any time by clearing this site's data in your browser settings. The portal will simply open with its defaults — English, and your device's light or dark setting — on your next visit.",
        ],
      },
    ],
  },
};

const bn: Record<PageKey, PageDoc> = {
  about: {
    updated: "সর্বশেষ হালনাগাদ: ৫ ডিসেম্বর ২০২৬",
    sections: [
      {
        heading: "দ্য বাংলাদেশ টাইমস কী",
        paragraphs: [
          "দ্য বাংলাদেশ টাইমস একটি অনলাইন নিউজ পোর্টাল, যা দিনের খবরগুলোকে এক শান্ত, পড়তে-স্বস্তিকর প্রথম পাতায় সাজিয়ে দেয়। এটি পঞ্চাশের বেশি সংবাদ তার ও প্রকাশকের ফিড অনুসরণ করে — যার মধ্যে রয়েছে বিবিসি, আল জাজিরা, দ্য নিউ ইয়র্ক টাইমস, দ্য গার্ডিয়ান, প্রথম আলো, ঢাকা ট্রিবিউন, দ্য ডেইলি স্টার, বিবিসি বাংলা ও রয়টার্স — এবং প্রতি ১৫ মিনিটে সেগুলো হালনাগাদ করে, আর লাইভ ব্লগ প্রতি মিনিটে হালনাগাদ হয়, যাতে খোলা সংস্করণটাই সবসময় সর্বশেষ খবর হয়।",
          "এই পোর্টালের প্রতিটি শিরোনাম ও সারাংশ সেই প্রকাশকের, যিনি তা তৈরি করেছেন, এবং প্রতিটি খবরই প্রকাশকের নিজের ওয়েবসাইটে পুরো প্রতিবেদনের দিকে লিঙ্ক করে। দ্য বাংলাদেশ টাইমস অন্য সংবাদমাধ্যমের প্রতিবেদন নিজের বলে চালায় না বা পুনর্লিখন করে না।",
        ],
      },
      {
        heading: "এখানে যা যা করা যায়",
        paragraphs: [
          "প্রথম পাতা, লাইভ ব্লগ ও বিভাগগুলো — বিশ্ব, বাংলাদেশ, মতামত, ব্যবসা, প্রযুক্তি, খেলা, বিনোদন, স্বাস্থ্য, বিজ্ঞান ও বাংলা — পড়া যায়, আর্কাইভে খোঁজা যায়, পড়ার জন্য খবর সংরক্ষণ করা যায় এবং পড়া খবরগুলো আবার দেখা যায়। খবরে মন্তব্য করা যায়, প্রতিক্রিয়া জানানো যায়, যেকোনো খবর শেয়ার করা যায় এবং ব্রেকিং নিউজের পুশ নোটিফিকেশন চালু করা যায়। পোর্টালটি দশটি ভাষায় পড়া যায়: ডিফল্ট ইংরেজি, পাশাপাশি বাংলা, হিন্দি, উর্দু, আরবি, স্প্যানিশ, ফরাসি, জার্মান, রুশ ও চীনা এক ছোঁয়ায়, আর খবরের শিরোনাম ও সারাংশ আপনার বেছে নেওয়া ভাষায় অনূদিত হয়।",
          "প্রতিদিন সকাল ৭টায় (ঢাকা সময়) গ্রাহকরা ইমেইলে পান দ্য মর্নিং ব্রিফিং: গত দিনের সবচেয়ে বেশি পড়া খবর, ঢাকা ও খুলনার আবহাওয়া এবং দিনের নামাজের সময়। প্রথম পাতার নামাজের স্ট্রিপে ঢাকা ও খুলনার নামাজের সময় দেখানো হয় ঢাকা সময় ও UTC — দুইভাবেই, বাংলাদেশে প্রচলিত হানাফি মাযহাব অনুযায়ী হিসাব করে।",
        ],
      },
      {
        heading: "যোগাযোগ",
        paragraphs: [
          "সংশোধনী, সংবাদ-সূত্র ও প্রশ্নের জন্য যোগাযোগ পেজের ফর্মটি ব্যবহার করুন, অথবা info@thebangladeshtimes.asf.run ঠিকানায় ইমেইল করুন। কোনো খবরের সারাংশে ভুল থাকলে কোন খবরটি ও কী বদলাতে হবে জানালে আমরা প্রকাশকের মূল প্রতিবেদনের সঙ্গে মিলিয়ে দেখব।",
        ],
      },
      {
        heading: "তৈরি করেছেন",
        paragraphs: [
          "দ্য বাংলাদেশ টাইমস তৈরি করেছেন তাহসিনুল্লাহ রিয়াদ, একজন ফুল-স্ট্যাক ডেভেলপার (MERN — MongoDB, Express, React, Node.js)। তাঁর সঙ্গে যোগাযোগ করা যাবে tahsinullahriyad@gmail.com ঠিকানায়।",
        ],
      },
    ],
  },
  faq: {
    updated: "সর্বশেষ হালনাগাদ: ৫ ডিসেম্বর ২০২৬",
    sections: [
      {
        heading: "দ্য বাংলাদেশ টাইমস কী?",
        paragraphs: [
          "দ্য বাংলাদেশ টাইমস একটি অনলাইন নিউজ পোর্টাল, যা পঞ্চাশের বেশি প্রকাশকের দিনের প্রতিবেদন — যার মধ্যে রয়েছে বিবিসি, আল জাজিরা, দ্য নিউ ইয়র্ক টাইমস, দ্য গার্ডিয়ান, প্রথম আলো, ঢাকা ট্রিবিউন, দ্য ডেইলি স্টার, বিবিসি বাংলা ও রয়টার্স — এক প্রথম পাতায় সাজিয়ে দেয়। প্রতিটি শিরোনাম ও সারাংশ সেই প্রকাশকের, যিনি তা তৈরি করেছেন, এবং প্রতিটি খবরই প্রকাশকের নিজের ওয়েবসাইটে পুরো প্রতিবেদনের দিকে লিঙ্ক করে।",
        ],
      },
      {
        heading: "দ্য বাংলাদেশ টাইমস কে তৈরি করেছেন?",
        paragraphs: [
          "দ্য বাংলাদেশ টাইমস তৈরি করেছেন তাহসিনুল্লাহ রিয়াদ, একজন ফুল-স্ট্যাক ডেভেলপার (MERN — MongoDB, Express, React, Node.js)। তাঁর সঙ্গে যোগাযোগ করা যাবে tahsinullahriyad@gmail.com ঠিকানায়, আর পোর্টালের সঙ্গে info@thebangladeshtimes.asf.run ঠিকানায়।",
        ],
      },
      {
        heading: "খবর কত ঘন ঘন হালনাগাদ হয়?",
        paragraphs: [
          "খবর প্রতি ১৫ মিনিটে স্বয়ংক্রিয়ভাবে হালনাগাদ হয়। লাইভ ব্লগ প্রতি মিনিটে হালনাগাদ হয়। দ্য মর্নিং ব্রিফিং ইমেইল প্রতিদিন সকাল ৭টায় (ঢাকা সময়) পাঠানো হয়।",
        ],
      },
      {
        heading: "কোন কোন ভাষায় পড়া যায়?",
        paragraphs: [
          "দশটি ভাষায়: ইংরেজি, বাংলা, হিন্দি, উর্দু, আরবি, স্প্যানিশ, ফরাসি, জার্মান, রুশ ও চীনা। শিরোনাম ও সারাংশ আপনার বেছে নেওয়া ভাষায় অনূদিত হয়; ইংরেজি মোডে কোনো বাংলা দেখানো হয় না।",
        ],
      },
      {
        heading: "দ্য মর্নিং ব্রিফিংয়ের গ্রাহক হব কীভাবে?",
        paragraphs: [
          "প্রথম পাতার নিউজলেটার বাক্সে আপনার ইমেইল ঠিকানা দিন। প্রতিদিন সকাল ৭টায় (ঢাকা সময়) ব্রিফিং আসবে — সবচেয়ে বেশি পড়া খবর, ঢাকা ও খুলনার আবহাওয়া এবং দিনের নামাজের সময়সহ। একই বাক্স থেকে যেকোনো সময় গ্রাহকত্ব বাতিল করা যায়।",
        ],
      },
      {
        heading: "দ্য বাংলাদেশ টাইমস পড়া কি বিনামূল্যে?",
        paragraphs: [
          "হ্যাঁ। পোর্টাল পড়া বিনামূল্যে, আর খবর পড়তে কোনো অ্যাকাউন্ট বা পাসওয়ার্ডের দরকার নেই।",
        ],
      },
      {
        heading: "পোর্টাল কি নিজে খবর লেখে?",
        paragraphs: [
          "বেশিরভাগ ক্ষেত্রে এটি প্রকাশকদের শিরোনাম ও সারাংশ সংগ্রহ করে, কৃতিত্বসহ ও উৎসের লিঙ্কসহ। পোর্টাল নিজে যেসব নিবন্ধ লেখে ও প্রকাশ করে, সেগুলো নিজের মৌলিক নিবন্ধ হিসেবে চিহ্নিত থাকে।",
        ],
      },
      {
        heading: "পোর্টালের সঙ্গে যোগাযোগ করব কীভাবে?",
        paragraphs: [
          "info@thebangladeshtimes.asf.run ঠিকানায় লিখুন, অথবা যোগাযোগ পেজের ফর্মটি ব্যবহার করুন। সংশোধনীর জন্য খবরটির নাম উল্লেখ করে কী ভুল আছে জানান।",
        ],
      },
      {
        heading: "খবর সংরক্ষণ বা শেয়ার করা যায় কি?",
        paragraphs: [
          "হ্যাঁ। প্রতিটি খবর পরে পড়ার জন্য সংরক্ষণ করা যায় ও রিডার থেকে শেয়ার করা যায়, আর খবরে মন্তব্য করা ও প্রতিক্রিয়া জানানো যায়।",
        ],
      },
    ],
  },
  privacy: {
    updated: "সর্বশেষ হালনাগাদ: ৪ ডিসেম্বর ২০২৬",
    sections: [
      {
        heading: "এই নীতি যা নিয়ে",
        paragraphs: [
          "এই নীতিতে বলা আছে দ্য বাংলাদেশ টাইমস তার পাঠকদের সম্পর্কে কী তথ্য রাখে, কেন রাখে এবং আপনার হাতে কী পছন্দ আছে। এই পোর্টালে পাঠকের কোনো অ্যাকাউন্ট নেই এবং কখনো পাসওয়ার্ড চাওয়া হয় না। এখানে খবর পড়তে নিজের পরিচয় দেওয়ার দরকার নেই।",
        ],
      },
      {
        heading: "আমরা যা সংরক্ষণ করি এবং কেন",
        paragraphs: [
          "সংরক্ষিত খবর ও পড়ার ইতিহাস: কোনো খবর বুকমার্ক করলে বা রিডারে খুললে পোর্টাল নিজের ডাটাবেসে সেই খবরের রেফারেন্স রাখে, যাতে 'সংরক্ষিত' ও 'সম্প্রতি পড়া' পেজ দুটি কাজ করে। 'সম্প্রতি পড়া' পেজ থেকে যেকোনো সময় নিজের পড়ার ইতিহাস মুছে ফেলা যায়।",
          "নিউজলেটার গ্রাহকত্ব: দ্য মর্নিং ব্রিফিংয়ের গ্রাহক হলে আমরা আপনার দেওয়া ইমেইল ঠিকানাটি শুধু একটি কাজেই রাখি — আপনাকে ওই ব্রিফিং পাঠাতে। ব্রিফিং পাঠানোর সময় গ্রাহকদের ঠিকানা একে অপরের কাছে গোপন থাকে। প্রথম পাতার নিউজলেটার বাক্স থেকে গ্রাহকত্ব বাতিল করা যায়, তখন আপনার ঠিকানা মুছে ফেলা হয়।",
          "যোগাযোগের বার্তা: যোগাযোগ পেজ দিয়ে লিখলে আমরা আপনার নাম, ইমেইল ঠিকানা, বিষয় ও বার্তা সংরক্ষণ করি, যাতে পড়ে উত্তর দিতে পারি। যোগাযোগের তথ্য বিপণনের কাজে ব্যবহার করা হয় না।",
          "আপনার ডিভাইসের পছন্দ: বেছে নেওয়া ভাষা এবং হালকা বা গাঢ় থিম আপনার নিজের ব্রাউজারের লোকাল স্টোরেজে মনে রাখা হয়। এগুলো আপনার ডিভাইস ছেড়ে যায় না; ব্রাউজারের সাইট ডেটা মুছে ফেললেই এগুলো মুছে যায়।",
        ],
      },
      {
        heading: "আমরা যা করি না",
        paragraphs: [
          "আমরা পাঠকের তথ্য বিক্রি, ভাড়া বা হস্তান্তর করি না। আমরা খবরের পাতায় কোনো তৃতীয় পক্ষের বিজ্ঞাপন নেটওয়ার্ক চালাই না — কোনো বিজ্ঞাপন নেটওয়ার্ক লোড হয় না, কোনো বিজ্ঞাপন কুকিও বসে না। পোর্টালে কোনো বিজ্ঞাপন দেখানো হলে তা পোর্টালের নিজের হাউস বিজ্ঞাপন, নিজের দলই তা বসায়; বাইরের বিজ্ঞাপনদাতার কাছে কোনো জায়গা বিক্রি করা হয় না। খবরের ছবি প্রকাশকদের নিজেদের কনটেন্ট নেটওয়ার্ক থেকে আসে; ওয়েবের যেকোনো ছবির ক্ষেত্রে যেমন অনুরোধ যায়, সেগুলোও তেমনই পায়।",
          "আমরা পাঠকদের প্রোফাইল তৈরি করি না এবং বিভিন্ন সেবার তথ্য একত্রও করি না।",
        ],
      },
      {
        heading: "তথ্য কতদিন রাখা হয়",
        paragraphs: [
          "নিউজলেটারের ঠিকানা গ্রাহকত্ব বাতিল না করা পর্যন্ত থাকে। যোগাযোগের বার্তা উত্তর দেওয়ার সময় জুড়ে এবং তারপর যুক্তিসংগত সময় পর্যন্ত থাকে। সংরক্ষিত খবর ও পড়ার ইতিহাস থাকে যতক্ষণ না আপনি মুছে ফেলছেন অথবা মূল খবরটি পোর্টালের ক্যাশ থেকে সরে যাচ্ছে।",
        ],
      },
      {
        heading: "আপনার পছন্দ",
        paragraphs: [
          "আপনি ব্রিফিংয়ের গ্রাহকত্ব বাতিল করতে পারেন, পড়ার ইতিহাস মুছতে পারেন, ফুটারের সুইচ বা আপনার ব্রাউজারের সাইট সেটিংস থেকে পুশ নোটিফিকেশন বন্ধ করতে পারেন এবং যোগাযোগ পেজ দিয়ে জানতে চাইতে পারেন আপনার সম্পর্কিত কী তথ্য আমাদের কাছে আছে, কিংবা তা মুছে দিতে বলতে পারেন। যুক্তিসংগত অনুরোধে আপনার দেওয়া ঠিকানায় আমরা উত্তর দেব।",
        ],
      },
      {
        heading: "এই নীতির পরিবর্তন",
        paragraphs: [
          "এই নীতি বদলালে নতুন সংস্করণ এই পেজেই প্রকাশিত হবে, ওপরে নতুন তারিখসহ।",
        ],
      },
    ],
  },
  contact: {
    updated: "",
    sections: [
      {
        heading: "সংবাদকক্ষে লিখুন",
        paragraphs: [
          "সংশোধনী, সংবাদ-সূত্র, পোর্টাল সম্পর্কে প্রশ্ন বা অন্য যেকোনো বিষয়ে নিচের ফর্মটি ব্যবহার করুন। আপনার বার্তা পোর্টালে সংরক্ষিত হবে এবং আমাদের দল তা পড়বে; উত্তর প্রয়োজন হলে আপনার দেওয়া ইমেইল ঠিকানায় আমরা লিখব।",
          "সংশোধনীর জন্য খবরটির নাম উল্লেখ করে কী ভুল আছে জানান। সংবাদ-সূত্রের জন্য বলুন কী ঘটেছে, কোথায় ও কখন — এবং আমরা কীভাবে তা যাচাই করতে পারি।",
        ],
      },
    ],
  },
  terms: {
    updated: "সর্বশেষ হালনাগাদ: ৪ ডিসেম্বর ২০২৬",
    sections: [
      {
        heading: "শর্তাবলি মেনে নেওয়া",
        paragraphs: [
          "দ্য বাংলাদেশ টাইমস ব্যবহার করলে আপনি এই ব্যবহারের শর্তাবলি মেনে নিচ্ছেন। সম্মত না হলে অনুগ্রহ করে পোর্টালটি ব্যবহার করবেন না।",
        ],
      },
      {
        heading: "সেবাটি",
        paragraphs: [
          "দ্য বাংলাদেশ টাইমস একটি সংবাদ সংগ্রহ ও পাঠের সেবা। এটি প্রকাশকদের প্রকাশ্য ফিড থেকে শিরোনাম, সারাংশ ও ছবি সংগ্রহ করে, কৃতিত্বসহ উপস্থাপন করে এবং প্রতিটি খবরকে তার উৎসের পুরো প্রতিবেদনে লিঙ্ক করে। সেবাটি বিনামূল্যে দেওয়া হয় এবং যেকোনো সময় বদলাতে, থামতে বা শেষ হয়ে যেতে পারে।",
        ],
      },
      {
        heading: "বিষয়বস্তুর মালিকানা",
        paragraphs: [
          "শিরোনাম, সারাংশ, ছবি ও নিবন্ধ সেগুলোর প্রকাশক ও সাংবাদিকদের সম্পত্তিই থাকে। প্রকাশকের বিষয়বস্তুর ওপর দ্য বাংলাদেশ টাইমস কোনো মালিকানা দাবি করে না। পোর্টালের নিজের নাম, লোগো ও পেজের নকশা দ্য বাংলাদেশ টাইমসের। খবরের লিঙ্ক পড়া ও শেয়ার করা যাবে স্বাধীনভাবে; প্রকাশকের বিষয়বস্তু পুনঃপ্রকাশ করতে প্রকাশকের নিজের অনুমতি লাগবে।",
        ],
      },
      {
        heading: "গ্রহণযোগ্য ব্যবহার",
        paragraphs: [
          "অনুগ্রহ করে পোর্টালটি আইনসম্মতভাবে ও উদ্দেশ্য অনুযায়ী ব্যবহার করুন: সেবা ব্যাহত করার চেষ্টা করবেন না, এর সিস্টেমে অতিরিক্ত চাপ দেবেন না, অন্যের ব্যবহার নষ্ট হয় এমন মাত্রায় স্ক্র্যাপ করবেন না, আমাদের কাছে বার্তায় নিজের ভুল পরিচয় দেবেন না এবং যোগাযোগ ফর্ম দিয়ে অবৈধ, অপমানজনক বা প্রতারণামূলক কিছু পাঠাবেন না।",
        ],
      },
      {
        heading: "অ্যাকাউন্ট ও গ্রাহকত্ব",
        paragraphs: [
          "এই পোর্টালে পাঠকের কোনো অ্যাকাউন্ট নেই। নিউজলেটার গ্রাহকত্ব মানে আপনার দেওয়া ঠিকানায় দ্য মর্নিং ব্রিফিং পাওয়ার সম্মতি; প্রথম পাতা থেকে যেকোনো সময় তা শেষ করা যায়, আর আমরাও যেকোনো সময় ব্রিফিং সেবা বন্ধ করতে পারি।",
        ],
      },
      {
        heading: "দায়",
        paragraphs: [
          "পোর্টালটি যেমন আছে তেমনভাবেই দেওয়া হয়। আইন যতটা অনুমতি দেয়, সংগৃহীত শিরোনাম বা সারাংশের ওপর নির্ভর করে হওয়া ক্ষতি, সেবায় বিঘ্ন, কিংবা আমাদের লিঙ্ক দিয়ে যাওয়া প্রকাশকদের ওয়েবসাইটের বিষয়বস্তুর জন্য দ্য বাংলাদেশ টাইমস দায়ী নয়। আইনে যেই দায় সীমিত করা যায় না, এই শর্তাবলির কিছুই তা সীমিত করে না।",
        ],
      },
      {
        heading: "শর্তাবলির পরিবর্তন",
        paragraphs: [
          "এই শর্তাবলি বদলালে নতুন সংস্করণ এই পেজেই প্রকাশিত হবে, ওপরে নতুন তারিখসহ। পরিবর্তনের পর পোর্টাল ব্যবহার চালিয়ে গেলে নতুন শর্ত মেনে নেওয়া হয়েছে বলে ধরা হবে।",
        ],
      },
    ],
  },
  disclaimer: {
    updated: "সর্বশেষ হালনাগাদ: ৪ ডিসেম্বর ২০২৬",
    sections: [
      {
        heading: "সংবাদ বিষয়বস্তু",
        paragraphs: [
          "দ্য বাংলাদেশ টাইমস স্বাধীন প্রকাশক ও সংবাদ সংস্থার তৈরি শিরোনাম ও সারাংশ পুনঃপ্রকাশ করে। আমরা সেগুলো বিশ্বস্তভাবে তুলে ধরার চেষ্টা করি, কিন্তু প্রতিটি সারাংশ সম্পূর্ণ, হালনাগাদ বা নির্ভুল হবে — এমন নিশ্চয়তা দিতে পারি না, আর চলমান খবর প্রকাশের পরেও বদলায়। যেকোনো খবরের পূর্ণ ও প্রামাণ্য বিবরণের জন্য প্রকাশকের নিজের প্রতিবেদনের লিঙ্কটি অনুসরণ করুন।",
          "মতামত বিভাগে প্রকাশিত মতামত সেগুলোর লেখক ও প্রকাশকদের নিজস্ব, দ্য বাংলাদেশ টাইমসের নয়।",
        ],
      },
      {
        heading: "অনুবাদ",
        paragraphs: [
          "খবরটির নিজের ভাষা ছাড়া অন্য ভাষায় পড়লে শিরোনাম ও সারাংশ যন্ত্রে অনূদিত হয়, যাতে পুরো পেজটি আপনার ভাষায় পড়া যায়। অনুবাদে শব্দ বা ভাবের ছোটখাটো ভুল থাকতে পারে; প্রকাশকের মূল লেখাটিই প্রাধান্য পাবে।",
        ],
      },
      {
        heading: "বাজার, আবহাওয়া ও নামাজের সময়",
        paragraphs: [
          "বাজারের টিকার, আবহাওয়া ও নামাজের সময় তৃতীয় পক্ষের সেবা থেকে আসে — বিনিময় হার ও সূচকের হিসাব সেগুলোর প্রকাশিত উৎস থেকে, নামাজের সময় হানাফি মাযহাব অনুযায়ী হিসাব করা আলাধান সেবা থেকে। এগুলো সাধারণ তথ্যের জন্য দেওয়া; দেরি হতে পারে বা সরকারি স্থানীয় ঘোষণার সঙ্গে সামান্য পার্থক্য থাকতে পারে, এবং এগুলো আর্থিক পরামর্শ বা ধর্মীয় ফতোয়া নয়। নামাজের ক্ষেত্রে পার্থক্য হলে আপনার স্থানীয় মসজিদের ঘোষিত সময়ই অনুসরণ করুন।",
        ],
      },
      {
        heading: "বাইরের লিঙ্ক",
        paragraphs: [
          "খবর ও রেফারেন্স প্রকাশক ও অন্যান্য তৃতীয় পক্ষের ওয়েবসাইটে লিঙ্ক করে। সেসব সাইট দ্য বাংলাদেশ টাইমসের নিয়ন্ত্রণে নয় এবং সেগুলোর বিষয়বস্তু, প্রাপ্যতা বা গোপনীয়তা চর্চার জন্য আমরা দায়ী নই।",
        ],
      },
    ],
  },
  cookies: {
    updated: "সর্বশেষ হালনাগাদ: ৪ ডিসেম্বর ২০২৬",
    sections: [
      {
        heading: "সংক্ষেপে",
        paragraphs: [
          "দ্য বাংলাদেশ টাইমস কোনো ট্র্যাকিং বা বিজ্ঞাপন কুকি বসায় না। আপনার ভিজিট সম্পর্কে যা মনে রাখা হয়, তা থাকে আপনার নিজের ব্রাউজারেই, পোর্টাল নিজেই রাখে, যাতে সাইটটি যেভাবে ছেড়ে গিয়েছিলেন সেভাবেই খোলে।",
        ],
      },
      {
        heading: "আপনার ডিভাইসে যা থাকে",
        paragraphs: [
          "ভাষা: আপনার বেছে নেওয়া ইন্টারফেস ভাষা ব্রাউজারের লোকাল স্টোরেজে থাকে, যাতে পরের বার পোর্টাল সেই ভাষাতেই খোলে। থিম: হালকা বা গাঢ় রঙের পছন্দও একইভাবে থাকে। কোনোটিই ট্র্যাকিং কুকি নয়, কোনোটিই আপনাকে শনাক্ত করে না এবং কোনোটিই বিজ্ঞাপনদাতা বা অ্যানালিটিক্স সেবার কাছে পাঠানো হয় না।",
          "আপনার সংরক্ষিত খবর, পড়ার ইতিহাস ও নিউজলেটার গ্রাহকত্ব থাকে পোর্টালের সার্ভারে, কুকিতে নয়।",
        ],
      },
      {
        heading: "তৃতীয় পক্ষ",
        paragraphs: [
          "খবরের ছবি প্রকাশকদের নিজেদের কনটেন্ট নেটওয়ার্ক থেকে লোড হয়; সেগুলো নিজেদের নীতি অনুযায়ী নিজেদের কারিগরি কুকি ব্যবহার করতে পারে, যা আমাদের নিয়ন্ত্রণে নয়। এই পোর্টালের বিজ্ঞাপনের জায়গাগুলো এখন প্লেসহোল্ডার: কোনো বিজ্ঞাপন নেটওয়ার্ক লোড হয় না, ফলে সেগুলো দিয়ে কোনো বিজ্ঞাপন কুকিও বসে না। ভবিষ্যতে বিজ্ঞাপন চালু হলে কোন নেটওয়ার্ক ব্যবহৃত হচ্ছে ও তা কী বসায় — তা জানিয়ে এই নীতি আগে হালনাগাদ করা হবে এবং পরিবর্তনটি এই পেজের ওপরে তারিখসহ থাকবে।",
        ],
      },
      {
        heading: "স্টোরেজ ব্যবস্থাপনা",
        paragraphs: [
          "ব্রাউজার সেটিংসে এই সাইটের ডেটা মুছে ফেললেই পোর্টাল আপনার ডিভাইসে যা রেখেছে সব মুছে ফেলতে পারবেন যেকোনো সময়। পরের ভিজিটে পোর্টাল তখন তার ডিফল্ট নিয়েই খুলবে — ইংরেজি এবং আপনার ডিভাইসের হালকা বা গাঢ় সেটিং।",
        ],
      },
    ],
  },
};

export const PAGE_DOCS: Record<"en" | "bn", Record<PageKey, PageDoc>> = {
  en,
  bn,
};
