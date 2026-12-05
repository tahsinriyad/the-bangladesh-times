// The trust pages linked from the footer: About, FAQ, Privacy Policy,
// Contact, Terms of Use, Disclaimer, Cookie Policy and the Sitemap
// page. The copy states only what this portal actually does — it
// aggregates headlines and summaries from publishers' public feeds,
// keeps bookmarks, reading history, newsletter subscriptions and
// contact-form messages in its own database, and remembers the
// reader's language and theme in the browser. No phone number, office
// address, staff name or founding date is stated anywhere that was
// not supplied: the only person named is the founder and editor,
// Tahsinullah Riyad, and the only contact routes are
// info@thebangladeshtimes.asf.run and the Contact form. Bodies are
// written in English and Bangla in full; in the other eight interface
// languages the page titles and chrome are localized (EXTRA_STRINGS)
// and the body falls back to English.

export type PageKey =
  | "about"
  | "faq"
  | "privacy"
  | "contact"
  | "terms"
  | "disclaimer"
  | "cookies"
  | "sitemap";

export type PageSection = { heading: string; paragraphs: string[] };
export type PageDoc = { updated: string; sections: PageSection[] };

const en: Record<PageKey, PageDoc> = {
  about: {
    updated: "Last updated: 5 December 2026",
    sections: [
      {
        heading: "What The Bangladesh Times is",
        paragraphs: [
          "The Bangladesh Times is an independent online news portal that brings the day's reporting together in one calm, readable front page. It follows 50 configured feeds from 24 named publishers — among them the BBC, Al Jazeera, The New York Times, The Guardian, Prothom Alo, the Dhaka Tribune, The Daily Star, BBC Bangla and Reuters — and refreshes them every 15 minutes, while the live blog updates every minute, so the edition you open is always the latest news.",
          "The portal is a news aggregator and a reader. Most of what you see here is headlines and summaries produced by independent publishers and news agencies, shown with the publisher's name and a link to the full report on the publisher's own website. The portal also publishes its own original articles, written by its own newsroom; those are labelled as original articles, so you can always tell the two apart.",
          "The Bangladesh Times is not a print newspaper, and it is not affiliated with any other organisation that uses a similar name. It is an online-only portal, run by one person, and it is free to read.",
        ],
      },
      {
        heading: "Our mission",
        paragraphs: [
          "Our mission is simple: make it easy for anyone, anywhere, to catch up on Bangladesh and the world in a few minutes, in their own language, without noise. That means a front page that shows what matters first, headlines in plain words, every story attributed to the newsroom that produced it, and no paywall between the reader and the news.",
          "We measure ourselves by three things: how fresh the edition is, how clearly each story says who reported it, and how fast the page loads on an ordinary phone. Anything that gets in the way of those three is a defect, and we fix defects as soon as we find them.",
        ],
      },
      {
        heading: "Who runs it",
        paragraphs: [
          "The Bangladesh Times was founded, built and is run by Tahsinullah Riyad, who is its Founder and Editor. He is a full-stack developer (MERN — MongoDB, Express, React, Node.js) and he controls every part of the portal: the newsroom, the design, the technology and the contact inbox.",
          "There is no separate editorial board, no parent company and no outside investor behind the portal. Decisions about what the portal publishes, how it looks and how it treats readers are made by its founder and editor, and he is the person to contact about any of it. You can reach him at tahsinullahriyad@gmail.com, and the portal itself at info@thebangladeshtimes.asf.run.",
        ],
      },
      {
        heading: "How stories are gathered",
        paragraphs: [
          "The portal reads the public news feeds (RSS) of 24 named publishers (50 configured feeds), every 15 minutes, automatically. When a publisher posts a story, its headline, summary, photograph and publication time arrive in the portal's cache, and the story appears on the front page, in the live blog, in its section and in search. Nothing is added by hand to make a story look more important than the publisher made it, and nothing is removed from a story's summary to change its meaning.",
          "Every aggregated story carries the name of the publisher that produced it, and every aggregated story links onward to the full report on the publisher's own website. The Bangladesh Times does not rewrite wire copy and does not present other newsrooms' reporting as its own. Photographs belong to the publishers that supplied them, and each photograph is credited to its publisher.",
          "The portal's own original articles are different: they are written and published by The Bangladesh Times newsroom itself, they are bylined to the newsroom and to the founder and editor, Tahsinullah Riyad, and they carry no other publisher's name anywhere on them. If a story on this portal has no publisher named on it, it is one of ours.",
        ],
      },
      {
        heading: "How often news arrives",
        paragraphs: [
          "The news feed is refreshed every 15 minutes, automatically, day and night. No approval is needed for each refresh, and the feed does not stop on its own: it only pauses if the founder and editor deliberately switches the portal into Maintenance or Freeze mode from the administration panel, and it resumes automatically when the portal returns to Normal mode.",
          "The live blog updates every minute and covers the last 12 hours of news, newest first, with a timestamp on every update. Each morning at 7:00 AM Dhaka time, subscribers receive The Morning Briefing by email: the most-read stories of the last day, the weather for Dhaka and Khulna, and the day's prayer times.",
          "The prayer strip on the front page shows Dhaka and Khulna prayer times in both Dhaka time and UTC, calculated with the Hanafi school used across Bangladesh. The markets ticker shows exchange and index figures from their published sources.",
        ],
      },
      {
        heading: "What you can do here",
        paragraphs: [
          "Read the front page, the live blog and the sections — World, Bangladesh, Opinion, Business, Technology, Sports, Entertainment, Health, Science and Bangla — search the archive, save stories to read later, and look back over what you have read. You can also comment on stories, react to them (Like, Love, Care or Angry), share any story, and turn on breaking-news push notifications.",
          "The portal reads in ten languages: English by default, with Bangla, Hindi, Urdu, Arabic, Spanish, French, German, Russian and Chinese a tap away. Headlines and summaries are translated into the language you choose. In English mode, no Bangla is shown. When a story has not yet been translated into your language, it is shown in its original words rather than hidden, so switching language never empties the site.",
          "You do not need an account to read anything here, and there is no reader account to create. Saving, commenting and subscribing work without a password.",
        ],
      },
      {
        heading: "Advertising",
        paragraphs: [
          "The portal is free to read, and it is supported only by its own house advertisements — advertisements placed by the portal's own team for its own purposes. No third-party advertising network is loaded on the site, no advertising space is sold to outside advertisers, and no advertisement on the portal is a paid placement from an outside company.",
          "Every house advertisement is labelled as an advertisement, so it is never confused with news. Advertising never changes what the newsroom publishes, and an advertisement on a page does not mean the portal endorses the thing advertised.",
        ],
      },
      {
        heading: "Corrections and contact",
        paragraphs: [
          "Corrections, tips and questions are welcome through the form on the Contact page, or by email at info@thebangladeshtimes.asf.run. There is no public telephone number or office address for the portal; the form and the email address are the contact routes.",
          "If a story summary misstates something, tell us which story it is and what should change, and we will look at it against the publisher's original. If a publisher corrects its own report, the portal's summary follows the corrected version when the feed refreshes. If you believe something on the portal infringes your rights, write to the same addresses and say exactly what it is and why; takedown requests are read by the founder and editor himself.",
        ],
      },
      {
        heading: "The name",
        paragraphs: [
          "The name The Bangladesh Times belongs to this portal. The portal is an independent online publication and has no connection with any other publication, newspaper or website that uses a similar name. Any confusion between the two is a matter of the name alone; the reporting, the design and the team are entirely separate.",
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
          "The Bangladesh Times is an independent online news portal that gathers the day's reporting from 24 named publishers (50 configured feeds) — including the BBC, Al Jazeera, The New York Times, The Guardian, Prothom Alo, the Dhaka Tribune, The Daily Star, BBC Bangla and Reuters — on one front page, in ten languages, refreshed every 15 minutes. Every headline and summary belongs to the publisher that produced it, and every story links to the full report on the publisher's own website. The portal also publishes its own original articles, labelled as its own.",
        ],
      },
      {
        heading: "Who developed and runs The Bangladesh Times?",
        paragraphs: [
          "Tahsinullah Riyad, a full-stack developer (MERN — MongoDB, Express, React, Node.js). He is the portal's Founder and Editor: he built the site, he runs the newsroom, and he controls every part of it. You can reach him at tahsinullahriyad@gmail.com, and the portal itself at info@thebangladeshtimes.asf.run. No other person, company or investor runs the portal.",
        ],
      },
      {
        heading: "How often is the news updated?",
        paragraphs: [
          "The news feed is refreshed every 15 minutes, automatically — no approval is needed for each refresh, and the feed does not stop on its own. The live blog updates every minute. The Morning Briefing email is sent daily at 7:00 AM Dhaka time. The only time the feed pauses is when the founder and editor deliberately switches the portal into Maintenance or Freeze mode, and it resumes automatically when the portal returns to Normal mode.",
        ],
      },
      {
        heading: "Which languages can I read it in?",
        paragraphs: [
          "Ten languages: English, Bangla, Hindi, Urdu, Arabic, Spanish, French, German, Russian and Chinese. Headlines and summaries are translated into the language you choose; in English mode, no Bangla is shown. If a story has not yet been translated into your language, it is shown in its original words rather than hidden.",
        ],
      },
      {
        heading: "How do I subscribe to The Morning Briefing?",
        paragraphs: [
          "Enter your email address in the newsletter box on the front page, and choose the topics you want if you want only some of them. The Morning Briefing arrives daily at 7:00 AM Dhaka time with the most-read stories, Dhaka and Khulna weather, and the day's prayer times. You can unsubscribe from the same box at any time, and your address is then removed. The briefing is sent from info@thebangladeshtimes.asf.run.",
        ],
      },
      {
        heading: "Is reading The Bangladesh Times free?",
        paragraphs: [
          "Yes. Reading the portal is free, there is no paywall, and there is no reader account or password to read the news. The portal is supported only by its own house advertisements, and no third-party advertising network is loaded.",
        ],
      },
      {
        heading: "Does the portal write its own news?",
        paragraphs: [
          "Mostly it gathers headlines and summaries from publishers, with attribution and a link to the source. Articles written and published by the portal itself are labelled as its own original articles and are bylined to The Bangladesh Times newsroom and to the founder and editor, Tahsinullah Riyad. An original article carries no other publisher's name anywhere on it.",
        ],
      },
      {
        heading: "Where do the stories come from?",
        paragraphs: [
          "From the public news feeds (RSS) of 24 named publishers (50 configured feeds), among them the BBC, Al Jazeera, The New York Times, The Guardian, Prothom Alo, the Dhaka Tribune, The Daily Star, BBC Bangla and Reuters. Each story shows the name of the publisher that produced it, and links to the full report on that publisher's own website.",
        ],
      },
      {
        heading: "How do I read the full story?",
        paragraphs: [
          "Open the story in the reader. The reader shows the full text that the publisher's feed provides, with the publisher's name and a link that says where to read the full report at the source. For the complete and authoritative account, always follow that link to the publisher's own website. Every story also has its own shareable link, built from its headline, so you can send it to someone directly.",
        ],
      },
      {
        heading: "Can I save or share a story?",
        paragraphs: [
          "Yes. Every story can be saved to read later, shared from the reader, and opened again from the Saved page. You can also comment on stories and react to them with Like, Love, Care or Angry. Sharing a story sends its own link, built from the story's headline.",
        ],
      },
      {
        heading: "What are the rules for comments?",
        paragraphs: [
          "Be lawful and civil. Do not post abuse, threats, hate, spam, or anything unlawful, and do not pretend to be someone else. Comments are moderated: a comment that breaks the rules can be hidden or removed. Your comment shows the name you give; your email address, if you give one, is never shown to other readers.",
        ],
      },
      {
        heading: "How do I report an error or ask for a correction?",
        paragraphs: [
          "Write to info@thebangladeshtimes.asf.run or use the form on the Contact page. Name the story, say what is wrong, and say what it should say. We check it against the publisher's original report, and if the publisher corrects its own report, the portal's summary follows the corrected version when the feed refreshes.",
        ],
      },
      {
        heading: "Can I republish a story from the portal?",
        paragraphs: [
          "You may share links to stories freely. Republishing the text of a story is different: headlines, summaries and photographs belong to the publishers that created them, and republishing them needs the publisher's own permission. The portal's own original articles belong to The Bangladesh Times; ask us before republishing one, and always credit the portal and link back to it.",
        ],
      },
      {
        heading: "Are there advertisements on the portal?",
        paragraphs: [
          "Only the portal's own house advertisements, placed by its own team and labelled as advertisements. No third-party advertising network is loaded, no advertising space is sold to outside advertisers, and an advertisement does not mean the portal endorses what is advertised.",
        ],
      },
      {
        heading: "How do push notifications work?",
        paragraphs: [
          "If you allow them, the portal can send breaking-news notifications to your device. You can turn them off at any time from the switch in the footer or from your browser's site settings. Allowing notifications does not create an account and does not ask for your name or email address.",
        ],
      },
      {
        heading: "Why is a story in English when I chose another language?",
        paragraphs: [
          "Because that story has not been translated into your language yet. Translations are produced in small batches, newest stories first, so a fresh story may appear in its original words for a while. It is shown rather than hidden, so the page is never empty. The original text always prevails over any translation.",
        ],
      },
      {
        heading: "Why can't I find an old story?",
        paragraphs: [
          "The portal keeps the stories its feeds expose, newest first, and the archive can be searched by date and by words. Feeds only expose their recent stories, so a story older than the feed's window may no longer be listed. Use the Archive page and the search box; if a story was removed by its publisher or hidden by the portal, it will not appear.",
        ],
      },
      {
        heading: "What is the Live Blog?",
        paragraphs: [
          "The Live Blog is a timestamped timeline of the newest stories from the wires, covering the last 12 hours, updated every minute while it is open. It is the fastest way to follow a developing story: each update carries the time it arrived and the publisher that reported it.",
        ],
      },
      {
        heading: "What are the prayer times, weather and markets on the front page?",
        paragraphs: [
          "The prayer strip shows Dhaka and Khulna prayer times in Dhaka time and in UTC, calculated with the Hanafi school used across Bangladesh, from the Aladhan service. The weather shows Dhaka and Khulna. The markets ticker shows exchange and index figures from their published sources. All three are general information, not advice, and they may be delayed or differ slightly from official local announcements.",
        ],
      },
      {
        heading: "How do I contact the portal, and what happens to my message?",
        paragraphs: [
          "Write to info@thebangladeshtimes.asf.run or use the form on the Contact page. Your message is stored by the portal and read by its team; if a reply is needed, we write back to the email address you give. Your contact details are never used for marketing. There is no public telephone number or office address; the form and the email address are the contact routes.",
        ],
      },
    ],
  },
  privacy: {
    updated: "Last updated: 5 December 2026",
    sections: [
      {
        heading: "Who we are and what this policy covers",
        paragraphs: [
          "The Bangladesh Times is an independent online news portal, founded and run by Tahsinullah Riyad, who is its Founder and Editor. The portal is the data controller for the information described in this policy: it decides what is collected, why, and how long it is kept.",
          "This policy covers everything on thebangladeshtimes.asf.run: reading the news, saving stories, commenting, reacting, subscribing to The Morning Briefing, writing through the Contact form, and allowing push notifications. It does not cover the publishers' own websites that stories link to; those sites have their own privacy policies, and you should read them there.",
          "If anything in this policy changes, the change is dated here and takes effect from that date. The date at the top of this page is the date of the current version.",
        ],
      },
      {
        heading: "Reading the news",
        paragraphs: [
          "You do not need an account, a name or an email address to read the news here, and reading does not ask for any of those. Your language choice and your light or dark theme are remembered in your own browser, not sent to us as personal data.",
          "Our hosting provider records the standard technical information that every web server records — the pages requested, the time of the request and the technical details needed to operate and protect the service — so that the site can run, so that abuse can be stopped, and so that the site can be restored after a failure. That technical information is not used to identify individual readers, and it is not combined with any other record about you.",
        ],
      },
      {
        heading: "The Morning Briefing newsletter",
        paragraphs: [
          "When you subscribe to The Morning Briefing, we store the email address you give, the topics you choose, and the date you subscribed. That is all we need to send the briefing, and that is all we use it for. The briefing is sent every morning at 7:00 AM Dhaka time from info@thebangladeshtimes.asf.run, and the sending service we use for that is Resend, which receives only the address and the message to deliver.",
          "Your address is never sold, never shared with advertisers, and never used for any other email. It stays on the list until you unsubscribe from the box on the front page, at which point it is removed. If you subscribed by mistake, write to info@thebangladeshtimes.asf.run and we will remove it.",
        ],
      },
      {
        heading: "Comments and reactions",
        paragraphs: [
          "When you comment on a story, we store the name you give and the words of your comment, so that the comment can be shown under the story. Your email address is optional; if you give it, it is stored with the comment so we can identify your own comments and contact you if needed, but it is never shown to other readers. A comment posted with an email address approved by the portal's administrators is shown with a verification mark and the owner's profile photo. Only approved addresses — the founder's, for example — ever show the mark; any other email shows no mark and no profile photo.",
          "Your name and comment are public: anyone who opens that story can read them. Do not put an address, phone number, password or anything else you would not want the public to see in a comment. A comment that breaks the comment rules can be hidden or removed by a moderator. You can ask for your own comment to be removed by writing to info@thebangladeshtimes.asf.run and identifying the story and the name you used.",
          "Reactions — Like, Love, Care and Angry — are counted only. No list of who reacted is kept for display, and no reaction is linked to your name anywhere on the site.",
        ],
      },
      {
        heading: "Saved stories and reading history",
        paragraphs: [
          "When you save a story, we store the fact that the story was saved, so that it appears on your Saved page. When you open a story, we store the fact that it was read, so that the Recently Read list and the Most Read ranking can work. These records are tied to your browser, not to a named account, because there are no reader accounts on the portal.",
          "You can clear your saved stories and your reading history from the Saved and Recently Read pages at any time. Clearing them removes the records from the portal.",
        ],
      },
      {
        heading: "Push notifications",
        paragraphs: [
          "If you allow breaking-news notifications, your browser creates a push subscription — a device address and a pair of encryption keys — and the portal stores that subscription, so that a notification can be sent to that device and no other. No name and no email address is asked for, and no name or email address is stored with the subscription.",
          "Turning notifications off from the footer switch or from your browser's site settings removes the subscription from the portal. No notification is ever sent to a device that has not allowed them.",
        ],
      },
      {
        heading: "Contact messages",
        paragraphs: [
          "When you write through the Contact form, we store the name, email address, subject and message you give, so that your message can be read and answered. Your contact details are used only to reply to you; they are never used for marketing, and they are never shared with advertisers. If you write to info@thebangladeshtimes.asf.run directly, the same applies to the contents of your email.",
        ],
      },
      {
        heading: "Cookies and similar technology",
        paragraphs: [
          "The portal sets no advertising cookies and no third-party tracking cookies. The choices you make on the site — your language and your theme — are remembered in your own browser's local storage, not in a cookie, and they never leave your device.",
          "The portal does load Google Tag Manager (container GTM-K4LH4MZH) from Google's servers on every page. When your browser loads it, Google receives the same technical information any web server receives for that request: your IP address, browser and device details, the page you opened and the time — Google's own privacy policy governs what Google does with it. Tag Manager itself sets no advertising cookies and collects no name or email address from you, and no Google Analytics property and no advertising tag is configured in the container: the portal's own settings hold no Google Analytics measurement ID. If a tag is ever added through Tag Manager, this policy will be updated before it is relied on. You can stop Tag Manager entirely by blocking googletagmanager.com in your browser or with a content blocker; the news still loads without it. Photographs and other content loaded from publishers' own servers follow those publishers' own cookie rules. See the Cookie Policy page for the full list.",
        ],
      },
      {
        heading: "Who else sees your information",
        paragraphs: [
          "No one outside the portal sees your information, except for the service providers the portal needs in order to run: the host that serves the website (Vercel), the database that stores the stories, subscriptions and comments (Turso), the email service that delivers The Morning Briefing (Resend), and Google Tag Manager (container GTM-K4LH4MZH), which your browser loads directly from Google's servers — Google receives your IP address, browser and device details, and the pages you open, as described in the Cookies section above. Each of those receives only the data it needs for its own job — the host sees the technical request, the database holds the portal's records, the email service receives the address and the message to deliver, and Google receives the page-load request for Tag Manager.",
          "Your information is never sold, never rented and never given to advertisers. It is not combined with data from any other service to build a profile of you. It is disclosed to anyone else only if the law requires it, or if that is necessary to protect the portal, its readers or the public from harm.",
        ],
      },
      {
        heading: "How long information is kept",
        paragraphs: [
          "Newsletter addresses are kept until you unsubscribe. Contact messages are kept for as long as they are needed to answer them and to keep a record of the correspondence. Comments stay published until they are removed by a moderator or at your request. Saved stories and reading history are kept until you clear them. Push subscriptions are kept until you turn notifications off. Technical logs are kept only for as long as they are needed to operate and protect the service.",
        ],
      },
      {
        heading: "Your rights",
        paragraphs: [
          "You may ask, at any time, for a copy of the personal information the portal holds about you, for it to be corrected, or for it to be deleted — and you may object to its use. Write to info@thebangladeshtimes.asf.run, say what you are asking for, and give us enough to find the record (for example the email address you subscribed with, or the name and story of a comment). We will answer from that same address. If you believe the portal has handled your information wrongly, you may also raise the matter with the authority that handles data protection where you live.",
        ],
      },
    ],
  },
  terms: {
    updated: "Last updated: 5 December 2026",
    sections: [
      {
        heading: "Accepting these terms",
        paragraphs: [
          "By opening and using The Bangladesh Times — reading the news, saving a story, commenting, subscribing to The Morning Briefing or writing through the Contact form — you agree to these terms. If you do not agree, please do not use the portal. These terms apply to everything on thebangladeshtimes.asf.run.",
          "These terms may change from time to time. When they change, the new version is dated at the top of this page, and your continued use of the portal after that date means you accept the new terms.",
        ],
      },
      {
        heading: "The service",
        paragraphs: [
          "The Bangladesh Times is a free online news portal. There is no paywall, no subscription fee, and no reader account. The portal is provided as it is, and we may change, pause or end any part of it — a section, a feature, or the whole service — at any time, without notice, for example to fix a defect, to protect the site, or because a service the portal depends on has stopped working.",
          "The news feed is refreshed every 15 minutes automatically. We do not promise that every feed will update on every refresh, that the site will never be unavailable, or that a particular story will be available at a particular time. The live blog updates every minute while it is open, and The Morning Briefing is sent daily at 7:00 AM Dhaka time.",
        ],
      },
      {
        heading: "Who owns what",
        paragraphs: [
          "Headlines, summaries, photographs and videos of aggregated stories belong to the publishers that created them, and they remain the property of those publishers. The name The Bangladesh Times, the design of the portal and the portal's own original articles belong to The Bangladesh Times.",
          "Nothing on this page transfers any ownership to you. Reading a story does not give you any right in the story itself, and copying a photograph does not give you any right in the photograph.",
        ],
      },
      {
        heading: "What you may do",
        paragraphs: [
          "You may read the portal, search it, save stories to read later, share links to stories, comment on stories within the rules below, react to stories, subscribe to The Morning Briefing, and write to us through the Contact form. You may quote a short passage from an original article for review or commentary, provided you credit The Bangladesh Times and link back to the article.",
        ],
      },
      {
        heading: "What you may not do",
        paragraphs: [
          "You may not republish, copy or redistribute the text or photographs of aggregated stories without the permission of the publisher that owns them, and you may not republish an original article of The Bangladesh Times without our permission. You may not remove attribution, crop out a credit, or present another publisher's reporting as your own.",
          "You may not use the portal to break the law, to harass or threaten anyone, to post hate, abuse or spam, to impersonate anyone, or to publish anything unlawful. You may not attack the site, overwhelm it with automated requests, scrape it at a scale that degrades it for other readers, or try to reach parts of it that are not open to the public, including the administration panel.",
        ],
      },
      {
        heading: "Comments",
        paragraphs: [
          "When you comment, you are responsible for what you write. You must not post anything unlawful, abusive, threatening, hateful, defamatory, or intended to deceive, and you must not post anyone's private information without their permission. You must not pretend to be someone else, and you must not post a comment that impersonates the portal, its editor or any publisher.",
          "Comments are moderated. A comment that breaks these rules may be hidden or removed at any time, with or without notice, and a reader who repeatedly breaks them may be prevented from commenting. Moderation is done by the portal's own team; there is no outside moderation service.",
          "By posting a comment, you give The Bangladesh Times permission to display it on the portal, with the name you supplied. You keep ownership of the words you wrote, and you may ask for your comment to be removed by writing to info@thebangladeshtimes.asf.run.",
        ],
      },
      {
        heading: "The Morning Briefing",
        paragraphs: [
          "Subscribing to The Morning Briefing means you agree to receive one email a day, at 7:00 AM Dhaka time, from info@thebangladeshtimes.asf.run, with the most-read stories, Dhaka and Khulna weather, and the day's prayer times. You may choose which topics appear in your briefing, and you may unsubscribe at any time from the box on the front page. The briefing is a summary and a set of links; the full reports are on the publishers' own websites.",
        ],
      },
      {
        heading: "Advertising",
        paragraphs: [
          "The portal carries only its own house advertisements, placed by its own team and labelled as advertisements. No third-party advertising network is loaded, and no advertising space is sold to outside advertisers. An advertisement on a page is not an endorsement of what is advertised, and advertising never changes what the newsroom publishes.",
        ],
      },
      {
        heading: "Liability",
        paragraphs: [
          "The portal and its contents are provided as they are, without any guarantee. The Bangladesh Times does not guarantee that any story is accurate, complete or up to date — the portal aggregates reporting from other newsrooms, and their reporting may be corrected or withdrawn by them — and it does not guarantee that the site will be available without interruption or free of defects.",
          "To the fullest extent allowed by law, The Bangladesh Times and its founder and editor are not liable for any loss or damage arising from your use of the portal, from a story you relied on, from an advertisement, from a link to another website, or from the portal being unavailable. Nothing in these terms limits any liability that cannot be limited by law.",
        ],
      },
      {
        heading: "Changes and disputes",
        paragraphs: [
          "These terms may be changed at any time, and the changed version applies from the date shown at the top of this page. Any dispute about these terms or about your use of the portal will be handled under the laws of Bangladesh. If any part of these terms is found unenforceable, the rest of the terms still apply. If you have a question about these terms, write to info@thebangladeshtimes.asf.run.",
        ],
      },
    ],
  },
  disclaimer: {
    updated: "Last updated: 5 December 2026",
    sections: [
      {
        heading: "News content and attribution",
        paragraphs: [
          "The Bangladesh Times is a news aggregator. Most of the headlines and summaries on this portal were produced by other newsrooms and news agencies — among them the BBC, Al Jazeera, The New York Times, The Guardian, Prothom Alo, the Dhaka Tribune, The Daily Star, BBC Bangla and Reuters — and are shown here with the name of the publisher that produced them, and a link to the full report on the publisher's own website. The portal does not present that reporting as its own.",
          "The portal's own original articles are written and published by The Bangladesh Times newsroom itself. They are labelled as original articles and bylined to the newsroom and to the founder and editor, Tahsinullah Riyad, and they carry no other publisher's name anywhere on them.",
        ],
      },
      {
        heading: "No guarantee of accuracy",
        paragraphs: [
          "No news reporting is guaranteed to be accurate, complete or up to date, and that is true here as well. A publisher may correct or withdraw a report after it was published; a story may be incomplete while events are still developing; a headline may not capture the full meaning of the report behind it; and a photograph may show a moment that the story has moved past.",
          "Do not rely on a headline or a summary as the sole basis for an important decision — medical, legal, financial, travel or safety. For anything that matters, read the full report on the publisher's own website, and, where the matter is important, check more than one source.",
        ],
      },
      {
        heading: "Translations",
        paragraphs: [
          "Headlines and summaries are translated into nine languages in addition to English. Translations are produced automatically, in small batches, newest stories first. A translation may be delayed, incomplete, or wrong in wording, even where the meaning is broadly right. The original text always prevails over any translation. If a translation and the original disagree, the original is the correct one.",
        ],
      },
      {
        heading: "Opinion",
        paragraphs: [
          "Opinions, columns and analysis published by other publishers are the views of their authors and of the publishers that published them, not the views of The Bangladesh Times. Publishing a link to an opinion piece does not mean the portal agrees with it.",
        ],
      },
      {
        heading: "Markets, weather and prayer times",
        paragraphs: [
          "The markets ticker, the weather and the prayer times are general information, not advice. Markets figures may be delayed and are shown as published by their sources; weather may change and may differ from conditions where you are; prayer times are calculated for Dhaka and Khulna with the Hanafi school used across Bangladesh, from the Aladhan service, and may differ slightly from local mosque announcements. Do not rely on any of them as a substitute for an official announcement or for professional advice.",
        ],
      },
      {
        heading: "External links",
        paragraphs: [
          "The portal links to other websites — the publishers that produced the stories, and other sites mentioned in reports. The Bangladesh Times does not control those websites, does not own their content, and does not guarantee that a link will work, that the page will still say what it said when it was linked, or that the site is safe. Following a link is your own decision, and the other site's own terms and privacy policy apply to it.",
        ],
      },
      {
        heading: "Corrections",
        paragraphs: [
          "If a summary on the portal misstates something, or if a story is shown under the wrong publisher, write to info@thebangladeshtimes.asf.run or use the form on the Contact page, naming the story and saying what is wrong and what it should say. We check it against the publisher's original report. If the publisher corrects its own report, the portal's summary follows the corrected version when the feed refreshes. If you believe something on the portal infringes your rights, write to the same addresses, say exactly what it is and why, and the founder and editor will read it himself.",
        ],
      },
    ],
  },
  cookies: {
    updated: "Last updated: 5 December 2026",
    sections: [
      {
        heading: "The short version",
        paragraphs: [
          "The Bangladesh Times itself sets no advertising cookies and no third-party tracking cookies. The only choices the portal remembers about you — your language and your light or dark theme — are stored in your own browser and never leave your device. The portal does load Google Tag Manager (container GTM-K4LH4MZH) from Google's servers: Google receives your IP address, browser and device details and the pages you open, but Tag Manager itself sets no advertising cookies and no Google Analytics property is connected to the portal. You can block it — see the Google Tag Manager section below.",
        ],
      },
      {
        heading: "What a cookie is",
        paragraphs: [
          "A cookie is a small text file that a website asks your browser to store on your device, so that the website can remember something about your visit. Some cookies are essential — they keep a site working. Others remember preferences. Others are set by advertising and analytics companies to follow you across websites. This page lists, plainly and completely, which of those this portal uses, and which it does not.",
        ],
      },
      {
        heading: "What this portal stores in your browser",
        paragraphs: [
          "Language: the language you chose (for example English or Bangla), so that the portal opens in that language next time. Theme: whether you chose the light or the dark appearance, so that the portal opens with the same appearance next time. These two are stored in your browser's local storage, not as cookies, and they are not sent to the portal's servers.",
          "Saved stories, reading history and your comment name: if you save a story, open one, or post a comment, that record is kept by the portal so that your Saved and Recently Read pages and your comments can be shown. Those records are not cookies either. You can clear them from the Saved and Recently Read pages, and you can ask for a comment to be removed by writing to info@thebangladeshtimes.asf.run.",
        ],
      },
      {
        heading: "What this portal does not use",
        paragraphs: [
          "No advertising cookies set by the portal. No third-party tracking cookies set by the portal. No analytics cookies, because no analytics service is connected to the portal — no Google Analytics property, and the portal's own settings hold no GA4 measurement ID. No cookie that follows you across other websites. The one exception to 'nothing third-party loads' is Google Tag Manager, covered in its own section below: it is a script, not a cookie, and it sends page-load data to Google. If any of this changes, this page will be updated before the change is relied on.",
        ],
      },
      {
        heading: "Google Tag Manager",
        paragraphs: [
          "The portal loads Google Tag Manager (container GTM-K4LH4MZH) from Google's servers on every page. Tag Manager is a tool that loads other small pieces of code — tags — that the site owner configures. Loading it sends Google your IP address, browser and device details, the page you opened and the time; Google's own privacy policy governs what Google does with that. Google Tag Manager itself does not set advertising cookies and does not collect your name or email address, and no advertising or analytics tag is configured in the portal's container. If a tag is ever added, this page and the Privacy Policy will be updated to say so. To stop Tag Manager: block googletagmanager.com in your browser settings or with a content blocker, or use your browser's tracking protection. The news still loads without it.",
        ],
      },
      {
        heading: "Content from other websites",
        paragraphs: [
          "Photographs and other content on the portal come from publishers' own servers. When your browser loads a photograph from a publisher's server, that publisher's own cookie rules apply to that request, and this portal cannot control them. The same applies to the prayer-times service (Aladhan) and to any other service whose content the portal displays. If you want to know what those services do, their own cookie and privacy policies are the place to look.",
        ],
      },
      {
        heading: "Managing and deleting cookies",
        paragraphs: [
          "You can delete cookies and clear your browser's local storage from your browser's settings at any time — look for the privacy or site-data section of your browser. After you do, the portal will open in English with the light theme, and you can choose your language and theme again. Blocking all cookies will not stop the portal from working, because the portal does not depend on cookies to show the news.",
          "You can also turn off push notifications at any time from the switch in the footer or from your browser's site settings; that removes your device's push subscription from the portal. If you have a question about any of this, write to info@thebangladeshtimes.asf.run.",
        ],
      },
    ],
  },
  contact: {
    updated: "Last updated: 5 December 2026",
    sections: [
      {
        heading: "Write to us",
        paragraphs: [
          "Corrections, news tips, questions and complaints are welcome. There is no public telephone number or office address for the portal; the contact form below and the email address info@thebangladeshtimes.asf.run are the two contact routes, and both are read by the portal's team.",
          "Your message is stored by the portal so that it can be read and answered, and your contact details are used only to reply to you. They are never used for marketing and never shared with advertisers. See the Privacy Policy for the full detail.",
        ],
      },
      {
        heading: "Asking for a correction",
        paragraphs: [
          "If a story summary misstates something, name the story, say what is wrong, and say what it should say. We check it against the publisher's original report, and if the publisher corrects its own report, the portal's summary follows the corrected version when the feed refreshes. If you believe something on the portal infringes your rights, say exactly what it is and why; takedown requests are read by the founder and editor himself.",
        ],
      },
      {
        heading: "Sending a news tip",
        paragraphs: [
          "If you have a news tip, tell us what happened, where and when it happened, and where we can check it. A link to the original announcement, report or document helps us check it quickly. Do not send anything unlawful, and do not send another person's private information without their permission.",
        ],
      },
    ],
  },
  sitemap: {
    updated: "Last updated: 5 December 2026",
    sections: [
      {
        heading: "What this page is",
        paragraphs: [
          "This page is the human-readable map of The Bangladesh Times. It lists every part of the portal that a reader can open: the front page and every news section, the live blog and the archive, the trust pages that explain the portal and its rules, and the machine-readable files that search engines use to find the portal's pages and stories.",
          "Every link below is a real link. The news sections open with the newest stories first, refreshed every 15 minutes. The trust pages open with their full text, in English and in Bangla.",
        ],
      },
      {
        heading: "News sections",
        paragraphs: [
          "The front page is at thebangladeshtimes.asf.run, and the live blog is at thebangladeshtimes.asf.run/?section=live. The sections are World (/?section=world), Bangladesh (/?section=bangladesh), Opinion (/?section=opinion), Business (/?section=business), Technology (/?section=technology), Sports (/?section=sports), Entertainment (/?section=entertainment), Health (/?section=health), Science (/?section=science), Bangla (/?section=bangla), Photos (/?section=photos) and the Archive (/?section=archive). Every story on the portal also has its own address, built from its headline, for example thebangladeshtimes.asf.run/news/five-killed-in-explosion-at-russias-main-nuclear-research-centre-123.",
        ],
      },
      {
        heading: "About this site",
        paragraphs: [
          "About the portal: thebangladeshtimes.asf.run/about. Frequently asked questions: /faq. Privacy Policy: /privacy. Terms of Use: /terms. Disclaimer: /disclaimer. Cookie Policy: /cookies. Contact: /contact. These are the portal's trust pages, and they are linked from the footer of every page.",
        ],
      },
      {
        heading: "Machine-readable files",
        paragraphs: [
          "The sitemap index is at thebangladeshtimes.asf.run/sitemap.xml. It points to four sitemaps: sitemap-news.xml for the newest stories, sitemap-stories.xml for every story, sitemap-pages.xml for the front page, the sections and the trust pages, and sitemap.xml itself for the index. The crawling rules are at thebangladeshtimes.asf.run/robots.txt, and the plain-language guide for search engines and AI assistants is at thebangladeshtimes.asf.run/llms.txt.",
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
          "দ্য বাংলাদেশ টাইমস একটি স্বাধীন অনলাইন সংবাদ পোর্টাল, যেখানে দিনের সংবাদ এক শান্ত, সহজে পড়ার মতো প্রথম পাতায় একসাথে পাওয়া যায়। এটি ২৪টি প্রকাশকের ৫০টি ফিড অনুসরণ করে — যার মধ্যে আছে বিবিসি, আল জাজিরা, দ্য নিউ ইয়র্ক টাইমস, দ্য গার্ডিয়ান, প্রথম আলো, ঢাকা ট্রিবিউন, দ্য ডেইলি স্টার, বিবিসি বাংলা ও রয়টার্স — এবং প্রতি ১৫ মিনিটে সেগুলো হালনাগাদ করে, আর লাইভ ব্লগ প্রতি মিনিটে হালনাগাদ হয়, তাই আপনি যে সংস্করণটি খুলছেন সেটিই সর্বশেষ সংবাদ।",
          "এই পোর্টাল একটি সংবাদ সংগ্রাহক ও পাঠক। এখানে যা দেখছেন তার বেশিরভাগই স্বাধীন প্রকাশক ও সংবাদ সংস্থার তৈরি শিরোনাম ও সারাংশ, যা প্রকাশকের নামসহ দেখানো হয় এবং পূর্ণ প্রতিবেদন পড়ার জন্য প্রকাশকের নিজস্ব ওয়েবসাইটে একটি লিঙ্ক দেওয়া থাকে। পোর্টালটি নিজের সংবাদ কক্ষের লেখা নিজস্ব মৌলিক নিবন্ধও প্রকাশ করে; সেগুলোকে মৌলিক নিবন্ধ হিসেবে চিহ্নিত করা হয়, তাই দুটোর পার্থক্য আপনি সবসময় বুঝতে পারবেন।",
          "দ্য বাংলাদেশ টাইমস কোনো ছাপা সংবাদপত্র নয়, এবং একই ধরনের নাম ব্যবহার করে এমন কোনো সংস্থার সঙ্গে এর কোনো সম্পর্ক নেই। এটি একটি অনলাইন-মাত্র পোর্টাল, একজন মানুষের চালানো, এবং এটি পড়া সম্পূর্ণ বিনামূল্যে।",
        ],
      },
      {
        heading: "আমাদের লক্ষ্য",
        paragraphs: [
          "আমাদের লক্ষ্য সহজ: যে কেউ, যেকোনো জায়গা থেকে, কয়েক মিনিটে, নিজের ভাষায়, কোনো ঝামেলা ছাড়াই বাংলাদেশ ও বিশ্বের সংবাদ জেনে নিতে পারবে। এর মানে হলো — প্রথম পাতায় সবচেয়ে গুরুত্বপূর্ণ সংবাদ আগে দেখাবে, শিরোনাম হবে সহজ ভাষায়, প্রতিটি সংবাদের সঙ্গে পরিষ্কার করে লেখা থাকবে কে এটি প্রতিবেদন করেছে, এবং সংবাদ ও পাঠকের মাঝে কোনো পেওয়াল থাকবে না।",
          "আমরা নিজেদেরকে তিনটি বিষয়ে মাপি: সংস্করণ কতটা নতুন, প্রতিটি সংবাদে কতটা পরিষ্কারভাবে বলা আছে কে এটি প্রতিবেদন করেছে, এবং সাধারণ ফোনে পাতাটি কত দ্রুত খোলে। এই তিনটির পথে যা বাধা দেয়, সেটাই ত্রুটি, এবং ত্রুটি পেলেই আমরা সঙ্গে সঙ্গে ঠিক করি।",
        ],
      },
      {
        heading: "কে এটি চালায়",
        paragraphs: [
          "দ্য বাংলাদেশ টাইমস প্রতিষ্ঠা করেছেন, তৈরি করেছেন এবং চালাচ্ছেন তাহসিনুল্লাহ রিয়াদ, যিনি এর প্রতিষ্ঠাতা ও সম্পাদক। তিনি একজন ফুল-স্ট্যাক ডেভেলপার (MERN — মঙ্গোডিবি, এক্সপ্রেস, রিঅ্যাক্ট, নোড.জেএস) এবং পোর্টালের প্রতিটি অংশ তিনি নিয়ন্ত্রণ করেন: সংবাদ কক্ষ, নকশা, প্রযুক্তি ও যোগাযোগের ইনবক্স।",
          "পোর্টালের পেছনে কোনো আলাদা সম্পাদকীয় বোর্ড, মূল কোম্পানি বা বাইরের বিনিয়োগকারী নেই। পোর্টাল কী প্রকাশ করবে, কেমন দেখাবে এবং পাঠকদের সঙ্গে কেমন আচরণ করবে — এসব সিদ্ধান্ত নেন এর প্রতিষ্ঠাতা ও সম্পাদক, এবং এ বিষয়ে যোগাযোগের মানুষও তিনিই। তাঁকে পাওয়া যাবে tahsinullahriyad@gmail.com ঠিকানায়, আর পোর্টালকে পাওয়া যাবে info@thebangladeshtimes.asf.run ঠিকানায়।",
        ],
      },
      {
        heading: "সংবাদ কীভাবে সংগ্রহ করা হয়",
        paragraphs: [
          "পোর্টালটি প্রতি ১৫ মিনিটে, স্বয়ংক্রিয়ভাবে, ২৪টি প্রকাশকের ৫০টি প্রকাশ্য সংবাদ ফিড (আরএসএস) পড়ে। কোনো প্রকাশক কোনো সংবাদ পোস্ট করলেই তার শিরোনাম, সারাংশ, ছবি ও প্রকাশের সময় পোর্টালের ক্যাশে চলে আসে, এবং সংবাদটি প্রথম পাতায়, লাইভ ব্লগে, নিজের বিভাগে ও অনুসন্ধানে দেখা যায়। কোনো সংবাদকে প্রকাশক যা করেছে তার চেয়ে বেশি গুরুত্বপূর্ণ দেখাতে হাতে কিছু যোগ করা হয় না, আর অর্থ বদলে দিতে সংবাদের সারাংশ থেকে কিছু বাদ দেওয়া হয় না।",
          "প্রতিটি সংগৃহীত সংবাদের সঙ্গে সেই প্রকাশকের নাম থাকে, যিনি এটি তৈরি করেছেন, এবং প্রতিটি সংগৃহীত সংবাদের সঙ্গে পূর্ণ প্রতিবেদন পড়ার জন্য প্রকাশকের নিজস্ব ওয়েবসাইটে একটি লিঙ্ক থাকে। দ্য বাংলাদেশ টাইমস সংস্থার লেখা হুবহু নকল করে নিজের বলে চালায় না। ছবি সেই প্রকাশকদের, যাঁরা সেগুলো দিয়েছেন, এবং প্রতিটি ছবির কৃতিত্ব তাঁদেরই দেওয়া হয়।",
          "পোর্টালের নিজস্ব মৌলিক নিবন্ধ আলাদা: সেগুলো দ্য বাংলাদেশ টাইমস সংবাদ কক্ষ নিজে লিখে ও প্রকাশ করে, সেগুলোতে সংবাদ কক্ষ ও প্রতিষ্ঠাতা ও সম্পাদক তাহসিনুল্লাহ রিয়াদের বাইলাইন থাকে, এবং সেগুলোতে অন্য কোনো প্রকাশকের নাম কোথাও থাকে না। এই পোর্টালে কোনো সংবাদের সঙ্গে কোনো প্রকাশকের নাম না থাকলে, সেটি আমাদের নিজের সংবাদ।",
        ],
      },
      {
        heading: "সংবাদ কত ঘন ঘন আসে",
        paragraphs: [
          "সংবাদ ফিড প্রতি ১৫ মিনিটে, স্বয়ংক্রিয়ভাবে, দিনরাত হালনাগাদ হয়। প্রতিটি হালনাগাদের জন্য কোনো অনুমোদন লাগে না, এবং ফিড নিজে থেকে বন্ধ হয় না: এটি কেবল তখনই থামে, যখন প্রতিষ্ঠাতা ও সম্পাদক ইচ্ছা করে প্রশাসন প্যানেল থেকে পোর্টালটিকে মেইনটেন্যান্স বা ফ্রিজ মোডে নেন, এবং পোর্টাল নরমাল মোডে ফিরলেই এটি স্বয়ংক্রিয়ভাবে আবার চালু হয়।",
          "লাইভ ব্লগ প্রতি মিনিটে হালনাগাদ হয় এবং শেষ ১২ ঘণ্টার সংবাদ দেখায়, নতুনটি আগে, প্রতিটি হালনাগাদের সঙ্গে সময় লেখা থাকে। প্রতিদিন সকাল ৭:০০টায় (ঢাকা সময়) গ্রাহকরা ইমেইলে দ্য মর্নিং ব্রিফিং পান: আগের দিনের সবচেয়ে বেশি পড়া সংবাদ, ঢাকা ও খুলনার আবহাওয়া, এবং দিনের নামাজের সময়।",
          "প্রথম পাতার নামাজের বারে ঢাকা ও খুলনার নামাজের সময় ঢাকা সময় ও ইউটিসি — দুভাবেই দেখানো হয়, বাংলাদেশজুড়ে ব্যবহৃত হানাফি পদ্ধতিতে হিসাব করা। বাজারের টিকারে বিনিময় হার ও সূচকের সংখ্যা তাদের প্রকাশিত উৎস থেকে দেখানো হয়।",
        ],
      },
      {
        heading: "এখানে আপনি যা করতে পারেন",
        paragraphs: [
          "প্রথম পাতা, লাইভ ব্লগ ও বিভাগগুলো পড়ুন — বিশ্ব, বাংলাদেশ, মতামত, ব্যবসা, প্রযুক্তি, খেলাধুলা, বিনোদন, স্বাস্থ্য, বিজ্ঞান ও বাংলা — আর্কাইভে খুঁজুন, পরে পড়ার জন্য সংবাদ সংরক্ষণ করুন, এবং কী পড়েছেন তা দেখে নিন। সংবাদে মন্তব্য করতে পারেন, প্রতিক্রিয়া জানাতে পারেন (লাইক, লাভ, কেয়ার বা অ্যাংরি), যেকোনো সংবাদ শেয়ার করতে পারেন, এবং ব্রেকিং নিউজের পুশ নোটিফিকেশন চালু করতে পারেন।",
          "পোর্টালটি দশটি ভাষায় পড়া যায়: ইংরেজি ডিফল্ট, আর বাংলা, হিন্দি, উর্দু, আরবি, স্প্যানিশ, ফরাসি, জার্মান, রুশ ও চীনা এক ট্যাপেই পাওয়া যায়। শিরোনাম ও সারাংশ আপনার পছন্দের ভাষায় অনুবাদ করা হয়। ইংরেজি মোডে কোনো বাংলা দেখানো হয় না। কোনো সংবাদ আপনার ভাষায় এখনো অনুবাদ না হয়ে থাকলে, সেটি লুকিয়ে না রেখে মূল ভাষায় দেখানো হয়, তাই ভাষা বদলালে সাইট কখনো ফাঁকা হয়ে যায় না।",
          "এখানে সংবাদ পড়তে কোনো অ্যাকাউন্ট লাগে না, আর পাঠকের অ্যাকাউন্ট তৈরি করার ব্যবস্থাও নেই। সংরক্ষণ, মন্তব্য ও সাবস্ক্রিপশন পাসওয়ার্ড ছাড়াই কাজ করে।",
        ],
      },
      {
        heading: "বিজ্ঞাপন",
        paragraphs: [
          "পোর্টালটি পড়া বিনামূল্যে, এবং এটি শুধু নিজের হাউস বিজ্ঞাপন দিয়েই চলে — অর্থাৎ পোর্টালের নিজের টিম নিজের প্রয়োজনে দেওয়া বিজ্ঞাপন। সাইটে কোনো বাইরের বিজ্ঞাপন নেটওয়ার্ক চালু নেই, বাইরের বিজ্ঞাপনদাতাদের কাছে কোনো বিজ্ঞাপনের জায়গা বিক্রি করা হয় না, এবং পোর্টালের কোনো বিজ্ঞাপনই বাইরের কোনো কোম্পানির দেওয়া পেইড বিজ্ঞাপন নয়।",
          "প্রতিটি হাউস বিজ্ঞাপনে বিজ্ঞাপন হিসেবে চিহ্ন দেওয়া থাকে, তাই সেটিকে সংবাদের সঙ্গে গুলিয়ে ফেলার সুযোগ নেই। বিজ্ঞাপন সংবাদ কক্ষের প্রকাশনায় কোনো পরিবর্তন আনে না, এবং কোনো পাতায় বিজ্ঞাপন থাকা মানে এই নয় যে পোর্টাল বিজ্ঞাপিত জিনিসটিকে সমর্থন করে।",
        ],
      },
      {
        heading: "সংশোধন ও যোগাযোগ",
        paragraphs: [
          "সংশোধন, সংবাদ টিপস ও প্রশ্ন — যোগাযোগ পাতার ফর্মে বা info@thebangladeshtimes.asf.run ইমেইলে স্বাগতম। পোর্টালের কোনো প্রকাশ্য টেলিফোন নম্বর বা অফিস ঠিকানা নেই; ফর্ম ও ইমেইল ঠিকানাই যোগাযোগের পথ।",
          "কোনো সংবাদের সারাংশে ভুল থাকলে, কোন সংবাদটি সেটি জানান এবং কী বদলানো উচিত বলুন, আর আমরা প্রকাশকের মূল প্রতিবেদনের সঙ্গে মিলিয়ে দেখব। প্রকাশক নিজের প্রতিবেদন সংশোধন করলে, ফিড হালনাগাদ হওয়ার সঙ্গে সঙ্গে পোর্টালের সারাংশও সংশোধিত সংস্করণ অনুসরণ করে। পোর্টালে কিছু আপনার অধিকার লঙ্ঘন করছে বলে মনে হলে, একই ঠিকানায় লিখুন এবং ঠিক কী জিনিস ও কেন তা বলুন; অপসারণের অনুরোধ প্রতিষ্ঠাতা ও সম্পাদক নিজে পড়েন।",
        ],
      },
      {
        heading: "নামটি",
        paragraphs: [
          "দ্য বাংলাদেশ টাইমস নামটি এই পোর্টালের। পোর্টালটি একটি স্বাধীন অনলাইন প্রকাশনা এবং একই ধরনের নাম ব্যবহার করে এমন অন্য কোনো প্রকাশনা, সংবাদপত্র বা ওয়েবসাইটের সঙ্গে এর কোনো সম্পর্ক নেই। দুটির মধ্যে কোনো বিভ্রান্তি হলে সেটি শুধু নামের মিল; প্রতিবেদন, নকশা ও টিম সম্পূর্ণ আলাদা।",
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
          "দ্য বাংলাদেশ টাইমস একটি স্বাধীন অনলাইন সংবাদ পোর্টাল, যেখানে ২৪টি প্রকাশকের দিনের প্রতিবেদন — বিবিসি, আল জাজিরা, দ্য নিউ ইয়র্ক টাইমস, দ্য গার্ডিয়ান, প্রথম আলো, ঢাকা ট্রিবিউন, দ্য ডেইলি স্টার, বিবিসি বাংলা ও রয়টার্সসহ — একটি প্রথম পাতায়, দশটি ভাষায়, প্রতি ১৫ মিনিটে হালনাগাদ হয়ে দেখা যায়। প্রতিটি শিরোনাম ও সারাংশ সেই প্রকাশকের, যিনি এটি তৈরি করেছেন, এবং প্রতিটি সংবাদের সঙ্গে প্রকাশকের নিজস্ব ওয়েবসাইটে পূর্ণ প্রতিবেদনের লিঙ্ক থাকে। পোর্টালটি নিজের মৌলিক নিবন্ধও প্রকাশ করে, যা নিজের বলে চিহ্নিত থাকে।",
        ],
      },
      {
        heading: "দ্য বাংলাদেশ টাইমস কে তৈরি করেছেন ও চালান?",
        paragraphs: [
          "তাহসিনুল্লাহ রিয়াদ, একজন ফুল-স্ট্যাক ডেভেলপার (MERN — মঙ্গোডিবি, এক্সপ্রেস, রিঅ্যাক্ট, নোড.জেএস)। তিনি পোর্টালের প্রতিষ্ঠাতা ও সম্পাদক: তিনি সাইটটি তৈরি করেছেন, তিনি সংবাদ কক্ষ চালান, এবং প্রতিটি অংশ তিনিই নিয়ন্ত্রণ করেন। তাঁকে পাওয়া যাবে tahsinullahriyad@gmail.com ঠিকানায়, আর পোর্টালকে পাওয়া যাবে info@thebangladeshtimes.asf.run ঠিকানায়। পোর্টালটি অন্য কোনো ব্যক্তি, কোম্পানি বা বিনিয়োগকারী চালায় না।",
        ],
      },
      {
        heading: "সংবাদ কত ঘন ঘন হালনাগাদ হয়?",
        paragraphs: [
          "সংবাদ ফিড প্রতি ১৫ মিনিটে, স্বয়ংক্রিয়ভাবে হালনাগাদ হয় — প্রতিটি হালনাগাদের জন্য কোনো অনুমোদন লাগে না, এবং ফিড নিজে থেকে বন্ধ হয় না। লাইভ ব্লগ প্রতি মিনিটে হালনাগাদ হয়। দ্য মর্নিং ব্রিফিং ইমেইল প্রতিদিন সকাল ৭:০০টায় (ঢাকা সময়) পাঠানো হয়। ফিড কেবল তখনই থামে, যখন প্রতিষ্ঠাতা ও সম্পাদক ইচ্ছা করে পোর্টালটিকে মেইনটেন্যান্স বা ফ্রিজ মোডে নেন, এবং পোর্টাল নরমাল মোডে ফিরলেই এটি স্বয়ংক্রিয়ভাবে আবার চালু হয়।",
        ],
      },
      {
        heading: "আমি কোন কোন ভাষায় পড়তে পারি?",
        paragraphs: [
          "দশটি ভাষায়: ইংরেজি, বাংলা, হিন্দি, উর্দু, আরবি, স্প্যানিশ, ফরাসি, জার্মান, রুশ ও চীনা। শিরোনাম ও সারাংশ আপনার পছন্দের ভাষায় অনুবাদ করা হয়; ইংরেজি মোডে কোনো বাংলা দেখানো হয় না। কোনো সংবাদ আপনার ভাষায় এখনো অনুবাদ না হয়ে থাকলে, সেটি মূল ভাষায় দেখানো হয়, লুকিয়ে রাখা হয় না।",
        ],
      },
      {
        heading: "দ্য মর্নিং ব্রিফিংয়ে কীভাবে সাবস্ক্রাইব করব?",
        paragraphs: [
          "প্রথম পাতার নিউজলেটার বাক্সে আপনার ইমেইল ঠিকানা দিন, আর শুধু কিছু বিষয় চাইলে বিষয়গুলো বেছে নিন। দ্য মর্নিং ব্রিফিং প্রতিদিন সকাল ৭:০০টায় (ঢাকা সময়) আসে — সবচেয়ে বেশি পড়া সংবাদ, ঢাকা ও খুলনার আবহাওয়া, এবং দিনের নামাজের সময়সহ। একই বাক্স থেকে যেকোনো সময় আনসাবস্ক্রাইব করতে পারবেন, এবং আপনার ঠিকানাটি তখন সরিয়ে দেওয়া হয়। ব্রিফিংটি info@thebangladeshtimes.asf.run থেকে পাঠানো হয়।",
        ],
      },
      {
        heading: "দ্য বাংলাদেশ টাইমস পড়া কি বিনামূল্যে?",
        paragraphs: [
          "হ্যাঁ। পোর্টাল পড়া বিনামূল্যে, কোনো পেওয়াল নেই, এবং সংবাদ পড়তে কোনো পাঠক অ্যাকাউন্ট বা পাসওয়ার্ড লাগে না। পোর্টালটি শুধু নিজের হাউস বিজ্ঞাপন দিয়েই চলে, এবং কোনো বাইরের বিজ্ঞাপন নেটওয়ার্ক চালু নেই।",
        ],
      },
      {
        heading: "পোর্টাল কি নিজে সংবাদ লেখে?",
        paragraphs: [
          "বেশিরভাগ ক্ষেত্রে এটি প্রকাশকদের কাছ থেকে শিরোনাম ও সারাংশ সংগ্রহ করে, কৃতিত্ব ও উৎসের লিঙ্কসহ। পোর্টাল নিজে যেসব নিবন্ধ লিখে ও প্রকাশ করে, সেগুলো নিজের মৌলিক নিবন্ধ হিসেবে চিহ্নিত থাকে এবং সেগুলোতে দ্য বাংলাদেশ টাইমস সংবাদ কক্ষ ও প্রতিষ্ঠাতা ও সম্পাদক তাহসিনুল্লাহ রিয়াদের বাইলাইন থাকে। একটি মৌলিক নিবন্ধে অন্য কোনো প্রকাশকের নাম কোথাও থাকে না।",
        ],
      },
      {
        heading: "সংবাদগুলো কোথা থেকে আসে?",
        paragraphs: [
          "২৪টি প্রকাশকের ৫০টি প্রকাশ্য সংবাদ ফিড (আরএসএস) থেকে, যার মধ্যে আছে বিবিসি, আল জাজিরা, দ্য নিউ ইয়র্ক টাইমস, দ্য গার্ডিয়ান, প্রথম আলো, ঢাকা ট্রিবিউন, দ্য ডেইলি স্টার, বিবিসি বাংলা ও রয়টার্স। প্রতিটি সংবাদের সঙ্গে সেই প্রকাশকের নাম থাকে, যিনি এটি তৈরি করেছেন, এবং প্রকাশকের নিজস্ব ওয়েবসাইটে পূর্ণ প্রতিবেদনের লিঙ্ক থাকে।",
        ],
      },
      {
        heading: "পূর্ণ সংবাদ কীভাবে পড়ব?",
        paragraphs: [
          "রিডারে সংবাদটি খুলুন। রিডারে প্রকাশকের ফিড থেকে পাওয়া পূর্ণ লেখা দেখা যায়, প্রকাশকের নামসহ এবং উৎসে পূর্ণ প্রতিবেদন পড়ার লিঙ্কসহ। সম্পূর্ণ ও নির্ভরযোগ্য বিবরণের জন্য সবসময় সেই লিঙ্ক ধরে প্রকাশকের নিজস্ব ওয়েবসাইটে যান। প্রতিটি সংবাদের নিজস্ব শেয়ার করার মতো লিঙ্কও আছে, যা তার শিরোনাম দিয়ে তৈরি, তাই আপনি সেটি সরাসরি কাউকে পাঠাতে পারেন।",
        ],
      },
      {
        heading: "আমি কি সংবাদ সংরক্ষণ বা শেয়ার করতে পারি?",
        paragraphs: [
          "হ্যাঁ। প্রতিটি সংবাদ পরে পড়ার জন্য সংরক্ষণ করা যায়, রিডার থেকে শেয়ার করা যায়, এবং সংরক্ষিত পাতা থেকে আবার খোলা যায়। সংবাদে মন্তব্য করতে পারেন এবং লাইক, লাভ, কেয়ার বা অ্যাংরি প্রতিক্রিয়া জানাতে পারেন। সংবাদ শেয়ার করলে তার নিজস্ব লিঙ্ক পাঠানো হয়, যা তার শিরোনাম দিয়ে তৈরি।",
        ],
      },
      {
        heading: "মন্তব্যের নিয়ম কী?",
        paragraphs: [
          "আইনসম্মত ও ভদ্রভাবে লিখুন। গালাগালি, হুমকি, ঘৃণা, স্প্যাম বা আইনবিরোধী কিছু পোস্ট করবেন না, এবং অন্য কারো পরিচয়ে লিখবেন না। মন্তব্য মডারেশন করা হয়: নিয়ম ভাঙা মন্তব্য লুকানো বা সরানো হতে পারে। আপনার মন্তব্যে আপনি যে নাম দেন সেটি দেখা যায়; আপনার ইমেইল ঠিকানা, যদি দেন, তা অন্য পাঠকদের কাছে কখনো দেখানো হয় না।",
        ],
      },
      {
        heading: "ভুল জানাব বা সংশোধন চাইব কীভাবে?",
        paragraphs: [
          "info@thebangladeshtimes.asf.run ঠিকানায় লিখুন বা যোগাযোগ পাতার ফর্ম ব্যবহার করুন। সংবাদটির নাম বলুন, কী ভুল তা বলুন, এবং কী হওয়া উচিত তা বলুন। আমরা প্রকাশকের মূল প্রতিবেদনের সঙ্গে মিলিয়ে দেখি, এবং প্রকাশক নিজের প্রতিবেদন সংশোধন করলে, ফিড হালনাগাদ হওয়ার সঙ্গে সঙ্গে পোর্টালের সারাংশও সংশোধিত সংস্করণ অনুসরণ করে।",
        ],
      },
      {
        heading: "আমি কি পোর্টালের সংবাদ আবার প্রকাশ করতে পারি?",
        paragraphs: [
          "সংবাদের লিঙ্ক অবাধে শেয়ার করতে পারেন। সংবাদের লেখা আবার প্রকাশ করা আলাদা বিষয়: শিরোনাম, সারাংশ ও ছবি সেই প্রকাশকদের, যাঁরা সেগুলো তৈরি করেছেন, এবং সেগুলো আবার প্রকাশ করতে সেই প্রকাশকের নিজের অনুমতি লাগে। দ্য বাংলাদেশ টাইমসের নিজের মৌলিক নিবন্ধ দ্য বাংলাদেশ টাইমসের; সেগুলো আবার প্রকাশের আগে আমাদের কাছে জিজ্ঞাসা করুন, এবং সবসময় পোর্টালের কৃতিত্ব দিন ও লিঙ্ক দিন।",
        ],
      },
      {
        heading: "পোর্টালে কি বিজ্ঞাপন আছে?",
        paragraphs: [
          "শুধু পোর্টালের নিজের হাউস বিজ্ঞাপন, যা নিজের টিম দেয় এবং বিজ্ঞাপন হিসেবে চিহ্নিত থাকে। কোনো বাইরের বিজ্ঞাপন নেটওয়ার্ক চালু নেই, বাইরের বিজ্ঞাপনদাতাদের কাছে কোনো বিজ্ঞাপনের জায়গা বিক্রি করা হয় না, এবং বিজ্ঞাপন থাকা মানে এই নয় যে পোর্টাল বিজ্ঞাপিত জিনিসটিকে সমর্থন করে।",
        ],
      },
      {
        heading: "পুশ নোটিফিকেশন কীভাবে কাজ করে?",
        paragraphs: [
          "আপনি অনুমতি দিলে, পোর্টাল আপনার ডিভাইসে ব্রেকিং নিউজের নোটিফিকেশন পাঠাতে পারে। ফুটারের সুইচ থেকে বা আপনার ব্রাউজারের সাইট সেটিংস থেকে যেকোনো সময় বন্ধ করতে পারবেন। নোটিফিকেশন অনুমতি দিলে কোনো অ্যাকাউন্ট তৈরি হয় না এবং আপনার নাম বা ইমেইল ঠিকানা চাওয়া হয় না।",
        ],
      },
      {
        heading: "অন্য ভাষা বেছে নিলেও সংবাদ ইংরেজিতে কেন দেখা যায়?",
        paragraphs: [
          "কারণ সেই সংবাদটি আপনার ভাষায় এখনো অনুবাদ হয়নি। অনুবাদ ছোট ছোট ব্যাচে করা হয়, নতুন সংবাদ আগে, তাই একটি নতুন সংবাদ কিছুক্ষণ মূল ভাষায় দেখা যেতে পারে। এটি লুকিয়ে না রেখে দেখানো হয়, যাতে পাতা কখনো ফাঁকা না থাকে। মূল লেখাই সবসময় অনুবাদের চেয়ে সঠিক।",
        ],
      },
      {
        heading: "পুরনো সংবাদ খুঁজে পাচ্ছি না কেন?",
        paragraphs: [
          "পোর্টাল তার ফিডগুলো যা দেখায় সেই সংবাদগুলো রাখে, নতুনটি আগে, এবং আর্কাইভে তারিখ ও শব্দ দিয়ে খোঁজা যায়। ফিড শুধু সাম্প্রতিক সংবাদগুলোই দেখায়, তাই ফিডের সময়সীমার চেয়ে পুরনো সংবাদ আর তালিকায় নাও থাকতে পারে। আর্কাইভ পাতা ও অনুসন্ধান বাক্স ব্যবহার করুন; কোনো সংবাদ প্রকাশক সরিয়ে নিলে বা পোর্টাল লুকিয়ে রাখলে সেটি দেখা যাবে না।",
        ],
      },
      {
        heading: "লাইভ ব্লগ কী?",
        paragraphs: [
          "লাইভ ব্লগ হলো সংস্থাগুলো থেকে আসা নতুন সংবাদের সময়-চিহ্নিত ধারাবাহিক তালিকা, যা শেষ ১২ ঘণ্টা জুড়ে থাকে এবং খোলা থাকলে প্রতি মিনিটে হালনাগাদ হয়। এটি কোনো চলমান সংবাদ অনুসরণের সবচেয়ে দ্রুত উপায়: প্রতিটি হালনাগাদের সঙ্গে কখন এসেছে তার সময় ও কোন প্রকাশক প্রতিবেদন করেছে তা লেখা থাকে।",
        ],
      },
      {
        heading: "প্রথম পাতায় নামাজের সময়, আবহাওয়া ও বাজার কী?",
        paragraphs: [
          "নামাজের বারে ঢাকা ও খুলনার নামাজের সময় ঢাকা সময় ও ইউটিসি — দুভাবেই দেখানো হয়, বাংলাদেশজুড়ে ব্যবহৃত হানাফি পদ্ধতিতে, আল-আধান সেবা থেকে হিসাব করা। আবহাওয়া ঢাকা ও খুলনার। বাজারের টিকারে বিনিময় হার ও সূচকের সংখ্যা তাদের প্রকাশিত উৎস থেকে দেখানো হয়। এই তিনটিই সাধারণ তথ্য, পরামর্শ নয়, এবং এগুলো দেরিতে আসতে পারে বা সরকারি স্থানীয় ঘোষণা থেকে কিছুটা আলাদা হতে পারে।",
        ],
      },
      {
        heading: "পোর্টালের সঙ্গে যোগাযোগ করব কীভাবে, এবং আমার বার্তার কী হয়?",
        paragraphs: [
          "info@thebangladeshtimes.asf.run ঠিকানায় লিখুন বা যোগাযোগ পাতার ফর্ম ব্যবহার করুন। আপনার বার্তা পোর্টাল সংরক্ষণ করে এবং টিম তা পড়ে; উত্তর প্রয়োজন হলে, আপনি যে ইমেইল ঠিকানা দিয়েছেন সেখানে আমরা উত্তর লিখি। আপনার যোগাযোগের তথ্য কখনো মার্কেটিংয়ে ব্যবহার করা হয় না। কোনো প্রকাশ্য টেলিফোন নম্বর বা অফিস ঠিকানা নেই; ফর্ম ও ইমেইল ঠিকানাই যোগাযোগের পথ।",
        ],
      },
    ],
  },
  privacy: {
    updated: "সর্বশেষ হালনাগাদ: ৫ ডিসেম্বর ২০২৬",
    sections: [
      {
        heading: "আমরা কে, এবং এই নীতি কী নিয়ে",
        paragraphs: [
          "দ্য বাংলাদেশ টাইমস একটি স্বাধীন অনলাইন সংবাদ পোর্টাল, যা প্রতিষ্ঠা করেছেন ও চালাচ্ছেন তাহসিনুল্লাহ রিয়াদ, যিনি এর প্রতিষ্ঠাতা ও সম্পাদক। এই নীতিতে বর্ণিত তথ্যের ডেটা কন্ট্রোলার পোর্টালটিই: কী সংগ্রহ করা হয়, কেন, এবং কতদিন রাখা হয় — তা পোর্টালই ঠিক করে।",
          "এই নীতি thebangladeshtimes.asf.run-এর সবকিছু জুড়ে প্রযোজ্য: সংবাদ পড়া, সংবাদ সংরক্ষণ, মন্তব্য করা, প্রতিক্রিয়া জানানো, দ্য মর্নিং ব্রিফিংয়ে সাবস্ক্রাইব করা, যোগাযোগ ফর্মে লেখা, এবং পুশ নোটিফিকেশন অনুমতি দেওয়া। এটি সেই প্রকাশকদের নিজস্ব ওয়েবসাইট জুড়ে প্রযোজ্য নয়, যেখানে সংবাদের লিঙ্ক যায়; সেই সাইটগুলোর নিজস্ব গোপনীয়তা নীতি আছে, এবং সেগুলো সেখানে পড়ুন।",
          "এই নীতিতে কিছু বদলালে, পরিবর্তন এখানে তারিখসহ লেখা হয় এবং সেই তারিখ থেকে কার্যকর হয়। এই পাতার উপরের তারিখটি বর্তমান সংস্করণের তারিখ।",
        ],
      },
      {
        heading: "সংবাদ পড়া",
        paragraphs: [
          "এখানে সংবাদ পড়তে কোনো অ্যাকাউন্ট, নাম বা ইমেইল ঠিকানা লাগে না, এবং পড়ার সময় এগুলোর কোনোটিই চাওয়া হয় না। আপনার ভাষার পছন্দ ও আলো বা অন্ধকার থিম আপনার নিজের ব্রাউজারে মনে রাখা হয়, ব্যক্তিগত তথ্য হিসেবে আমাদের কাছে পাঠানো হয় না।",
          "আমাদের হোস্টিং সরবরাহকারী সেই সাধারণ প্রযুক্তিগত তথ্য রেকর্ড করে, যা প্রতিটি ওয়েব সার্ভারই রেকর্ড করে — কোন পাতা চাওয়া হয়েছে, কখন চাওয়া হয়েছে এবং সেবাটি চালানো ও সুরক্ষিত রাখতে প্রয়োজনীয় প্রযুক্তিগত বিবরণ — যাতে সাইটটি চলতে পারে, অপব্যবহার থামানো যায়, এবং ব্যর্থতার পর সাইটটি ফিরিয়ে আনা যায়। সেই প্রযুক্তিগত তথ্য দিয়ে আলাদা পাঠককে শনাক্ত করা হয় না, এবং আপনার সম্পর্কে অন্য কোনো রেকর্ডের সঙ্গে সেটি মেলানো হয় না।",
        ],
      },
      {
        heading: "দ্য মর্নিং ব্রিফিং নিউজলেটার",
        paragraphs: [
          "আপনি দ্য মর্নিং ব্রিফিংয়ে সাবস্ক্রাইব করলে, আমরা আপনার দেওয়া ইমেইল ঠিকানা, আপনার বেছে নেওয়া বিষয়গুলো, এবং আপনি কবে সাবস্ক্রাইব করেছেন সেই তারিখ সংরক্ষণ করি। ব্রিফিং পাঠাতে এটুকুই দরকার, এবং এটুকুই আমরা ব্যবহার করি। ব্রিফিংটি প্রতিদিন সকাল ৭:০০টায় (ঢাকা সময়) info@thebangladeshtimes.asf.run থেকে পাঠানো হয়, এবং এটি পাঠানোর জন্য আমরা যে সেবা ব্যবহার করি তা হলো Resend, যাকে শুধু ঠিকানা ও পাঠানোর বার্তাটি দেওয়া হয়।",
          "আপনার ঠিকানা কখনো বিক্রি করা হয় না, কখনো বিজ্ঞাপনদাতাদের সঙ্গে ভাগ করা হয় না, এবং অন্য কোনো ইমেইলের জন্য ব্যবহার করা হয় না। আপনি প্রথম পাতার বাক্স থেকে আনসাবস্ক্রাইব না করা পর্যন্ত এটি তালিকায় থাকে, তারপর এটি সরিয়ে দেওয়া হয়। ভুল করে সাবস্ক্রাইব করে থাকলে, info@thebangladeshtimes.asf.run ঠিকানায় লিখুন, আমরা সরিয়ে দেব।",
        ],
      },
      {
        heading: "মন্তব্য ও প্রতিক্রিয়া",
        paragraphs: [
          "আপনি কোনো সংবাদে মন্তব্য করলে, আমরা আপনার দেওয়া নাম ও মন্তব্যের কথা সংরক্ষণ করি, যাতে মন্তব্যটি সংবাদের নিচে দেখানো যায়। আপনার ইমেইল ঠিকানা ঐচ্ছিক; দিলে সেটি মন্তব্যের সঙ্গে সংরক্ষণ করা হয়, যাতে আপনার নিজের মন্তব্য শনাক্ত করা যায় এবং প্রয়োজনে আপনার সঙ্গে যোগাযোগ করা যায়, কিন্তু সেটি অন্য পাঠকদের কাছে কখনো দেখানো হয় না। পোর্টালের প্রশাসকদের অনুমোদিত ইমেইল ঠিকানা দিয়ে করা মন্তব্যে একটি যাচাই চিহ্ন ও মালিকের প্রোফাইল ছবি দেখানো হয়। শুধু অনুমোদিত ঠিকানাগুলোই — যেমন প্রতিষ্ঠাতার ঠিকানা — এই চিহ্ন পায়; অন্য কোনো ইমেইলে চিহ্ন বা প্রোফাইল ছবি দেখানো হয় না।",
          "আপনার নাম ও মন্তব্য প্রকাশ্য: সংবাদটি খুললে যে কেউ সেগুলো পড়তে পারে। মন্তব্যে ঠিকানা, ফোন নম্বর, পাসওয়ার্ড বা এমন কিছু লিখবেন না, যা আপনি জনসমক্ষে দেখাতে চান না। নিয়ম ভাঙা মন্তব্য মডারেটর লুকিয়ে রাখতে বা সরিয়ে দিতে পারেন। নিজের মন্তব্য সরাতে চাইলে, info@thebangladeshtimes.asf.run ঠিকানায় লিখুন এবং সংবাদটি ও আপনার ব্যবহৃত নামটি জানান।",
          "প্রতিক্রিয়া — লাইক, লাভ, কেয়ার ও অ্যাংরি — শুধু গণনা করা হয়। কে প্রতিক্রিয়া জানিয়েছে তার কোনো তালিকা দেখানোর জন্য রাখা হয় না, এবং কোনো প্রতিক্রিয়া সাইটের কোথাও আপনার নামের সঙ্গে যুক্ত করা হয় না।",
        ],
      },
      {
        heading: "সংরক্ষিত সংবাদ ও পড়ার ইতিহাস",
        paragraphs: [
          "আপনি কোনো সংবাদ সংরক্ষণ করলে, আমরা সেই তথ্য সংরক্ষণ করি যে সংবাদটি সংরক্ষণ করা হয়েছে, যাতে সেটি আপনার সংরক্ষিত পাতায় দেখা যায়। আপনি কোনো সংবাদ খুললে, আমরা সেই তথ্য সংরক্ষণ করি যে সেটি পড়া হয়েছে, যাতে সম্প্রতি পড়া তালিকা ও সবচেয়ে বেশি পড়া র‍্যাঙ্কিং কাজ করতে পারে। এই রেকর্ডগুলো আপনার ব্রাউজারের সঙ্গে যুক্ত, নামের অ্যাকাউন্টের সঙ্গে নয়, কারণ পোর্টালে পাঠকের কোনো অ্যাকাউন্ট নেই।",
          "সংরক্ষিত পাতা ও সম্প্রতি পড়া পাতা থেকে যেকোনো সময় আপনার সংরক্ষিত সংবাদ ও পড়ার ইতিহাস মুছে ফেলতে পারেন। মুছে ফেললে রেকর্ডগুলো পোর্টাল থেকে সরিয়ে দেওয়া হয়।",
        ],
      },
      {
        heading: "পুশ নোটিফিকেশন",
        paragraphs: [
          "আপনি ব্রেকিং নিউজের নোটিফিকেশন অনুমতি দিলে, আপনার ব্রাউজার একটি পুশ সাবস্ক্রিপশন তৈরি করে — একটি ডিভাইস ঠিকানা ও এক জোড়া এনক্রিপশন কী — এবং পোর্টাল সেই সাবস্ক্রিপশন সংরক্ষণ করে, যাতে সেই ডিভাইসেই নোটিফিকেশন পাঠানো যায়, অন্য কোথাও নয়। কোনো নাম ও ইমেইল ঠিকানা চাওয়া হয় না, এবং সাবস্ক্রিপশনের সঙ্গে কোনো নাম বা ইমেইল ঠিকানা সংরক্ষণ করা হয় না।",
          "ফুটারের সুইচ থেকে বা আপনার ব্রাউজারের সাইট সেটিংস থেকে নোটিফিকেশন বন্ধ করলে, সাবস্ক্রিপশনটি পোর্টাল থেকে সরিয়ে দেওয়া হয়। অনুমতি না দেওয়া কোনো ডিভাইসে কখনো নোটিফিকেশন পাঠানো হয় না।",
        ],
      },
      {
        heading: "যোগাযোগের বার্তা",
        paragraphs: [
          "আপনি যোগাযোগ ফর্মে লিখলে, আমরা আপনার দেওয়া নাম, ইমেইল ঠিকানা, বিষয় ও বার্তা সংরক্ষণ করি, যাতে আপনার বার্তা পড়া ও উত্তর দেওয়া যায়। আপনার যোগাযোগের তথ্য শুধু আপনাকে উত্তর দিতেই ব্যবহার করা হয়; কখনো মার্কেটিংয়ে ব্যবহার করা হয় না, এবং কখনো বিজ্ঞাপনদাতাদের সঙ্গে ভাগ করা হয় না। আপনি সরাসরি info@thebangladeshtimes.asf.run ঠিকানায় লিখলেও, আপনার ইমেইলের বিষয়বস্তুর ক্ষেত্রে একই নিয়ম প্রযোজ্য।",
        ],
      },
      {
        heading: "কুকি ও একই ধরনের প্রযুক্তি",
        paragraphs: [
          "পোর্টাল কোনো বিজ্ঞাপন কুকি ও কোনো বাইরের ট্র্যাকিং কুকি সেট করে না। সাইটে আপনার করা পছন্দগুলো — আপনার ভাষা ও থিম — আপনার নিজের ব্রাউজারের লোকাল স্টোরেজে মনে রাখা হয়, কুকিতে নয়, এবং সেগুলো কখনো আপনার ডিভাইস ছাড়ে না।",
          "পোর্টাল প্রতিটি পাতায় গুগলের সার্ভার থেকে গুগল ট্যাগ ম্যানেজার (কনটেইনার GTM-K4LH4MZH) লোড করে। এটি লোড হলে গুগল সেই অনুরোধের প্রযুক্তিগত তথ্য পায় — আপনার আইপি ঠিকানা, ব্রাউজার ও ডিভাইসের বিবরণ, আপনি যে পাতাটি খুলেছেন এবং সময় — এবং গুগল সেটি দিয়ে কী করে তা গুগলের নিজের গোপনীয়তা নীতি ঠিক করে। ট্যাগ ম্যানেজার নিজে কোনো বিজ্ঞাপন কুকি সেট করে না এবং আপনার নাম বা ইমেইল ঠিকানা সংগ্রহ করে না, এবং কনটেইনারে কোনো গুগল অ্যানালিটিক্স প্রপার্টি বা বিজ্ঞাপন ট্যাগ কনফিগার করা নেই: পোর্টালের নিজের সেটিংসে কোনো গুগল অ্যানালিটিক্স মেজারমেন্ট আইডি নেই। কখনো ট্যাগ ম্যানেজারে কোনো ট্যাগ যোগ করা হলে, তা ব্যবহারের আগেই এই নীতি হালনাগাদ করা হবে। আপনার ব্রাউজারে googletagmanager.com ব্লক করে বা কনটেন্ট ব্লকার দিয়ে ট্যাগ ম্যানেজার সম্পূর্ণ বন্ধ করা যায়; এটি বন্ধ থাকলেও সংবাদ পড়া যায়। প্রকাশকদের নিজস্ব সার্ভার থেকে আসা ছবিগুলো সেই প্রকাশকদের নিজস্ব কুকি নিয়ম অনুসরণ করে। সম্পূর্ণ তালিকা কুকি নীতি পাতায় দেখুন।",
        ],
      },
      {
        heading: "আপনার তথ্য আর কে দেখে",
        paragraphs: [
          "পোর্টালের বাইরে কেউ আপনার তথ্য দেখে না, শুধু পোর্টাল চালাতে প্রয়োজনীয় সেবা সরবরাহকারীরা ছাড়া: ওয়েবসাইটটি পরিবেশনকারী হোস্ট (Vercel), সংবাদ, সাবস্ক্রিপশন ও মন্তব্য সংরক্ষণকারী ডেটাবেস (Turso), দ্য মর্নিং ব্রিফিং পাঠানো ইমেইল সেবা (Resend), এবং গুগল ট্যাগ ম্যানেজার (কনটেইনার GTM-K4LH4MZH), যা আপনার ব্রাউজার গুগলের সার্ভার থেকে সরাসরি লোড করে — গুগল আপনার আইপি ঠিকানা, ব্রাউজার ও ডিভাইসের বিবরণ এবং আপনি যে পাতাগুলো খুলেছেন তা পায়, যেমনটা কুকি বিভাগে লেখা আছে। এদের প্রত্যেককে শুধু তার নিজের কাজের জন্য প্রয়োজনীয় তথ্যটুকুই দেওয়া হয় — হোস্ট প্রযুক্তিগত অনুরোধটি দেখে, ডেটাবেস পোর্টালের রেকর্ডগুলো রাখে, ইমেইল সেবা ঠিকানা ও পাঠানোর বার্তাটি পায়, এবং গুগল ট্যাগ ম্যানেজারের পাতা-লোডের অনুরোধটি পায়।",
          "আপনার তথ্য কখনো বিক্রি করা হয় না, ভাড়া দেওয়া হয় না এবং বিজ্ঞাপনদাতাদের দেওয়া হয় না। আপনার প্রোফাইল তৈরি করতে অন্য কোনো সেবার তথ্যের সঙ্গে এটি মেলানো হয় না। আইন চাইলে, অথবা পোর্টাল, এর পাঠক বা জনসাধারণকে ক্ষতি থেকে রক্ষা করতে প্রয়োজন হলে ছাড়া, অন্য কাউকে এটি দেওয়া হয় না।",
        ],
      },
      {
        heading: "তথ্য কতদিন রাখা হয়",
        paragraphs: [
          "নিউজলেটারের ঠিকানা আপনি আনসাবস্ক্রাইব না করা পর্যন্ত রাখা হয়। যোগাযোগের বার্তা উত্তর দিতে ও চিঠিপত্রের রেকর্ড রাখতে যতদিন প্রয়োজন ততদিন রাখা হয়। মন্তব্য মডারেটর সরিয়ে দিলে বা আপনার অনুরোধে সরানো না পর্যন্ত প্রকাশিত থাকে। সংরক্ষিত সংবাদ ও পড়ার ইতিহাস আপনি মুছে না ফেলা পর্যন্ত রাখা হয়। পুশ সাবস্ক্রিপশন আপনি নোটিফিকেশন বন্ধ না করা পর্যন্ত রাখা হয়। প্রযুক্তিগত লগ সেবাটি চালাতে ও সুরক্ষিত রাখতে যতদিন প্রয়োজন ততদিনই রাখা হয়।",
        ],
      },
      {
        heading: "আপনার অধিকার",
        paragraphs: [
          "আপনি যেকোনো সময় পোর্টালের কাছে আপনার সম্পর্কে রাখা ব্যক্তিগত তথ্যের একটি কপি চাইতে পারেন, সেটি সংশোধন করতে বলতে পারেন, বা মুছে ফেলতে বলতে পারেন — এবং এর ব্যবহারে আপত্তি জানাতে পারেন। info@thebangladeshtimes.asf.run ঠিকানায় লিখুন, কী চাইছেন তা বলুন, এবং রেকর্ডটি খুঁজে পেতে যথেষ্ট তথ্য দিন (যেমন যে ইমেইল ঠিকানা দিয়ে সাবস্ক্রাইব করেছেন, বা মন্তব্যের নাম ও সংবাদটি)। আমরা সেই একই ঠিকানা থেকে উত্তর দেব। পোর্টাল আপনার তথ্য ভুলভাবে ব্যবহার করেছে বলে মনে হলে, আপনি যেখানে থাকেন সেখানকার তথ্য সুরক্ষা সংক্রান্ত কর্তৃপক্ষের কাছেও বিষয়টি তুলতে পারেন।",
        ],
      },
    ],
  },
  terms: {
    updated: "সর্বশেষ হালনাগাদ: ৫ ডিসেম্বর ২০২৬",
    sections: [
      {
        heading: "এই শর্তাবলি মেনে নেওয়া",
        paragraphs: [
          "দ্য বাংলাদেশ টাইমস খুলে ও ব্যবহার করে — সংবাদ পড়ে, সংবাদ সংরক্ষণ করে, মন্তব্য করে, দ্য মর্নিং ব্রিফিংয়ে সাবস্ক্রাইব করে বা যোগাযোগ ফর্মে লিখে — আপনি এই শর্তাবলিতে সম্মত হচ্ছেন। আপনি সম্মত না হলে, অনুগ্রহ করে পোর্টালটি ব্যবহার করবেন না। এই শর্তাবলি thebangladeshtimes.asf.run-এর সবকিছুতে প্রযোজ্য।",
          "এই শর্তাবলি সময়ে সময়ে বদলাতে পারে। বদলালে, নতুন সংস্করণ এই পাতার উপরে তারিখসহ দেওয়া হয়, এবং সেই তারিখের পর পোর্টাল ব্যবহার চালিয়ে যাওয়া মানেই নতুন শর্তাবলি মেনে নেওয়া।",
        ],
      },
      {
        heading: "সেবাটি",
        paragraphs: [
          "দ্য বাংলাদেশ টাইমস একটি বিনামূল্যের অনলাইন সংবাদ পোর্টাল। এখানে কোনো পেওয়াল নেই, কোনো সাবস্ক্রিপশন ফি নেই, এবং কোনো পাঠক অ্যাকাউন্ট নেই। পোর্টালটি যেমন আছে তেমনই দেওয়া হয়, এবং আমরা এর যেকোনো অংশ — একটি বিভাগ, একটি বৈশিষ্ট্য, বা পুরো সেবা — যেকোনো সময়, বিজ্ঞপ্তি ছাড়াই, বদলাতে, থামাতে বা শেষ করতে পারি, যেমন ত্রুটি ঠিক করতে, সাইটটি সুরক্ষিত রাখতে, বা পোর্টাল যে সেবার ওপর নির্ভর করে সেটি বন্ধ হয়ে গেলে।",
          "সংবাদ ফিড প্রতি ১৫ মিনিটে স্বয়ংক্রিয়ভাবে হালনাগাদ হয়। আমরা প্রতিশ্রুতি দিই না যে প্রতিটি ফিড প্রতিবার হালনাগাদ হবে, সাইট কখনো বন্ধ থাকবে না, বা কোনো নির্দিষ্ট সংবাদ নির্দিষ্ট সময়ে পাওয়া যাবে। লাইভ ব্লগ খোলা থাকলে প্রতি মিনিটে হালনাগাদ হয়, এবং দ্য মর্নিং ব্রিফিং প্রতিদিন সকাল ৭:০০টায় (ঢাকা সময়) পাঠানো হয়।",
        ],
      },
      {
        heading: "কী কার",
        paragraphs: [
          "সংগৃহীত সংবাদের শিরোনাম, সারাংশ, ছবি ও ভিডিও সেই প্রকাশকদের, যাঁরা সেগুলো তৈরি করেছেন, এবং সেগুলো তাঁদের সম্পত্তিই থাকে। দ্য বাংলাদেশ টাইমস নামটি, পোর্টালের নকশা এবং পোর্টালের নিজের মৌলিক নিবন্ধ দ্য বাংলাদেশ টাইমসের।",
          "এই পাতার কোনো কিছুই আপনার কাছে কোনো মালিকানা হস্তান্তর করে না। কোনো সংবাদ পড়া আপনাকে সেই সংবাদের কোনো অধিকার দেয় না, এবং কোনো ছবি কপি করা আপনাকে সেই ছবির কোনো অধিকার দেয় না।",
        ],
      },
      {
        heading: "আপনি যা করতে পারেন",
        paragraphs: [
          "আপনি পোর্টালটি পড়তে পারেন, খুঁজতে পারেন, পরে পড়ার জন্য সংবাদ সংরক্ষণ করতে পারেন, সংবাদের লিঙ্ক শেয়ার করতে পারেন, নিচের নিয়ম মেনে সংবাদে মন্তব্য করতে পারেন, সংবাদে প্রতিক্রিয়া জানাতে পারেন, দ্য মর্নিং ব্রিফিংয়ে সাবস্ক্রাইব করতে পারেন, এবং যোগাযোগ ফর্মে আমাদের লিখতে পারেন। পর্যালোচনা বা মন্তব্যের জন্য কোনো মৌলিক নিবন্ধ থেকে একটি ছোট অংশ উদ্ধৃত করতে পারেন, যদি দ্য বাংলাদেশ টাইমসের কৃতিত্ব দেন এবং নিবন্ধের লিঙ্ক দেন।",
        ],
      },
      {
        heading: "আপনি যা করতে পারেন না",
        paragraphs: [
          "সংগৃহীত সংবাদের লেখা বা ছবি সেই প্রকাশকের অনুমতি ছাড়া আবার প্রকাশ, কপি বা বিতরণ করতে পারেন না, যিনি সেগুলোর মালিক, এবং দ্য বাংলাদেশ টাইমসের মৌলিক নিবন্ধ আমাদের অনুমতি ছাড়া আবার প্রকাশ করতে পারেন না। কৃতিত্ব মুছে ফেলা, কৃতিত্বসহ অংশ কেটে ফেলা, বা অন্য প্রকাশকের প্রতিবেদন নিজের বলে চালানো যাবে না।",
          "আপনি পোর্টালটি আইন ভাঙতে, কাউকে হয়রানি বা হুমকি দিতে, ঘৃণা, গালাগালি বা স্প্যাম পোস্ট করতে, অন্য কারো পরিচয়ে লিখতে, বা আইনবিরোধী কিছু প্রকাশ করতে ব্যবহার করতে পারেন না। আপনি সাইটে আক্রমণ করতে, স্বয়ংক্রিয় অনুরোধ দিয়ে সেটিকে অচল করতে, অন্য পাঠকদের জন্য সেটিকে ধীর করে দেওয়ার মতো মাত্রায় স্ক্র্যাপ করতে, বা জনসাধারণের জন্য খোলা নয় এমন অংশে — যেমন প্রশাসন প্যানেল — পৌঁছানোর চেষ্টা করতে পারেন না।",
        ],
      },
      {
        heading: "মন্তব্য",
        paragraphs: [
          "আপনি মন্তব্য করলে, আপনি যা লিখছেন তার দায় আপনার। আপনি আইনবিরোধী, গালাগালি, হুমকি, ঘৃণামূলক, মানহানিকর বা প্রতারণামূলক কিছু পোস্ট করবেন না, এবং কারো অনুমতি ছাড়া কারো ব্যক্তিগত তথ্য পোস্ট করবেন না। আপনি অন্য কারো পরিচয়ে লিখবেন না, এবং পোর্টাল, এর সম্পাদক বা কোনো প্রকাশকের পরিচয়ে মন্তব্য পোস্ট করবেন না।",
          "মন্তব্য মডারেশন করা হয়। নিয়ম ভাঙা মন্তব্য যেকোনো সময়, বিজ্ঞপ্তিসহ বা ছাড়া, লুকানো বা সরানো হতে পারে, এবং বারবার নিয়ম ভাঙা পাঠককে মন্তব্য করতে বাধা দেওয়া হতে পারে। মডারেশন করে পোর্টালের নিজের টিম; কোনো বাইরের মডারেশন সেবা নেই।",
          "মন্তব্য পোস্ট করে, আপনি দ্য বাংলাদেশ টাইমসকে আপনার দেওয়া নামসহ সেটি পোর্টালে দেখানোর অনুমতি দিচ্ছেন। আপনি যা লিখেছেন তার মালিকানা আপনারই থাকে, এবং info@thebangladeshtimes.asf.run ঠিকানায় লিখে আপনার মন্তব্য সরাতে বলতে পারেন।",
        ],
      },
      {
        heading: "দ্য মর্নিং ব্রিফিং",
        paragraphs: [
          "দ্য মর্নিং ব্রিফিংয়ে সাবস্ক্রাইব করা মানে, আপনি প্রতিদিন একটি ইমেইল পেতে সম্মত হচ্ছেন, সকাল ৭:০০টায় (ঢাকা সময়), info@thebangladeshtimes.asf.run থেকে, সবচেয়ে বেশি পড়া সংবাদ, ঢাকা ও খুলনার আবহাওয়া, এবং দিনের নামাজের সময়সহ। আপনার ব্রিফিংয়ে কোন বিষয় থাকবে তা আপনি বেছে নিতে পারেন, এবং প্রথম পাতার বাক্স থেকে যেকোনো সময় আনসাবস্ক্রাইব করতে পারেন। ব্রিফিংটি একটি সারাংশ ও লিঙ্কের সংগ্রহ; পূর্ণ প্রতিবেদন প্রকাশকদের নিজস্ব ওয়েবসাইটে থাকে।",
        ],
      },
      {
        heading: "বিজ্ঞাপন",
        paragraphs: [
          "পোর্টালে শুধু নিজের হাউস বিজ্ঞাপন থাকে, যা নিজের টিম দেয় এবং বিজ্ঞাপন হিসেবে চিহ্নিত থাকে। কোনো বাইরের বিজ্ঞাপন নেটওয়ার্ক চালু নেই, এবং বাইরের বিজ্ঞাপনদাতাদের কাছে কোনো বিজ্ঞাপনের জায়গা বিক্রি করা হয় না। কোনো পাতায় বিজ্ঞাপন থাকা মানে এই নয় যে বিজ্ঞাপিত জিনিসটিকে সমর্থন করা হচ্ছে, এবং বিজ্ঞাপন সংবাদ কক্ষের প্রকাশনায় কোনো পরিবর্তন আনে না।",
        ],
      },
      {
        heading: "দায়বদ্ধতা",
        paragraphs: [
          "পোর্টাল ও এর বিষয়বস্তু যেমন আছে তেমনই দেওয়া হয়, কোনো নিশ্চয়তা ছাড়া। দ্য বাংলাদেশ টাইমস নিশ্চয়তা দেয় না যে কোনো সংবাদ সঠিক, সম্পূর্ণ বা হালনাগাদ — পোর্টাল অন্য সংবাদ কক্ষের প্রতিবেদন সংগ্রহ করে, এবং তাঁদের প্রতিবেদন সংশোধন বা প্রত্যাহার হতে পারে — এবং এটিও নিশ্চয়তা দেয় না যে সাইটটি কোনো বাধা ছাড়া চলবে বা ত্রুটিমুক্ত থাকবে।",
          "আইন যতদূর অনুমতি দেয়, পোর্টাল ব্যবহার, কোনো সংবাদের ওপর নির্ভর করা, কোনো বিজ্ঞাপন, অন্য ওয়েবসাইটের লিঙ্ক, বা পোর্টাল বন্ধ থাকার কারণে হওয়া কোনো ক্ষতি বা লোকসানের জন্য দ্য বাংলাদেশ টাইমস ও এর প্রতিষ্ঠাতা ও সম্পাদক দায়ী নন। এই শর্তাবলির কোনো কিছুই আইন দিয়ে সীমাবদ্ধ করা যায় না এমন দায়বদ্ধতাকে সীমাবদ্ধ করে না।",
        ],
      },
      {
        heading: "পরিবর্তন ও বিরোধ",
        paragraphs: [
          "এই শর্তাবলি যেকোনো সময় বদলানো যেতে পারে, এবং বদলানো সংস্করণ এই পাতার উপরে দেখানো তারিখ থেকে প্রযোজ্য হয়। এই শর্তাবলি বা পোর্টাল ব্যবহার নিয়ে কোনো বিরোধ বাংলাদেশের আইন অনুযায়ী মীমাংসা করা হবে। এই শর্তাবলির কোনো অংশ কার্যকর করা না গেলে, বাকি শর্তাবলি তবু প্রযোজ্য থাকবে। এই শর্তাবলি নিয়ে কোনো প্রশ্ন থাকলে, info@thebangladeshtimes.asf.run ঠিকানায় লিখুন।",
        ],
      },
    ],
  },
  disclaimer: {
    updated: "সর্বশেষ হালনাগাদ: ৫ ডিসেম্বর ২০২৬",
    sections: [
      {
        heading: "সংবাদের বিষয়বস্তু ও কৃতিত্ব",
        paragraphs: [
          "দ্য বাংলাদেশ টাইমস একটি সংবাদ সংগ্রাহক। এই পোর্টালের বেশিরভাগ শিরোনাম ও সারাংশ অন্য সংবাদ কক্ষ ও সংবাদ সংস্থার তৈরি — যার মধ্যে আছে বিবিসি, আল জাজিরা, দ্য নিউ ইয়র্ক টাইমস, দ্য গার্ডিয়ান, প্রথম আলো, ঢাকা ট্রিবিউন, দ্য ডেইলি স্টার, বিবিসি বাংলা ও রয়টার্স — এবং সেগুলো সেই প্রকাশকের নামসহ দেখানো হয়, আর পূর্ণ প্রতিবেদন পড়ার জন্য প্রকাশকের নিজস্ব ওয়েবসাইটে লিঙ্ক দেওয়া হয়। পোর্টাল সেই প্রতিবেদন নিজের বলে চালায় না।",
          "পোর্টালের নিজের মৌলিক নিবন্ধ দ্য বাংলাদেশ টাইমস সংবাদ কক্ষ নিজে লিখে ও প্রকাশ করে। সেগুলো মৌলিক নিবন্ধ হিসেবে চিহ্নিত থাকে এবং সেগুলোতে সংবাদ কক্ষ ও প্রতিষ্ঠাতা ও সম্পাদক তাহসিনুল্লাহ রিয়াদের বাইলাইন থাকে, এবং সেগুলোতে অন্য কোনো প্রকাশকের নাম কোথাও থাকে না।",
        ],
      },
      {
        heading: "সঠিকতার কোনো নিশ্চয়তা নেই",
        paragraphs: [
          "কোনো সংবাদ প্রতিবেদনই সঠিক, সম্পূর্ণ বা হালনাগাদ হওয়ার নিশ্চয়তা দেয় না, এবং এখানেও তাই। প্রকাশক প্রকাশের পর প্রতিবেদন সংশোধন বা প্রত্যাহার করতে পারে; ঘটনা চলমান থাকলে সংবাদ অসম্পূর্ণ থাকতে পারে; শিরোনামে পেছনের প্রতিবেদনের পুরো অর্থ নাও থাকতে পারে; এবং ছবিতে এমন একটি মুহূর্ত দেখা যেতে পারে, যা থেকে সংবাদ এগিয়ে গেছে।",
          "কোনো গুরুত্বপূর্ণ সিদ্ধান্ত — চিকিৎসা, আইনি, আর্থিক, ভ্রমণ বা নিরাপত্তা — শুধু শিরোনাম বা সারাংশের ওপর ভর করে নেবেন না। যে বিষয়টি গুরুত্বপূর্ণ, তার জন্য প্রকাশকের নিজস্ব ওয়েবসাইটে পূর্ণ প্রতিবেদন পড়ুন, এবং যেখানে বিষয়টি গুরুত্বপূর্ণ, সেখানে একাধিক উৎস দেখুন।",
        ],
      },
      {
        heading: "অনুবাদ",
        paragraphs: [
          "শিরোনাম ও সারাংশ ইংরেজি ছাড়াও নয়টি ভাষায় অনুবাদ করা হয়। অনুবাদ স্বয়ংক্রিয়ভাবে, ছোট ছোট ব্যাচে, নতুন সংবাদ আগে করা হয়। অনুবাদ দেরিতে আসতে পারে, অসম্পূর্ণ হতে পারে, বা ভাষায় ভুল হতে পারে, যদিও অর্থ মোটামুটি ঠিক থাকে। মূল লেখাই সবসময় অনুবাদের চেয়ে সঠিক। অনুবাদ ও মূল লেখা একমত না হলে, মূল লেখাটিই সঠিক।",
        ],
      },
      {
        heading: "মতামত",
        paragraphs: [
          "অন্য প্রকাশকদের প্রকাশিত মতামত, কলাম ও বিশ্লেষণ সেই লেখকদের ও সেই প্রকাশকদের মত, দ্য বাংলাদেশ টাইমসের মত নয়। কোনো মতামতের নিবন্ধের লিঙ্ক প্রকাশ করা মানে এই নয় যে পোর্টাল সেটির সঙ্গে একমত।",
        ],
      },
      {
        heading: "বাজার, আবহাওয়া ও নামাজের সময়",
        paragraphs: [
          "বাজারের টিকার, আবহাওয়া ও নামাজের সময় সাধারণ তথ্য, পরামর্শ নয়। বাজারের সংখ্যা দেরিতে আসতে পারে এবং তাদের উৎস যেভাবে প্রকাশ করে সেভাবেই দেখানো হয়; আবহাওয়া বদলাতে পারে এবং আপনি যেখানে আছেন সেখানকার পরিস্থিতি থেকে আলাদা হতে পারে; নামাজের সময় ঢাকা ও খুলনার জন্য বাংলাদেশজুড়ে ব্যবহৃত হানাফি পদ্ধতিতে, আল-আধান সেবা থেকে হিসাব করা, এবং স্থানীয় মসজিদের ঘোষণা থেকে কিছুটা আলাদা হতে পারে। এগুলোর কোনোটিই সরকারি ঘোষণা বা পেশাদার পরামর্শের বিকল্প হিসেবে ব্যবহার করবেন না।",
        ],
      },
      {
        heading: "বাইরের লিঙ্ক",
        paragraphs: [
          "পোর্টাল অন্য ওয়েবসাইটে লিঙ্ক দেয় — যেসব প্রকাশক সংবাদ তৈরি করেছেন তাঁদের, এবং প্রতিবেদনে উল্লেখ করা অন্য সাইটগুলোর। দ্য বাংলাদেশ টাইমস সেই ওয়েবসাইটগুলো নিয়ন্ত্রণ করে না, সেগুলোর বিষয়বস্তুর মালিক নয়, এবং নিশ্চয়তা দেয় না যে লিঙ্কটি কাজ করবে, পাতাটি লিঙ্ক করার সময় যা বলেছিল এখনো তাই বলবে, বা সাইটটি নিরাপদ। লিঙ্ক ধরে যাওয়া আপনার নিজের সিদ্ধান্ত, এবং অন্য সাইটের নিজের শর্তাবলি ও গোপনীয়তা নীতি সেখানে প্রযোজ্য হয়।",
        ],
      },
      {
        heading: "সংশোধন",
        paragraphs: [
          "পোর্টালের কোনো সারাংশে ভুল থাকলে, বা কোনো সংবাদ ভুল প্রকাশকের নামে দেখানো হলে, info@thebangladeshtimes.asf.run ঠিকানায় লিখুন বা যোগাযোগ পাতার ফর্ম ব্যবহার করুন, সংবাদটির নাম বলুন এবং কী ভুল ও কী হওয়া উচিত তা বলুন। আমরা প্রকাশকের মূল প্রতিবেদনের সঙ্গে মিলিয়ে দেখি। প্রকাশক নিজের প্রতিবেদন সংশোধন করলে, ফিড হালনাগাদ হওয়ার সঙ্গে সঙ্গে পোর্টালের সারাংশও সংশোধিত সংস্করণ অনুসরণ করে। পোর্টালে কিছু আপনার অধিকার লঙ্ঘন করছে বলে মনে হলে, একই ঠিকানায় লিখুন, ঠিক কী জিনিস ও কেন তা বলুন, এবং প্রতিষ্ঠাতা ও সম্পাদক নিজে তা পড়বেন।",
        ],
      },
    ],
  },
  cookies: {
    updated: "সর্বশেষ হালনাগাদ: ৫ ডিসেম্বর ২০২৬",
    sections: [
      {
        heading: "সংক্ষেপে",
        paragraphs: [
          "দ্য বাংলাদেশ টাইমস নিজে কোনো বিজ্ঞাপন কুকি ও কোনো বাইরের ট্র্যাকিং কুকি সেট করে না। আপনার সম্পর্কে পোর্টাল যা মনে রাখে — আপনার ভাষা ও আপনার আলো বা অন্ধকার থিম — তা আপনার নিজের ব্রাউজারে সংরক্ষণ করা হয় এবং কখনো আপনার ডিভাইস ছাড়ে না। পোর্টাল গুগলের সার্ভার থেকে গুগল ট্যাগ ম্যানেজার (কনটেইনার GTM-K4LH4MZH) লোড করে: গুগল আপনার আইপি ঠিকানা, ব্রাউজার ও ডিভাইসের বিবরণ এবং আপনি যে পাতাগুলো খুলেছেন তা পায়, তবে ট্যাগ ম্যানেজার নিজে কোনো বিজ্ঞাপন কুকি সেট করে না এবং পোর্টালের সঙ্গে কোনো গুগল অ্যানালিটিক্স প্রপার্টি যুক্ত নেই। আপনি চাইলে এটি ব্লক করতে পারেন — নিচে গুগল ট্যাগ ম্যানেজার বিভাগটি দেখুন।",
        ],
      },
      {
        heading: "কুকি কী",
        paragraphs: [
          "কুকি হলো একটি ছোট টেক্সট ফাইল, যা কোনো ওয়েবসাইট আপনার ব্রাউজারকে আপনার ডিভাইসে সংরক্ষণ করতে বলে, যাতে ওয়েবসাইটটি আপনার ভিজিট সম্পর্কে কিছু মনে রাখতে পারে। কিছু কুকি অপরিহার্য — সেগুলো সাইট চালু রাখে। কিছু কুকি পছন্দ মনে রাখে। কিছু কুকি বিজ্ঞাপন ও অ্যানালিটিক্স কোম্পানি সেট করে, যারা আপনাকে বিভিন্ন ওয়েবসাইটে অনুসরণ করে। এই পাতায় পরিষ্কার ও সম্পূর্ণভাবে লেখা আছে, এই পোর্টাল এর কোনগুলো ব্যবহার করে, আর কোনগুলো করে না।",
        ],
      },
      {
        heading: "এই পোর্টাল আপনার ব্রাউজারে যা সংরক্ষণ করে",
        paragraphs: [
          "ভাষা: আপনি যে ভাষা বেছে নিয়েছেন (যেমন ইংরেজি বা বাংলা), যাতে পরেরবার পোর্টাল সেই ভাষায় খোলে। থিম: আপনি আলো নাকি অন্ধকার চেহারা বেছে নিয়েছেন, যাতে পরেরবার পোর্টাল একই চেহারায় খোলে। এই দুটি আপনার ব্রাউজারের লোকাল স্টোরেজে সংরক্ষণ করা হয়, কুকি হিসেবে নয়, এবং সেগুলো পোর্টালের সার্ভারে পাঠানো হয় না।",
          "সংরক্ষিত সংবাদ, পড়ার ইতিহাস ও আপনার মন্তব্যের নাম: আপনি সংবাদ সংরক্ষণ করলে, খুললে, বা মন্তব্য করলে, সেই রেকর্ড পোর্টাল রাখে, যাতে আপনার সংরক্ষিত ও সম্প্রতি পড়া পাতা ও আপনার মন্তব্য দেখানো যায়। সেই রেকর্ডগুলোও কুকি নয়। সংরক্ষিত ও সম্প্রতি পড়া পাতা থেকে সেগুলো মুছে ফেলতে পারেন, এবং info@thebangladeshtimes.asf.run ঠিকানায় লিখে মন্তব্য সরাতে বলতে পারেন।",
        ],
      },
      {
        heading: "এই পোর্টাল যা ব্যবহার করে না",
        paragraphs: [
          "পোর্টালের নিজের সেট করা কোনো বিজ্ঞাপন কুকি নয়। পোর্টালের নিজের সেট করা কোনো বাইরের ট্র্যাকিং কুকি নয়। কোনো অ্যানালিটিক্স কুকি নয়, কারণ পোর্টালের সঙ্গে কোনো অ্যানালিটিক্স সেবা যুক্ত নেই — কোনো গুগল অ্যানালিটিক্স প্রপার্টি নেই, এবং পোর্টালের নিজের সেটিংসে কোনো GA4 মেজারমেন্ট আইডি নেই। অন্য ওয়েবসাইটে আপনাকে অনুসরণ করে এমন কোনো কুকি নয়। 'বাইরের কিছুই লোড হয় না' — এই কথার একটিই ব্যতিক্রম, গুগল ট্যাগ ম্যানেজার, যা নিচে নিজের বিভাগে লেখা আছে: এটি কুকি নয়, একটি স্ক্রিপ্ট, এবং এটি গুগলকে পাতা-লোডের তথ্য পাঠায়। এর কোনো কিছু বদলালে, এই পাতাটি সেই পরিবর্তন কার্যকর হওয়ার আগেই হালনাগাদ করা হবে।",
        ],
      },
      {
        heading: "গুগল ট্যাগ ম্যানেজার",
        paragraphs: [
          "পোর্টাল প্রতিটি পাতায় গুগলের সার্ভার থেকে গুগল ট্যাগ ম্যানেজার (কনটেইনার GTM-K4LH4MZH) লোড করে। ট্যাগ ম্যানেজার এমন একটি টুল, যা অন্য ছোট ছোট কোড — ট্যাগ — লোড করে, যেগুলো সাইটের মালিক কনফিগার করেন। এটি লোড হলে গুগল আপনার আইপি ঠিকানা, ব্রাউজার ও ডিভাইসের বিবরণ, আপনি যে পাতাটি খুলেছেন এবং সময় পায়; গুগল সেটি দিয়ে কী করে তা গুগলের নিজের গোপনীয়তা নীতি ঠিক করে। গুগল ট্যাগ ম্যানেজার নিজে বিজ্ঞাপন কুকি সেট করে না এবং আপনার নাম বা ইমেইল ঠিকানা সংগ্রহ করে না, এবং পোর্টালের কনটেইনারে কোনো বিজ্ঞাপন বা অ্যানালিটিক্স ট্যাগ কনফিগার করা নেই। কখনো ট্যাগ যোগ করা হলে, এই পাতা ও গোপনীয়তা নীতি হালনাগাদ করে তা জানানো হবে। ট্যাগ ম্যানেজার বন্ধ করতে: আপনার ব্রাউজার সেটিংসে বা কনটেন্ট ব্লকার দিয়ে googletagmanager.com ব্লক করুন, অথবা আপনার ব্রাউজারের ট্র্যাকিং সুরক্ষা ব্যবহার করুন। এটি বন্ধ থাকলেও সংবাদ পড়া যায়।",
        ],
      },
      {
        heading: "অন্য ওয়েবসাইটের বিষয়বস্তু",
        paragraphs: [
          "পোর্টালের ছবি ও অন্যান্য বিষয়বস্তু প্রকাশকদের নিজস্ব সার্ভার থেকে আসে। আপনার ব্রাউজার কোনো প্রকাশকের সার্ভার থেকে ছবি লোড করলে, সেই অনুরোধের ক্ষেত্রে সেই প্রকাশকের নিজস্ব কুকি নিয়ম প্রযোজ্য হয়, এবং এই পোর্টাল সেগুলো নিয়ন্ত্রণ করতে পারে না। নামাজের সময়ের সেবা (আল-আধান) ও পোর্টাল যেসব অন্য সেবার বিষয়বস্তু দেখায়, সেগুলোর ক্ষেত্রেও একই কথা প্রযোজ্য। সেগুলো কী করে জানতে চাইলে, তাদের নিজস্ব কুকি ও গোপনীয়তা নীতি দেখুন।",
        ],
      },
      {
        heading: "কুকি পরিচালনা ও মোছা",
        paragraphs: [
          "আপনার ব্রাউজারের সেটিংস থেকে যেকোনো সময় কুকি মুছে ফেলতে ও ব্রাউজারের লোকাল স্টোরেজ পরিষ্কার করতে পারেন — আপনার ব্রাউজারের গোপনীয়তা বা সাইট-ডেটা বিভাগটি দেখুন। এরপর পোর্টাল ইংরেজিতে, আলো থিমে খুলবে, এবং আপনি আবার আপনার ভাষা ও থিম বেছে নিতে পারবেন। সব কুকি বন্ধ করলেও পোর্টাল কাজ করা বন্ধ করবে না, কারণ সংবাদ দেখাতে পোর্টাল কুকির ওপর নির্ভর করে না।",
          "ফুটারের সুইচ থেকে বা আপনার ব্রাউজারের সাইট সেটিংস থেকে যেকোনো সময় পুশ নোটিফিকেশনও বন্ধ করতে পারেন; তাতে আপনার ডিভাইসের পুশ সাবস্ক্রিপশন পোর্টাল থেকে সরিয়ে দেওয়া হয়। এর কোনো বিষয়ে প্রশ্ন থাকলে, info@thebangladeshtimes.asf.run ঠিকানায় লিখুন।",
        ],
      },
    ],
  },
  contact: {
    updated: "সর্বশেষ হালনাগাদ: ৫ ডিসেম্বর ২০২৬",
    sections: [
      {
        heading: "আমাদের লিখুন",
        paragraphs: [
          "সংশোধন, সংবাদ টিপস, প্রশ্ন ও অভিযোগ স্বাগতম। পোর্টালের কোনো প্রকাশ্য টেলিফোন নম্বর বা অফিস ঠিকানা নেই; নিচের যোগাযোগ ফর্ম ও info@thebangladeshtimes.asf.run ইমেইল ঠিকানাই যোগাযোগের দুটি পথ, এবং দুটোই পোর্টালের টিম পড়ে।",
          "আপনার বার্তা পোর্টাল সংরক্ষণ করে, যাতে সেটি পড়া ও উত্তর দেওয়া যায়, এবং আপনার যোগাযোগের তথ্য শুধু আপনাকে উত্তর দিতেই ব্যবহার করা হয়। সেগুলো কখনো মার্কেটিংয়ে ব্যবহার করা হয় না এবং কখনো বিজ্ঞাপনদাতাদের সঙ্গে ভাগ করা হয় না। সম্পূর্ণ বিবরণ গোপনীয়তা নীতিতে দেখুন।",
        ],
      },
      {
        heading: "সংশোধন চাওয়া",
        paragraphs: [
          "কোনো সংবাদের সারাংশে ভুল থাকলে, সংবাদটির নাম বলুন, কী ভুল তা বলুন, এবং কী হওয়া উচিত তা বলুন। আমরা প্রকাশকের মূল প্রতিবেদনের সঙ্গে মিলিয়ে দেখি, এবং প্রকাশক নিজের প্রতিবেদন সংশোধন করলে, ফিড হালনাগাদ হওয়ার সঙ্গে সঙ্গে পোর্টালের সারাংশও সংশোধিত সংস্করণ অনুসরণ করে। পোর্টালে কিছু আপনার অধিকার লঙ্ঘন করছে বলে মনে হলে, ঠিক কী জিনিস ও কেন তা বলুন; অপসারণের অনুরোধ প্রতিষ্ঠাতা ও সম্পাদক নিজে পড়েন।",
        ],
      },
      {
        heading: "সংবাদ টিপস পাঠানো",
        paragraphs: [
          "আপনার কাছে সংবাদ টিপস থাকলে, কী ঘটেছে, কোথায় ও কখন ঘটেছে, এবং কোথায় সেটি যাচাই করা যায় তা বলুন। মূল ঘোষণা, প্রতিবেদন বা নথির লিঙ্ক থাকলে আমরা দ্রুত যাচাই করতে পারি। আইনবিরোধী কিছু পাঠাবেন না, এবং অন্য কারো ব্যক্তিগত তথ্য তাঁর অনুমতি ছাড়া পাঠাবেন না।",
        ],
      },
    ],
  },
  sitemap: {
    updated: "সর্বশেষ হালনাগাদ: ৫ ডিসেম্বর ২০২৬",
    sections: [
      {
        heading: "এই পাতাটি কী",
        paragraphs: [
          "এই পাতাটি দ্য বাংলাদেশ টাইমসের মানুষের পড়ার মতো মানচিত্র। এতে পোর্টালের প্রতিটি অংশের তালিকা আছে, যা একজন পাঠক খুলতে পারেন: প্রথম পাতা ও প্রতিটি সংবাদ বিভাগ, লাইভ ব্লগ ও আর্কাইভ, পোর্টাল ও এর নিয়ম ব্যাখ্যা করে এমন ট্রাস্ট পাতাগুলো, এবং সার্চ ইঞ্জিন পোর্টালের পাতা ও সংবাদ খুঁজে পেতে যে মেশিনের পড়ার মতো ফাইলগুলো ব্যবহার করে সেগুলো।",
          "নিচের প্রতিটি লিঙ্কই আসল লিঙ্ক। সংবাদ বিভাগগুলো নতুন সংবাদ আগে দেখিয়ে খোলে, প্রতি ১৫ মিনিটে হালনাগাদ হয়। ট্রাস্ট পাতাগুলো পূর্ণ লেখাসহ খোলে, ইংরেজি ও বাংলায়।",
        ],
      },
      {
        heading: "সংবাদ বিভাগ",
        paragraphs: [
          "প্রথম পাতা thebangladeshtimes.asf.run-এ, এবং লাইভ ব্লগ thebangladeshtimes.asf.run/?section=live-এ। বিভাগগুলো হলো বিশ্ব (/?section=world), বাংলাদেশ (/?section=bangladesh), মতামত (/?section=opinion), ব্যবসা (/?section=business), প্রযুক্তি (/?section=technology), খেলাধুলা (/?section=sports), বিনোদন (/?section=entertainment), স্বাস্থ্য (/?section=health), বিজ্ঞান (/?section=science), বাংলা (/?section=bangla), ছবি (/?section=photos) এবং আর্কাইভ (/?section=archive)। পোর্টালের প্রতিটি সংবাদের নিজস্ব ঠিকানাও আছে, যা তার শিরোনাম দিয়ে তৈরি, যেমন thebangladeshtimes.asf.run/news/five-killed-in-explosion-at-russias-main-nuclear-research-centre-123।",
        ],
      },
      {
        heading: "এই সাইট সম্পর্কে",
        paragraphs: [
          "পোর্টাল সম্পর্কে: thebangladeshtimes.asf.run/about। প্রায়শই জিজ্ঞাসিত প্রশ্ন: /faq। গোপনীয়তা নীতি: /privacy। ব্যবহারের শর্তাবলি: /terms। দায়মুক্তি: /disclaimer। কুকি নীতি: /cookies। যোগাযোগ: /contact। এগুলো পোর্টালের ট্রাস্ট পাতা, এবং প্রতিটি পাতার ফুটার থেকে এগুলোর লিঙ্ক আছে।",
        ],
      },
      {
        heading: "মেশিনের পড়ার মতো ফাইল",
        paragraphs: [
          "সাইটম্যাপ সূচি thebangladeshtimes.asf.run/sitemap.xml-এ। এটি চারটি সাইটম্যাপের দিকে নির্দেশ করে: নতুন সংবাদের জন্য sitemap-news.xml, সব সংবাদের জন্য sitemap-stories.xml, প্রথম পাতা, বিভাগ ও ট্রাস্ট পাতার জন্য sitemap-pages.xml, এবং সূচির জন্য sitemap.xml নিজে। ক্রল করার নিয়ম thebangladeshtimes.asf.run/robots.txt-এ, এবং সার্চ ইঞ্জিন ও এআই সহায়কদের জন্য সহজ ভাষায় লেখা নির্দেশিকা thebangladeshtimes.asf.run/llms.txt-এ।",
        ],
      },
    ],
  },
};

export const PAGE_DOCS: Record<"en" | "bn", Record<PageKey, PageDoc>> = {
  en,
  bn,
};
