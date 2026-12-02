// Comparison pages (Dec 2026, SEO): eNeezam next to the tools Pakistani COD sellers use today.
// Same shape as pages.js product pages (nav, screen, title, sub, problem, features, steps, faq), ur + en.
// Keep every claim factual: no competitor prices, only what is true of the category and of eNeezam today.

export const COMPARE_ORDER = ["vs-shopify", "vs-courier-portals", "vs-ad-agency", "vs-web-developer", "dropshipping"];
export const COMPARE_ICONS = { "vs-shopify": "shop", "vs-courier-portals": "truck", "vs-ad-agency": "megaphone", "vs-web-developer": "sparkle", dropshipping: "products" };
export const COMPARE_PATH = Object.fromEntries(COMPARE_ORDER.map((s) => [s, `/compare/${s}`]));

const ur = {
  "vs-shopify": {
    nav: "eNeezam vs Shopify", screen: "store",
    title: "Shopify ka Pakistani alternative: store, COD orders aur courier, ek system mein.",
    sub: "Shopify duniya ke liye bana hai. eNeezam Pakistan ke COD business ke liye: rupay mein plan, WhatsApp confirmation, courier booking aur asal profit, sab andar.",
    problem: { t: "Shopify par Pakistani COD brand ko kya chahiye hota hai", points: ["Plan ki fee dollar mein, card se, aur upar se apps ki alag fees", "COD confirmation, address check aur courier booking ke liye alag apps ya Excel", "Shopify Payments Pakistan mein nahi, aur profit ka asal hisab admin mein nahi"] },
    features: [
      { t: "Plan rupay mein", d: "Essential Rs 5,000 / mahina se. Har plan mein unlimited orders." },
      { t: "Apna online store", d: "Themes, Theme Editor, apna domain aur Pakistan ke liye bana COD checkout. Neezi AI store khud launch kar deta hai." },
      { t: "Shopify bhi saath chal sakta hai", d: "Shopify chhorna zaroori nahi. Connect karein, orders eNeezam mein aayenge aur status wapas Shopify par jayega." },
      { t: "WhatsApp confirmation", d: "Har naye order par customer ko Confirm / Cancel / Edit Address buttons. Jawab khud order par lagta hai." },
      { t: "Courier booking andar", d: "Approved orders ek click mein courier par book, tracking khud order par." },
      { t: "Asal profit", d: "Product cost, courier charges, returns aur ad spend ke baad har order aur har product ka munafa." },
    ],
    steps: [{ t: "Free shuru karein", d: "Account banayein, plan chunein." }, { t: "Store ya Shopify", d: "Naya store banayein ya Shopify jorein." }, { t: "Orders chalayein", d: "Confirm, book, deliver, hisab." }],
    faq: [
      { q: "Kya main Shopify se eNeezam par shift ho sakta hoon?", a: "Ji. Products aur orders Shopify se aa jate hain. Chahein to dono saath chalayein, chahein to sirf eNeezam store." },
      { q: "Shopify ke muqable mein eNeezam kis ke liye behtar hai?", a: "Pakistan ke COD brands ke liye jo orders confirm karte hain, courier book karte hain aur returns aur profit ka hisab rakhte hain." },
      { q: "Kya eNeezam store apne domain par chalta hai?", a: "Ji, yourbrand.com par. eNeezam ka free subdomain bhi milta hai." },
    ],
  },
  "vs-courier-portals": {
    nav: "eNeezam vs courier portals", screen: "booked",
    title: "Har courier ka alag portal? Sab couriers, ek booking screen.",
    sub: "Courier company sirf parcel uthati hai. eNeezam order aane se profit tak poora kaam karta hai: confirm, address check, booking, tracking, returns aur COD ka hisab.",
    problem: { t: "Sirf courier portal par chalne ka nuqsan", points: ["Har courier ka alag login, alag Excel aur alag format", "Portal order confirm nahi karta: fake aur ghalat address wale parcel bhi chale jate hain", "COD payment, returns aur charges ka hisab haath se milana parta hai"] },
    features: [
      { t: "Kai couriers, ek jagah", d: "Jure hue couriers par ek hi screen se booking. Har order ke liye sahi courier chunein." },
      { t: "Booking se pehle confirmation", d: "WhatsApp ya call se confirm hone ke baad hi order booking ke liye tayyar hota hai." },
      { t: "Address match", d: "Address courier ke city aur area se milaya jata hai, ghalat address booking se pehle pakra jata hai." },
      { t: "Tracking aur returns", d: "Har parcel ka status order par. Return aane par stock aur hisab dono update." },
      { t: "Nex courier network", d: "eNeezam ka apna courier network option, rate card ke saath." },
      { t: "COD ka hisab", d: "Courier statement, charges aur COD payment order ke hisab se milte hain." },
    ],
    steps: [{ t: "Courier jorein", d: "Apne courier account connect karein." }, { t: "Orders confirm", d: "WhatsApp ya call se." }, { t: "Ek click booking", d: "Tracking khud order par." }],
    faq: [
      { q: "Kya mujhe apna courier account chhorna parega?", a: "Nahi. Apne courier accounts eNeezam se jorein, booking unhi accounts par hoti hai." },
      { q: "Kya eNeezam khud courier hai?", a: "eNeezam order management system hai. Nex courier network ek option hai, lekin aap apne couriers bhi istemal kar sakte hain." },
    ],
  },
  "vs-ad-agency": {
    nav: "eNeezam vs ad agency", screen: "ads",
    title: "Agency ROAS batati hai. eNeezam har ad ka asal munafa.",
    sub: "Meta ads ka hisab orders, delivery, returns aur product cost ke saath. Faisla aap ke haath mein, data saamne.",
    problem: { t: "Agency par chalne mein kya chhup jata hai", points: ["Report mein ROAS hota hai, lekin returns aur cancelled orders ke baad ka profit nahi", "Kaun sa product aur kaun sa ad asal paisa bana raha hai, yeh saaf nahi", "Har mahine fee, aur data agency ke paas"] },
    features: [
      { t: "Meta Ads Manager andar", d: "Campaigns, ad sets aur ads eNeezam ke andar, Meta account jor kar." },
      { t: "Har product ka profit", d: "Har level par product (SKU) chunein: spend, orders, profit aur break-even ROAS." },
      { t: "Delivered orders ka hisab", d: "Sirf purchase nahi: kitne deliver hue, kitne wapas aaye, ad ke hisab se." },
      { t: "Pixel aur conversions", d: "eNeezam store par Meta pixel aur server-side events, taake Meta ko sahi data mile." },
    ],
    steps: [{ t: "Meta jorein", d: "Ad account connect karein." }, { t: "Cost daalein", d: "Product cost aur courier charges." }, { t: "Profit dekhein", d: "Har ad, har product." }],
    faq: [
      { q: "Kya agency ke saath bhi eNeezam use ho sakta hai?", a: "Ji. Agency ads chalaye, aap eNeezam mein har ad ka asal profit dekhein." },
      { q: "Kitne ads chala sakte hain?", a: "Plan ke hisab se: Essential 3, Grow 10, Advance 20 ads." },
    ],
  },
  "vs-web-developer": {
    nav: "eNeezam vs web developer", screen: "store",
    title: "Developer ka intezar nahi. Store aaj launch karein.",
    sub: "Website banwane mein hafte lagte hain aur har tabdeeli ke liye developer chahiye. eNeezam par Neezi AI store launch karta hai aur Theme Editor se aap khud badal sakte hain.",
    problem: { t: "Custom website ka asal kharcha", points: ["Banwane ke baad hosting, updates aur har chhoti tabdeeli ka alag kharcha", "Website aur orders alag: order Excel ya WhatsApp mein copy karna parta hai", "Checkout COD ke liye nahi bana, isliye orders adhoore"] },
    features: [
      { t: "Neezi AI store launch", d: "Brand ka naam aur logo dein, Neezi poora store tayyar kar deta hai." },
      { t: "Theme Editor", d: "Sections drag karein, rang aur fonts badlein, live preview ke saath. Coding nahi." },
      { t: "COD checkout", d: "Pakistan ke liye bana checkout: phone, city aur area, kam steps." },
      { t: "Hosting shamil", d: "Store eNeezam par chalta hai, alag hosting ki zaroorat nahi." },
      { t: "Orders seedha system mein", d: "Store ka har order foran Orders list mein, confirm aur booking ke liye tayyar." },
    ],
    steps: [{ t: "Neezi se store", d: "Ya theme chunein." }, { t: "Products daalein", d: "Price, images, stock." }, { t: "Domain jorein", d: "Aur bechna shuru." }],
    faq: [
      { q: "Kya apna domain use ho sakta hai?", a: "Ji, apna domain jorein. eNeezam ka free subdomain bhi milta hai." },
      { q: "Design khud badal sakte hain?", a: "Ji, Theme Editor se. Grow aur Advance mein Neezi AI Design Studio bhi." },
    ],
  },
  dropshipping: {
    nav: "Dropshipping aur reselling", screen: "pnl",
    title: "Dropshipping aur reselling, poore hisab ke saath.",
    sub: "Supplier ke products bechein, order confirm karein, courier book karein aur har supplier ka ledger alag rakhein. Profit har order par saaf.",
    problem: { t: "Dropshipping mein paisa kahan doobta hai", points: ["Supplier ka hisab WhatsApp aur copy par", "Returns ka nuqsan kis ke khate mein, pata nahi", "Store, orders aur courier sab alag jagah"] },
    features: [
      { t: "Dropshipping products", d: "Supplier ke products, unki cost aur ledger alag." },
      { t: "Supplier ledger", d: "Har supplier ka len-den, payment aur baqaya ek jagah." },
      { t: "Apna store", d: "eNeezam store par products list karein, COD checkout ke saath." },
      { t: "Order se profit tak", d: "Confirm, booking, delivery aur returns ke baad har order ka munafa." },
    ],
    steps: [{ t: "Products daalein", d: "Supplier aur cost ke saath." }, { t: "Bechein", d: "Store ya Shopify se." }, { t: "Hisab", d: "Ledger aur profit khud." }],
    faq: [
      { q: "Kya dropshipping har plan mein hai?", a: "Ji, Essential, Grow aur Advance teeno mein." },
      { q: "Reseller ke liye bhi kaam karta hai?", a: "Ji. Jo bhi doosre ka maal bechta hai, supplier ledger aur profit usi ke liye bana hai." },
    ],
  },
};

const en = {
  "vs-shopify": {
    nav: "eNeezam vs Shopify", screen: "store",
    title: "The Shopify alternative for Pakistan: store, COD orders and courier in one system.",
    sub: "Shopify is built for the world. eNeezam is built for Pakistani COD business: plans in rupees, WhatsApp confirmation, courier booking and real profit, all inside.",
    problem: { t: "What a Pakistani COD brand needs on top of Shopify", points: ["Plan fee in dollars on a card, plus separate app fees", "Separate apps or Excel for COD confirmation, address checks and courier booking", "No Shopify Payments in Pakistan, and no real profit view in the admin"] },
    features: [
      { t: "Plans in rupees", d: "From Rs 5,000 / month (Essential). Unlimited orders on every plan." },
      { t: "Your own online store", d: "Themes, Theme Editor, your own domain and a COD checkout made for Pakistan. Neezi AI launches the store for you." },
      { t: "Keep Shopify if you like", d: "No need to leave Shopify. Connect it: orders come into eNeezam and status goes back to Shopify." },
      { t: "WhatsApp confirmation", d: "Every new order gets Confirm / Cancel / Edit Address buttons. The reply updates the order." },
      { t: "Courier booking built in", d: "Book approved orders with one click; tracking lands on the order." },
      { t: "Real profit", d: "Profit per order and per product after product cost, courier charges, returns and ad spend." },
    ],
    steps: [{ t: "Start free", d: "Create an account, pick a plan." }, { t: "Store or Shopify", d: "Build a new store or connect Shopify." }, { t: "Run orders", d: "Confirm, book, deliver, account." }],
    faq: [
      { q: "Can I move from Shopify to eNeezam?", a: "Yes. Products and orders come over from Shopify. Run both together or only the eNeezam store." },
      { q: "Who is eNeezam better for than Shopify?", a: "Pakistani COD brands that confirm orders, book couriers and track returns and profit." },
      { q: "Does the eNeezam store run on my own domain?", a: "Yes, on yourbrand.com. A free eNeezam subdomain is included too." },
    ],
  },
  "vs-courier-portals": {
    nav: "eNeezam vs courier portals", screen: "booked",
    title: "A separate portal for every courier? All couriers, one booking screen.",
    sub: "A courier only picks up the parcel. eNeezam runs the whole flow from order to profit: confirm, address check, booking, tracking, returns and COD reconciliation.",
    problem: { t: "The cost of running on courier portals alone", points: ["A login, an Excel and a format for every courier", "Portals don't confirm orders: fake and wrong-address parcels go out", "COD payments, returns and charges reconciled by hand"] },
    features: [
      { t: "Many couriers, one place", d: "Book on connected couriers from one screen. Pick the right courier per order." },
      { t: "Confirmation before booking", d: "An order is ready to book only after WhatsApp or call confirmation." },
      { t: "Address match", d: "Addresses are matched to the courier's city and area; wrong ones are caught before booking." },
      { t: "Tracking and returns", d: "Every parcel's status on the order. A return updates stock and accounts." },
      { t: "Nex courier network", d: "eNeezam's own courier network option, with a rate card." },
      { t: "COD reconciliation", d: "Courier statements, charges and COD payments matched per order." },
    ],
    steps: [{ t: "Connect couriers", d: "Link your courier accounts." }, { t: "Confirm orders", d: "By WhatsApp or call." }, { t: "One-click booking", d: "Tracking lands on the order." }],
    faq: [
      { q: "Do I have to leave my courier account?", a: "No. Connect your courier accounts to eNeezam; bookings go on those accounts." },
      { q: "Is eNeezam a courier?", a: "eNeezam is an order management system. The Nex courier network is an option, and you can use your own couriers." },
    ],
  },
  "vs-ad-agency": {
    nav: "eNeezam vs ad agency", screen: "ads",
    title: "Agencies report ROAS. eNeezam shows the real profit of every ad.",
    sub: "Meta ads accounted with orders, delivery, returns and product cost. You decide, with the data in front of you.",
    problem: { t: "What an agency report hides", points: ["ROAS, but not the profit after returns and cancelled orders", "Which product and which ad really make money is unclear", "A monthly fee, and the data sits with the agency"] },
    features: [
      { t: "Meta Ads Manager inside", d: "Campaigns, ad sets and ads inside eNeezam once your Meta account is connected." },
      { t: "Profit per product", d: "Pick a product (SKU) at any level: spend, orders, profit and break-even ROAS." },
      { t: "Delivered orders count", d: "Not just purchases: delivered and returned orders, per ad." },
      { t: "Pixel and conversions", d: "Meta pixel and server-side events on the eNeezam store, so Meta gets the right data." },
    ],
    steps: [{ t: "Connect Meta", d: "Link the ad account." }, { t: "Add costs", d: "Product cost and courier charges." }, { t: "See profit", d: "Every ad, every product." }],
    faq: [
      { q: "Can I use eNeezam with an agency?", a: "Yes. The agency runs the ads, you see the real profit of every ad in eNeezam." },
      { q: "How many ads can I run?", a: "By plan: Essential 3, Grow 10, Advance 20 ads." },
    ],
  },
  "vs-web-developer": {
    nav: "eNeezam vs web developer", screen: "store",
    title: "No waiting on a developer. Launch your store today.",
    sub: "A custom website takes weeks and every change needs a developer. On eNeezam, Neezi AI launches the store and you change it yourself in the Theme Editor.",
    problem: { t: "The real cost of a custom website", points: ["After the build: hosting, updates and a bill for every small change", "Website and orders apart: orders copied into Excel or WhatsApp", "A checkout not made for COD, so orders drop off"] },
    features: [
      { t: "Neezi AI store launch", d: "Give your brand name and logo; Neezi builds the whole store." },
      { t: "Theme Editor", d: "Drag sections, change colours and fonts with a live preview. No code." },
      { t: "COD checkout", d: "A checkout made for Pakistan: phone, city and area, fewer steps." },
      { t: "Hosting included", d: "The store runs on eNeezam; no separate hosting." },
      { t: "Orders straight into the system", d: "Every store order lands in the Orders list, ready to confirm and book." },
    ],
    steps: [{ t: "Store by Neezi", d: "Or pick a theme." }, { t: "Add products", d: "Price, images, stock." }, { t: "Connect a domain", d: "And start selling." }],
    faq: [
      { q: "Can I use my own domain?", a: "Yes. A free eNeezam subdomain is included too." },
      { q: "Can I change the design myself?", a: "Yes, in the Theme Editor. Grow and Advance add Neezi AI Design Studio." },
    ],
  },
  dropshipping: {
    nav: "Dropshipping and reselling", screen: "pnl",
    title: "Dropshipping and reselling, fully accounted.",
    sub: "Sell supplier products, confirm orders, book couriers and keep a separate ledger per supplier. Profit is clear on every order.",
    problem: { t: "Where dropshipping loses money", points: ["Supplier accounts kept on WhatsApp and paper", "Nobody knows whose loss a return is", "Store, orders and courier in different places"] },
    features: [
      { t: "Dropshipping products", d: "Supplier products with their own cost and ledger." },
      { t: "Supplier ledger", d: "Every supplier's purchases, payments and balance in one place." },
      { t: "Your own store", d: "List products on an eNeezam store with a COD checkout." },
      { t: "From order to profit", d: "Profit per order after confirmation, booking, delivery and returns." },
    ],
    steps: [{ t: "Add products", d: "With supplier and cost." }, { t: "Sell", d: "From the store or Shopify." }, { t: "Accounts", d: "Ledger and profit, automatically." }],
    faq: [
      { q: "Is dropshipping on every plan?", a: "Yes: Essential, Grow and Advance." },
      { q: "Does it work for resellers?", a: "Yes. Supplier ledger and profit are made for anyone selling someone else's goods." },
    ],
  },
};

export const COMPARE_PAGES = { ur, en };
